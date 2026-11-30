export interface LocalVariationEntry {
  product_id: string;
  product_name: string;
  variation_id: string | null;
  sku: string | null;
  barcode: string | null;
  color: string;
  size: string;
}

export interface TikTokSkuCandidate {
  id: string;
  tiktok_product_id: string;
  tiktok_sku_id: string | null;
  seller_sku: string | null;
  tiktok_title: string | null;
  tiktok_status: string | null;
  tiktok_variant_name?: string | null;
}

export interface SuggestedMatch {
  product_id: string;
  product_name: string;
  variation_id: string | null;
  sku: string | null;
  barcode: string | null;
  color: string;
  size: string;
  reason: string;
}

export type SmartMatchOutcome =
  | { kind: 'matched'; match: SuggestedMatch; reason: string }
  | { kind: 'suggested'; suggestions: SuggestedMatch[]; reason: string }
  | { kind: 'unmatched'; reason: string };

export const UPDATABLE_TIKTOK_STATUSES = new Set([
  'DRAFT',
  'PENDING',
  'FAILED',
  'ACTIVATE',
  'SELLER_DEACTIVATED',
]);

export function isUpdatableTikTokStatus(status?: string | null): boolean {
  if (!status) return true;
  return UPDATABLE_TIKTOK_STATUSES.has(status.trim().toUpperCase());
}

export function stripAccents(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function normalizeWords(value?: string | null): string {
  return stripAccents(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

export function normalizeCompact(value?: string | null): string {
  return stripAccents(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

const COLOR_SPELLING_MAP: Record<string, string> = {
  PRETO: 'PRETO',
  PRETA: 'PRETO',
  BRANCO: 'BRANCO',
  BRANCA: 'BRANCO',
  VERMELHO: 'VERMELHO',
  VERMELHA: 'VERMELHO',
  MARFIN: 'MARFIM',
  MARFIM: 'MARFIM',
  MARRON: 'MARROM',
  MARROM: 'MARROM',
  CAPPPUCINO: 'CAPPUCCINO',
  CAPPUCINO: 'CAPPUCCINO',
  CAPPUCCINO: 'CAPPUCCINO',
  AREIAMEDIA: 'AREIAMEDIO',
  AREIAMEDIO: 'AREIAMEDIO',
  CAQUICLARA: 'CAQUICLARO',
  CAQUICLARO: 'CAQUICLARO',
  MESCLACLARA: 'MESCLACLARO',
  MESCLACLARO: 'MESCLACLARO',
  MESCLAESCURA: 'MESCLAESCURO',
  MESCLAESCURO: 'MESCLAESCURO',
  AZULBB: 'AZULBEBE',
  AZULBEBE: 'AZULBEBE',
  MARINHO: 'AZULMARINHO',
  AZULMARINHO: 'AZULMARINHO',
  CLARA: 'CLARO',
  CLARO: 'CLARO',
  ESCURA: 'ESCURO',
  ESCURO: 'ESCURO',
  MEDIA: 'MEDIO',
  MEDIO: 'MEDIO',
  ROSA: 'ROSA',
};

const SIZE_SET = new Set([
  'PP', 'P', 'M', 'G', 'GG', 'XG', 'EG', 'EX', 'EXG', 'G1', 'G2', 'G3', 'G4', 'UN', 'U',
  '34', '36', '38', '40', '42', '44', '46', '48', '50', '52', '54', '56', '58', '60',
]);

export function canonicalizeColor(raw?: string | null): string {
  const compact = normalizeCompact(raw);
  if (!compact) return '';
  if (COLOR_SPELLING_MAP[compact]) return COLOR_SPELLING_MAP[compact];
  const deduped = compact.replace(/([A-Z])\1{2,}/g, '$1$1');
  return COLOR_SPELLING_MAP[deduped] || deduped;
}

export function canonicalizeSize(raw?: string | null): string {
  return normalizeCompact(raw);
}

export function isSizeToken(token: string): boolean {
  return SIZE_SET.has(canonicalizeSize(token));
}

export function normalizeSkuTokenSet(sku?: string | null): string {
  const raw = stripAccents(sku).toUpperCase().trim();
  if (!raw) return '';
  const tokens = raw
    .split(/[-_\s/]+/)
    .map((t) => t.replace(/[^A-Z0-9]/g, ''))
    .filter(Boolean);
  if (tokens.length === 0) return '';
  const normalized = tokens.map((t) => (isSizeToken(t) ? canonicalizeSize(t) : canonicalizeColor(t)));
  return normalized.sort().join('|');
}

export function extractColorAndSize(
  sellerSku?: string | null,
  variantName?: string | null,
  knownColors?: Set<string>,
): { color: string; size: string; rawColor: string; rawSize: string } | null {
  // 1. Prefer structured TikTok variantName (from sales_attributes) if both color and size are present
  if (variantName && variantName.trim()) {
    const parts = variantName
      .split(/[/|,;—]+/)
      .map((p) => p.replace(/^(cor|color|tamanho|size)\s*:\s*/i, '').trim())
      .filter(Boolean);
    let foundSize = '';
    let foundColor = '';
    for (const part of parts) {
      const compact = normalizeCompact(part);
      if (!foundSize && isSizeToken(compact)) {
        foundSize = part;
      } else if (!foundColor && compact) {
        foundColor = part;
      }
    }
    if (foundColor && foundSize) {
      const cleanColor = foundColor.replace(/\s+\d+$/, '').trim();
      return {
        color: canonicalizeColor(cleanColor),
        size: canonicalizeSize(foundSize),
        rawColor: cleanColor,
        rawSize: foundSize,
      };
    }
  }

  // 2. Fallback: extract color & size tokens from seller_sku regardless of block order
  if (!sellerSku || !sellerSku.trim()) return null;
  const tokens = stripAccents(sellerSku)
    .toUpperCase()
    .split(/[-_\s/]+/)
    .map((t) => t.replace(/[^A-Z0-9]/g, ''))
    .filter(Boolean);
  if (tokens.length < 3) return null;

  const last = tokens[tokens.length - 1];
  const prev = tokens[tokens.length - 2];

  if (isSizeToken(prev) && !isSizeToken(last)) {
    return { color: canonicalizeColor(last), size: canonicalizeSize(prev), rawColor: last, rawSize: prev };
  }
  if (isSizeToken(last) && !isSizeToken(prev)) {
    // Handle 2-word hyphenated colors before the size (e.g. BERM-ALFA-AZUL-MARINHO-46)
    if (tokens.length >= 4 && knownColors) {
      const twoWord = canonicalizeColor(`${tokens[tokens.length - 3]}${prev}`);
      if (knownColors.has(twoWord)) {
        return {
          color: twoWord,
          size: canonicalizeSize(last),
          rawColor: `${tokens[tokens.length - 3]} ${prev}`,
          rawSize: last,
        };
      }
    }
    return { color: canonicalizeColor(prev), size: canonicalizeSize(last), rawColor: prev, rawSize: last };
  }
  // Handle 2-word hyphenated colors after the size (e.g. BERM-ALFA-46-AZUL-MARINHO)
  if (tokens.length >= 4 && isSizeToken(tokens[tokens.length - 3]) && knownColors) {
    const twoWord = canonicalizeColor(`${prev}${last}`);
    if (knownColors.has(twoWord)) {
      return {
        color: twoWord,
        size: canonicalizeSize(tokens[tokens.length - 3]),
        rawColor: `${prev} ${last}`,
        rawSize: tokens[tokens.length - 3],
      };
    }
  }
  return null;
}

interface IndexedVariation extends LocalVariationEntry {
  nameNorm: string;
  colorCanon: string;
  sizeCanon: string;
  skuTokenSig: string;
  barcodeTokenSig: string;
}

export interface LocalCatalogIndex {
  byExactTitle: Map<string, IndexedVariation[]>;
  productsById: Map<string, { id: string; name: string; nameNorm: string; vars: IndexedVariation[] }>;
  bySkuTokenSig: Map<string, IndexedVariation[]>;
  knownColors: Set<string>;
}

export function buildLocalCatalogIndex(entries: LocalVariationEntry[]): LocalCatalogIndex {
  const byExactTitle = new Map<string, IndexedVariation[]>();
  const productsById = new Map<string, { id: string; name: string; nameNorm: string; vars: IndexedVariation[] }>();
  const bySkuTokenSig = new Map<string, IndexedVariation[]>();
  const knownColors = new Set<string>();

  for (const e of entries) {
    const nameNorm = normalizeWords(e.product_name);
    const colorCanon = canonicalizeColor(e.color);
    const sizeCanon = canonicalizeSize(e.size);
    if (colorCanon) knownColors.add(colorCanon);

    const cleanSku = e.sku && e.sku.trim().toLowerCase() !== 'null' ? e.sku.trim() : null;
    const cleanBarcode = e.barcode && e.barcode.trim().toLowerCase() !== 'null' ? e.barcode.trim() : null;
    const skuTokenSig = cleanSku ? normalizeSkuTokenSet(cleanSku) : '';
    const barcodeTokenSig = cleanBarcode ? normalizeSkuTokenSet(cleanBarcode) : '';

    const indexed: IndexedVariation = {
      ...e,
      sku: cleanSku,
      barcode: cleanBarcode,
      nameNorm,
      colorCanon,
      sizeCanon,
      skuTokenSig,
      barcodeTokenSig,
    };

    const prod = productsById.get(e.product_id) || {
      id: e.product_id,
      name: e.product_name,
      nameNorm,
      vars: [],
    };
    prod.vars.push(indexed);
    productsById.set(e.product_id, prod);

    const list = byExactTitle.get(nameNorm) || [];
    list.push(indexed);
    byExactTitle.set(nameNorm, list);

    for (const sig of [skuTokenSig, barcodeTokenSig]) {
      if (!sig) continue;
      const arr = bySkuTokenSig.get(sig) || [];
      if (!arr.some((x) => x.product_id === indexed.product_id && x.variation_id === indexed.variation_id)) {
        arr.push(indexed);
        bySkuTokenSig.set(sig, arr);
      }
    }
  }

  return { byExactTitle, productsById, bySkuTokenSig, knownColors };
}

function toSuggestion(v: IndexedVariation, reason: string): SuggestedMatch {
  return {
    product_id: v.product_id,
    product_name: v.product_name,
    variation_id: v.variation_id,
    sku: v.sku,
    barcode: v.barcode,
    color: v.color,
    size: v.size,
    reason,
  };
}

export function matchTikTokSku(
  mapping: TikTokSkuCandidate,
  catalog: LocalCatalogIndex,
  preferredProductIds?: Set<string>,
): SmartMatchOutcome {
  if ((mapping.tiktok_status || '').toUpperCase() === 'DELETED') {
    return { kind: 'unmatched', reason: 'Anúncio excluído no TikTok (DELETED)' };
  }

  const sellerSku = (mapping.seller_sku || '').trim();
  const variantName = (mapping.tiktok_variant_name || '').trim();
  const titleNorm = normalizeWords(mapping.tiktok_title);

  if (!sellerSku && !variantName) {
    return { kind: 'unmatched', reason: 'SKU vazio no anúncio do TikTok' };
  }

  // 1. Direct normalized SKU token-set match (ignores block order, case, accents, hyphens, spelling variants)
  if (sellerSku) {
    const skuSig = normalizeSkuTokenSet(sellerSku);
    const skuMatches = skuSig ? catalog.bySkuTokenSig.get(skuSig) || [] : [];
    if (skuMatches.length > 0) {
      const titleScoped = titleNorm ? skuMatches.filter((v) => v.nameNorm === titleNorm) : [];
      const effective = titleScoped.length > 0 ? titleScoped : skuMatches;
      if (effective.length === 1) {
        const reason = 'SKU normalizado idêntico (ignorando ordem/grafia)';
        return { kind: 'matched', match: toSuggestion(effective[0], reason), reason };
      }
      const reason = 'SKU normalizado corresponde a mais de uma variação no sistema';
      return { kind: 'suggested', suggestions: effective.map((v) => toSuggestion(v, reason)), reason };
    }
  }

  // 2. Product title + Color + Size match
  const extracted = extractColorAndSize(sellerSku, variantName, catalog.knownColors);
  const exactTitleVars = titleNorm ? catalog.byExactTitle.get(titleNorm) || [] : [];

  if (exactTitleVars.length > 0) {
    if (!extracted) {
      return { kind: 'unmatched', reason: `SKU fora do padrão cor/tamanho (${sellerSku})` };
    }
    const matches = exactTitleVars.filter(
      (v) => v.colorCanon === extracted.color && v.sizeCanon === extracted.size,
    );
    if (matches.length === 1) {
      const reason = `Produto, cor (${extracted.rawColor}) e tamanho (${extracted.rawSize}) exatos`;
      return { kind: 'matched', match: toSuggestion(matches[0], reason), reason };
    }
    if (matches.length > 1) {
      const reason = `Mais de uma variação encontrada para ${extracted.rawColor} / ${extracted.rawSize}`;
      return { kind: 'suggested', suggestions: matches.map((v) => toSuggestion(v, reason)), reason };
    }
    return {
      kind: 'unmatched',
      reason: `Variação não cadastrada no sistema (${extracted.rawColor} / ${extracted.rawSize})`,
    };
  }

  // 3. Partial title match — NEVER auto-link; always return as suggestion for human approval
  const titleTokens = titleNorm ? titleNorm.split(' ').filter(Boolean) : [];
  const candidateProds = Array.from(catalog.productsById.values()).filter((p) => {
    if (preferredProductIds?.has(p.id)) return true;
    if (!titleNorm) return false;
    if (p.nameNorm.includes(titleNorm)) return true;
    if (titleTokens.length >= 2) {
      const pTokens = new Set(p.nameNorm.split(' '));
      return titleTokens.every((t) => pTokens.has(t));
    }
    return false;
  });

  if (candidateProds.length === 0) {
    return { kind: 'unmatched', reason: `Produto não encontrado no sistema (${mapping.tiktok_title || 'sem título'})` };
  }
  if (!extracted) {
    return { kind: 'unmatched', reason: `SKU fora do padrão cor/tamanho (${sellerSku})` };
  }

  const partialMatches: IndexedVariation[] = [];
  for (const prod of candidateProds) {
    for (const v of prod.vars) {
      if (v.colorCanon === extracted.color && v.sizeCanon === extracted.size) {
        partialMatches.push(v);
      }
    }
  }

  if (partialMatches.length === 0) {
    return {
      kind: 'unmatched',
      reason: `Variação não cadastrada no sistema (${extracted.rawColor} / ${extracted.rawSize})`,
    };
  }

  // Prioritize products already linked on the same TikTok listing
  partialMatches.sort((a, b) => {
    const aPref = preferredProductIds?.has(a.product_id) ? 0 : 1;
    const bPref = preferredProductIds?.has(b.product_id) ? 0 : 1;
    if (aPref !== bPref) return aPref - bPref;
    return a.product_name.localeCompare(b.product_name);
  });

  const reason =
    partialMatches.length > 1
      ? `Mais de um produto candidato para "${mapping.tiktok_title}" (${extracted.rawColor} / ${extracted.rawSize})`
      : `Correspondência parcial de título para "${mapping.tiktok_title}" — confirme o produto`;

  return {
    kind: 'suggested',
    suggestions: partialMatches.map((v) => toSuggestion(v, reason)),
    reason,
  };
}