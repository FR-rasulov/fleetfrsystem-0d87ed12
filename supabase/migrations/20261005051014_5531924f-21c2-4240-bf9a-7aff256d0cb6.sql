DROP POLICY IF EXISTS "branding public read" ON storage.objects;

CREATE POLICY "branding authenticated read"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = 'branding');