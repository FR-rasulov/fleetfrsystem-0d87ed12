
-- Workflow statuses (case workflow)
CREATE TABLE public.workflow_statuses (
  id text PRIMARY KEY,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#3b82f6',
  "order" integer NOT NULL DEFAULT 0,
  is_final boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.workflow_statuses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read workflow_statuses" ON public.workflow_statuses FOR SELECT USING (true);
CREATE POLICY "Public insert workflow_statuses" ON public.workflow_statuses FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update workflow_statuses" ON public.workflow_statuses FOR UPDATE USING (true);
CREATE POLICY "Public delete workflow_statuses" ON public.workflow_statuses FOR DELETE USING (true);

-- Inspection statuses
CREATE TABLE public.inspection_statuses (
  id text PRIMARY KEY,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#94a3b8',
  is_final boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.inspection_statuses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read inspection_statuses" ON public.inspection_statuses FOR SELECT USING (true);
CREATE POLICY "Public insert inspection_statuses" ON public.inspection_statuses FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update inspection_statuses" ON public.inspection_statuses FOR UPDATE USING (true);
CREATE POLICY "Public delete inspection_statuses" ON public.inspection_statuses FOR DELETE USING (true);

-- Per-agent shifts (recurring weekly)
CREATE TABLE public.shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  day text NOT NULL,
  start_time text NOT NULL,
  end_time text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_shifts_agent ON public.shifts(agent_id);
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read shifts" ON public.shifts FOR SELECT USING (true);
CREATE POLICY "Public insert shifts" ON public.shifts FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update shifts" ON public.shifts FOR UPDATE USING (true);
CREATE POLICY "Public delete shifts" ON public.shifts FOR DELETE USING (true);

-- Weekly inspections per vehicle
CREATE TABLE public.weekly_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  status_id text NOT NULL,
  notes text,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(vehicle_id, week_start)
);
CREATE INDEX idx_weekly_inspections_vehicle ON public.weekly_inspections(vehicle_id);
ALTER TABLE public.weekly_inspections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read weekly_inspections" ON public.weekly_inspections FOR SELECT USING (true);
CREATE POLICY "Public insert weekly_inspections" ON public.weekly_inspections FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update weekly_inspections" ON public.weekly_inspections FOR UPDATE USING (true);
CREATE POLICY "Public delete weekly_inspections" ON public.weekly_inspections FOR DELETE USING (true);

CREATE TRIGGER trg_weekly_inspections_updated_at
  BEFORE UPDATE ON public.weekly_inspections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- App config (single-row key/value for dropdowns)
CREATE TABLE public.app_config (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read app_config" ON public.app_config FOR SELECT USING (true);
CREATE POLICY "Public insert app_config" ON public.app_config FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update app_config" ON public.app_config FOR UPDATE USING (true);
CREATE POLICY "Public delete app_config" ON public.app_config FOR DELETE USING (true);

CREATE TRIGGER trg_app_config_updated_at
  BEFORE UPDATE ON public.app_config
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
