import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/contexts/AuthContext';
import AdminLayout from '@/components/AdminLayout';
import ProtectedRoute from '@/components/ProtectedRoute';

const access = vi.hoisted(() => ({ black: true, vip: true, explicit: true }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'manager-test' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
  },
  from: (table: string) => {
    let data: unknown = null;
    if (table === 'profiles') data = { user_id: 'manager-test', full_name: 'Gerente Teste' };
    if (table === 'user_roles') data = [{ role: 'manager', store_id: null }];
    if (table === 'user_extra_stores') data = [];
    if (table === 'user_menu_permissions' && access.explicit) data = { allowed_menus: ['dashboard'] };
    if (table === 'black_viewers' && access.black) data = { user_id: 'manager-test' };
    if (table === 'vip_group_viewers' && access.vip) data = { user_id: 'manager-test' };
    const result = { data, error: null };
    const query: any = { select: () => query, eq: () => query,
      single: async () => result, maybeSingle: async () => result,
      then: (resolve: any) => Promise.resolve(result).then(resolve) };
    return query;
  },
} }));
vi.mock('@/hooks/useChatUnread', () => ({ useChatUnread: () => ({ unreadCount: 0 }) }));
vi.mock('@/components/AdminNotificationBell', () => ({ default: () => null }));
vi.mock('@/components/GlobalNotificationPopups', () => ({ default: () => null }));
vi.mock('@/components/PendingTransferModal', () => ({ default: () => null }));
vi.mock('@/components/AnnouncementPopup', () => ({ default: () => null }));
vi.mock('@/components/CashbackReminderPopup', () => ({ default: () => null }));
vi.mock('@/components/BirthdayReminderPopup', () => ({ default: () => null }));
vi.mock('@/components/BlackReminderPopup', () => ({ default: () => null }));
vi.mock('@/components/FloatingChatWidget', () => ({ default: () => null }));

function renderAccess(path = '/admin') {
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><Routes>
    <Route path="/admin" element={<ProtectedRoute><AdminLayout><h1>Início</h1></AdminLayout></ProtectedRoute>} />
    <Route path="/admin/black" element={<ProtectedRoute requiredRole="admin"><AdminLayout><h1>Painel Black</h1></AdminLayout></ProtectedRoute>} />
    <Route path="/admin/grupo-vip" element={<ProtectedRoute requiredRole="admin"><AdminLayout><h1>Painel Grupo VIP</h1></AdminLayout></ProtectedRoute>} />
  </Routes></AuthProvider></MemoryRouter>);
}

beforeEach(() => { access.black = true; access.vip = true; access.explicit = true; });

describe('Quem está autorizado a enviar mensagens pode abrir Black e Grupo VIP pelo menu', () => {
  it('A gerente autorizada na Black vê o menu e abre o painel sem outra permissão de menu', async () => {
    renderAccess();
    fireEvent.click((await screen.findAllByRole('link', { name: 'Black' }))[0]);
    expect(await screen.findByRole('heading', { name: 'Painel Black' })).toBeInTheDocument();
  });
  it('A gerente autorizada no Grupo VIP vê o menu e abre o painel sem outra permissão de menu', async () => {
    renderAccess();
    fireEvent.click((await screen.findAllByRole('link', { name: 'Grupo VIP' }))[0]);
    expect(await screen.findByRole('heading', { name: 'Painel Grupo VIP' })).toBeInTheDocument();
  });
  it('A gerente autorizada nos painéis vê os menus mesmo sem uma lista personalizada de permissões', async () => {
    access.explicit = false;
    renderAccess();
    expect((await screen.findAllByRole('link', { name: 'Black' })).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Grupo VIP' }).length).toBeGreaterThan(0);
  });
  it('A gerente sem autorização da Black não vê o menu e não abre o painel diretamente', async () => {
    access.black = false;
    renderAccess('/admin/black');
    expect(await screen.findByRole('heading', { name: 'Início' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Black' })).not.toBeInTheDocument();
  });
  it('A gerente sem autorização do Grupo VIP não vê o menu e não abre o painel diretamente', async () => {
    access.vip = false;
    renderAccess('/admin/grupo-vip');
    expect(await screen.findByRole('heading', { name: 'Início' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Grupo VIP' })).not.toBeInTheDocument();
  });
});