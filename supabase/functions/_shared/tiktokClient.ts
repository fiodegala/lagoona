import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { isUpdatableTikTokStatus } from "./tiktokSmartMatch.ts";
import {
  toFiniteNumber,
  parseTikTokTimestamp,
  normalizeTikTokOrderTotal,
  shouldDeductStockForTikTokOrder,
} from "./tiktokOrderRules.ts";
import {
  calculateComboStock,
  expandComboOrderPieceDemands,
  type ComboOrderMovement,
} from "./tiktokComboRules.ts";

export { corsHeaders };

export const TIKTOK_BASE = "https://open-api.tiktokglobalshop.com";
export const TIKTOK_AUTH_BASE = "https://auth.tiktok-shops.com";

export const DEFAULT_STOCK_STORE_ID = "ad756bb1-e8ff-43a7-ac5c-c600ba7bd0e3";
export const DEFAULT_TIKTOK_STORE_ID = "2e77df46-e984-4480-bb0c-a890ed57d7da";

export const STATUS_MAP: Record<string, string> = {
  UNPAID: "pending",
  ON_HOLD: "confirmed",
  AWAITING_SHIPMENT: "confirmed",
  PARTIALLY_SHIPPING: "confirmed",
  AWAITING_COLLECTION: "confirmed",
  IN_TRANSIT: "shipped",
  DELIVERED: "delivered",
  COMPLETED: "delivered",
  CANCELLED: "cancelled",
};

export interface TikTokContext {
  appKey: string;
  appSecret: string;
  accessToken: string;
  shopCipher: string;
  config: any;
  authRow: any;
  tokenRefreshed: boolean;
}

export function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function serviceClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}

export function getAppCredentials() {
  return {
    appKey: (Deno.env.get("TIKTOK_APP_KEY") ?? "").trim(),
    appSecret: (Deno.env.get("TIKTOK_APP_SECRET") ?? "").trim(),
    envShopId: (Deno.env.get("TIKTOK_SHOP_ID") ?? "").trim(),
  };
}

export async function logSync(
  supabase: any,
  sync_type: string,
  direction: string,
  status: string,
  items_processed: number,
  items_failed: number,
  message?: string,
  details?: unknown,
) {
  try {
    await supabase.from("tiktok_sync_logs").insert({
      sync_type,
      direction,
      status,
      items_processed,
      items_failed,
      message: message ?? null,
      details: details ?? null,
    });
  } catch (e) {
    console.error("Failed to write tiktok_sync_logs:", e);
  }
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Computes HMAC-SHA256 hex digest. */
async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** TikTok Shop Partner API v2 request signature (HMAC-SHA256 hex). */
export async function signRequest(
  appSecret: string,
  path: string,
  query: Record<string, string>,
  body: string,
) {
  const keys = Object.keys(query)
    .filter((k) => k !== "sign" && k !== "access_token")
    .sort();
  let base = path;
  for (const k of keys) base += k + query[k];
  base = appSecret + base + (body || "") + appSecret;
  return hmacSha256Hex(appSecret, base);
}

/** Verifies TikTok Shop webhook HMAC-SHA256 signature (Authorization header = HMAC(app_secret, app_key + rawBody)). */
export async function verifyWebhookSignature(rawBody: string, authHeader: string | null): Promise<boolean> {
  const { appKey, appSecret } = getAppCredentials();
  if (!appKey || !appSecret || !authHeader) return false;
  const provided = authHeader.replace(/^Bearer\s+/i, "").trim().toLowerCase();
  if (!provided) return false;
  const expected = await hmacSha256Hex(appSecret, `${appKey}${rawBody}`);
  return safeEqual(provided, expected);
}

export async function getConfig(supabase: any) {
  const { data } = await supabase
    .from("tiktok_integration")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (data) return data;

  const { envShopId } = getAppCredentials();
  const { data: created, error } = await supabase
    .from("tiktok_integration")
    .insert({
      shop_id: envShopId || null,
      store_id: DEFAULT_TIKTOK_STORE_ID,
      stock_store_id: DEFAULT_STOCK_STORE_ID,
      sales_store_id: DEFAULT_TIKTOK_STORE_ID,
      is_active: false,
      auto_sync_stock: false,
      auto_import_orders: false,
      singleton_key: true,
    })
    .select()
    .single();
  if (error) throw error;
  return created;
}

export async function getAuthRow(supabase: any) {
  const { data } = await supabase
    .from("tiktok_auth")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

export async function authRequest(path: string, params: Record<string, string>) {
  const url = `${TIKTOK_AUTH_BASE}${path}?${new URLSearchParams(params).toString()}`;
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let payload: any = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!res.ok || (payload.code !== undefined && payload.code !== 0)) {
    throw new Error(payload.message || `TikTok Auth ${res.status}: ${text.slice(0, 300)}`);
  }
  return payload.data ?? payload;
}

export async function saveTokens(supabase: any, data: any) {
  const now = Date.now();
  const row = {
    access_token: data.access_token,
    refresh_token: data.refresh_token ?? null,
    access_token_expires_at: data.access_token_expire_in
      ? new Date(Number(data.access_token_expire_in) * 1000).toISOString()
      : null,
    refresh_token_expires_at: data.refresh_token_expire_in
      ? new Date(Number(data.refresh_token_expire_in) * 1000).toISOString()
      : null,
    seller_name: data.seller_name ?? null,
    open_id: data.open_id ?? null,
    updated_at: new Date(now).toISOString(),
  };
  const existing = await getAuthRow(supabase);
  if (existing) {
    await supabase.from("tiktok_auth").update(row).eq("id", existing.id);
  } else {
    await supabase.from("tiktok_auth").insert(row);
  }
  return { ...row, id: existing?.id, created_at: existing?.created_at || new Date(now).toISOString() };
}

export async function refreshSellerToken(supabase: any, logEvent = false) {
  const { appKey, appSecret } = getAppCredentials();
  const existing = await getAuthRow(supabase);
  if (!existing?.refresh_token) throw new Error("Sem refresh token. Refaça a autorização.");
  const data = await authRequest("/api/v2/token/refresh", {
    app_key: appKey,
    app_secret: appSecret,
    refresh_token: existing.refresh_token,
    grant_type: "refresh_token",
  });
  const saved = await saveTokens(supabase, data);
  if (logEvent) {
    await logSync(
      supabase,
      "token-refresh",
      "inbound",
      "success",
      1,
      0,
      `Access token renovado automaticamente (expira em ${saved.access_token_expires_at || "—"})`,
    );
  }
  return saved;
}

/** Loads request-scoped TikTok credentials from DB and auto-refreshes token if within 24h of expiry. */
export async function loadTikTokContext(supabase: any): Promise<TikTokContext> {
  const { appKey, appSecret } = getAppCredentials();
  let authRow = await getAuthRow(supabase);
  const config = await getConfig(supabase);
  let tokenRefreshed = false;

  // Auto-refresh when access token expires within 24 hours (or already expired)
  if (
    authRow?.refresh_token &&
    authRow.access_token_expires_at &&
    new Date(authRow.access_token_expires_at).getTime() - Date.now() < 24 * 60 * 60 * 1000
  ) {
    try {
      authRow = await refreshSellerToken(supabase, true);
      tokenRefreshed = true;
    } catch (e) {
      console.error("TikTok auto token refresh failed:", e);
      await logSync(supabase, "token-refresh", "inbound", "error", 0, 1, String((e as Error).message || e));
    }
  }

  const accessToken = (authRow?.access_token || Deno.env.get("TIKTOK_ACCESS_TOKEN") || "").trim();
  const shopCipher = (config?.shop_cipher || Deno.env.get("TIKTOK_SHOP_CIPHER") || "").trim();

  return { appKey, appSecret, accessToken, shopCipher, config, authRow, tokenRefreshed };
}

export async function tiktokRequest(
  ctx: TikTokContext,
  method: "GET" | "POST" | "PUT",
  path: string,
  opts: {
    query?: Record<string, string>;
    body?: unknown;
    withCipher?: boolean;
    supabase?: any;
    retryOnAuth?: boolean;
  } = {},
): Promise<any> {
  const useCipher = opts.withCipher !== false;
  if (useCipher && !ctx.shopCipher) {
    throw new Error("shop_cipher não configurado. Clique em 'Testar conexão' para obter o shop_cipher da loja.");
  }

  const query: Record<string, string> = {
    app_key: ctx.appKey,
    timestamp: String(Math.floor(Date.now() / 1000)),
    ...(useCipher ? { shop_cipher: ctx.shopCipher } : {}),
    ...(opts.query || {}),
  };
  const bodyStr = opts.body !== undefined ? JSON.stringify(opts.body) : "";
  query.sign = await signRequest(ctx.appSecret, path, query, bodyStr);

  const url = `${TIKTOK_BASE}${path}?${new URLSearchParams(query).toString()}`;
  const res = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-tts-access-token": ctx.accessToken,
    },
    body: bodyStr || undefined,
    signal: AbortSignal.timeout(25_000),
  });

  const text = await res.text();
  let payload: any = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }

  if (!res.ok || (payload.code !== undefined && payload.code !== 0)) {
    const errMsg = payload.message || `TikTok API ${res.status}: ${text.slice(0, 300)}`;
    // Retry once if access_token expired and we can refresh
    if (
      opts.supabase &&
      opts.retryOnAuth !== false &&
      ctx.authRow?.refresh_token &&
      /access_token.*expired|invalid.*access_token|105002/i.test(`${payload.code || ""} ${errMsg}`)
    ) {
      const refreshed = await refreshSellerToken(opts.supabase, true);
      ctx.accessToken = refreshed.access_token;
      ctx.authRow = refreshed;
      ctx.tokenRefreshed = true;
      return tiktokRequest(ctx, method, path, { ...opts, retryOnAuth: false });
    }
    throw new Error(errMsg);
  }
  return payload.data ?? payload;
}

/** Uploads an image URL to TikTok Shop via multipart/form-data (body excluded from HMAC signature). */
export async function tiktokUploadImage(
  ctx: TikTokContext,
  imageUrl: string,
  useCase: "MAIN_IMAGE" | "ATTRIBUTE_IMAGE" | "DESCRIPTION_IMAGE" | "SIZE_CHART_IMAGE" = "MAIN_IMAGE",
): Promise<{ uri: string; url: string }> {
  const imgRes = await fetch(imageUrl, { signal: AbortSignal.timeout(20_000) });
  if (!imgRes.ok) throw new Error(`Não foi possível baixar imagem (${imgRes.status}): ${imageUrl}`);
  const contentType = imgRes.headers.get("content-type") || "image/jpeg";
  const bytes = await imgRes.arrayBuffer();
  if (bytes.byteLength === 0) throw new Error(`Imagem vazia: ${imageUrl}`);

  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const form = new FormData();
  form.append("data", new Blob([bytes], { type: contentType }), `product.${ext}`);
  form.append("use_case", useCase);

  const path = "/product/202309/images/upload";
  const query: Record<string, string> = {
    app_key: ctx.appKey,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  // Multipart requests omit request body from TikTok HMAC-SHA256 signature
  query.sign = await signRequest(ctx.appSecret, path, query, "");

  const url = `${TIKTOK_BASE}${path}?${new URLSearchParams(query).toString()}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "x-tts-access-token": ctx.accessToken },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });

  const text = await res.text();
  let payload: any = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!res.ok || (payload.code !== undefined && payload.code !== 0)) {
    throw new Error(`Upload de imagem falhou: ${payload.message || text.slice(0, 200)}`);
  }
  const uri = payload.data?.uri;
  if (!uri) throw new Error("TikTok não retornou URI da imagem enviada.");
  return { uri, url: payload.data?.url || "" };
}

export async function getDefaultWarehouseId(ctx: TikTokContext, supabase?: any): Promise<string | null> {
  try {
    const data = await tiktokRequest(ctx, "GET", "/logistics/202309/warehouses", { supabase });
    const list = data?.warehouses || [];
    const sales = list.find((w: any) => w.type === "SALES_WAREHOUSE" && w.is_default) ||
      list.find((w: any) => w.type === "SALES_WAREHOUSE") ||
      list[0];
    return sales?.id ?? null;
  } catch (e) {
    console.error("Failed to fetch TikTok warehouses:", e);
    return null;
  }
}

/** Fetches configured stock store quantities for a list of (product_id, variation_id) pairs. */
export async function getStoreStockMap(
  supabase: any,
  storeId: string,
  productIds: string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
  if (uniqueIds.length === 0) return map;

  for (let i = 0; i < uniqueIds.length; i += 200) {
    const chunk = uniqueIds.slice(i, i + 200);
    const { data, error } = await supabase
      .from("store_stock")
      .select("product_id, variation_id, quantity")
      .eq("store_id", storeId)
      .in("product_id", chunk);
    if (error) throw error;
    for (const row of data || []) {
      const key = `${row.product_id}:${row.variation_id || ""}`;
      map.set(key, Math.max(0, Number(row.quantity || 0)));
    }
  }
  return map;
}

/** Pushes stock from the configured stock_store_id ONLY for explicitly linked SKUs. */
export async function pushStockForMappings(
  supabase: any,
  ctx: TikTokContext,
  mappings: Array<{
    id: string;
    tiktok_product_id: string;
    tiktok_sku_id: string;
    product_id: string;
    variation_id: string | null;
    last_pushed_stock?: number | null;
    tiktok_status?: string | null;
    tiktok_stock?: number | null;
    seller_sku?: string | null;
  }>,
  opts: { onlyChanged?: boolean; logType?: string; includeNonUpdatable?: boolean } = {},
) {
  const stockStoreId = ctx.config?.stock_store_id || DEFAULT_STOCK_STORE_ID;
  let skippedNonUpdatable = 0;
  const linked = mappings.filter((m) => {
    if (!m.product_id || !m.tiktok_sku_id || m.tiktok_sku_id.trim() === "") return false;
    if (!opts.includeNonUpdatable && !isUpdatableTikTokStatus(m.tiktok_status)) {
      skippedNonUpdatable++;
      return false;
    }
    return true;
  });
  if (linked.length === 0) {
    return {
      processed: 0,
      failed: 0,
      skipped: 0,
      skipped_non_updatable: skippedNonUpdatable,
      errors: [] as string[],
      diff: { up: 0, down: 0, zeroed: 0, unchanged: 0 },
    };
  }

  const { data: storeRow } = await supabase
    .from("stores")
    .select("name")
    .eq("id", stockStoreId)
    .maybeSingle();
  const stockStoreName = storeRow?.name || "loja de estoque";

  const warehouseId = await getDefaultWarehouseId(ctx, supabase);
  const stockMap = await getStoreStockMap(
    supabase,
    stockStoreId,
    linked.map((m) => m.product_id),
  );

  const grouped = new Map<
    string,
    {
      skus: Array<{ id: string; inventory: Array<Record<string, unknown>> }>;
      rows: Array<{ id: string; skuId: string; sellerSku: string | null; before: number | null; qty: number }>;
    }
  >();
  let skipped = 0;

  for (const m of linked) {
    const key = `${m.product_id}:${m.variation_id || ""}`;
    const quantity = stockMap.get(key) ?? 0;
    if (opts.onlyChanged && m.last_pushed_stock !== null && m.last_pushed_stock !== undefined && m.last_pushed_stock === quantity) {
      skipped++;
      continue;
    }
    const entry = grouped.get(m.tiktok_product_id) || { skus: [], rows: [] };
    entry.skus.push({
      id: String(m.tiktok_sku_id),
      inventory: [warehouseId ? { warehouse_id: warehouseId, quantity } : { quantity }],
    });
    entry.rows.push({
      id: m.id,
      skuId: String(m.tiktok_sku_id),
      sellerSku: m.seller_sku ?? null,
      before: m.tiktok_stock ?? null,
      qty: quantity,
    });
    grouped.set(m.tiktok_product_id, entry);
  }

  let processed = 0;
  let failed = 0;
  const errors: string[] = [];
  const diff = { up: 0, down: 0, zeroed: 0, unchanged: 0 };
  const entries = Array.from(grouped.entries());

  // Process in parallel batches of 5 to avoid timeouts while respecting TikTok rate limits
  for (let i = 0; i < entries.length; i += 5) {
    const batch = entries.slice(i, i + 5);
    await Promise.all(
      batch.map(async ([tiktokProductId, entry]) => {
        try {
          const resp = await tiktokRequest(ctx, "POST", `/product/202309/products/${tiktokProductId}/inventory/update`, {
            body: { skus: entry.skus },
            supabase,
          });
          const perSkuErr = new Map<string, string>();
          const respErrors = Array.isArray(resp?.errors) ? resp.errors : [];
          for (const e of respErrors) {
            const sid = String(e?.detail?.sku_id || e?.sku_id || "");
            const emsg = String(e?.message || e?.detail?.extra_errors?.[0]?.message || JSON.stringify(e));
            if (sid) perSkuErr.set(sid, emsg);
          }

          const nowIso = new Date().toISOString();
          for (let j = 0; j < entry.rows.length; j += 25) {
            const chunk = entry.rows.slice(j, j + 25);
            await Promise.all(
              chunk.map(async (r) => {
                const skuErr = perSkuErr.get(r.skuId);
                if (skuErr) {
                  failed++;
                  errors.push(`Produto ${tiktokProductId} SKU ${r.sellerSku || r.skuId}: ${skuErr}`);
                  await supabase
                    .from("tiktok_product_mappings")
                    .update({ sync_status: "error", sync_error: skuErr.slice(0, 500) })
                    .eq("id", r.id);
                } else {
                  processed++;
                  if (r.before !== null) {
                    if (r.qty > r.before) diff.up++;
                    else if (r.qty < r.before) {
                      diff.down++;
                      if (r.qty === 0) diff.zeroed++;
                    } else diff.unchanged++;
                  } else if (r.qty === 0) {
                    diff.zeroed++;
                  }
                  await supabase
                    .from("tiktok_product_mappings")
                    .update({
                      sync_status: "synced",
                      sync_error: null,
                      last_pushed_stock: r.qty,
                      tiktok_stock: r.qty,
                      last_synced_at: nowIso,
                    })
                    .eq("id", r.id);
                }
              }),
            );
          }
        } catch (err) {
          failed += entry.skus.length;
          const msg = String((err as Error)?.message || err);
          errors.push(`Produto ${tiktokProductId}: ${msg}`);
          const ids = entry.rows.map((r) => r.id);
          await supabase
            .from("tiktok_product_mappings")
            .update({ sync_status: "error", sync_error: msg.slice(0, 500) })
            .in("id", ids);
        }
      }),
    );
  }

  if (opts.logType && (processed > 0 || failed > 0)) {
    await logSync(
      supabase,
      opts.logType,
      "outbound",
      failed > 0 ? (processed > 0 ? "partial" : "error") : "success",
      processed,
      failed,
      `${processed} SKU(s) atualizados (${stockStoreName} → TikTok)${failed > 0 ? `, ${failed} falha(s)` : ""}`,
      errors.length ? { errors: errors.slice(0, 20) } : null,
    );
  }

  return { processed, failed, skipped, skipped_non_updatable: skippedNonUpdatable, errors, diff };
}

export interface ComboSkuSyncInput {
  id: string;
  combo_id: string;
  tiktok_product_id: string;
  tiktok_sku_id: string;
  seller_sku: string;
  tiktok_status?: string | null;
  last_pushed_stock?: number | null;
  tiktok_stock?: number | null;
  recipe: Array<{ variacao_id: string; product_id: string; quantidade: number }>;
}

/** Pushes recalculated combo stock (min floor(stock / qty) in stock_store_id) to TikTok Shop. */
export async function pushComboStockForSkus(
  supabase: any,
  ctx: TikTokContext,
  comboSkus: ComboSkuSyncInput[],
  opts: { onlyChanged?: boolean; logType?: string; includeNonUpdatable?: boolean } = {},
) {
  const stockStoreId = ctx.config?.stock_store_id || DEFAULT_STOCK_STORE_ID;
  const valid = comboSkus.filter((cs) => {
    if (!cs.tiktok_product_id || !cs.tiktok_sku_id || !cs.recipe?.length) return false;
    if (!opts.includeNonUpdatable && !isUpdatableTikTokStatus(cs.tiktok_status)) return false;
    return true;
  });
  if (valid.length === 0) {
    return { processed: 0, failed: 0, skipped: 0, errors: [] as string[] };
  }

  const productIds = Array.from(
    new Set(valid.flatMap((cs) => cs.recipe.map((r) => r.product_id)).filter(Boolean)),
  );
  const stockMap = await getStoreStockMap(supabase, stockStoreId, productIds);
  const warehouseId = await getDefaultWarehouseId(ctx, supabase);

  const grouped = new Map<
    string,
    {
      skus: Array<{ id: string; inventory: Array<Record<string, unknown>> }>;
      rows: Array<{ id: string; skuId: string; sellerSku: string; qty: number }>;
    }
  >();
  let skipped = 0;

  for (const cs of valid) {
    const qty = calculateComboStock(
      cs.recipe.map((r) => ({
        quantidade: r.quantidade,
        stock: stockMap.get(`${r.product_id}:${r.variacao_id}`) ?? 0,
      })),
    );
    if (opts.onlyChanged && cs.last_pushed_stock !== null && cs.last_pushed_stock !== undefined && cs.last_pushed_stock === qty) {
      skipped++;
      continue;
    }
    const entry = grouped.get(cs.tiktok_product_id) || { skus: [], rows: [] };
    entry.skus.push({
      id: String(cs.tiktok_sku_id),
      inventory: [warehouseId ? { warehouse_id: warehouseId, quantity: qty } : { quantity: qty }],
    });
    entry.rows.push({
      id: cs.id,
      skuId: String(cs.tiktok_sku_id),
      sellerSku: cs.seller_sku,
      qty,
    });
    grouped.set(cs.tiktok_product_id, entry);
  }

  let processed = 0;
  let failed = 0;
  const errors: string[] = [];
  const entries = Array.from(grouped.entries());

  for (let i = 0; i < entries.length; i += 5) {
    const batch = entries.slice(i, i + 5);
    await Promise.all(
      batch.map(async ([tiktokProductId, entry]) => {
        try {
          const resp = await tiktokRequest(ctx, "POST", `/product/202309/products/${tiktokProductId}/inventory/update`, {
            body: { skus: entry.skus },
            supabase,
          });
          const perSkuErr = new Map<string, string>();
          for (const e of Array.isArray(resp?.errors) ? resp.errors : []) {
            const sid = String(e?.detail?.sku_id || e?.sku_id || "");
            const emsg = String(e?.message || e?.detail?.extra_errors?.[0]?.message || JSON.stringify(e));
            if (sid) perSkuErr.set(sid, emsg);
          }
          const nowIso = new Date().toISOString();
          for (let j = 0; j < entry.rows.length; j += 25) {
            const chunk = entry.rows.slice(j, j + 25);
            await Promise.all(
              chunk.map(async (r) => {
                const skuErr = perSkuErr.get(r.skuId);
                if (skuErr) {
                  failed++;
                  errors.push(`Combo ${tiktokProductId} SKU ${r.sellerSku}: ${skuErr}`);
                  await supabase
                    .from("combo_skus")
                    .update({ sync_status: "error", sync_error: skuErr.slice(0, 500) })
                    .eq("id", r.id);
                } else {
                  processed++;
                  await supabase
                    .from("combo_skus")
                    .update({
                      sync_status: "synced",
                      sync_error: null,
                      last_pushed_stock: r.qty,
                      tiktok_stock: r.qty,
                      last_synced_at: nowIso,
                    })
                    .eq("id", r.id);
                }
              }),
            );
          }
        } catch (err) {
          failed += entry.skus.length;
          const msg = String((err as Error)?.message || err);
          errors.push(`Combo ${tiktokProductId}: ${msg}`);
          await supabase
            .from("combo_skus")
            .update({ sync_status: "error", sync_error: msg.slice(0, 500) })
            .in("id", entry.rows.map((r) => r.id));
        }
      }),
    );
  }

  if (opts.logType && (processed > 0 || failed > 0)) {
    await logSync(
      supabase,
      opts.logType,
      "outbound",
      failed > 0 ? (processed > 0 ? "partial" : "error") : "success",
      processed,
      failed,
      `${processed} SKU(s) de combo atualizados no TikTok${failed > 0 ? `, ${failed} falha(s)` : ""}`,
      errors.length ? { errors: errors.slice(0, 20) } : null,
    );
  }

  return { processed, failed, skipped, errors };
}

/** Deducts or restores stock strictly on the configured stock store. */
async function adjustStoreStock(
  supabase: any,
  storeId: string,
  items: Array<{ product_id: string | null; variation_id: string | null; quantity: number }>,
  direction: "deduct" | "restore",
) {
  for (const item of items) {
    if (!item.product_id || !item.quantity || item.quantity <= 0) continue;
    let q = supabase
      .from("store_stock")
      .select("id, quantity")
      .eq("store_id", storeId)
      .eq("product_id", item.product_id);
    q = item.variation_id ? q.eq("variation_id", item.variation_id) : q.is("variation_id", null);
    const { data: row } = await q.maybeSingle();

    if (row) {
      const nextQty =
        direction === "deduct"
          ? Math.max(0, Number(row.quantity || 0) - item.quantity)
          : Number(row.quantity || 0) + item.quantity;
      await supabase
        .from("store_stock")
        .update({ quantity: nextQty, updated_at: new Date().toISOString() })
        .eq("id", row.id);
    } else if (direction === "restore") {
      await supabase.from("store_stock").insert({
        store_id: storeId,
        product_id: item.product_id,
        variation_id: item.variation_id || null,
        quantity: item.quantity,
      });
    }
  }
}

async function getSystemAdminUserId(supabase: any): Promise<string> {
  const { data } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin")
    .limit(1)
    .maybeSingle();
  if (data?.user_id) return data.user_id;
  const { data: anyRole } = await supabase.from("user_roles").select("user_id").limit(1).maybeSingle();
  if (anyRole?.user_id) return anyRole.user_id;
  throw new Error("Nenhum usuário administrador encontrado para atribuir a venda do TikTok Shop.");
}

export interface UpsertTikTokOrderResult {
  outcome: "created" | "updated" | "unchanged";
  tiktok_order_id: string;
  tiktok_created_at: string;
  tiktok_status: string;
  local_status: string;
  buyer_name: string;
  total: number;
  pos_sale_id: string | null;
  stock_deducted: boolean;
  stock_restored: boolean;
  stock_deduction_skipped_reason: string | null;
  needs_stock_check: boolean;
  stock_movements: ComboOrderMovement[];
  items: Array<{
    name: string;
    sku: string | null;
    quantity: number;
    unit_price: number;
    total: number;
    linked: boolean;
    is_combo?: boolean;
  }>;
}

/**
 * Idempotently imports/updates a TikTok Shop order:
 * - Creates a pos_sales record under config.sales_store_id ('TikTok Shop') when paid/active
 * - Uses payment_method = 'tiktok' (displayed as 'TikTok Shop')
 * - Deducts stock from config.stock_store_id ONLY if order create_time >= config.stock_deduction_enabled_at
 * - Cancels the pos_sales record and restores stock to config.stock_store_id if TikTok cancels a stock-deducted order
 * - Persists sync errors in tiktok_order_mappings so failures are visible in the Pedidos tab
 * - Never duplicates orders (deduplicated by tiktok_order_id UNIQUE)
 */
export async function upsertTikTokOrder(
  supabase: any,
  config: any,
  o: any,
  opts?: { forceCancelReason?: string | null; skipStockSyncTrigger?: boolean },
): Promise<UpsertTikTokOrderResult> {
  const tiktokOrderId = String(o?.id || "").trim();
  if (!tiktokOrderId) throw new Error("Pedido TikTok sem ID.");

  const tiktokStatus = String(o?.status || "UNPAID").toUpperCase();
  const baseLocalStatus = STATUS_MAP[tiktokStatus] || "pending";
  const isForcedCancel = Boolean(opts?.forceCancelReason);
  const localStatus = isForcedCancel ? "cancelled" : baseLocalStatus;
  const isPaidActive = !isForcedCancel && ["confirmed", "shipped", "delivered"].includes(localStatus);
  const isCancelled = localStatus === "cancelled";

  const salesStoreId = config?.sales_store_id || config?.store_id || DEFAULT_TIKTOK_STORE_ID;
  const stockStoreId = config?.stock_store_id || DEFAULT_STOCK_STORE_ID;

  // Group TikTok line_items (TikTok sends 1 line_item per unit) by sku_id / seller_sku
  const groupedMap = new Map<string, any>();
  const rawLineItems = Array.isArray(o?.line_items) ? o.line_items : [];
  for (const li of rawLineItems) {
    const skuId = li?.sku_id ? String(li.sku_id) : "";
    const sellerSku = String(li?.seller_sku || "").trim();
    const key = skuId || sellerSku || String(li?.product_id || li?.product_name || crypto.randomUUID());
    const unitPrice = Math.max(0, toFiniteNumber(li?.sale_price ?? li?.original_price, 0));
    const existingItem = groupedMap.get(key);
    if (existingItem) {
      existingItem.quantity += 1;
      existingItem.total = Number((existingItem.total + unitPrice).toFixed(2));
    } else {
      const variantLabel = li?.sku_name ? ` — ${li.sku_name}` : "";
      groupedMap.set(key, {
        tiktok_sku_id: skuId || null,
        sku: sellerSku || skuId || null,
        name: `${li?.product_name || "Produto TikTok"}${variantLabel}`,
        quantity: 1,
        unit_price: unitPrice,
        total: unitPrice,
        discount_amount: 0,
        is_gift: false,
        is_lagoona: false,
        is_promotional: false,
        image_url: li?.sku_image || null,
        product_id: null as string | null,
        variation_id: null as string | null,
      });
    }
  }

  const items = Array.from(groupedMap.values());

  // Resolve combo SKUs first (unitary recipe deduction), then simple SKUs via tiktok_product_mappings / SKU fallback
  const comboOrderItems: Array<{
    boughtQty: number;
    combo_id: string;
    combo_sku_id: string;
    combo_seller_sku: string;
    product_id: string;
    recipe: Array<{ variacao_id: string; quantidade: number; sku: string | null; label: string }>;
  }> = [];

  const lookupComboSku = async (tiktokSkuId: string | null, sellerSku: string | null) => {
    let comboSku: any = null;
    if (tiktokSkuId) {
      const { data } = await supabase
        .from("combo_skus")
        .select("id, combo_id, seller_sku, size_name, colors_label, combos(id, name, product_id, products(name))")
        .eq("tiktok_sku_id", tiktokSkuId)
        .limit(1)
        .maybeSingle();
      if (data) comboSku = data;
    }
    if (!comboSku && sellerSku) {
      const { data } = await supabase
        .from("combo_skus")
        .select("id, combo_id, seller_sku, size_name, colors_label, combos(id, name, product_id, products(name))")
        .ilike("seller_sku", sellerSku)
        .limit(1)
        .maybeSingle();
      if (data) comboSku = data;
    }
    return comboSku;
  };

  for (const item of items) {
    const comboSku = await lookupComboSku(item.tiktok_sku_id, item.sku);
    if (comboSku?.combos?.product_id) {
      const { data: recipeRows } = await supabase
        .from("combo_sku_itens")
        .select("variacao_id, quantidade, product_variations(id, sku, product_id)")
        .eq("combo_sku_id", comboSku.id);

      const varIds = (recipeRows || []).map((r: any) => r.variacao_id).filter(Boolean);
      const attrLabelByVar = new Map<string, string>();
      if (varIds.length > 0) {
        const { data: pvv } = await supabase
          .from("product_variation_values")
          .select("variation_id, product_attribute_values(value, product_attributes(name))")
          .in("variation_id", varIds);
        const groupedAttrs = new Map<string, { cor?: string; tam?: string }>();
        for (const row of pvv || []) {
          const an = String(row.product_attribute_values?.product_attributes?.name || "").toUpperCase();
          const val = String(row.product_attribute_values?.value || "").trim();
          if (!val) continue;
          const cur = groupedAttrs.get(row.variation_id) || {};
          if (an.startsWith("COR")) cur.cor = val;
          else if (an.startsWith("TAM")) cur.tam = val;
          groupedAttrs.set(row.variation_id, cur);
        }
        for (const [vid, g] of groupedAttrs.entries()) {
          attrLabelByVar.set(vid, [g.cor, g.tam].filter(Boolean).join(" / "));
        }
      }

      const baseProdName = comboSku.combos.products?.name || comboSku.combos.name;
      const recipe = (recipeRows || []).map((r: any) => {
        const attrPart = attrLabelByVar.get(r.variacao_id);
        const label = attrPart ? `${baseProdName} — ${attrPart}` : `${baseProdName} (${r.product_variations?.sku || r.variacao_id.slice(0, 8)})`;
        return {
          variacao_id: r.variacao_id,
          quantidade: Number(r.quantidade || 1),
          sku: r.product_variations?.sku ?? null,
          label,
        };
      });

      item.product_id = comboSku.combos.product_id;
      item.variation_id = null;
      item.is_combo = true;
      item.combo_id = comboSku.combo_id;
      item.combo_sku_id = comboSku.id;
      item.combo_seller_sku = comboSku.seller_sku;
      item.combo_recipe = recipe;

      comboOrderItems.push({
        boughtQty: item.quantity,
        combo_id: comboSku.combo_id,
        combo_sku_id: comboSku.id,
        combo_seller_sku: comboSku.seller_sku,
        product_id: comboSku.combos.product_id,
        recipe,
      });
      continue;
    }

    if (item.tiktok_sku_id) {
      const { data: map } = await supabase
        .from("tiktok_product_mappings")
        .select("product_id, variation_id")
        .eq("tiktok_sku_id", item.tiktok_sku_id)
        .not("product_id", "is", null)
        .limit(1)
        .maybeSingle();
      if (map) {
        item.product_id = map.product_id;
        item.variation_id = map.variation_id;
        continue;
      }
    }
    if (item.sku) {
      const { data: v } = await supabase
        .from("product_variations")
        .select("id, product_id")
        .ilike("sku", item.sku)
        .limit(1)
        .maybeSingle();
      if (v) {
        item.product_id = v.product_id;
        item.variation_id = v.id;
      }
    }
  }

  const subtotal = Number(items.reduce((s, i) => s + toFiniteNumber(i.total, 0), 0).toFixed(2));
  const total = normalizeTikTokOrderTotal(o?.payment?.total_amount, subtotal);
  const discountAmount = Math.max(0, Number((subtotal - total).toFixed(2)));
  const buyerName =
    String(o?.recipient_address?.name || "").trim() ||
    String(o?.buyer_email || "").trim() ||
    "Cliente TikTok Shop";
  const totalQty = items.reduce((s, i) => s + Math.max(1, toFiniteNumber(i.quantity, 1)), 0);
  const createdIso = parseTikTokTimestamp(o?.create_time);
  const stockDecision = shouldDeductStockForTikTokOrder(createdIso, config?.stock_deduction_enabled_at ?? null);

  const { data: existing } = await supabase
    .from("tiktok_order_mappings")
    .select("id, pos_sale_id, order_id, tiktok_status, local_status, stock_deducted, stock_restored, sync_status, sync_error, stock_deduction_skipped_reason, needs_stock_check, stock_movements")
    .eq("tiktok_order_id", tiktokOrderId)
    .maybeSingle();

  const itemSummary = items.map((i) => ({
    name: i.name,
    sku: i.sku,
    quantity: i.quantity,
    unit_price: i.unit_price,
    total: i.total,
    linked: Boolean(i.product_id),
    ...(i.is_combo ? { is_combo: true } : {}),
  }));

  const simpleItems = items.filter((i) => !i.is_combo);

  const deductOrderStock = async (): Promise<{ movements: ComboOrderMovement[]; needsStockCheck: boolean }> => {
    if (simpleItems.length > 0) {
      await adjustStoreStock(supabase, stockStoreId, simpleItems, "deduct");
    }
    const movements: ComboOrderMovement[] = [];
    let needsStockCheck = false;
    const demands = expandComboOrderPieceDemands(comboOrderItems);
    for (const d of demands) {
      const { data: rpcRows, error: rpcErr } = await supabase.rpc("adjust_store_stock_internal", {
        _store_id: stockStoreId,
        _product_id: d.product_id,
        _variation_id: d.variation_id,
        _delta: -d.quantity,
        _allow_negative: true,
        _skip_tiktok_sync: Boolean(opts?.skipStockSyncTrigger),
      });
      if (rpcErr) throw rpcErr;
      const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      const beforeQty = Number(row?.before_qty ?? 0);
      const afterQty = Number(row?.after_qty ?? beforeQty - d.quantity);
      const shortage = afterQty < 0;
      if (shortage) needsStockCheck = true;
      movements.push({
        product_id: d.product_id,
        variation_id: d.variation_id,
        sku: d.sku,
        label: d.label,
        quantity: d.quantity,
        before_qty: beforeQty,
        after_qty: afterQty,
        shortage,
        is_combo: true,
        combo_id: d.combo_id,
        combo_sku_id: d.combo_sku_id,
        combo_seller_sku: d.combo_seller_sku,
      });
    }
    if (movements.length > 0) {
      const summaryText = movements
        .map((m) => `${m.quantity}× ${m.label} (${m.before_qty}→${m.after_qty})`)
        .join("; ");
      await logSync(
        supabase,
        "combo-order-stock",
        "inbound",
        needsStockCheck ? "partial" : "success",
        movements.length,
        0,
        `Baixa de combo pedido #${tiktokOrderId}${needsStockCheck ? " — Conferir estoque" : ""}: ${summaryText}`,
        {
          tiktok_order_id: tiktokOrderId,
          needs_stock_check: needsStockCheck,
          stock_movements: movements,
        },
      );
    }
    return { movements, needsStockCheck };
  };

  const restoreOrderStock = async (recordedMovements: ComboOrderMovement[] | null | undefined) => {
    if (simpleItems.length > 0) {
      await adjustStoreStock(supabase, stockStoreId, simpleItems, "restore");
    }
    const comboMoves = Array.isArray(recordedMovements)
      ? recordedMovements.filter((m) => m && m.is_combo && m.variation_id && m.quantity > 0)
      : [];
    const restoredList: Array<{ label: string; quantity: number; before_qty: number; after_qty: number }> = [];

    if (comboMoves.length > 0) {
      for (const m of comboMoves) {
        const { data: rpcRows, error: rpcErr } = await supabase.rpc("adjust_store_stock_internal", {
          _store_id: stockStoreId,
          _product_id: m.product_id,
          _variation_id: m.variation_id,
          _delta: m.quantity,
          _allow_negative: true,
          _skip_tiktok_sync: Boolean(opts?.skipStockSyncTrigger),
        });
        if (rpcErr) throw rpcErr;
        const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
        restoredList.push({
          label: m.label,
          quantity: m.quantity,
          before_qty: Number(row?.before_qty ?? 0),
          after_qty: Number(row?.after_qty ?? 0),
        });
      }
    } else if (comboOrderItems.length > 0) {
      const demands = expandComboOrderPieceDemands(comboOrderItems);
      for (const d of demands) {
        const { data: rpcRows, error: rpcErr } = await supabase.rpc("adjust_store_stock_internal", {
          _store_id: stockStoreId,
          _product_id: d.product_id,
          _variation_id: d.variation_id,
          _delta: d.quantity,
          _allow_negative: true,
          _skip_tiktok_sync: Boolean(opts?.skipStockSyncTrigger),
        });
        if (rpcErr) throw rpcErr;
        const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
        restoredList.push({
          label: d.label,
          quantity: d.quantity,
          before_qty: Number(row?.before_qty ?? 0),
          after_qty: Number(row?.after_qty ?? 0),
        });
      }
    }

    if (restoredList.length > 0) {
      const summaryText = restoredList
        .map((r) => `+${r.quantity}× ${r.label} (${r.before_qty}→${r.after_qty})`)
        .join("; ");
      await logSync(
        supabase,
        "combo-order-restore",
        "inbound",
        "success",
        restoredList.length,
        0,
        `Devolução de combo pedido #${tiktokOrderId}: ${summaryText}`,
        { tiktok_order_id: tiktokOrderId, restored: restoredList },
      );
    }
  };

  const recordOrderFailure = async (errMsg: string) => {
    const payload = {
      tiktok_order_id: tiktokOrderId,
      pos_sale_id: existing?.pos_sale_id ?? null,
      tiktok_status: tiktokStatus,
      local_status: localStatus,
      total,
      buyer_name: buyerName,
      items_count: totalQty,
      stock_deducted: existing ? !!existing.stock_deducted : false,
      stock_restored: existing ? !!existing.stock_restored : false,
      sync_status: "error",
      sync_error: errMsg.slice(0, 1000),
      tiktok_created_at: createdIso,
      stock_deduction_skipped_reason: stockDecision.reason,
      raw_payload: o,
    };
    await supabase
      .from("tiktok_order_mappings")
      .upsert(payload, { onConflict: "tiktok_order_id", ignoreDuplicates: false });
  };

  const createPosSaleIfMissing = async (): Promise<{
    posSaleId: string;
    createdNow: boolean;
    existingSaleStockDeducted: boolean;
  }> => {
    const { data: existingSale, error: lookupErr } = await supabase
      .from("pos_sales")
      .select("id, payment_details")
      .eq("dedup_hash", `tiktok:${tiktokOrderId}`)
      .maybeSingle();
    if (lookupErr) throw lookupErr;

    if (existingSale?.id) {
      return {
        posSaleId: existingSale.id,
        createdNow: false,
        existingSaleStockDeducted: Boolean(existingSale.payment_details?.stock_deducted),
      };
    }

    const adminUserId = await getSystemAdminUserId(supabase);
    const { data: newSale, error: saleErr } = await supabase
      .from("pos_sales")
      .insert({
        local_id: crypto.randomUUID(),
        user_id: adminUserId,
        seller_id: null,
        store_id: salesStoreId,
        customer_name: buyerName,
        items,
        subtotal: subtotal > 0 ? subtotal : total,
        discount_amount: discountAmount,
        total,
        payment_method: "tiktok",
        payment_details: {
          source: "tiktok_shop",
          channel: "tiktok",
          tiktok_order_id: tiktokOrderId,
          tiktok_status: tiktokStatus,
          tracking_number: o?.tracking_number || null,
          stock_deducted: stockDecision.shouldDeduct,
          ...(stockDecision.reason ? { stock_deduction_skipped_reason: stockDecision.reason } : {}),
        },
        status: "completed",
        sale_type: "varejo",
        notes: `Pedido TikTok Shop #${tiktokOrderId}`,
        dedup_hash: `tiktok:${tiktokOrderId}`,
        created_at: createdIso,
      })
      .select("id")
      .single();
    if (saleErr) throw saleErr;
    return { posSaleId: newSale.id, createdNow: true, existingSaleStockDeducted: false };
  };

  try {
    // Existing order path
    if (existing) {
      let changed =
        existing.tiktok_status !== tiktokStatus ||
        existing.local_status !== localStatus ||
        existing.sync_status === "error" ||
        Boolean(existing.sync_error);
      let posSaleId = existing.pos_sale_id;
      let stockDeducted = !!existing.stock_deducted;
      let stockRestored = !!existing.stock_restored;
      let stockSkippedReason: string | null = existing.stock_deduction_skipped_reason ?? null;
      let needsStockCheck = Boolean(existing.needs_stock_check);
      let stockMovements: ComboOrderMovement[] = Array.isArray(existing.stock_movements) ? existing.stock_movements : [];

      // Transitioned from UNPAID/error -> paid: create pos_sales and deduct stock only if created after activation
      if (isPaidActive && !posSaleId) {
        const { posSaleId: resolvedSaleId, createdNow, existingSaleStockDeducted } = await createPosSaleIfMissing();
        posSaleId = resolvedSaleId;
        changed = true;

        if (!stockDeducted) {
          if (!createdNow && existingSaleStockDeducted) {
            stockDeducted = true;
            stockSkippedReason = null;
          } else if (stockDecision.shouldDeduct) {
            const dedRes = await deductOrderStock();
            stockMovements = dedRes.movements;
            needsStockCheck = dedRes.needsStockCheck;
            stockDeducted = true;
            stockSkippedReason = null;
            if (posSaleId && stockMovements.length > 0) {
              await supabase
                .from("pos_sales")
                .update({
                  payment_details: {
                    source: "tiktok_shop",
                    channel: "tiktok",
                    tiktok_order_id: tiktokOrderId,
                    tiktok_status: tiktokStatus,
                    tracking_number: o?.tracking_number || null,
                    stock_deducted: true,
                    needs_stock_check: needsStockCheck,
                    stock_movements: stockMovements,
                  },
                })
                .eq("id", posSaleId);
            }
          } else {
            stockSkippedReason = stockDecision.reason;
          }
        }
      }

      // Transitioned to CANCELLED: cancel pos_sale and restore stock only if it had been deducted
      if (isCancelled) {
        if (posSaleId) {
          await supabase
            .from("pos_sales")
            .update({
              status: "cancelled",
              cancelled_at: new Date().toISOString(),
              cancel_reason: opts?.forceCancelReason || `Cancelado no TikTok Shop (${o?.cancel_reason || tiktokStatus})`,
            })
            .eq("id", posSaleId)
            .neq("status", "cancelled");
        }
        if (stockDeducted && !stockRestored) {
          await restoreOrderStock(stockMovements);
          stockRestored = true;
          changed = true;
        }
      }

      if (changed) {
        const { error: updErr } = await supabase
          .from("tiktok_order_mappings")
          .update({
            pos_sale_id: posSaleId,
            tiktok_status: tiktokStatus,
            local_status: localStatus,
            total,
            buyer_name: buyerName,
            items_count: totalQty,
            stock_deducted: stockDeducted,
            stock_restored: stockRestored,
            sync_status: "synced",
            sync_error: null,
            tiktok_created_at: createdIso,
            stock_deduction_skipped_reason: stockDeducted ? null : stockSkippedReason,
            needs_stock_check: needsStockCheck,
            stock_movements: stockMovements.length > 0 ? stockMovements : existing.stock_movements ?? null,
            raw_payload: o,
          })
          .eq("id", existing.id);
        if (updErr) throw updErr;
        return {
          outcome: "updated",
          tiktok_order_id: tiktokOrderId,
          tiktok_created_at: createdIso,
          tiktok_status: tiktokStatus,
          local_status: localStatus,
          buyer_name: buyerName,
          total,
          pos_sale_id: posSaleId,
          stock_deducted: stockDeducted,
          stock_restored: stockRestored,
          stock_deduction_skipped_reason: stockDeducted ? null : stockSkippedReason,
          needs_stock_check: needsStockCheck,
          stock_movements: stockMovements,
          items: itemSummary,
        };
      }
      return {
        outcome: "unchanged",
        tiktok_order_id: tiktokOrderId,
        tiktok_created_at: createdIso,
        tiktok_status: tiktokStatus,
        local_status: localStatus,
        buyer_name: buyerName,
        total,
        pos_sale_id: posSaleId,
        stock_deducted: stockDeducted,
        stock_restored: stockRestored,
        stock_deduction_skipped_reason: stockDeducted ? null : stockSkippedReason,
        needs_stock_check: needsStockCheck,
        stock_movements: stockMovements,
        items: itemSummary,
      };
    }

    // Brand-new order path
    let posSaleId: string | null = null;
    let stockDeducted = false;
    let stockSkippedReason: string | null = isPaidActive ? stockDecision.reason : null;
    let needsStockCheck = false;
    let stockMovements: ComboOrderMovement[] = [];

    if (isPaidActive) {
      const { posSaleId: resolvedSaleId, createdNow, existingSaleStockDeducted } = await createPosSaleIfMissing();
      posSaleId = resolvedSaleId;

      if (!createdNow && existingSaleStockDeducted) {
        stockDeducted = true;
        stockSkippedReason = null;
      } else if (stockDecision.shouldDeduct) {
        const dedRes = await deductOrderStock();
        stockMovements = dedRes.movements;
        needsStockCheck = dedRes.needsStockCheck;
        stockDeducted = true;
        stockSkippedReason = null;
        if (posSaleId && stockMovements.length > 0) {
          await supabase
            .from("pos_sales")
            .update({
              payment_details: {
                source: "tiktok_shop",
                channel: "tiktok",
                tiktok_order_id: tiktokOrderId,
                tiktok_status: tiktokStatus,
                tracking_number: o?.tracking_number || null,
                stock_deducted: true,
                needs_stock_check: needsStockCheck,
                stock_movements: stockMovements,
              },
            })
            .eq("id", posSaleId);
        }
      } else {
        stockDeducted = false;
        stockSkippedReason = stockDecision.reason;
      }
    }

    const { error: mapErr } = await supabase.from("tiktok_order_mappings").insert({
      tiktok_order_id: tiktokOrderId,
      pos_sale_id: posSaleId,
      tiktok_status: tiktokStatus,
      local_status: localStatus,
      total,
      buyer_name: buyerName,
      items_count: totalQty,
      stock_deducted: stockDeducted,
      stock_restored: false,
      sync_status: "synced",
      sync_error: null,
      tiktok_created_at: createdIso,
      stock_deduction_skipped_reason: stockDeducted ? null : stockSkippedReason,
      needs_stock_check: needsStockCheck,
      stock_movements: stockMovements.length > 0 ? stockMovements : null,
      raw_payload: o,
    });
    if (mapErr) throw mapErr;

    return {
      outcome: "created",
      tiktok_order_id: tiktokOrderId,
      tiktok_created_at: createdIso,
      tiktok_status: tiktokStatus,
      local_status: localStatus,
      buyer_name: buyerName,
      total,
      pos_sale_id: posSaleId,
      stock_deducted: stockDeducted,
      stock_restored: false,
      stock_deduction_skipped_reason: stockDeducted ? null : stockSkippedReason,
      needs_stock_check: needsStockCheck,
      stock_movements: stockMovements,
      items: itemSummary,
    };
  } catch (err) {
    const errMsg = String((err as any)?.message || err);
    try {
      await recordOrderFailure(errMsg);
    } catch (recErr) {
      console.error("Failed to persist tiktok_order_mappings error state:", recErr);
    }
    throw new Error(errMsg);
  }
}