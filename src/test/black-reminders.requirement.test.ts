// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createUser, testDb } from './db';

let db: PGlite;
let adminId: string;
let storeId: string;
let blackTagId: string;
let otherTagId: string;

beforeAll(async () => {
  db = await testDb();
});

describe('O script da Black segue mensagem inicial, resposta do cliente, mensagem do presente e retirada', () => {
  const step = (customerId: string, action: string) => asUser(db, adminId, (tx) =>
    tx.query('select public.set_black_script_step($1, $2)', [customerId, action]));
  const script = (customerId: string) => asUser(db, adminId, async (tx) => {
    const { rows } = await tx.query<{ item: { stage: number; response_at: string | null; gift_sent_at: string | null; collected_at: string | null } }>(
      'select item from public.get_black_script_reminders(_store_id => $1) item where item->>\'customer_id\' = $2', [storeId, customerId]);
    return rows[0]?.item;
  });
  it('A equipe marca a mensagem inicial como enviada e o cliente passa para a segunda etapa', async () => {
    const customerId = await createCustomer('Cliente Inicial');
    await createSale({ customerId, tagId: blackTagId });
    await step(customerId, 'initial');
    expect((await script(customerId))?.stage).toBe(2);
  });
  it('A equipe não pode registrar resposta sem ter enviado a mensagem inicial', async () => {
    const customerId = await createCustomer('Cliente Sem Mensagem');
    await createSale({ customerId, tagId: blackTagId });
    await expect(step(customerId, 'response')).rejects.toThrow('Envie a mensagem inicial primeiro');
  });
  it('A equipe não pode registrar a mensagem do presente antes de confirmar a resposta do cliente', async () => {
    const customerId = await createCustomer('Cliente Sem Resposta');
    await createSale({ customerId, tagId: blackTagId });
    await step(customerId, 'initial');
    await expect(step(customerId, 'gift')).rejects.toThrow('Confirme a resposta do cliente');
  });
  it('A equipe envia a mensagem do presente após a resposta e o cliente passa para retirada', async () => {
    const customerId = await createCustomer('Cliente Presente');
    await createSale({ customerId, tagId: blackTagId });
    await step(customerId, 'initial');
    await step(customerId, 'response');
    await step(customerId, 'gift');
    expect((await script(customerId))?.stage).toBe(3);
  });
  it('A equipe não pode registrar retirada antes de enviar a mensagem do presente', async () => {
    const customerId = await createCustomer('Cliente Sem Presente');
    await createSale({ customerId, tagId: blackTagId });
    await step(customerId, 'initial');
    await expect(step(customerId, 'collected')).rejects.toThrow('Envie a mensagem do presente');
  });
  it('A equipe registra a retirada e repetir a confirmação preserva a data original', async () => {
    const customerId = await createCustomer('Cliente Retirada');
    await createSale({ customerId, tagId: blackTagId });
    for (const action of ['initial', 'response', 'gift', 'collected']) await step(customerId, action);
    const first = await script(customerId);
    await step(customerId, 'collected');
    expect((await script(customerId))?.collected_at).toBe(first?.collected_at);
    expect(first?.collected_at).toBeTruthy();
  });
});

beforeEach(async () => {
  adminId = await createUser(db, `admin-${crypto.randomUUID()}@test.dev`);
  storeId = crypto.randomUUID();
  otherTagId = crypto.randomUUID();
  await db.query("insert into public.stores (id, name, slug, type) values ($1, 'Loja Teste', $2, 'physical')", [storeId, `loja-${storeId}`]);
  await db.query("insert into public.user_roles (user_id, role, store_id) values ($1, 'admin', $2)", [adminId, storeId]);
  const { rows: blackTags } = await db.query<{ id: string }>("select id from public.sale_action_tags where lower(btrim(name)) = 'black' limit 1");
  blackTagId = blackTags[0]?.id || crypto.randomUUID();
  if (!blackTags.length) await db.query("insert into public.sale_action_tags (id, name) values ($1, 'BLACK')", [blackTagId]);
  await db.query("insert into public.sale_action_tags (id, name) values ($1, $2)", [otherTagId, `OUTRA-${otherTagId}`]);
});

const createCustomer = async (name: string) => {
  const id = crypto.randomUUID();
  await db.query('insert into public.customers (id, name, phone, is_active) values ($1, $2, $3, true)', [id, name, '62999999999']);
  return id;
};

const createSale = async (options: {
  customerId: string;
  tagId: string | null;
  status?: string;
  saleType?: string;
  createdAt?: string;
}) => {
  const { rows } = await db.query<{ status: string }>(
    `insert into public.pos_sales (
      local_id, user_id, customer_id, customer_name, items, subtotal, total,
      payment_method, store_id, status, sale_type, action_tag_ids, created_at
    ) values (
      gen_random_uuid(), $1, $2, 'Cliente Teste', '[]'::jsonb, 100, 100,
      'pix', $3, $4, $5, $6, $7
    ) returning status`,
    [
      adminId,
      options.customerId,
      storeId,
      options.status || 'completed',
      options.saleType || 'varejo',
      options.tagId ? [options.tagId] : [],
      options.createdAt || '2026-11-27T15:00:00-03:00',
    ],
  );
  return rows[0];
};

const getReminders = async () => asUser(db, adminId, async (tx) => {
  const { rows } = await tx.query<{ customer_id: string; purchase_count: number }>(
    'select customer_id, purchase_count from public.get_black_reminders(_store_id => $1) order by customer_id',
    [storeId],
  );
  return rows;
});

describe("A lista da Black inclui somente clientes com vendas etiquetadas BLACK", () => {
  it('Uma venda concluída sem etiqueta BLACK não coloca o cliente na lista', async () => {
    const blackCustomer = await createCustomer('Cliente Black');
    const ordinaryCustomer = await createCustomer('Cliente Comum');
    await createSale({ customerId: blackCustomer, tagId: blackTagId });
    await createSale({ customerId: ordinaryCustomer, tagId: otherTagId });

    const reminders = await getReminders();
    expect(reminders.map((row) => row.customer_id)).toEqual([blackCustomer]);
  });

  it('Uma venda cancelada não coloca o cliente na lista mesmo com etiqueta BLACK', async () => {
    const customerId = await createCustomer('Cliente Cancelado');
    const sale = await createSale({ customerId, tagId: blackTagId, status: 'cancelled' });
    expect(sale.status).toBe('cancelled');
    expect(await getReminders()).toEqual([]);
  });

  it('Duas vendas BLACK do mesmo cliente geram uma única entrada com as duas compras', async () => {
    const customerId = await createCustomer('Cliente Recorrente');
    await createSale({ customerId, tagId: blackTagId, createdAt: '2026-11-26T15:00:00-03:00' });
    await createSale({ customerId, tagId: blackTagId, createdAt: '2026-11-27T15:00:00-03:00' });

    const reminders = await getReminders();
    expect(reminders).toEqual([{ customer_id: customerId, purchase_count: 2 }]);
  });
});
