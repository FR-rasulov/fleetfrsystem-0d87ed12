-- Savings Tracking for Payments
-- Adds fields to track original repair cost vs. actual paid amount

ALTER TABLE payments
  ADD COLUMN original_amount numeric DEFAULT NULL,
  ADD COLUMN paid_amount    numeric DEFAULT NULL,
  ADD COLUMN savings_amount numeric DEFAULT NULL,
  ADD COLUMN savings_reason text    DEFAULT NULL;
