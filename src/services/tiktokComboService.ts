import { supabase } from '@/integrations/supabase/client';
import {
  calculateComboStock,
  generateComboOptions,
  reserveUniqueComboSku,
  sortSizes,
  type ComboVariationInput,
  type GeneratedComboOption,
} from '@/lib/tiktokComboRules';

export interface ComboSummaryRow {
  id: string;
  name: string;
  product_id: string;
  product_name: string;
  product_image_url: string | null;
  quantity: number;
  allowed_sizes: string[];
  allowed_colors: string[];
  tiktok_product_id: string | null;
  tiktok_status: string | null;
  is_active: boolean;
  created_at: string;
  total_skus: number;
  active_skus: number;
  in_stock_active_skus: number;
  min_price: number | null;
  max_price: number | null;
}

export interface ComboSkuDetailRow {
  id: string;
  combo_id: string;
  seller_sku: string;
  size_name: string;
  colors_label: string;
  tiktok_sku_id: string | null;
  suggested_price: number;
  price: number;
  wholesale_sum: number;
  image_url: string | null;
  is_active: boolean;
  last_pushed_stock: number | null;
  tiktok_stock: number | null;
  sync_status: string;
  sync_error: string | null;
  calculated_stock: number;
  unit_cost: number | null;
  cost_sum: number | null;
  recipe: Array<{
    variacao_id: string;
    quantidade: number;
    color: string;
    size: string;
    sku: string | null;
    stock: number;
  }>;
}

export interface BaseProductForCombo {
  id: string;
  name: string;
  price: number;
  wholesale_price: number | null;
  cost_price: number | null;
  image_url: string | null;
  sizes: string[];
  colors: string[];
  variations: ComboVariationInput[];
}

async function fetchAll<T>(
  runPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await runPage(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    all.push(...rows);
    if (rows.length < 1000) break;
  }
  return all;
}

export async function loadProductVariationsForCombo(
  productId: string,
  stockStoreId: string,
): Promise<BaseProductForCombo> {
  const { data: prod, error: pErr } = await supabase
    .from('products')
    .select('id, name, price, wholesale_price, cost_price, image_url')
    .eq('id', productId)
    .single();
  if (pErr || !prod) throw new Error('Produto não encontrado.');

  const vars = await fetchAll<any>((from, to) =>
    supabase
      .from('product_variations')
      .select('id, sku, price, wholesale_price, image_url, is_active')
      .eq('product_id', productId)
      .eq('is_active', true)
      .range(from, to),
  );

  const varIds = vars.map((v) => v.id);
  const attrsByVar = new Map<string, { color?: string; size?: string }>();
  for (let i = 0; i < varIds.length; i += 200) {
    const slice = varIds.slice(i, i + 200);
    const { data: pvv } = await supabase
      .from('product_variation_values')
      .select('variation_id, product_attribute_values(value, product_attributes(name))')
      .in('variation_id', slice);
    for (const row of pvv || []) {
      const an = String((row as any).product_attribute_values?.product_attributes?.name || '').toUpperCase();
      const val = String((row as any).product_attribute_values?.value || '').trim();
      if (!val) continue;
      const cur = attrsByVar.get(row.variation_id) || {};
      if (an.startsWith('COR')) cur.color = val;
      else if (an.startsWith('TAM')) cur.size = val;
      attrsByVar.set(row.variation_id, cur);
    }
  }

  const stockRows = await fetchAll<any>((from, to) =>
    supabase
      .from('store_stock')
      .select('variation_id, quantity')
      .eq('store_id', stockStoreId)
      .eq('product_id', productId)
      .range(from, to),
  );
  const stockByVar = new Map<string, number>();
  for (const s of stockRows) {
    if (s.variation_id) stockByVar.set(s.variation_id, Number(s.quantity || 0));
  }

  const sizeSet = new Set<string>();
  const colorSet = new Set<string>();
  const variations: ComboVariationInput[] = [];

  for (const v of vars) {
    const attrs = attrsByVar.get(v.id);
    if (!attrs?.color || !attrs?.size) continue;
    sizeSet.add(attrs.size);
    colorSet.add(attrs.color);
    variations.push({
      id: v.id,
      sku: v.sku ?? null,
      color: attrs.color,
      size: attrs.size,
      wholesale_price: v.wholesale_price != null ? Number(v.wholesale_price) : null,
      price: v.price != null ? Number(v.price) : null,
      image_url: v.image_url ?? null,
      stock: stockByVar.get(v.id) ?? 0,
    });
  }

  return {
    id: prod.id,
    name: prod.name,
    price: Number(prod.price || 0),
    wholesale_price: prod.wholesale_price != null ? Number(prod.wholesale_price) : null,
    cost_price: prod.cost_price != null && Number(prod.cost_price) > 0 ? Number(prod.cost_price) : null,
    image_url: prod.image_url ?? null,
    sizes: sortSizes(Array.from(sizeSet)),
    colors: Array.from(colorSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    variations,
  };
}

export async function listCombos(stockStoreId: string): Promise<ComboSummaryRow[]> {
  const { data: combos, error } = await supabase
    .from('combos')
    .select('*, products(name, image_url)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  if (!combos || combos.length === 0) return [];

  const comboIds = combos.map((c: any) => c.id);
  const productIds = Array.from(new Set(combos.map((c: any) => c.product_id)));

  const [allSkus, allItems, stockRows] = await Promise.all([
    fetchAll<any>((from, to) =>
      supabase
        .from('combo_skus')
        .select('id, combo_id, price, is_active')
        .in('combo_id', comboIds)
        .range(from, to),
    ),
    fetchAll<any>((from, to) =>
      supabase.from('combo_sku_itens').select('combo_sku_id, variacao_id, quantidade').range(from, to),
    ),
    fetchAll<any>((from, to) =>
      supabase
        .from('store_stock')
        .select('variation_id, quantity')
        .eq('store_id', stockStoreId)
        .in('product_id', productIds)
        .range(from, to),
    ),
  ]);

  const stockByVar = new Map<string, number>();
  for (const s of stockRows) {
    if (s.variation_id) stockByVar.set(s.variation_id, Number(s.quantity || 0));
  }
  const itemsBySku = new Map<string, Array<{ quantidade: number; stock: number }>>();
  for (const it of allItems) {
    const arr = itemsBySku.get(it.combo_sku_id) || [];
    arr.push({ quantidade: Number(it.quantidade || 1), stock: stockByVar.get(it.variacao_id) ?? 0 });
    itemsBySku.set(it.combo_sku_id, arr);
  }

  const statsByCombo = new Map<
    string,
    { total: number; active: number; inStockActive: number; minPrice: number | null; maxPrice: number | null }
  >();
  for (const s of allSkus) {
    const st = statsByCombo.get(s.combo_id) || {
      total: 0,
      active: 0,
      inStockActive: 0,
      minPrice: null,
      maxPrice: null,
    };
    st.total++;
    if (s.is_active) {
      st.active++;
      const p = Number(s.price || 0);
      st.minPrice = st.minPrice === null ? p : Math.min(st.minPrice, p);
      st.maxPrice = st.maxPrice === null ? p : Math.max(st.maxPrice, p);
      if (calculateComboStock(itemsBySku.get(s.id) || []) > 0) st.inStockActive++;
    }
    statsByCombo.set(s.combo_id, st);
  }

  return combos.map((c: any) => {
    const st = statsByCombo.get(c.id);
    return {
      id: c.id,
      name: c.name,
      product_id: c.product_id,
      product_name: c.products?.name || 'Produto',
      product_image_url: c.products?.image_url || null,
      quantity: c.quantity,
      allowed_sizes: c.allowed_sizes || [],
      allowed_colors: c.allowed_colors || [],
      tiktok_product_id: c.tiktok_product_id || null,
      tiktok_status: c.tiktok_status || null,
      is_active: Boolean(c.is_active),
      created_at: c.created_at,
      total_skus: st?.total || 0,
      active_skus: st?.active || 0,
      in_stock_active_skus: st?.inStockActive || 0,
      min_price: st?.minPrice ?? null,
      max_price: st?.maxPrice ?? null,
    };
  });
}

export async function createComboWithOptions(params: {
  name: string;
  baseProduct: BaseProductForCombo;
  quantity: number;
  allowedSizes: string[];
  allowedColors: string[];
  customOptions?: GeneratedComboOption[];
}): Promise<{ comboId: string; skusCount: number }> {
  const existingSkusRows = await fetchAll<{ seller_sku: string }>((from, to) =>
    supabase.from('combo_skus').select('seller_sku').range(from, to),
  );
  let existingSet = new Set(existingSkusRows.map((r) => r.seller_sku.toUpperCase()));

  const sourceOptions =
    params.customOptions ||
    generateComboOptions({
      productName: params.baseProduct.name,
      productWholesalePrice: params.baseProduct.wholesale_price,
      productRetailPrice: params.baseProduct.price,
      productImageUrl: params.baseProduct.image_url,
      quantity: params.quantity,
      variations: params.baseProduct.variations,
      allowedSizes: params.allowedSizes,
      allowedColors: params.allowedColors,
    });
  // The dialog supplies custom preview options, so always reserve their codes too.
  // Clone them: never mutate preview data or any existing/published SKU.
  const options = sourceOptions.map((option) => ({ ...option }));

  if (options.length === 0) {
    throw new Error('Nenhuma combinação gerada com os tamanhos e cores selecionados.');
  }

  const { data: userData } = await supabase.auth.getUser();
  const { data: combo, error: cErr } = await supabase
    .from('combos')
    .insert({
      name: params.name.trim(),
      product_id: params.baseProduct.id,
      quantity: params.quantity,
      allowed_sizes: params.allowedSizes,
      allowed_colors: params.allowedColors,
      created_by: userData?.user?.id ?? null,
    })
    .select('id')
    .single();
  if (cErr || !combo) throw cErr || new Error('Erro ao criar combo.');

  const skuIdBySellerSku = new Map<string, string>();
  try {
    for (let i = 0; i < options.length; i += 250) {
      const slice = options.slice(i, i + 250);
      const baseSkus = slice.map((o) => o.seller_sku);
      for (let attempt = 0; attempt < 5; attempt++) {
        if (attempt > 0) {
          const currentRows = await fetchAll<{ seller_sku: string }>((from, to) =>
            supabase.from('combo_skus').select('seller_sku').range(from, to),
          );
          existingSet = new Set(currentRows.map((row) => row.seller_sku.toUpperCase()));
        }
        for (let index = 0; index < slice.length; index++) {
          slice[index].seller_sku = reserveUniqueComboSku(baseSkus[index], existingSet);
        }
        const payload = slice.map((o) => ({
          combo_id: combo.id,
          seller_sku: o.seller_sku,
          size_name: o.size_name,
          colors_label: o.colors_label,
          suggested_price: o.suggested_price,
          price: o.price,
          wholesale_sum: o.wholesale_sum,
          image_url: o.image_url,
          is_active: true,
          sync_status: 'draft',
        }));
        const { data: inserted, error: sErr } = await supabase
          .from('combo_skus')
          .insert(payload)
          .select('id, seller_sku');
        if (sErr) {
          if (sErr.code === '23505' && sErr.message.includes('combo_skus_seller_sku_key')) {
            if (attempt < 4) continue;
            throw new Error('Não foi possível reservar códigos únicos para este combo. Tente criar novamente; os combos existentes não foram alterados.');
          }
          throw new Error('Não foi possível salvar as opções do combo. Tente novamente; os combos existentes não foram alterados.');
        }
        for (const row of inserted || []) {
          skuIdBySellerSku.set(row.seller_sku, row.id);
        }
        break;
      }
    }

    const itemRows: Array<{ combo_sku_id: string; variacao_id: string; quantidade: number }> = [];
    for (const o of options) {
      const comboSkuId = skuIdBySellerSku.get(o.seller_sku);
      if (!comboSkuId) continue;
      for (const r of o.recipe) {
        itemRows.push({
          combo_sku_id: comboSkuId,
          variacao_id: r.variacao_id,
          quantidade: r.quantidade,
        });
      }
    }

    for (let i = 0; i < itemRows.length; i += 500) {
      const slice = itemRows.slice(i, i + 500);
      const { error: iErr } = await supabase.from('combo_sku_itens').insert(slice);
      if (iErr) throw iErr;
    }
  } catch (err) {
    await supabase.from('combos').delete().eq('id', combo.id);
    throw err;
  }

  return { comboId: combo.id, skusCount: options.length };
}

export async function loadComboSkuDetails(
  comboId: string,
  productId: string,
  stockStoreId: string,
): Promise<ComboSkuDetailRow[]> {
  const [baseProd, skus] = await Promise.all([
    loadProductVariationsForCombo(productId, stockStoreId),
    fetchAll<any>((from, to) =>
      supabase
        .from('combo_skus')
        .select('*')
        .eq('combo_id', comboId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    ),
  ]);

  const varById = new Map(baseProd.variations.map((v) => [v.id, v]));
  const skuIds = skus.map((s) => s.id);
  const itemsBySku = new Map<string, ComboSkuDetailRow['recipe']>();

  for (let i = 0; i < skuIds.length; i += 200) {
    const slice = skuIds.slice(i, i + 200);
    const { data, error } = await supabase
      .from('combo_sku_itens')
      .select('combo_sku_id, variacao_id, quantidade')
      .in('combo_sku_id', slice);
    if (error) throw error;
    for (const r of data || []) {
      const v = varById.get(r.variacao_id);
      const arr = itemsBySku.get(r.combo_sku_id) || [];
      arr.push({
        variacao_id: r.variacao_id,
        quantidade: Number(r.quantidade || 1),
        color: v?.color || '—',
        size: v?.size || '—',
        sku: v?.sku ?? null,
        stock: v?.stock ?? 0,
      });
      itemsBySku.set(r.combo_sku_id, arr);
    }
  }

  return skus.map((s) => {
    const recipe = (itemsBySku.get(s.id) || []).sort((a, b) => b.quantidade - a.quantidade);
    const totalPieces = recipe.reduce((sum, it) => sum + it.quantidade, 0);
    const unitCost = baseProd.cost_price;
    const costSum = unitCost != null ? Number((unitCost * totalPieces).toFixed(2)) : null;
    return {
      id: s.id,
      combo_id: s.combo_id,
      seller_sku: s.seller_sku,
      size_name: s.size_name,
      colors_label: s.colors_label,
      tiktok_sku_id: s.tiktok_sku_id || null,
      suggested_price: Number(s.suggested_price || 0),
      price: Number(s.price || 0),
      wholesale_sum: Number(s.wholesale_sum || 0),
      image_url: s.image_url || null,
      is_active: Boolean(s.is_active),
      last_pushed_stock: s.last_pushed_stock,
      tiktok_stock: s.tiktok_stock,
      sync_status: s.sync_status || 'draft',
      sync_error: s.sync_error || null,
      calculated_stock: calculateComboStock(recipe),
      unit_cost: unitCost,
      cost_sum: costSum,
      recipe,
    };
  }).sort((a, b) => {
    const sizeOrder = sortSizes([a.size_name, b.size_name]);
    if (a.size_name !== b.size_name) return sizeOrder[0] === a.size_name ? -1 : 1;
    const aPre = a.recipe.find((r) => r.color.toUpperCase() === 'PRETO')?.quantidade ?? -1;
    const bPre = b.recipe.find((r) => r.color.toUpperCase() === 'PRETO')?.quantidade ?? -1;
    if (aPre !== bPre) return bPre - aPre;
    return a.seller_sku.localeCompare(b.seller_sku, 'pt-BR');
  });
}

export async function updateComboSku(skuId: string, patch: { is_active?: boolean; price?: number }) {
  const { error } = await supabase.from('combo_skus').update(patch).eq('id', skuId);
  if (error) throw error;
}

export async function bulkUpdateComboSkusActive(skuIds: string[], isActive: boolean) {
  for (let i = 0; i < skuIds.length; i += 200) {
    const slice = skuIds.slice(i, i + 200);
    const { error } = await supabase.from('combo_skus').update({ is_active: isActive }).in('id', slice);
    if (error) throw error;
  }
}

export async function bulkUpdateComboSkusPrice(comboId: string, price: number) {
  const { error } = await supabase.from('combo_skus').update({ price }).eq('combo_id', comboId).eq('is_active', true);
  if (error) throw error;
}

export async function deleteUnpublishedCombo(comboId: string) {
  const { error } = await supabase.from('combos').delete().eq('id', comboId).is('tiktok_product_id', null);
  if (error) throw error;
}