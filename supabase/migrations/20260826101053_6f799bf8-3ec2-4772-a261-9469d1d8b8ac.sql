
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'activity_logs','agents','app_config','case_shops','inspection_statuses',
    'operational_outcomes','resolution_methods','responsible_party_methods',
    'service_stops','shifts','shops','vehicle_events','weekly_inspections','workflow_statuses'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'staff_delete_' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (private.has_role(auth.uid(), ''admin''::app_role))',
      'admin_delete_' || t, t);
  END LOOP;
END $$;
