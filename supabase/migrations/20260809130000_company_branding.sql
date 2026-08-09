-- =========================================================
-- COMPANY BRANDING (owner-managed, single source of truth)
-- =========================================================
-- A single row holds the company/application branding that the Owner
-- configures from the Owner Portal. Regular users only RECEIVE this
-- branding through the owner-portal edge function (`get_branding`);
-- they have no direct table access (RLS + FORCE RLS + no grants).
--
-- Defaults: name 'FleetOps', no custom logo (app falls back to the
-- bundled FleetOps logo / favicon in /public).

CREATE TABLE public.company_branding (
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

-- Only the owner-portal edge function (service_role) may touch this table.
-- Regular users (authenticated) and anonymous visitors get NO grants, so
-- direct Data API reads/writes are impossible.
REVOKE ALL ON public.company_branding FROM anon, authenticated;
GRANT ALL ON public.company_branding TO service_role;
ALTER TABLE public.company_branding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_branding FORCE ROW LEVEL SECURITY;

-- =========================================================
-- Branding storage bucket
-- =========================================================
-- Public bucket so the logo can be rendered pre-auth (login pages) and
-- used as the browser favicon. Writes happen ONLY through the
-- owner-portal edge function with the service role — there are no
-- anon/authenticated write policies, so nobody can tamper with the logo.
INSERT INTO storage.buckets (id, name, public)
VALUES ('branding', 'branding', true)
ON CONFLICT (id) DO NOTHING;

-- Idempotent: if the bucket already exists with public=false, flip it so the
-- public logo URL + favicon work for anonymous visitors.
UPDATE storage.buckets SET public = true WHERE id = 'branding';

DROP POLICY IF EXISTS "branding public read" ON storage.objects;
CREATE POLICY "branding public read"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'branding');
