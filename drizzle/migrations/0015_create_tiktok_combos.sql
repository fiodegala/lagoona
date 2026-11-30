-- 1. Combos master table
CREATE TABLE public.combos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity >= 2 AND quantity <= 20),
  allowed_sizes text[] NOT NULL DEFAULT '{}'::text[],
  allowed_colors text[] NOT NULL DEFAULT '{}'::text[],
  tiktok_product_id text,
  tiktok_status text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.combos TO authenticated;
GRANT ALL ON public.combos TO service_role;

ALTER TABLE public.combos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage combos"
  ON public.combos
  FOR ALL
  TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE UNIQUE INDEX idx_combos_tiktok_product_id_unique
  ON public.combos (tiktok_product_id)
  WHERE tiktok_product_id IS NOT NULL AND tiktok_product_id <> '';

CREATE INDEX idx_combos_product_id ON public.combos (product_id);

CREATE TRIGGER update_combos_updated_at
  BEFORE UPDATE ON public.combos
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 2. Combo SKUs (one per generated option)
CREATE TABLE public.combo_skus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  combo_id uuid NOT NULL REFERENCES public.combos(id) ON DELETE CASCADE,
  seller_sku text NOT NULL UNIQUE,
  size_name text NOT NULL,
  colors_label text NOT NULL,
  tiktok_sku_id text,
  suggested_price numeric(10,2) NOT NULL DEFAULT 0,
  price numeric(10,2) NOT NULL DEFAULT 0,
  wholesale_sum numeric(10,2) NOT NULL DEFAULT 0,
  image_url text,
  is_active boolean NOT NULL DEFAULT true,
  last_pushed_stock integer,
  tiktok_stock integer,
  sync_status text NOT NULL DEFAULT 'draft',
  sync_error text,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.combo_skus TO authenticated;
GRANT ALL ON public.combo_skus TO service_role;

ALTER TABLE public.combo_skus ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage combo_skus"
  ON public.combo_skus
  FOR ALL
  TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE INDEX idx_combo_skus_combo_id ON public.combo_skus (combo_id);
CREATE INDEX idx_combo_skus_tiktok_sku_id
  ON public.combo_skus (tiktok_sku_id)
  WHERE tiktok_sku_id IS NOT NULL AND tiktok_sku_id <> '';

CREATE TRIGGER update_combo_skus_updated_at
  BEFORE UPDATE ON public.combo_skus
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Combo SKU recipe items
CREATE TABLE public.combo_sku_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  combo_sku_id uuid NOT NULL REFERENCES public.combo_skus(id) ON DELETE CASCADE,
  variacao_id uuid NOT NULL REFERENCES public.product_variations(id) ON DELETE RESTRICT,
  quantidade integer NOT NULL CHECK (quantidade > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (combo_sku_id, variacao_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.combo_sku_itens TO authenticated;
GRANT ALL ON public.combo_sku_itens TO service_role;

ALTER TABLE public.combo_sku_itens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage combo_sku_itens"
  ON public.combo_sku_itens
  FOR ALL
  TO authenticated
  USING (public.is_admin_or_manager(auth.uid()))
  WITH CHECK (public.is_admin_or_manager(auth.uid()));

CREATE INDEX idx_combo_sku_itens_variacao_id ON public.combo_sku_itens (variacao_id);
CREATE INDEX idx_combo_sku_itens_combo_sku_id ON public.combo_sku_itens (combo_sku_id);

-- 4. Track unitary movements and stock-check flag on TikTok order mappings
ALTER TABLE public.tiktok_order_mappings
  ADD COLUMN IF NOT EXISTS needs_stock_check boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stock_movements jsonb;

-- 5. Atomic stock adjustment helper for TikTok orders (supports allow_negative for combos and skip trigger for simulations)
CREATE OR REPLACE FUNCTION public.adjust_store_stock_internal(
  _store_id uuid,
  _product_id uuid,
  _variation_id uuid,
  _delta integer,
  _allow_negative boolean DEFAULT false,
  _skip_tiktok_sync boolean DEFAULT false
)
RETURNS TABLE(before_qty integer, after_qty integer, row_created boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_row record;
  v_before integer := 0;
  v_after integer := 0;
  v_created boolean := false;
BEGIN
  IF _skip_tiktok_sync THEN
    PERFORM set_config('app.skip_tiktok_stock_trigger', 'true', true);
  END IF;

  SELECT id, quantity INTO v_row
  FROM public.store_stock
  WHERE store_id = _store_id
    AND product_id = _product_id
    AND (
      (_variation_id IS NOT NULL AND variation_id = _variation_id)
      OR (_variation_id IS NULL AND variation_id IS NULL)
    )
  ORDER BY id
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    v_before := COALESCE(v_row.quantity, 0);
    v_after := CASE
      WHEN _allow_negative THEN v_before + _delta
      ELSE GREATEST(0, v_before + _delta)
    END;
    UPDATE public.store_stock
       SET quantity = v_after, updated_at = now()
     WHERE id = v_row.id;
  ELSE
    v_before := 0;
    v_after := CASE
      WHEN _allow_negative THEN _delta
      ELSE GREATEST(0, _delta)
    END;
    IF _delta > 0 OR _allow_negative THEN
      INSERT INTO public.store_stock (store_id, product_id, variation_id, quantity)
      VALUES (_store_id, _product_id, _variation_id, v_after);
      v_created := true;
    END IF;
  END IF;

  RETURN QUERY SELECT v_before, v_after, v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_store_stock_internal(uuid, uuid, uuid, integer, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_store_stock_internal(uuid, uuid, uuid, integer, boolean, boolean) TO service_role;

-- 6. Extend store_stock trigger so variations used in published combos also queue real-time TikTok sync
CREATE OR REPLACE FUNCTION public.trg_tiktok_store_stock_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_cfg RECORD;
  v_has_mapping BOOLEAN := false;
  v_token TEXT;
  v_var_key TEXT := COALESCE(NEW.variation_id::text, '');
BEGIN
  IF current_setting('app.skip_tiktok_stock_trigger', true) = 'true' THEN
    RETURN NEW;
  END IF;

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

  SELECT (
    EXISTS (
      SELECT 1
        FROM public.tiktok_product_mappings m
       WHERE m.product_id = NEW.product_id
         AND (
           (NEW.variation_id IS NOT NULL AND m.variation_id = NEW.variation_id)
           OR (NEW.variation_id IS NULL AND m.variation_id IS NULL)
         )
         AND COALESCE(m.tiktok_sku_id, '') <> ''
    )
    OR (
      NEW.variation_id IS NOT NULL AND EXISTS (
        SELECT 1
          FROM public.combo_sku_itens csi
          JOIN public.combo_skus cs ON cs.id = csi.combo_sku_id
          JOIN public.combos c ON c.id = cs.combo_id
         WHERE csi.variacao_id = NEW.variation_id
           AND cs.is_active = true
           AND c.is_active = true
           AND COALESCE(cs.tiktok_sku_id, '') <> ''
           AND COALESCE(c.tiktok_product_id, '') <> ''
      )
    )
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
$function$;