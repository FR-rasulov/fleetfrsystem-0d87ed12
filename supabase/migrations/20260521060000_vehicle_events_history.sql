-- =============================================================================
-- VEHICLE EVENTS — Comprehensive Audit/History Table
-- =============================================================================
-- Stores every meaningful state change for a vehicle so the History tab is
-- always accurate, complete, and survives refresh/navigation.
-- =============================================================================

CREATE TABLE public.vehicle_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  action TEXT NOT NULL,          -- e.g. "mileage.updated", "oil_change.logged", "compliance.renewed", "maintenance.enabled"
  field TEXT,                    -- the field that changed (e.g. "currentMileage", "oilType", "compliance_notes")
  previous_value TEXT,
  new_value TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  actor_id UUID,                 -- user who performed the action
  actor_snapshot JSONB,          -- {displayName, avatarUrl, email}
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_vehicle_events_vehicle ON public.vehicle_events(vehicle_id);
CREATE INDEX idx_vehicle_events_created ON public.vehicle_events(created_at DESC);

-- Enable RLS
ALTER TABLE public.vehicle_events ENABLE ROW LEVEL SECURITY;

-- Authenticated-only policies (consistent with security_hardening migration)
CREATE POLICY "auth_read_vehicle_events" ON public.vehicle_events FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_vehicle_events" ON public.vehicle_events FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_vehicle_events" ON public.vehicle_events FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_delete_vehicle_events" ON public.vehicle_events FOR DELETE TO authenticated USING (true);

-- =============================================================================
-- Also add `model` column to vehicles if not already present (frequently used)
-- =============================================================================
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS model TEXT;

-- =============================================================================
-- Add `logo_url` and `logo_storage_path` columns to companies if not present
-- =============================================================================
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS logo_storage_path TEXT;

-- =============================================================================
-- Add `updated_at` column to vehicles for tracking last update time
-- =============================================================================
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

-- Add `resolution_method_id` and `operational_outcome_id` to cases if not present
ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS resolution_method_id TEXT;
ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS operational_outcome_id TEXT;
