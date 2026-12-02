export interface CatalogColor {
  name: string;
  imageUrl: string | null;
  /** Swatch used when the color has no photo. */
  hex: string | null;
}

export interface CatalogProduct {
  id: string;
  name: string;
  ref: string | null;
  categoryName: string | null;
  retailPrice: number | null;
  wholesalePrice: number | null;
  heroImageUrl: string | null;
  /** Sizes with stock, already sorted. */
  sizes: string[];
  /** All sizes the product has (in or out of stock), sorted. Used to write "P AO GG". */
  allSizes: string[];
  colors: CatalogColor[];
}

export interface CatalogOptions {
  title: string;
  subtitle: string;
  showRetail: boolean;
  showWholesale: boolean;
  includeCover: boolean;
  includeFinalPages: boolean;
}

export interface PreparedImage {
  data: string | Uint8Array;
  format: 'JPEG' | 'PNG';
}

/**
 * Loads an image already cropped ("cover") to the given box aspect ratio and
 * compressed for print. Returns null when the image can't be loaded.
 */
export type ImageProvider = (url: string, boxWmm: number, boxHmm: number) => Promise<PreparedImage | null>;

export interface StaticAssets {
  fonts: { light: string; body: string; bold: string; black: string }; // base64 Raleway TTFs
  logoNavy: PreparedImage;
  logoWhite: PreparedImage;
  finalPages: PreparedImage[];
}
