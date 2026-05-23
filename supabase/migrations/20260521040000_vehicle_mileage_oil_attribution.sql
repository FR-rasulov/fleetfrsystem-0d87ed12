-- =============================================================================
-- Vehicle Mileage & Oil Change Actor Attribution
-- =============================================================================
-- Adds columns to track who performed mileage updates and oil changes,
-- mirroring the same pattern used for shop/vehicle created_by attribution.
-- =============================================================================

ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS current_mileage_updated_by jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS last_oil_change_performed_by jsonb DEFAULT NULL;

COMMENT ON COLUMN public.vehicles.current_mileage_updated_by
  IS 'Actor snapshot {id, displayName, avatarUrl} who last updated the mileage';
COMMENT ON COLUMN public.vehicles.last_oil_change_performed_by
  IS 'Actor snapshot {id, displayName, avatarUrl} who last performed an oil change';
