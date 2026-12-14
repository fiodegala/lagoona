CREATE OR REPLACE FUNCTION public.set_cashback_reminder_status(_reminder_id uuid, _status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_store uuid; v_redeemed uuid;
BEGIN
  IF _status NOT IN ('sent', 'pending') THEN RAISE EXCEPTION 'Status inválido'; END IF;
  SELECT store_id, redeemed_sale_id INTO v_store, v_redeemed FROM public.cashback_reminders WHERE id = _reminder_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aviso não encontrado'; END IF;
  IF v_redeemed IS NOT NULL THEN RAISE EXCEPTION 'Este cashback já foi utilizado e não pode ser alterado'; END IF;
  IF NOT public.can_view_cashback_store(auth.uid(), v_store) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  UPDATE public.cashback_reminders SET
    status = _status,
    sent_at = CASE WHEN _status = 'sent' THEN now() ELSE NULL END,
    sent_by = CASE WHEN _status = 'sent' THEN auth.uid() ELSE NULL END,
    updated_at = now()
  WHERE id = _reminder_id AND status <> 'cancelled' AND redeemed_sale_id IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_manual_cashback_reminder(_reminder_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_store uuid; v_redeemed uuid;
BEGIN
  SELECT store_id, redeemed_sale_id INTO v_store, v_redeemed FROM public.cashback_reminders WHERE id = _reminder_id AND source = 'sale_manual';
  IF NOT FOUND THEN RAISE EXCEPTION 'Aviso não encontrado'; END IF;
  IF v_redeemed IS NOT NULL THEN RAISE EXCEPTION 'Este cashback já foi utilizado e não pode ser excluído'; END IF;
  IF NOT public.can_view_cashback_store(auth.uid(), v_store) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  DELETE FROM public.cashback_reminders WHERE id = _reminder_id AND source = 'sale_manual' AND redeemed_sale_id IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_cashback_redemption_results()
RETURNS TABLE (
  sender_id uuid,
  sender_name text,
  sales_count bigint,
  cashback_total numeric,
  sales_total numeric,
  last_redeemed_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.cashback_message_sender_id,
    coalesce(p.full_name, 'Sem responsável registrado') AS sender_name,
    count(DISTINCT s.id) AS sales_count,
    sum(s.cashback_discount_amount) AS cashback_total,
    sum(s.total) AS sales_total,
    max(r.redeemed_at) AS last_redeemed_at
  FROM public.pos_sales s
  JOIN public.cashback_reminders r ON r.id = s.cashback_reminder_id
  LEFT JOIN public.profiles p ON p.user_id = s.cashback_message_sender_id
  WHERE s.status = 'completed'
    AND s.cashback_notice_status = 'used'
    AND r.redeemed_sale_id = s.id
    AND public.can_view_cashback_store(auth.uid(), r.store_id)
  GROUP BY s.cashback_message_sender_id, p.full_name
  ORDER BY sales_total DESC, sender_name;
$$;

REVOKE ALL ON FUNCTION public.get_cashback_redemption_results() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_cashback_redemption_results() TO authenticated;