import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import PaymentStep from './PaymentStep';
import { CashbackSaleDecision } from '@/components/pos/CashbackSaleGuard';
import { ActiveCustomerCashback } from '@/hooks/useActiveCustomerCashback';

const mockRpc = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAdmin: false, isManager: false }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: mockRpc,
    from: () => {
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'order', 'limit', 'range']) query[method] = () => query;
      query.then = (resolve: (value: unknown) => void) => resolve({ data: [], error: null });
      return query;
    },
  },
}));

Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);
Element.prototype.setPointerCapture = vi.fn();
Element.prototype.releasePointerCapture = vi.fn();

const customer = { id: 'customer-1', name: 'João da Silva', email: 'joao@teste.com', document: '123.456.789-09', phone: '(62) 99999-9999' };
const reminder: ActiveCustomerCashback = {
  id: 'cashback-1', sale_id: 'sale-old-1', sale_date: '2026-12-01T12:00:00Z', sale_total: 1000,
  cashback_value: 100, min_use_value: 667, expires_at: '2026-12-31', store_name: 'Bernardo Sayão',
  message_status: 'sent', message_sent_by: 'anne-1', message_sent_by_name: 'Anne',
};

function renderSale(reminders: ActiveCustomerCashback[], baseTotal = 1000) {
  const onDecision = vi.fn();
  const onPayment = vi.fn();
  function Sale() {
    const [decision, setDecision] = useState<CashbackSaleDecision | null>(null);
    const discount = decision?.status === 'used' ? decision.discountAmount : 0;
    return (
      <PaymentStep
        cartItems={[{ id: 'item-1', product_id: 'product-1', name: 'Produto teste', unit_price: baseTotal, quantity: 1, discount_amount: 0, total: baseTotal, max_stock: 20 }]}
        subtotal={baseTotal}
        discountAmount={0}
        total={baseTotal - discount}
        totalBeforeCashback={baseTotal}
        saleType="varejo"
        selectedSeller={null}
        selectedCustomer={customer}
        storeId="store-1"
        isProcessing={false}
        onPayment={onPayment}
        onBack={vi.fn()}
        cashbackDecision={decision}
        onCashbackDecision={(next) => { onDecision(next); setDecision(next); }}
      />
    );
  }
  mockRpc.mockResolvedValue({ data: reminders, error: null });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Sale /></QueryClientProvider>);
  return { onDecision, onPayment };
}

function choosePixPayment() {
  fireEvent.click(screen.getByRole('button', { name: 'Site', hidden: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Presencial', hidden: true }));
  fireEvent.click(screen.getByRole('button', { name: 'PIX', hidden: true }));
}

describe('O PDV verifica e aplica o cashback ativo antes do pagamento', () => {
  it('O vendedor vê quanto falta para o mínimo e confirma antes de continuar sem cashback', async () => {
    const { onDecision, onPayment } = renderSale([reminder], 500);
    expect(await screen.findByRole('dialog')).toBeVisible();
    expect(screen.getByRole('button', { name: /Finalizar - R\$\s*500,00/, hidden: true })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: /100,00 de cashback/ }));
    expect(screen.getByText(/Faltam/)).toHaveTextContent('Faltam R$ 167,00 para liberar o cashback');
    expect(screen.getAllByText('João da Silva').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/123\.456\.789-09/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Entendi, continuar sem cashback' }));
    expect(onDecision).toHaveBeenCalledWith({ reminderId: 'cashback-1', status: 'below_minimum', discountAmount: 0 });
    choosePixPayment();
    const finish = screen.getByRole('button', { name: /Finalizar - R\$\s*500,00/ });
    expect(finish).toBeEnabled();
    fireEvent.click(finish);
    expect(onPayment).toHaveBeenCalled();
  });

  it('O vendedor confirma o uso e o sistema aplica o desconto automaticamente', async () => {
    const { onDecision } = renderSale([reminder]);
    expect(await screen.findByRole('dialog')).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: /100,00 de cashback/ }));
    expect(screen.getByText('Cashback liberado')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Sim, aplicar cashback e marcar CASHBACK' }));
    expect(onDecision).toHaveBeenCalledWith({ reminderId: 'cashback-1', status: 'used', discountAmount: 100 });
    expect(screen.getByText('Cashback aplicado')).toBeVisible();
    expect(screen.getByText('- R$ 100,00')).toBeVisible();
    expect(screen.getByRole('button', { name: /Finalizar - R\$\s*900,00/ })).toBeVisible();
    expect(screen.getByText(/A venda será marcada como CASHBACK/)).toBeVisible();
  });

  it('O vendedor pode informar o benefício e não aplicar o desconto', async () => {
    const { onDecision } = renderSale([reminder]);
    expect(await screen.findByRole('dialog')).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: /100,00 de cashback/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Não aplicar nesta venda' }));
    expect(onDecision).toHaveBeenCalledWith({ reminderId: 'cashback-1', status: 'not_cashback', discountAmount: 0 });
    expect(screen.queryByText('Cashback aplicado')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Finalizar - R\$\s*1.000,00/ })).toBeVisible();
  });

  it('O vendedor escolhe somente um quando o cliente tem dois cashbacks válidos', async () => {
    const second = { ...reminder, id: 'cashback-2', sale_id: 'sale-old-2', cashback_value: 50, min_use_value: 334 };
    const { onDecision } = renderSale([reminder, second]);
    expect(await screen.findByText(/Este cliente tem 2 cashbacks válidos/)).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: /50,00 de cashback/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sim, aplicar cashback e marcar CASHBACK' }));
    expect(onDecision).toHaveBeenCalledTimes(1);
    expect(onDecision).toHaveBeenCalledWith({ reminderId: 'cashback-2', status: 'used', discountAmount: 50 });
    expect(screen.getByRole('button', { name: /Finalizar - R\$\s*950,00/ })).toBeVisible();
  });
});
