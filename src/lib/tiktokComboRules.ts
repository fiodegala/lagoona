export interface ComboFeeBreakdown {
  price: number;
  commissionRate: number;
  commission: number;
  shippingProgram: number;
  fixedFee: number;
  tax: number;
  affiliate: number;
  totalDeductions: number;
  net: number;
}

/**
 * Computes net seller proceeds for a TikTok Shop price:
 * - Commission: 10% below R$50 / 6% from R$50
 * - Shipping program: 6% capped at R$50
 * - Fixed fee: R$4 below R$50 / R$6 from R$50
 * - Tax: 6%
 * - Affiliate: 10%
 */
export function calculateComboNetProceeds(price: number): ComboFeeBreakdown {
  const p = Math.max(0, Number(price) || 0);
  const below50 = p < 50;
  const commissionRate = below50 ? 0.1 : 0.06;
  const commission = p * commissionRate;
  const shippingProgram = Math.min(p * 0.06, 50);
  const fixedFee = below50 ? 4 : 6;
  const tax = p * 0.06;
  const affiliate = p * 0.1;
  const totalDeductions = commission + shippingProgram + fixedFee + tax + affiliate;
  const net = p - totalDeductions;
  return {
    price: Number(p.toFixed(2)),
    commissionRate,
    commission: Number(commission.toFixed(4)),
    shippingProgram: Number(shippingProgram.toFixed(4)),
    fixedFee,
    tax: Number(tax.toFixed(4)),
    affiliate: Number(affiliate.toFixed(4)),
    totalDeductions: Number(totalDeductions.toFixed(4)),
    net: Number(net.toFixed(4)),
  };
}

/**
 * Smallest price ending in ,90 such that net proceeds after all TikTok fees,
 * shipping program, fixed fee, tax and affiliate are >= wholesaleSum.
 */
export function calculateComboSuggestedPrice(wholesaleSum: number): number {
  const target = Math.max(0, Number(wholesaleSum) || 0);
  if (target <= 0) return 0;

  const startInt = Math.max(0, Math.floor(target));
  const maxInt = Math.ceil((target + 60) / 0.5) + 20;
  for (let k = startInt; k <= maxInt; k++) {
    const candidate = Number((k + 0.9).toFixed(2));
    const { net } = calculateComboNetProceeds(candidate);
    if (net + 1e-9 >= target) {
      return candidate;
    }
  }
  return Number((maxInt + 0.9).toFixed(2));
}

/**
 * Combo stock = min across recipe items of floor(max(0, stock) / recipeQty).
 */
export function calculateComboStock(
  recipe: Array<{ quantidade: number; stock: number }>,
): number {
  if (!recipe || recipe.length === 0) return 0;
  let minKits = Infinity;
  for (const item of recipe) {
    const reqQty = Math.max(1, Math.floor(Number(item.quantidade) || 0));
    const avail = Math.max(0, Math.floor(Number(item.stock) || 0));
    const kits = Math.floor(avail / reqQty);
    if (kits < minKits) minKits = kits;
  }
  return Number.isFinite(minKits) ? Math.max(0, minKits) : 0;
}

export function stripAccentsUpper(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const SIZE_ORDER = [
  'PP', 'P', 'M', 'G', 'GG', 'XG', 'XXG', 'XGG', 'G1', 'G2', 'G3', 'G4', 'G5', 'EG', 'EGG', 'U', 'UNICO',
];

export function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const ua = stripAccentsUpper(a);
    const ub = stripAccentsUpper(b);
    const ia = SIZE_ORDER.indexOf(ua);
    const ib = SIZE_ORDER.indexOf(ub);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    const na = Number(ua);
    const nb = Number(ub);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    return ua.localeCompare(ub, 'pt-BR');
  });
}

const KNOWN_COLOR_CODES: Record<string, string> = {
  PRETO: 'PRE',
  'PRETO MESCLA': 'PRM',
  BRANCO: 'BRA',
  OFF: 'OFF',
  'OFF WHITE': 'OFW',
  AZUL: 'AZU',
  'AZUL BB': 'AZB',
  'AZUL BEBE': 'AZB',
  'AZUL CLARO': 'AZC',
  'AZUL MARINHO': 'MRN',
  MARINHO: 'MRN',
  MARROM: 'MRM',
  'MARROM CLARO': 'MRC',
  'MARROM ESCURO': 'MRE',
  CINZA: 'CNZ',
  'CINZA CLARO': 'CZC',
  'CINZA ESCURO': 'CZE',
  MESCLA: 'MSC',
  'MESCLA CLARO': 'MCL',
  'MESCLA ESCURO': 'MCE',
  CAQUI: 'CAQ',
  BEGE: 'BEG',
  SALMAO: 'SLM',
  VERDE: 'VRD',
  'VERDE OLIVA': 'VDO',
  'VERDE MILITAR': 'VDM',
  'VERDE MUSGO': 'VDG',
  VERMELHO: 'VRM',
  'VERMELHO ESCURO': 'VRE',
  'VERMELHO SANGUE': 'VRS',
  VINHO: 'VNH',
  MARSALA: 'MSL',
  GRAFITE: 'GRF',
  CARAMELO: 'CRM',
  LARANJA: 'LRJ',
  AMARELO: 'AMR',
  ROSA: 'RSA',
  ROXO: 'RXO',
};

export function buildUniqueColorCodes(colors: string[]): Map<string, string> {
  const result = new Map<string, string>();
  const used = new Set<string>();

  const sorted = [...colors].sort((a, b) => stripAccentsUpper(a).localeCompare(stripAccentsUpper(b)));
  for (const raw of sorted) {
    const key = stripAccentsUpper(raw);
    if (!key || result.has(key)) continue;
    let base = KNOWN_COLOR_CODES[key];
    if (!base) {
      const words = key.replace(/[^A-Z0-9 ]/g, '').split(' ').filter(Boolean);
      if (words.length >= 2) {
        base = (words[0].slice(0, 2) + words[1].slice(0, 1)).slice(0, 3);
      } else {
        base = (words[0] || 'COR').slice(0, 3);
      }
    }
    let candidate = base.toUpperCase();
    if (used.has(candidate)) {
      const letters = key.replace(/[^A-Z0-9]/g, '');
      let resolved = false;
      for (let i = 3; i < letters.length; i++) {
        const alt = (candidate.slice(0, 2) + letters[i]).toUpperCase();
        if (!used.has(alt)) {
          candidate = alt;
          resolved = true;
          break;
        }
      }
      if (!resolved) {
        let n = 2;
        while (used.has(`${base.slice(0, 2)}${n}`)) n++;
        candidate = `${base.slice(0, 2)}${n}`;
      }
    }
    used.add(candidate);
    result.set(key, candidate);
  }
  return result;
}

export function buildProductShortCode(productName: string): string {
  const words = stripAccentsUpper(productName)
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(' ')
    .filter(Boolean);
  return words.map((word) => word[0]).join('') || 'PRD';
}

export function reserveUniqueComboSku(baseSku: string, usedSkus: Set<string>): string {
  const base = baseSku.toUpperCase().slice(0, 50);
  let candidate = base;
  let suffix = 2;
  while (usedSkus.has(candidate)) {
    const tag = `-${suffix++}`;
    candidate = `${base.slice(0, 50 - tag.length)}${tag}`;
  }
  usedSkus.add(candidate);
  return candidate;
}

export function isFeminineProductName(productName: string): boolean {
  const text = stripAccentsUpper(productName);
  return /\b(CUECA|CAMISETA|CAMISA|CALCA|BERMUDA|REGATA|JAQUETA|POLO|MEIA|SUNGA|BLUSA|GRAVATA)\b/.test(text);
}

const SINGLE_COLOR_INFLECTIONS: Record<string, { fs: string; fp: string; ms: string; mp: string }> = {
  PRETO: { fs: 'Preta', fp: 'Pretas', ms: 'Preto', mp: 'Pretos' },
  BRANCO: { fs: 'Branca', fp: 'Brancas', ms: 'Branco', mp: 'Brancos' },
  VERMELHO: { fs: 'Vermelha', fp: 'Vermelhas', ms: 'Vermelho', mp: 'Vermelhos' },
  AMARELO: { fs: 'Amarela', fp: 'Amarelas', ms: 'Amarelo', mp: 'Amarelos' },
  ROXO: { fs: 'Roxa', fp: 'Roxas', ms: 'Roxo', mp: 'Roxos' },
  DOURADO: { fs: 'Dourada', fp: 'Douradas', ms: 'Dourado', mp: 'Dourados' },
  AZUL: { fs: 'Azul', fp: 'Azuis', ms: 'Azul', mp: 'Azuis' },
  MARROM: { fs: 'Marrom', fp: 'Marrons', ms: 'Marrom', mp: 'Marrons' },
  VERDE: { fs: 'Verde', fp: 'Verdes', ms: 'Verde', mp: 'Verdes' },
  CINZA: { fs: 'Cinza', fp: 'Cinzas', ms: 'Cinza', mp: 'Cinzas' },
  CAQUI: { fs: 'Caqui', fp: 'Caquis', ms: 'Caqui', mp: 'Caquis' },
  BEGE: { fs: 'Bege', fp: 'Beges', ms: 'Bege', mp: 'Beges' },
  ROSA: { fs: 'Rosa', fp: 'Rosas', ms: 'Rosa', mp: 'Rosas' },
  MESCLA: { fs: 'Mescla', fp: 'Mesclas', ms: 'Mescla', mp: 'Mesclas' },
  LARANJA: { fs: 'Laranja', fp: 'Laranjas', ms: 'Laranja', mp: 'Laranjas' },
  GRAFITE: { fs: 'Grafite', fp: 'Grafites', ms: 'Grafite', mp: 'Grafites' },
  MARSALA: { fs: 'Marsala', fp: 'Marsalas', ms: 'Marsala', mp: 'Marsalas' },
  CARAMELO: { fs: 'Caramelo', fp: 'Caramelos', ms: 'Caramelo', mp: 'Caramelos' },
  VINHO: { fs: 'Vinho', fp: 'Vinhos', ms: 'Vinho', mp: 'Vinhos' },
};

function titleCasePreservingAcronyms(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((w) => {
      const u = w.toUpperCase();
      if (u === 'BB' || u === 'FDG') return u;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

export function formatComboColorPart(rawColor: string, count: number, feminine: boolean): string {
  const key = stripAccentsUpper(rawColor);
  const inf = SINGLE_COLOR_INFLECTIONS[key];
  if (inf) {
    const word = feminine ? (count > 1 ? inf.fp : inf.fs) : count > 1 ? inf.mp : inf.ms;
    return `${count} ${word}`;
  }
  return `${count} ${titleCasePreservingAcronyms(rawColor)}`;
}

export interface ComboVariationInput {
  id: string;
  sku: string | null;
  color: string;
  size: string;
  wholesale_price: number | null;
  price: number | null;
  image_url: string | null;
  stock: number;
}

export interface GeneratedComboRecipeItem {
  variacao_id: string;
  quantidade: number;
  color: string;
  size: string;
  sku: string | null;
  stock: number;
  wholesale_price: number;
  image_url: string | null;
}

export interface GeneratedComboOption {
  seller_sku: string;
  size_name: string;
  colors_label: string;
  wholesale_sum: number;
  suggested_price: number;
  price: number;
  calculated_stock: number;
  image_url: string | null;
  recipe: GeneratedComboRecipeItem[];
}

export function generateComboOptions(params: {
  productName: string;
  productWholesalePrice: number | null;
  productRetailPrice: number | null;
  productImageUrl: string | null;
  quantity: number;
  variations: ComboVariationInput[];
  allowedSizes: string[];
  allowedColors: string[];
  existingSellerSkus?: Set<string>;
  fixedPrice?: number | null;
}): GeneratedComboOption[] {
  const qty = Math.max(2, Math.min(20, Math.floor(params.quantity || 2)));
  const allowedSizeSet = new Set(params.allowedSizes.map((s) => stripAccentsUpper(s)));
  const allowedColorSet = new Set(params.allowedColors.map((c) => stripAccentsUpper(c)));

  // Filter variations matching allowed sizes and colors
  const bySizeAndColor = new Map<string, Map<string, ComboVariationInput>>();
  const colorDisplayByKey = new Map<string, string>();
  const sizeDisplayByKey = new Map<string, string>();
  const fallbackImageByColorKey = new Map<string, string>();

  for (const v of params.variations) {
    const sKey = stripAccentsUpper(v.size);
    const cKey = stripAccentsUpper(v.color);
    if (!sKey || !cKey) continue;
    if (!allowedSizeSet.has(sKey) || !allowedColorSet.has(cKey)) continue;

    if (!sizeDisplayByKey.has(sKey)) sizeDisplayByKey.set(sKey, v.size.trim());
    if (!colorDisplayByKey.has(cKey)) colorDisplayByKey.set(cKey, v.color.trim());
    if (v.image_url && v.image_url.trim().startsWith('http') && !fallbackImageByColorKey.has(cKey)) {
      fallbackImageByColorKey.set(cKey, v.image_url.trim());
    }

    let colorMap = bySizeAndColor.get(sKey);
    if (!colorMap) {
      colorMap = new Map();
      bySizeAndColor.set(sKey, colorMap);
    }
    if (!colorMap.has(cKey)) {
      colorMap.set(cKey, v);
    }
  }

  const orderedSizes = sortSizes(Array.from(sizeDisplayByKey.values()));
  const allColorDisplays = Array.from(colorDisplayByKey.values());
  const colorCodeMap = buildUniqueColorCodes(allColorDisplays);
  const productCode = buildProductShortCode(params.productName);
  const feminine = isFeminineProductName(params.productName);
  const usedSkus = new Set<string>(
    Array.from(params.existingSellerSkus || []).map((s) => s.toUpperCase()),
  );
  const safeProductImage =
    params.productImageUrl && params.productImageUrl.trim().startsWith('http')
      ? params.productImageUrl.trim()
      : null;

  // Color ordering: popular neutrals first (Preto, Branco, Off, Cinza, Marinho, Azul, Marrom...), then alphabetical
  const priorityColors = ['PRETO', 'BRANCO', 'OFF', 'CINZA', 'PRETO MESCLA', 'MARINHO', 'AZUL', 'MARROM'];
  const compareColors = (aKey: string, bKey: string) => {
    const ia = priorityColors.indexOf(aKey);
    const ib = priorityColors.indexOf(bKey);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return aKey.localeCompare(bKey, 'pt-BR');
  };

  const options: GeneratedComboOption[] = [];

  for (const sizeDisplay of orderedSizes) {
    const sKey = stripAccentsUpper(sizeDisplay);
    const colorMap = bySizeAndColor.get(sKey);
    if (!colorMap || colorMap.size === 0) continue;

    const sizeColorKeys = Array.from(colorMap.keys()).sort(compareColors);
    const rawCombos: Array<Array<{ cKey: string; count: number }>> = [];

    // Generate all combinations with repetition of length `qty`
    const chosen: number[] = [];
    const walk = (startIdx: number, remaining: number) => {
      if (remaining === 0) {
        const counts = new Map<string, number>();
        for (const idx of chosen) {
          const ck = sizeColorKeys[idx];
          counts.set(ck, (counts.get(ck) || 0) + 1);
        }
        const parts = Array.from(counts.entries())
          .map(([cKey, count]) => ({ cKey, count }))
          .sort((a, b) => compareColors(a.cKey, b.cKey));
        rawCombos.push(parts);
        return;
      }
      for (let i = startIdx; i < sizeColorKeys.length; i++) {
        chosen.push(i);
        walk(i, remaining - 1);
        chosen.pop();
      }
    };
    walk(0, qty);

    // For 2 colors, keep the natural progression (e.g. 4A; 3A+1B; 2A+2B; 1A+3B; 4B).
    // For 3+ colors, sort solids first, then splits.
    if (sizeColorKeys.length > 2) {
      rawCombos.sort((a, b) => {
        const maxA = Math.max(...a.map((x) => x.count));
        const maxB = Math.max(...b.map((x) => x.count));
        if (maxB !== maxA) return maxB - maxA;
        const lenDiff = a.length - b.length;
        if (lenDiff !== 0) return lenDiff;
        for (let i = 0; i < a.length; i++) {
          const cmp = compareColors(a[i].cKey, b[i].cKey);
          if (cmp !== 0) return cmp;
          if (a[i].count !== b[i].count) return b[i].count - a[i].count;
        }
        return 0;
      });
    }

    const cleanSizeCode = stripAccentsUpper(sizeDisplay).replace(/[^A-Z0-9]/g, '') || 'U';

    for (const parts of rawCombos) {
      const recipe: GeneratedComboRecipeItem[] = [];
      let wholesaleSum = 0;
      let chosenImg: string | null = null;

      for (const part of parts) {
        const v = colorMap.get(part.cKey)!;
        const unitWholesale = Number(
          v.wholesale_price ?? params.productWholesalePrice ?? v.price ?? params.productRetailPrice ?? 0,
        );
        wholesaleSum += unitWholesale * part.count;
        const vImg =
          (v.image_url && v.image_url.trim().startsWith('http') ? v.image_url.trim() : null) ||
          fallbackImageByColorKey.get(part.cKey) ||
          null;
        if (!chosenImg && vImg) chosenImg = vImg;

        recipe.push({
          variacao_id: v.id,
          quantidade: part.count,
          color: colorDisplayByKey.get(part.cKey) || v.color,
          size: sizeDisplay,
          sku: v.sku,
          stock: Number(v.stock || 0),
          wholesale_price: Number(unitWholesale.toFixed(2)),
          image_url: vImg,
        });
      }

      const colorsLabel = parts
        .map((p) => formatComboColorPart(colorDisplayByKey.get(p.cKey) || p.cKey, p.count, feminine))
        .join(' + ');

      const colorCodeToken = parts
        .map((p) => `${p.count}${colorCodeMap.get(p.cKey) || 'COR'}`)
        .join('');
      const sellerSku = reserveUniqueComboSku(`KIT${qty}-${productCode}-${cleanSizeCode}-${colorCodeToken}`, usedSkus);

      const roundedWholesale = Number(wholesaleSum.toFixed(2));
      const suggestedPrice = calculateComboSuggestedPrice(roundedWholesale);
      const hasFixed = typeof params.fixedPrice === 'number' && Number.isFinite(params.fixedPrice) && params.fixedPrice > 0;
      const finalPrice = hasFixed ? Number(params.fixedPrice!.toFixed(2)) : suggestedPrice;
      const calculatedStock = calculateComboStock(recipe);

      options.push({
        seller_sku: sellerSku,
        size_name: sizeDisplay,
        colors_label: colorsLabel,
        wholesale_sum: roundedWholesale,
        suggested_price: suggestedPrice,
        price: finalPrice,
        calculated_stock: calculatedStock,
        image_url: chosenImg || safeProductImage,
        recipe,
      });
    }
  }

  return options;
}

export interface ComboOrderMovement {
  product_id: string;
  variation_id: string;
  sku: string | null;
  label: string;
  quantity: number;
  before_qty: number;
  after_qty: number;
  shortage: boolean;
  is_combo: boolean;
  combo_id?: string | null;
  combo_sku_id?: string | null;
  combo_seller_sku?: string | null;
}

/**
 * Expands combo order items into unitary piece quantities to deduct from stock.
 */
export function expandComboOrderPieceDemands(
  comboOrderItems: Array<{
    boughtQty: number;
    combo_id: string;
    combo_sku_id: string;
    combo_seller_sku: string;
    product_id: string;
    recipe: Array<{
      variacao_id: string;
      quantidade: number;
      sku?: string | null;
      label?: string | null;
    }>;
  }>,
): Array<{
  product_id: string;
  variation_id: string;
  quantity: number;
  sku: string | null;
  label: string;
  combo_id: string;
  combo_sku_id: string;
  combo_seller_sku: string;
}> {
  const out: Array<{
    product_id: string;
    variation_id: string;
    quantity: number;
    sku: string | null;
    label: string;
    combo_id: string;
    combo_sku_id: string;
    combo_seller_sku: string;
  }> = [];

  for (const item of comboOrderItems) {
    const kits = Math.max(0, Math.floor(Number(item.boughtQty) || 0));
    if (kits <= 0) continue;
    for (const r of item.recipe || []) {
      const perKit = Math.max(0, Math.floor(Number(r.quantidade) || 0));
      if (perKit <= 0 || !r.variacao_id) continue;
      out.push({
        product_id: item.product_id,
        variation_id: r.variacao_id,
        quantity: perKit * kits,
        sku: r.sku ?? null,
        label: r.label || r.sku || r.variacao_id,
        combo_id: item.combo_id,
        combo_sku_id: item.combo_sku_id,
        combo_seller_sku: item.combo_seller_sku,
      });
    }
  }
  return out;
}