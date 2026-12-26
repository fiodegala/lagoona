// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  handleSyncExport,
  SYNC_TABLES,
  type SyncDeps,
  type SyncPage,
} from '../../supabase/functions/sync-export/handler.ts';

const ID_A = '00000000-0000-4000-8000-00000000000a';
const ID_B = '00000000-0000-4000-8000-00000000000b';

function setup(options: { valid?: boolean; scopes?: string[]; page?: SyncPage } = {}) {
  const fetchPage = vi.fn(async () => options.page ?? { rows: [], matching: 0, total: 0 });
  const deps: SyncDeps = {
    authenticate: async () =>
      options.valid === false
        ? { valid: false, error: 'Invalid signature' }
        : { valid: true, apiKey: { id: 'chave-teste', scopes: options.scopes ?? ['sync:read'] } },
    fetchPage,
  };
  const call = (path: string, method = 'GET') =>
    handleSyncExport(new Request(`https://example.test${path}`, { method }), deps);
  return { call, fetchPage };
}

describe('O novo sistema lê os dados pela exportação de sincronização', () => {
  it('Uma chamada sem assinatura válida recebe 401 e não lê nada', async () => {
    const { call, fetchPage } = setup({ valid: false });
    const res = await call('/sync-export/customers/start');
    expect(res.status).toBe(401);
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('Uma chave sem a permissão sync:read recebe 403 e não lê nada', async () => {
    const { call, fetchPage } = setup({ scopes: ['orders:read', 'store:read'] });
    const res = await call('/sync-export/customers/start');
    expect(res.status).toBe(403);
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('Uma tabela fora da lista recebe 400', async () => {
    const { call, fetchPage } = setup();
    for (const table of ['api_keys', 'user_roles', 'birthday_records', 'black_records']) {
      expect((await call(`/sync-export/${table}/start`)).status).toBe(400);
    }
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('Um cursor que não é "start" nem um id recebe 400', async () => {
    const { call, fetchPage } = setup();
    expect((await call('/sync-export/customers/abc')).status).toBe(400);
    expect((await call('/sync-export/cashback_settings/abc')).status).toBe(400);
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('Só o método GET é aceito', async () => {
    const { call, fetchPage } = setup();
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      expect((await call('/sync-export/customers/start', method)).status).toBe(405);
    }
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('As 23 tabelas combinadas estão liberadas', () => {
    expect(Object.keys(SYNC_TABLES).sort()).toEqual([
      'birthday_reminders', 'birthday_settings', 'birthday_viewers',
      'black_reminders', 'black_settings', 'black_viewers',
      'cashback_reminders', 'cashback_settings', 'cashback_viewers',
      'categories', 'customers', 'orders', 'pos_sales',
      'product_attribute_values', 'product_attributes', 'product_variation_values',
      'product_variations', 'products', 'profiles', 'quotes',
      'sale_action_tags', 'store_stock', 'stores',
    ]);
  });

  it('A primeira página começa do início, com 1000 linhas por página', async () => {
    const { call, fetchPage } = setup();
    await call('/sync-export/customers/start');
    expect(fetchPage).toHaveBeenCalledWith('customers', SYNC_TABLES.customers, null, 1000);
    expect(SYNC_TABLES.customers).toMatchObject({ columns: '*', key: 'id' });
  });

  it('As páginas seguintes trazem ids maiores que o cursor', async () => {
    const { call, fetchPage } = setup();
    await call(`/sync-export/customers/${ID_A}`);
    expect(fetchPage).toHaveBeenCalledWith('customers', SYNC_TABLES.customers, ID_A, 1000);
  });

  it('Em profiles só saem id, user_id, full_name e updated_at', async () => {
    const { call, fetchPage } = setup();
    await call('/sync-export/profiles/start');
    expect(fetchPage).toHaveBeenCalledWith(
      'profiles',
      expect.objectContaining({ columns: 'id,user_id,full_name,updated_at' }),
      null,
      1000,
    );
  });

  it('Havendo mais páginas, next é o id da última linha', async () => {
    const { call } = setup({ page: { rows: [{ id: ID_A }, { id: ID_B }], matching: 5, total: 9 } });
    const res = await call('/sync-export/customers/start');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(await res.json()).toEqual({
      table: 'customers', rows: [{ id: ID_A }, { id: ID_B }], total: 9, next: ID_B,
    });
  });

  it('Na última página, next é null', async () => {
    const { call } = setup({ page: { rows: [{ id: ID_A }], matching: 1, total: 9 } });
    const body = await (await call(`/sync-export/customers/${ID_B}`)).json();
    expect(body.next).toBeNull();
    expect(body.total).toBe(9);
  });

  it('As tabelas de quem recebe avisos paginam por user_id', async () => {
    const { call, fetchPage } = setup({
      page: { rows: [{ user_id: ID_A }, { user_id: ID_B }], matching: 3, total: 3 },
    });
    for (const table of ['cashback_viewers', 'birthday_viewers', 'black_viewers']) {
      const body = await (await call(`/sync-export/${table}/start`)).json();
      expect(body.next).toBe(ID_B);
      expect(SYNC_TABLES[table].key).toBe('user_id');
    }
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });
});
