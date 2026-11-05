ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS deleted_at timestamptz, ADD COLUMN IF NOT EXISTS deleted_by jsonb;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS deleted_at timestamptz, ADD COLUMN IF NOT EXISTS deleted_by jsonb;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS deleted_at timestamptz, ADD COLUMN IF NOT EXISTS deleted_by jsonb;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS deleted_at timestamptz, ADD COLUMN IF NOT EXISTS deleted_by jsonb;
ALTER TABLE public.attachments ADD COLUMN IF NOT EXISTS deleted_at timestamptz, ADD COLUMN IF NOT EXISTS deleted_by jsonb;

CREATE INDEX IF NOT EXISTS idx_cases_deleted_at ON public.cases (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vehicles_deleted_at ON public.vehicles (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_companies_deleted_at ON public.companies (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_shops_deleted_at ON public.shops (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_attachments_deleted_at ON public.attachments (deleted_at) WHERE deleted_at IS NOT NULL;

COMMENT ON COLUMN public.cases.deleted_at IS 'Soft delete: row lives in the Bin until restored or permanently deleted.';
COMMENT ON COLUMN public.vehicles.deleted_at IS 'Soft delete: row lives in the Bin until restored or permanently deleted.';
COMMENT ON COLUMN public.companies.deleted_at IS 'Soft delete: row lives in the Bin until restored or permanently deleted.';
COMMENT ON COLUMN public.shops.deleted_at IS 'Soft delete: row lives in the Bin until restored or permanently deleted.';
COMMENT ON COLUMN public.attachments.deleted_at IS 'Soft delete: row lives in the Bin until restored or permanently deleted.';