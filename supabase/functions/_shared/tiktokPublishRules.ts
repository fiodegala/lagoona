export const FDG_TIKTOK_BRAND_ID = "7237052049521968901";

export const SIZE_CHART_BASE_URL =
  "https://krlnrzwshjwupiklzblz.supabase.co/storage/v1/object/public/product-images/tiktok-size-charts";

function stripAccentsUpper(value?: string | null): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

/** Picks the matching Fio de Gala size-chart PNG slug for a product based on its category and name. */
export function selectSizeChartSlug(categoryName?: string | null, productName?: string | null): string {
  const cat = stripAccentsUpper(categoryName);
  const name = stripAccentsUpper(productName);
  const text = `${cat} ${name}`;

  if (/SAPATO|TENIS|MOCASSIM|BOTA|CALCADO|SANDALIA|CHINELO|SLIDE|SAPATENIS/.test(text)) return "sapato";
  if (/BERMUDA.*ALFAIATARIA|SHORT.*ALFAIATARIA/.test(text)) return "bermuda-alfaiataria";
  if (/BERMUDA|SHORT/.test(text)) return "bermuda-jeans";
  if (/BLAZER|COSTUME|TERNO|PALETO/.test(text)) return "blazer";
  if (/CALCA.*ALFAIATARIA|CALCA.*SOCIAL|CALCA.*CIGARRETE|CALCA.*REGULAGEM|CALCA.*ELASTICO|CALCA.*MOLETIN/.test(text)) {
    return "calca-alfaiataria";
  }
  if (/CALCA/.test(text)) return "calca-jeans";
  if (/CAMISA.*CURTA|MANGA CURTA/.test(text)) return "camisa-manga-curta";
  if (/CAMISA.*LONGA|MANGA LONGA|CAMISA SOCIAL|CAMISA LINHO|CAMISA/.test(text)) return "camisa-manga-longa";
  if (/GOLA MEDIA/.test(text)) return "gola-media";
  if (/GOLA POLO|POLO/.test(text)) return "gola-polo";
  if (/CAMISETA|REGATA/.test(text)) return "camiseta-basica";
  if (/CUECA/.test(text)) return "cueca";
  if (/INVERNO|SUETER|TRICOT|JAQUETA|CASACO|MOLETOM|CARDIGAN|COLETE|SOBRETUDO/.test(text)) return "inverno";
  return "geral";
}

export function getSizeChartImageUrl(categoryName?: string | null, productName?: string | null): string {
  return `${SIZE_CHART_BASE_URL}/${selectSizeChartSlug(categoryName, productName)}.png`;
}

/** Collects unique HTTP image URLs from main image, metadata gallery arrays, and active variations. */
export function collectProductImageUrls(
  product: { image_url?: string | null; metadata?: any },
  variations: Array<{ image_url?: string | null }>,
): string[] {
  const urls: string[] = [];
  const push = (u?: unknown) => {
    if (typeof u !== "string") return;
    const trimmed = u.trim();
    if (trimmed.startsWith("http") && !urls.includes(trimmed)) urls.push(trimmed);
  };

  push(product?.image_url);
  const meta = product?.metadata || {};
  for (const key of ["gallery_images", "images", "gallery"]) {
    const arr = meta?.[key];
    if (Array.isArray(arr)) {
      for (const item of arr) push(typeof item === "string" ? item : item?.url);
    }
  }
  for (const v of variations || []) push(v?.image_url);
  return urls;
}

export function buildSafeDescription(name: string, description?: string | null): string {
  const raw = (description || "").trim();
  if (raw.length >= 30) {
    if (/<p>|<ul>|<li>|<br/i.test(raw)) return raw.slice(0, 9500);
    return `<p>${raw.replace(/\n+/g, "</p><p>")}</p>`.slice(0, 9500);
  }
  const extra = raw ? `${raw} — ` : "";
  return `<p>${extra}${name}. Moda masculina Fio de Gala com acabamento premium, caimento impecável e conforto para o dia a dia.</p>`.slice(
    0,
    9500,
  );
}

export function normalizeSalesAttributeName(rawName: string): string {
  const clean = stripAccentsUpper(rawName);
  if (/^COR(ES)?$|^COLOR$|^CORES$/.test(clean)) return "Cor";
  if (/^TAMANH?OS?$|^TAMAHO$|^SIZE$|^NUMERACAO$/.test(clean)) return "Tamanho";
  const trimmed = String(rawName || "").trim();
  if (!trimmed) return "Modelo";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

/** Returns a clean non-placeholder SKU string or null if empty/literal "null". */
export function sanitizeSkuValue(raw?: string | null): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return null;
  if (/^(null|undefined|none|n\/a|-)$/i.test(trimmed)) return null;
  return trimmed;
}

export interface LocalVariationInput {
  id: string;
  sku?: string | null;
  barcode?: string | null;
  price?: number | null;
  image_url?: string | null;
}

export interface NormalizedSkuSpec {
  variation_id: string;
  seller_sku: string;
  retail_price: number;
  attributes: Array<{ name: string; value_name: string }>;
  /** Primary attribute index that carries sku_img (-1 if no sales attributes). */
  imageAxisIndex: number;
  /** Image URL to upload with use_case=ATTRIBUTE_IMAGE for this SKU's primary variant value. */
  variantImageUrl: string | null;
}

/**
 * Normalizes variation sales attributes so every SKU shares the exact same axes in consistent order
 * (Cor first, Tamanho second, then others), guarantees unique combinations, and guarantees every
 * value of the primary attribute has an image URL (falling back to fallbackImageUrl when a color
 * has no dedicated variation image).
 */
export function buildNormalizedVariationSpecs(
  product: { id: string; price?: number | null },
  variations: LocalVariationInput[],
  attrsByVar: Map<string, Array<{ attrName: string; value: string }>>,
  fallbackImageUrl: string | null,
): NormalizedSkuSpec[] {
  if (variations.length === 0) return [];

  // Discover canonical axes across all active variations
  const axisSet = new Set<string>();
  const normalizedPerVar = new Map<string, Map<string, string>>();

  for (const v of variations) {
    const rawAttrs = attrsByVar.get(v.id) || [];
    const map = new Map<string, string>();
    for (const a of rawAttrs) {
      const val = String(a.value || "").replace(/\s+/g, " ").trim();
      if (!val) continue;
      const canon = normalizeSalesAttributeName(a.attrName);
      if (!map.has(canon)) {
        map.set(canon, val);
        axisSet.add(canon);
      }
    }
    normalizedPerVar.set(v.id, map);
  }

  let axes: string[];
  if (axisSet.size > 0) {
    const ordered: string[] = [];
    if (axisSet.has("Cor")) ordered.push("Cor");
    if (axisSet.has("Tamanho")) ordered.push("Tamanho");
    for (const ax of Array.from(axisSet).sort()) {
      if (ax !== "Cor" && ax !== "Tamanho") ordered.push(ax);
    }
    axes = ordered;
  } else if (variations.length > 1) {
    axes = ["Modelo"];
  } else {
    axes = [];
  }

  const imageAxisIndex = axes.length > 0 ? 0 : -1;
  const primaryAxis = imageAxisIndex >= 0 ? axes[imageAxisIndex] : null;

  // First pass: assign values per variation and disambiguate duplicate combinations
  const seenCombos = new Map<string, number>();
  const seenSkus = new Map<string, number>();
  const prelim = variations.map((v, idx) => {
    const baseSku =
      sanitizeSkuValue(v.sku) ||
      sanitizeSkuValue(v.barcode) ||
      `FDG-${product.id.slice(0, 6)}-${v.id.slice(0, 6)}`.toUpperCase();
    const skuKey = baseSku.toUpperCase();
    const skuCount = seenSkus.get(skuKey) || 0;
    seenSkus.set(skuKey, skuCount + 1);
    const sellerSku = skuCount === 0 ? baseSku : `${baseSku}-${skuCount + 1}`.slice(0, 50);
    const retailPrice = Number(v.price ?? product.price ?? 0);
    const vMap = normalizedPerVar.get(v.id) || new Map<string, string>();

    const attributes = axes.map((ax) => {
      let val = vMap.get(ax) || "";
      if (!val) {
        if (ax === "Modelo") val = sellerSku;
        else if (ax === "Cor") val = "Padrão";
        else if (ax === "Tamanho") val = "Único";
        else val = `Opção ${idx + 1}`;
      }
      return { name: ax, value_name: val };
    });

    if (attributes.length > 0) {
      const sig = attributes.map((a) => `${a.name}=${stripAccentsUpper(a.value_name)}`).join("|");
      const count = seenCombos.get(sig) || 0;
      seenCombos.set(sig, count + 1);
      if (count > 0) {
        const last = attributes[attributes.length - 1];
        last.value_name = `${last.value_name} (${sellerSku.slice(-6) || count + 1})`.slice(0, 50);
      }
    }

    return {
      variation_id: v.id,
      seller_sku: sellerSku,
      retail_price: retailPrice,
      attributes,
      rawImageUrl: v.image_url && v.image_url.trim().startsWith("http") ? v.image_url.trim() : null,
    };
  });

  // Second pass: pick ONE consistent image URL per distinct value of the primary axis
  const imageByPrimaryValue = new Map<string, string>();
  if (primaryAxis) {
    for (const item of prelim) {
      const pv = stripAccentsUpper(item.attributes[0]?.value_name);
      if (pv && item.rawImageUrl && !imageByPrimaryValue.has(pv)) {
        imageByPrimaryValue.set(pv, item.rawImageUrl);
      }
    }
  }

  return prelim.map((item) => {
    let variantImageUrl: string | null = null;
    if (primaryAxis) {
      const pv = stripAccentsUpper(item.attributes[0]?.value_name);
      variantImageUrl = (pv ? imageByPrimaryValue.get(pv) : null) || item.rawImageUrl || fallbackImageUrl;
    }
    return {
      variation_id: item.variation_id,
      seller_sku: item.seller_sku,
      retail_price: item.retail_price,
      attributes: item.attributes,
      imageAxisIndex,
      variantImageUrl,
    };
  });
}

const PREFERRED_ATTR_VALUE_REGEXES = [
  /^NORMAL$/i,
  /^REGULAR$/i,
  /^MASCULIN/i,
  /^ADULTO$/i,
  /^BASICO$/i,
  /^CASUAL$/i,
  /^ALGODAO$/i,
  /^COURO$/i,
  /^SIMPLES$/i,
  /^TODAS AS ESTACOES$/i,
  /^UNICO$/i,
  /^1$/,
  /^NAO$/i,
  /^SEM /i,
  /^OUTRO/i,
];

/** Picks valid values for every mandatory PRODUCT_PROPERTY declared by a TikTok category. */
export function buildRequiredProductAttributes(
  categoryAttributes: Array<{
    id: string;
    name?: string;
    type?: string;
    is_requried?: boolean;
    is_required?: boolean;
    is_customizable?: boolean;
    values?: Array<{ id?: string; name?: string }>;
  }>,
): Array<{ id: string; values: Array<{ id?: string; name?: string }> }> {
  const out: Array<{ id: string; values: Array<{ id?: string; name?: string }> }> = [];
  for (const attr of categoryAttributes || []) {
    if (attr.type !== "PRODUCT_PROPERTY") continue;
    if (!attr.is_requried && !attr.is_required) continue;

    const vals = Array.isArray(attr.values) ? attr.values : [];
    if (vals.length > 0) {
      let picked = vals[0];
      for (const rx of PREFERRED_ATTR_VALUE_REGEXES) {
        const found = vals.find((v) => rx.test(stripAccentsUpper(v.name)));
        if (found) {
          picked = found;
          break;
        }
      }
      out.push({
        id: String(attr.id),
        values: [picked.id ? { id: String(picked.id), name: picked.name } : { name: picked.name || "Padrão" }],
      });
    } else if (attr.is_customizable) {
      out.push({
        id: String(attr.id),
        values: [{ name: "Padrão" }],
      });
    }
  }
  return out;
}