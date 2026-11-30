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
) {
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