import { describe, it, expect } from 'vitest';
import {
  buildLocalCatalogIndex,
  matchTikTokSku,
  normalizeSkuTokenSet,
  isUpdatableTikTokStatus,
} from './tiktokSmartMatch';

describe('O vínculo automático do TikTok Shop só vincula com 1 correspondência exata de produto, cor e tamanho e deixa casos ambíguos como sugestão', () => {
  const catalog = buildLocalCatalogIndex([
    {
      product_id: 'prod-berm',
      product_name: 'BERMUDA ALFAIATARIA',
      variation_id: 'var-berm-46-azm',
      sku: 'BERM-ALFA-AZULMARINHO-46',
      barcode: 'BAAZM46',
      color: 'AZUL MARINHO',
      size: '46',
    },
    {
      product_id: 'prod-berm',
      product_name: 'BERMUDA ALFAIATARIA',
      variation_id: 'var-berm-46-cap',
      sku: null,
      barcode: 'BACPC46',
      color: 'CAPPPUCINO',
      size: '46',
    },
    {
      product_id: 'prod-berm',
      product_name: 'BERMUDA ALFAIATARIA',
      variation_id: 'var-berm-40-marfim',
      sku: null,
      barcode: 'BAMF40',
      color: 'MARFIN',
      size: '40',
    },
    {
      product_id: 'prod-calca-slim',
      product_name: 'CALÇA ALFAIATARIA SLIM',
      variation_id: 'var-slim-44-preta',
      sku: null,
      barcode: 'CAPR44',
      color: 'PRETA',
      size: '44',
    },
    {
      product_id: 'prod-calca-tech',
      product_name: 'CALÇA ALFAIATARIA TECNOLOGIA',
      variation_id: 'var-tech-44-preta',
      sku: null,
      barcode: 'CATPR44',
      color: 'PRETA',
      size: '44',
    },
    {
      product_id: 'prod-short',
      product_name: 'SHORT DE LINHO',
      variation_id: 'var-short-42-car-1',
      sku: 'SHLFIOSHO42CR',
      barcode: 'SHLCAR42',
      color: 'CARAMELO',
      size: '42',
    },
    {
      product_id: 'prod-short',
      product_name: 'SHORT DE LINHO',
      variation_id: 'var-short-42-car-2',
      sku: 'SHLFIOSHO42CRO',
      barcode: 'SHLCR42',
      color: 'CARAMELO',
      size: '42',
    },
  ]);

  it('SKUs com blocos de cor e tamanho invertidos são reconhecidos como o mesmo SKU e vinculados automaticamente', () => {
    expect(normalizeSkuTokenSet('BERM-ALFA-46-AZULMARINHO')).toBe(
      normalizeSkuTokenSet('BERM-ALFA-AZULMARINHO-46'),
    );

    const res = matchTikTokSku(
      {
        id: 'm1',
        tiktok_product_id: 'tt-1',
        tiktok_sku_id: 'sku-1',
        seller_sku: 'BERM-ALFA-46-AZULMARINHO',
        tiktok_title: 'BERMUDA ALFAIATARIA',
        tiktok_status: 'ACTIVATE',
      },
      catalog,
    );

    expect(res.kind).toBe('matched');
    if (res.kind === 'matched') {
      expect(res.match.variation_id).toBe('var-berm-46-azm');
    }
  });

  it('Pequenas variações de grafia (CAPPPUCINO/CAPPUCCINO, MARFIN/MARFIM) vinculam automaticamente quando há correspondência única de produto, cor e tamanho', () => {
    const cap = matchTikTokSku(
      {
        id: 'm2',
        tiktok_product_id: 'tt-1',
        tiktok_sku_id: 'sku-2',
        seller_sku: 'BERM-ALFA-46-CAPPUCCINO',
        tiktok_title: 'Bermuda Alfaiataria',
        tiktok_status: 'ACTIVATE',
      },
      catalog,
    );
    expect(cap.kind).toBe('matched');
    if (cap.kind === 'matched') expect(cap.match.variation_id).toBe('var-berm-46-cap');

    const marfim = matchTikTokSku(
      {
        id: 'm3',
        tiktok_product_id: 'tt-1',
        tiktok_sku_id: 'sku-3',
        seller_sku: 'BERM-ALFA-MARFIM-40',
        tiktok_title: 'BERMUDA ALFAIATARIA',
        tiktok_status: 'ACTIVATE',
      },
      catalog,
    );
    expect(marfim.kind).toBe('matched');
    if (marfim.kind === 'matched') expect(marfim.match.variation_id).toBe('var-berm-40-marfim');
  });

  it('Quando há múltiplos produtos candidatos para o mesmo título, cor e tamanho, o SKU fica como sugestão e não vincula automaticamente', () => {
    const res = matchTikTokSku(
      {
        id: 'm4',
        tiktok_product_id: 'tt-2',
        tiktok_sku_id: 'sku-4',
        seller_sku: 'CALC-ALFA-PRETA-44',
        tiktok_title: 'CALÇA ALFAIATARIA',
        tiktok_status: 'ACTIVATE',
      },
      catalog,
      new Set(['prod-calca-slim']),
    );

    expect(res.kind).toBe('suggested');
    if (res.kind === 'suggested') {
      expect(res.suggestions).toHaveLength(2);
      expect(res.suggestions[0].product_id).toBe('prod-calca-slim');
    }
  });

  it('Quando existem duas variações com a mesma cor e tamanho dentro do mesmo produto, o SKU fica como sugestão', () => {
    const res = matchTikTokSku(
      {
        id: 'm5',
        tiktok_product_id: 'tt-3',
        tiktok_sku_id: 'sku-5',
        seller_sku: 'SHOR-DE-LINH-42-CARAMELO',
        tiktok_title: 'SHORT DE LINHO',
        tiktok_status: 'ACTIVATE',
      },
      catalog,
    );

    expect(res.kind).toBe('suggested');
    if (res.kind === 'suggested') {
      expect(res.suggestions).toHaveLength(2);
    }
  });

  it('Anúncios excluídos no TikTok (DELETED) não são vinculados automaticamente nem elegíveis para envio de estoque', () => {
    expect(isUpdatableTikTokStatus('DELETED')).toBe(false);
    expect(isUpdatableTikTokStatus('ACTIVATE')).toBe(true);

    const res = matchTikTokSku(
      {
        id: 'm6',
        tiktok_product_id: 'tt-del',
        tiktok_sku_id: 'sku-6',
        seller_sku: 'BERM-ALFA-46-AZULMARINHO',
        tiktok_title: 'BERMUDA ALFAIATARIA',
        tiktok_status: 'DELETED',
      },
      catalog,
    );
    expect(res.kind).toBe('unmatched');
    expect(res.reason).toMatch(/DELETED/i);
  });
});