import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TikTokComboCreateDialog from './TikTokComboCreateDialog';

const db = vi.hoisted(() => ({
  productName: 'GOLA MÉDIA TEXTURIZADA',
  existing: [] as string[],
  inserted: [] as Array<{ seller_sku: string; price: number }>,
  writes: [] as string[],
  fail: false,
  race: false,
  toast: vi.fn(),
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: db.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) },
    from: (table: string) => {
      let operation = 'read';
      let payload: Array<{ seller_sku: string; price: number }> = [];
      let single = false;
      const query: any = {};
      for (const method of ['select', 'order', 'range', 'eq', 'in']) query[method] = () => query;
      query.single = () => { single = true; return query; };
      query.insert = (rows: typeof payload) => { operation = 'insert'; payload = rows; return query; };
      query.delete = () => { operation = 'delete'; return query; };
      query.update = () => { operation = 'update'; return query; };
      query.then = (resolve: (result: unknown) => unknown) => {
        let data: unknown = [];
        let error: unknown = null;
        if (operation !== 'read') db.writes.push(`${table}:${operation}`);
        if (table === 'products') {
          const product = { id: 'base', name: db.productName, price: 49.9, wholesale_price: 25, cost_price: 10, image_url: null };
          data = single ? product : [product];
        } else if (table === 'product_variations') {
          data = [{ id: 'black-p', sku: 'GMT-PRE-P', is_active: true, price: 49.9, wholesale_price: 25 }];
        } else if (table === 'product_variation_values') {
          data = ['COR', 'TAMANHO'].map((name, i) => ({ variation_id: 'black-p', product_attribute_values: { value: i ? 'P' : 'PRETO', product_attributes: { name } } }));
        } else if (table === 'store_stock') data = [{ variation_id: 'black-p', quantity: 30 }];
        else if (table === 'combos' && operation === 'insert') data = { id: 'new-combo' };
        else if (table === 'combo_skus' && operation === 'read') data = db.existing.map(seller_sku => ({ seller_sku }));
        else if (table === 'combo_skus' && operation === 'insert') {
          if (db.race) { db.existing.push(payload[0].seller_sku); db.race = false; }
          if (db.fail || payload.some(row => db.existing.includes(row.seller_sku))) {
            error = { code: '23505', message: 'duplicate key value violates unique constraint "combo_skus_seller_sku_key"' };
          } else {
            db.inserted.push(...payload);
            db.existing.push(...payload.map(row => row.seller_sku));
            data = payload.map(row => ({ ...row, id: `new-${row.seller_sku}` }));
          }
        }
        return Promise.resolve({ data, error }).then(resolve);
      };
      return query;
    },
  },
}));

beforeEach(() => {
  db.productName = 'GOLA MÉDIA TEXTURIZADA';
  db.existing = ['KIT3-GOL-P-3PRE', 'KIT4-CUE-P-4PRE'];
  db.inserted = [];
  db.writes = [];
  db.fail = false;
  db.race = false;
  db.toast.mockClear();
});

async function createFromDialog() {
  render(<TikTokComboCreateDialog open onOpenChange={vi.fn()} stockStoreId="bernardo" stockStoreName="Bernardo Sayão" onCreated={async () => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: db.productName }));
  const create = screen.getByRole('button', { name: 'Criar combo (sem publicar)' });
  await waitFor(() => expect(create).toBeEnabled());
  fireEvent.click(create);
}

describe('Combos do TikTok Shop geram combinações de cores por tamanho com receita e estoque calculado pela menor peça', () => {
  it('O administrador cria novos combos com as iniciais de todas as palavras sem alterar códigos antigos', async () => {
    for (const [name, code] of [['GOLA MÉDIA TEXTURIZADA', 'GMT'], ['GOLA MÉDIA', 'GM'], ['CUECA FDG', 'CF']]) {
      db.productName = name;
      const { cleanup } = await import('@testing-library/react');
      cleanup();
      await createFromDialog();
      await waitFor(() => expect(db.inserted.some(row => row.seller_sku === `KIT3-${code}-P-3PRE`)).toBe(true));
    }
    expect(db.existing).toContain('KIT3-GOL-P-3PRE');
    expect(db.existing).toContain('KIT4-CUE-P-4PRE');
    expect(db.writes.some(write => write.endsWith(':update'))).toBe(false);
  });

  it('O administrador salva as opções da prévia com sufixo -3 quando os códigos sem sufixo e -2 já existem', async () => {
    db.existing.push('KIT3-GMT-P-3PRE', 'KIT3-GMT-P-3PRE-2');
    await createFromDialog();
    await waitFor(() => expect(db.inserted[0]?.seller_sku).toBe('KIT3-GMT-P-3PRE-3'));
  });

  it('Dois administradores criando o mesmo código simultaneamente recebem códigos diferentes', async () => {
    db.race = true;
    await createFromDialog();
    await waitFor(() => expect(db.inserted[0]?.seller_sku).toBe('KIT3-GMT-P-3PRE-2'));
  });

  it('O administrador recebe orientação em português se não for possível resolver a colisão dos códigos', async () => {
    db.fail = true;
    await createFromDialog();
    await waitFor(() => expect(db.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Erro ao criar combo',
      description: 'Não foi possível reservar códigos únicos para este combo. Tente criar novamente; os combos existentes não foram alterados.',
      variant: 'destructive',
    })));
    expect(db.writes).toContain('combos:delete');
  });
});