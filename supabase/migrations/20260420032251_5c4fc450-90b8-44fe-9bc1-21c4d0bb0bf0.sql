CREATE TABLE public.attachments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('vehicle', 'company', 'case')),
  entity_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  url TEXT NOT NULL,
  storage_path TEXT,
  file_type TEXT NOT NULL DEFAULT 'file' CHECK (file_type IN ('image', 'video', 'file')),
  user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_attachments_entity ON public.attachments(entity_type, entity_id);
CREATE INDEX idx_attachments_created ON public.attachments(created_at DESC);

ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

-- Single-tenant: open access (no auth in app yet).
CREATE POLICY "Public read attachments" ON public.attachments FOR SELECT USING (true);
CREATE POLICY "Public insert attachments" ON public.attachments FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update attachments" ON public.attachments FOR UPDATE USING (true);
CREATE POLICY "Public delete attachments" ON public.attachments FOR DELETE USING (true);

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER attachments_set_updated_at
BEFORE UPDATE ON public.attachments
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();