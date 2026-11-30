import { describe, it, expect } from 'vitest';
import {
  getPaymentMethodLabel,
  shouldDeductStockForTikTokOrder,
  parseTikTokTimestamp,
  normalizeTikTokOrderTotal,
  classifyTikTokWebhookEvent,
} from './tiktokOrderRules';
import { buildSaleRecord } from '@/services/salesExport';

describe('Pedidos do TikTok Shop usam meio de pagamento próprio exibido como TikTok Shop', () => {
  it('O código interno tiktok é exibido como TikTok Shop e mantido na exportação de vendas', () => {
    expect(getPaymentMethodLabel('tiktok')).toBe('TikTok Shop');

    const record = buildSaleRecord(
      {
        id: 'sale-tt-1',
        created_at: '2026-11-30T12:30:00Z',
        status: 'completed',
        sale_type: 'varejo',
        store_id: 'store-tt',
        customer_name: 'Cliente Exemplo',
        subtotal: 199.9,
        discount_amount: 0,
        total: 199.9,
        payment_method: 'tiktok',
        payment_details: { source: 'tiktok_shop', tiktok_order_id: '587333509958829064' },
        items: [{ name: 'Camisa Linho', quantity: 1, unit_price: 199.9, total: 199.9 }],
      },
      null,
      'TikTok Shop',
      '',
    );

    expect(record.forma_pagamento).toBe('TikTok Shop');
    expect(record.pagamentos).toBe('TikTok Shop');
  });
});

describe('Baixa automática de estoque do TikTok Shop só vale para pedidos criados a partir da ativação', () => {
  const activationAt = '2026-11-30T12:21:00.000Z';

  it('Um pedido criado antes do horário de ativação entra como venda sem baixar estoque', () => {
    const createdBefore = parseTikTokTimestamp('2026-11-30T10:30:00Z');
    const decision = shouldDeductStockForTikTokOrder(createdBefore, activationAt);

    expect(decision.shouldDeduct).toBe(false);
    expect(decision.reason).toBe('Pedido anterior à ativação da integração');
  });

  it('Um pedido criado exatamente no horário de ativação ou depois baixa estoque automaticamente', () => {
    const atActivation = shouldDeductStockForTikTokOrder('2026-11-30T12:21:00.000Z', activationAt);
    const afterActivation = shouldDeductStockForTikTokOrder('2026-11-30T12:25:00.000Z', activationAt);

    expect(atActivation.shouldDeduct).toBe(true);
    expect(atActivation.reason).toBeNull();
    expect(afterActivation.shouldDeduct).toBe(true);
    expect(afterActivation.reason).toBeNull();
  });

  it('Sem data de ativação configurada, o sistema bloqueia a baixa automática por segurança', () => {
    const decision = shouldDeductStockForTikTokOrder('2026-11-30T13:00:00.000Z', null);
    expect(decision.shouldDeduct).toBe(false);
    expect(decision.reason).toBeTruthy();
  });

  it('Valores inválidos no pagamento do pedido usam o subtotal calculado dos itens sem falhar', () => {
    expect(normalizeTikTokOrderTotal('invalid', 149.9)).toBe(149.9);
    expect(normalizeTikTokOrderTotal('129.90', 149.9)).toBe(129.9);
  });
});

describe('Webhook do TikTok Shop processa status de pedido e cancelamento/reembolso com devolução de estoque e ignora outros tópicos sem erro', () => {
  it('Evento de status de pedido (tipo 1 ou ORDER_STATUS_CHANGE) é encaminhado para sincronização do pedido', () => {
    const byNum = classifyTikTokWebhookEvent({ type: 1, data: { order_id: '587333509958829064', order_status: 'AWAITING_SHIPMENT' } });
    const byName = classifyTikTokWebhookEvent({ event_type: 'ORDER_STATUS_CHANGE', data: { order_id: '587333509958829064' } });

    expect(byNum).toEqual({ kind: 'order_status', eventType: '1', orderId: '587333509958829064' });
    expect(byName).toEqual({ kind: 'order_status', eventType: 'ORDER_STATUS_CHANGE', orderId: '587333509958829064' });
  });

  it('Cancelamento ou reembolso concluído (tipos 2, 11 e 12) marca conclusão para cancelar venda e devolver estoque', () => {
    const cancelDone = classifyTikTokWebhookEvent({
      type: 11,
      data: { order_id: '587001', cancel_status: 'CANCELLATION_REQUEST_COMPLETE' },
    });
    const returnDone = classifyTikTokWebhookEvent({
      type: 12,
      data: { order_id: '587002', return_status: 'RETURN_OR_REFUND_REQUEST_COMPLETE' },
    });
    const reverseDone = classifyTikTokWebhookEvent({
      type: 2,
      data: { order_id: '587003', reverse_status_value: 'AFTERSALE_REFUND_COMPLETE' },
    });

    expect(cancelDone).toMatchObject({ kind: 'cancellation_or_refund', orderId: '587001', isCompleted: true });
    expect(returnDone).toMatchObject({ kind: 'cancellation_or_refund', orderId: '587002', isCompleted: true });
    expect(reverseDone).toMatchObject({ kind: 'cancellation_or_refund', orderId: '587003', isCompleted: true });
  });

  it('Pedido de cancelamento ou reembolso apenas solicitado ou desistido não devolve estoque antes da conclusão', () => {
    const pending = classifyTikTokWebhookEvent({
      type: 12,
      data: { order_id: '587004', return_status: 'RETURN_OR_REFUND_REQUEST_PENDING' },
    });
    const withdrawn = classifyTikTokWebhookEvent({
      type: 11,
      data: { order_id: '587005', cancel_status: 'CANCELLATION_REQUEST_CANCEL' },
    });
    const rejected = classifyTikTokWebhookEvent({
      type: 12,
      data: { order_id: '587006', return_status: 'REFUND_OR_RETURN_REQUEST_REJECT' },
    });

    expect(pending).toMatchObject({ kind: 'cancellation_or_refund', isCompleted: false });
    expect(withdrawn).toMatchObject({ kind: 'cancellation_or_refund', isCompleted: false });
    expect(rejected).toMatchObject({ kind: 'cancellation_or_refund', isCompleted: false });
  });

  it('Outros tópicos (endereço, pacote, produto e autorização) são ignorados sem acionar erro ou busca de pedido', () => {
    const address = classifyTikTokWebhookEvent({ type: 3, data: { order_id: '587007' } });
    const pkg = classifyTikTokWebhookEvent({ type: 4, data: { order_id: '587008', package_id: 'p1' } });
    const product = classifyTikTokWebhookEvent({ type: 5, data: { product_id: '1735' } });
    const deauth = classifyTikTokWebhookEvent({ type: 6, data: { shop_id: 's1' } });

    expect(address.kind).toBe('ignore');
    expect(pkg.kind).toBe('ignore');
    expect(product.kind).toBe('ignore');
    expect(deauth.kind).toBe('ignore');
  });
});