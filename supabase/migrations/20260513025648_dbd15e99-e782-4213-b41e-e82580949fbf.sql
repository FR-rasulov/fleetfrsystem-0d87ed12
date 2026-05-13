ALTER TABLE public.case_shops
  ADD COLUMN IF NOT EXISTS shop_phone_snapshot text,
  ADD COLUMN IF NOT EXISTS shop_email_snapshot text,
  ADD COLUMN IF NOT EXISTS note text;