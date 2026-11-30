import { describe, it, expect } from 'vitest';
import {
  getPaymentMethodLabel,
  shouldDeductStockForTikTokOrder,
  parseTikTokTimestamp,
  normalizeTikTokOrderTotal,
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