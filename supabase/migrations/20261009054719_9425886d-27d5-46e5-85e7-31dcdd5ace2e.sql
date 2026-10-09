CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.generate_weekly_fleet_summary()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_opened int; v_closed int; v_open int;
  v_expired int; v_soon int; v_missing int;
  v_paid numeric; v_msg text; v_count int;
BEGIN
  SELECT count(*) INTO v_opened FROM cases WHERE created_at >= now() - interval '7 days';
  SELECT count(*) INTO v_closed FROM cases WHERE done_date >= now() - interval '7 days';
  SELECT count(*) INTO v_open FROM cases c
    LEFT JOIN workflow_statuses s ON s.id = c.status_id
   WHERE COALESCE(s.is_final, false) = false;
  SELECT COALESCE(sum(amount), 0) INTO v_paid FROM payments WHERE created_at >= now() - interval '7 days';

  -- Active inspection = newest non-archived entry per vehicle
  WITH active AS (
    SELECT v.id,
      (SELECT (i->>'expirationDate')::timestamptz
         FROM jsonb_array_elements(v.compliance_inspections) i
        WHERE COALESCE((i->>'archived')::boolean, false) = false
        ORDER BY (i->>'createdAt') DESC NULLS LAST LIMIT 1) AS exp
      FROM vehicles v
  )
  SELECT count(*) FILTER (WHERE exp IS NOT NULL AND exp < now()),
         count(*) FILTER (WHERE exp >= now() AND exp < now() + interval '30 days'),
         count(*) FILTER (WHERE exp IS NULL)
    INTO v_expired, v_soon, v_missing
    FROM active;

  v_msg := format(
    'Last 7 days: %s new case%s, %s closed, %s still open. Payments: $%s. Inspections: %s expired, %s expiring within 30 days, %s missing.',
    v_opened, CASE WHEN v_opened = 1 THEN '' ELSE 's' END, v_closed, v_open,
    to_char(v_paid, 'FM999,999,990.00'), v_expired, v_soon, v_missing);

  INSERT INTO in_app_notifications (user_id, title, message, type)
  SELECT p.id, 'Weekly fleet & compliance summary', v_msg, 'weekly_report'
    FROM profiles p;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_weekly_fleet_summary() FROM PUBLIC, anon, authenticated;