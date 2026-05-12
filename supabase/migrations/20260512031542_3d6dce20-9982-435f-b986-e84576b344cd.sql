
-- Shops system
CREATE TABLE public.shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  logo_url text,
  address text,
  state text,
  city text,
  phone text,
  email text,
  hourly_rate numeric,
  discount_notes text,
  internal_notes text,
  status text NOT NULL DEFAULT 'Active',
  services jsonb NOT NULL DEFAULT '[]'::jsonb,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read shops" ON public.shops FOR SELECT USING (true);
CREATE POLICY "Public insert shops" ON public.shops FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update shops" ON public.shops FOR UPDATE USING (true);
CREATE POLICY "Public delete shops" ON public.shops FOR DELETE USING (true);

CREATE TRIGGER shops_updated_at
BEFORE UPDATE ON public.shops
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Case ↔ Shop join (many-to-many, equal weight). Snapshot preserves history if shop is renamed/deleted.
CREATE TABLE public.case_shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL,
  shop_id uuid,
  shop_name_snapshot text NOT NULL DEFAULT '',
  shop_address_snapshot text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_case_shops_case ON public.case_shops(case_id);
CREATE INDEX idx_case_shops_shop ON public.case_shops(shop_id);
ALTER TABLE public.case_shops ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read case_shops" ON public.case_shops FOR SELECT USING (true);
CREATE POLICY "Public insert case_shops" ON public.case_shops FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update case_shops" ON public.case_shops FOR UPDATE USING (true);
CREATE POLICY "Public delete case_shops" ON public.case_shops FOR DELETE USING (true);
