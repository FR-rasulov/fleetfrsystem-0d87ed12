-- ============================================================================
-- STAFF DIRECTORY: OWNER-APPROVED WORKERS ONLY
-- ============================================================================
-- `list_staff_directory` previously returned every profile attached to the
-- caller's organization, including sign-ups whose access request was still
-- pending (or had been denied). Those accounts appeared in assignment pickers,
-- schedules and online rosters before an owner approved them.
--
-- The directory is now restricted to workers with an approved access request in
-- the same organization. Being listed in a tenant's directory is the result of
-- an owner decision, so the default is deny.
--
-- The client hook performs the same intersection, which keeps the UI correct on
-- databases where this migration has not been applied yet.
--
-- Safe to re-run: the function body is replaced; signature and grants unchanged.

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
