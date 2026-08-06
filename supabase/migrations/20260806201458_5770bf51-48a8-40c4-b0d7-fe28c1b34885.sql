-- =========================================================
-- 1. Role model
-- =========================================================
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'worker');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users read own roles" ON public.user_roles;
CREATE POLICY "users read own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id);
$$;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated, service_role;

-- Backfill: keep every current user working; oldest account becomes admin.
INSERT INTO public.user_roles (user_id, role)
SELECT p.id, 'worker'::public.app_role FROM public.profiles p
ON CONFLICT (user_id, role) DO NOTHING;

INSERT INTO public.user_roles (user_id, role)
SELECT p.id, 'admin'::public.app_role FROM public.profiles p
ORDER BY p.created_at ASC LIMIT 1
ON CONFLICT (user_id, role) DO NOTHING;

-- =========================================================
-- 2. Business tables: staff-gated instead of "any signed-in user"
-- =========================================================
DO $$
DECLARE
  t text;
  p record;
  admin_delete_tables text[] := ARRAY['cases','companies','vehicles','payments'];
  tables text[] := ARRAY[
    'cases','companies','vehicles','payments','shops','attachments','agents','shifts',
    'activity_logs','case_shops','service_stops','weekly_inspections','vehicle_events',
    'app_config','inspection_statuses','operational_outcomes','resolution_methods',
    'responsible_party_methods','workflow_statuses'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename=t) THEN
      CONTINUE;
    END IF;

    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_staff(auth.uid()))',
      'staff_select_' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_staff(auth.uid()))',
      'staff_insert_' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()))',
      'staff_update_' || t, t);

    IF t = ANY(admin_delete_tables) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.has_role(auth.uid(), ''admin''))',
        'admin_delete_' || t, t);
    ELSE
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_staff(auth.uid()))',
        'staff_delete_' || t, t);
    END IF;
  END LOOP;
END $$;

-- =========================================================
-- 3. Personal data: own row only (admins may see all)
-- =========================================================
DROP POLICY IF EXISTS "Authenticated can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_self_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "auth read all last seen" ON public.user_last_seen;
DROP POLICY IF EXISTS "last_seen_select_self_or_admin" ON public.user_last_seen;
CREATE POLICY "last_seen_select_self_or_admin" ON public.user_last_seen
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Authenticated can view activity" ON public.activity_events;
DROP POLICY IF EXISTS "activity_events_select_self_or_admin" ON public.activity_events;
CREATE POLICY "activity_events_select_self_or_admin" ON public.activity_events
  FOR SELECT TO authenticated
  USING (auth.uid() = actor_id OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "auth read activity stream" ON public.user_activity_logs;
DROP POLICY IF EXISTS "user_activity_logs_select_self_or_admin" ON public.user_activity_logs;
CREATE POLICY "user_activity_logs_select_self_or_admin" ON public.user_activity_logs
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

-- =========================================================
-- 4. Owner credential tables: no API access at all
-- =========================================================
ALTER TABLE public.owner_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.owner_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_sessions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_accounts FROM anon, authenticated;
REVOKE ALL ON public.owner_sessions FROM anon, authenticated;
GRANT ALL ON public.owner_accounts TO service_role;
GRANT ALL ON public.owner_sessions TO service_role;

DROP POLICY IF EXISTS "owner_accounts_no_access" ON public.owner_accounts;
CREATE POLICY "owner_accounts_no_access" ON public.owner_accounts
  FOR SELECT TO authenticated USING (false);
DROP POLICY IF EXISTS "owner_sessions_no_access" ON public.owner_sessions;
CREATE POLICY "owner_sessions_no_access" ON public.owner_sessions
  FOR SELECT TO authenticated USING (false);

-- Owner announcements are owner-managed; workers read them through recipients only
REVOKE ALL ON public.owner_announcements FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.owner_announcements FROM authenticated;

-- =========================================================
-- 5. SECURITY DEFINER owner RPCs are no longer client-callable
-- =========================================================
REVOKE ALL ON FUNCTION public.owner_login(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_logout(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_verify_session(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_change_password(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_create_announcement(text, text, text, boolean, uuid[], uuid[])
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.owner_login(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_logout(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_verify_session(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_change_password(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_create_announcement(text, text, text, boolean, uuid[], uuid[])
  TO service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- =========================================================
-- 6. Storage: staff can read, uploader (or admin) can modify
-- =========================================================
DROP POLICY IF EXISTS "auth_read_attachments_objects" ON storage.objects;
DROP POLICY IF EXISTS "auth_insert_attachments_objects" ON storage.objects;
DROP POLICY IF EXISTS "auth_update_attachments_objects" ON storage.objects;
DROP POLICY IF EXISTS "auth_delete_attachments_objects" ON storage.objects;

CREATE POLICY "staff_read_attachments_objects" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'attachments' AND public.is_staff(auth.uid()));

CREATE POLICY "staff_insert_attachments_objects" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'attachments' AND public.is_staff(auth.uid()) AND owner = auth.uid());

CREATE POLICY "owner_update_attachments_objects" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'attachments' AND public.is_staff(auth.uid())
    AND (owner = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  )
  WITH CHECK (bucket_id = 'attachments' AND public.is_staff(auth.uid()));

CREATE POLICY "owner_delete_attachments_objects" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'attachments' AND public.is_staff(auth.uid())
    AND (
      owner = auth.uid()
      OR public.has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.attachments a
        WHERE a.storage_path = storage.objects.name AND a.user_id = auth.uid()
      )
    )
  );