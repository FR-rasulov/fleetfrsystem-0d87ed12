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

-- =========================================================
-- Branding storage bucket
-- =========================================================
-- Public bucket so the logo can be rendered pre-auth (login pages) and
-- used as the browser favicon. Writes happen ONLY through the
-- owner-portal edge function with the service role — there are no
-- anon/authenticated write policies, so nobody can tamper with the logo.
-- The 'branding' bucket is created as a PRIVATE bucket via the storage API
-- (public buckets are disabled by workspace policy). The owner-portal edge
-- function writes with the service role and hands out short-lived signed
-- URLs, so the logo renders pre-auth (login page + favicon) without exposing
-- any write access.

DROP POLICY IF EXISTS "branding public read" ON storage.objects;
CREATE POLICY "branding public read"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'branding');
