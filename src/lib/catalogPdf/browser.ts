import { renderCatalog } from './render';
import { loadCatalogProducts, type CatalogSort } from './loadData';
import type { CatalogOptions, ImageProvider, PreparedImage, StaticAssets } from './types';

const ASSET_BASE = '/catalogo-pdf/';
/** Print resolution for product photos. 150 dpi keeps the PDF light for WhatsApp. */
const DPI = 150;
const JPEG_QUALITY = 0.72;

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao carregar ${url}`);
  return new Uint8Array(await res.arrayBuffer());
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

let assetsPromise: Promise<StaticAssets> | null = null;

export function loadStaticAssets(): Promise<StaticAssets> {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const [light, body, bold, black, navy, white, fim1, fim2] = await Promise.all([
        fetchBytes(ASSET_BASE + 'fonts/Raleway-Light.ttf'),
        fetchBytes(ASSET_BASE + 'fonts/Raleway-Medium.ttf'),
        fetchBytes(ASSET_BASE + 'fonts/Raleway-Bold.ttf'),
        fetchBytes(ASSET_BASE + 'fonts/Raleway-ExtraBold.ttf'),
        fetchBytes(ASSET_BASE + 'logo-navy.png'),
        fetchBytes(ASSET_BASE + 'logo-white.png'),
        fetchBytes(ASSET_BASE + 'politica-de-trocas.jpg'),
        fetchBytes(ASSET_BASE + 'atacado-fdg.jpg'),
      ]);
      return {
        fonts: { light: toBase64(light), body: toBase64(body), bold: toBase64(bold), black: toBase64(black) },
        logoNavy: { data: navy, format: 'PNG' },
        logoWhite: { data: white, format: 'PNG' },
        finalPages: [
          { data: fim1, format: 'JPEG' },
          { data: fim2, format: 'JPEG' },
        ],
      } satisfies StaticAssets;
    })().catch((e) => {
      assetsPromise = null;
      throw e;
    });
  }
  return assetsPromise;
}

function loadImageEl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('img'));
    img.src = src;
  });
}

/** Crops the photo to fill the box (anchored at the top, so heads aren't cut) and compresses to JPEG. */
export function createBrowserImageProvider(): ImageProvider {
  const sourceCache = new Map<string, Promise<HTMLImageElement | null>>();
  const outCache = new Map<string, Promise<PreparedImage | null>>();

  const getSource = (url: string) => {
    if (!sourceCache.has(url)) sourceCache.set(url, loadImageEl(url).catch(() => null));
    return sourceCache.get(url)!;
  };

  return (url, boxW, boxH) => {
    const key = `${url}|${boxW.toFixed(1)}|${boxH.toFixed(1)}`;
    if (!outCache.has(key)) {
      outCache.set(
        key,
        (async () => {
          const img = await getSource(url);
          if (!img || !img.naturalWidth) return null;
          const outW = Math.round((boxW / 25.4) * DPI);
          const outH = Math.round((boxH / 25.4) * DPI);
          const boxRatio = outW / outH;
          const srcRatio = img.naturalWidth / img.naturalHeight;
          let sw = img.naturalWidth;
          let sh = img.naturalHeight;
          let sx = 0;
          let sy = 0;
          if (srcRatio > boxRatio) {
            sw = sh * boxRatio;
            sx = (img.naturalWidth - sw) / 2;
          } else {
            sh = sw / boxRatio;
            sy = Math.min((img.naturalHeight - sh) * 0.15, img.naturalHeight - sh); // keep the top (faces)
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.min(outW, Math.round(sw));
          canvas.height = Math.round(canvas.width / boxRatio);
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
          try {
            const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
            return { data: dataUrl, format: 'JPEG' } as PreparedImage;
          } catch {
            return null; // tainted canvas (no CORS)
          }
        })(),
      );
    }
    return outCache.get(key)!;
  };
}

export interface GenerateArgs {
  productIds: string[];
  options: CatalogOptions;
  onlyInStock: boolean;
  sort?: CatalogSort;
  onStatus?: (msg: string, pct: number) => void;
}

export async function generateCatalogPdf({ productIds, options, onlyInStock, sort, onStatus }: GenerateArgs) {
  onStatus?.(sort === 'category' ? 'Buscando produtos, cores e estoque…' : 'Buscando produtos, estoque e ranking de vendas…', 5);
  const [{ products, skippedNoStock }, assets] = await Promise.all([
    loadCatalogProducts(productIds, { onlyInStock, sort }),
    loadStaticAssets(),
  ]);
  if (products.length === 0) {
    return { blob: null as Blob | null, pages: 0, products: 0, skippedNoStock };
  }
  const images = createBrowserImageProvider();
  const doc = await renderCatalog(products, options, assets, images, (done, total) => {
    onStatus?.(`Montando página ${done} de ${total}…`, 10 + Math.round((done / total) * 85));
  });
  onStatus?.('Finalizando PDF…', 98);
  const blob = doc.output('blob');
  return { blob, pages: doc.getNumberOfPages(), products: products.length, skippedNoStock };
}
