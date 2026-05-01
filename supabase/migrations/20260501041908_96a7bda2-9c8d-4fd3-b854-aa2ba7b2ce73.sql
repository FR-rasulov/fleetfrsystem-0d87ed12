-- Phase 1 core entities for multi-device sync.
-- Hard delete only. Foreign keys use ON DELETE CASCADE so deleting a company
-- removes its vehicles/cases/payments/activity_logs/service_stops automatically.

CREATE TABLE public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT '',
  address TEXT,
  description TEXT,
  mc TEXT,
  dot TEXT,
  notes TEXT,
  supported_payment_methods JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  unit_number TEXT NOT NULL DEFAULT '',
  vin TEXT,
  assigned_driver TEXT,
  ownership_type TEXT,
  lease_provider TEXT,
  domicile_address TEXT,
  owner_name TEXT,
  state_registered TEXT,
  linked_truck_id UUID,
  status TEXT,
  notes TEXT,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  maintenance_enabled BOOLEAN DEFAULT false,
  oil_type TEXT,
  current_mileage INTEGER,
  oil_change_interval INTEGER,
  last_oil_change_mileage INTEGER,
  current_mileage_date TIMESTAMPTZ,
  last_oil_change_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_number TEXT NOT NULL,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  driver_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  issue_description TEXT NOT NULL DEFAULT '',
  status_id TEXT NOT NULL,
  agent_id UUID,
  address TEXT,
  responsible_party TEXT,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  open_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  done_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  amount NUMERIC NOT NULL DEFAULT 0,
  method TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.service_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  shop_name TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  metadata JSONB,
  reply_to_id UUID,
  attachment_id TEXT,
  attachment_ids JSONB,
  pinned BOOLEAN DEFAULT false,
  caption TEXT,
  edited_at TIMESTAMPTZ,
  status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_vehicles_company ON public.vehicles(company_id);
CREATE INDEX idx_cases_company ON public.cases(company_id);
CREATE INDEX idx_cases_vehicle ON public.cases(vehicle_id);
CREATE INDEX idx_payments_case ON public.payments(case_id);
CREATE INDEX idx_service_stops_case ON public.service_stops(case_id);
CREATE INDEX idx_activity_logs_case ON public.activity_logs(case_id);
CREATE INDEX idx_activity_logs_created ON public.activity_logs(created_at DESC);

-- Single-tenant mode: no auth, all clients share data.
-- Enable RLS with permissive public policies (matches existing `attachments` table pattern).
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['companies','agents','vehicles','cases','payments','service_stops','activity_logs']
  LOOP
    EXECUTE format('CREATE POLICY "Public read %1$s" ON public.%1$I FOR SELECT USING (true)', t);
    EXECUTE format('CREATE POLICY "Public insert %1$s" ON public.%1$I FOR INSERT WITH CHECK (true)', t);
    EXECUTE format('CREATE POLICY "Public update %1$s" ON public.%1$I FOR UPDATE USING (true)', t);
    EXECUTE format('CREATE POLICY "Public delete %1$s" ON public.%1$I FOR DELETE USING (true)', t);
  END LOOP;
END $$;