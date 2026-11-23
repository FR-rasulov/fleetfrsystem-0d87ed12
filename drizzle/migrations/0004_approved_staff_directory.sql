-- ============================================================================
-- STAFF DIRECTORY: OWNER-APPROVED WORKERS ONLY
-- ============================================================================
-- Keeps the Drizzle track in sync with
-- supabase/migrations/20261123140000_approved_staff_directory.sql.
--
-- The directory previously returned every profile in the caller's organization,
-- including pending and denied sign-ups, which then appeared in assignment
-- pickers, schedules and rosters. Only owner-approved workers are listed now.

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
     AND p.organization_id = public.strict_organization_id()
     AND EXISTS (
       SELECT 1
         FROM public.access_requests ar
        WHERE ar.user_id = p.id
          AND ar.organization_id = p.organization_id
          AND lower(ar.status) = 'approved'
     )
   ORDER BY p.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.list_staff_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_staff_directory() TO authenticated;
