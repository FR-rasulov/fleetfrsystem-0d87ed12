-- 1) Restrict announcement reads to actual recipients (or admins)
DROP POLICY IF EXISTS "auth read announcements" ON public.owner_announcements;
CREATE POLICY "recipients read announcements"
ON public.owner_announcements
FOR SELECT
TO authenticated
USING (
  private.has_role(auth.uid(), 'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.owner_announcement_recipients r
    WHERE r.announcement_id = owner_announcements.id
      AND r.recipient_user_id = auth.uid()
      AND r.excluded = false
  )
);

-- 2) Validate uploaded object paths in the attachments bucket
DROP POLICY IF EXISTS "staff_insert_attachments_objects" ON storage.objects;
CREATE POLICY "staff_insert_attachments_objects"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'attachments'
  AND private.is_staff(auth.uid())
  AND owner = auth.uid()
  AND (storage.foldername(name))[1] IN ('vehicles','companies','cases','shops','profiles')
  AND coalesce((storage.foldername(name))[2], '') <> ''
  AND array_length(storage.foldername(name), 1) = 2
);