import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BlackReminders from '@/pages/BlackReminders';

const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'admin-1' }, isAdmin: true }),
}));

vi.mock('@/components/AdminLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
    storage: { from: () => ({ upload: vi.fn(), getPublicUrl: vi.fn() }) },
  },
}));

const reminder = {
  campaign_key: 'black-2026',
  customer_id: 'customer-black-1',
  customer_name: 'CLIENTE BLACK',
  customer_phone: '62999999999',
  customer_document: null,
  store_id: 'store-1',
  store_name: 'Loja Teste',
  last_purchase_at: '2026-11-27T15:00:00-03:00',
  last_purchase_total: 199.9,
  purchase_count: 2,
  purchases_total: 399.8,
  status: 'pending',
  sent_at: null,
  sent_by: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockFrom.mockImplementation((table: string) => {
    if (table === 'stores') return {
      select: () => ({ eq: () => ({ order: async () => ({ data: [{ id: 'store-1', name: 'Loja Teste' }], error: null }) }) }),
    };
    if (table === 'black_settings') return {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: {
        id: 1,
        enabled: true,
        campaign_name: 'Black Fio de Gala',
        campaign_key: 'black-2026',
        audience_mode: 'black_tag',
        message_template: 'Olá, {nome}! Oferta Black após sua compra em {loja}.',
        image_url: null,
      }, error: null }) }) }),
    };
    return {};
  });
  mockRpc.mockImplementation((fn: string) => {
    if (fn === 'get_black_reminders') return Promise.resolve({ data: [reminder], error: null });
    if (fn === 'set_black_reminder_status') return Promise.resolve({ data: null, error: null });
    return Promise.resolve({ data: null, error: null });
  });
});

describe("A lista da Black inclui somente clientes com vendas etiquetadas BLACK", () => {
  it('A tela mostra o cliente retornado pela regra BLACK e registra quando a mensagem foi enviada', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><BlackReminders /></QueryClientProvider>);

    expect(await screen.findByText('CLIENTE BLACK')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(mockRpc).toHaveBeenCalledWith('get_black_reminders', expect.objectContaining({ _status: 'pending' }));

    fireEvent.click(screen.getByRole('button', { name: 'Enviado' }));
    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('set_black_reminder_status', {
        _customer_id: 'customer-black-1',
        _status: 'sent',
      });
    });
  });
});
