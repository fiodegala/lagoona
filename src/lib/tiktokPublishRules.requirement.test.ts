import { describe, it, expect } from 'vitest';
import {
  buildNormalizedVariationSpecs,
  collectProductImageUrls,
  selectSizeChartSlug,
} from '@/lib/tiktokPublishRules';

describe('Publicação de produtos no TikTok Shop garante imagem em todas as cores, tabela de medidas por categoria e SKUs únicos válidos', () => {
  it('Quando uma cor não tem foto própria de variação, ela recebe a foto principal do produto para não faltar imagem de variante', () => {
    const attrs = new Map([
      ['v1', [{ attrName: 'COR', value: 'PRETO' }, { attrName: 'TAMANHO', value: '40' }]],
      ['v2', [{ attrName: 'Tamanho', value: '42' }, { attrName: 'Cor', value: 'OCRE' }]],
    ]);
    const specs = buildNormalizedVariationSpecs(
      { id: 'prod-111111', price: 149.9 },
      [
        { id: 'v1', sku: 'BERM-P-40', price: 149.9, image_url: 'https://cdn.example.com/preto.webp' },
        { id: 'v2', sku: 'BERM-O-42', price: 149.9, image_url: null },
      ],
      attrs,
      'https://cdn.example.com/main.webp',
    );

    expect(specs[0]?.attributes.map((a) => a.name)).toEqual(['Cor', 'Tamanho']);
    expect(specs[1]?.attributes.map((a) => a.name)).toEqual(['Cor', 'Tamanho']);
    expect(specs[0]?.variantImageUrl).toBe('https://cdn.example.com/preto.webp');
    expect(specs[1]?.variantImageUrl).toBe('https://cdn.example.com/main.webp');
  });

  it('Variações com SKU literal "null" recebem SKUs únicos gerados automaticamente sem colidir', () => {
    const attrs = new Map([
      ['v1-aaaaaa', [{ attrName: 'Cor', value: 'MÉDIA' }, { attrName: 'Tamanho', value: '38' }]],
      ['v2-bbbbbb', [{ attrName: 'Cor', value: 'MÉDIA' }, { attrName: 'Tamanho', value: '40' }]],
    ]);
    const specs = buildNormalizedVariationSpecs(
      { id: 'b2e6e9be-24fc', price: 129.9 },
      [
        { id: 'v1-aaaaaa', sku: 'null', price: 129.9, image_url: 'https://cdn.example.com/m38.webp' },
        { id: 'v2-bbbbbb', sku: 'null', price: 129.9, image_url: 'https://cdn.example.com/m40.webp' },
      ],
      attrs,
      'https://cdn.example.com/main.webp',
    );

    expect(specs[0]?.seller_sku).not.toBe('null');
    expect(specs[1]?.seller_sku).not.toBe('null');
    expect(specs[0]?.seller_sku).not.toBe(specs[1]?.seller_sku);
    expect(specs[0]?.variantImageUrl).toBe(specs[1]?.variantImageUrl);
  });

  it('Coleta imagens da galeria gallery_images e ignora valores literais "null"', () => {
    const urls = collectProductImageUrls(
      {
        image_url: 'null',
        metadata: { gallery_images: ['https://cdn.example.com/g1.webp', 'null'] },
      },
      [{ image_url: 'https://cdn.example.com/v1.webp' }],
    );
    expect(urls).toEqual(['https://cdn.example.com/g1.webp', 'https://cdn.example.com/v1.webp']);
  });

  it('Seleciona a tabela de medidas correta conforme a categoria e o nome do produto', () => {
    expect(selectSizeChartSlug('BERMUDA JEANS', 'BERMUDA JEANS BJ01')).toBe('bermuda-jeans');
    expect(selectSizeChartSlug('SAPATO', 'SNEAKER INTELIGENTE CAIRO')).toBe('sapato');
    expect(selectSizeChartSlug('CALÇA ALFAIATARIA', 'CALÇA SOCIAL TÓQUIO FDG')).toBe('calca-alfaiataria');
    expect(selectSizeChartSlug('BLAZER', 'COSTUME MOVEX')).toBe('blazer');
  });
});