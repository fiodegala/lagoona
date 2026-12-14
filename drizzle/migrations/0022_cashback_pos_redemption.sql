ALTER TABLE public.cashback_reminders
  ADD COLUMN redeemed_sale_id uuid REFERENCES public.pos_sales(id) ON DELETE SET NULL,
  ADD COLUMN redeemed_at timestamptz,
  ADD COLUMN redeemed_by uuid;

CREATE UNIQUE INDEX cashback_reminders_redeemed_sale_unique
  ON public.cashback_reminders (redeemed_sale_id) WHERE redeemed_sale_id IS NOT NULL;
CREATE INDEX cashback_reminders_customer_active_idx
  ON public.cashback_reminders (customer_id, expires_at, status) WHERE redeemed_sale_id IS NULL;

ALTER TABLE public.pos_sales
  ADD COLUMN cashback_reminder_id uuid REFERENCES public.cashback_reminders(id) ON DELETE SET NULL,
  ADD COLUMN cashback_notice_status text,
  ADD COLUMN cashback_message_sender_id uuid;

ALTER TABLE public.pos_sales
  ADD CONSTRAINT pos_sales_cashback_notice_status_check
  CHECK (cashback_notice_status IS NULL OR cashback_notice_status IN ('used', 'not_cashback', 'below_minimum'));

CREATE INDEX pos_sales_cashback_reminder_idx ON public.pos_sales (cashback_reminder_id) WHERE cashback_reminder_id IS NOT NULL;
CREATE INDEX pos_sales_cashback_sender_idx ON public.pos_sales (cashback_message_sender_id) WHERE cashback_message_sender_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.get_active_customer_cashback(_customer_id uuid, _store_id uuid)
RETURNS TABLE (
  id uuid,
  sale_id uuid,
  sale_date timestamptz,
  sale_total numeric,
  cashback_value numeric,
  min_use_value numeric,
  expires_at date,
  store_name text,
  message_status text,
  message_sent_by uuid,
  message_sent_by_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.id, r.sale_id, r.sale_date, r.sale_total, r.cashback_value, r.min_use_value,
    r.expires_at, r.store_name, r.status, r.sent_by, p.full_name
  FROM public.cashback_reminders r
  JOIN public.pos_sales source_sale ON source_sale.id = r.sale_id AND source_sale.status = 'completed'
  LEFT JOIN public.profiles p ON p.user_id = r.sent_by
  WHERE auth.uid() IS NOT NULL
    AND _customer_id IS NOT NULL
    AND _store_id IS NOT NULL
    AND (public.has_role(auth.uid(), 'admin') OR _store_id IN (SELECT public.user_store_ids(auth.uid())))
    AND r.customer_id = _customer_id
    AND r.status IN ('pending', 'sent')
    AND r.redeemed_sale_id IS NULL
    AND r.expires_at >= (now() AT TIME ZONE 'America/Sao_Paulo')::date
  ORDER BY r.expires_at, r.sale_date, r.id;
$$;

REVOKE ALL ON FUNCTION public.get_active_customer_cashback(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_customer_cashback(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_pos_sale_cashback()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  cashback_tag_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.cashback_reminder_id IS DISTINCT FROM OLD.cashback_reminder_id
      OR NEW.cashback_notice_status IS DISTINCT FROM OLD.cashback_notice_status
      OR NEW.cashback_message_sender_id IS DISTINCT FROM OLD.cashback_message_sender_id THEN
      RAISE EXCEPTION 'O registro de cashback da venda não pode ser alterado';
    END IF;

    IF OLD.cashback_notice_status = 'used' AND NEW.status <> 'cancelled' THEN
      SELECT min_use_value INTO r FROM public.cashback_reminders WHERE id = NEW.cashback_reminder_id;
      IF NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.total < r.min_use_value OR NEW.sale_type <> 'varejo' THEN
        RAISE EXCEPTION 'A venda editada não atende mais às regras do cashback utilizado';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.cashback_notice_status IS NULL AND NEW.cashback_reminder_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.cashback_notice_status IS NULL OR NEW.cashback_reminder_id IS NULL THEN
    RAISE EXCEPTION 'Informe o cashback e a decisão do atendimento';
  END IF;

  IF NEW.status <> 'completed' OR NEW.sale_type <> 'varejo' THEN
    RAISE EXCEPTION 'O cashback só pode ser registrado em vendas de varejo concluídas';
  END IF;

  SELECT * INTO r
  FROM public.cashback_reminders cr
  JOIN public.pos_sales source_sale ON source_sale.id = cr.sale_id AND source_sale.status = 'completed'
  WHERE cr.id = NEW.cashback_reminder_id
    AND cr.customer_id = NEW.customer_id
    AND cr.status IN ('pending', 'sent')
    AND cr.redeemed_sale_id IS NULL
    AND cr.expires_at >= (now() AT TIME ZONE 'America/Sao_Paulo')::date;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este cashback não está mais válido para o cliente';
  END IF;

  IF NEW.cashback_notice_status = 'below_minimum' AND NEW.total >= r.min_use_value THEN
    RAISE EXCEPTION 'Esta compra já atingiu o valor mínimo do cashback';
  END IF;

  IF NEW.cashback_notice_status = 'used' THEN
    IF NEW.total < r.min_use_value THEN
      RAISE EXCEPTION 'Faltam R$ % para usar este cashback', trim(to_char(r.min_use_value - NEW.total, 'FM999999990D00'));
    END IF;

    SELECT id INTO cashback_tag_id
    FROM public.sale_action_tags
    WHERE lower(trim(name)) = 'cashback'
    ORDER BY is_active DESC, created_at
    LIMIT 1;

    IF cashback_tag_id IS NULL THEN
      RAISE EXCEPTION 'A etiqueta Cashback não foi encontrada';
    END IF;

    NEW.action_tag_ids := coalesce(NEW.action_tag_ids, '{}'::uuid[]);
    IF NOT NEW.action_tag_ids @> ARRAY[cashback_tag_id] THEN
      NEW.action_tag_ids := array_append(NEW.action_tag_ids, cashback_tag_id);
    END IF;
    NEW.action_tag_id := coalesce(NEW.action_tag_id, cashback_tag_id);
    NEW.cashback_message_sender_id := r.sent_by;
  ELSE
    NEW.cashback_message_sender_id := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER pos_sales_validate_cashback_before_insert
BEFORE INSERT ON public.pos_sales
FOR EACH ROW EXECUTE FUNCTION public.validate_pos_sale_cashback();

CREATE TRIGGER pos_sales_validate_cashback_before_update
BEFORE UPDATE ON public.pos_sales
FOR EACH ROW EXECUTE FUNCTION public.validate_pos_sale_cashback();

CREATE OR REPLACE FUNCTION public.sync_pos_sale_cashback_redemption()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE claimed_id uuid;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.cashback_notice_status = 'used' THEN
    UPDATE public.cashback_reminders
    SET redeemed_sale_id = NEW.id, redeemed_at = now(), redeemed_by = auth.uid(), updated_at = now()
    WHERE id = NEW.cashback_reminder_id
      AND redeemed_sale_id IS NULL
      AND status IN ('pending', 'sent')
      AND expires_at >= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    RETURNING id INTO claimed_id;

    IF claimed_id IS NULL THEN
      RAISE EXCEPTION 'Este cashback acabou de ser utilizado em outra venda';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.cashback_notice_status = 'used' AND OLD.status <> 'cancelled' AND NEW.status = 'cancelled' THEN
    UPDATE public.cashback_reminders
    SET redeemed_sale_id = NULL, redeemed_at = NULL, redeemed_by = NULL, updated_at = now()
    WHERE id = OLD.cashback_reminder_id AND redeemed_sale_id = OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER pos_sales_cashback_redemption_after_insert
AFTER INSERT ON public.pos_sales
FOR EACH ROW EXECUTE FUNCTION public.sync_pos_sale_cashback_redemption();

CREATE TRIGGER pos_sales_cashback_release_after_cancel
AFTER UPDATE OF status ON public.pos_sales
FOR EACH ROW EXECUTE FUNCTION public.sync_pos_sale_cashback_redemption();