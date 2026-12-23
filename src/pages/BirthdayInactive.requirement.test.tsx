import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RemindersTab } from './BirthdayReminders';
import BirthdayReminderPopup from '@/components/BirthdayReminderPopup';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), status: 'pending' }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'staff-1' }, isAdmin: true }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-23T15:00:00Z'));
  vi.clearAllMocks();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture = vi.fn();
  mocks.status = 'pending';
  mocks.rpc.mockImplementation((fn: string, args?: { _status?: string }) => {
    if (fn === 'set_birthday_reminder_status') {
      mocks.status = args?._status || 'pending';
      return Promise.resolve({ error: null });
    }
    return {
      range: async () => ({
        data: [{
          customer_id: 'customer-1', customer_name: 'Joana Teste', customer_phone: null,
          customer_document: null, birthday: '1990-12-23', birthday_year: 2026,
          birthday_date: '2026-12-23', turning_age: 36, store_id: 'store-1',
          store_name: 'Loja Teste', status: mocks.status, sent_at: null, sent_by: null,
        }],
        error: null,
      }),
    };
  });
  mocks.from.mockImplementation((table: string) => {
    if (table === 'birthday_viewers') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { user_id: 'staff-1', all_stores: true, store_ids: [] }, error: null }),
          }),
        }),
      };
    }
    if (table === 'stores') {
      return { select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }) };
    }
    return {
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: 1, enabled: true, days_before: 0, days_after: 0, message_template: 'Feliz aniversário, {nome}!', gift_image_url: null },
            error: null,
          }),
        }),
      }),
    };
  });
});
afterEach(() => vi.useRealTimers());

const renderPanel = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RemindersTab />
  </QueryClientProvider>,
);

describe('Avisos de aniversário podem ficar inativos e sair dos pendentes', () => {
  it('A equipe inativa um aviso sem telefone e ele sai dos pendentes', async () => {
    renderPanel();
    expect(await screen.findByText('Joana Teste')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Inativar' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('set_birthday_reminder_status', {
      _customer_id: 'customer-1', _year: 2026, _status: 'inactive',
    }));
    await waitFor(() => expect(screen.queryByText('Joana Teste')).not.toBeInTheDocument());
  });

  it('A equipe encontra o aviso em Inativos e o reabre para voltar aos pendentes', async () => {
    mocks.status = 'inactive';
    renderPanel();
    await screen.findByText('Nenhum aniversariante encontrado.');
    fireEvent.click(screen.getByRole('combobox', { name: 'Situação do aviso' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Inativos' }));
    expect(await screen.findByText('Joana Teste')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Enviado' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('set_birthday_reminder_status', {
      _customer_id: 'customer-1', _year: 2026, _status: 'pending',
    }));
    fireEvent.click(screen.getByRole('combobox', { name: 'Situação do aviso' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Pendentes' }));
    expect(await screen.findByText('Joana Teste')).toBeVisible();
  });

  it('A equipe pode inativar o aviso direto no pop-up', async () => {
    sessionStorage.clear();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <BirthdayReminderPopup />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Joana Teste')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Inativar' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('set_birthday_reminder_status', {
      _customer_id: 'customer-1', _year: 2026, _status: 'inactive',
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
