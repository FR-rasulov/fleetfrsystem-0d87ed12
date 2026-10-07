DROP POLICY IF EXISTS "branding authenticated read" ON storage.objects;

CREATE POLICY "branding staff read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'branding'
  AND private.is_staff(auth.uid())
);