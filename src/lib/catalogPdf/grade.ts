/**
 * Regras do catálogo em PDF por cor:
 *  1. "Preto" e "Preta" (só muda o final masculino/feminino) são a mesma cor: entram uma vez só,
 *     com o estoque somado.
 *  2. Grade mínima: a cor só entra se tiver pelo menos 2 peças em CADA tamanho,
 *     ou pelo menos 5 peças no total (somando os tamanhos).
 */

export const MIN_PER_SIZE = 2;
export const MIN_TOTAL = 5;

const strip = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/** Same key for gender variants: "Preta"/"Preto", "Azul Clara"/"Azul Claro", "Branca"/"Branco". */
export function colorKey(name: string): string {
  return strip(name)
    .split(' ')
    .map((w) => (w.length > 2 && /[ao]$/.test(w) ? w.slice(0, -1) + 'o' : w))
    .join(' ');
}

export interface VariationStock {
  color: string | null;
  size: string | null;
  stock: number;
  imageUrl: string | null;
}

export interface ColorGroup {
  name: string;
  imageUrl: string | null;
  /** stock per size (size '' when the product has no size attribute) */
  sizeStock: Map<string, number>;
  total: number;
}

export function groupByColor(vars: VariationStock[]): ColorGroup[] {
  const groups = new Map<string, ColorGroup>();
  for (const v of vars) {
    const name = (v.color || '').trim();
    const key = name ? colorKey(name) : '';
    let g = groups.get(key);
    if (!g) {
      g = { name, imageUrl: null, sizeStock: new Map(), total: 0 };
      groups.set(key, g);
    }
    if (!g.imageUrl && v.imageUrl) g.imageUrl = v.imageUrl;
    const size = (v.size || '').trim().toUpperCase();
    const q = Math.max(0, Number(v.stock) || 0);
    g.sizeStock.set(size, (g.sizeStock.get(size) || 0) + q);
    g.total += q;
  }
  return [...groups.values()];
}

/** 2+ in every size, or 5+ in total. */
export function hasMinimumGrade(g: ColorGroup): boolean {
  if (g.total >= MIN_TOTAL) return true;
  const sizes = [...g.sizeStock.values()];
  return sizes.length > 0 && sizes.every((q) => q >= MIN_PER_SIZE);
}
