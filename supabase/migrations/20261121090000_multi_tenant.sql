-- ============================================================================
-- MULTI-TENANT SAAS FOUNDATION
-- ============================================================================
-- 1. URL-safe company slugs (backfilled for every existing company)
-- 2. owner_accounts.company_id + access_requests.company_id (tenant scoping)
-- 3. Per-company branding rows (company_branding.company_id)
-- 4. Tenant-scoped owner RPCs (announcements)
-- 5. Dev-team admin RPCs (company provisioning, credentials, directory)
--
-- Zero data loss: every existing worker request and the existing owner account
-- are attached to the first tenant, and the existing branding row is kept with
-- its custom name/logo (it becomes that tenant's branding).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. COMPANY SLUGS
-- ============================================================================

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS slug text;

-- URL-safe slug from a display name: lower-case, non-alphanumerics collapse to
-- single dashes, no leading/trailing dashes.
CREATE OR REPLACE FUNCTION public.slugify_company_name(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    NULLIF(
      trim(
        both '-' FROM regexp_replace(
          regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g'),
          '-+', '-', 'g'
        )
      ),
      ''
    ),
    'company'
  );
$$;

COMMENT ON FUNCTION public.slugify_company_name(text)
  IS 'URL-safe company slug used by /auth?company=<slug>.';

-- Backfill existing companies. The four seeded carriers get the short slugs
-- used by their invite links; anything else is slugified.
DO $$
DECLARE
  r record;
  v_base text;
  v_slug text;
  v_suffix int;
BEGIN
  FOR r IN
    SELECT id, name FROM public.companies
     WHERE slug IS NULL OR btrim(slug) = ''
     ORDER BY created_at ASC, id ASC
  LOOP
    v_base := CASE
      WHEN r.name ILIKE 'midwest express%' THEN 'midwest-express'
      WHEN r.name ILIKE 'southeastern logistics%' THEN 'southeastern-logistics'
      WHEN r.name ILIKE 'great plains%' THEN 'great-plains'
      WHEN r.name ILIKE 'pacific coast%' THEN 'pacific-coast'
      ELSE public.slugify_company_name(r.name)
    END;
    v_slug := v_base;
    v_suffix := 1;
    WHILE EXISTS (
      SELECT 1 FROM public.companies c WHERE c.slug = v_slug AND c.id <> r.id
    ) LOOP
      v_suffix := v_suffix + 1;
      v_slug := v_base || '-' || v_suffix;
    END LOOP;
    UPDATE public.companies SET slug = v_slug WHERE id = r.id;
  END LOOP;
END $$;

-- Any company created from the worker app (which does not send a slug) gets one
-- automatically, so `companies.slug` can stay NOT NULL.
CREATE OR REPLACE FUNCTION public.ensure_company_slug()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_base text;
  v_slug text;
  v_suffix int := 1;
BEGIN
  IF NEW.slug IS NOT NULL AND btrim(NEW.slug) <> '' THEN
    NEW.slug := lower(btrim(NEW.slug));
    RETURN NEW;
  END IF;

  v_base := public.slugify_company_name(NEW.name);
  v_slug := v_base;
  WHILE EXISTS (
    SELECT 1 FROM public.companies c
     WHERE c.slug = v_slug AND c.id IS DISTINCT FROM NEW.id
  ) LOOP
    v_suffix := v_suffix + 1;
    v_slug := v_base || '-' || v_suffix;
  END LOOP;
  NEW.slug := v_slug;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_companies_slug ON public.companies;
CREATE TRIGGER trg_companies_slug
  BEFORE INSERT OR UPDATE OF name, slug ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.ensure_company_slug();

CREATE UNIQUE INDEX IF NOT EXISTS companies_slug_key ON public.companies (slug);

ALTER TABLE public.companies ALTER COLUMN slug SET NOT NULL;

ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_slug_format;
ALTER TABLE public.companies
  ADD CONSTRAINT companies_slug_format
  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- ============================================================================
-- 2. TENANT SCOPING
-- ============================================================================

ALTER TABLE public.owner_accounts ADD COLUMN IF NOT EXISTS company_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'owner_accounts_company_id_fkey'
  ) THEN
    ALTER TABLE public.owner_accounts
      ADD CONSTRAINT owner_accounts_company_id_fkey
      FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS owner_accounts_company_id_idx
  ON public.owner_accounts (company_id);

-- The access_requests table predates this migration on live databases, so it is
-- created here only when missing (fresh installs) and extended otherwise.
CREATE TABLE IF NOT EXISTS public.access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL DEFAULT '',
  display_name text NOT NULL DEFAULT '',
  auth_provider text NOT NULL DEFAULT 'email',
  status text NOT NULL DEFAULT 'pending',
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.access_requests ADD COLUMN IF NOT EXISTS company_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'access_requests_company_id_fkey'
  ) THEN
    ALTER TABLE public.access_requests
      ADD CONSTRAINT access_requests_company_id_fkey
      FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS access_requests_company_id_idx
  ON public.access_requests (company_id);
CREATE INDEX IF NOT EXISTS access_requests_user_id_idx
  ON public.access_requests (user_id);

ALTER TABLE public.access_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.access_requests TO authenticated;
GRANT ALL ON public.access_requests TO service_role;
-- Workers can never write/approve their own request; only the edge function
-- (service role) or the SECURITY DEFINER claim RPC may write.
REVOKE ALL ON public.access_requests FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.access_requests FROM authenticated;

-- Workers may read only their own request. Writes happen exclusively through
-- SECURITY DEFINER functions / the service role, so nobody can self-approve.
DROP POLICY IF EXISTS "users read own access request" ON public.access_requests;
CREATE POLICY "users read own access request" ON public.access_requests
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Cases are soft-deleted by the app (Bin). Older migrations never recorded
-- the column, so ensure it exists before the directory query references it.
ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Zero-data-loss backfill: the platform was single-tenant until now. All
-- existing requests and the existing owner account belong to the first tenant.
DO $$
DECLARE
  v_company uuid;
BEGIN
  SELECT id INTO v_company
    FROM public.companies
   WHERE slug = 'midwest-express'
   LIMIT 1;

  IF v_company IS NULL THEN
    SELECT id INTO v_company
      FROM public.companies
     ORDER BY created_at ASC, id ASC
     LIMIT 1;
  END IF;

  IF v_company IS NOT NULL THEN
    UPDATE public.access_requests
       SET company_id = v_company
     WHERE company_id IS NULL;

    -- The mission's existing owner account keeps its password and security word.
    UPDATE public.owner_accounts
       SET company_id = v_company
     WHERE company_id IS NULL
       AND (
         id = '3c39d81f-da39-41be-ba85-41b9322fa9c7'
         OR lower(username) = 'owner'
       );
  END IF;
END $$;

-- Attach any remaining unassigned owner account to the first tenant so no
-- owner can sign in without a tenant scope.
UPDATE public.owner_accounts
   SET company_id = (
     SELECT id FROM public.companies ORDER BY created_at ASC, id ASC LIMIT 1
   )
 WHERE company_id IS NULL
   AND EXISTS (SELECT 1 FROM public.companies);

-- Dev teams can provision an owner that signs in with username + password only
-- (no security-word prompt). The flag is per owner account.
ALTER TABLE public.owner_accounts
  ADD COLUMN IF NOT EXISTS security_word_required boolean NOT NULL DEFAULT true;

-- Login now only starts the security-word challenge when the account requires
-- one, so `security_word_required = false` owners go straight to the portal.
CREATE OR REPLACE FUNCTION public.owner_login(p_username text, p_password text)
 RETURNS TABLE(token text, owner_id uuid, expires_at timestamp with time zone, must_change_password boolean)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_owner public.owner_accounts%ROWTYPE;
  v_token text;
  v_expires timestamptz;
  v_failures int;
BEGIN
  SELECT count(*) INTO v_failures FROM public.owner_login_attempts
   WHERE lower(username) = lower(p_username) AND success = false
     AND created_at > now() - interval '15 minutes';
  IF v_failures >= 5 THEN RAISE EXCEPTION 'too_many_attempts'; END IF;

  SELECT * INTO v_owner FROM public.owner_accounts WHERE username = p_username;
  IF v_owner.id IS NULL OR v_owner.password_hash <> crypt(p_password, v_owner.password_hash) THEN
    INSERT INTO public.owner_login_attempts (username, success) VALUES (p_username, false);
    RETURN;
  END IF;

  INSERT INTO public.owner_login_attempts (username, success) VALUES (p_username, true);
  DELETE FROM public.owner_login_attempts WHERE created_at < now() - interval '30 days';

  v_token := encode(gen_random_bytes(32), 'hex');
  -- A pending security-word challenge is short-lived; completed sign-ins get
  -- the full session (still short while a provisioning password must change).
  v_expires := now() + CASE
    WHEN COALESCE(v_owner.security_word_required, true) THEN interval '10 minutes'
    WHEN v_owner.must_change_password THEN interval '15 minutes'
    ELSE interval '30 days' END;

  INSERT INTO public.owner_sessions (owner_id, token_hash, expires_at, mfa_pending)
  VALUES (
    v_owner.id,
    encode(digest(v_token, 'sha256'), 'hex'),
    v_expires,
    COALESCE(v_owner.security_word_required, true)
  );

  RETURN QUERY SELECT v_token, v_owner.id, v_expires, v_owner.must_change_password;
END;
$function$;

-- ============================================================================
-- 3. PER-COMPANY BRANDING
-- ============================================================================

ALTER TABLE public.company_branding ADD COLUMN IF NOT EXISTS company_id uuid;

-- The old table enforced a single fixed row. Drop that CHECK (and any other
-- CHECK constraints) so each tenant can own its branding row.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.company_branding'::regclass
       AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE public.company_branding DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

-- Replace the old fixed-row default with a real UUID default so every new
-- tenant can own its own branding row.
ALTER TABLE public.company_branding ALTER COLUMN id SET DEFAULT gen_random_uuid();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'company_branding_company_id_fkey'
  ) THEN
    ALTER TABLE public.company_branding
      ADD CONSTRAINT company_branding_company_id_fkey
      FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS company_branding_company_id_key
  ON public.company_branding (company_id)
  WHERE company_id IS NOT NULL;

-- Keep the existing customized identity (name + uploaded logo) with the first
-- tenant instead of throwing it away, then seed a pristine global default row
-- for signed-out visitors and one row per remaining company.
DO $$
DECLARE
  v_company uuid;
BEGIN
  SELECT id INTO v_company
    FROM public.companies
   WHERE slug = 'midwest-express'
   LIMIT 1;

  IF v_company IS NULL THEN
    SELECT id INTO v_company
      FROM public.companies
     ORDER BY created_at ASC, id ASC
     LIMIT 1;
  END IF;

  IF v_company IS NOT NULL THEN
    UPDATE public.company_branding
       SET company_id = v_company
     WHERE id = '00000000-0000-0000-0000-000000000001'
       AND company_id IS NULL;

    INSERT INTO public.company_branding (name, company_id)
    SELECT 'FleetOps', NULL
     WHERE NOT EXISTS (
       SELECT 1 FROM public.company_branding WHERE company_id IS NULL
     );
  END IF;
END $$;

INSERT INTO public.company_branding (name, company_id)
SELECT c.name, c.id
  FROM public.companies c
 WHERE NOT EXISTS (
   SELECT 1 FROM public.company_branding b WHERE b.company_id = c.id
 );

-- ============================================================================
-- 4. TENANT-SCOPED OWNER HELPERS
-- ============================================================================

-- Company of a verified owner session (NULL for legacy owners without one).
CREATE OR REPLACE FUNCTION public.owner_company_id(p_token text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  v_owner uuid;
BEGIN
  v_owner := public.owner_verify_session(p_token);
  IF v_owner IS NULL THEN RETURN NULL; END IF;
  RETURN (SELECT company_id FROM public.owner_accounts WHERE id = v_owner);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_company_id(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_company_id(text) TO service_role;

-- Attach a freshly signed-up worker to the company behind their invite link.
-- Idempotent: an existing row is never moved to another tenant.
CREATE OR REPLACE FUNCTION public.claim_company_access(p_company_slug text DEFAULT NULL)
RETURNS TABLE(
  company_id uuid,
  company_name text,
  company_slug text,
  status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_company public.companies%ROWTYPE;
  v_inserted boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF p_company_slug IS NOT NULL AND btrim(p_company_slug) <> '' THEN
    SELECT * INTO v_company
      FROM public.companies
     WHERE slug = lower(btrim(p_company_slug))
     LIMIT 1;
    IF v_company.id IS NULL THEN
      RAISE EXCEPTION 'company_not_found';
    END IF;
  ELSE
    SELECT c.* INTO v_company
      FROM public.access_requests ar
      JOIN public.companies c ON c.id = ar.company_id
     WHERE ar.user_id = v_uid
     ORDER BY ar.created_at DESC
     LIMIT 1;

    IF v_company.id IS NULL THEN
      SELECT * INTO v_company
        FROM public.companies
       ORDER BY created_at ASC, id ASC
       LIMIT 1;
    END IF;
  END IF;

  IF v_company.id IS NULL THEN
    RAISE EXCEPTION 'company_not_found';
  END IF;

  UPDATE public.access_requests ar
     SET company_id = v_company.id
   WHERE ar.user_id = v_uid
     AND ar.company_id IS NULL;

  IF NOT EXISTS (
    SELECT 1 FROM public.access_requests ar WHERE ar.user_id = v_uid
  ) THEN
    INSERT INTO public.access_requests (
      user_id, email, display_name, auth_provider, status, company_id
    )
    SELECT
      p.id,
      COALESCE(p.email, ''),
      COALESCE(NULLIF(p.display_name, ''), split_part(COALESCE(p.email, ''), '@', 1)),
      COALESCE(p.auth_provider, 'email'),
      'pending',
      v_company.id
      FROM public.profiles p
     WHERE p.id = v_uid;

    IF NOT FOUND THEN
      INSERT INTO public.access_requests (
        user_id, email, display_name, auth_provider, status, company_id
      )
      VALUES (v_uid, '', '', 'email', 'pending', v_company.id);
    END IF;
    v_inserted := true;
  END IF;

  RETURN QUERY
    SELECT ar.company_id, c.name, c.slug, ar.status
      FROM public.access_requests ar
      JOIN public.companies c ON c.id = ar.company_id
     WHERE ar.user_id = v_uid
     ORDER BY ar.created_at DESC
     LIMIT 1;

  -- Silence the unused variable warning while keeping the intent documented.
  PERFORM v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_company_access(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_company_access(text) TO authenticated, service_role;

-- Announcements now only reach the owner's own workers.
CREATE OR REPLACE FUNCTION public.owner_create_announcement(
  p_token text,
  p_title text,
  p_message text,
  p_send_to_all boolean,
  p_recipient_ids uuid[],
  p_excluded_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_owner uuid;
  v_company uuid;
  v_announcement_id uuid;
  v_user_id uuid;
BEGIN
  v_owner := public.owner_verify_session(p_token);
  IF v_owner IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;

  SELECT company_id INTO v_company FROM public.owner_accounts WHERE id = v_owner;

  INSERT INTO public.owner_announcements (owner_id, title, message, send_to_all)
  VALUES (v_owner, p_title, p_message, p_send_to_all)
  RETURNING id INTO v_announcement_id;

  IF p_send_to_all THEN
    FOR v_user_id IN
      SELECT p.id
        FROM public.profiles p
       WHERE v_company IS NULL
          OR EXISTS (
            SELECT 1 FROM public.access_requests ar
             WHERE ar.user_id = p.id AND ar.company_id = v_company
          )
    LOOP
      INSERT INTO public.owner_announcement_recipients (
        announcement_id, recipient_user_id, excluded
      )
      VALUES (
        v_announcement_id,
        v_user_id,
        COALESCE(v_user_id = ANY(p_excluded_ids), false)
      );
    END LOOP;
  ELSE
    FOREACH v_user_id IN ARRAY COALESCE(p_recipient_ids, ARRAY[]::uuid[]) LOOP
      IF v_company IS NULL OR EXISTS (
        SELECT 1 FROM public.access_requests ar
         WHERE ar.user_id = v_user_id AND ar.company_id = v_company
      ) THEN
        INSERT INTO public.owner_announcement_recipients (
          announcement_id, recipient_user_id
        )
        VALUES (v_announcement_id, v_user_id)
        ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.in_app_notifications (user_id, title, message, type)
  SELECT recipient_user_id, p_title, p_message, 'announcement'
    FROM public.owner_announcement_recipients
   WHERE announcement_id = v_announcement_id
     AND excluded = false;

  RETURN v_announcement_id;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_create_announcement(text, text, text, boolean, uuid[], uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_create_announcement(text, text, text, boolean, uuid[], uuid[])
  TO service_role;

-- ============================================================================
-- 5. DEV-TEAM ADMIN FUNCTIONS (service_role only)
-- ============================================================================

-- Provision a tenant and its owner in one atomic step.
CREATE OR REPLACE FUNCTION public.admin_provision_company(
  p_name text,
  p_dot text,
  p_mc text,
  p_state text,
  p_address text,
  p_username text,
  p_temp_password text,
  p_security_word_required boolean DEFAULT true
)
RETURNS TABLE(company_id uuid, company_slug text, owner_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  v_base text;
  v_slug text;
  v_suffix int := 1;
  v_company uuid;
  v_owner uuid;
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_name text := btrim(coalesce(p_name, ''));
BEGIN
  IF v_name = '' THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF v_username = '' OR v_username !~ '^[a-z0-9._-]{3,64}$' THEN
    RAISE EXCEPTION 'invalid_username';
  END IF;
  IF p_temp_password IS NULL OR length(p_temp_password) < 8 THEN
    RAISE EXCEPTION 'password_too_short';
  END IF;
  IF EXISTS (SELECT 1 FROM public.owner_accounts oa WHERE oa.username = v_username) THEN
    RAISE EXCEPTION 'username_taken';
  END IF;

  v_base := public.slugify_company_name(v_name);
  v_slug := v_base;
  WHILE EXISTS (SELECT 1 FROM public.companies c WHERE c.slug = v_slug) LOOP
    v_suffix := v_suffix + 1;
    v_slug := v_base || '-' || v_suffix;
  END LOOP;

  INSERT INTO public.companies (name, dot, mc, state, address, slug)
  VALUES (
    v_name,
    NULLIF(btrim(coalesce(p_dot, '')), ''),
    NULLIF(btrim(coalesce(p_mc, '')), ''),
    coalesce(btrim(coalesce(p_state, '')), ''),
    NULLIF(btrim(coalesce(p_address, '')), ''),
    v_slug
  )
  RETURNING id INTO v_company;

  INSERT INTO public.owner_accounts (
    username, password_hash, must_change_password, company_id, security_word_required
  )
  VALUES (
    v_username,
    crypt(p_temp_password, gen_salt('bf', 10)),
    true,
    v_company,
    COALESCE(p_security_word_required, true)
  )
  RETURNING id INTO v_owner;

  INSERT INTO public.company_branding (name, company_id)
  VALUES (v_name, v_company)
  ON CONFLICT (company_id) WHERE company_id IS NOT NULL DO NOTHING;

  RETURN QUERY SELECT v_company, v_slug, v_owner;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_provision_company(text, text, text, text, text, text, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_provision_company(text, text, text, text, text, text, text, boolean)
  TO service_role;

-- Set a new password and force a change on next sign-in. All live sessions are
-- revoked so a leaked temporary password cannot be reused.
CREATE OR REPLACE FUNCTION public.admin_set_owner_password(
  p_owner_id uuid,
  p_new_password text,
  p_force_change boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
BEGIN
  IF p_new_password IS NULL OR length(p_new_password) < 8 THEN
    RAISE EXCEPTION 'password_too_short';
  END IF;

  UPDATE public.owner_accounts
     SET password_hash = crypt(p_new_password, gen_salt('bf', 10)),
         must_change_password = p_force_change,
         updated_at = now()
   WHERE id = p_owner_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'owner_not_found'; END IF;

  UPDATE public.owner_sessions
     SET revoked_at = now()
   WHERE owner_id = p_owner_id AND revoked_at IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_owner_password(uuid, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_owner_password(uuid, text, boolean) TO service_role;

-- Clear the personal security word: the owner is prompted to create a new one
-- (minimum 4 characters) on their next sign-in.
CREATE OR REPLACE FUNCTION public.admin_reset_security_word(p_owner_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.owner_accounts
     SET security_word_hash = NULL,
         updated_at = now()
   WHERE id = p_owner_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'owner_not_found'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_security_word(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_security_word(uuid) TO service_role;

-- Clear the failed-login window so a locked owner can sign in immediately.
CREATE OR REPLACE FUNCTION public.admin_unlock_owner(p_owner_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_username text;
BEGIN
  SELECT username INTO v_username FROM public.owner_accounts WHERE id = p_owner_id;
  IF v_username IS NULL THEN RAISE EXCEPTION 'owner_not_found'; END IF;

  DELETE FROM public.owner_login_attempts
   WHERE lower(username) = lower(v_username);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_unlock_owner(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_unlock_owner(uuid) TO service_role;

-- One row per tenant with every command-center metric, so /dev-admin needs a
-- single round trip instead of N+1 queries.
CREATE OR REPLACE FUNCTION public.admin_company_directory()
RETURNS TABLE(
  id uuid,
  name text,
  slug text,
  dot text,
  mc text,
  state text,
  address text,
  created_at timestamptz,
  trucks bigint,
  trailers bigint,
  active_workers bigint,
  pending_requests bigint,
  total_cases bigint,
  resolved_cases bigint,
  payment_volume numeric,
  owner_id uuid,
  owner_username text,
  owner_health text,
  owner_must_change boolean,
  owner_security_word_set boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    c.id,
    c.name,
    c.slug,
    c.dot,
    c.mc,
    c.state,
    c.address,
    c.created_at,
    (SELECT count(*) FROM public.vehicles v
      WHERE v.company_id = c.id AND v.type NOT ILIKE '%trailer%'),
    (SELECT count(*) FROM public.vehicles v
      WHERE v.company_id = c.id AND v.type ILIKE '%trailer%'),
    (SELECT count(*) FROM public.access_requests ar
      WHERE ar.company_id = c.id AND lower(ar.status) = 'approved'),
    (SELECT count(*) FROM public.access_requests ar
      WHERE ar.company_id = c.id AND lower(ar.status) = 'pending'),
    (SELECT count(*) FROM public.cases ca
      WHERE ca.company_id = c.id AND ca.deleted_at IS NULL),
    (SELECT count(*) FROM public.cases ca
      LEFT JOIN public.workflow_statuses ws ON ws.id = ca.status_id
      WHERE ca.company_id = c.id
        AND ca.deleted_at IS NULL
        AND (ca.done_date IS NOT NULL OR ws.is_final IS TRUE)),
    COALESCE((
      SELECT sum(COALESCE(p.paid_amount, p.amount, 0))
        FROM public.payments p
        JOIN public.cases ca ON ca.id = p.case_id
       WHERE ca.company_id = c.id
    ), 0),
    oa.id,
    oa.username,
    CASE
      WHEN oa.id IS NULL THEN 'Pending Setup'
      WHEN EXISTS (
        SELECT 1 FROM public.owner_login_attempts la
         WHERE lower(la.username) = lower(oa.username)
           AND la.success = false
           AND la.created_at > now() - interval '15 minutes'
      ) THEN 'Locked'
      WHEN oa.must_change_password
        OR (COALESCE(oa.security_word_required, true) AND oa.security_word_hash IS NULL)
        THEN 'Pending Setup'
      ELSE 'Active'
    END,
    oa.must_change_password,
    (oa.security_word_hash IS NOT NULL)
  FROM public.companies c
  LEFT JOIN LATERAL (
    SELECT oa2.*
      FROM public.owner_accounts oa2
     WHERE oa2.company_id = c.id
     ORDER BY oa2.created_at DESC
     LIMIT 1
  ) oa ON true
  ORDER BY c.created_at ASC, c.id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_company_directory()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_company_directory() TO service_role;

-- Edit a tenant's authority/profile fields. The slug (the invite link) is
-- intentionally stable, and an untouched branding name follows a rename.
CREATE OR REPLACE FUNCTION public.admin_update_company(
  p_company_id uuid,
  p_name text,
  p_dot text,
  p_mc text,
  p_state text,
  p_address text
)
RETURNS TABLE(id uuid, name text, slug text, dot text, mc text, state text, address text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_old_name text;
BEGIN
  IF p_name IS NULL OR btrim(p_name) = '' THEN RAISE EXCEPTION 'invalid_name'; END IF;

  SELECT c.name INTO v_old_name FROM public.companies c WHERE c.id = p_company_id;
  IF v_old_name IS NULL THEN RAISE EXCEPTION 'company_not_found'; END IF;

  UPDATE public.companies c
     SET name = btrim(p_name),
         dot = NULLIF(btrim(coalesce(p_dot, '')), ''),
         mc = NULLIF(btrim(coalesce(p_mc, '')), ''),
         state = coalesce(btrim(coalesce(p_state, '')), ''),
         address = NULLIF(btrim(coalesce(p_address, '')), '')
   WHERE c.id = p_company_id;

  -- Keep the default branding name in sync; a customized name is untouched.
  UPDATE public.company_branding b
     SET name = btrim(p_name), updated_at = now()
   WHERE b.company_id = p_company_id
     AND b.name = v_old_name;

  RETURN QUERY
    SELECT c.id, c.name, c.slug, c.dot, c.mc, c.state, c.address
      FROM public.companies c
     WHERE c.id = p_company_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_company(uuid, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_company(uuid, text, text, text, text, text)
  TO service_role;

-- Every owner account across all tenants, with credential health for the dev
-- command center's owner directory.
CREATE OR REPLACE FUNCTION public.admin_owner_accounts()
RETURNS TABLE(
  id uuid,
  username text,
  company_id uuid,
  company_name text,
  company_slug text,
  must_change_password boolean,
  security_word_required boolean,
  security_word_set boolean,
  created_at timestamptz,
  updated_at timestamptz,
  failed_attempts int,
  active_sessions bigint,
  last_seen_at timestamptz,
  health text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    oa.id,
    oa.username,
    c.id,
    c.name,
    c.slug,
    oa.must_change_password,
    oa.security_word_required,
    (oa.security_word_hash IS NOT NULL),
    oa.created_at,
    oa.updated_at,
    (SELECT count(*)::int FROM public.owner_login_attempts la
      WHERE lower(la.username) = lower(oa.username)
        AND la.success = false
        AND la.created_at > now() - interval '15 minutes'),
    (SELECT count(*) FROM public.owner_sessions s
      WHERE s.owner_id = oa.id
        AND s.revoked_at IS NULL
        AND s.expires_at > now()),
    GREATEST(
      (SELECT max(la.created_at) FROM public.owner_login_attempts la
        WHERE lower(la.username) = lower(oa.username) AND la.success = true),
      (SELECT max(s.created_at) FROM public.owner_sessions s
        WHERE s.owner_id = oa.id)
    ),
    CASE
      WHEN EXISTS (
        SELECT 1 FROM public.owner_login_attempts la
         WHERE lower(la.username) = lower(oa.username)
           AND la.success = false
           AND la.created_at > now() - interval '15 minutes'
      ) THEN 'Locked'
      WHEN oa.must_change_password
        OR (COALESCE(oa.security_word_required, true) AND oa.security_word_hash IS NULL)
        THEN 'Pending Setup'
      ELSE 'Active'
    END
  FROM public.owner_accounts oa
  LEFT JOIN public.companies c ON c.id = oa.company_id
  ORDER BY c.name NULLS LAST, oa.username;
$$;

REVOKE ALL ON FUNCTION public.admin_owner_accounts()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_owner_accounts() TO service_role;

-- ============================================================================
-- POST-MIGRATION VERIFICATION
-- ============================================================================
-- SELECT slug, name FROM public.companies ORDER BY created_at;
-- SELECT company_id, username FROM public.owner_accounts;
-- SELECT company_id, status, count(*) FROM public.access_requests GROUP BY 1, 2;
-- SELECT company_id, name FROM public.company_branding ORDER BY company_id NULLS FIRST;
-- SELECT * FROM public.admin_company_directory();
