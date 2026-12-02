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
 NEW.action_tag_ids := ARRAY(SELECT t.id FROM unnest(NEW.action_tag_ids) WITH ORDINALITY t(id, n) WHERE t.id IS NOT NULL GROUP BY t.id ORDER BY min(t.n));
 IF EXISTS (SELECT 1 FROM unnest(NEW.action_tag_ids) t(id) LEFT JOIN public.sale_action_tags tags ON tags.id = t.id WHERE tags.id IS NULL OR (NOT tags.is_active AND NOT (t.id = ANY(v_old)))) THEN
  RAISE EXCEPTION 'Etiqueta inválida ou inativa' USING ERRCODE = 'P0001';
 END IF;
 NEW.action_tag_id := NEW.action_tag_ids[1];
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_pos_sale_action_tags() FROM PUBLIC;