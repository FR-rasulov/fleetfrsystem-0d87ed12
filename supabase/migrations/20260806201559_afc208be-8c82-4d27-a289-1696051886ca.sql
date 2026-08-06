CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION private.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id);
$$;

REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_staff(uuid) TO authenticated, service_role;

-- Recreate business-table policies against the private helpers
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

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (private.is_staff(auth.uid()))',
      'staff_select_' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (private.is_staff(auth.uid()))',
      'staff_insert_' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (private.is_staff(auth.uid())) WITH CHECK (private.is_staff(auth.uid()))',
      'staff_update_' || t, t);

    IF t = ANY(admin_delete_tables) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (private.has_role(auth.uid(), ''admin''))',
        'admin_delete_' || t, t);
    ELSE
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (private.is_staff(auth.uid()))',
        'staff_delete_' || t, t);
    END IF;
  END LOOP;
END $$;

-- Personal-data policies
DROP POLICY IF EXISTS "profiles_select_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_self_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id OR private.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "last_seen_select_self_or_admin" ON public.user_last_seen;
CREATE POLICY "last_seen_select_self_or_admin" ON public.user_last_seen
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR private.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "activity_events_select_self_or_admin" ON public.activity_events;
CREATE POLICY "activity_events_select_self_or_admin" ON public.activity_events
  FOR SELECT TO authenticated
  USING (auth.uid() = actor_id OR private.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "user_activity_logs_select_self_or_admin" ON public.user_activity_logs;
CREATE POLICY "user_activity_logs_select_self_or_admin" ON public.user_activity_logs
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR private.has_role(auth.uid(), 'admin'));

-- Storage policies
DROP POLICY IF EXISTS "staff_read_attachments_objects" ON storage.objects;
DROP POLICY IF EXISTS "staff_insert_attachments_objects" ON storage.objects;
DROP POLICY IF EXISTS "owner_update_attachments_objects" ON storage.objects;
DROP POLICY IF EXISTS "owner_delete_attachments_objects" ON storage.objects;

CREATE POLICY "staff_read_attachments_objects" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'attachments' AND private.is_staff(auth.uid()));

CREATE POLICY "staff_insert_attachments_objects" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'attachments' AND private.is_staff(auth.uid()) AND owner = auth.uid());

CREATE POLICY "owner_update_attachments_objects" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'attachments' AND private.is_staff(auth.uid())
    AND (owner = auth.uid() OR private.has_role(auth.uid(), 'admin'))
  )
  WITH CHECK (bucket_id = 'attachments' AND private.is_staff(auth.uid()));

CREATE POLICY "owner_delete_attachments_objects" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'attachments' AND private.is_staff(auth.uid())
    AND (
      owner = auth.uid()
      OR private.has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.attachments a
        WHERE a.storage_path = storage.objects.name AND a.user_id = auth.uid()
      )
    )
  );

DROP FUNCTION IF EXISTS public.has_role(uuid, public.app_role);
DROP FUNCTION IF EXISTS public.is_staff(uuid);