-- Add is_pinned column to shops table
ALTER TABLE public.shops ADD COLUMN is_pinned boolean NOT NULL DEFAULT false;

-- Grant access
GRANT SELECT, UPDATE (is_pinned) ON public.shops TO authenticated;

-- Allow reading the new column via RLS
-- (existing RLS policies already cover the shops table)
