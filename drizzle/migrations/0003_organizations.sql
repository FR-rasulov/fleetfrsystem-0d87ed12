CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organizations_status_check') THEN
    ALTER TABLE public.organizations ADD CONSTRAINT organizations_status_check CHECK (status IN ('active', 'suspended'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organizations_slug_format') THEN
    ALTER TABLE public.organizations ADD CONSTRAINT organizations_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS organizations_status_idx ON public.organizations (status);

CREATE OR REPLACE FUNCTION public.organizations_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_organizations_updated_at ON public.organizations;
CREATE TRIGGER trg_organizations_updated_at BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.organizations_touch_updated_at();

REVOKE ALL ON public.organizations FROM anon, authenticated;
GRANT ALL ON public.organizations TO service_role;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE v_brand text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.organizations) THEN
    SELECT NULLIF(btrim(b.name), '') INTO v_brand FROM public.company_branding b
     ORDER BY b.updated_at DESC NULLS LAST LIMIT 1;
    INSERT INTO public.organizations (name, slug, status)
    VALUES (COALESCE(v_brand, 'FleetOps Core'), 'fleetops-core', 'active');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.primary_organization_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT id FROM public.organizations ORDER BY created_at ASC, id ASC LIMIT 1;
$$;

DO $$
DECLARE
  t text;
  v_tables text[] := ARRAY['companies','vehicles','cases','case_shops','service_stops','payments','shops',
    'weekly_inspections','shifts','attachments','activity_logs','activity_events','operational_outcomes',
    'workflow_statuses','inspection_statuses','owner_accounts','profiles','access_requests','company_branding','vehicle_events'];
BEGIN
  FOREACH t IN ARRAY v_tables LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS organization_id uuid', t);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = t || '_organization_id_fkey') THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE', t, t || '_organization_id_fkey');
    END IF;
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (organization_id)', t || '_organization_id_idx', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.current_organization_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(
    (SELECT p.organization_id FROM public.profiles p WHERE p.id = auth.uid()),
    (SELECT ar.organization_id FROM public.access_requests ar WHERE ar.user_id = auth.uid() ORDER BY ar.created_at DESC LIMIT 1),
    public.primary_organization_id());
$$;

CREATE OR REPLACE FUNCTION public.strict_organization_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(
    (SELECT p.organization_id FROM public.profiles p WHERE p.id = auth.uid()),
    (SELECT ar.organization_id FROM public.access_requests ar
      WHERE ar.user_id = auth.uid() AND ar.organization_id IS NOT NULL ORDER BY ar.created_at DESC LIMIT 1));
$$;
REVOKE ALL ON FUNCTION public.strict_organization_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.strict_organization_id() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.organization_for_company(p_company_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT organization_id FROM public.companies WHERE id = p_company_id;
$$;

CREATE OR REPLACE FUNCTION public.owner_organization_id(p_token text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $$
DECLARE v_owner uuid;
BEGIN
  v_owner := public.owner_verify_session(p_token);
  IF v_owner IS NULL THEN RETURN NULL; END IF;
  RETURN (SELECT organization_id FROM public.owner_accounts WHERE id = v_owner);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_organization_id(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_organization_id(text) TO service_role;

DO $$
DECLARE
  v_primary uuid := public.primary_organization_id();
  t text;
  v_tables text[] := ARRAY['shops','attachments','operational_outcomes','workflow_statuses','inspection_statuses',
    'company_branding','shifts','activity_logs','activity_events'];
BEGIN
  UPDATE public.companies SET organization_id = v_primary WHERE organization_id IS NULL;
  UPDATE public.vehicles v SET organization_id = c.organization_id FROM public.companies c WHERE v.organization_id IS NULL AND v.company_id = c.id;
  UPDATE public.cases ca SET organization_id = c.organization_id FROM public.companies c WHERE ca.organization_id IS NULL AND ca.company_id = c.id;
  UPDATE public.payments p SET organization_id = ca.organization_id FROM public.cases ca WHERE p.organization_id IS NULL AND p.case_id = ca.id;
  UPDATE public.case_shops cs SET organization_id = ca.organization_id FROM public.cases ca WHERE cs.organization_id IS NULL AND cs.case_id = ca.id;
  UPDATE public.service_stops s SET organization_id = ca.organization_id FROM public.cases ca WHERE s.organization_id IS NULL AND s.case_id = ca.id;
  UPDATE public.weekly_inspections wi SET organization_id = v.organization_id FROM public.vehicles v WHERE wi.organization_id IS NULL AND wi.vehicle_id = v.id;
  UPDATE public.vehicle_events ev SET organization_id = v.organization_id FROM public.vehicles v WHERE ev.organization_id IS NULL AND ev.vehicle_id = v.id;
  UPDATE public.access_requests ar SET organization_id = c.organization_id FROM public.companies c WHERE ar.organization_id IS NULL AND ar.company_id = c.id;
  UPDATE public.access_requests SET organization_id = v_primary WHERE organization_id IS NULL;
  UPDATE public.profiles p SET organization_id = ar.organization_id FROM public.access_requests ar WHERE p.organization_id IS NULL AND ar.user_id = p.id AND ar.organization_id IS NOT NULL;
  UPDATE public.profiles SET organization_id = v_primary WHERE organization_id IS NULL;
  UPDATE public.owner_accounts oa SET organization_id = c.organization_id FROM public.companies c WHERE oa.organization_id IS NULL AND oa.company_id = c.id;
  UPDATE public.owner_accounts SET organization_id = v_primary WHERE organization_id IS NULL;
  -- Rows left (e.g. orphan payments) also belong to the primary tenant
  UPDATE public.vehicles SET organization_id = v_primary WHERE organization_id IS NULL;
  UPDATE public.cases SET organization_id = v_primary WHERE organization_id IS NULL;
  UPDATE public.payments SET organization_id = v_primary WHERE organization_id IS NULL;
  UPDATE public.case_shops SET organization_id = v_primary WHERE organization_id IS NULL;
  UPDATE public.service_stops SET organization_id = v_primary WHERE organization_id IS NULL;
  UPDATE public.weekly_inspections SET organization_id = v_primary WHERE organization_id IS NULL;
  UPDATE public.vehicle_events SET organization_id = v_primary WHERE organization_id IS NULL;
  FOREACH t IN ARRAY v_tables LOOP
    EXECUTE format('UPDATE public.%I SET organization_id = $1 WHERE organization_id IS NULL', t) USING v_primary;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.tg_assign_organization_id()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_row jsonb := to_jsonb(NEW);
  v_org uuid;
BEGIN
  v_org := NULLIF(v_row->>'organization_id', '')::uuid;
  IF v_org IS NULL AND v_row ? 'company_id' AND NULLIF(v_row->>'company_id', '') IS NOT NULL THEN
    v_org := public.organization_for_company((v_row->>'company_id')::uuid);
  END IF;
  IF v_org IS NULL AND v_row ? 'vehicle_id' AND NULLIF(v_row->>'vehicle_id', '') IS NOT NULL THEN
    SELECT organization_id INTO v_org FROM public.vehicles WHERE id = (v_row->>'vehicle_id')::uuid;
  END IF;
  IF v_org IS NULL AND v_row ? 'case_id' AND NULLIF(v_row->>'case_id', '') IS NOT NULL THEN
    SELECT organization_id INTO v_org FROM public.cases WHERE id = (v_row->>'case_id')::uuid;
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
  v_tables text[] := ARRAY['companies','vehicles','cases','case_shops','service_stops','payments','shops',
    'weekly_inspections','shifts','attachments','activity_logs','activity_events','operational_outcomes',
    'workflow_statuses','inspection_statuses','access_requests','company_branding','vehicle_events'];
BEGIN
  FOREACH t IN ARRAY v_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_organization ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_organization BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_assign_organization_id()', t, t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.tg_assign_profile_organization()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.organization_id IS NULL THEN
    SELECT ar.organization_id INTO NEW.organization_id FROM public.access_requests ar
     WHERE ar.user_id = NEW.id ORDER BY ar.created_at DESC LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_profiles_organization ON public.profiles;
CREATE TRIGGER trg_profiles_organization BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_assign_profile_organization();

CREATE OR REPLACE FUNCTION public.tg_assign_owner_organization()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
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
CREATE TRIGGER trg_owner_accounts_organization BEFORE INSERT OR UPDATE ON public.owner_accounts
  FOR EACH ROW EXECUTE FUNCTION public.tg_assign_owner_organization();

-- New signups: access request carries the org from the invite claim later; profile follows it.
CREATE OR REPLACE FUNCTION public.seed_organization_defaults(p_org_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_primary uuid := public.primary_organization_id();
BEGIN
  IF p_org_id IS NULL THEN RAISE EXCEPTION 'invalid_organization'; END IF;
  INSERT INTO public.workflow_statuses (id, name, color, "order", is_final, organization_id)
  SELECT p_org_id::text || ':' || ws.id, ws.name, ws.color, ws."order", ws.is_final, p_org_id
    FROM public.workflow_statuses ws
   WHERE ws.organization_id = v_primary
     AND NOT EXISTS (SELECT 1 FROM public.workflow_statuses x WHERE x.organization_id = p_org_id AND x.name = ws.name);
  INSERT INTO public.inspection_statuses (id, name, color, is_final, organization_id)
  SELECT p_org_id::text || ':' || s.id, s.name, s.color, s.is_final, p_org_id
    FROM public.inspection_statuses s
   WHERE s.organization_id = v_primary
     AND NOT EXISTS (SELECT 1 FROM public.inspection_statuses x WHERE x.organization_id = p_org_id AND x.name = s.name);
  INSERT INTO public.operational_outcomes (id, name, organization_id)
  SELECT p_org_id::text || ':' || o.id, o.name, p_org_id
    FROM public.operational_outcomes o
   WHERE o.organization_id = v_primary
     AND NOT EXISTS (SELECT 1 FROM public.operational_outcomes x WHERE x.organization_id = p_org_id AND x.name = o.name);
END;
$$;
REVOKE ALL ON FUNCTION public.seed_organization_defaults(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seed_organization_defaults(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_organization_access(p_org_slug text DEFAULT NULL)
RETURNS TABLE(organization_id uuid, organization_name text, organization_slug text, status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org public.organizations%ROWTYPE;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF p_org_slug IS NOT NULL AND btrim(p_org_slug) <> '' THEN
    SELECT * INTO v_org FROM public.organizations o WHERE o.slug = lower(btrim(p_org_slug)) LIMIT 1;
    IF v_org.id IS NULL THEN RAISE EXCEPTION 'organization_not_found'; END IF;
    IF v_org.status <> 'active' THEN RAISE EXCEPTION 'organization_suspended'; END IF;
  ELSE
    SELECT o.* INTO v_org FROM public.access_requests ar
      JOIN public.organizations o ON o.id = ar.organization_id
     WHERE ar.user_id = v_uid ORDER BY ar.created_at DESC LIMIT 1;
  END IF;
  IF v_org.id IS NULL THEN RETURN; END IF;

  UPDATE public.access_requests ar SET organization_id = v_org.id WHERE ar.user_id = v_uid AND ar.organization_id IS NULL;
  UPDATE public.profiles p SET organization_id = v_org.id WHERE p.id = v_uid AND p.organization_id IS NULL;

  IF NOT EXISTS (SELECT 1 FROM public.access_requests ar WHERE ar.user_id = v_uid) THEN
    INSERT INTO public.access_requests (user_id, email, display_name, auth_provider, status, organization_id)
    SELECT p.id, COALESCE(p.email, ''),
      COALESCE(NULLIF(p.display_name, ''), split_part(COALESCE(p.email, ''), '@', 1)),
      COALESCE(p.auth_provider, 'email'), 'pending', v_org.id
      FROM public.profiles p WHERE p.id = v_uid;
    IF NOT FOUND THEN
      INSERT INTO public.access_requests (user_id, email, display_name, auth_provider, status, organization_id)
      VALUES (v_uid, '', '', 'email', 'pending', v_org.id);
    END IF;
  END IF;

  SELECT ar.status INTO v_status FROM public.access_requests ar WHERE ar.user_id = v_uid ORDER BY ar.created_at DESC LIMIT 1;
  RETURN QUERY SELECT v_org.id, v_org.name, v_org.slug, COALESCE(v_status, 'pending');
END;
$$;
REVOKE ALL ON FUNCTION public.claim_organization_access(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_organization_access(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_provision_organization(
  p_name text, p_slug text, p_username text, p_temp_password text, p_security_word text)
RETURNS TABLE(organization_id uuid, organization_slug text, owner_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $$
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
  IF p_temp_password IS NULL OR length(p_temp_password) < 12 THEN RAISE EXCEPTION 'password_too_short'; END IF;
  IF p_security_word IS NULL OR length(btrim(p_security_word)) < 4 THEN RAISE EXCEPTION 'security_word_too_short'; END IF;
  IF EXISTS (SELECT 1 FROM public.organizations o WHERE o.slug = v_slug) THEN RAISE EXCEPTION 'slug_taken'; END IF;
  IF EXISTS (SELECT 1 FROM public.owner_accounts oa WHERE oa.username = v_username) THEN RAISE EXCEPTION 'username_taken'; END IF;

  INSERT INTO public.organizations (name, slug, status) VALUES (v_name, v_slug, 'active') RETURNING id INTO v_org;

  INSERT INTO public.owner_accounts (username, password_hash, must_change_password, company_id, organization_id, security_word_required, security_word_hash)
  VALUES (v_username, crypt(p_temp_password, gen_salt('bf', 10)), true, NULL, v_org, true, crypt(btrim(p_security_word), gen_salt('bf', 10)))
  RETURNING id INTO v_owner;

  INSERT INTO public.company_branding (name, organization_id) VALUES (v_name, v_org) ON CONFLICT DO NOTHING;
  PERFORM public.seed_organization_defaults(v_org);
  RETURN QUERY SELECT v_org, v_slug, v_owner;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_provision_organization(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_provision_organization(text, text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_organization_directory()
RETURNS TABLE(id uuid, name text, slug text, status text, created_at timestamptz, owner_id uuid, owner_username text,
  owner_health text, staff_count bigint, companies_count bigint, trucks_count bigint, trailers_count bigint,
  active_cases_count bigint, total_cases_count bigint, pending_requests_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT o.id, o.name, o.slug, o.status, o.created_at, oa.id, oa.username,
    CASE
      WHEN oa.id IS NULL THEN 'Pending Setup'
      WHEN EXISTS (SELECT 1 FROM public.owner_login_attempts la WHERE lower(la.username) = lower(oa.username)
        AND la.success = false AND la.created_at > now() - interval '15 minutes') THEN 'Locked'
      WHEN oa.must_change_password OR (COALESCE(oa.security_word_required, true) AND oa.security_word_hash IS NULL) THEN 'Pending Setup'
      ELSE 'Active' END,
    (SELECT count(DISTINCT ar.user_id) FROM public.access_requests ar WHERE ar.organization_id = o.id AND lower(ar.status) = 'approved'),
    (SELECT count(*) FROM public.companies c WHERE c.organization_id = o.id AND c.deleted_at IS NULL),
    (SELECT count(*) FROM public.vehicles v WHERE v.organization_id = o.id AND v.deleted_at IS NULL AND v.type NOT ILIKE '%trailer%'),
    (SELECT count(*) FROM public.vehicles v WHERE v.organization_id = o.id AND v.deleted_at IS NULL AND v.type ILIKE '%trailer%'),
    (SELECT count(*) FROM public.cases ca WHERE ca.organization_id = o.id AND ca.deleted_at IS NULL AND ca.done_date IS NULL),
    (SELECT count(*) FROM public.cases ca WHERE ca.organization_id = o.id AND ca.deleted_at IS NULL),
    (SELECT count(*) FROM public.access_requests ar WHERE ar.organization_id = o.id AND lower(ar.status) = 'pending')
  FROM public.organizations o
  LEFT JOIN LATERAL (
    SELECT oa2.id, oa2.username, oa2.must_change_password, oa2.security_word_required, oa2.security_word_hash
      FROM public.owner_accounts oa2 WHERE oa2.organization_id = o.id ORDER BY oa2.created_at DESC LIMIT 1
  ) oa ON true
  ORDER BY o.created_at ASC, o.id ASC;
$$;
REVOKE ALL ON FUNCTION public.admin_organization_directory() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_organization_directory() TO service_role;

CREATE OR REPLACE FUNCTION public.admin_set_organization_status(p_organization_id uuid, p_status text)
RETURNS TABLE(id uuid, status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF p_status NOT IN ('active', 'suspended') THEN RAISE EXCEPTION 'invalid_status'; END IF;
  UPDATE public.organizations o SET status = p_status, updated_at = now() WHERE o.id = p_organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'organization_not_found'; END IF;
  IF p_status <> 'active' THEN
    UPDATE public.owner_sessions s SET revoked_at = now()
     WHERE s.revoked_at IS NULL AND s.owner_id IN (SELECT oa.id FROM public.owner_accounts oa WHERE oa.organization_id = p_organization_id);
  END IF;
  RETURN QUERY SELECT o.id, o.status FROM public.organizations o WHERE o.id = p_organization_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_organization_status(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_organization_status(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.owner_organization_metrics(p_token text)
RETURNS TABLE(organization_id uuid, organization_name text, organization_slug text, staff_count bigint,
  companies_count bigint, vehicles_count bigint, active_cases_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_org uuid := public.owner_organization_id(p_token);
BEGIN
  IF v_org IS NULL THEN RETURN; END IF;
  RETURN QUERY
  SELECT o.id, o.name, o.slug,
    (SELECT count(DISTINCT ar.user_id) FROM public.access_requests ar WHERE ar.organization_id = o.id AND lower(ar.status) = 'approved'),
    (SELECT count(*) FROM public.companies c WHERE c.organization_id = o.id AND c.deleted_at IS NULL),
    (SELECT count(*) FROM public.vehicles v WHERE v.organization_id = o.id AND v.deleted_at IS NULL),
    (SELECT count(*) FROM public.cases ca WHERE ca.organization_id = o.id AND ca.deleted_at IS NULL AND ca.done_date IS NULL)
  FROM public.organizations o WHERE o.id = v_org;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_organization_metrics(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_organization_metrics(text) TO service_role;

CREATE OR REPLACE FUNCTION public.owner_create_announcement(
  p_token text, p_title text, p_message text, p_send_to_all boolean, p_recipient_ids uuid[], p_excluded_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_owner uuid; v_org uuid; v_announcement_id uuid; v_user_id uuid;
BEGIN
  v_owner := public.owner_verify_session(p_token);
  IF v_owner IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT organization_id INTO v_org FROM public.owner_accounts WHERE id = v_owner;
  INSERT INTO public.owner_announcements (owner_id, title, message, send_to_all)
  VALUES (v_owner, p_title, p_message, p_send_to_all) RETURNING id INTO v_announcement_id;
  IF p_send_to_all THEN
    FOR v_user_id IN SELECT p.id FROM public.profiles p WHERE v_org IS NOT NULL AND p.organization_id = v_org LOOP
      INSERT INTO public.owner_announcement_recipients (announcement_id, recipient_user_id, excluded)
      VALUES (v_announcement_id, v_user_id, COALESCE(v_user_id = ANY(p_excluded_ids), false));
    END LOOP;
  ELSE
    FOREACH v_user_id IN ARRAY COALESCE(p_recipient_ids, ARRAY[]::uuid[]) LOOP
      IF v_org IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_user_id AND p.organization_id = v_org) THEN
        INSERT INTO public.owner_announcement_recipients (announcement_id, recipient_user_id)
        VALUES (v_announcement_id, v_user_id) ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;
  INSERT INTO public.in_app_notifications (user_id, title, message, type)
  SELECT recipient_user_id, p_title, p_message, 'announcement'
    FROM public.owner_announcement_recipients WHERE announcement_id = v_announcement_id AND excluded = false;
  RETURN v_announcement_id;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_create_announcement(text, text, text, boolean, uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_create_announcement(text, text, text, boolean, uuid[], uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.list_staff_directory()
RETURNS TABLE (id uuid, display_name text, created_at timestamptz, last_seen_at timestamptz, online_status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.display_name, p.created_at, ls.last_seen_at, COALESCE(ls.online_status, 'offline')
    FROM public.profiles p
    LEFT JOIN public.user_last_seen ls ON ls.user_id = p.id
   WHERE private.is_staff(auth.uid())
     AND p.organization_id = public.strict_organization_id()
   ORDER BY p.created_at ASC;
$$;
REVOKE ALL ON FUNCTION public.list_staff_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_staff_directory() TO authenticated;