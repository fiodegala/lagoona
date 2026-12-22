import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RemindersTab } from './CashbackReminders';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), inactive: false }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'staff-1' }, isAdmin: true }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }));

beforeEach(() => {
  vi.clearAllMocks();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture = vi.fn();
  mocks.inactive = false;
  mocks.rpc.mockImplementation(async (_fn, args) => {
    mocks.inactive = args._status === 'inactive';
    return { error: null };
  });
  mocks.from.mockImplementation((table: string) => {
    const filters: Record<string, unknown> = {};
    const builder: any = {
      select: () => builder, order: () => builder, limit: () => builder,
      eq: (key: string, value: unknown) => { filters[key] = value; return builder; },
      neq: () => builder, is: () => builder, not: () => builder,
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: any) => {
        const reminder = { id: 'notice-1', customer_name: 'Joana Teste', customer_phone: null,
          store_name: 'Loja Teste', sale_date: '2026-12-01T15:00:00Z', sale_total: 100,
          cashback_value: 10, min_use_value: 67, expires_at: '2026-12-31', items: [],
          status: 'pending', notice_inactive: mocks.inactive };
        const visible = filters.notice_inactive === undefined || filters.notice_inactive === mocks.inactive;
        return Promise.resolve({ data: table === 'cashback_reminders' && visible ? [reminder] : [], error: null }).then(resolve);
      },
    };
    return builder;
  });
});

const renderPanel = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RemindersTab /></QueryClientProvider>);

describe('Avisos de cashback podem ficar inativos e sair dos pendentes', () => {
  it('A equipe inativa um aviso sem telefone e ele sai dos pendentes', async () => {
    renderPanel();
    expect(await screen.findByText('Joana Teste')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Inativar' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('set_cashback_reminder_status', { _reminder_id: 'notice-1', _status: 'inactive' }));
    await waitFor(() => expect(screen.queryByText('Joana Teste')).not.toBeInTheDocument());
  });

  it('A equipe encontra o aviso em Inativos e o reabre para voltar aos pendentes', async () => {
    mocks.inactive = true;
    renderPanel();
    await screen.findByText('Nenhum aviso encontrado.');
    fireEvent.click(screen.getByRole('combobox', { name: 'Situação do aviso' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Inativos' }));
    expect(await screen.findByText('Joana Teste')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Enviado' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('set_cashback_reminder_status', { _reminder_id: 'notice-1', _status: 'pending' }));
    fireEvent.click(screen.getByRole('combobox', { name: 'Situação do aviso' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Pendentes' }));
    expect(await screen.findByText('Joana Teste')).toBeVisible();
  });
});