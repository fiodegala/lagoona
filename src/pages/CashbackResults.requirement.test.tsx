import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { CashbackResultsTab } from './CashbackReminders';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: [{
      sender_id: 'anne-1', sender_name: 'Anne', sales_count: 2,
      cashback_total: 150, sales_total: 1200, last_redeemed_at: '2026-12-14T12:00:00Z',
    }], error: null }),
  },
}));

describe('O resultado do cashback fica atribuído a quem enviou a mensagem', () => {
  it('O painel mostra as vendas e os valores de cashback da responsável', async () => {
    render(<QueryClientProvider client={new QueryClient()}><CashbackResultsTab /></QueryClientProvider>);
    const row = await screen.findByRole('row', { name: /Anne/ });
    expect(within(row).getByRole('cell', { name: 'Anne' })).toBeVisible();
    expect(within(row).getByRole('cell', { name: '2' })).toBeVisible();
    expect(within(row).getByRole('cell', { name: /150,00/ })).toBeVisible();
    expect(within(row).getByRole('cell', { name: /1\.200,00/ })).toBeVisible();
  });
});
