-- ============================================================================
-- ORGANIZATIONS: TOP-LEVEL SAAS TENANTS
-- ============================================================================
-- An ORGANIZATION is the paying business account (tenant). It is completely
-- separate from an operational CARRIER COMPANY:
--
--   organizations (tenant)  ->  companies (carriers / sub-fleets)
--                           ->  vehicles, cases, shops, shifts, attachments…
--
-- Invariants enforced here:
--   1. Provisioning an organization NEVER inserts into public.companies.
--   2. Every operational row carries organization_id (FK, ON DELETE CASCADE).
--   3. Existing data is attached to the seeded primary tenant ("FleetOps Core"),
--      so the current workspace, owner credentials and security word keep
--      working exactly as before.
--   4. New rows inherit organization_id automatically (triggers), so a tenant
--      can never write an unscoped row by accident.
--
-- The migration is idempotent: it can be re-run on an existing database.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. ORGANIZATIONS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Status + slug shape checks (added separately so older databases get them too).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organizations_status_check'
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_status_check
      CHECK (status IN ('active', 'suspended'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organizations_slug_format'
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_slug_format
      CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS organizations_status_idx
  ON public.organizations (status);

CREATE OR REPLACE FUNCTION public.organizations_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_organizations_updated_at ON public.organizations;
CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.organizations_touch_updated_at();

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
-- No client policies: organizations are read/written through SECURITY DEFINER
-- functions (dev command center) and the owner-portal edge function only.
REVOKE ALL ON public.organizations FROM anon, authenticated;
GRANT ALL ON public.organizations TO service_role;

-- ============================================================================
-- 2. SEED THE PRIMARY TENANT (preserve the existing workspace)
-- ============================================================================

DO $$
DECLARE
  v_brand text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.organizations) THEN
    SELECT NULLIF(btrim(b.name), '')
      INTO v_brand
      FROM public.company_branding b
     ORDER BY b.updated_at DESC NULLS LAST, b.created_at ASC
     LIMIT 1;
    INSERT INTO public.organizations (name, slug, status)
    VALUES (COALESCE(v_brand, 'FleetOps Core'), 'fleetops-core', 'active');
  END IF;
END $$;

-- ============================================================================
-- 3. TENANT HELPERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.primary_organization_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT id FROM public.organizations ORDER BY created_at ASC, id ASC LIMIT 1;
$$;

-- Organization of the signed-in worker (profile first, then the pending
-- access request, then the primary tenant so a legacy row is never unscoped).
CREATE OR REPLACE FUNCTION public.current_organization_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (SELECT p.organization_id FROM public.profiles p WHERE p.id = auth.uid()),
    (SELECT ar.organization_id
       FROM public.access_requests ar
      WHERE ar.user_id = auth.uid()
      ORDER BY ar.created_at DESC
      LIMIT 1),
    public.primary_organization_id()
  );
$$;

-- Strict variant used by row-level security: no primary-tenant fallback, so an
-- account that is not attached to an organization reads nothing.
CREATE OR REPLACE FUNCTION public.strict_organization_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (SELECT p.organization_id FROM public.profiles p WHERE p.id = auth.uid()),
    (SELECT ar.organization_id
       FROM public.access_requests ar
      WHERE ar.user_id = auth.uid()
        AND ar.organization_id IS NOT NULL
      ORDER BY ar.created_at DESC
      LIMIT 1)
  );
$$;

REVOKE ALL ON FUNCTION public.strict_organization_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.strict_organization_id() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.organization_for_company(p_company_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT organization_id FROM public.companies WHERE id = p_company_id;
$$;

-- Organization of a verified owner session (owner portal).
CREATE OR REPLACE FUNCTION public.owner_organization_id(p_token text)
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
  RETURN (SELECT organization_id FROM public.owner_accounts WHERE id = v_owner);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_organization_id(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_organization_id(text) TO service_role;

-- ============================================================================
-- 4. ORGANIZATION COLUMNS ON EVERY OPERATIONAL TABLE
-- ============================================================================
-- Tables are listed by name and guarded with to_regclass, because this schema
-- grew across many migrations and some installs do not have every table.

DO $$
DECLARE
  t text;
  v_tables text[] := ARRAY[
    'companies',
    'vehicles',
    'cases',
    'case_activities',
    'case_payments',
    'case_shops',
    'service_stops',
    'payments',
    'shops',
    'vehicle_inspections',
    'weekly_inspections',
    'driver_shifts',
    'shifts',
    'attachments',
    'bin_items',
    'activity_logs',
    'activity_events',
    'operational_outcomes',
    'case_status_configs',
    'expense_categories',
    'workflow_statuses',
    'inspection_statuses',
    'owner_accounts',
    'profiles',
    'access_requests',
    'company_branding',
    'vehicle_events'
  ];
BEGIN
  FOREACH t IN ARRAY v_tables LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS organization_id uuid',
      t
    );

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
       WHERE conname = t || '_organization_id_fkey'
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE',
        t,
        t || '_organization_id_fkey'
      );
    END IF;

    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS %I ON public.%I (organization_id)',
      t || '_organization_id_idx',
      t
    );
  END LOOP;
END $$;

-- ============================================================================
-- 5. ZERO-DATA-LOSS BACKFILL
-- ============================================================================

DO $$
DECLARE
  v_primary uuid := public.primary_organization_id();
BEGIN
  IF v_primary IS NULL THEN
    RAISE EXCEPTION 'primary organization missing';
  END IF;

  -- Carriers (sub-fleets) of the existing workspace belong to the primary org.
  UPDATE public.companies
     SET organization_id = v_primary
   WHERE organization_id IS NULL;

  -- Anything that can be resolved through its carrier.
  IF to_regclass('public.vehicles') IS NOT NULL THEN
    UPDATE public.vehicles v
       SET organization_id = c.organization_id
      FROM public.companies c
     WHERE v.organization_id IS NULL AND v.company_id = c.id;
  END IF;

  IF to_regclass('public.cases') IS NOT NULL THEN
    UPDATE public.cases ca
       SET organization_id = c.organization_id
      FROM public.companies c
     WHERE ca.organization_id IS NULL AND ca.company_id = c.id;
  END IF;

  IF to_regclass('public.payments') IS NOT NULL THEN
    UPDATE public.payments p
       SET organization_id = ca.organization_id
      FROM public.cases ca
     WHERE p.organization_id IS NULL AND p.case_id = ca.id;
  END IF;

  IF to_regclass('public.case_shops') IS NOT NULL THEN
    UPDATE public.case_shops cs
       SET organization_id = ca.organization_id
      FROM public.cases ca
     WHERE cs.organization_id IS NULL AND cs.case_id = ca.id;
  END IF;

  IF to_regclass('public.service_stops') IS NOT NULL THEN
    UPDATE public.service_stops s
       SET organization_id = ca.organization_id
      FROM public.cases ca
     WHERE s.organization_id IS NULL AND s.case_id = ca.id;
  END IF;

  IF to_regclass('public.weekly_inspections') IS NOT NULL THEN
    UPDATE public.weekly_inspections wi
       SET organization_id = v.organization_id
      FROM public.vehicles v
     WHERE wi.organization_id IS NULL AND wi.vehicle_id = v.id;
  END IF;

  IF to_regclass('public.vehicle_events') IS NOT NULL THEN
    UPDATE public.vehicle_events ev
       SET organization_id = v.organization_id
      FROM public.vehicles v
     WHERE ev.organization_id IS NULL AND ev.vehicle_id = v.id;
  END IF;

  -- Worker requests: follow the carrier they were attached to.
  IF to_regclass('public.access_requests') IS NOT NULL THEN
    UPDATE public.access_requests ar
       SET organization_id = c.organization_id
      FROM public.companies c
     WHERE ar.organization_id IS NULL AND ar.company_id = c.id;

    UPDATE public.access_requests
       SET organization_id = v_primary
     WHERE organization_id IS NULL;
  END IF;

  -- Staff profiles: follow their approved request, else the primary tenant so
  -- the current team keeps full access.
  IF to_regclass('public.profiles') IS NOT NULL THEN
    UPDATE public.profiles p
       SET organization_id = ar.organization_id
      FROM public.access_requests ar
     WHERE p.organization_id IS NULL
       AND ar.user_id = p.id
       AND ar.organization_id IS NOT NULL;

    UPDATE public.profiles
       SET organization_id = v_primary
     WHERE organization_id IS NULL;
  END IF;

  -- Owner accounts: follow their carrier, else the primary tenant. The
  -- existing owner keeps its password hash and security word untouched.
  IF to_regclass('public.owner_accounts') IS NOT NULL THEN
    UPDATE public.owner_accounts oa
       SET organization_id = c.organization_id
      FROM public.companies c
     WHERE oa.organization_id IS NULL AND oa.company_id = c.id;

    UPDATE public.owner_accounts
       SET organization_id = v_primary
     WHERE organization_id IS NULL;
  END IF;

  -- Everything else (shops, attachments, config-ish tables…) belongs to the
  -- primary tenant until it is moved into another organization.
  DECLARE
    t text;
    v_tables text[] := ARRAY[
      'shops', 'attachments', 'operational_outcomes', 'workflow_statuses',
      'inspection_statuses', 'company_branding', 'bin_items', 'shifts',
      'case_activities', 'case_payments', 'driver_shifts',
      'vehicle_inspections', 'case_status_configs', 'expense_categories',
      'activity_logs', 'activity_events'
    ];
  BEGIN
    FOREACH t IN ARRAY v_tables LOOP
      IF to_regclass(format('public.%I', t)) IS NULL THEN
        CONTINUE;
      END IF;
      EXECUTE format(
        'UPDATE public.%I SET organization_id = $1 WHERE organization_id IS NULL',
        t
      ) USING v_primary;
    END LOOP;
  END;
END $$;

-- ============================================================================
-- 6. INHERITANCE TRIGGERS (no unscoped inserts)
-- ============================================================================
-- Resolution order for a new row:
--   1. explicit organization_id supplied by the caller
--   2. the carrier's organization (company_id)
--   3. the vehicle's organization (vehicle_id)
--   4. the signed-in worker's organization
-- This is what keeps every write org-scoped even though the app inserts rows
-- without an organization_id.

CREATE OR REPLACE FUNCTION public.tg_assign_organization_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_row jsonb := to_jsonb(NEW);
  v_org uuid;
BEGIN
  v_org := NULLIF(v_row->>'organization_id', '')::uuid;

  IF v_org IS NULL AND v_row ? 'company_id' AND NULLIF(v_row->>'company_id', '') IS NOT NULL THEN
    v_org := public.organization_for_company((v_row->>'company_id')::uuid);
  END IF;

  IF v_org IS NULL AND v_row ? 'vehicle_id' AND NULLIF(v_row->>'vehicle_id', '') IS NOT NULL THEN
    SELECT organization_id INTO v_org
      FROM public.vehicles
     WHERE id = (v_row->>'vehicle_id')::uuid;
  END IF;

  IF v_org IS NULL THEN
    v_org := public.current_organization_id();
  END IF;

  NEW.organization_id := v_org;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
  v_tables text[] := ARRAY[
    'companies',
    'vehicles',
    'cases',
    'case_activities',
    'case_payments',
    'case_shops',
    'service_stops',
    'payments',
    'shops',
    'vehicle_inspections',
    'weekly_inspections',
    'driver_shifts',
    'shifts',
    'attachments',
    'bin_items',
    'activity_logs',
    'activity_events',
    'operational_outcomes',
    'case_status_configs',
    'expense_categories',
    'workflow_statuses',
    'inspection_statuses',
    'access_requests',
    'company_branding',
    'vehicle_events'
  ];
BEGIN
  FOREACH t IN ARRAY v_tables LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_organization ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_organization BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_assign_organization_id()',
      t,
      t
    );
  END LOOP;
END $$;

-- Profiles are keyed by auth user id; inherit from the pending access request
-- so a request carries the invite-link organization onto the profile.
CREATE OR REPLACE FUNCTION public.tg_assign_profile_organization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.organization_id IS NULL THEN
    SELECT ar.organization_id INTO NEW.organization_id
      FROM public.access_requests ar
     WHERE ar.user_id = NEW.id
     ORDER BY ar.created_at DESC
     LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_organization ON public.profiles;
CREATE TRIGGER trg_profiles_organization
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_assign_profile_organization();

-- The owner account's tenant follows its organization_id directly (an owner
-- account is tenant-level, so company_id may legitimately be NULL).
CREATE OR REPLACE FUNCTION public.tg_assign_owner_organization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.organization_id IS NULL AND NEW.company_id IS NOT NULL THEN
    NEW.organization_id := public.organization_for_company(NEW.company_id);
  END IF;
  IF NEW.organization_id IS NULL THEN
    NEW.organization_id := public.primary_organization_id();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_owner_accounts_organization ON public.owner_accounts;
CREATE TRIGGER trg_owner_accounts_organization
  BEFORE INSERT OR UPDATE ON public.owner_accounts
  FOR EACH ROW EXECUTE FUNCTION public.tg_assign_owner_organization();

-- ============================================================================
-- 7. PER-ORG DEFAULTS (blank slate, but usable on day one)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.seed_organization_defaults(p_org_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_primary uuid := public.primary_organization_id();
BEGIN
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'invalid_organization';
  END IF;

  -- Workflow statuses are cloned from the primary tenant's defaults, with ids
  -- namespaced per organization (the id column is a global text primary key).
  IF to_regclass('public.workflow_statuses') IS NOT NULL THEN
    INSERT INTO public.workflow_statuses (id, name, color, "order", is_final, organization_id)
    SELECT p_org_id::text || ':' || ws.id, ws.name, ws.color, ws."order", ws.is_final, p_org_id
      FROM public.workflow_statuses ws
     WHERE ws.organization_id = v_primary
       AND NOT EXISTS (
         SELECT 1 FROM public.workflow_statuses x
          WHERE x.organization_id = p_org_id AND x.name = ws.name
       )
     ORDER BY ws."order";
  END IF;

  IF to_regclass('public.inspection_statuses') IS NOT NULL THEN
    INSERT INTO public.inspection_statuses (id, name, color, is_final, organization_id)
    SELECT p_org_id::text || ':' || s.id, s.name, s.color, s.is_final, p_org_id
      FROM public.inspection_statuses s
     WHERE s.organization_id = v_primary
       AND NOT EXISTS (
         SELECT 1 FROM public.inspection_statuses x
          WHERE x.organization_id = p_org_id AND x.name = s.name
       );
  END IF;

  IF to_regclass('public.operational_outcomes') IS NOT NULL THEN
    INSERT INTO public.operational_outcomes (id, name, organization_id)
    SELECT p_org_id::text || ':' || o.id, o.name, p_org_id
      FROM public.operational_outcomes o
     WHERE o.organization_id = v_primary
       AND NOT EXISTS (
         SELECT 1 FROM public.operational_outcomes x
          WHERE x.organization_id = p_org_id AND x.name = o.name
       );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.seed_organization_defaults(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seed_organization_defaults(uuid) TO service_role;

-- ============================================================================
-- 8. WORKER SIGNUP / INVITE CLAIM (/auth?org=<slug>)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.claim_organization_access(p_org_slug text DEFAULT NULL)
RETURNS TABLE(
  organization_id uuid,
  organization_name text,
  organization_slug text,
  status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org public.organizations%ROWTYPE;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF p_org_slug IS NOT NULL AND btrim(p_org_slug) <> '' THEN
    SELECT * INTO v_org
      FROM public.organizations
     WHERE slug = lower(btrim(p_org_slug))
     LIMIT 1;

    IF v_org.id IS NULL THEN
      RAISE EXCEPTION 'organization_not_found';
    END IF;
    IF v_org.status <> 'active' THEN
      RAISE EXCEPTION 'organization_suspended';
    END IF;
  ELSE
    -- No invite slug: keep the tenant already attached to this account.
    SELECT o.* INTO v_org
      FROM public.access_requests ar
      JOIN public.organizations o ON o.id = ar.organization_id
     WHERE ar.user_id = v_uid
     ORDER BY ar.created_at DESC
     LIMIT 1;
  END IF;

  IF v_org.id IS NULL THEN
    RETURN;
  END IF;

  -- Only ever fill an empty scope: an existing tenant attachment is final.
  UPDATE public.access_requests
     SET organization_id = v_org.id
   WHERE user_id = v_uid
     AND organization_id IS NULL;

  UPDATE public.profiles
     SET organization_id = v_org.id
   WHERE id = v_uid
     AND organization_id IS NULL;

  IF NOT EXISTS (
    SELECT 1 FROM public.access_requests ar WHERE ar.user_id = v_uid
  ) THEN
    INSERT INTO public.access_requests (
      user_id, email, display_name, auth_provider, status, organization_id, company_id
    )
    SELECT
      p.id,
      COALESCE(p.email, ''),
      COALESCE(NULLIF(p.display_name, ''), split_part(COALESCE(p.email, ''), '@', 1)),
      COALESCE(p.auth_provider, 'email'),
      'pending',
      v_org.id,
      (SELECT id FROM public.companies
        WHERE organization_id = v_org.id
        ORDER BY created_at ASC, id ASC
        LIMIT 1)
      FROM public.profiles p
     WHERE p.id = v_uid;

    IF NOT FOUND THEN
      INSERT INTO public.access_requests (
        user_id, email, display_name, auth_provider, status, organization_id
      )
      VALUES (v_uid, '', '', 'email', 'pending', v_org.id);
    END IF;
  END IF;

  SELECT ar.status INTO v_status
    FROM public.access_requests ar
   WHERE ar.user_id = v_uid
   ORDER BY ar.created_at DESC
   LIMIT 1;

  RETURN QUERY
    SELECT v_org.id, v_org.name, v_org.slug, COALESCE(v_status, 'pending');
END;
$$;

REVOKE ALL ON FUNCTION public.claim_organization_access(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_organization_access(text)
  TO authenticated, service_role;

-- ============================================================================
-- 9. DEV COMMAND CENTER RPCS (service_role only)
-- ============================================================================

-- Provision a tenant: organizations + owner account + branding + defaults.
-- CRITICAL: this function never touches public.companies. A new organization
-- always starts with zero carriers, trucks, trailers and cases.
CREATE OR REPLACE FUNCTION public.admin_provision_organization(
  p_name text,
  p_slug text,
  p_username text,
  p_temp_password text,
  p_security_word text
)
RETURNS TABLE(organization_id uuid, organization_slug text, owner_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_org uuid;
  v_owner uuid;
BEGIN
  IF v_name = '' THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN RAISE EXCEPTION 'invalid_slug'; END IF;
  IF v_username !~ '^[a-z0-9._-]{3,64}$' THEN RAISE EXCEPTION 'invalid_username'; END IF;
  IF p_temp_password IS NULL OR length(p_temp_password) < 12 THEN
    RAISE EXCEPTION 'password_too_short';
  END IF;
  IF p_security_word IS NULL OR length(btrim(p_security_word)) < 4 THEN
    RAISE EXCEPTION 'security_word_too_short';
  END IF;

  IF EXISTS (SELECT 1 FROM public.organizations o WHERE o.slug = v_slug) THEN
    RAISE EXCEPTION 'slug_taken';
  END IF;
  IF EXISTS (SELECT 1 FROM public.owner_accounts oa WHERE oa.username = v_username) THEN
    RAISE EXCEPTION 'username_taken';
  END IF;

  INSERT INTO public.organizations (name, slug, status)
  VALUES (v_name, v_slug, 'active')
  RETURNING id INTO v_org;

  -- Owners are tenant-level: company_id stays NULL (they own every carrier
  -- they create inside /companies). The security word is stored up front, so
  -- the first sign-in asks the owner to verify it (second factor) and to
  -- replace the temporary password.
  INSERT INTO public.owner_accounts (
    username,
    password_hash,
    must_change_password,
    company_id,
    organization_id,
    security_word_required,
    security_word_hash
  )
  VALUES (
    v_username,
    crypt(p_temp_password, gen_salt('bf', 10)),
    true,
    NULL,
    v_org,
    true,
    crypt(btrim(p_security_word), gen_salt('bf', 10))
  )
  RETURNING id INTO v_owner;

  INSERT INTO public.company_branding (name, organization_id)
  VALUES (v_name, v_org)
  ON CONFLICT DO NOTHING;

  PERFORM public.seed_organization_defaults(v_org);

  RETURN QUERY SELECT v_org, v_slug, v_owner;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_provision_organization(text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_provision_organization(text, text, text, text, text)
  TO service_role;

-- Single-pass directory with every command-center metric.
CREATE OR REPLACE FUNCTION public.admin_organization_directory()
RETURNS TABLE(
  id uuid,
  name text,
  slug text,
  status text,
  created_at timestamptz,
  owner_id uuid,
  owner_username text,
  owner_health text,
  staff_count bigint,
  companies_count bigint,
  trucks_count bigint,
  trailers_count bigint,
  active_cases_count bigint,
  total_cases_count bigint,
  pending_requests_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    o.id,
    o.name,
    o.slug,
    o.status,
    o.created_at,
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
    (SELECT count(DISTINCT ar.user_id)
       FROM public.access_requests ar
      WHERE ar.organization_id = o.id
        AND lower(ar.status) = 'approved'),
    (SELECT count(*) FROM public.companies c
      WHERE c.organization_id = o.id AND c.deleted_at IS NULL),
    (SELECT count(*) FROM public.vehicles v
      WHERE v.organization_id = o.id
        AND v.deleted_at IS NULL
        AND v.type NOT ILIKE '%trailer%'),
    (SELECT count(*) FROM public.vehicles v
      WHERE v.organization_id = o.id
        AND v.deleted_at IS NULL
        AND v.type ILIKE '%trailer%'),
    (SELECT count(*) FROM public.cases ca
      WHERE ca.organization_id = o.id
        AND ca.deleted_at IS NULL
        AND ca.done_date IS NULL),
    (SELECT count(*) FROM public.cases ca
      WHERE ca.organization_id = o.id AND ca.deleted_at IS NULL),
    (SELECT count(*) FROM public.access_requests ar
      WHERE ar.organization_id = o.id AND lower(ar.status) = 'pending')
  FROM public.organizations o
  LEFT JOIN LATERAL (
    SELECT oa2.id, oa2.username, oa2.must_change_password,
           oa2.security_word_required, oa2.security_word_hash
      FROM public.owner_accounts oa2
     WHERE oa2.organization_id = o.id
     ORDER BY oa2.created_at DESC
     LIMIT 1
  ) oa ON true
  ORDER BY o.created_at ASC, o.id ASC;
$$;

REVOKE ALL ON FUNCTION public.admin_organization_directory()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_organization_directory() TO service_role;

-- Suspend / reactivate a tenant. Suspending keeps every row; sign-in, invite
-- claims and the invite link are refused while the status is not 'active'.
CREATE OR REPLACE FUNCTION public.admin_set_organization_status(
  p_organization_id uuid,
  p_status text
)
RETURNS TABLE(id uuid, status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF p_status NOT IN ('active', 'suspended') THEN
    RAISE EXCEPTION 'invalid_status';
  END IF;

  UPDATE public.organizations
     SET status = p_status, updated_at = now()
   WHERE id = p_organization_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'organization_not_found'; END IF;

  -- Suspending a tenant revokes its owner sessions immediately.
  IF p_status <> 'active' THEN
    UPDATE public.owner_sessions s
       SET revoked_at = now()
     WHERE s.revoked_at IS NULL
       AND s.owner_id IN (
         SELECT oa.id FROM public.owner_accounts oa
          WHERE oa.organization_id = p_organization_id
       );
  END IF;

  RETURN QUERY
    SELECT o.id, o.status FROM public.organizations o WHERE o.id = p_organization_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_organization_status(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_organization_status(uuid, text) TO service_role;

-- ============================================================================
-- 10. OWNER PORTAL: TENANT METRICS FOR ONE ORGANIZATION
-- ============================================================================

CREATE OR REPLACE FUNCTION public.owner_organization_metrics(p_token text)
RETURNS TABLE(
  organization_id uuid,
  organization_name text,
  organization_slug text,
  staff_count bigint,
  companies_count bigint,
  vehicles_count bigint,
  active_cases_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_org uuid := public.owner_organization_id(p_token);
BEGIN
  IF v_org IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    o.id,
    o.name,
    o.slug,
    (SELECT count(DISTINCT ar.user_id) FROM public.access_requests ar
      WHERE ar.organization_id = o.id AND lower(ar.status) = 'approved'),
    (SELECT count(*) FROM public.companies c
      WHERE c.organization_id = o.id AND c.deleted_at IS NULL),
    (SELECT count(*) FROM public.vehicles v
      WHERE v.organization_id = o.id AND v.deleted_at IS NULL),
    (SELECT count(*) FROM public.cases ca
      WHERE ca.organization_id = o.id AND ca.deleted_at IS NULL AND ca.done_date IS NULL)
  FROM public.organizations o
  WHERE o.id = v_org;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_organization_metrics(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_organization_metrics(text) TO service_role;

-- ============================================================================
-- 11. INTEGRITY GUARDS
-- ============================================================================

-- A carrier may never be attached to another tenant's organization through a
-- mismatch between its own organization_id and its rows. Keep the check cheap
-- and forward-only: any row whose carrier belongs to a different organization
-- is corrected to the carrier's tenant.
CREATE OR REPLACE FUNCTION public.tg_enforce_company_organization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_company_org uuid;
BEGIN
  IF NEW.company_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_company_org := public.organization_for_company(NEW.company_id);
  IF v_company_org IS NOT NULL AND NEW.organization_id IS DISTINCT FROM v_company_org THEN
    NEW.organization_id := v_company_org;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
  v_tables text[] := ARRAY['vehicles', 'cases', 'case_shops', 'service_stops', 'access_requests'];
BEGIN
  FOREACH t IN ARRAY v_tables LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_company_org ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_company_org BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_enforce_company_organization()',
      t,
      t
    );
  END LOOP;
END $$;

-- ============================================================================
-- 12. OWNER ANNOUNCEMENTS ARE TENANT-SCOPED
-- ============================================================================
-- Previously the audience was resolved through the owner's carrier company; an
-- owner without a company (the new tenant shape) would have reached every
-- worker on the platform. Recipients are now resolved through the owner's
-- organization only.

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
  v_org uuid;
  v_announcement_id uuid;
  v_user_id uuid;
BEGIN
  v_owner := public.owner_verify_session(p_token);
  IF v_owner IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;

  SELECT organization_id INTO v_org
    FROM public.owner_accounts
   WHERE id = v_owner;

  INSERT INTO public.owner_announcements (owner_id, title, message, send_to_all)
  VALUES (v_owner, p_title, p_message, p_send_to_all)
  RETURNING id INTO v_announcement_id;

  IF p_send_to_all THEN
    FOR v_user_id IN
      SELECT p.id
        FROM public.profiles p
       WHERE v_org IS NOT NULL
         AND p.organization_id = v_org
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
      IF v_org IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.profiles p
         WHERE p.id = v_user_id AND p.organization_id = v_org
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
-- 13. STAFF DIRECTORY IS TENANT-SCOPED
-- ============================================================================
-- The old directory listed every profile on the platform to any staff caller.
-- It now lists only the caller's organization (and nothing for an account that
-- has not been attached to a tenant yet). Same signature and column list, so
-- the existing client hook keeps working.

CREATE OR REPLACE FUNCTION public.list_staff_directory()
RETURNS TABLE (
  id uuid,
  display_name text,
  created_at timestamptz,
  last_seen_at timestamptz,
  online_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id,
         p.display_name,
         p.created_at,
         ls.last_seen_at,
         COALESCE(ls.online_status, 'offline')
    FROM public.profiles p
    LEFT JOIN public.user_last_seen ls ON ls.user_id = p.id
   WHERE private.is_staff(auth.uid())
     AND p.organization_id = public.strict_organization_id()
   ORDER BY p.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.list_staff_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_staff_directory() TO authenticated;

-- ============================================================================
-- POST-MIGRATION VERIFICATION (run manually)
-- ============================================================================
-- Primary tenant + owner credentials intact:
--   SELECT id, name, slug, status FROM public.organizations;
--   SELECT oa.username, oa.organization_id, oa.company_id, oa.security_word_hash IS NOT NULL
--     FROM public.owner_accounts oa;
--
-- Zero data loss: every operational row is scoped.
--   SELECT count(*) FILTER (WHERE organization_id IS NULL) AS unscoped,
--          count(*) AS total
--     FROM public.companies;
--   SELECT count(*) FILTER (WHERE organization_id IS NULL) FROM public.vehicles;
--   SELECT count(*) FILTER (WHERE organization_id IS NULL) FROM public.cases;
--
-- Provisioning an organization must NOT create a carrier (expect 0):
--   SELECT count(*) FROM public.companies
--    WHERE organization_id = (SELECT id FROM public.organizations WHERE slug = 'new-tenant');
--
-- Command-center directory:
--   SELECT * FROM public.admin_organization_directory();
