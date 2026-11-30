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