ALTER TABLE public.cashback_reminders ADD COLUMN notice_inactive boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.cashback_reminders.notice_inactive IS 'Inativa apenas o aviso de contato, preservando o benefício de cashback.';
CREATE OR REPLACE FUNCTION public.set_cashback_reminder_status(_reminder_id uuid, _status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_store uuid; v_redeemed uuid;
BEGIN
  IF _status NOT IN ('sent', 'pending', 'inactive') THEN RAISE EXCEPTION 'Status inválido'; END IF;
  SELECT store_id, redeemed_sale_id INTO v_store, v_redeemed FROM public.cashback_reminders WHERE id = _reminder_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aviso não encontrado'; END IF;
  IF v_redeemed IS NOT NULL THEN RAISE EXCEPTION 'Este cashback já foi utilizado e não pode ser alterado'; END IF;
  IF NOT public.can_view_cashback_store(auth.uid(), v_store) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  UPDATE public.cashback_reminders SET
    notice_inactive = (_status = 'inactive'),
    status = CASE WHEN _status = 'inactive' THEN status ELSE _status END,
    sent_at = CASE WHEN _status = 'inactive' THEN sent_at WHEN _status = 'sent' THEN now() ELSE NULL END,
    sent_by = CASE WHEN _status = 'inactive' THEN sent_by WHEN _status = 'sent' THEN auth.uid() ELSE NULL END,
    updated_at = now()
  WHERE id = _reminder_id AND status <> 'cancelled' AND redeemed_sale_id IS NULL;
END;
$function$;