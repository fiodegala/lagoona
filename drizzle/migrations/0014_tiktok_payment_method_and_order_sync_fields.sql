ALTER TABLE public.pos_sales
  DROP CONSTRAINT IF EXISTS pos_sales_payment_method_check;

ALTER TABLE public.pos_sales
  ADD CONSTRAINT pos_sales_payment_method_check
  CHECK (payment_method = ANY (ARRAY[
    'cash'::text,
    'card'::text,
    'pix'::text,
    'mixed'::text,
    'boleto'::text,
    'cheque'::text,
    'tiktok'::text
  ]));

ALTER TABLE public.tiktok_integration
  ADD COLUMN IF NOT EXISTS stock_deduction_enabled_at TIMESTAMPTZ;

UPDATE public.tiktok_integration
SET stock_deduction_enabled_at = '2026-11-30T12:21:00Z'::timestamptz
WHERE is_active = true
  AND stock_deduction_enabled_at IS NULL;

ALTER TABLE public.tiktok_order_mappings
  ADD COLUMN IF NOT EXISTS sync_status TEXT NOT NULL DEFAULT 'synced',
  ADD COLUMN IF NOT EXISTS sync_error TEXT,
  ADD COLUMN IF NOT EXISTS tiktok_created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stock_deduction_skipped_reason TEXT;