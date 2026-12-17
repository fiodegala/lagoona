// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createUser, testDb } from './db';

let db: PGlite;
let adminId: string;
let storeId: string;

beforeAll(async () => {
  db = await testDb();
}, 60_000);

beforeEach(async () => {
  adminId = await createUser(db, `admin-${crypto.randomUUID()}@test.dev`);
  storeId = await createStore();
  await db.query("insert into public.user_roles (user_id, role, store_id) values ($1, 'admin', $2)", [adminId, storeId]);
});

const createStore = async () => {
  const id = crypto.randomUUID();
  await db.query("insert into public.stores (id, name, slug, type) values ($1, 'Loja Teste', $2, 'physical')", [id, `loja-${id}`]);
  return id;
};

const createCustomer = async (name: string) => {
  const id = crypto.randomUUID();
  await db.query('insert into public.customers (id, name, phone, is_active) values ($1, $2, $3, true)', [id, name, '62999999999']);
  return id;
};

const createSale = async (options: { customerId: string; createdAt: string; status?: string; store?: string }) => {
  await db.query(
    `insert into public.pos_sales (
      local_id, user_id, customer_id, customer_name, items, subtotal, total,
      payment_method, store_id, status, sale_type, created_at
    ) values (gen_random_uuid(), $1, $2, 'Cliente Teste', '[]'::jsonb, 100, 100, 'pix', $3, $4, 'varejo', $5)`,
    [adminId, options.customerId, options.store || storeId, options.status || 'completed', options.createdAt],
  );
};

const list = (userId: string, args: { from?: string; to?: string; status?: string; store?: string } = {}) =>
  asUser(db, userId, async (tx) => {
    const { rows } = await tx.query<{ customer_id: string; purchase_count: number; status: string }>(
      `select customer_id, purchase_count, status from public.get_vip_group_invites(
        _store_id => $1, _date_from => $2, _date_to => $3, _status => $4)`,
      [args.store || storeId, args.from || null, args.to || null, args.status || 'all'],
    );
    return rows;
  });

describe('A lista do Grupo VIP mostra os clientes que compraram no período escolhido', () => {
  it('Um cliente que comprou dentro do período aparece e quem comprou fora do período não aparece', async () => {
    const november = await createCustomer('Cliente Novembro');
    const october = await createCustomer('Cliente Outubro');
    await createSale({ customerId: november, createdAt: '2026-11-10T15:00:00-03:00' });
    await createSale({ customerId: october, createdAt: '2026-10-10T15:00:00-03:00' });

    const rows = await list(adminId, { from: '2026-11-01', to: '2026-11-30' });
    expect(rows.map((row) => row.customer_id)).toEqual([november]);
  });

  it('Duas compras do mesmo cliente no período geram uma única linha com as duas compras', async () => {
    const customerId = await createCustomer('Cliente Recorrente');
    await createSale({ customerId, createdAt: '2026-11-10T15:00:00-03:00' });
    await createSale({ customerId, createdAt: '2026-11-12T15:00:00-03:00' });

    expect(await list(adminId)).toEqual([{ customer_id: customerId, purchase_count: 2, status: 'pending' }]);
  });

  it('Um cliente que só tem venda cancelada não aparece na lista', async () => {
    const customerId = await createCustomer('Cliente Cancelado');
    await createSale({ customerId, createdAt: '2026-11-10T15:00:00-03:00', status: 'cancelled' });

    expect(await list(adminId)).toEqual([]);
  });

  it('Depois de marcar o convite como enviado, o cliente sai da lista de quem falta convidar', async () => {
    const customerId = await createCustomer('Cliente Convidado');
    await createSale({ customerId, createdAt: '2026-11-10T15:00:00-03:00' });
    await asUser(db, adminId, (tx) => tx.query("select public.set_vip_group_invite_status($1, 'sent')", [customerId]));

    expect(await list(adminId, { status: 'pending' })).toEqual([]);
    expect((await list(adminId, { status: 'sent' })).map((row) => row.customer_id)).toEqual([customerId]);
  });

  it('Um funcionário que não foi liberado não vê nenhum cliente', async () => {
    const customerId = await createCustomer('Cliente Reservado');
    await createSale({ customerId, createdAt: '2026-11-10T15:00:00-03:00' });
    const sellerId = await createUser(db, `seller-${crypto.randomUUID()}@test.dev`);

    expect(await list(sellerId)).toEqual([]);
  });

  it('Um funcionário liberado para uma loja não vê nem marca clientes de outra loja', async () => {
    const otherStore = await createStore();
    const mine = await createCustomer('Cliente Da Minha Loja');
    const theirs = await createCustomer('Cliente De Outra Loja');
    await createSale({ customerId: mine, createdAt: '2026-11-10T15:00:00-03:00' });
    await createSale({ customerId: theirs, createdAt: '2026-11-10T15:00:00-03:00', store: otherStore });
    const sellerId = await createUser(db, `seller-${crypto.randomUUID()}@test.dev`);
    await db.query('insert into public.vip_group_viewers (user_id, all_stores, store_ids) values ($1, false, $2)', [sellerId, [storeId]]);

    expect((await list(sellerId)).map((row) => row.customer_id)).toEqual([mine]);
    expect(await list(sellerId, { store: otherStore })).toEqual([]);
    await expect(asUser(db, sellerId, (tx) => tx.query("select public.set_vip_group_invite_status($1, 'sent')", [theirs])))
      .rejects.toThrow('sem permissão');
  });
});
