import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import CashbackReminderView from './CashbackReminderView';
import type { CashbackReminder } from '@/lib/cashback';

const reminder = {
  id: 'notice-1', sale_id: 'sale-1', customer_name: 'Joana Teste', customer_phone: '91999990000', customer_document: null,
  store_name: 'Loja Teste', sale_date: '2026-12-01T15:00:00Z', sale_total: 200, cashback_percent: 10, cashback_value: 20,
  min_use_value: 134, expires_at: '2026-12-31', status: 'pending',
  items: [
    { name: 'Bermuda Teste', quantity: 1, unit_price: 100, total: 100, image_url: 'https://fotos.test/bermuda.webp' },
    { name: 'Polo Teste', quantity: 1, unit_price: 100, total: 100, image_url: null },
  ],
} as unknown as CashbackReminder;

describe('O aviso de cashback mostra a foto de cada peça comprada', () => {
  it('Quem recebe o aviso vê a foto ao lado da peça que tem foto', () => {
    render(<CashbackReminderView reminder={reminder} message="Olá" onMessageChange={() => {}} />);
    expect(screen.getByRole('img', { name: 'Foto de Bermuda Teste' })).toHaveAttribute('src', 'https://fotos.test/bermuda.webp');
  });

  it('A peça sem foto continua na lista, sem imagem quebrada', () => {
    render(<CashbackReminderView reminder={reminder} message="Olá" onMessageChange={() => {}} />);
    expect(screen.getByText('1x Polo Teste')).toBeVisible();
    expect(screen.queryByRole('img', { name: 'Foto de Polo Teste' })).not.toBeInTheDocument();
  });
});
