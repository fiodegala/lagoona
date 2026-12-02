import { supabase } from '@/integrations/supabase/client';
import type { CatalogColor, CatalogProduct } from './types';
import { resolveColorHex } from './colors';
import { groupByColor, hasMinimumGrade, MIN_PER_SIZE } from './grade';

const CHUNK = 200;

const SIZE_ORDER = ['RN', 'PP', 'P', 'M', 'G', 'GG', 'XG', 'XGG', 'EG', 'EGG', 'EXG', 'G1', 'G2', 'G3', 'G4', 'G5'];

export function sortSizes(sizes: string[]): string[] {
  const rank = (s: string) => {
    const u = s.trim().toUpperCase();
    const i = SIZE_ORDER.indexOf(u);
    if (i >= 0) return [0, i] as const;
    const n = parseFloat(u.replace(',', '.'));
    if (!Number.isNaN(n)) return [1, n] as const;
    return [2, 0] as const;
  };
  return [...sizes].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra[0] !== rb[0]) return ra[0] - rb[0];
    if (ra[1] !== rb[1]) return ra[1] - rb[1];
    return a.localeCompare(b, 'pt-BR');
  });
}

const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

const titleCase = (s: string) => s.trim().replace(/\s+/g, ' ');

function chunks<T>(arr: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Minimal query-builder surface used here (avoids deep Supabase generics on dynamic table names)
interface Query extends PromiseLike<{ data: unknown[] | null; error: unknown }> {
  eq(column: string, value: unknown): Query;
  order(column: string, opts?: { ascending?: boolean }): Query;
  range(a: number, b: number): Query;
}
interface DynamicClient {
  from(table: string): { select(cols: string): { in(col: string, values: string[]): Query } };
}

interface ProductRow {
  id: string;
  name: string;
  barcode: string | null;
  price: number | null;
  wholesale_price: number | null;
  image_url: string | null;
  category_id: string | null;
  metadata: Record<string, unknown> | null;
}
interface VariationRow {
  id: string;
  product_id: string;
  image_url: string | null;
  sku: string | null;
  wholesale_price: number | null;
  sort_order: number | null;
  is_active: boolean;
  visible_catalog: boolean | null;
}

async function inChunks<T>(table: string, select: string, column: string, ids: string[], extra?: (q: Query) => Query): Promise<T[]> {
  // Pages must have a stable order (by id), otherwise the API can return the same row on two
  // pages and stock gets counted twice. Rows are also de-duplicated by id as a safety net.
  const cols = /(^|,\s*)id(\s*,|$)/.test(select) ? select : `id, ${select}`;
  const results = await Promise.all(
    chunks(ids).map(async (part) => {
      const rows = new Map<string, T>();
      for (let from = 0; ; from += 1000) {
        let q = (supabase as unknown as DynamicClient).from(table).select(cols).in(column, part);
        if (extra) q = extra(q);
        const { data, error } = await q.order('id', { ascending: true }).range(from, from + 999);
        if (error) throw error;
        for (const r of (data || []) as Array<T & { id: string }>) rows.set(r.id, r);
        if (!data || data.length < 1000) break;
      }
      return [...rows.values()];
    }),
  );
  // the same row can't be in two chunks (chunks split the ids), but keep it unique anyway
  const all = new Map<string, T>();
  results.flat().forEach((r) => all.set((r as T & { id: string }).id, r));
  return [...all.values()];
}

export type CatalogSort = 'best90' | 'bestAll' | 'category';

/**
 * Units sold per product, from pos_sales (PDV + TikTok Shop), ignoring cancelled sales.
 * days = null means all time.
 */
export async function loadSalesRanking(days: number | null): Promise<Map<string, number>> {
  const qty = new Map<string, number>();
  const seen = new Set<string>();
  const since = days ? new Date(Date.now() - days * 86400000).toISOString() : null;
  for (let page = 0; page < 200; page++) {
    let q = supabase
      .from('pos_sales')
      .select('id, items')
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(page * 1000, page * 1000 + 999);
    if (since) q = q.gte('created_at', since);
    const { data, error } = await q;
    if (error) throw error;
    for (const sale of data || []) {
      if (seen.has(sale.id)) continue;
      seen.add(sale.id);
      const items = Array.isArray(sale.items) ? (sale.items as Array<{ product_id?: string; quantity?: number }>) : [];
      for (const it of items) {
        if (!it?.product_id) continue;
        qty.set(it.product_id, (qty.get(it.product_id) || 0) + (Number(it.quantity) || 0));
      }
    }
    if (!data || data.length < 1000) break;
  }
  return qty;
}

export interface LoadResult {
  products: CatalogProduct[];
  skippedNoStock: string[];
}

/** Category order used by the online catalog: calças, camisetas, camisas, shorts first. */
function categoryRank(name: string | null) {
  const n = norm(name || '');
  if (n.includes('calca')) return 0;
  if (n.includes('camiseta')) return 1;
  if (n.includes('camisa')) return 2;
  if (n.includes('short') || n.includes('bermuda')) return 3;
  return 99;
}

export async function loadCatalogProducts(
  productIds: string[],
  opts: { onlyInStock: boolean; sort?: CatalogSort },
): Promise<LoadResult> {
  if (productIds.length === 0) return { products: [], skippedNoStock: [] };

  const products = await inChunks<ProductRow>(
    'products',
    'id, name, barcode, price, wholesale_price, image_url, category_id, metadata',
    'id',
    productIds,
  );
  const categoryIds = [...new Set(products.map((p) => p.category_id).filter(Boolean))] as string[];
  const categories = categoryIds.length
    ? await inChunks<{ id: string; name: string }>('categories', 'id, name', 'id', categoryIds)
    : [];
  const catName = new Map(categories.map((c) => [c.id, c.name]));

  const variations = await inChunks<VariationRow>(
    'product_variations',
    'id, product_id, image_url, sku, wholesale_price, sort_order, is_active, visible_catalog',
    'product_id',
    productIds,
    (q) => q.eq('is_active', true),
  );
  const visibleVariations = variations.filter((v) => v.visible_catalog !== false);
  const varIds = visibleVariations.map((v) => v.id);

  const varValues = varIds.length
    ? await inChunks<{ variation_id: string; attribute_value_id: string }>(
        'product_variation_values',
        'variation_id, attribute_value_id',
        'variation_id',
        varIds,
      )
    : [];
  const attrValueIds = [...new Set(varValues.map((v) => v.attribute_value_id))];
  const attrValues = attrValueIds.length
    ? await inChunks<{ id: string; value: string; attribute_id: string }>(
        'product_attribute_values',
        'id, value, attribute_id',
        'id',
        attrValueIds,
      )
    : [];
  const attrIds = [...new Set(attrValues.map((a) => a.attribute_id))];
  const attrs = attrIds.length
    ? await inChunks<{ id: string; name: string }>('product_attributes', 'id, name', 'id', attrIds)
    : [];
  const attrKind = new Map<string, 'color' | 'size' | 'other'>();
  attrs.forEach((a) => {
    const n = norm(a.name);
    attrKind.set(a.id, n.includes('cor') || n.includes('color') ? 'color' : n.includes('tamanho') || n.includes('size') || n === 'tam' ? 'size' : 'other');
  });
  const valueById = new Map(attrValues.map((a) => [a.id, a]));

  const varColor = new Map<string, string>();
  const varSize = new Map<string, string>();
  varValues.forEach((vv) => {
    const av = valueById.get(vv.attribute_value_id);
    if (!av) return;
    const kind = attrKind.get(av.attribute_id);
    if (kind === 'color') varColor.set(vv.variation_id, titleCase(av.value));
    if (kind === 'size') varSize.set(vv.variation_id, av.value.trim().toUpperCase());
  });

  // Stock = sum across all stores (same total shown in the products list)
  const stockRows = await inChunks<{ product_id: string; variation_id: string | null; quantity: number }>(
    'store_stock',
    'product_id, variation_id, quantity',
    'product_id',
    productIds,
  );
  const varStock = new Map<string, number>();
  const productStock = new Map<string, number>();
  stockRows.forEach((r) => {
    const q = Number(r.quantity) || 0;
    productStock.set(r.product_id, (productStock.get(r.product_id) || 0) + Math.max(0, q));
    if (r.variation_id) varStock.set(r.variation_id, (varStock.get(r.variation_id) || 0) + q);
  });

  const varsByProduct = new Map<string, VariationRow[]>();
  visibleVariations
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .forEach((v) => {
      if (!varsByProduct.has(v.product_id)) varsByProduct.set(v.product_id, []);
      varsByProduct.get(v.product_id)!.push(v);
    });

  const out: CatalogProduct[] = [];
  const skipped: string[] = [];

  for (const p of products) {
    const vars = varsByProduct.get(p.id) || [];
    let sizes: string[] = [];
    let allSizes: string[] = [];
    const colors: CatalogColor[] = [];

    if (vars.length > 0) {
      allSizes = sortSizes([...new Set(vars.map((v) => varSize.get(v.id)).filter(Boolean) as string[])]);
      // Preto/Preta merged; stock summed across stores and gender variants
      const groups = groupByColor(
        vars.map((v) => ({
          color: varColor.get(v.id) ?? null,
          size: varSize.get(v.id) ?? null,
          stock: varStock.get(v.id) || 0,
          imageUrl: v.image_url,
        })),
      );
      // Minimum grade: 2+ in each size, or 5+ in total
      const kept = opts.onlyInStock ? groups.filter(hasMinimumGrade) : groups;
      if (opts.onlyInStock && kept.length === 0) {
        skipped.push(p.name);
        continue;
      }
      const sizeSet = new Set<string>();
      kept.forEach((g) =>
        g.sizeStock.forEach((q, size) => {
          if (size && (!opts.onlyInStock || q > 0)) sizeSet.add(size);
        }),
      );
      sizes = sortSizes([...sizeSet]);
      kept
        .filter((g) => g.name)
        .forEach((g) => colors.push({ name: titleCase(g.name), imageUrl: g.imageUrl, hex: resolveColorHex(g.name) }));
    } else if (opts.onlyInStock && (productStock.get(p.id) || 0) < MIN_PER_SIZE) {
      // product without variations: at least 2 pieces
      skipped.push(p.name);
      continue;
    }

    const varWholesale = vars.map((v) => Number(v.wholesale_price)).filter((n) => n > 0);
    const wholesale = Number(p.wholesale_price) > 0 ? Number(p.wholesale_price) : varWholesale.length ? Math.min(...varWholesale) : null;
    const meta = (p.metadata || {}) as Record<string, unknown>;
    const ref = String(meta.referencia || meta.ref || p.barcode || '').trim() || null;

    out.push({
      id: p.id,
      name: titleCase(p.name),
      ref,
      categoryName: p.category_id ? catName.get(p.category_id) ?? null : null,
      retailPrice: Number(p.price) > 0 ? Number(p.price) : null,
      wholesalePrice: wholesale,
      heroImageUrl: p.image_url || null,
      sizes,
      allSizes,
      colors,
    });
  }

  const byCategory = (a: CatalogProduct, b: CatalogProduct) => {
    const ra = categoryRank(a.categoryName);
    const rb = categoryRank(b.categoryName);
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name, 'pt-BR');
  };

  const sort = opts.sort ?? 'best90';
  if (sort === 'category') {
    out.sort(byCategory);
  } else {
    // Best sellers first (1st = most units sold). Ties fall back to all-time sales, then category/name.
    let main = new Map<string, number>();
    let allTime = new Map<string, number>();
    try {
      [main, allTime] = await Promise.all([
        loadSalesRanking(sort === 'best90' ? 90 : null),
        sort === 'best90' ? loadSalesRanking(null) : Promise.resolve(new Map<string, number>()),
      ]);
      if (sort === 'bestAll') allTime = main;
    } catch (e) {
      console.error('Catalog PDF: could not load sales, using category order', e);
    }
    out.sort((a, b) => {
      const d = (main.get(b.id) || 0) - (main.get(a.id) || 0);
      if (d !== 0) return d;
      const d2 = (allTime.get(b.id) || 0) - (allTime.get(a.id) || 0);
      if (d2 !== 0) return d2;
      return byCategory(a, b);
    });
  }

  return { products: out, skippedNoStock: skipped };
}
