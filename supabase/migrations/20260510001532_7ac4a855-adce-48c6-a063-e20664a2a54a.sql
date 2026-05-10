
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS logo_url text;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS contacts jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.resolution_methods (
  id text PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.resolution_methods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read resolution_methods" ON public.resolution_methods FOR SELECT USING (true);
CREATE POLICY "Public insert resolution_methods" ON public.resolution_methods FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update resolution_methods" ON public.resolution_methods FOR UPDATE USING (true);
CREATE POLICY "Public delete resolution_methods" ON public.resolution_methods FOR DELETE USING (true);

CREATE TABLE IF NOT EXISTS public.operational_outcomes (
  id text PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.operational_outcomes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read operational_outcomes" ON public.operational_outcomes FOR SELECT USING (true);
CREATE POLICY "Public insert operational_outcomes" ON public.operational_outcomes FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update operational_outcomes" ON public.operational_outcomes FOR UPDATE USING (true);
CREATE POLICY "Public delete operational_outcomes" ON public.operational_outcomes FOR DELETE USING (true);

CREATE TABLE IF NOT EXISTS public.responsible_party_methods (
  responsible_party text NOT NULL,
  method_id text NOT NULL REFERENCES public.resolution_methods(id) ON DELETE CASCADE,
  PRIMARY KEY (responsible_party, method_id)
);
ALTER TABLE public.responsible_party_methods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read rpm" ON public.responsible_party_methods FOR SELECT USING (true);
CREATE POLICY "Public insert rpm" ON public.responsible_party_methods FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update rpm" ON public.responsible_party_methods FOR UPDATE USING (true);
CREATE POLICY "Public delete rpm" ON public.responsible_party_methods FOR DELETE USING (true);

ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS resolution_method_id text;
ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS operational_outcome_id text;
