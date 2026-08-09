CREATE TABLE IF NOT EXISTS public.company_branding (
  id uuid PRIMARY KEY DEFAULT '00000000-0000-0000-0000-000000000001',
  name text NOT NULL DEFAULT 'FleetOps',
  logo_url text,
  logo_storage_path text,
  updated_by uuid REFERENCES public.owner_accounts(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_branding_single_row
    CHECK (id = '00000000-0000-0000-0000-000000000001')
);

INSERT INTO public.company_branding (id, name)
VALUES ('00000000-0000-0000-0000-000000000001', 'FleetOps')
ON CONFLICT (id) DO NOTHING;

REVOKE ALL ON public.company_branding FROM anon, authenticated;
GRANT ALL ON public.company_branding TO service_role;
ALTER TABLE public.company_branding ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "branding public read" ON storage.objects;
CREATE POLICY "branding public read"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'branding');