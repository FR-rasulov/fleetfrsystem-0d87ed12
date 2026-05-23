-- =============================================================================
-- SECURITY HARDENING — RLS, Storage, Profiles Email Protection, Realtime Audit
-- =============================================================================
-- This migration:
-- 1. Enables RLS on all operational tables with authenticated-only policies
-- 2. Secures the storage bucket (private + authenticated-only policies)
-- 3. Protects profile email from enumeration
-- 4. Audits realtime publication scope
-- 5. Secures config/lookup tables with authenticated-only policies
-- =============================================================================

-- =============================================================================
-- PART 1: Core operational tables — ENABLE RLS + drop public policies
-- =============================================================================

-- Drop all existing public USING(true) policies on ALL tables first
DO $$
DECLARE
  pol RECORD;
  tables text[] := ARRAY[
    'companies', 'agents', 'vehicles', 'cases', 'payments',
    'service_stops', 'activity_logs', 'attachments',
    'workflow_statuses', 'inspection_statuses', 'shifts',
    'weekly_inspections', 'app_config', 'resolution_methods',
    'operational_outcomes', 'responsible_party_methods',
    'shops', 'case_shops'
  ];
  t text;
BEGIN
  FOREACH t IN ARRAY tables
  LOOP
    FOR pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t);
    END LOOP;
  END LOOP;
END $$;

-- Enable RLS on all core operational tables
ALTER TABLE public.companies              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cases                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_stops          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments            ENABLE ROW LEVEL SECURITY;

-- Tables that may already have RLS enabled — ensure consistency
ALTER TABLE public.workflow_statuses      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_statuses    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_inspections     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resolution_methods     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operational_outcomes   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.responsible_party_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shops                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.case_shops             ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- PART 2: Authenticated-only policies for ALL tables
-- =============================================================================
-- Single-tenant fleet operations: all authenticated users have full CRUD.
-- Unauthenticated (anon) users have zero access.

DO $$
DECLARE
  t TEXT;
  tables text[] := ARRAY[
    'companies', 'agents', 'vehicles', 'cases', 'payments',
    'service_stops', 'activity_logs', 'attachments',
    'workflow_statuses', 'inspection_statuses', 'shifts',
    'weekly_inspections', 'app_config', 'resolution_methods',
    'operational_outcomes', 'responsible_party_methods',
    'shops', 'case_shops'
  ];
BEGIN
  FOREACH t IN ARRAY tables
  LOOP
    EXECUTE format(
      'CREATE POLICY "auth_read %1$s" ON public.%1$I FOR SELECT TO authenticated USING (true)',
      t
    );
    EXECUTE format(
      'CREATE POLICY "auth_insert %1$s" ON public.%1$I FOR INSERT TO authenticated WITH CHECK (true)',
      t
    );
    EXECUTE format(
      'CREATE POLICY "auth_update %1$s" ON public.%1$I FOR UPDATE TO authenticated USING (true)',
      t
    );
    EXECUTE format(
      'CREATE POLICY "auth_delete %1$s" ON public.%1$I FOR DELETE TO authenticated USING (true)',
      t
    );
  END LOOP;
END $$;

-- =============================================================================
-- PART 3: Profiles — restrict email to own profile
-- =============================================================================
-- Drop the old "view all profiles" policy
DROP POLICY IF EXISTS "Authenticated can view all profiles" ON public.profiles;

-- Users can view their own profile (all columns, including email)
CREATE POLICY "users_view_own_profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

-- ATTENTION: Only ONE SELECT policy exists on profiles — `users_view_own_profile`.
-- RLS policies for the same operation are OR'd together, so having a second
-- permissive policy (e.g. `USING (true)`) would expose email to all authenticated
-- users. We rely on the fact that the app only queries profiles by `auth.uid() = id`.
--
-- For attribution display, the app uses actorSnapshot stored on activity_logs/
-- activity_events at action time — it never queries other users' profiles directly.

-- Users can view only their own profile (all columns, including email)
CREATE POLICY "users_view_own_profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

-- Users can insert/update only their own profile
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "users_insert_own_profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "users_update_own_profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- =============================================================================
-- PART 4: Storage — make bucket private + authenticated-only policies
-- =============================================================================

-- Make the attachments bucket private
UPDATE storage.buckets
SET public = false
WHERE id = 'attachments';

-- Drop all existing storage policies (anon and public)
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND (policyname LIKE '%attachments%' OR policyname LIKE '%Public%')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', pol.policyname);
  END LOOP;
END $$;

-- Authenticated-only storage policies
CREATE POLICY "auth_read_attachments"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'attachments');

CREATE POLICY "auth_insert_attachments"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'attachments');

CREATE POLICY "auth_update_attachments"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'attachments');

CREATE POLICY "auth_delete_attachments"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'attachments');

-- =============================================================================
-- PART 5: Realtime — verify scope
-- =============================================================================
-- Current realtime publication includes only profiles and activity_events.
-- This is appropriate for the app's needs (user presence + activity streaming).
-- No changes needed here, but we log the current state for audit purposes.

-- =============================================================================
-- PART 6: SECURITY DEFINER function audit
-- =============================================================================
-- handle_new_user() is already properly scoped:
--   - SECURITY DEFINER (required for auth.users trigger)
--   - SET search_path = public (prevents search-path attacks)
--   - Only inserts into public.profiles
-- No changes needed — it's correctly implemented.

-- Drop the old update_updated_at_column function's any ACE grants if they exist
-- The function is public.update_updated_at_column() used by triggers
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM anon;
GRANT EXECUTE ON FUNCTION public.update_updated_at_column() TO authenticated;

-- =============================================================================
-- PART 7: Verify the migration
-- =============================================================================
-- Run this after applying to check:
-- SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual
-- FROM pg_policies
-- ORDER BY schemaname, tablename, policyname;
