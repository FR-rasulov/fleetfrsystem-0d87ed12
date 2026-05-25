-- =============================================================================
-- SCHEMA SYNCHRONIZATION — Catch-Up Migration
-- =============================================================================
-- Synchronizes the Supabase database schema with the frontend code.
-- All changes use IF NOT EXISTS / ADD COLUMN IF NOT EXISTS for idempotency.
--
-- This migration covers:
--   1. vehicle_events table (audit trail for maintenance/compliance changes)
--   2. Actor attribution columns on vehicles (created_by, mileage/oil attribution)
--   3. Actor attribution columns on shops (created_by, updated_by)
--   4. Actor attribution column on weekly_inspections (created_by)
--   5. Payment savings tracking columns
--   6. Supporting indexes and RLS for vehicle_events
-- =============================================================================

-- =============================================================================
-- PART 1: vehicle_events table — Comprehensive vehicle audit trail
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.vehicle_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  field TEXT,
  previous_value TEXT,
  new_value TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  actor_id UUID,
  actor_snapshot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for vehicle_events query performance
CREATE INDEX IF NOT EXISTS idx_vehicle_events_vehicle ON public.vehicle_events(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_events_created ON public.vehicle_events(created_at DESC);

-- RLS for vehicle_events
ALTER TABLE public.vehicle_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vehicle_events' AND policyname = 'auth_read_vehicle_events') THEN
    CREATE POLICY "auth_read_vehicle_events" ON public.vehicle_events FOR SELECT TO authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vehicle_events' AND policyname = 'auth_insert_vehicle_events') THEN
    CREATE POLICY "auth_insert_vehicle_events" ON public.vehicle_events FOR INSERT TO authenticated WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vehicle_events' AND policyname = 'auth_update_vehicle_events') THEN
    CREATE POLICY "auth_update_vehicle_events" ON public.vehicle_events FOR UPDATE TO authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vehicle_events' AND policyname = 'auth_delete_vehicle_events') THEN
    CREATE POLICY "auth_delete_vehicle_events" ON public.vehicle_events FOR DELETE TO authenticated USING (true);
  END IF;
END $$;

-- =============================================================================
-- PART 2: vehicles table — Add actor attribution columns
-- =============================================================================
ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS created_by jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS current_mileage_updated_by jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS last_oil_change_performed_by jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT NULL;

COMMENT ON COLUMN public.vehicles.created_by
  IS 'Actor snapshot {id, displayName, avatarUrl} who created the vehicle';
COMMENT ON COLUMN public.vehicles.current_mileage_updated_by
  IS 'Actor snapshot {id, displayName, avatarUrl} who last updated the mileage';
COMMENT ON COLUMN public.vehicles.last_oil_change_performed_by
  IS 'Actor snapshot {id, displayName, avatarUrl} who last performed an oil change';

-- =============================================================================
-- PART 3: shops table — Add actor attribution columns
-- =============================================================================
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS created_by jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS updated_by jsonb DEFAULT NULL;

COMMENT ON COLUMN public.shops.created_by
  IS 'Actor snapshot {id, displayName, avatarUrl} who created the shop';
COMMENT ON COLUMN public.shops.updated_by
  IS 'Actor snapshot {id, displayName, avatarUrl} who last updated the shop';

-- =============================================================================
-- PART 4: weekly_inspections table — Add actor attribution column
-- =============================================================================
ALTER TABLE public.weekly_inspections
  ADD COLUMN IF NOT EXISTS created_by jsonb DEFAULT NULL;

COMMENT ON COLUMN public.weekly_inspections.created_by
  IS 'Actor snapshot {id, displayName, avatarUrl} who performed/created this inspection';

-- =============================================================================
-- PART 5: payments table — Add savings tracking columns
-- =============================================================================
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS original_amount numeric DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS paid_amount numeric DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS savings_amount numeric DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS savings_reason text DEFAULT NULL;

COMMENT ON COLUMN public.payments.original_amount
  IS 'Original repair cost before any savings/discounts';
COMMENT ON COLUMN public.payments.paid_amount
  IS 'Final amount actually paid';
COMMENT ON COLUMN public.payments.savings_amount
  IS 'Calculated: original_amount - paid_amount';
COMMENT ON COLUMN public.payments.savings_reason
  IS 'Optional reason for the savings (e.g. negotiated discount, warranty)';

-- =============================================================================
-- PART 6: companies table — Add missing columns
-- =============================================================================
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS logo_storage_path text DEFAULT NULL;

-- =============================================================================
-- POST-MIGRATION VERIFICATION QUERY
-- =============================================================================
-- Run this after applying to verify all columns exist:
-- SELECT table_name, column_name, data_type
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND table_name IN ('vehicles', 'shops', 'weekly_inspections', 'payments', 'companies', 'vehicle_events')
-- ORDER BY table_name, ordinal_position;
