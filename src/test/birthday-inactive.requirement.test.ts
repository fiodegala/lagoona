// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createUser, testDb } from './db';

let db: PGlite;
let adminId: string;
let customerId: string;
beforeAll(async () => { db = await testDb(); }, 60_000);
beforeEach(async () => {
  adminId = await createUser(db, `owner-${crypto.randomUUID()}@test.dev`);
  await db.query("insert into public.user_roles (user_id, role) values ($1, 'admin')", [adminId]);
  await db.query('insert into public.birthday_viewers (user_id, all_stores) values ($1, true)', [adminId]);
  customerId = crypto.randomUUID();
  await db.query(`insert into public.customers (id, name, birthday)
    values ($1, 'Cliente Teste', ((now() at time zone 'America/Sao_Paulo')::date - interval '30 years')::date)`, [customerId]);
});

const change = (status: string) => asUser(db, adminId, tx => tx.query(
  'select public.set_birthday_reminder_status($1, extract(year from (now() at time zone \'America/Sao_Paulo\')::date)::int, $2)',
  [customerId, status],
));
const popupRows = () => asUser(db, adminId, tx => tx.query(
  'select status from public.get_birthday_reminders(null, true) where customer_id = $1', [customerId],
));

describe('Avisos de aniversário podem ficar inativos e sair dos pendentes', () => {
  it('A equipe inativa o aviso anual e ele sai dos pendentes e do pop-up', async () => {
    await change('inactive');
    const { rows } = await db.query(
      'select notice_inactive, status from public.birthday_reminders where customer_id = $1', [customerId],
    );
    expect(rows).toEqual([{ notice_inactive: true, status: 'pending' }]);
    const list = await asUser(db, adminId, tx => tx.query(
      'select status from public.get_birthday_reminders(null, false) where customer_id = $1', [customerId],
    ));
    expect(list.rows).toEqual([{ status: 'inactive' }]);
    expect((await popupRows()).rows).toEqual([]);
  });

  it('A equipe reabre um aviso inativo e ele volta aos pendentes e ao pop-up', async () => {
    await change('inactive');
    await change('pending');
    const { rows } = await db.query(
      'select notice_inactive, status from public.birthday_reminders where customer_id = $1', [customerId],
    );
    expect(rows).toEqual([{ notice_inactive: false, status: 'pending' }]);
    expect((await popupRows()).rows).toEqual([{ status: 'pending' }]);
  });
});
