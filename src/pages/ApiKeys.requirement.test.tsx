import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ApiKeys from './ApiKeys';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isManager: true }) }));
vi.mock('@/components/AdminLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/ApiKeySecretModal', () => ({ default: () => null }));
vi.mock('@/components/ApiKeyLogsModal', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/services/apiKeys', async (original) => {
  const actual = await original<typeof import('@/services/apiKeys')>();
  return { ...actual, apiKeysService: { ...actual.apiKeysService, getAll: async () => [] } };
});

describe('O novo sistema lê os dados pela exportação de sincronização', () => {
  it('O administrador pode marcar a permissão de sincronização ao criar uma chave, e ela vem desmarcada', async () => {
    render(<ApiKeys />);
    fireEvent.click(await screen.findByRole('button', { name: 'Nova Chave' }));
    const option = await screen.findByRole('checkbox', { name: 'Sincronização (leitura)' });
    expect(option).not.toBeChecked();
    fireEvent.click(option);
    expect(option).toBeChecked();
  });
});
