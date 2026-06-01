
-- =========================================================
-- Security hardening: restrict all operational tables to
-- authenticated users only; remove broad public policies.
-- =========================================================

-- Helper: drop all existing policies on a table
DO $$
DECLARE
  r record;
  tbls text[] := ARRAY[
    'activity_logs','agents','attachments','cases','companies',
    'payments','vehicles','service_stops','workflow_statuses',
    'inspection_statuses','shifts','responsible_party_methods',
    'operational_outcomes','resolution_methods','app_config',
    'weekly_inspections','case_shops','shops'
  ];
  t text;
BEGIN
  FOREACH t IN ARRAY tbls LOOP
    FOR r IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, t);
    END LOOP;
  END LOOP;
END $$;

-- Enable RLS on tables that had it disabled
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cases         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_stops ENABLE ROW LEVEL SECURITY;

-- Create authenticated-only CRUD policies for each operational table
DO $$
DECLARE
  tbls text[] := ARRAY[
    'activity_logs','agents','attachments','cases','companies',
    'payments','vehicles','service_stops','workflow_statuses',
    'inspection_statuses','shifts','responsible_party_methods',
    'operational_outcomes','resolution_methods','app_config',
    'weekly_inspections','case_shops','shops'
  ];
  t text;
BEGIN
  FOREACH t IN ARRAY tbls LOOP
    EXECUTE format($f$CREATE POLICY "auth_select_%1$s" ON public.%1$I FOR SELECT TO authenticated USING (true)$f$, t);
    EXECUTE format($f$CREATE POLICY "auth_insert_%1$s" ON public.%1$I FOR INSERT TO authenticated WITH CHECK (true)$f$, t);
    EXECUTE format($f$CREATE POLICY "auth_update_%1$s" ON public.%1$I FOR UPDATE TO authenticated USING (true) WITH CHECK (true)$f$, t);
    EXECUTE format($f$CREATE POLICY "auth_delete_%1$s" ON public.%1$I FOR DELETE TO authenticated USING (true)$f$, t);
  END LOOP;
END $$;

-- Re-grant explicit privileges (drop anon, keep authenticated + service_role)
DO $$
DECLARE
  tbls text[] := ARRAY[
    'activity_logs','agents','attachments','cases','companies',
    'payments','vehicles','service_stops','workflow_statuses',
    'inspection_statuses','shifts','responsible_party_methods',
    'operational_outcomes','resolution_methods','app_config',
    'weekly_inspections','case_shops','shops'
  ];
  t text;
BEGIN
  FOREACH t IN ARRAY tbls LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- =========================================================
-- Storage: attachments bucket — restrict writes to
-- authenticated, prevent public listing. Files remain
-- accessible via public URL (bucket stays public) so existing
-- logo / file links keep working.
-- =========================================================
DROP POLICY IF EXISTS "Public delete attachments" ON storage.objects;
DROP POLICY IF EXISTS "Public read attachments"   ON storage.objects;
DROP POLICY IF EXISTS "Public update attachments" ON storage.objects;
DROP POLICY IF EXISTS "Public upload attachments" ON storage.objects;

CREATE POLICY "auth_read_attachments_objects"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'attachments');

CREATE POLICY "auth_insert_attachments_objects"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'attachments');

CREATE POLICY "auth_update_attachments_objects"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'attachments')
  WITH CHECK (bucket_id = 'attachments');

CREATE POLICY "auth_delete_attachments_objects"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'attachments');

-- =========================================================
-- Realtime: stop broadcasting profile changes (prevents
-- email/avatar leakage to other authenticated users).
-- activity_events stays in publication (uses immutable
-- actor snapshots, no live email lookups).
-- =========================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'profiles'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.profiles';
  END IF;
END $$;

-- =========================================================
-- SECURITY DEFINER functions: revoke EXECUTE from API roles.
-- These are trigger-only functions and should never be
-- callable through PostgREST.
-- =========================================================
REVOKE EXECUTE ON FUNCTION public.handle_new_user()        FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
