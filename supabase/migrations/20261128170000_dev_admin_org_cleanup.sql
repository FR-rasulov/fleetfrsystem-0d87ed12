-- ============================================================================
-- DEV ADMIN: ORGANIZATION-ONLY TENANCY (RETIRE LEGACY CARRIER ADMIN)
-- ============================================================================
-- Dev Admin used to provision carriers directly as tenants. Organizations are
-- now the only top-level tenant, so the command center must report the owner's
-- ORGANIZATION and must no longer expose carrier-company management:
--
--   organizations (tenant)  ->  companies (carriers created inside /companies)
--
-- This migration:
--   1. Retargets public.admin_owner_accounts() at organization_id.
--   2. Retires the legacy carrier RPCs (admin_provision_company,
--      admin_company_directory, admin_update_company) entirely, so no caller —
--      public, anon, authenticated or service_role — can provision or edit a
--      carrier from the super-admin console.
--
-- Idempotent and safe to re-run.
-- ============================================================================

-- ============================================================================
-- 1. OWNER DIRECTORY IS TENANT-SCOPED
-- ============================================================================

DROP FUNCTION IF EXISTS public.admin_owner_accounts();

CREATE FUNCTION public.admin_owner_accounts()
RETURNS TABLE(
  id uuid,
  username text,
  organization_id uuid,
  organization_name text,
  organization_slug text,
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
    o.id,
    o.name,
    o.slug,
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
  LEFT JOIN public.organizations o ON o.id = oa.organization_id
  ORDER BY o.name NULLS LAST, oa.username;
$$;

REVOKE ALL ON FUNCTION public.admin_owner_accounts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_owner_accounts() TO service_role;

-- ============================================================================
-- 2. RETIRE LEGACY CARRIER-ADMIN RPCs
-- ============================================================================
-- Only owner_accounts survived tenant provisioning as a carrier-shaped console
-- feature; these three are the last way to create or edit a carrier from the
-- dev console. Lock them down first (in case a dependency blocks the drop),
-- then drop them.

DO $$
BEGIN
  IF to_regproc('public.admin_provision_company') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.admin_provision_company(
      text, text, text, text, text, text, text, boolean
    ) FROM PUBLIC, anon, authenticated, service_role;
  END IF;

  IF to_regproc('public.admin_company_directory') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.admin_company_directory()
      FROM PUBLIC, anon, authenticated, service_role;
  END IF;

  IF to_regproc('public.admin_update_company') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.admin_update_company(
      uuid, text, text, text, text, text
    ) FROM PUBLIC, anon, authenticated, service_role;
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.admin_provision_company(
  text, text, text, text, text, text, text, boolean
);
DROP FUNCTION IF EXISTS public.admin_company_directory();
DROP FUNCTION IF EXISTS public.admin_update_company(
  uuid, text, text, text, text, text
);

-- ============================================================================
-- POST-MIGRATION VERIFICATION
-- ============================================================================
-- Owner directory now reports the tenant organization (carrier columns gone):
--   SELECT username, organization_name, organization_slug, health
--     FROM public.admin_owner_accounts();
--
-- Legacy carrier RPCs must be absent (expect 0 rows):
--   SELECT count(*) FROM pg_proc p
--    JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public'
--     AND p.proname IN (
--       'admin_provision_company', 'admin_company_directory', 'admin_update_company'
--     );
