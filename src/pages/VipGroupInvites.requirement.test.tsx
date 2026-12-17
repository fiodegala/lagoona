import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import VipGroupInvites from '@/pages/VipGroupInvites';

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

const invite = {
  customer_id: 'customer-vip-1',
  customer_name: 'JOANA TESTE',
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
  total_count: 1,
};

const renderPage = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <VipGroupInvites />
    </QueryClientProvider>
  </MemoryRouter>,
);

beforeEach(() => {
  vi.clearAllMocks();
  mockFrom.mockImplementation((table: string) => {
    if (table === 'stores') return {
      select: () => ({ eq: () => ({ order: async () => ({ data: [{ id: 'store-1', name: 'Loja Teste' }], error: null }) }) }),
    };
    if (table === 'vip_group_settings') return {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: {
        id: 1,
        group_link: 'https://chat.whatsapp.com/GRUPOTESTE',
        message_template: 'Olá, {nome}! Entre no nosso Grupo VIP: {link_grupo}',
        image_url: null,
      }, error: null }) }) }),
    };
    return {};
  });
  mockRpc.mockImplementation((fn: string) =>
    Promise.resolve({ data: fn === 'get_vip_group_invites' ? [invite] : null, error: null }));
});

describe('A lista do Grupo VIP mostra os clientes que compraram no período escolhido', () => {
  it('A tela busca os clientes do período personalizado escolhido pelo administrador', async () => {
    renderPage('/admin/grupo-vip?periodo=custom&de=2026-11-01&ate=2026-11-30');

    expect(await screen.findByText('JOANA TESTE')).toBeInTheDocument();
    expect(mockRpc).toHaveBeenCalledWith('get_vip_group_invites', expect.objectContaining({
      _date_from: '2026-11-01',
      _date_to: '2026-11-30',
      _status: 'pending',
    }));
  });

  it('O convite aberto traz o nome do cliente e o link do grupo, e a equipe marca como enviado', async () => {
    renderPage('/admin/grupo-vip');

    fireEvent.click(await screen.findByRole('button', { name: 'Ver convite de JOANA TESTE' }));
    const textarea = await screen.findByRole('textbox', { name: /mensagem/i }) as HTMLTextAreaElement;
    expect(textarea.value).toBe('Olá, Joana! Entre no nosso Grupo VIP: https://chat.whatsapp.com/GRUPOTESTE');

    fireEvent.click(screen.getByRole('button', { name: 'Convite enviado' }));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('set_vip_group_invite_status', {
      _customer_id: 'customer-vip-1',
      _status: 'sent',
    }));
  });
});
