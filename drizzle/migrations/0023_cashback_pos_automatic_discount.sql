ALTER TABLE public.pos_sales
  ADD COLUMN cashback_discount_amount numeric NOT NULL DEFAULT 0;

ALTER TABLE public.pos_sales
  ADD CONSTRAINT pos_sales_cashback_discount_nonnegative CHECK (cashback_discount_amount >= 0);

CREATE OR REPLACE FUNCTION public.validate_pos_sale_cashback()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  cashback_tag_id uuid;
  purchase_before_cashback numeric;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.cashback_reminder_id IS DISTINCT FROM OLD.cashback_reminder_id
      OR NEW.cashback_notice_status IS DISTINCT FROM OLD.cashback_notice_status
      OR NEW.cashback_message_sender_id IS DISTINCT FROM OLD.cashback_message_sender_id
      OR NEW.cashback_discount_amount IS DISTINCT FROM OLD.cashback_discount_amount THEN
      RAISE EXCEPTION 'O registro de cashback da venda não pode ser alterado';
    END IF;

    IF OLD.cashback_notice_status = 'used' AND NEW.status <> 'cancelled' THEN
      SELECT min_use_value, cashback_value INTO r FROM public.cashback_reminders WHERE id = NEW.cashback_reminder_id;
      purchase_before_cashback := NEW.total + NEW.cashback_discount_amount;
      IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
        OR purchase_before_cashback < r.min_use_value
        OR NEW.cashback_discount_amount <> r.cashback_value
        OR NEW.sale_type <> 'varejo' THEN
        RAISE EXCEPTION 'A venda editada não atende mais às regras do cashback utilizado';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.cashback_notice_status IS NULL AND NEW.cashback_reminder_id IS NULL THEN
    IF NEW.cashback_discount_amount <> 0 THEN
      RAISE EXCEPTION 'O desconto de cashback exige um benefício válido';
    END IF;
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

  purchase_before_cashback := NEW.total + NEW.cashback_discount_amount;

  IF NEW.cashback_notice_status = 'below_minimum' AND purchase_before_cashback >= r.min_use_value THEN
    RAISE EXCEPTION 'Esta compra já atingiu o valor mínimo do cashback';
  END IF;

  IF NEW.cashback_notice_status = 'used' THEN
    IF purchase_before_cashback < r.min_use_value THEN
      RAISE EXCEPTION 'Faltam R$ % para usar este cashback', trim(to_char(r.min_use_value - purchase_before_cashback, 'FM999999990D00'));
    END IF;
    IF NEW.cashback_discount_amount <> r.cashback_value THEN
      RAISE EXCEPTION 'O desconto deve ser exatamente o valor do cashback escolhido';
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
    IF NEW.cashback_discount_amount <> 0 THEN
      RAISE EXCEPTION 'Esta decisão não permite aplicar desconto de cashback';
    END IF;
    NEW.cashback_message_sender_id := NULL;
  END IF;

  RETURN NEW;
END;
$$;