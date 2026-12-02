ALTER TABLE public.pos_sales ADD COLUMN action_tag_ids uuid[];
UPDATE public.pos_sales SET action_tag_ids = CASE WHEN action_tag_id IS NULL THEN '{}'::uuid[] ELSE ARRAY[action_tag_id] END;
CREATE INDEX pos_sales_action_tag_ids_idx ON public.pos_sales USING gin(action_tag_ids);
COMMENT ON COLUMN public.pos_sales.action_tag_id IS 'Compatibility: first action tag; multiple attribution uses action_tag_ids.';
CREATE OR REPLACE FUNCTION public.sync_pos_sale_action_tags() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old uuid[] := '{}'::uuid[];
BEGIN
 IF TG_OP = 'UPDATE' THEN
  v_old := COALESCE(OLD.action_tag_ids, ARRAY_REMOVE(ARRAY[OLD.action_tag_id], NULL));
  IF NEW.action_tag_ids IS NOT DISTINCT FROM OLD.action_tag_ids AND NEW.action_tag_id IS DISTINCT FROM OLD.action_tag_id THEN
   NEW.action_tag_ids := ARRAY_REMOVE(ARRAY[NEW.action_tag_id], NULL);
  END IF;
 END IF;
 NEW.action_tag_ids := COALESCE(NEW.action_tag_ids, ARRAY_REMOVE(ARRAY[NEW.action_tag_id], NULL));
 NEW.action_tag_ids := ARRAY(SELECT DISTINCT t.id FROM unnest(NEW.action_tag_ids) WITH ORDINALITY t(id, n) WHERE t.id IS NOT NULL GROUP BY t.id ORDER BY min(t.n));
 IF EXISTS (SELECT 1 FROM unnest(NEW.action_tag_ids) t(id) LEFT JOIN public.sale_action_tags tags ON tags.id = t.id WHERE tags.id IS NULL OR (NOT tags.is_active AND NOT (t.id = ANY(v_old)))) THEN
  RAISE EXCEPTION 'Etiqueta inválida ou inativa' USING ERRCODE = 'P0001';
 END IF;
 NEW.action_tag_id := NEW.action_tag_ids[1];
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_pos_sale_action_tags() FROM PUBLIC;
CREATE TRIGGER sync_pos_sale_action_tags BEFORE INSERT OR UPDATE OF action_tag_id, action_tag_ids ON public.pos_sales FOR EACH ROW EXECUTE FUNCTION public.sync_pos_sale_action_tags();
CREATE OR REPLACE FUNCTION public.set_pos_sale_action_tags(_sale_id uuid, _action_tag_ids uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_sale record; v_allowed boolean := false;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
 SELECT id, status, store_id, user_id, seller_id INTO v_sale FROM public.pos_sales WHERE id = _sale_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Venda não encontrada' USING ERRCODE = 'P0002'; END IF;
 IF v_sale.status IS DISTINCT FROM 'completed' THEN RAISE EXCEPTION 'Só é possível alterar as etiquetas de vendas concluídas' USING ERRCODE = 'P0001'; END IF;
 IF public.has_role(v_uid, 'admin') OR EXISTS (SELECT 1 FROM public.user_menu_permissions WHERE user_id = v_uid AND 'sales-manage' = ANY(allowed_menus)) THEN
  v_allowed := true;
 ELSIF public.has_role(v_uid, 'manager') THEN
  v_allowed := ((v_sale.store_id IS NOT NULL AND v_sale.store_id IN (SELECT public.user_store_ids(v_uid))) OR v_sale.user_id = v_uid OR v_sale.seller_id = v_uid);
 ELSIF public.has_any_admin_role(v_uid) THEN
  v_allowed := (v_sale.user_id = v_uid OR v_sale.seller_id = v_uid);
 END IF;
 IF NOT v_allowed THEN RAISE EXCEPTION 'Sem permissão para alterar as etiquetas desta venda' USING ERRCODE = '42501'; END IF;
 UPDATE public.pos_sales SET action_tag_ids = COALESCE(_action_tag_ids, '{}'::uuid[]) WHERE id = _sale_id;
END $$;
REVOKE ALL ON FUNCTION public.set_pos_sale_action_tags(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_pos_sale_action_tags(uuid, uuid[]) TO authenticated, service_role;