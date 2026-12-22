CREATE OR REPLACE FUNCTION public.cashback_item_image(_item jsonb)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(
    nullif(_item->>'image_url', ''),
    (SELECT nullif(v.image_url, '') FROM public.product_variations v
      WHERE v.id::text = _item->>'variation_id'),
    (SELECT nullif(p.image_url, '') FROM public.products p
      WHERE p.id::text = _item->>'product_id')
  );
$$;

REVOKE ALL ON FUNCTION public.cashback_item_image(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.upsert_cashback_reminder(_sale_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s record; cfg record; c record; st_name text; v_items jsonb; v_cash numeric; v_min numeric; v_cover numeric;
BEGIN
  SELECT * INTO s FROM public.pos_sales WHERE id = _sale_id;
  IF NOT FOUND THEN RETURN; END IF;

  IF s.status = 'cancelled' THEN
    UPDATE public.cashback_reminders SET status = 'cancelled', updated_at = now()
      WHERE sale_id = _sale_id AND status = 'pending';
    RETURN;
  END IF;

  SELECT * INTO cfg FROM public.cashback_settings WHERE id = 1;
  IF NOT FOUND OR NOT cfg.enabled THEN RETURN; END IF;
  IF s.status <> 'completed' OR s.customer_id IS NULL THEN RETURN; END IF;
  IF NOT (coalesce(s.sale_type, 'varejo') = ANY (cfg.sale_types)) THEN RETURN; END IF;
  IF coalesce(s.total, 0) <= 0 OR s.total < cfg.min_sale_value THEN RETURN; END IF;

  SELECT * INTO c FROM public.customers WHERE id = s.customer_id;
  IF NOT FOUND OR lower(trim(coalesce(c.name, ''))) LIKE 'consumidor final%' THEN RETURN; END IF;

  SELECT name INTO st_name FROM public.stores WHERE id = s.store_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'name', i->>'name',
      'quantity', coalesce((i->>'quantity')::numeric, 1),
      'unit_price', coalesce((i->>'unit_price')::numeric, 0),
      'total', coalesce((i->>'total')::numeric, 0),
      'image_url', public.cashback_item_image(i)
    ) ORDER BY ord), '[]'::jsonb)
    INTO v_items
    FROM jsonb_array_elements(coalesce(s.items, '[]'::jsonb)) WITH ORDINALITY AS t(i, ord)
    WHERE coalesce((i->>'is_gift')::boolean, false) = false;

  v_cash := round(s.total * cfg.percent / 100.0, 2);
  IF cfg.min_use_mode = 'proportional' THEN
    v_cover := cfg.max_cover_percent;
    v_min := public.cashback_min_next_purchase(v_cash, v_cover);
  ELSE
    v_cover := NULL;
    v_min := cfg.min_use_value;
  END IF;

  INSERT INTO public.cashback_reminders AS r (
    sale_id, customer_id, customer_name, customer_phone, customer_document, store_id, store_name, seller_id,
    sale_date, sale_total, items, cashback_percent, cashback_value, min_use_value, max_cover_percent, expires_at
  ) VALUES (
    s.id, s.customer_id, coalesce(c.name, s.customer_name), coalesce(c.phone, c.responsavel_telefone),
    coalesce(c.document, s.customer_document), s.store_id, st_name, coalesce(s.seller_id, s.user_id),
    s.created_at, s.total, v_items, cfg.percent, v_cash, v_min, v_cover,
    ((s.created_at AT TIME ZONE 'America/Sao_Paulo')::date + cfg.validity_days)
  )
  ON CONFLICT (sale_id) DO UPDATE SET
    customer_id = EXCLUDED.customer_id, customer_name = EXCLUDED.customer_name,
    customer_phone = EXCLUDED.customer_phone, customer_document = EXCLUDED.customer_document,
    store_id = EXCLUDED.store_id, store_name = EXCLUDED.store_name, seller_id = EXCLUDED.seller_id,
    sale_total = EXCLUDED.sale_total, items = EXCLUDED.items,
    cashback_value = round(EXCLUDED.sale_total * r.cashback_percent / 100.0, 2),
    min_use_value = CASE WHEN r.max_cover_percent IS NOT NULL
      THEN public.cashback_min_next_purchase(round(EXCLUDED.sale_total * r.cashback_percent / 100.0, 2), r.max_cover_percent)
      ELSE r.min_use_value END,
    status = CASE WHEN r.status = 'cancelled' THEN 'pending' ELSE r.status END,
    updated_at = now()
  WHERE r.status <> 'sent';
END;
$function$;

-- Preenche a foto nas peças dos avisos já existentes, sem mudar mais nada do aviso.
WITH sale_items AS (
  SELECT s.id AS sale_id, i->>'name' AS name, public.cashback_item_image(i) AS image_url,
         row_number() OVER (PARTITION BY s.id ORDER BY ord) AS pos
  FROM public.pos_sales s
  JOIN public.cashback_reminders r ON r.sale_id = s.id,
       jsonb_array_elements(coalesce(s.items, '[]'::jsonb)) WITH ORDINALITY AS t(i, ord)
  WHERE coalesce((i->>'is_gift')::boolean, false) = false
), rebuilt AS (
  SELECT r.id,
    jsonb_agg(
      CASE WHEN coalesce(
        (SELECT si.image_url FROM sale_items si WHERE si.sale_id = r.sale_id AND si.pos = ri.ord AND si.name IS NOT DISTINCT FROM ri.item->>'name'),
        (SELECT si.image_url FROM sale_items si WHERE si.sale_id = r.sale_id AND si.name = ri.item->>'name' AND si.image_url IS NOT NULL LIMIT 1)
      ) IS NOT NULL
      THEN ri.item || jsonb_build_object('image_url', coalesce(
        (SELECT si.image_url FROM sale_items si WHERE si.sale_id = r.sale_id AND si.pos = ri.ord AND si.name IS NOT DISTINCT FROM ri.item->>'name'),
        (SELECT si.image_url FROM sale_items si WHERE si.sale_id = r.sale_id AND si.name = ri.item->>'name' AND si.image_url IS NOT NULL LIMIT 1)))
      ELSE ri.item END
      ORDER BY ri.ord
    ) AS items
  FROM public.cashback_reminders r,
       jsonb_array_elements(r.items) WITH ORDINALITY AS ri(item, ord)
  WHERE jsonb_typeof(r.items) = 'array' AND jsonb_array_length(r.items) > 0
  GROUP BY r.id
)
UPDATE public.cashback_reminders r SET items = rebuilt.items
FROM rebuilt WHERE rebuilt.id = r.id AND rebuilt.items IS DISTINCT FROM r.items;