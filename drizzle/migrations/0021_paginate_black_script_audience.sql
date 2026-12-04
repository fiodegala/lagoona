CREATE OR REPLACE FUNCTION public.get_black_script_reminders(
 _store_id uuid DEFAULT NULL, _date_from date DEFAULT NULL, _date_to date DEFAULT NULL,
 _status text DEFAULT 'all', _search text DEFAULT NULL, _only_popup boolean DEFAULT false,
 _limit integer DEFAULT 1000, _offset integer DEFAULT 0
) RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
 r record; br public.black_reminders%ROWTYPE; v_offset integer := 0;
 v_count integer; v_skipped integer := 0; v_returned integer := 0;
 v_limit integer := LEAST(1000,GREATEST(1,COALESCE(_limit,1000)));
BEGIN
 IF _status NOT IN ('all','pending','sent') THEN RAISE EXCEPTION 'Status inválido'; END IF;
 LOOP
   v_count := 0;
   FOR r IN SELECT * FROM public.get_black_reminders(_store_id,_date_from,_date_to,'all',_search,false,1000,v_offset) LOOP
     v_count := v_count + 1;
     SELECT * INTO br FROM public.black_reminders b WHERE b.campaign_key = r.campaign_key AND b.customer_id = r.customer_id;
     IF _status = 'pending' AND br.collected_at IS NOT NULL THEN CONTINUE; END IF;
     IF _status = 'sent' AND br.collected_at IS NULL THEN CONTINUE; END IF;
     IF _only_popup THEN
       IF br.collected_at IS NOT NULL OR NOT COALESCE((SELECT enabled FROM public.black_settings WHERE id = 1),true)
         OR NULLIF(regexp_replace(COALESCE(r.customer_phone,''),'\D','','g'),'') IS NULL
         OR NOT EXISTS(SELECT 1 FROM public.black_viewers v WHERE v.user_id = auth.uid() AND (v.all_stores OR r.store_id = ANY(v.store_ids))) THEN CONTINUE; END IF;
     END IF;
     IF v_skipped < GREATEST(0,COALESCE(_offset,0)) THEN v_skipped := v_skipped + 1; CONTINUE; END IF;
     RETURN NEXT to_jsonb(r) || jsonb_build_object(
       'status',CASE WHEN br.collected_at IS NULL THEN 'pending' ELSE 'sent' END,
       'stage',CASE WHEN br.gift_sent_at IS NOT NULL THEN 3 WHEN r.sent_at IS NOT NULL THEN 2 ELSE 1 END,
       'response_at',br.response_at,'response_by',br.response_by,
       'gift_sent_at',br.gift_sent_at,'gift_sent_by',br.gift_sent_by,
       'collected_at',br.collected_at,'collected_by',br.collected_by);
     v_returned := v_returned + 1;
     IF v_returned >= v_limit THEN RETURN; END IF;
   END LOOP;
   IF v_count < 1000 THEN RETURN; END IF;
   v_offset := v_offset + 1000;
 END LOOP;
END; $$;
REVOKE ALL ON FUNCTION public.get_black_script_reminders(uuid,date,date,text,text,boolean,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_black_script_reminders(uuid,date,date,text,text,boolean,integer,integer) TO authenticated,service_role;