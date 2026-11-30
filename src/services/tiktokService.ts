import { supabase } from '@/integrations/supabase/client';

import type { SuggestedMatch } from '@/lib/tiktokSmartMatch';
import type { ComboOrderMovement } from '@/lib/tiktokComboRules';

export interface TikTokConfig {
  id: string;
  shop_id: string | null;
  shop_name: string | null;
  store_id: string | null;
  stock_store_id: string | null;
  sales_store_id: string | null;
  is_active: boolean;
  auto_sync_stock: boolean;
  auto_sync_price: boolean;
  auto_import_orders: boolean;
  default_weight_kg: number;
  default_length_cm: number;
  default_width_cm: number;
  default_height_cm: number;
  default_save_mode: 'LISTING' | 'DRAFT';
  last_sync_at: string | null;
  last_order_sync_at: string | null;
  stock_deduction_enabled_at?: string | null;
}

export interface TikTokSyncLog {
  id: string;
  sync_type: string;
  direction: string;
  status: string;
  items_processed: number;
  items_failed: number;
  message: string | null;
  details?: {
    errors?: string[];
    failed?: Array<{ product_id?: string; error: string }>;
    [key: string]: unknown;
  } | null;
  created_at: string;
}

export interface TikTokProductMapping {
  id: string;
  tiktok_product_id: string;
  tiktok_sku_id: string | null;
  seller_sku: string | null;
  tiktok_title: string | null;
  tiktok_status: string | null;
  tiktok_variant_name?: string | null;
  tiktok_price: number | null;
  tiktok_stock: number | null;
  last_pushed_stock: number | null;
  product_id: string | null;
  variation_id: string | null;
  sync_status: string;
  sync_error: string | null;
  suggested_matches?: SuggestedMatch[] | null;
  match_reason?: string | null;
  last_synced_at: string | null;
  products?: { name: string; price?: number } | null;
  product_variations?: { sku: string | null; price?: number | null } | null;
}

export interface TikTokOrderMapping {
  id: string;
  tiktok_order_id: string;
  order_id: string | null;
  pos_sale_id: string | null;
  buyer_name: string | null;
  items_count: number;
  tiktok_status: string | null;
  local_status: string | null;
  total: number | null;
  stock_deducted: boolean;
  stock_restored: boolean;
  sync_status?: string;
  sync_error?: string | null;
  tiktok_created_at?: string | null;
  stock_deduction_skipped_reason?: string | null;
  needs_stock_check?: boolean;
  stock_movements?: ComboOrderMovement[] | null;
  created_at: string;
}

export interface TikTokMappingSummary {
  total_listings: number;
  total_skus: number;
  matched_skus: number;
  unmatched_skus: number;
  suggested_skus?: number;
  error_skus?: number;
  pending_queue_count: number;
}

export interface TikTokSmartMatchResult {
  auto_linked: number;
  suggested: number;
  unmatched: number;
  newly_linked_ids: string[];
  unmatched_reasons: Record<string, number>;
  summary: TikTokMappingSummary;
}

export interface TikTokPushStockResult {
  processed: number;
  failed: number;
  skipped?: number;
  skipped_non_updatable?: number;
  errors?: string[];
  diff?: { up: number; down: number; zeroed: number; unchanged: number };
  message?: string;
}

export interface TikTokPullBatchResult {
  done: boolean;
  next_page_token: string | null;
  pages_fetched: number;
  listings_count: number;
  processed: number;
  matched: number;
  unmatched: number;
  unmatchedSample: { tiktok_product_id: string; title: string; seller_sku: string | null }[];
  summary: TikTokMappingSummary | null;
}

export interface TikTokPublishResult {
  published: Array<{
    product_id: string;
    product_name: string;
    tiktok_product_id: string;
    tiktok_status?: string;
    category_id: string;
    skus_created: number;
  }>;
  skipped?: Array<{ product_id: string; reason: string; tiktok_product_id?: string }>;
  failed: Array<{ product_id: string; error: string }>;
}

async function callTikTok<T>(action: string, body?: Record<string, unknown>): Promise<T> {
  const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID;
  const url = `https://${projectId}.supabase.co/functions/v1/tiktok-sync?action=${action}`;

  const session = await supabase.auth.getSession();
  const token = session.data.session?.access_token;
  if (!token) throw new Error('Não autenticado');

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify(body || {}),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Erro ${response.status}`);
  return data as T;
}

export interface TikTokAuthStatus {
  has_app_credentials: boolean;
  has_token: boolean;
  seller_name: string | null;
  access_token_expires_at: string | null;
  refresh_token_expires_at: string | null;
  token_created_at: string | null;
  shop_cipher_configured: boolean;
  shop_name: string | null;
  shop_id: string | null;
}

export const tiktokService = {
  authStatus: () => callTikTok<TikTokAuthStatus>('auth-status'),
  authUrl: (serviceId: string) => callTikTok<{ url: string; service_id: string }>('auth-url', { service_id: serviceId }),
  authorize: (authCode: string) =>
    callTikTok<{ authorized: boolean; seller_name: string | null; shop_cipher_configured: boolean; shop_fetch_warning: string | null; shops: { id: string; name: string }[] }>('authorize', { auth_code: authCode }),
  refreshToken: () => callTikTok<{ refreshed: boolean; access_token_expires_at: string | null }>('refresh-token'),
  clearAuth: () => callTikTok<{ cleared: boolean }>('clear-auth'),
  testConnection: () => callTikTok<{ connected: boolean; shops: { id: string; name: string }[] }>('test-connection'),
  getConfig: () => callTikTok<TikTokConfig>('get-config'),
  saveConfig: (config: Partial<TikTokConfig>) => callTikTok<TikTokConfig>('save-config', config as Record<string, unknown>),

  pullProductsBatch: (pageToken?: string, maxPages = 5) =>
    callTikTok<TikTokPullBatchResult>('pull-products', {
      ...(pageToken ? { page_token: pageToken } : {}),
      max_pages: maxPages,
    }),
  pullProducts: async (onProgress?: (info: { pages: number; listings: number; skus: number }) => void) => {
    let pageToken: string | undefined;
    let pages = 0;
    let listings = 0;
    let skus = 0;
    let matched = 0;
    let unmatched = 0;
    let finalSummary: TikTokMappingSummary | null = null;

    for (let batch = 0; batch < 40; batch++) {
      const res = await callTikTok<TikTokPullBatchResult>('pull-products', {
        ...(pageToken ? { page_token: pageToken } : {}),
        max_pages: 5,
      });
      pages += res.pages_fetched;
      listings += res.listings_count;
      skus += res.processed;
      matched += res.matched;
      unmatched += res.unmatched;
      onProgress?.({ pages, listings, skus });
      if (res.summary) finalSummary = res.summary;
      if (res.done || !res.next_page_token) break;
      pageToken = res.next_page_token;
    }

    return {
      listings: finalSummary?.total_listings ?? listings,
      processed: finalSummary?.total_skus ?? skus,
      matched: finalSummary?.matched_skus ?? matched,
      unmatched: finalSummary?.unmatched_skus ?? unmatched,
    };
  },
  publishProducts: (
    productIds: string[],
    overrides?: { save_mode?: 'LISTING' | 'DRAFT'; weight_kg?: number; length_cm?: number; width_cm?: number; height_cm?: number },
  ) => callTikTok<TikTokPublishResult>('publish-products', { product_ids: productIds, ...overrides }),
  publishCombo: (
    comboId: string,
    overrides?: { save_mode?: 'LISTING' | 'DRAFT'; weight_kg?: number; length_cm?: number; width_cm?: number; height_cm?: number },
  ) =>
    callTikTok<{
      skipped: boolean;
      reason?: string;
      combo_id: string;
      combo_name?: string;
      tiktok_product_id: string;
      tiktok_status: string | null;
      skus_created?: number;
    }>('publish-combo', { combo_id: comboId, ...overrides }),
  pushComboStock: (opts?: { combo_id?: string; only_changed?: boolean }) =>
    callTikTok<{ processed: number; failed: number; skipped: number; errors: string[] }>('push-combo-stock', opts || {}),
  linkMapping: (mappingId: string, productId: string, variationId: string | null, fromSuggestion?: boolean) =>
    callTikTok<TikTokProductMapping>('link-mapping', {
      mapping_id: mappingId,
      product_id: productId,
      variation_id: variationId,
      ...(fromSuggestion ? { from_suggestion: true } : {}),
    }),
  dismissSuggestion: (mappingId: string) =>
    callTikTok<TikTokProductMapping>('dismiss-suggestion', { mapping_id: mappingId }),
  smartMatch: () => callTikTok<TikTokSmartMatchResult>('smart-match'),
  unlinkMapping: (mappingId: string) => callTikTok<TikTokProductMapping>('unlink-mapping', { mapping_id: mappingId }),
  getMappingSummary: () => callTikTok<TikTokMappingSummary>('get-mapping-summary'),
  pushStock: (opts?: { only_changed?: boolean; only_errors?: boolean; mapping_ids?: string[] }) =>
    callTikTok<TikTokPushStockResult>('push-stock', opts || {}),
  pullOrders: (sinceHours = 72) =>
    callTikTok<{ processed: number; created: number; updated: number; failed: number; errors?: string[] }>('pull-orders', { sinceHours }),
  retryOrderErrors: (orderIds?: string[]) =>
    callTikTok<{ processed: number; created: number; updated: number; failed: number; errors?: string[] }>(
      'retry-order-errors',
      orderIds?.length ? { order_ids: orderIds } : {},
    ),
  getLogs: () => callTikTok<TikTokSyncLog[]>('get-logs'),
  getProductMappings: () => callTikTok<TikTokProductMapping[]>('get-product-mappings'),
  getOrderMappings: () => callTikTok<TikTokOrderMapping[]>('get-order-mappings'),
};
