ALTER TABLE public.tiktok_product_mappings
  ADD COLUMN IF NOT EXISTS tiktok_variant_name TEXT,
  ADD COLUMN IF NOT EXISTS suggested_matches JSONB,
  ADD COLUMN IF NOT EXISTS match_reason TEXT;

CREATE INDEX IF NOT EXISTS tiktok_product_mappings_sync_status_idx
  ON public.tiktok_product_mappings (sync_status);