import { describe, it, expect } from 'vitest';
import {
  calculateComboNetProceeds,
  calculateComboSuggestedPrice,
  calculateComboStock,
  generateComboOptions,
  expandComboOrderPieceDemands,
} from './tiktokComboRules';

describe('Preço sugerido de combos no TikTok Shop termina em ,90 e garante a soma do atacado no bolso após taxas', () => {
  it('Para um kit com soma de atacado de R$ 74,70 (3 cuecas a R$ 24,90), sugere R$ 112,90', () => {
    const suggested = calculateComboSuggestedPrice(74.7);
    expect(suggested).toBe(112.9);
    expect(calculateComboNetProceeds(112.9).net).toBeGreaterThanOrEqual(74.7);
    expect(calculateComboNetProceeds(111.9).net).toBeLessThan(74.7);
  });

  it('Aplica comissão de 10% e tarifa fixa de R$ 4 abaixo de R$ 50, e comissão de 6% e tarifa fixa de R$ 6 a partir de R$ 50', () => {
    const below = calculateComboNetProceeds(49.9);
    expect(below.commissionRate).toBe(0.1);
    expect(below.fixedFee).toBe(4);
    expect(below.net).toBeCloseTo(29.932, 3);

    expect(calculateComboSuggestedPrice(29.9)).toBe(49.9);
    expect(calculateComboSuggestedPrice(30.0)).toBe(50.9);

    const above = calculateComboNetProceeds(50.9);
    expect(above.commissionRate).toBe(0.06);
    expect(above.fixedFee).toBe(6);
    expect(above.net).toBeCloseTo(30.648, 3);
  });

  it('Limita o programa de frete de 6% ao teto máximo de R$ 50', () => {
    const high = calculateComboNetProceeds(900.9);
    expect(high.shippingProgram).toBe(50);
    expect(high.net).toBeCloseTo(900.9 * 0.78 - 56, 3);

    const suggestedHigh = calculateComboSuggestedPrice(600);
    expect(suggestedHigh).toBe(841.9);
    expect(calculateComboNetProceeds(841.9).net).toBeGreaterThanOrEqual(600);
    expect(calculateComboNetProceeds(840.9).net).toBeLessThan(600);
  });
});

describe('Combos do TikTok Shop geram combinações de cores por tamanho com receita e estoque calculado pela menor peça', () => {
  it('Gera todas as combinações de 3 peças no mesmo tamanho com seller_sku legível, receita e estoque mínimo arredondado para baixo', () => {
    const options = generateComboOptions({
      productName: 'CUECA FDG',
      productWholesalePrice: 24.9,
      productRetailPrice: 29.9,
      productImageUrl: 'https://cdn.example.com/cueca-main.webp',
      quantity: 3,
      allowedSizes: ['M'],
      allowedColors: ['PRETO', 'BRANCO', 'PRETO MESCLA'],
      variations: [
        { id: 'v-pre-m', sku: 'CUE-PRE-M', color: 'PRETO', size: 'M', wholesale_price: 25, price: 29.9, image_url: 'https://cdn.example.com/preto.webp', stock: 5 },
        { id: 'v-bra-m', sku: 'CUE-BRA-M', color: 'BRANCO', size: 'M', wholesale_price: null, price: 29.9, image_url: 'https://cdn.example.com/branco.webp', stock: 3 },
        { id: 'v-prm-m', sku: 'CUE-PRM-M', color: 'PRETO MESCLA', size: 'M', wholesale_price: 25, price: 29.9, image_url: null, stock: 0 },
      ],
    });

    // C(3 + 3 - 1, 3) = 10 combinations for 3 colors and 3 pieces
    expect(options).toHaveLength(10);
    expect(new Set(options.map((o) => o.seller_sku)).size).toBe(10);

    const twoBlackOneWhite = options.find((o) => o.colors_label === '2 Pretas + 1 Branca');
    expect(twoBlackOneWhite).toBeDefined();
    expect(twoBlackOneWhite!.seller_sku).toBe('KIT3-CUE-M-2PRE1BRA');
    expect(twoBlackOneWhite!.wholesale_sum).toBe(74.9);
    expect(twoBlackOneWhite!.suggested_price).toBe(112.9);
    // floor(5/2) = 2, floor(3/1) = 3 => min = 2
    expect(twoBlackOneWhite!.calculated_stock).toBe(2);
    expect(twoBlackOneWhite!.recipe.map((r) => ({ id: r.variacao_id, q: r.quantidade }))).toEqual([
      { id: 'v-pre-m', q: 2 },
      { id: 'v-bra-m', q: 1 },
    ]);

    const threeBlack = options.find((o) => o.colors_label === '3 Pretas');
    expect(threeBlack!.calculated_stock).toBe(1); // floor(5/3) = 1

    const withMescla = options.find((o) => o.recipe.some((r) => r.variacao_id === 'v-prm-m'));
    expect(withMescla!.calculated_stock).toBe(0);
  });

  it('Estoque negativo em uma variação resulta em estoque 0 para o combo enviado ao TikTok', () => {
    expect(
      calculateComboStock([
        { quantidade: 2, stock: 10 },
        { quantidade: 1, stock: -1 },
      ]),
    ).toBe(0);
  });

  it('Kit 4 peças com 2 cores (PRETO e OFF) gera 5 opções por tamanho na progressão exata e aceita preço fixo abaixo do sugerido', () => {
    const options = generateComboOptions({
      productName: 'CUECA FDG',
      productWholesalePrice: 24.9,
      productRetailPrice: 29.9,
      productImageUrl: 'https://cdn.example.com/cueca.webp',
      quantity: 4,
      allowedSizes: ['P'],
      allowedColors: ['PRETO', 'OFF'],
      fixedPrice: 79.9,
      variations: [
        { id: 'v-pre-p', sku: null, color: 'PRETO', size: 'P', wholesale_price: 25, price: 29.9, image_url: null, stock: 80 },
        { id: 'v-off-p', sku: null, color: 'OFF', size: 'P', wholesale_price: 24.9, price: 29.9, image_url: null, stock: 2 },
      ],
    });

    expect(options.map((o) => o.colors_label)).toEqual([
      '4 Pretas',
      '3 Pretas + 1 Off',
      '2 Pretas + 2 Off',
      '1 Preta + 3 Off',
      '4 Off',
    ]);
    expect(options.map((o) => o.seller_sku)).toEqual([
      'KIT4-CUE-P-4PRE',
      'KIT4-CUE-P-3PRE1OFF',
      'KIT4-CUE-P-2PRE2OFF',
      'KIT4-CUE-P-1PRE3OFF',
      'KIT4-CUE-P-4OFF',
    ]);
    expect(options.map((o) => o.calculated_stock)).toEqual([20, 2, 1, 0, 0]);
    expect(options.every((o) => o.price === 79.9)).toBe(true);
    expect(options[0].suggested_price).toBe(147.9);
    expect(options[4].suggested_price).toBe(146.9);
    expect(calculateComboNetProceeds(79.9).net).toBeCloseTo(51.528, 3);
  });
});

describe('Pedidos de combo no TikTok Shop dão baixa unitária multiplicada pela quantidade de kits comprados', () => {
  it('Comprar 2 kits de 2 Pretas + 1 Branca expande a baixa para 4 Pretas e 2 Brancas', () => {
    const demands = expandComboOrderPieceDemands([
      {
        boughtQty: 2,
        combo_id: 'c1',
        combo_sku_id: 'cs1',
        combo_seller_sku: 'KIT3-CUE-M-2PRE1BRA',
        product_id: 'p1',
        recipe: [
          { variacao_id: 'v-pre-m', quantidade: 2, label: 'CUECA FDG — PRETO / M' },
          { variacao_id: 'v-bra-m', quantidade: 1, label: 'CUECA FDG — BRANCO / M' },
        ],
      },
    ]);

    expect(demands).toEqual([
      expect.objectContaining({ variation_id: 'v-pre-m', quantity: 4 }),
      expect.objectContaining({ variation_id: 'v-bra-m', quantity: 2 }),
    ]);
  });
});