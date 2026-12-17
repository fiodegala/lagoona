CREATE TABLE public.vip_group_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  group_link text NOT NULL DEFAULT 'https://chat.whatsapp.com/GBX9TVzcgQl3JxHrcb92Ls' CHECK (length(btrim(group_link)) BETWEEN 1 AND 300),
  message_template text NOT NULL DEFAULT E'Olá, {nome}, tudo bem? Aqui é da Fio de Gala.\n\nQueremos convidar você para fazer parte do nosso Grupo VIP no WhatsApp! Quem está no grupo tem vantagens exclusivas:\n\n- Lançamentos antecipados\n- Descontos exclusivos\n- Ofertas exclusivas\n- Sorteios exclusivos\n- Prioridade na separação do pedido\n\nPara entrar, é só clicar no link abaixo:\n{link_grupo}\n\nEsperamos você por lá!',
  image_url text NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL
);

GRANT SELECT, INSERT, UPDATE ON public.vip_group_settings TO authenticated;
GRANT ALL ON public.vip_group_settings TO service_role;
ALTER TABLE public.vip_group_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can read vip group settings"
  ON public.vip_group_settings FOR SELECT TO authenticated
  USING (public.has_any_admin_role(auth.uid()));
CREATE POLICY "Admins insert vip group settings"
  ON public.vip_group_settings FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins update vip group settings"
  ON public.vip_group_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE public.vip_group_viewers (
  user_id uuid PRIMARY KEY,
  all_stores boolean NOT NULL DEFAULT false,
  store_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vip_group_viewers TO authenticated;
GRANT ALL ON public.vip_group_viewers TO service_role;
ALTER TABLE public.vip_group_viewers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own vip group viewer row"
  ON public.vip_group_viewers FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins insert vip group viewers"
  ON public.vip_group_viewers FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins update vip group viewers"
  ON public.vip_group_viewers FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins delete vip group viewers"
  ON public.vip_group_viewers FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE public.vip_group_invites (
  customer_id uuid PRIMARY KEY REFERENCES public.customers(id) ON DELETE CASCADE,
  store_id uuid NULL REFERENCES public.stores(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent')),
  sent_at timestamptz NULL,
  sent_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_vip_group_invites_status ON public.vip_group_invites (status);
CREATE INDEX idx_vip_group_invites_store ON public.vip_group_invites (store_id);
GRANT SELECT ON public.vip_group_invites TO authenticated;
GRANT ALL ON public.vip_group_invites TO service_role;
ALTER TABLE public.vip_group_invites ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_view_vip_group_store(_user_id uuid, _store_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.has_role(_user_id, 'admin'::public.app_role) OR EXISTS (
    SELECT 1 FROM public.vip_group_viewers v
    WHERE v.user_id = _user_id
      AND (v.all_stores OR (_store_id IS NOT NULL AND _store_id = ANY (v.store_ids)))
  );
$$;

CREATE POLICY "Assigned users read vip group invites"
  ON public.vip_group_invites FOR SELECT TO authenticated
  USING (public.can_view_vip_group_store(auth.uid(), store_id));

CREATE OR REPLACE FUNCTION public.get_vip_group_invites(
  _store_id uuid DEFAULT NULL,
  _date_from date DEFAULT NULL,
  _date_to date DEFAULT NULL,
  _status text DEFAULT 'all',
  _search text DEFAULT NULL,
  _limit integer DEFAULT 50,
  _offset integer DEFAULT 0
)
RETURNS TABLE (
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
  sent_by uuid,
  total_count bigint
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
    FROM public.vip_group_viewers v WHERE v.user_id = v_uid;
  v_viewer_all_stores := COALESCE(v_viewer_all_stores, false);
  v_viewer_store_ids := COALESCE(v_viewer_store_ids, '{}'::uuid[]);

  IF NOT v_is_admin AND NOT COALESCE(v_viewer_exists, false) THEN RETURN; END IF;

  RETURN QUERY
  WITH eligible_sales AS (
    SELECT ps.customer_id AS cid, ps.store_id AS sid, ps.total AS amount, ps.created_at AS bought_at
    FROM public.pos_sales ps
    WHERE ps.customer_id IS NOT NULL
      AND ps.status = 'completed'
      AND ps.total > 0
      AND ps.sale_type IS DISTINCT FROM 'brinde'
      AND (_store_id IS NULL OR ps.store_id = _store_id)
      AND (_date_from IS NULL OR (ps.created_at AT TIME ZONE 'America/Sao_Paulo')::date >= _date_from)
      AND (_date_to IS NULL OR (ps.created_at AT TIME ZONE 'America/Sao_Paulo')::date <= _date_to)
      AND (v_is_admin OR v_viewer_all_stores OR (ps.store_id IS NOT NULL AND ps.store_id = ANY(v_viewer_store_ids)))
    UNION ALL
    SELECT o.customer_id, o.store_id, o.total, o.created_at
    FROM public.orders o
    WHERE o.customer_id IS NOT NULL
      AND o.status IN ('confirmed', 'completed', 'delivered', 'processing', 'shipped', 'paid', 'concluido', 'enviado', 'pago')
      AND o.total > 0
      AND (_store_id IS NULL OR o.store_id = _store_id)
      AND (_date_from IS NULL OR (o.created_at AT TIME ZONE 'America/Sao_Paulo')::date >= _date_from)
      AND (_date_to IS NULL OR (o.created_at AT TIME ZONE 'America/Sao_Paulo')::date <= _date_to)
      AND (v_is_admin OR v_viewer_all_stores OR (o.store_id IS NOT NULL AND o.store_id = ANY(v_viewer_store_ids)))
  ), aggregated AS (
    SELECT
      c.id AS cid,
      c.name AS cname,
      c.phone AS cphone,
      c.document AS cdocument,
      (array_agg(es.sid ORDER BY es.bought_at DESC))[1] AS latest_store_id,
      max(es.bought_at) AS last_at,
      (array_agg(es.amount ORDER BY es.bought_at DESC))[1] AS last_total,
      count(*)::integer AS purchases,
      sum(es.amount) AS purchases_sum
    FROM eligible_sales es
    JOIN public.customers c ON c.id = es.cid
    WHERE c.is_active = true
      AND lower(btrim(c.name)) NOT LIKE 'consumidor final%'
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
    a.cid,
    a.cname,
    a.cphone,
    a.cdocument,
    a.latest_store_id,
    st.name,
    a.last_at,
    a.last_total,
    a.purchases,
    a.purchases_sum,
    COALESCE(vi.status, 'pending'),
    vi.sent_at,
    vi.sent_by,
    count(*) OVER ()
  FROM aggregated a
  LEFT JOIN public.stores st ON st.id = a.latest_store_id
  LEFT JOIN public.vip_group_invites vi ON vi.customer_id = a.cid
  WHERE (_status = 'all' OR COALESCE(vi.status, 'pending') = _status)
  ORDER BY a.last_at DESC, a.cid
  LIMIT LEAST(1000, GREATEST(1, COALESCE(_limit, 50)))
  OFFSET GREATEST(0, COALESCE(_offset, 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.set_vip_group_invite_status(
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
  v_store_id uuid;
  v_found boolean := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
  IF _status NOT IN ('pending', 'sent') THEN RAISE EXCEPTION 'Status inválido'; END IF;

  WITH eligible_sales AS (
    SELECT ps.store_id AS sid, ps.created_at AS bought_at
    FROM public.pos_sales ps
    WHERE ps.customer_id = _customer_id
      AND ps.status = 'completed' AND ps.total > 0 AND ps.sale_type IS DISTINCT FROM 'brinde'
    UNION ALL
    SELECT o.store_id, o.created_at
    FROM public.orders o
    WHERE o.customer_id = _customer_id
      AND o.status IN ('confirmed', 'completed', 'delivered', 'processing', 'shipped', 'paid', 'concluido', 'enviado', 'pago')
      AND o.total > 0
  )
  SELECT true, es.sid INTO v_found, v_store_id
    FROM eligible_sales es
    JOIN public.customers c ON c.id = _customer_id
    WHERE c.is_active = true
      AND lower(btrim(c.name)) NOT LIKE 'consumidor final%'
      AND public.can_view_vip_group_store(v_uid, es.sid)
    ORDER BY es.bought_at DESC LIMIT 1;

  IF NOT COALESCE(v_found, false) THEN
    RAISE EXCEPTION 'Cliente sem compra concluída ou sem permissão para a loja' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.vip_group_invites AS vi (customer_id, store_id, status, sent_at, sent_by, updated_at)
  VALUES (
    _customer_id, v_store_id, _status,
    CASE WHEN _status = 'sent' THEN now() ELSE NULL END,
    CASE WHEN _status = 'sent' THEN v_uid ELSE NULL END,
    now()
  )
  ON CONFLICT ON CONSTRAINT vip_group_invites_pkey DO UPDATE SET
    store_id = EXCLUDED.store_id,
    status = EXCLUDED.status,
    sent_at = CASE WHEN EXCLUDED.status = 'sent' THEN COALESCE(vi.sent_at, EXCLUDED.sent_at) ELSE NULL END,
    sent_by = CASE WHEN EXCLUDED.status = 'sent' THEN COALESCE(vi.sent_by, EXCLUDED.sent_by) ELSE NULL END,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.can_view_vip_group_store(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_vip_group_invites(uuid, date, date, text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_vip_group_invite_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_vip_group_store(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_vip_group_invites(uuid, date, date, text, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_vip_group_invite_status(uuid, text) TO authenticated, service_role;

INSERT INTO public.vip_group_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;