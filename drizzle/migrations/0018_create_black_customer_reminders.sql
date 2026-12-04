CREATE TABLE public.black_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT true,
  campaign_name text NOT NULL DEFAULT 'Black Fio de Gala' CHECK (length(btrim(campaign_name)) BETWEEN 1 AND 80),
  campaign_key text NOT NULL DEFAULT 'black-2026' CHECK (length(btrim(campaign_key)) BETWEEN 1 AND 80),
  audience_mode text NOT NULL DEFAULT 'all_sales' CHECK (audience_mode IN ('all_sales', 'black_tag')),
  message_template text NOT NULL DEFAULT E'Olá, {nome}! Tudo bem? Aqui é da Fio de Gala 💛\nVimos que você já comprou com a gente e preparamos condições especiais de Black para você!\nSua última compra foi em {data_compra}, na loja {loja}. Fale com a gente para aproveitar as ofertas. Esperamos você!',
  image_url text NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL
);

GRANT SELECT, INSERT, UPDATE ON public.black_settings TO authenticated;
GRANT ALL ON public.black_settings TO service_role;
ALTER TABLE public.black_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can read black settings"
  ON public.black_settings FOR SELECT TO authenticated
  USING (public.has_any_admin_role(auth.uid()));
CREATE POLICY "Admins insert black settings"
  ON public.black_settings FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins update black settings"
  ON public.black_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE public.black_viewers (
  user_id uuid PRIMARY KEY,
  all_stores boolean NOT NULL DEFAULT false,
  store_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.black_viewers TO authenticated;
GRANT ALL ON public.black_viewers TO service_role;
ALTER TABLE public.black_viewers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own black viewer row"
  ON public.black_viewers FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins insert black viewers"
  ON public.black_viewers FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins update black viewers"
  ON public.black_viewers FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins delete black viewers"
  ON public.black_viewers FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE public.black_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_key text NOT NULL,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  store_id uuid NULL REFERENCES public.stores(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent')),
  sent_at timestamptz NULL,
  sent_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_key, customer_id)
);

CREATE INDEX idx_black_reminders_campaign_status ON public.black_reminders (campaign_key, status);
GRANT SELECT ON public.black_reminders TO authenticated;
GRANT ALL ON public.black_reminders TO service_role;
ALTER TABLE public.black_reminders ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_view_black_store(_user_id uuid, _store_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.has_role(_user_id, 'admin'::public.app_role) OR EXISTS (
    SELECT 1 FROM public.black_viewers v
    WHERE v.user_id = _user_id
      AND (v.all_stores OR (_store_id IS NOT NULL AND _store_id = ANY (v.store_ids)))
  );
$$;

CREATE POLICY "Assigned users read black reminders"
  ON public.black_reminders FOR SELECT TO authenticated
  USING (public.can_view_black_store(auth.uid(), store_id));

CREATE OR REPLACE FUNCTION public.get_black_reminders(
  _store_id uuid DEFAULT NULL,
  _date_from date DEFAULT NULL,
  _date_to date DEFAULT NULL,
  _status text DEFAULT 'all',
  _search text DEFAULT NULL,
  _only_popup boolean DEFAULT false,
  _limit integer DEFAULT 1000,
  _offset integer DEFAULT 0
)
RETURNS TABLE (
  campaign_key text,
  customer_id uuid,
  customer_name text,
  customer_phone text,
  customer_document text,
  store_id uuid,
  store_name text,
  last_purchase_at timestamptz,
  last_purchase_total numeric,
  purchase_count integer,
  purchases_total numeric,
  status text,
  sent_at timestamptz,
  sent_by uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_viewer_exists boolean := false;
  v_viewer_all_stores boolean := false;
  v_viewer_store_ids uuid[] := '{}'::uuid[];
  v_enabled boolean := true;
  v_campaign_key text := 'black-2026';
  v_audience_mode text := 'all_sales';
  v_search text := lower(btrim(COALESCE(_search, '')));
  v_digits text := regexp_replace(COALESCE(_search, ''), '\D', '', 'g');
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  IF _status NOT IN ('all', 'pending', 'sent') THEN RAISE EXCEPTION 'Status inválido'; END IF;
  IF _date_from IS NOT NULL AND _date_to IS NOT NULL AND _date_from > _date_to THEN
    RAISE EXCEPTION 'A data inicial deve ser anterior à data final';
  END IF;

  v_is_admin := public.has_role(v_uid, 'admin'::public.app_role);
  SELECT true, v.all_stores, COALESCE(v.store_ids, '{}'::uuid[])
    INTO v_viewer_exists, v_viewer_all_stores, v_viewer_store_ids
    FROM public.black_viewers v WHERE v.user_id = v_uid;

  SELECT s.enabled, s.campaign_key, s.audience_mode
    INTO v_enabled, v_campaign_key, v_audience_mode
    FROM public.black_settings s WHERE s.id = 1;
  v_enabled := COALESCE(v_enabled, true);
  v_campaign_key := COALESCE(v_campaign_key, 'black-2026');
  v_audience_mode := COALESCE(v_audience_mode, 'all_sales');

  IF _only_popup THEN
    IF NOT COALESCE(v_viewer_exists, false) OR NOT v_enabled THEN RETURN; END IF;
    IF NOT v_viewer_all_stores AND COALESCE(array_length(v_viewer_store_ids, 1), 0) = 0 THEN RETURN; END IF;
  ELSIF NOT v_is_admin AND NOT COALESCE(v_viewer_exists, false) THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH eligible_sales AS (
    SELECT ps.customer_id, ps.store_id, ps.total, ps.created_at
    FROM public.pos_sales ps
    WHERE ps.customer_id IS NOT NULL
      AND ps.status = 'completed'
      AND ps.total > 0
      AND ps.sale_type IS DISTINCT FROM 'brinde'
      AND (_store_id IS NULL OR ps.store_id = _store_id)
      AND (_date_from IS NULL OR (ps.created_at AT TIME ZONE 'America/Sao_Paulo')::date >= _date_from)
      AND (_date_to IS NULL OR (ps.created_at AT TIME ZONE 'America/Sao_Paulo')::date <= _date_to)
      AND (
        v_audience_mode = 'all_sales' OR EXISTS (
          SELECT 1 FROM public.sale_action_tags sat
          WHERE lower(btrim(sat.name)) = 'black'
            AND (sat.id = ps.action_tag_id OR sat.id = ANY(COALESCE(ps.action_tag_ids, '{}'::uuid[])))
        )
      )
      AND (
        (NOT _only_popup AND v_is_admin)
        OR v_viewer_all_stores
        OR (ps.store_id IS NOT NULL AND ps.store_id = ANY(v_viewer_store_ids))
      )
    UNION ALL
    SELECT o.customer_id, o.store_id, o.total, o.created_at
    FROM public.orders o
    WHERE v_audience_mode = 'all_sales'
      AND o.customer_id IS NOT NULL
      AND o.status IN ('confirmed', 'completed', 'delivered', 'processing', 'shipped', 'paid', 'concluido', 'enviado', 'pago')
      AND o.total > 0
      AND (_store_id IS NULL OR o.store_id = _store_id)
      AND (_date_from IS NULL OR (o.created_at AT TIME ZONE 'America/Sao_Paulo')::date >= _date_from)
      AND (_date_to IS NULL OR (o.created_at AT TIME ZONE 'America/Sao_Paulo')::date <= _date_to)
      AND (
        (NOT _only_popup AND v_is_admin)
        OR v_viewer_all_stores
        OR (o.store_id IS NOT NULL AND o.store_id = ANY(v_viewer_store_ids))
      )
  ), aggregated AS (
    SELECT
      c.id AS customer_id,
      c.name AS customer_name,
      c.phone AS customer_phone,
      c.document AS customer_document,
      (array_agg(es.store_id ORDER BY es.created_at DESC))[1] AS latest_store_id,
      max(es.created_at) AS last_purchase_at,
      (array_agg(es.total ORDER BY es.created_at DESC))[1] AS last_purchase_total,
      count(*)::integer AS purchase_count,
      sum(es.total) AS purchases_total
    FROM eligible_sales es
    JOIN public.customers c ON c.id = es.customer_id
    WHERE c.is_active = true
      AND lower(btrim(c.name)) NOT LIKE 'consumidor final%'
      AND (NOT _only_popup OR NULLIF(regexp_replace(COALESCE(c.phone, ''), '\D', '', 'g'), '') IS NOT NULL)
      AND (
        v_search = ''
        OR lower(c.name) LIKE '%' || v_search || '%'
        OR (v_digits <> '' AND (
          regexp_replace(COALESCE(c.phone, ''), '\D', '', 'g') LIKE '%' || v_digits || '%'
          OR regexp_replace(COALESCE(c.document, ''), '\D', '', 'g') LIKE '%' || v_digits || '%'
        ))
      )
    GROUP BY c.id, c.name, c.phone, c.document
  )
  SELECT
    v_campaign_key,
    a.customer_id,
    a.customer_name,
    a.customer_phone,
    a.customer_document,
    a.latest_store_id,
    st.name,
    a.last_purchase_at,
    a.last_purchase_total,
    a.purchase_count,
    a.purchases_total,
    COALESCE(br.status, 'pending'),
    br.sent_at,
    br.sent_by
  FROM aggregated a
  LEFT JOIN public.stores st ON st.id = a.latest_store_id
  LEFT JOIN public.black_reminders br
    ON br.customer_id = a.customer_id AND br.campaign_key = v_campaign_key
  WHERE (NOT _only_popup OR COALESCE(br.status, 'pending') = 'pending')
    AND (_status = 'all' OR COALESCE(br.status, 'pending') = _status)
  ORDER BY a.last_purchase_at DESC, a.customer_name ASC
  LIMIT LEAST(1000, GREATEST(1, COALESCE(_limit, 1000)))
  OFFSET GREATEST(0, COALESCE(_offset, 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.set_black_reminder_status(
  _customer_id uuid,
  _status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_campaign_key text := 'black-2026';
  v_audience_mode text := 'all_sales';
  v_store_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
  IF _status NOT IN ('pending', 'sent') THEN RAISE EXCEPTION 'Status inválido'; END IF;

  SELECT s.campaign_key, s.audience_mode INTO v_campaign_key, v_audience_mode
    FROM public.black_settings s WHERE s.id = 1;
  v_campaign_key := COALESCE(v_campaign_key, 'black-2026');
  v_audience_mode := COALESCE(v_audience_mode, 'all_sales');

  WITH eligible_sales AS (
    SELECT ps.store_id, ps.created_at
    FROM public.pos_sales ps
    JOIN public.customers c ON c.id = ps.customer_id
    WHERE ps.customer_id = _customer_id
      AND c.is_active = true
      AND lower(btrim(c.name)) NOT LIKE 'consumidor final%'
      AND ps.status = 'completed' AND ps.total > 0 AND ps.sale_type IS DISTINCT FROM 'brinde'
      AND (
        v_audience_mode = 'all_sales' OR EXISTS (
          SELECT 1 FROM public.sale_action_tags sat
          WHERE lower(btrim(sat.name)) = 'black'
            AND (sat.id = ps.action_tag_id OR sat.id = ANY(COALESCE(ps.action_tag_ids, '{}'::uuid[])))
        )
      )
    UNION ALL
    SELECT o.store_id, o.created_at
    FROM public.orders o
    JOIN public.customers c ON c.id = o.customer_id
    WHERE v_audience_mode = 'all_sales'
      AND o.customer_id = _customer_id
      AND c.is_active = true
      AND lower(btrim(c.name)) NOT LIKE 'consumidor final%'
      AND o.status IN ('confirmed', 'completed', 'delivered', 'processing', 'shipped', 'paid', 'concluido', 'enviado', 'pago')
      AND o.total > 0
  )
  SELECT es.store_id INTO v_store_id
    FROM eligible_sales es
    WHERE public.can_view_black_store(v_uid, es.store_id)
    ORDER BY es.created_at DESC LIMIT 1;

  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'Cliente fora do público da campanha ou sem permissão para a loja' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.black_reminders (
    campaign_key, customer_id, store_id, status, sent_at, sent_by, updated_at
  ) VALUES (
    v_campaign_key, _customer_id, v_store_id, _status,
    CASE WHEN _status = 'sent' THEN now() ELSE NULL END,
    CASE WHEN _status = 'sent' THEN v_uid ELSE NULL END,
    now()
  )
  ON CONFLICT (campaign_key, customer_id) DO UPDATE SET
    store_id = EXCLUDED.store_id,
    status = EXCLUDED.status,
    sent_at = EXCLUDED.sent_at,
    sent_by = EXCLUDED.sent_by,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.can_view_black_store(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_black_reminders(uuid, date, date, text, text, boolean, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_black_reminder_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_black_store(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_black_reminders(uuid, date, date, text, text, boolean, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_black_reminder_status(uuid, text) TO authenticated, service_role;

INSERT INTO public.black_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
