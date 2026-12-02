import { COLOR_MAP } from '@/lib/colorMap';

const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// Same map the system already uses, indexed without accents ("bordô" -> "bordo").
// Extra names seen in the catalog that the shared map doesn't cover yet
const EXTRA: Record<string, string> = { pessego: '#F6B89A', 'off-white': '#FAF9F6', offwhite: '#FAF9F6' };

const MAP = new Map<string, string>();
Object.entries({ ...COLOR_MAP, ...EXTRA }).forEach(([k, v]) => {
  const key = norm(k);
  if (!MAP.has(key)) MAP.set(key, v);
});
const KEYS_LONGEST_FIRST = [...MAP.keys()].sort((a, b) => b.length - a.length);

/**
 * Resolves a variation color name to a hex swatch.
 * "Azul Marinho" -> exact; "Azul Marinho II" / "Camiseta Marrom" -> longest known color inside the name.
 */
export function resolveColorHex(name: string): string | null {
  const n = norm(name);
  if (!n) return null;
  const exact = MAP.get(n);
  if (exact) return exact;
  const padded = ` ${n} `;
  for (const k of KEYS_LONGEST_FIRST) {
    if (k.length < 3) continue;
    if (padded.includes(` ${k} `)) return MAP.get(k)!;
  }
  return null;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** True for very light swatches (need a border to show on white). */
export function isVeryLight([r, g, b]: [number, number, number]) {
  return 0.299 * r + 0.587 * g + 0.114 * b > 225;
}
