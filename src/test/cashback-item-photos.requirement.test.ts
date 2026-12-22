// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { createUser, testDb } from './db';

let db: PGlite;
beforeAll(async () => { db = await testDb(); }, 60_000);

const sell = async (items: unknown[]) => {
  const sellerId = await createUser(db, `seller-${crypto.randomUUID()}@test.dev`);
  const customerId = crypto.randomUUID();
  await db.query("insert into public.customers (id, name, phone) values ($1, 'Cliente Teste', '91999990000')", [customerId]);
  const saleId = crypto.randomUUID();
  await db.query(`insert into public.pos_sales (id, local_id, user_id, customer_id, items, subtotal, total, payment_method, status, sale_type)
    values ($1, gen_random_uuid(), $2, $3, $4, 100, 100, 'pix', 'completed', 'varejo')`, [saleId, sellerId, customerId, JSON.stringify(items)]);
  const { rows } = await db.query<{ items: { name: string; image_url: string | null }[] }>(
    'select items from public.cashback_reminders where sale_id = $1', [saleId]);
  return rows[0].items;
};

describe('O aviso de cashback mostra a foto de cada peça comprada', () => {
  it('O aviso guarda a foto registrada na peça vendida', async () => {
    const items = await sell([{ name: 'Bermuda Teste', quantity: 1, unit_price: 100, total: 100, image_url: 'https://fotos.test/bermuda.webp' }]);
    expect(items.map((i) => i.image_url)).toEqual(['https://fotos.test/bermuda.webp']);
  });

  it('O aviso usa a foto do cadastro do produto quando a venda não guardou a foto', async () => {
    const productId = crypto.randomUUID();
    await db.query("insert into public.products (id, name, price, image_url) values ($1, 'Polo Teste', 100, 'https://fotos.test/polo.webp')", [productId]);
    const items = await sell([{ name: 'Polo Teste', quantity: 1, unit_price: 100, total: 100, product_id: productId }]);
    expect(items.map((i) => i.image_url)).toEqual(['https://fotos.test/polo.webp']);
  });
});
