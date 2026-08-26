-- Allow shifts to be attached to real user accounts (not just legacy agent records)
ALTER TABLE public.shifts DROP CONSTRAINT IF EXISTS shifts_agent_id_fkey;

-- Secure directory: staff can see the roster (no emails exposed)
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
   ORDER BY p.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.list_staff_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_staff_directory() TO authenticated;