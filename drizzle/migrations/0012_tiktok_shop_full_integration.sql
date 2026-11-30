-- 1. Extend tiktok_integration with dual store selectors, default shipping dimensions, and singleton guard
ALTER TABLE public.tiktok_integration
  ADD COLUMN IF NOT EXISTS stock_store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sales_store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS default_weight_kg NUMERIC NOT NULL DEFAULT 0.3,
  ADD COLUMN IF NOT EXISTS default_length_cm INTEGER NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS default_width_cm INTEGER NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS default_height_cm INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS default_save_mode TEXT NOT NULL DEFAULT 'LISTING',
  ADD COLUMN IF NOT EXISTS singleton_key BOOLEAN NOT NULL DEFAULT true;

UPDATE public.tiktok_integration
SET
  stock_store_id = COALESCE(stock_store_id, '8c5a3cf3-7f68-4cf7-b1fa-10ce6debf64e'::uuid),
  sales_store_id = COALESCE(sales_store_id, '2e77df46-e984-4480-bb0c-a890ed57d7da'::uuid),
  store_id = '2e77df46-e984-4480-bb0c-a890ed57d7da'::uuid,
  is_active = false,
  auto_sync_stock = false,
  auto_import_orders = false,
  singleton_key = true;

CREATE UNIQUE INDEX IF NOT EXISTS tiktok_integration_singleton_uidx
  ON public.tiktok_integration (singleton_key);

-- 2. Extend tiktok_product_mappings and add real UNIQUE constraint compatible with PostgREST upsert
ALTER TABLE public.tiktok_product_mappings
  ADD COLUMN IF NOT EXISTS tiktok_title TEXT,
  ADD COLUMN IF NOT EXISTS tiktok_status TEXT,
  ADD COLUMN IF NOT EXISTS tiktok_price NUMERIC,
  ADD COLUMN IF NOT EXISTS tiktok_stock INTEGER,
  ADD COLUMN IF NOT EXISTS last_pushed_stock INTEGER;

UPDATE public.tiktok_product_mappings
SET tiktok_sku_id = ''
WHERE tiktok_sku_id IS NULL;

ALTER TABLE public.tiktok_product_mappings
  ALTER COLUMN tiktok_sku_id SET DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tiktok_product_mappings_prod_sku_unique'
  ) THEN
    ALTER TABLE public.tiktok_product_mappings
      ADD CONSTRAINT tiktok_product_mappings_prod_sku_unique UNIQUE (tiktok_product_id, tiktok_sku_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS tiktok_product_mappings_prod_var_idx
  ON public.tiktok_product_mappings (product_id, variation_id);

-- 3. Extend tiktok_order_mappings for pos_sales link and stock restore tracking
ALTER TABLE public.tiktok_order_mappings
  ADD COLUMN IF NOT EXISTS pos_sale_id UUID REFERENCES public.pos_sales(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stock_restored BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS buyer_name TEXT,
  ADD COLUMN IF NOT EXISTS items_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS tiktok_order_mappings_pos_sale_idx
  ON public.tiktok_order_mappings (pos_sale_id);

-- 4. Internal trigger token table (service_role only, inaccessible via Data API)
CREATE TABLE IF NOT EXISTS public.tiktok_internal_secrets (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  trigger_token TEXT NOT NULL DEFAULT encode(extensions.gen_random_bytes(32), 'hex'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT ALL ON public.tiktok_internal_secrets TO service_role;
ALTER TABLE public.tiktok_internal_secrets ENABLE ROW LEVEL SECURITY;

INSERT INTO public.tiktok_internal_secrets (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 5. Queue for real-time + 5-min stock sync to TikTok
CREATE TABLE IF NOT EXISTS public.tiktok_stock_sync_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variation_id UUID REFERENCES public.product_variations(id) ON DELETE CASCADE,
  variation_key TEXT NOT NULL DEFAULT '',
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 0,
  queued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  last_error TEXT,
  CONSTRAINT tiktok_stock_sync_queue_unique UNIQUE (product_id, variation_key, store_id)
);

CREATE INDEX IF NOT EXISTS tiktok_stock_sync_queue_pending_idx
  ON public.tiktok_stock_sync_queue (queued_at)
  WHERE processed_at IS NULL;

GRANT SELECT ON public.tiktok_stock_sync_queue TO authenticated;
GRANT ALL ON public.tiktok_stock_sync_queue TO service_role;
ALTER TABLE public.tiktok_stock_sync_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins view tiktok stock queue" ON public.tiktok_stock_sync_queue;
CREATE POLICY "Admins view tiktok stock queue"
  ON public.tiktok_stock_sync_queue
  FOR SELECT
  TO authenticated
  USING (public.is_admin_or_manager(auth.uid()));

-- 6. Trigger on store_stock to enqueue and asynchronously push Online stock changes for linked SKUs
CREATE OR REPLACE FUNCTION public.trg_tiktok_store_stock_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_cfg RECORD;
  v_has_mapping BOOLEAN := false;
  v_token TEXT;
  v_var_key TEXT := COALESCE(NEW.variation_id::text, '');
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.quantity IS NOT DISTINCT FROM OLD.quantity THEN
    RETURN NEW;
  END IF;

  SELECT is_active, auto_sync_stock, stock_store_id
    INTO v_cfg
    FROM public.tiktok_integration
    LIMIT 1;

  IF NOT FOUND OR NOT v_cfg.is_active OR NOT v_cfg.auto_sync_stock THEN
    RETURN NEW;
  END IF;

  IF v_cfg.stock_store_id IS NULL OR NEW.store_id IS DISTINCT FROM v_cfg.stock_store_id THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.tiktok_product_mappings m
     WHERE m.product_id = NEW.product_id
       AND (
         (NEW.variation_id IS NOT NULL AND m.variation_id = NEW.variation_id)
         OR (NEW.variation_id IS NULL AND m.variation_id IS NULL)
       )
       AND COALESCE(m.tiktok_sku_id, '') <> ''
  ) INTO v_has_mapping;

  IF NOT v_has_mapping THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.tiktok_stock_sync_queue (
    product_id, variation_id, variation_key, store_id, quantity, queued_at, processed_at, last_error
  ) VALUES (
    NEW.product_id, NEW.variation_id, v_var_key, NEW.store_id, GREATEST(0, COALESCE(NEW.quantity, 0)), now(), NULL, NULL
  )
  ON CONFLICT (product_id, variation_key, store_id) DO UPDATE SET
    quantity = EXCLUDED.quantity,
    queued_at = now(),
    processed_at = NULL,
    last_error = NULL;

  BEGIN
    SELECT trigger_token INTO v_token FROM public.tiktok_internal_secrets WHERE id = 1;
    IF v_token IS NOT NULL THEN
      PERFORM net.http_post(
        url := 'https://krlnrzwshjwupiklzblz.supabase.co/functions/v1/tiktok-sync?action=flush-stock-queue',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-tiktok-trigger-token', v_token
        ),
        body := jsonb_build_object('source', 'store_stock_trigger')
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'tiktok stock sync async trigger failed: %', SQLERRM;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tiktok_store_stock_sync ON public.store_stock;
CREATE TRIGGER trg_tiktok_store_stock_sync
  AFTER INSERT OR UPDATE ON public.store_stock
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_tiktok_store_stock_sync();