-- ============================================================================
-- ORGANIZATION ROW-LEVEL SECURITY
-- ============================================================================
-- Runs after 20261123120000_organizations.sql, which adds organization_id to
-- every operational table, backfills it and creates public.strict_organization_id().
--
-- Before this migration the permissive `USING (true)` policies meant a signed-in
-- worker could read any tenant's rows straight from PostgREST, even though the
-- app itself filters by organization. These policies close that hole:
--
--   * an attached worker sees and writes only rows of their own organization;
--   * an account that is not attached to any organization sees nothing;
--   * the dev admin and owner portal use the service role, which bypasses RLS,
--     so provisioning and owner tooling are unaffected;
--   * rows created by the database triggers always land in a tenant, so
--     WITH CHECK passes for normal inserts.
--
-- Safe to re-run: every policy on these tables is dropped and recreated.
-- ============================================================================

DO $$
DECLARE
  t text;
  r record;
  -- Tenant-owned operational tables. Reference data that has no tenant
  -- (app_config, resolution_methods, responsible_party_methods) is untouched.
  org_tables text[] := ARRAY[
    'companies',
    'vehicles',
    'cases',
    'service_stops',
    'case_shops',
    'payments',
    'shops',
    'vehicle_events',
    'weekly_inspections',
    'shifts',
    'attachments',
    'bin_items',
    'activity_logs',
    'activity_events',
    'workflow_statuses',
    'inspection_statuses',
    'operational_outcomes',
    'profiles',
    'access_requests'
  ];
BEGIN
  IF to_regclass('public.organizations') IS NULL THEN
    RAISE EXCEPTION 'run 20261123120000_organizations.sql first';
  END IF;

  FOREACH t IN ARRAY org_tables LOOP
    -- Some listed tables do not exist in every deployment.
    CONTINUE WHEN to_regclass(format('public.%I', t)) IS NULL;
    -- Every table needs the tenant column before it can be scoped.
    CONTINUE WHEN NOT EXISTS (
      SELECT 1
        FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = t
         AND column_name = 'organization_id'
    );

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

    -- Old permissive policies would be OR-ed with the new ones.
    FOR r IN
      SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, t);
    END LOOP;

    IF t = 'profiles' THEN
      -- A person can always read and maintain their own profile row; staff
      -- reads are limited to the tenant.
      EXECUTE format($f$
        CREATE POLICY "tenant reads profiles" ON public.profiles
          FOR SELECT TO authenticated
          USING (
            id = auth.uid()
            OR organization_id = public.strict_organization_id()
          )
      $f$);
      EXECUTE format($f$
        CREATE POLICY "tenant writes profiles" ON public.profiles
          FOR UPDATE TO authenticated
          USING (id = auth.uid() OR organization_id = public.strict_organization_id())
          WITH CHECK (id = auth.uid() OR organization_id = public.strict_organization_id())
      $f$);
      EXECUTE format($f$
        CREATE POLICY "own profile insert" ON public.profiles
          FOR INSERT TO authenticated
          WITH CHECK (id = auth.uid())
      $f$);
    ELSIF t = 'access_requests' THEN
      -- Owners read their queue through the service role; a worker may see and
      -- file their own request only.
      EXECUTE format($f$
        CREATE POLICY "tenant reads access requests" ON public.access_requests
          FOR SELECT TO authenticated
          USING (
            user_id = auth.uid()
            OR organization_id = public.strict_organization_id()
          )
      $f$);
      EXECUTE format($f$
        CREATE POLICY "own request insert" ON public.access_requests
          FOR INSERT TO authenticated
          WITH CHECK (user_id = auth.uid())
      $f$);
      EXECUTE format($f$
        CREATE POLICY "tenant updates access requests" ON public.access_requests
          FOR UPDATE TO authenticated
          USING (organization_id = public.strict_organization_id())
          WITH CHECK (organization_id = public.strict_organization_id())
      $f$);
    ELSE
      EXECUTE format($f$
        CREATE POLICY "tenant read" ON public.%I
          FOR SELECT TO authenticated
          USING (organization_id = public.strict_organization_id())
      $f$, t);
      EXECUTE format($f$
        CREATE POLICY "tenant insert" ON public.%I
          FOR INSERT TO authenticated
          WITH CHECK (organization_id = public.strict_organization_id())
      $f$, t);
      EXECUTE format($f$
        CREATE POLICY "tenant update" ON public.%I
          FOR UPDATE TO authenticated
          USING (organization_id = public.strict_organization_id())
          WITH CHECK (organization_id = public.strict_organization_id())
      $f$, t);
      EXECUTE format($f$
        CREATE POLICY "tenant delete" ON public.%I
          FOR DELETE TO authenticated
          USING (organization_id = public.strict_organization_id())
      $f$, t);
    END IF;
  END LOOP;
END
$$;

-- ============================================================================
-- VERIFY
-- ============================================================================
-- 1. Every table above shows rowsecurity = true:
--      SELECT relname, relrowsecurity FROM pg_class
--       WHERE relname IN ('companies','vehicles','cases','payments','shops');
-- 2. Sign in as a worker of tenant A and run
--      SELECT count(*) FROM public.companies;  -- only tenant A rows
-- 3. Sign in as tenant B's owner worker and confirm the same query returns a
--    different, disjoint set.
