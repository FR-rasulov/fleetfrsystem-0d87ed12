-- Add actor attribution columns to shops table
ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS created_by JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS updated_by JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NULL;

-- Add created_by to vehicles (if not already present from previous migration)
ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS created_by JSONB DEFAULT NULL;
