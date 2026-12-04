ALTER TABLE public.black_settings ADD COLUMN gift_message_template text NOT NULL DEFAULT '';
ALTER TABLE public.black_reminders ADD COLUMN response_at timestamptz, ADD COLUMN response_by uuid, ADD COLUMN gift_sent_at timestamptz, ADD COLUMN gift_sent_by uuid, ADD COLUMN collected_at timestamptz, ADD COLUMN collected_by uuid;

CREATE OR REPLACE FUNCTION public.get_black_script_reminders(
 _store_id uuid DEFAULT NULL, _date_from date DEFAULT NULL, _date_to date DEFAULT NULL,
 _status text DEFAULT 'all', _search text DEFAULT NULL, _only_popup boolean DEFAULT false,
 _limit integer DEFAULT 1000, _offset integer DEFAULT 0
) RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF _status NOT IN ('all','pending','sent') THEN RAISE EXCEPTION 'Status inválido'; END IF;
 RETURN QUERY
 SELECT to_jsonb(r) || jsonb_build_object(
   'status', CASE WHEN br.collected_at IS NULL THEN 'pending' ELSE 'sent' END,
   'stage', CASE WHEN br.gift_sent_at IS NOT NULL THEN 3 WHEN r.sent_at IS NOT NULL THEN 2 ELSE 1 END,
   'response_at', br.response_at, 'response_by', br.response_by,
   'gift_sent_at', br.gift_sent_at, 'gift_sent_by', br.gift_sent_by,
   'collected_at', br.collected_at, 'collected_by', br.collected_by)
 FROM public.get_black_reminders(_store_id, _date_from, _date_to, 'all', _search, false, 1000, 0) r
 LEFT JOIN public.black_reminders br ON br.campaign_key = r.campaign_key AND br.customer_id = r.customer_id
 WHERE (_status = 'all' OR (_status = 'pending' AND br.collected_at IS NULL) OR (_status = 'sent' AND br.collected_at IS NOT NULL))
   AND (NOT _only_popup OR (
     EXISTS (SELECT 1 FROM public.black_viewers v WHERE v.user_id = auth.uid() AND (v.all_stores OR r.store_id = ANY(v.store_ids)))
     AND COALESCE((SELECT enabled FROM public.black_settings WHERE id = 1), true)
     AND NULLIF(regexp_replace(COALESCE(r.customer_phone,''), '\D','','g'),'') IS NOT NULL
     AND br.collected_at IS NULL))
 ORDER BY r.last_purchase_at DESC, r.customer_name
 LIMIT LEAST(1000,GREATEST(1,COALESCE(_limit,1000))) OFFSET GREATEST(0,COALESCE(_offset,0));
END; $$;

CREATE OR REPLACE FUNCTION public.set_black_script_step(_customer_id uuid, _step text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 v_uid uuid := auth.uid(); v_campaign text; v_store uuid; v_mode text;
 v_row public.black_reminders%ROWTYPE;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
 IF _step NOT IN ('initial','response','gift','collected') THEN RAISE EXCEPTION 'Etapa inválida'; END IF;
 SELECT campaign_key, audience_mode INTO v_campaign,v_mode FROM public.black_settings WHERE id = 1;
 v_campaign := COALESCE(v_campaign,'black-2026');
 SELECT ps.store_id INTO v_store FROM public.pos_sales ps JOIN public.customers c ON c.id = ps.customer_id
 WHERE ps.customer_id = _customer_id AND c.is_active AND lower(btrim(c.name)) NOT LIKE 'consumidor final%'
 AND ps.status = 'completed' AND ps.total > 0 AND ps.sale_type IS DISTINCT FROM 'brinde'
 AND (v_mode = 'all_sales' OR EXISTS (SELECT 1 FROM public.sale_action_tags t WHERE lower(btrim(t.name)) = 'black' AND (t.id = ps.action_tag_id OR t.id = ANY(COALESCE(ps.action_tag_ids,'{}'::uuid[])))))
 AND public.can_view_black_store(v_uid,ps.store_id) ORDER BY ps.created_at DESC LIMIT 1;
 IF v_store IS NULL THEN RAISE EXCEPTION 'Cliente fora do público da campanha ou sem permissão para a loja' USING ERRCODE = '42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_campaign || _customer_id::text,0));
 INSERT INTO public.black_reminders(campaign_key,customer_id,store_id) VALUES(v_campaign,_customer_id,v_store) ON CONFLICT(campaign_key,customer_id) DO NOTHING;
 SELECT * INTO v_row FROM public.black_reminders WHERE campaign_key = v_campaign AND customer_id = _customer_id FOR UPDATE;
 IF _step = 'initial' THEN
   UPDATE public.black_reminders SET status = 'sent', sent_at = COALESCE(sent_at,now()), sent_by = COALESCE(sent_by,v_uid), updated_at = now() WHERE id = v_row.id;
 ELSIF _step = 'response' THEN
   IF v_row.sent_at IS NULL THEN RAISE EXCEPTION 'Envie a mensagem inicial primeiro'; END IF;
   UPDATE public.black_reminders SET response_at = COALESCE(response_at,now()), response_by = COALESCE(response_by,v_uid), updated_at = now() WHERE id = v_row.id;
 ELSIF _step = 'gift' THEN
   IF v_row.sent_at IS NULL OR v_row.response_at IS NULL THEN RAISE EXCEPTION 'Confirme a resposta do cliente antes de enviar a mensagem do presente'; END IF;
   UPDATE public.black_reminders SET gift_sent_at = COALESCE(gift_sent_at,now()), gift_sent_by = COALESCE(gift_sent_by,v_uid), updated_at = now() WHERE id = v_row.id;
 ELSE
   IF v_row.gift_sent_at IS NULL THEN RAISE EXCEPTION 'Envie a mensagem do presente antes de registrar a retirada'; END IF;
   UPDATE public.black_reminders SET collected_at = COALESCE(collected_at,now()), collected_by = COALESCE(collected_by,v_uid), updated_at = now() WHERE id = v_row.id;
 END IF;
END; $$;
REVOKE ALL ON FUNCTION public.get_black_script_reminders(uuid,date,date,text,text,boolean,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_black_script_reminders(uuid,date,date,text,text,boolean,integer,integer) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.set_black_script_step(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_black_script_step(uuid,text) TO authenticated,service_role;