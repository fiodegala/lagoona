export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Dinheiro',
  card: 'Cartão',
  credit: 'Cartão de Crédito',
  debit: 'Cartão de Débito',
  credit_card: 'Cartão de Crédito',
  debit_card: 'Cartão de Débito',
  pix: 'PIX',
  mixed: 'Misto',
  boleto: 'Boleto',
  bolbradesco: 'Boleto',
  cheque: 'Cheque',
  tiktok: 'TikTok Shop',
  online: 'Online',
};

export function getPaymentMethodLabel(method: string | null | undefined): string {
  if (!method) return '—';
  return PAYMENT_METHOD_LABELS[method] || method;
}

export function toFiniteNumber(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function parseTikTokTimestamp(value: unknown, fallbackIso?: string): string {
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const num = Number(trimmed);
      const ms = num > 1e12 ? num : num * 1000;
      if (Number.isFinite(ms) && ms > 0) return new Date(ms).toISOString();
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  } else if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const ms = value > 1e12 ? value : value * 1000;
    return new Date(ms).toISOString();
  }
  return fallbackIso || new Date().toISOString();
}

export function normalizeTikTokOrderTotal(paymentTotal: unknown, itemsSubtotal: number): number {
  const safeSubtotal = Number(Math.max(0, toFiniteNumber(itemsSubtotal, 0)).toFixed(2));
  const parsedTotal = toFiniteNumber(paymentTotal, NaN);
  if (Number.isFinite(parsedTotal) && parsedTotal > 0) {
    return Number(parsedTotal.toFixed(2));
  }
  return safeSubtotal;
}

export interface StockDeductionDecision {
  shouldDeduct: boolean;
  reason: string | null;
}

/**
 * Automatic stock deduction for TikTok orders is only allowed for orders
 * created at or after the integration activation timestamp.
 * Earlier orders are still recorded as sales, but without deducting stock.
 */
export function shouldDeductStockForTikTokOrder(
  orderCreatedAtIso: string | null | undefined,
  stockDeductionEnabledAtIso: string | null | undefined,
): StockDeductionDecision {
  if (!stockDeductionEnabledAtIso) {
    return {
      shouldDeduct: false,
      reason: 'Horário de ativação da baixa automática não definido',
    };
  }
  if (!orderCreatedAtIso) {
    return {
      shouldDeduct: false,
      reason: 'Data de criação do pedido ausente',
    };
  }
  const orderMs = Date.parse(orderCreatedAtIso);
  const cutoffMs = Date.parse(stockDeductionEnabledAtIso);
  if (!Number.isFinite(orderMs) || !Number.isFinite(cutoffMs)) {
    return {
      shouldDeduct: false,
      reason: 'Data do pedido ou da ativação inválida',
    };
  }
  if (orderMs < cutoffMs) {
    return {
      shouldDeduct: false,
      reason: 'Pedido anterior à ativação da integração',
    };
  }
  return { shouldDeduct: true, reason: null };
}

export type TikTokWebhookClassification =
  | { kind: 'order_status'; eventType: string; orderId: string | null }
  | {
      kind: 'cancellation_or_refund';
      eventType: string;
      orderId: string | null;
      isCompleted: boolean;
      statusDetail: string | null;
    }
  | { kind: 'ignore'; eventType: string; orderId: string | null };

const COMPLETED_REVERSE_STATUSES = new Set([
  'CANCELLED',
  'CANCELED',
  'REFUNDED',
  'COMPLETE',
  'COMPLETED',
  'CANCEL_COMPLETE',
  'REFUND_COMPLETE',
  'RETURN_COMPLETE',
  'CANCELLATION_REQUEST_COMPLETE',
  'RETURN_OR_REFUND_REQUEST_COMPLETE',
  'AFTERSALE_REFUND_COMPLETE',
  'AFTERSALE_BUYER_RETURN_COMPLETE',
  'BUYER_RETURN_COMPLETE',
  '100',
]);

export function classifyTikTokWebhookEvent(event: Record<string, any> | null | undefined): TikTokWebhookClassification {
  const rawEventType = String(event?.event_type || event?.type || 'unknown').trim() || 'unknown';
  const upperType = rawEventType.toUpperCase();
  const numericType =
    event?.type !== undefined && event?.type !== null && /^\d+$/.test(String(event.type).trim())
      ? Number(String(event.type).trim())
      : NaN;
  const orderId = event?.data?.order_id ? String(event.data.order_id).trim() || null : null;

  if (numericType === 1 || upperType === 'ORDER_STATUS_CHANGE') {
    return { kind: 'order_status', eventType: rawEventType, orderId };
  }

  const isReverseTopic =
    numericType === 2 ||
    numericType === 11 ||
    numericType === 12 ||
    upperType.includes('REVERSE') ||
    upperType.includes('CANCEL') ||
    upperType.includes('RETURN') ||
    upperType.includes('REFUND');

  if (isReverseTopic) {
    const rawStatus =
      event?.data?.cancel_status ??
      event?.data?.return_status ??
      event?.data?.reverse_status_value ??
      event?.data?.reverse_status ??
      event?.data?.order_status ??
      '';
    const statusDetail = String(rawStatus).trim() || null;
    const normalizedStatus = statusDetail ? statusDetail.toUpperCase() : '';
    return {
      kind: 'cancellation_or_refund',
      eventType: rawEventType,
      orderId,
      isCompleted: COMPLETED_REVERSE_STATUSES.has(normalizedStatus),
      statusDetail,
    };
  }

  return { kind: 'ignore', eventType: rawEventType, orderId };
}