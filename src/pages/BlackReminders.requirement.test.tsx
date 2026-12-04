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
    if (fn === 'get_black_reminders' || fn === 'get_black_script_reminders') return Promise.resolve({ data: [reminder], error: null });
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
    expect(mockRpc).toHaveBeenCalledWith('get_black_script_reminders', expect.objectContaining({ _status: 'pending' }));

    fireEvent.click(screen.getByRole('button', { name: 'Enviado' }));
    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('set_black_script_step', {
        _customer_id: 'customer-black-1',
        _step: 'initial',
      });
    });
  });
});

describe('O script da Black segue mensagem inicial, resposta do cliente, mensagem do presente e retirada', () => {
  it('A equipe registra a mensagem do presente, passa para retirada e conclui o atendimento', async () => {
    let stage = 2;
    let collected = false;
    const oldFrom = mockFrom.getMockImplementation();
    mockFrom.mockImplementation((table: string) => table === 'black_settings' ? {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: {
        id: 1, message_template: 'Olá, {nome}!', gift_message_template: 'Você ganhou um presente, {nome}!', image_url: null,
      }, error: null }) }) }),
    } : oldFrom?.(table));
    mockRpc.mockImplementation((fn: string, args: { _step?: string }) => {
      if (fn === 'get_black_script_reminders') return Promise.resolve({ data: collected ? [] : [{ ...reminder, stage, sent_at: '2026-12-04T13:00:00Z', response_at: '2026-12-04T13:05:00Z', gift_sent_at: stage === 3 ? '2026-12-04T13:10:00Z' : null }], error: null });
      if (fn === 'set_black_script_step') {
        if (args._step === 'gift') stage = 3;
        if (args._step === 'collected') collected = true;
      }
      return Promise.resolve({ data: null, error: null });
    });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BlackReminders /></QueryClientProvider>);
    await screen.findByText('CLIENTE BLACK');
    fireEvent.click(screen.getByRole('button', { name: 'Ver pop-up de CLIENTE BLACK' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mensagem do presente enviada' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar retirada do presente' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mockRpc).toHaveBeenCalledWith('set_black_script_step', { _customer_id: reminder.customer_id, _step: 'collected' });
  });
  it('A equipe vê a segunda etapa após enviar a mensagem inicial e precisa confirmar a resposta', async () => {
    let stage = 1;
    mockRpc.mockImplementation((fn: string) => {
      if (fn === 'get_black_script_reminders') return Promise.resolve({ data: [{ ...reminder, stage, sent_at: stage === 2 ? '2026-12-04T13:00:00Z' : null }], error: null });
      if (fn === 'set_black_script_step') { stage = 2; return Promise.resolve({ data: null, error: null }); }
      return Promise.resolve({ data: null, error: null });
    });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BlackReminders /></QueryClientProvider>);
    await screen.findByText('CLIENTE BLACK');
    fireEvent.click(screen.getByRole('button', { name: 'Enviado' }));
    expect(await screen.findByText('2 · Mensagem do presente')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver pop-up de CLIENTE BLACK' }));
    expect(await screen.findByRole('button', { name: 'Cliente respondeu e autorizou' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mensagem do presente enviada' })).not.toBeInTheDocument();
  });
  it('Na segunda etapa, a mensagem do presente já aparece para copiar antes mesmo de confirmar a resposta do cliente', async () => {
    const oldFrom = mockFrom.getMockImplementation();
    mockFrom.mockImplementation((table: string) => table === 'black_settings' ? {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: {
        id: 1, message_template: 'Olá, {nome}!', gift_message_template: 'Você ganhou um presente, {nome}!', image_url: null,
      }, error: null }) }) }),
    } : oldFrom?.(table));
    mockRpc.mockImplementation((fn: string) => {
      if (fn === 'get_black_script_reminders') return Promise.resolve({
        data: [{ ...reminder, stage: 2, sent_at: '2026-12-04T13:00:00Z', response_at: null, gift_sent_at: null }],
        error: null,
      });
      return Promise.resolve({ data: null, error: null });
    });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BlackReminders /></QueryClientProvider>);
    await screen.findByText('CLIENTE BLACK');
    fireEvent.click(screen.getByRole('button', { name: 'Ver pop-up de CLIENTE BLACK' }));

    expect(await screen.findByRole('button', { name: 'Cliente respondeu e autorizou' })).toBeInTheDocument();
    const textarea = screen.getByRole('textbox', { name: /mensagem/i }) as HTMLTextAreaElement;
    expect(textarea.value).toContain('Você ganhou um presente, Cliente');
    expect(textarea).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /copiar texto/i })).not.toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Mensagem do presente enviada' })).not.toBeInTheDocument();
  });
});
