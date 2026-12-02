import { jsPDF } from 'jspdf';
import type { CatalogOptions, CatalogProduct, ImageProvider, PreparedImage, StaticAssets } from './types';

// ---- Layout constants (A4, mm) -------------------------------------------
const PW = 210;
const PH = 297;
const M = 8; // outer margin
const FOOTER_H = 12;
const FOOTER_Y = PH - FOOTER_H;

// ---- Palette (taken from the current catalog) ------------------------------
type RGB = [number, number, number];
const CREAM: RGB = [245, 239, 230];
const INK: RGB = [46, 28, 18]; // dark brown titles
const TEXT: RGB = [51, 51, 51];
const LINE: RGB = [201, 187, 165];
const RETAIL_BG: RGB = [232, 220, 200];
const WHOLESALE_BG: RGB = [58, 34, 21];
const LABEL_BG: RGB = [239, 230, 216];
const PLACEHOLDER: RGB = [227, 217, 202];
const NAVY: RGB = [4, 17, 34];
const WHITE: RGB = [255, 255, 255];

const F_TITLE = 'FdgTitle';
const F_BODY = 'FdgBody';
const F_BOLD = 'FdgBodyBold';

export const formatBRL = (v: number) =>
  'R$' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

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

const fill = (doc: jsPDF, c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
const stroke = (doc: jsPDF, c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);
const color = (doc: jsPDF, c: RGB) => doc.setTextColor(c[0], c[1], c[2]);

function textWidth(doc: jsPDF, t: string, cs = 0) {
  return doc.getTextWidth(t) + cs * Math.max(0, t.length - 1);
}

/** Draws text horizontally centered on cx (supports letter spacing). */
function centered(doc: jsPDF, t: string, cx: number, y: number, cs = 0) {
  const w = textWidth(doc, t, cs);
  doc.text(t, cx - w / 2, y, { charSpace: cs, baseline: 'alphabetic' });
}

function addImageSafe(doc: jsPDF, img: PreparedImage | null, x: number, y: number, w: number, h: number) {
  if (!img) {
    fill(doc, PLACEHOLDER);
    doc.rect(x, y, w, h, 'F');
    return;
  }
  doc.addImage(img.data, img.format, x, y, w, h, undefined, 'FAST');
}

function background(doc: jsPDF) {
  fill(doc, CREAM);
  doc.rect(0, 0, PW, PH, 'F');
}

function footer(ctx: Ctx) {
  const { doc } = ctx;
  fill(doc, NAVY);
  doc.rect(0, FOOTER_Y, PW, FOOTER_H, 'F');
  doc.setFont(F_BOLD, 'normal');
  doc.setFontSize(7);
  color(doc, WHITE);
  centered(doc, 'FOTOS REAIS DO PRODUTO   •   QUALIDADE EM CADA DETALHE   •   ATACADO E VAREJO', PW / 2, FOOTER_Y + 7.3, 0.35);
  doc.setFont(F_BODY, 'normal');
  doc.setFontSize(7);
  doc.text(String(ctx.pageNo), PW - M, FOOTER_Y + 7.3, { align: 'right' });
}

function newPage(ctx: Ctx) {
  // jsPDF starts with one blank page: use it for the first page we draw.
  if (ctx.pageNo > 0) ctx.doc.addPage();
  ctx.pageNo += 1;
  background(ctx.doc);
}

/** Fits a title into maxW / maxLines, shrinking the font. Returns lines + size. */
function fitTitle(doc: jsPDF, title: string, maxW: number, maxLines: number, start: number, min: number) {
  doc.setFont(F_TITLE, 'normal');
  for (let size = start; size >= min; size -= 1) {
    doc.setFontSize(size);
    const lines: string[] = doc.splitTextToSize(title, maxW);
    if (lines.length <= maxLines && lines.every((l) => doc.getTextWidth(l) <= maxW)) return { lines, size };
  }
  doc.setFontSize(min);
  return { lines: (doc.splitTextToSize(title, maxW) as string[]).slice(0, maxLines), size: min };
}

const ptToMm = (pt: number) => pt * 0.3528;

// ---- Cover ------------------------------------------------------------------
async function drawCover(ctx: Ctx, products: CatalogProduct[]) {
  const { doc, assets, options } = ctx;
  newPage(ctx);

  const logoW = 120;
  const logoH = logoW * (229 / 807);
  addImageSafe(doc, assets.logoNavy, (PW - logoW) / 2, 30, logoW, logoH);

  doc.setFont(F_BODY, 'normal');
  doc.setFontSize(9);
  color(doc, TEXT);
  centered(doc, 'MODA MASCULINA COM ATITUDE', PW / 2, 30 + logoH + 9, 1.2);

  stroke(doc, LINE);
  doc.setLineWidth(0.3);
  doc.line(40, 30 + logoH + 15, PW - 40, 30 + logoH + 15);

  const t = fitTitle(doc, options.title.toUpperCase(), PW - 2 * 20, 2, 46, 26);
  color(doc, INK);
  let y = 30 + logoH + 15 + ptToMm(t.size) + 6;
  t.lines.forEach((l) => {
    centered(doc, l, PW / 2, y);
    y += ptToMm(t.size) * 1.05;
  });

  if (options.subtitle) {
    doc.setFont(F_BOLD, 'normal');
    doc.setFontSize(11);
    color(doc, TEXT);
    centered(doc, options.subtitle.toUpperCase(), PW / 2, y + 2, 1.5);
    y += 8;
  }

  // Strip of up to 3 product photos
  const heroes = products
    .map((p) => p.heroImageUrl ?? p.colors.find((c) => c.imageUrl)?.imageUrl ?? null)
    .filter((u): u is string => !!u)
    .slice(0, 3);
  const top = Math.max(y + 8, 125);
  const gap = 4;
  const n = Math.max(heroes.length, 1);
  const w = (PW - 2 * 16 - gap * (n - 1)) / n;
  const h = Math.min(FOOTER_Y - 30 - top, w * 1.45);
  for (let i = 0; i < heroes.length; i++) {
    const img = await ctx.images(heroes[i], w, h);
    addImageSafe(doc, img, 16 + i * (w + gap), top, w, h);
  }

  // Badge
  const by = top + h + 8;
  doc.setFont(F_TITLE, 'normal');
  doc.setFontSize(15);
  const badge = 'ATACADO & VAREJO';
  const bw = textWidth(doc, badge, 0.8) + 20;
  fill(doc, WHOLESALE_BG);
  doc.roundedRect((PW - bw) / 2, by, bw, 11, 1.5, 1.5, 'F');
  color(doc, WHITE);
  centered(doc, badge, PW / 2, by + 7.8, 0.8);

  footer(ctx);
}

// ---- Product page -------------------------------------------------------
interface Grid {
  cols: number;
  rows: number;
  tileW: number;
  imgH: number;
}

const LABEL_H = 6.5;
const GAP = 3.5;

/** Picks the grid with the biggest tiles that fits n colors in the area. */
function chooseGrid(n: number, areaW: number, areaH: number, maxRows: number, minCols = 3): Grid {
  let best: Grid | null = null;
  for (const cols of [3, 4, 5, 6].filter((c) => c >= minCols)) {
    const rows = Math.ceil(n / cols);
    if (rows > maxRows) continue;
    const tileW = (areaW - GAP * (cols - 1)) / cols;
    const maxImgH = (areaH - GAP * (rows - 1)) / rows - LABEL_H;
    const imgH = Math.min(maxImgH, tileW * 1.25);
    if (imgH < tileW * 0.85) continue; // too squashed
    if (!best || tileW * imgH > best.tileW * best.imgH) best = { cols, rows, tileW, imgH };
  }
  return best ?? { cols: 6, rows: maxRows, tileW: (areaW - GAP * 5) / 6, imgH: (areaH - GAP * (maxRows - 1)) / maxRows - LABEL_H };
}

async function drawColorGrid(ctx: Ctx, colors: CatalogProduct['colors'], top: number, bottom: number, grid: Grid) {
  const { doc } = ctx;
  const areaW = PW - 2 * M;
  const usedH = grid.rows * (grid.imgH + LABEL_H) + (grid.rows - 1) * GAP;
  let y = top + Math.max(0, (bottom - top - usedH) / 2);
  for (let r = 0; r < grid.rows; r++) {
    const rowItems = colors.slice(r * grid.cols, (r + 1) * grid.cols);
    if (rowItems.length === 0) break;
    const rowW = rowItems.length * grid.tileW + (rowItems.length - 1) * GAP;
    let x = M + (areaW - rowW) / 2; // center incomplete rows
    for (const c of rowItems) {
      const img = c.imageUrl ? await ctx.images(c.imageUrl, grid.tileW, grid.imgH) : null;
      addImageSafe(doc, img, x, y, grid.tileW, grid.imgH);
      fill(doc, LABEL_BG);
      doc.rect(x, y + grid.imgH, grid.tileW, LABEL_H, 'F');
      doc.setFont(F_BOLD, 'normal');
      let fs = 7;
      doc.setFontSize(fs);
      const label = c.name.toUpperCase();
      while (fs > 4.5 && textWidth(doc, label, 0.3) > grid.tileW - 2) {
        fs -= 0.5;
        doc.setFontSize(fs);
      }
      color(doc, INK);
      centered(doc, label, x + grid.tileW / 2, y + grid.imgH + LABEL_H / 2 + ptToMm(fs) * 0.35, 0.3);
      x += grid.tileW + GAP;
    }
    y += grid.imgH + LABEL_H + GAP;
  }
}

function sectionTitle(doc: jsPDF, text: string, y: number) {
  doc.setFont(F_TITLE, 'normal');
  doc.setFontSize(12);
  color(doc, INK);
  const w = textWidth(doc, text, 1.6);
  centered(doc, text, PW / 2, y, 1.6);
  stroke(doc, LINE);
  doc.setLineWidth(0.3);
  const ly = y - 1.3;
  doc.line(M + 6, ly, PW / 2 - w / 2 - 5, ly);
  doc.line(PW / 2 + w / 2 + 5, ly, PW - M - 6, ly);
}

async function drawProduct(ctx: Ctx, p: CatalogProduct) {
  const { doc, assets, options } = ctx;
  newPage(ctx);

  // Hero photo (left half)
  const heroW = 100;
  const heroH = 160;
  const heroUrl = p.heroImageUrl ?? p.colors.find((c) => c.imageUrl)?.imageUrl ?? null;
  addImageSafe(doc, heroUrl ? await ctx.images(heroUrl, heroW, heroH) : null, 0, 0, heroW, heroH);

  // Right column
  const cx0 = heroW + 6;
  const cw = PW - cx0 - M;
  const ccx = cx0 + cw / 2;

  const logoW = 62;
  const logoH = logoW * (229 / 807);
  addImageSafe(doc, assets.logoNavy, ccx - logoW / 2, 11, logoW, logoH);
  doc.setFont(F_BODY, 'normal');
  doc.setFontSize(7);
  color(doc, TEXT);
  centered(doc, 'MODA MASCULINA COM ATITUDE', ccx, 11 + logoH + 5.5, 0.9);
  stroke(doc, LINE);
  doc.setLineWidth(0.3);
  doc.line(cx0 + 2, 11 + logoH + 9, PW - M - 2, 11 + logoH + 9);

  const titleTop = 11 + logoH + 9;
  const t = fitTitle(doc, p.name.toUpperCase(), cw - 2, 3, 32, 16);
  const lh = ptToMm(t.size) * 1.02;
  let y = titleTop + 4 + lh;
  color(doc, INK);
  t.lines.forEach((l) => {
    centered(doc, l, ccx, y);
    y += lh;
  });
  y += 1 - lh + 5;
  doc.line(cx0 + 2, y, PW - M - 2, y);
  y += 8;

  // REF / TAMANHOS / CORES
  const info: [string, string][] = [];
  if (p.ref) info.push(['REF: ', p.ref]);
  const sizes = describeSizes(p.sizes, p.allSizes);
  if (sizes) info.push(['TAMANHOS: ', sizes]);
  if (p.colors.length > 1) info.push(['CORES: ', `${p.colors.length} OPÇÕES`]);
  doc.setFontSize(11);
  for (const [k, v] of info) {
    doc.setFont(F_BODY, 'normal');
    color(doc, TEXT);
    doc.text(k, cx0 + 4, y);
    const kw = doc.getTextWidth(k);
    doc.setFont(F_BOLD, 'normal');
    color(doc, INK);
    const vLines: string[] = doc.splitTextToSize(v, cw - 6 - kw);
    doc.text(vLines[0], cx0 + 4 + kw, y);
    y += 6.2;
  }

  // Price boxes
  y += 2;
  const boxes: { label: string; bg: RGB; fg: RGB }[] = [];
  if (options.showRetail && p.retailPrice) boxes.push({ label: `VAREJO: ${formatBRL(p.retailPrice)}`, bg: RETAIL_BG, fg: INK });
  if (options.showWholesale && p.wholesalePrice) boxes.push({ label: `ATACADO: ${formatBRL(p.wholesalePrice)}`, bg: WHOLESALE_BG, fg: WHITE });
  const boxH = 12.5;
  const maxY = heroH - 4;
  // keep boxes above the hero bottom; if there's room, push them a bit lower for breathing space
  const needed = boxes.length * boxH + (boxes.length - 1) * 3;
  if (y + needed > maxY) y = maxY - needed;
  for (const b of boxes) {
    fill(doc, b.bg);
    doc.roundedRect(cx0 + 2, y, cw - 4, boxH, 1.5, 1.5, 'F');
    doc.setFont(F_TITLE, 'normal');
    let fs = 17;
    doc.setFontSize(fs);
    while (fs > 11 && textWidth(doc, b.label, 0.2) > cw - 10) {
      fs -= 0.5;
      doc.setFontSize(fs);
    }
    color(doc, b.fg);
    centered(doc, b.label, ccx, y + boxH / 2 + ptToMm(fs) * 0.34, 0.2);
    y += boxH + 3;
  }

  // Colors
  const colors = p.colors;
  if (colors.length === 0) {
    footer(ctx);
    return;
  }
  const gridTop = heroH + 14;
  sectionTitle(doc, colors.length > 1 ? 'CORES DISPONÍVEIS' : 'COR DISPONÍVEL', heroH + 8.5);
  const areaW = PW - 2 * M;
  const bottom = FOOTER_Y - 4;
  const perFirst = 18;
  const first = colors.slice(0, perFirst);
  await drawColorGrid(ctx, first, gridTop, bottom, chooseGrid(first.length, areaW, bottom - gridTop, 3));
  footer(ctx);

  // Overflow pages for products with many colors
  let rest = colors.slice(perFirst);
  while (rest.length > 0) {
    const chunk = rest.slice(0, 20);
    rest = rest.slice(20);
    newPage(ctx);
    const lw = 46;
    addImageSafe(doc, assets.logoNavy, (PW - lw) / 2, 9, lw, lw * (229 / 807));
    const tt = fitTitle(doc, p.name.toUpperCase(), PW - 2 * M, 1, 22, 12);
    color(doc, INK);
    centered(doc, tt.lines[0], PW / 2, 9 + lw * (229 / 807) + 11);
    sectionTitle(doc, 'MAIS CORES', 9 + lw * (229 / 807) + 21);
    const top2 = 9 + lw * (229 / 807) + 27;
    await drawColorGrid(ctx, chunk, top2, bottom, chooseGrid(chunk.length, areaW, bottom - top2, 4, 4));
    footer(ctx);
  }
}

function drawFullPageImage(ctx: Ctx, img: PreparedImage) {
  newPage(ctx);
  ctx.doc.addImage(img.data, img.format, 0, 0, PW, PH, undefined, 'FAST');
}

function registerFonts(doc: jsPDF, assets: StaticAssets) {
  doc.addFileToVFS('fdg-title.ttf', assets.fonts.title);
  doc.addFont('fdg-title.ttf', F_TITLE, 'normal');
  doc.addFileToVFS('fdg-body.ttf', assets.fonts.body);
  doc.addFont('fdg-body.ttf', F_BODY, 'normal');
  doc.addFileToVFS('fdg-body-bold.ttf', assets.fonts.bodyBold);
  doc.addFont('fdg-body-bold.ttf', F_BOLD, 'normal');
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
