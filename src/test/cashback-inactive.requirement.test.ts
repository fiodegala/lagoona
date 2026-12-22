// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createUser, testDb } from './db';

let db: PGlite;
let adminId: string;
let noticeId: string;
beforeAll(async () => { db = await testDb(); }, 60_000);
beforeEach(async () => {
  adminId = await createUser(db, `owner-${crypto.randomUUID()}@test.dev`);
  await db.query("insert into public.user_roles (user_id, role) values ($1, 'admin')", [adminId]);
  const saleId = crypto.randomUUID();
  await db.query(`insert into public.pos_sales (id, local_id, user_id, items, subtotal, total, payment_method, status)
    values ($1, gen_random_uuid(), $2, '[]', 100, 100, 'pix', 'completed')`, [saleId, adminId]);
  noticeId = crypto.randomUUID();
  await db.query(`insert into public.cashback_reminders (id, sale_id, customer_name, sale_date, sale_total, cashback_value, expires_at)
    values ($1, $2, 'Cliente Teste', now() - interval '1 day', 100, 10, current_date + 30)`, [noticeId, saleId]);
});

const change = (status: string) => asUser(db, adminId, tx => tx.query('select public.set_cashback_reminder_status($1, $2)', [noticeId, status]));

describe('Avisos de cashback podem ficar inativos e sair dos pendentes', () => {
  it('A equipe inativa o aviso sem cancelar o benefício do cliente', async () => {
    await change('inactive');
    const { rows } = await db.query('select notice_inactive, status, cashback_value from public.cashback_reminders where id = $1', [noticeId]);
    expect(rows).toEqual([{ notice_inactive: true, status: 'pending', cashback_value: '10' }]);
  });
  it('A equipe reabre um aviso inativo e ele volta aos pendentes', async () => {
    await change('inactive');
    await change('pending');
    const { rows } = await db.query('select notice_inactive, status from public.cashback_reminders where id = $1', [noticeId]);
    expect(rows).toEqual([{ notice_inactive: false, status: 'pending' }]);
  });
});