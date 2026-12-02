import { jsPDF } from 'jspdf';
import type { CatalogOptions, CatalogProduct, ImageProvider, PreparedImage, StaticAssets } from './types';
import { hexToRgb, isVeryLight } from './colors';

/*
 * Layout próprio seguindo a identidade visual da Fio de Gala (2024):
 * Raleway em tudo; azul-marinho #041122, azul-aço #3B657B, taupe #A8A39D,
 * cinzas #F2F2F2 / #E6E6E6 / #999999 / #333333.
 */

// ---- Page geometry (A4, mm) ----------------------------------------------
const PW = 210;
const PH = 297;
const M = 10;
const FOOTER_H = 10;
const FOOTER_Y = PH - FOOTER_H;
const PANEL_W = 82; // navy info panel (left)
const HERO_H = 170; // height of the top section (panel + photo)

// ---- Brand palette ----------------------------------------------------------
type RGB = [number, number, number];
const NAVY: RGB = [4, 17, 34];
const STEEL: RGB = [59, 101, 123];
const TAUPE: RGB = [168, 163, 157];
const LIGHT: RGB = [242, 242, 242];
const LIGHT2: RGB = [230, 230, 230];
const MID: RGB = [153, 153, 153];
const WHITE: RGB = [255, 255, 255];

const F_LIGHT = 'RalewayLight';
const F_BODY = 'RalewayMedium';
const F_BOLD = 'RalewayBold';
const F_BLACK = 'RalewayExtraBold';

export const formatBRL = (v: number) =>
  'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** "P AO GG" when the available sizes are a full run of the product's sizes, otherwise "P, M, GG". */
export function describeSizes(available: string[], all: string[]): string {
  if (available.length === 0) return '';
  if (available.length === 1) return available[0];
  const idx = available.map((s) => all.indexOf(s));
  const contiguous = idx.every((v, i) => v >= 0 && (i === 0 || v === idx[i - 1] + 1));
  if (contiguous && available.length >= 3) return `${available[0]} AO ${available[available.length - 1]}`;
  return available.join(', ');
}

interface Ctx {
  doc: jsPDF;
  images: ImageProvider;
  assets: StaticAssets;
  options: CatalogOptions;
  pageNo: number;
}

const ptToMm = (pt: number) => pt * 0.3528;
const fill = (doc: jsPDF, c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
const stroke = (doc: jsPDF, c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);
const color = (doc: jsPDF, c: RGB) => doc.setTextColor(c[0], c[1], c[2]);

function font(doc: jsPDF, name: string, size: number, c: RGB) {
  doc.setFont(name, 'normal');
  doc.setFontSize(size);
  color(doc, c);
}

function textWidth(doc: jsPDF, t: string, cs = 0) {
  return doc.getTextWidth(t) + cs * Math.max(0, t.length - 1);
}

function text(doc: jsPDF, t: string, x: number, y: number, cs = 0) {
  doc.text(t, x, y, { charSpace: cs });
}

function centered(doc: jsPDF, t: string, cx: number, y: number, cs = 0) {
  text(doc, t, cx - textWidth(doc, t, cs) / 2, y, cs);
}

function right(doc: jsPDF, t: string, rx: number, y: number, cs = 0) {
  text(doc, t, rx - textWidth(doc, t, cs), y, cs);
}

/** Shrinks the current font until the text fits in maxW. */
function fitSize(doc: jsPDF, t: string, maxW: number, start: number, min: number, cs = 0) {
  let s = start;
  doc.setFontSize(s);
  while (s > min && textWidth(doc, t, cs) > maxW) {
    s -= 0.5;
    doc.setFontSize(s);
  }
  return s;
}

function addImageSafe(doc: jsPDF, img: PreparedImage | null, x: number, y: number, w: number, h: number) {
  if (!img) {
    fill(doc, LIGHT2);
    doc.rect(x, y, w, h, 'F');
    return;
  }
  doc.addImage(img.data, img.format, x, y, w, h, undefined, 'FAST');
}

/** Runs draw() clipped to a rounded rectangle. */
function clipRounded(doc: jsPDF, x: number, y: number, w: number, h: number, r: number, draw: () => void) {
  doc.saveGraphicsState();
  doc.roundedRect(x, y, w, h, r, r, null);
  doc.clip();
  doc.discardPath();
  draw();
  doc.restoreGraphicsState();
}

const RADIUS = 3;

const logoH = (w: number) => w * (229 / 807);

function newPage(ctx: Ctx, bg: RGB = LIGHT) {
  // jsPDF starts with one blank page: use it for the first page we draw.
  if (ctx.pageNo > 0) ctx.doc.addPage();
  ctx.pageNo += 1;
  fill(ctx.doc, bg);
  ctx.doc.rect(0, 0, PW, PH, 'F');
}

function footer(ctx: Ctx) {
  const { doc } = ctx;
  fill(doc, NAVY);
  doc.rect(0, FOOTER_Y, PW, FOOTER_H, 'F');
  const y = FOOTER_Y + FOOTER_H / 2 + 1.1;
  font(doc, F_BOLD, 6.5, WHITE);
  text(doc, 'FIO DE GALA', M, y, 0.5);
  const x2 = M + textWidth(doc, 'FIO DE GALA', 0.5) + 2.5;
  font(doc, F_LIGHT, 6.5, TAUPE);
  text(doc, 'URBAN MAN', x2, y, 0.5);
  font(doc, F_BOLD, 7, WHITE);
  const num = String(ctx.pageNo).padStart(2, '0');
  right(doc, num, PW - M, y, 0.3);
  const nw = textWidth(doc, num, 0.3);
  font(doc, F_BODY, 6, TAUPE);
  right(doc, 'FOTOS REAIS DO PRODUTO  ·  ATACADO E VAREJO', PW - M - nw - 6, y, 0.35);
}

/** Word-wraps without ever splitting a word. Returns null if a single word is wider than maxW. */
function wrapWords(doc: jsPDF, title: string, maxW: number, cs = 0): string[] | null {
  const words = title.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (textWidth(doc, w, cs) > maxW) return null;
    const next = cur ? `${cur} ${w}` : w;
    if (textWidth(doc, next, cs) <= maxW) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Fits a title into at most maxLines, shrinking the font; words are never broken. */
function fitLines(doc: jsPDF, fontName: string, title: string, maxW: number, maxLines: number, start: number, min: number, cs = 0) {
  doc.setFont(fontName, 'normal');
  for (let size = start; size >= min; size -= 0.5) {
    doc.setFontSize(size);
    const lines = wrapWords(doc, title, maxW, cs);
    if (lines && lines.length <= maxLines) return { lines, size };
  }
  // Last resort (extremely long single word): smallest size that fits each word on its own line
  for (let size = min; size >= 6; size -= 0.5) {
    doc.setFontSize(size);
    const lines = wrapWords(doc, title, maxW, cs);
    if (lines) return { lines, size };
  }
  doc.setFontSize(6);
  return { lines: [title], size: 6 };
}

// ---- Cover -------------------------------------------------------------------
async function drawCover(ctx: Ctx, products: CatalogProduct[]) {
  const { doc, assets, options } = ctx;
  newPage(ctx, NAVY);

  const lw = 104;
  addImageSafe(doc, assets.logoWhite, (PW - lw) / 2, 30, lw, logoH(lw));

  let y = 30 + logoH(lw) + 16;
  stroke(doc, STEEL);
  doc.setLineWidth(0.4);
  doc.line(PW / 2 - 12, y, PW / 2 + 12, y);

  y += 20;
  const title = options.title.toUpperCase();
  font(doc, F_BLACK, 44, WHITE);
  const ts = fitSize(doc, title, PW - 2 * 22, 44, 22, 2.2);
  centered(doc, title, PW / 2, y, ts > 30 ? 2.2 : 1);

  if (options.subtitle) {
    y += 11;
    font(doc, F_BODY, 11, TAUPE);
    centered(doc, options.subtitle.toUpperCase(), PW / 2, y, 1.2);
  }

  // Photo strip
  const photos = products
    .map((p) => p.heroImageUrl ?? p.colors.find((c) => c.imageUrl)?.imageUrl ?? null)
    .filter((u): u is string => !!u)
    .slice(0, 3);
  const top = y + 14;
  const gap = 3;
  const n = Math.max(photos.length, 1);
  const w = (PW - 2 * M - gap * (n - 1)) / n;
  const h = FOOTER_Y - 34 - top;
  for (let i = 0; i < photos.length; i++) {
    const img = await ctx.images(photos[i], w, h);
    const x = M + i * (w + gap);
    clipRounded(doc, x, top, w, h, 4, () => addImageSafe(doc, img, x, top, w, h));
  }

  // Badge
  const label = 'ATACADO  &  VAREJO';
  font(doc, F_BOLD, 10, WHITE);
  const bw = textWidth(doc, label, 1.0) + 18;
  const by = top + h + 9;
  fill(doc, STEEL);
  doc.roundedRect((PW - bw) / 2, by, bw, 10, 5, 5, 'F');
  centered(doc, label, PW / 2, by + 6.6, 1.0);

  font(doc, F_LIGHT, 7.5, TAUPE);
  centered(doc, 'MODA MASCULINA COM ATITUDE', PW / 2, FOOTER_Y + 2, 1.0);
}

// ---- Color grid -------------------------------------------------------------
interface Grid {
  cols: number;
  rows: number;
  tileW: number;
  imgH: number;
}

const LABEL_H = 7;
const GAP = 3;

function chooseGrid(n: number, areaW: number, areaH: number, maxRows: number, minCols = 3): Grid {
  let best: Grid | null = null;
  for (const cols of [3, 4, 5, 6].filter((c) => c >= minCols)) {
    const rows = Math.ceil(n / cols);
    if (rows > maxRows) continue;
    const tileW = (areaW - GAP * (cols - 1)) / cols;
    const maxImgH = (areaH - GAP * (rows - 1)) / rows - LABEL_H;
    const imgH = Math.min(maxImgH, tileW * 1.25);
    if (imgH < tileW * 0.85) continue;
    if (!best || tileW * imgH > best.tileW * best.imgH) best = { cols, rows, tileW, imgH };
  }
  return best ?? { cols: 6, rows: maxRows, tileW: (areaW - GAP * 5) / 6, imgH: (areaH - GAP * (maxRows - 1)) / maxRows - LABEL_H };
}

async function drawColorGrid(ctx: Ctx, colors: CatalogProduct['colors'], top: number, grid: Grid) {
  const { doc } = ctx;
  let y = top;
  for (let r = 0; r < grid.rows; r++) {
    const row = colors.slice(r * grid.cols, (r + 1) * grid.cols);
    if (row.length === 0) break;
    let x = M;
    for (const c of row) {
      const img = c.imageUrl ? await ctx.images(c.imageUrl, grid.tileW, grid.imgH) : null;
      const cardH = grid.imgH + LABEL_H;
      const cx = x;
      const cy = y;
      clipRounded(doc, cx, cy, grid.tileW, cardH, RADIUS, () => {
        fill(doc, WHITE);
        doc.rect(cx, cy, grid.tileW, cardH, 'F');
        if (img) {
          addImageSafe(doc, img, cx, cy, grid.tileW, grid.imgH);
        } else if (c.hex) {
          // no photo: show the color itself
          const rgb = hexToRgb(c.hex);
          fill(doc, rgb);
          doc.rect(cx, cy, grid.tileW, grid.imgH, 'F');
        } else {
          fill(doc, LIGHT2);
          doc.rect(cx, cy, grid.tileW, grid.imgH, 'F');
          font(doc, F_LIGHT, 6.5, MID);
          centered(doc, 'FOTO EM BREVE', cx + grid.tileW / 2, cy + grid.imgH / 2 + 1, 0.4);
        }
        fill(doc, STEEL); // accent line above the label
        doc.rect(cx, cy + grid.imgH, grid.tileW, 0.6, 'F');
      });
      if (!img && c.hex && isVeryLight(hexToRgb(c.hex))) {
        // light swatch (branco, off white): thin outline so it doesn't vanish
        stroke(doc, LIGHT2);
        doc.setLineWidth(0.3);
        doc.roundedRect(cx, cy, grid.tileW, cardH, RADIUS, RADIUS, 'S');
      }
      const label = c.name.toUpperCase();
      font(doc, F_BOLD, 6.5, NAVY);
      const fs = fitSize(doc, label, grid.tileW - 3, 6.5, 4.5, 0.3);
      centered(doc, label, x + grid.tileW / 2, y + grid.imgH + 0.6 + (LABEL_H - 0.6) / 2 + ptToMm(fs) * 0.36, 0.3);
      x += grid.tileW + GAP;
    }
    y += grid.imgH + LABEL_H + GAP;
  }
}

function sectionHeader(doc: jsPDF, label: string, count: string, y: number) {
  font(doc, F_BOLD, 9, NAVY);
  text(doc, label, M, y, 0.9);
  const lx = M + textWidth(doc, label, 0.9) + 4;
  font(doc, F_BODY, 7, MID);
  const cw = count ? textWidth(doc, count, 0.5) : 0;
  if (count) right(doc, count, PW - M, y, 0.5);
  stroke(doc, LIGHT2);
  doc.setLineWidth(0.3);
  doc.line(lx, y - 1.2, PW - M - cw - (count ? 4 : 0), y - 1.2);
  fill(doc, STEEL);
  doc.rect(M, y + 2, 10, 0.7, 'F');
}

// ---- Product page -----------------------------------------------------------
async function drawProduct(ctx: Ctx, p: CatalogProduct) {
  const { doc, assets, options } = ctx;
  newPage(ctx);

  // Photo (right)
  const heroUrl = p.heroImageUrl ?? p.colors.find((c) => c.imageUrl)?.imageUrl ?? null;
  // inset from the page edges with rounded corners
  const heroX = PANEL_W + 6;
  const heroY = 6;
  const heroW = PW - heroX - 6;
  const heroH = HERO_H - heroY;
  const heroImg = heroUrl ? await ctx.images(heroUrl, heroW, heroH) : null;
  clipRounded(doc, heroX, heroY, heroW, heroH, 6, () => addImageSafe(doc, heroImg, heroX, heroY, heroW, heroH));

  // Navy panel (left)
  fill(doc, NAVY);
  doc.rect(0, 0, PANEL_W, HERO_H, 'F');
  const px = 10;
  const pw = PANEL_W - 2 * px;

  const lw = 48;
  addImageSafe(doc, assets.logoWhite, px, 13, lw, logoH(lw));

  let y = 13 + logoH(lw) + 17;
  if (p.categoryName) {
    font(doc, F_BOLD, 7, TAUPE);
    const cat = p.categoryName.toUpperCase();
    fitSize(doc, cat, pw, 7, 5.5, 0.6);
    text(doc, cat, px, y, 0.6);
    y += 7;
  }

  const t = fitLines(doc, F_BLACK, p.name.toUpperCase(), pw, 4, 28, 13, 0.2);
  color(doc, WHITE);
  const lh = ptToMm(t.size) * 1.08;
  y += ptToMm(t.size) * 0.72;
  t.lines.forEach((l, i) => text(doc, l, px, y + i * lh, 0.2));
  y += (t.lines.length - 1) * lh + 6;

  fill(doc, STEEL);
  doc.rect(px, y, 14, 0.8, 'F');
  y += 9;

  // Info rows: small label + value
  const info: [string, string][] = [];
  if (p.ref) info.push(['REFERÊNCIA', p.ref]);
  const sizes = describeSizes(p.sizes, p.allSizes);
  if (sizes) info.push(['TAMANHOS', sizes]);
  if (p.colors.length > 0) info.push(['CORES', p.colors.length === 1 ? '1 OPÇÃO' : `${p.colors.length} OPÇÕES`]);
  for (const [k, v] of info) {
    font(doc, F_BOLD, 6, TAUPE);
    text(doc, k, px, y, 0.5);
    font(doc, F_BOLD, 11, WHITE);
    fitSize(doc, v, pw, 11, 7);
    text(doc, v, px, y + 5.2);
    y += 12;
  }

  // Prices anchored to the bottom of the panel
  const prices: { label: string; value: number; accent: boolean }[] = [];
  if (options.showRetail && p.retailPrice) prices.push({ label: 'VAREJO', value: p.retailPrice, accent: false });
  if (options.showWholesale && p.wholesalePrice) prices.push({ label: 'ATACADO', value: p.wholesalePrice, accent: true });
  // shrink the boxes a little when the panel is crowded (long names)
  const gapB = 2.5;
  const room = HERO_H - 8 - (y + 1);
  const boxH = prices.length ? Math.max(15, Math.min(19, (room - gapB * (prices.length - 1)) / prices.length)) : 19;
  const by0 = HERO_H - 10 - prices.length * boxH - Math.max(0, prices.length - 1) * gapB;
  let by = Math.max(by0, y + 1);
  for (const pr of prices) {
    if (pr.accent) {
      fill(doc, STEEL);
      doc.roundedRect(px - 3, by, pw + 6, boxH, RADIUS + 1, RADIUS + 1, 'F');
    } else {
      stroke(doc, STEEL);
      doc.setLineWidth(0.4);
      doc.roundedRect(px - 3, by, pw + 6, boxH, RADIUS + 1, RADIUS + 1, 'S');
    }
    font(doc, F_BOLD, 6.5, pr.accent ? WHITE : TAUPE);
    text(doc, pr.label, px, by + boxH * 0.32, 0.7);
    const val = formatBRL(pr.value);
    font(doc, F_BLACK, 20, WHITE);
    fitSize(doc, val, pw, 20, 13);
    text(doc, val, px, by + boxH * 0.79, 0.2);
    by += boxH + gapB;
  }

  // Colors
  const colors = p.colors;
  if (colors.length > 0) {
    const headerY = HERO_H + 11;
    sectionHeader(doc, colors.length > 1 ? 'CORES DISPONÍVEIS' : 'COR DISPONÍVEL', colors.length > 1 ? `${colors.length} CORES` : '', headerY);
    const top = headerY + 7;
    const bottom = FOOTER_Y - 5;
    const first = colors.slice(0, 18);
    await drawColorGrid(ctx, first, top, chooseGrid(first.length, PW - 2 * M, bottom - top, 3));
  }
  footer(ctx);

  // Overflow pages for products with many colors
  let rest = colors.slice(18);
  while (rest.length > 0) {
    const chunk = rest.slice(0, 20);
    rest = rest.slice(20);
    newPage(ctx);
    fill(doc, NAVY);
    doc.rect(0, 0, PW, 26, 'F');
    addImageSafe(doc, assets.logoWhite, M, 8, 36, logoH(36));
    font(doc, F_BLACK, 13, WHITE);
    const nm = p.name.toUpperCase();
    fitSize(doc, nm, PW - 2 * M - 46, 13, 8, 0.3);
    right(doc, nm, PW - M, 15.5, 0.3);
    sectionHeader(doc, 'MAIS CORES', `${chunk.length} CORES`, 38);
    const top2 = 45;
    await drawColorGrid(ctx, chunk, top2, chooseGrid(chunk.length, PW - 2 * M, FOOTER_Y - 5 - top2, 4, 4));
    footer(ctx);
  }
}

function drawFullPageImage(ctx: Ctx, img: PreparedImage) {
  newPage(ctx);
  ctx.doc.addImage(img.data, img.format, 0, 0, PW, PH, undefined, 'FAST');
}

function registerFonts(doc: jsPDF, assets: StaticAssets) {
  const reg = (file: string, b64: string, name: string) => {
    doc.addFileToVFS(file, b64);
    doc.addFont(file, name, 'normal');
  };
  reg('raleway-light.ttf', assets.fonts.light, F_LIGHT);
  reg('raleway-medium.ttf', assets.fonts.body, F_BODY);
  reg('raleway-bold.ttf', assets.fonts.bold, F_BOLD);
  reg('raleway-extrabold.ttf', assets.fonts.black, F_BLACK);
}

export async function renderCatalog(
  products: CatalogProduct[],
  options: CatalogOptions,
  assets: StaticAssets,
  images: ImageProvider,
  onProgress?: (done: number, total: number) => void,
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  registerFonts(doc, assets);
  doc.setProperties({ title: options.title, author: 'Fio de Gala', creator: 'Sistema Fio de Gala' });
  const ctx: Ctx = { doc, images, assets, options, pageNo: 0 };

  if (options.includeCover) await drawCover(ctx, products);
  for (let i = 0; i < products.length; i++) {
    await drawProduct(ctx, products[i]);
    onProgress?.(i + 1, products.length);
  }
  if (options.includeFinalPages) assets.finalPages.forEach((img) => drawFullPageImage(ctx, img));
  return doc;
}
