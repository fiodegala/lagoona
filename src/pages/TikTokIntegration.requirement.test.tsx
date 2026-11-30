import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TikTokIntegration from './TikTokIntegration';
import { tiktokService } from '@/services/tiktokService';

const toastMock = vi.fn();

vi.mock('@/components/AdminLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: toastMock }),
}));

vi.mock('@/integrations/supabase/client', () => {
  const makeChain = (rows: any[]) => ({
    select: () => makeChain(rows),
    eq: () => makeChain(rows),
    order: () => makeChain(rows),
    range: () => Promise.resolve({ data: rows, error: null }),
    limit: () => Promise.resolve({ data: rows, error: null }),
    then: (resolve: any) => resolve({ data: rows, error: null }),
  });
  return {
    supabase: {
      from: (table: string) => {
        if (table === 'stores') {
          return makeChain([
            { id: 'store-bs', name: 'Bernardo Sayão' },
            { id: 'store-online', name: 'Online' },
            { id: 'store-tiktok', name: 'TikTok Shop' },
          ]);
        }
        if (table === 'products') {
          return makeChain([
            { id: 'p-1', name: 'Camisa Linho', price: 149.9, image_url: null },
            { id: 'p-2', name: 'Calça Alfaiataria', price: 199.9, image_url: null },
          ]);
        }
        if (table === 'product_variations') {
          return makeChain([
            { product_id: 'p-1' },
            { product_id: 'p-1' },
            { product_id: 'p-2' },
          ]);
        }
        if (table === 'store_stock') {
          return makeChain([
            { product_id: 'p-1', quantity: 5 },
            { product_id: 'p-2', quantity: 3 },
          ]);
        }
        return makeChain([]);
      },
    },
  };
});

vi.mock('@/services/tiktokService', () => ({
  tiktokService: {
    getConfig: vi.fn(),
    saveConfig: vi.fn(),
    authStatus: vi.fn(),
    getLogs: vi.fn(),
    getProductMappings: vi.fn(),
    getOrderMappings: vi.fn(),
    getMappingSummary: vi.fn(),
    pullProducts: vi.fn(),
    pushStock: vi.fn(),
    pullOrders: vi.fn(),
    publishProducts: vi.fn(),
    testConnection: vi.fn(),
    linkMapping: vi.fn(),
    unlinkMapping: vi.fn(),
    dismissSuggestion: vi.fn(),
    smartMatch: vi.fn(),
    authUrl: vi.fn(),
    authorize: vi.fn(),
    refreshToken: vi.fn(),
    clearAuth: vi.fn(),
  },
}));

const baseConfig = {
  id: 'cfg-1',
  shop_id: '7496250824178567890',
  shop_name: 'Fio de Gala',
  store_id: 'store-tiktok',
  stock_store_id: 'store-online',
  sales_store_id: 'store-tiktok',
  is_active: false,
  auto_sync_stock: false,
  auto_sync_price: false,
  auto_import_orders: false,
  default_weight_kg: 0.3,
  default_length_cm: 25,
  default_width_cm: 20,
  default_height_cm: 5,
  default_save_mode: 'LISTING' as const,
  last_sync_at: null,
  last_order_sync_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(tiktokService.getConfig).mockResolvedValue(baseConfig);
  vi.mocked(tiktokService.authStatus).mockResolvedValue({
    has_app_credentials: true,
    has_token: true,
    seller_name: 'Fio de Gala',
    access_token_expires_at: '2026-12-07T10:50:38Z',
    refresh_token_expires_at: '2125-07-19T17:37:51Z',
    token_created_at: '2026-08-12T18:44:03Z',
    shop_cipher_configured: true,
    shop_name: 'Fio de Gala',
    shop_id: '7496250824178567890',
  });
  vi.mocked(tiktokService.getLogs).mockResolvedValue([]);
  vi.mocked(tiktokService.getProductMappings).mockResolvedValue([]);
  vi.mocked(tiktokService.getOrderMappings).mockResolvedValue([]);
  vi.mocked(tiktokService.getMappingSummary).mockResolvedValue({
    total_listings: 16,
    total_skus: 571,
    matched_skus: 209,
    unmatched_skus: 362,
    suggested_skus: 0,
    error_skus: 0,
    pending_queue_count: 0,
  });
});

describe('A configuração do TikTok Shop separa Loja de estoque e Loja das vendas e exige resumo de vínculos antes de enviar estoque', () => {
  it('A página exibe os seletores separados, mantém as chaves desligadas e pede confirmação com o resumo de SKUs antes de enviar estoque', async () => {
    vi.mocked(tiktokService.pushStock).mockResolvedValue({ processed: 209, failed: 0 });

    render(
      <MemoryRouter>
        <TikTokIntegration />
      </MemoryRouter>,
    );

    await screen.findByText('Loja de estoque');
    expect(screen.getByText('Loja das vendas')).toBeInTheDocument();
    expect(screen.getByText(/209 SKUs batem/i)).toBeInTheDocument();
    expect(screen.getByText(/362 sem correspondência/i)).toBeInTheDocument();

    // Clicking Enviar estoque opens the safety confirmation dialog without calling pushStock immediately
    fireEvent.click(screen.getByRole('button', { name: /Enviar estoque/i }));
    expect(await screen.findByText(/Confirmar envio de estoque ao TikTok Shop/i)).toBeInTheDocument();
    expect(tiktokService.pushStock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Enviar estoque agora/i }));
    await waitFor(() => expect(tiktokService.pushStock).toHaveBeenCalledTimes(1));
  });

  it('Quando a loja de estoque configurada é Bernardo Sayão, a tela e a confirmação mostram Bernardo Sayão como origem do estoque', async () => {
    vi.mocked(tiktokService.getConfig).mockResolvedValue({
      ...baseConfig,
      stock_store_id: 'store-bs',
      is_active: false,
      auto_sync_stock: false,
      auto_import_orders: false,
    });

    render(
      <MemoryRouter>
        <TikTokIntegration />
      </MemoryRouter>,
    );

    await screen.findByText(/alterar estoque da loja Bernardo Sayão/i);
    expect(screen.getByRole('switch', { name: /Integração ativa/i })).toHaveAttribute('data-state', 'unchecked');
    expect(screen.getByRole('switch', { name: /Enviar estoque ao TikTok/i })).toHaveAttribute('data-state', 'unchecked');
    expect(screen.getByRole('switch', { name: /Importar pedidos do TikTok/i })).toHaveAttribute('data-state', 'unchecked');

    fireEvent.click(screen.getByRole('button', { name: /Enviar estoque/i }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Origem do estoque: Bernardo Sayão.');
  });
});

describe('A importação de produtos do TikTok Shop exibe o resultado em toast e registra falhas com toast', () => {
  it('Quando a importação termina com sucesso, mostra o toast com anúncios e SKUs vinculados', async () => {
    vi.mocked(tiktokService.pullProducts).mockResolvedValue({
      listings: 16,
      processed: 571,
      matched: 209,
      unmatched: 362,
    });

    render(
      <MemoryRouter>
        <TikTokIntegration />
      </MemoryRouter>,
    );

    await screen.findByRole('button', { name: /Importar produtos/i });
    fireEvent.click(screen.getByRole('button', { name: /Importar produtos/i }));

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Concluído',
          description: '16 anúncios · 571 SKUs · 209 vinculados · 362 sem correspondência',
        }),
      ),
    );
  });

  it('Quando a importação falha, exibe toast de erro e recarrega o histórico', async () => {
    vi.mocked(tiktokService.pullProducts).mockRejectedValue(new Error('Invalid shop_cipher'));

    render(
      <MemoryRouter>
        <TikTokIntegration />
      </MemoryRouter>,
    );

    await screen.findByRole('button', { name: /Importar produtos/i });
    fireEvent.click(screen.getByRole('button', { name: /Importar produtos/i }));

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Falha na operação',
          description: 'Invalid shop_cipher',
          variant: 'destructive',
        }),
      ),
    );
    expect(tiktokService.getLogs).toHaveBeenCalledTimes(2);
  });
});

describe('A aba Vínculos exibe o erro exato de cada SKU com falha e permite aprovar sugestões ambíguas sem enviar estoque antes', () => {
  it('Quando um SKU falha no envio de estoque, a mensagem de erro devolvida pelo TikTok aparece na linha do SKU na aba Vínculos', async () => {
    vi.mocked(tiktokService.getProductMappings).mockResolvedValue([
      {
        id: 'map-err-1',
        tiktok_product_id: '1735168473824003794',
        tiktok_sku_id: '1735168616590575314',
        seller_sku: 'GOLFIOGOLGBG',
        tiktok_title: 'GOLA MÉDIA TEXTURIZADA',
        tiktok_status: 'DELETED',
        tiktok_price: 99.9,
        tiktok_stock: 11,
        last_pushed_stock: null,
        product_id: 'p-1',
        variation_id: 'v-1',
        sync_status: 'error',
        sync_error: 'Operation Not Allowed. Cannot perform this operation on this product',
        last_synced_at: null,
        products: { name: 'GOLA MÉDIA TEXTURIZADA' },
        product_variations: { sku: 'GOLFIOGOLGBG' },
      },
    ]);
    vi.mocked(tiktokService.getMappingSummary).mockResolvedValue({
      total_listings: 16,
      total_skus: 571,
      matched_skus: 209,
      unmatched_skus: 362,
      suggested_skus: 0,
      error_skus: 1,
      pending_queue_count: 0,
    });

    render(
      <MemoryRouter>
        <TikTokIntegration />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Operation Not Allowed\. Cannot perform this operation on this product/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Com erro \(1\)$/i })).toBeInTheDocument();
  });

  it('Quando um SKU fica como sugestão ambígua, aparece para aprovação na aba Vínculos sem estar vinculado nem enviar estoque', async () => {
    vi.mocked(tiktokService.linkMapping).mockResolvedValue({} as any);
    vi.mocked(tiktokService.getProductMappings).mockResolvedValue([
      {
        id: 'map-sug-1',
        tiktok_product_id: '1734862088204158674',
        tiktok_sku_id: '1734862088204999999',
        seller_sku: 'CALC-ALFA-PRETA-44',
        tiktok_title: 'CALÇA ALFAIATARIA',
        tiktok_status: 'ACTIVATE',
        tiktok_price: 189.9,
        tiktok_stock: 5,
        last_pushed_stock: null,
        product_id: null,
        variation_id: null,
        sync_status: 'suggested',
        sync_error: null,
        suggested_matches: [
          {
            product_id: 'p-slim',
            product_name: 'CALÇA ALFAIATARIA SLIM',
            variation_id: 'v-slim-44',
            sku: 'CAPR44',
            barcode: 'CAPR44',
            color: 'PRETA',
            size: '44',
            reason: 'Correspondência parcial de título (múltiplos produtos possíveis)',
          },
        ],
        match_reason: 'Múltiplos produtos candidatos para CALÇA ALFAIATARIA',
        last_synced_at: null,
      },
    ]);
    vi.mocked(tiktokService.getMappingSummary).mockResolvedValue({
      total_listings: 16,
      total_skus: 571,
      matched_skus: 209,
      unmatched_skus: 361,
      suggested_skus: 1,
      error_skus: 0,
      pending_queue_count: 0,
    });

    render(
      <MemoryRouter>
        <TikTokIntegration />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: /Sugestões \(1\)/i })).toBeInTheDocument();
    expect(screen.getByText(/CALÇA ALFAIATARIA SLIM/i)).toBeInTheDocument();
    expect(tiktokService.pushStock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Aprovar/i }));
    await waitFor(() =>
      expect(tiktokService.linkMapping).toHaveBeenCalledWith('map-sug-1', 'p-slim', 'v-slim-44', true),
    );
  });
});