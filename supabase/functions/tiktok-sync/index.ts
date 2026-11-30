import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import {
  corsHeaders,
  jsonResponse,
  serviceClient,
  getAppCredentials,
  getConfig,
  getAuthRow,
  authRequest,
  saveTokens,
  refreshSellerToken,
  loadTikTokContext,
  tiktokRequest,
  tiktokUploadImage,
  getDefaultWarehouseId,
  getStoreStockMap,
  pushStockForMappings,
  pushComboStockForSkus,
  upsertTikTokOrder,
  logSync,
  safeEqual,
  DEFAULT_STOCK_STORE_ID,
  DEFAULT_TIKTOK_STORE_ID,
  type TikTokContext,
  type ComboSkuSyncInput,
} from "../_shared/tiktokClient.ts";
import {
  buildLocalCatalogIndex,
  matchTikTokSku,
  isUpdatableTikTokStatus,
  extractColorAndSize,
  type LocalVariationEntry,
} from "../_shared/tiktokSmartMatch.ts";
import {
  FDG_TIKTOK_BRAND_ID,
  getSizeChartImageUrl,
  collectProductImageUrls,
  buildSafeDescription,
  buildNormalizedVariationSpecs,
  buildRequiredProductAttributes,
  sanitizeSkuValue,
} from "../_shared/tiktokPublishRules.ts";
import { calculateComboStock } from "../_shared/tiktokComboRules.ts";

/* ---------------------- AUTH HELPERS ---------------------- */

async function requireAdmin(req: Request) {
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return { ok: false as const, error: "Não autenticado" };

  const anon = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } },
  );

  let userId: string | null = null;
  const { data: userData } = await anon.auth.getUser(token);
  if (userData?.user?.id) {
    userId = userData.user.id;
  } else if (typeof (anon.auth as any).getClaims === "function") {
    const { data: claimsData } = await (anon.auth as any).getClaims(token);
    if (claimsData?.claims?.sub) userId = String(claimsData.claims.sub);
  }
  if (!userId) return { ok: false as const, error: "Não autenticado" };

  const admin = serviceClient();
  const { data: allowed } = await admin.rpc("is_admin_or_manager", { _user_id: userId });
  if (!allowed) return { ok: false as const, error: "Sem permissão" };

  return { ok: true as const, userId };
}

async function verifyTriggerToken(supabase: any, req: Request): Promise<boolean> {
  const provided = (req.headers.get("x-tiktok-trigger-token") || "").trim();
  if (!provided) return false;
  const { data } = await supabase
    .from("tiktok_internal_secrets")
    .select("trigger_token")
    .eq("id", 1)
    .maybeSingle();
  if (!data?.trigger_token) return false;
  return safeEqual(provided, String(data.trigger_token));
}

/* ---------------------- AUTHORIZATION ACTIONS ---------------------- */

function authUrl(serviceId: string, state = "fiodegala") {
  const sid = (serviceId || Deno.env.get("TIKTOK_SERVICE_ID") || "").trim();
  if (!sid) {
    throw new Error(
      "Informe o Service ID do app (TikTok Partner Center → Manage Apps → seu app → Service ID).",
    );
  }
  return {
    url: `https://services.tiktokshop.com/open/authorize?service_id=${encodeURIComponent(sid)}&state=${encodeURIComponent(state)}`,
    service_id: sid,
  };
}

async function clearAuth(supabase: any) {
  await supabase.from("tiktok_auth").delete().not("id", "is", null);
  return { cleared: true };
}

async function fetchAuthorizedShops(ctx: TikTokContext, supabase: any): Promise<any[]> {
  const paths = [
    "/authorization/202309/shops",
    "/shop/202309/shops",
    "/seller/202309/shops",
    "/authorization/202312/shops",
    "/shop/202312/shops",
  ];
  let lastError: unknown = null;
  for (const path of paths) {
    try {
      const data = await tiktokRequest(ctx, "GET", path, { withCipher: false, supabase });
      const shops = data?.shops || data?.shop_list || data?.shop_info_list || [];
      if (Array.isArray(shops) && shops.length) return shops;
    } catch (e) {
      lastError = e;
    }
  }
  const msg = String((lastError as Error)?.message || lastError || "");
  if (/access denied|scope|not authorized to access|not contain the required access scope/i.test(msg)) {
    throw new Error(
      "O access token atual não tem permissão para este endpoint. Limpe a autorização e autorize novamente com um novo auth code.",
    );
  }
  throw (lastError as Error) ?? new Error("Não foi possível listar as lojas autorizadas.");
}

async function authorize(supabase: any, authCode: string) {
  const { appKey, appSecret } = getAppCredentials();
  const code = (authCode || "").trim();
  if (!code) throw new Error("Informe o código de autorização.");
  if (/^\d+$/.test(code)) {
    throw new Error(
      "Esse valor é o ID da autorização, não o auth code. Gere o link de autorização, autorize a loja e copie o parâmetro 'code' da URL de retorno.",
    );
  }
  let data: any;
  try {
    data = await authRequest("/api/v2/token/get", {
      app_key: appKey,
      app_secret: appSecret,
      auth_code: code,
      grant_type: "authorized_code",
    });
  } catch (e) {
    const msg = String((e as Error).message || e);
    if (/invalid auth code/i.test(msg)) {
      throw new Error(
        "Auth code inválido ou expirado. Gere o link de autorização novamente e cole o 'code' da URL de retorno.",
      );
    }
    throw e;
  }

  await clearAuth(supabase);
  const saved = await saveTokens(supabase, data);
  const ctx = await loadTikTokContext(supabase);

  let shops: any[] = [];
  let shopError: string | null = null;
  try {
    shops = await fetchAuthorizedShops(ctx, supabase);
  } catch (e) {
    shopError = String((e as Error).message || e);
  }

  if (shops.length) {
    const shop = shops[0];
    const config = await getConfig(supabase);
    await supabase
      .from("tiktok_integration")
      .update({
        shop_cipher: shop.cipher ?? config.shop_cipher,
        shop_id: shop.id ?? config.shop_id,
        shop_name: shop.name ?? config.shop_name,
      })
      .eq("id", config.id);
  }

  await logSync(supabase, "authorize", "inbound", "success", shops.length, 0, "Autorização concluída");
  return {
    authorized: true,
    seller_name: saved.seller_name,
    access_token_expires_at: saved.access_token_expires_at,
    shop_cipher_configured: !!(ctx.shopCipher || shops[0]?.cipher),
    shop_fetch_warning: shopError,
    shops: shops.map((s) => ({ id: s.id, name: s.name, region: s.region })),
  };
}

async function authStatus(supabase: any) {
  const { appKey, appSecret } = getAppCredentials();
  const authRow = await getAuthRow(supabase);
  const config = await getConfig(supabase);
  const envToken = (Deno.env.get("TIKTOK_ACCESS_TOKEN") || "").trim();
  const envCipher = (Deno.env.get("TIKTOK_SHOP_CIPHER") || "").trim();
  return {
    has_app_credentials: !!(appKey && appSecret),
    has_token: !!(authRow?.access_token || envToken),
    seller_name: authRow?.seller_name ?? null,
    access_token_expires_at: authRow?.access_token_expires_at ?? null,
    refresh_token_expires_at: authRow?.refresh_token_expires_at ?? null,
    token_created_at: authRow?.created_at ?? null,
    shop_cipher_configured: !!(config?.shop_cipher || envCipher),
    shop_name: config?.shop_name ?? null,
    shop_id: config?.shop_id ?? null,
  };
}

async function testConnection(supabase: any, ctx: TikTokContext) {
  const shops = await fetchAuthorizedShops(ctx, supabase);
  if (shops.length) {
    const shop = shops[0];
    ctx.shopCipher = shop.cipher || ctx.shopCipher;
    await supabase
      .from("tiktok_integration")
      .update({
        shop_cipher: shop.cipher ?? ctx.config.shop_cipher,
        shop_id: shop.id ?? ctx.config.shop_id,
        shop_name: shop.name ?? ctx.config.shop_name,
      })
      .eq("id", ctx.config.id);
  }
  await logSync(
    supabase,
    "test-connection",
    "inbound",
    "success",
    shops.length,
    0,
    `Conectado a: ${shops.map((s) => s.name).join(", ") || "TikTok Shop"}`,
  );
  return { connected: true, shops };
}

/* ---------------------- PASSO 1: PULL PRODUCTS (PAGINATED & BATCHED) ---------------------- */

async function loadLocalSkuLookup(supabase: any) {
  const variationByKey = new Map<string, { id: string; product_id: string }>();
  const productByKey = new Map<string, { id: string }>();

  // Load all variations in chunks of 1000
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("product_variations")
      .select("id, product_id, sku, barcode")
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    for (const v of rows) {
      if (v.sku && v.sku.trim()) variationByKey.set(v.sku.trim().toUpperCase(), { id: v.id, product_id: v.product_id });
      if (v.barcode && v.barcode.trim()) {
        const bk = v.barcode.trim().toUpperCase();
        if (!variationByKey.has(bk)) variationByKey.set(bk, { id: v.id, product_id: v.product_id });
      }
    }
    if (rows.length < 1000) break;
  }

  // Load all products in chunks of 1000
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("products")
      .select("id, barcode")
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    for (const p of rows) {
      if (p.barcode && p.barcode.trim()) productByKey.set(p.barcode.trim().toUpperCase(), { id: p.id });
    }
    if (rows.length < 1000) break;
  }

  // Load existing manual mappings so re-imports never erase manual links
  const existingManual = new Map<string, { product_id: string; variation_id: string | null; sync_status: string | null }>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("tiktok_product_mappings")
      .select("tiktok_product_id, tiktok_sku_id, product_id, variation_id, sync_status")
      .not("product_id", "is", null)
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    for (const m of rows) {
      existingManual.set(`${m.tiktok_product_id}:${m.tiktok_sku_id || ""}`, {
        product_id: m.product_id,
        variation_id: m.variation_id || null,
        sync_status: m.sync_status || null,
      });
    }
    if (rows.length < 1000) break;
  }

  return { variationByKey, productByKey, existingManual };
}

async function computeMappingSummary(supabase: any) {
  const listingIds = new Set<string>();
  let totalSkus = 0;
  let matchedSkus = 0;
  let unmatchedSkus = 0;
  let suggestedSkus = 0;
  let errorSkus = 0;

  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("tiktok_product_mappings")
      .select("tiktok_product_id, product_id, sync_status")
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    for (const r of rows) {
      listingIds.add(String(r.tiktok_product_id));
      totalSkus++;
      if (r.product_id) {
        matchedSkus++;
        if (r.sync_status === "error") errorSkus++;
      } else {
        unmatchedSkus++;
        if (r.sync_status === "suggested") suggestedSkus++;
      }
    }
    if (rows.length < 1000) break;
  }

  const { count: pendingQueue } = await supabase
    .from("tiktok_stock_sync_queue")
    .select("id", { count: "exact", head: true })
    .is("processed_at", null);

  return {
    total_listings: listingIds.size,
    total_skus: totalSkus,
    matched_skus: matchedSkus,
    unmatched_skus: unmatchedSkus,
    suggested_skus: suggestedSkus,
    error_skus: errorSkus,
    pending_queue_count: pendingQueue || 0,
  };
}

function formatSalesAttributes(salesAttributes: any): string | null {
  if (!Array.isArray(salesAttributes) || salesAttributes.length === 0) return null;
  const parts = salesAttributes
    .map((a: any) => String(a?.value_name || "").trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : null;
}

/** Pulls TikTok catalog via API 202309 in fast paginated batches with in-memory SKU matching. */
async function pullProducts(
  supabase: any,
  ctx: TikTokContext,
  opts: { page_token?: string; max_pages?: number } = {},
) {
  const maxPages = Math.min(Math.max(Number(opts.max_pages) || 5, 1), 15);
  const { variationByKey, productByKey, existingManual } = await loadLocalSkuLookup(supabase);
  const { data: publishedCombos } = await supabase
    .from("combos")
    .select("id, tiktok_product_id")
    .not("tiktok_product_id", "is", null);
  const comboIdByTikTokProductId = new Map<string, string>();
  for (const c of publishedCombos || []) {
    if (c.tiktok_product_id) comboIdByTikTokProductId.set(String(c.tiktok_product_id), c.id);
  }

  let pageToken = (opts.page_token || "").trim();
  let pagesFetched = 0;
  let listingsInBatch = 0;
  let processed = 0;
  let matched = 0;
  const unmatchedSample: { tiktok_product_id: string; title: string; seller_sku: string | null }[] = [];
  const seenTokens = new Set<string>();
  const nowIso = new Date().toISOString();

  while (pagesFetched < maxPages) {
    if (pageToken) {
      if (seenTokens.has(pageToken)) break;
      seenTokens.add(pageToken);
    }

    const query: Record<string, string> = { page_size: "50" };
    if (pageToken) query.page_token = pageToken;

    const data = await tiktokRequest(ctx, "POST", "/product/202309/products/search", {
      query,
      body: { status: "ALL" },
      supabase,
    });

    pagesFetched++;
    const products = Array.isArray(data?.products) ? data.products : [];
    listingsInBatch += products.length;

    const batchRows: Record<string, unknown>[] = [];

    for (const p of products) {
      const tiktokProductId = String(p.id);
      const skus = Array.isArray(p.skus) && p.skus.length > 0 ? p.skus : [{ id: "", seller_sku: null, price: null, inventory: [] }];

      // Keep published combo listings synced in combos/combo_skus instead of polluting simple tiktok_product_mappings
      const linkedComboId = comboIdByTikTokProductId.get(tiktokProductId);
      if (linkedComboId) {
        await supabase
          .from("combos")
          .update({ tiktok_status: p.status || null })
          .eq("id", linkedComboId);
        for (const sku of skus) {
          const sellerSku = (sku.seller_sku || "").trim();
          if (!sellerSku) continue;
          const skuStock = Array.isArray(sku.inventory)
            ? sku.inventory.reduce((s: number, inv: any) => s + Number(inv?.quantity || 0), 0)
            : null;
          await supabase
            .from("combo_skus")
            .update({
              ...(sku.id ? { tiktok_sku_id: String(sku.id) } : {}),
              ...(skuStock !== null ? { tiktok_stock: skuStock } : {}),
              last_synced_at: nowIso,
            })
            .eq("combo_id", linkedComboId)
            .ilike("seller_sku", sellerSku);
        }
        continue;
      }

      for (const sku of skus) {
        processed++;
        const tiktokSkuId = sku.id ? String(sku.id) : "";
        const sellerSku = (sku.seller_sku || "").trim() || null;
        const lookupKey = sellerSku ? sellerSku.toUpperCase() : "";

        let productId: string | null = null;
        let variationId: string | null = null;
        let preservedSyncStatus: string | null = null;
        const isDeleted = String(p.status || "").toUpperCase() === "DELETED";

        // Preserve existing link first so manual/approved links are never overwritten by duplicate SKUs
        if (!isDeleted) {
          const prev = existingManual.get(`${tiktokProductId}:${tiktokSkuId}`);
          if (prev) {
            productId = prev.product_id;
            variationId = prev.variation_id;
            preservedSyncStatus = prev.sync_status;
          }
        }

        if (!productId && lookupKey && !isDeleted) {
          const vMatch = variationByKey.get(lookupKey);
          if (vMatch) {
            productId = vMatch.product_id;
            variationId = vMatch.id;
          } else {
            const pMatch = productByKey.get(lookupKey);
            if (pMatch) productId = pMatch.id;
          }
        }

        if (productId) {
          matched++;
        } else if (unmatchedSample.length < 50) {
          unmatchedSample.push({ tiktok_product_id: tiktokProductId, title: p.title || "", seller_sku: sellerSku });
        }

        const skuPrice = Number(sku.price?.tax_exclusive_price ?? sku.price?.sale_price ?? sku.price?.original_price ?? 0) || null;
        const skuStock = Array.isArray(sku.inventory)
          ? sku.inventory.reduce((s: number, inv: any) => s + Number(inv?.quantity || 0), 0)
          : null;
        const variantName = formatSalesAttributes(sku.sales_attributes);

        batchRows.push({
          tiktok_product_id: tiktokProductId,
          tiktok_sku_id: tiktokSkuId,
          seller_sku: sellerSku,
          tiktok_title: p.title || null,
          tiktok_status: p.status || null,
          ...(variantName ? { tiktok_variant_name: variantName } : {}),
          tiktok_price: skuPrice,
          tiktok_stock: skuStock,
          product_id: productId,
          variation_id: variationId,
          sync_status: productId ? (preservedSyncStatus === "synced" ? "synced" : "linked") : "unmatched",
          last_synced_at: nowIso,
        });
      }
    }

    // Deduplicate batchRows by composite key before upsert
    const deduped = Array.from(
      new Map(batchRows.map((r) => [`${r.tiktok_product_id}:${r.tiktok_sku_id}`, r])).values(),
    );

    for (let i = 0; i < deduped.length; i += 100) {
      const slice = deduped.slice(i, i + 100);
      const { error: upsertErr } = await supabase
        .from("tiktok_product_mappings")
        .upsert(slice, { onConflict: "tiktok_product_id,tiktok_sku_id", ignoreDuplicates: false });
      if (upsertErr) throw new Error(`Erro ao gravar vínculos de produtos: ${upsertErr.message}`);
    }

    const nextToken = (data?.next_page_token || "").trim();
    if (!nextToken || products.length === 0) {
      pageToken = "";
      break;
    }
    pageToken = nextToken;
  }

  const done = !pageToken;
  const summary = done ? await computeMappingSummary(supabase) : null;

  if (done) {
    await supabase
      .from("tiktok_integration")
      .update({ last_sync_at: nowIso })
      .eq("id", ctx.config.id);

    await logSync(
      supabase,
      "pull-products",
      "inbound",
      "success",
      summary!.total_skus,
      0,
      `${summary!.total_listings} anúncios importados · ${summary!.matched_skus} SKUs vinculados · ${summary!.unmatched_skus} sem correspondência`,
      { ...summary, unmatchedSample },
    );
  }

  return {
    done,
    next_page_token: pageToken || null,
    pages_fetched: pagesFetched,
    listings_count: listingsInBatch,
    processed,
    matched,
    unmatched: processed - matched,
    unmatchedSample,
    summary,
  };
}

/* ---------------------- SMART AUTO-MATCHING & PRODUCT INSPECT ---------------------- */

async function inspectProduct(supabase: any, ctx: TikTokContext, tiktokProductId: string) {
  const pid = String(tiktokProductId || "").trim();
  if (!pid) throw new Error("Informe o tiktok_product_id.");
  const detail = await tiktokRequest(ctx, "GET", `/product/202309/products/${pid}`, { supabase });
  const skus = Array.isArray(detail?.skus) ? detail.skus : [];
  const listingStatus = detail?.status ? String(detail.status) : null;

  for (let i = 0; i < skus.length; i += 25) {
    const chunk = skus.slice(i, i + 25);
    await Promise.all(
      chunk.map(async (s: any) => {
        const skuId = s?.id ? String(s.id) : "";
        if (!skuId) return;
        const variantName = formatSalesAttributes(s.sales_attributes);
        const patch: Record<string, unknown> = {};
        if (variantName) patch.tiktok_variant_name = variantName;
        if (listingStatus) patch.tiktok_status = listingStatus;
        if (Object.keys(patch).length > 0) {
          await supabase
            .from("tiktok_product_mappings")
            .update(patch)
            .eq("tiktok_product_id", pid)
            .eq("tiktok_sku_id", skuId);
        }
      }),
    );
  }

  return {
    id: String(detail?.id || pid),
    title: detail?.title || null,
    status: listingStatus,
    category_chains: detail?.category_chains || [],
    brand: detail?.brand || null,
    size_chart: detail?.size_chart || null,
    product_attributes: detail?.product_attributes || [],
    package_weight: detail?.package_weight || null,
    package_dimensions: detail?.package_dimensions || null,
    certifications: detail?.certifications || [],
    main_images_count: Array.isArray(detail?.main_images) ? detail.main_images.length : 0,
    skus: skus.map((s: any) => ({
      id: String(s.id || ""),
      seller_sku: s.seller_sku || null,
      variant_name: formatSalesAttributes(s.sales_attributes),
      sales_attributes: s.sales_attributes || [],
      inventory: s.inventory || [],
    })),
  };
}

async function loadLocalCatalogEntries(supabase: any): Promise<LocalVariationEntry[]> {
  const productsMap = new Map<string, string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("products").select("id, name").range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    for (const p of rows) productsMap.set(p.id, p.name || "");
    if (rows.length < 1000) break;
  }

  const variations: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("product_variations")
      .select("id, product_id, sku, barcode")
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    variations.push(...rows);
    if (rows.length < 1000) break;
  }

  const attrMap = new Map<string, { color: string; size: string }>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("product_variation_values")
      .select("variation_id, product_attribute_values(value, product_attributes(name))")
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    for (const row of rows) {
      const attrName = String(row.product_attribute_values?.product_attributes?.name || "").toUpperCase();
      const val = String(row.product_attribute_values?.value || "").trim();
      if (!val) continue;
      const cur = attrMap.get(row.variation_id) || { color: "", size: "" };
      if (/COR|COLOR/.test(attrName)) cur.color = val;
      else if (/TAM|SIZE/.test(attrName)) cur.size = val;
      attrMap.set(row.variation_id, cur);
    }
    if (rows.length < 1000) break;
  }

  return variations.map((v) => {
    const a = attrMap.get(v.id) || { color: "", size: "" };
    return {
      product_id: v.product_id,
      product_name: productsMap.get(v.product_id) || "",
      variation_id: v.id,
      sku: v.sku || null,
      barcode: v.barcode || null,
      color: a.color,
      size: a.size,
    };
  });
}

async function smartMatchUnlinked(supabase: any, ctx: TikTokContext, enrichVariants = true) {
  const allMappings: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("tiktok_product_mappings")
      .select("id, tiktok_product_id, tiktok_sku_id, seller_sku, tiktok_title, tiktok_status, tiktok_variant_name, product_id, variation_id")
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    allMappings.push(...rows);
    if (rows.length < 1000) break;
  }

  const preferredByListing = new Map<string, Set<string>>();
  for (const m of allMappings) {
    if (m.product_id) {
      const set = preferredByListing.get(m.tiktok_product_id) || new Set<string>();
      set.add(m.product_id);
      preferredByListing.set(m.tiktok_product_id, set);
    }
  }

  const unlinked = allMappings.filter((m) => !m.product_id);

  // Enrich TikTok sales_attributes only for active listings with SKUs that cannot be parsed from seller_sku
  if (enrichVariants && ctx.accessToken && ctx.shopCipher) {
    const listingsNeedingVariants = Array.from(
      new Set(
        unlinked
          .filter(
            (m) =>
              !m.tiktok_variant_name &&
              isUpdatableTikTokStatus(m.tiktok_status) &&
              !extractColorAndSize(m.seller_sku, null),
          )
          .map((m) => String(m.tiktok_product_id)),
      ),
    );
    for (let i = 0; i < listingsNeedingVariants.length; i += 5) {
      const batch = listingsNeedingVariants.slice(i, i + 5);
      await Promise.all(
        batch.map(async (tid) => {
          try {
            const detail = await inspectProduct(supabase, ctx, tid);
            const bySkuId = new Map(detail.skus.map((s: any) => [s.id, s.variant_name]));
            for (const m of unlinked) {
              if (m.tiktok_product_id === tid && m.tiktok_sku_id) {
                const vn = bySkuId.get(String(m.tiktok_sku_id));
                if (vn) m.tiktok_variant_name = vn;
                if (detail.status) m.tiktok_status = detail.status;
              }
            }
          } catch (e) {
            console.error(`Failed to enrich TikTok product ${tid}:`, e);
          }
        }),
      );
    }
  }

  const localEntries = await loadLocalCatalogEntries(supabase);
  const catalog = buildLocalCatalogIndex(localEntries);

  const newlyLinkedIds: string[] = [];
  let suggestedCount = 0;
  let unmatchedCount = 0;
  const reasonCounts: Record<string, number> = {};
  const sampleSuggestions: Array<{ seller_sku: string | null; tiktok_title: string | null; candidates: string[] }> = [];
  const nowIso = new Date().toISOString();

  const dbUpdates: Array<{ id: string; patch: Record<string, unknown> }> = [];

  for (const m of unlinked) {
    const outcome = matchTikTokSku(m, catalog, preferredByListing.get(m.tiktok_product_id));
    if (outcome.kind === "matched") {
      newlyLinkedIds.push(m.id);
      dbUpdates.push({
        id: m.id,
        patch: {
          product_id: outcome.match.product_id,
          variation_id: outcome.match.variation_id,
          sync_status: "linked",
          sync_error: null,
          suggested_matches: null,
          match_reason: outcome.reason,
          last_synced_at: nowIso,
        },
      });
    } else if (outcome.kind === "suggested") {
      suggestedCount++;
      dbUpdates.push({
        id: m.id,
        patch: {
          sync_status: "suggested",
          suggested_matches: outcome.suggestions,
          match_reason: outcome.reason,
        },
      });
      if (sampleSuggestions.length < 25) {
        sampleSuggestions.push({
          seller_sku: m.seller_sku,
          tiktok_title: m.tiktok_title,
          candidates: outcome.suggestions.map((s) => `${s.product_name} (${s.color}/${s.size})`),
        });
      }
    } else {
      unmatchedCount++;
      const bucket = outcome.reason.replace(/\s*\([^)]*\)/g, "").trim();
      reasonCounts[bucket] = (reasonCounts[bucket] || 0) + 1;
      dbUpdates.push({
        id: m.id,
        patch: {
          sync_status: "unmatched",
          suggested_matches: null,
          match_reason: outcome.reason,
        },
      });
    }
  }

  for (let i = 0; i < dbUpdates.length; i += 25) {
    const chunk = dbUpdates.slice(i, i + 25);
    await Promise.all(
      chunk.map(async (u) => {
        const { error } = await supabase.from("tiktok_product_mappings").update(u.patch).eq("id", u.id);
        if (error) throw error;
      }),
    );
  }

  const summary = await computeMappingSummary(supabase);
  await logSync(
    supabase,
    "smart-match",
    "inbound",
    "success",
    newlyLinkedIds.length,
    0,
    `Vínculo inteligente: ${newlyLinkedIds.length} vinculados · ${suggestedCount} sugestões · ${unmatchedCount} sem correspondência`,
    { auto_linked: newlyLinkedIds.length, suggested: suggestedCount, unmatched: unmatchedCount, reasonCounts },
  );

  return {
    auto_linked: newlyLinkedIds.length,
    suggested: suggestedCount,
    unmatched: unmatchedCount,
    newly_linked_ids: newlyLinkedIds,
    unmatched_reasons: reasonCounts,
    sample_suggestions: sampleSuggestions,
    summary,
  };
}

/* ---------------------- ITEM 1: PUBLISH PRODUCTS TO TIKTOK ---------------------- */

interface PublishBatchCache {
  categoryRules: Map<string, any>;
  categoryAttrs: Map<string, any[]>;
  sizeChartUris: Map<string, string>;
}

function createPublishCache(): PublishBatchCache {
  return {
    categoryRules: new Map(),
    categoryAttrs: new Map(),
    sizeChartUris: new Map(),
  };
}

async function loadCategoryMeta(ctx: TikTokContext, supabase: any, categoryId: string, cache: PublishBatchCache) {
  let rules = cache.categoryRules.get(categoryId);
  let attributes = cache.categoryAttrs.get(categoryId);
  if (rules === undefined || attributes === undefined) {
    const [r, a] = await Promise.all([
      tiktokRequest(ctx, "GET", `/product/202309/categories/${categoryId}/rules`, { supabase }).catch(() => null),
      tiktokRequest(ctx, "GET", `/product/202309/categories/${categoryId}/attributes`, { supabase }).catch(() => null),
    ]);
    rules = r || {};
    attributes = Array.isArray(a?.attributes) ? a.attributes : [];
    cache.categoryRules.set(categoryId, rules);
    cache.categoryAttrs.set(categoryId, attributes);
  }
  return { rules, attributes };
}

async function publishSingleProduct(
  supabase: any,
  ctx: TikTokContext,
  productId: string,
  warehouseId: string | null,
  overrides: {
    save_mode?: string;
    weight_kg?: number;
    length_cm?: number;
    width_cm?: number;
    height_cm?: number;
  },
  cache: PublishBatchCache = createPublishCache(),
) {
  // Duplicate guard: never create a second listing for a product already linked to a non-deleted TikTok listing
  const { data: existingLink } = await supabase
    .from("tiktok_product_mappings")
    .select("tiktok_product_id, tiktok_status")
    .eq("product_id", productId)
    .neq("tiktok_status", "DELETED")
    .limit(1)
    .maybeSingle();

  if (existingLink?.tiktok_product_id) {
    return {
      skipped: true as const,
      reason: "already_linked",
      product_id: productId,
      tiktok_product_id: String(existingLink.tiktok_product_id),
      tiktok_status: existingLink.tiktok_status || null,
    };
  }

  const stockStoreId = ctx.config?.stock_store_id || DEFAULT_STOCK_STORE_ID;

  const { data: product, error: prodErr } = await supabase
    .from("products")
    .select("id, name, description, price, image_url, weight_kg, width_cm, height_cm, depth_cm, barcode, metadata, category_id, categories(name)")
    .eq("id", productId)
    .single();
  if (prodErr || !product) throw new Error("Produto não encontrado no sistema.");

  const { data: variations } = await supabase
    .from("product_variations")
    .select("id, sku, barcode, price, image_url, is_active, sort_order")
    .eq("product_id", productId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  const activeVars = variations || [];
  const varIds = activeVars.map((v: any) => v.id);

  // Fetch attributes (Cor, Tamanho, etc.) for active variations
  const attrsByVar = new Map<string, Array<{ attrName: string; value: string }>>();
  if (varIds.length > 0) {
    const { data: pvv } = await supabase
      .from("product_variation_values")
      .select("variation_id, product_attribute_values(value, product_attributes(name))")
      .in("variation_id", varIds);
    for (const row of pvv || []) {
      const attrName = row.product_attribute_values?.product_attributes?.name || "Opção";
      const val = row.product_attribute_values?.value || "";
      if (!val) continue;
      const arr = attrsByVar.get(row.variation_id) || [];
      arr.push({ attrName, value: val });
      attrsByVar.set(row.variation_id, arr);
    }
  }

  // Fetch stock from Online store
  const stockMap = await getStoreStockMap(supabase, stockStoreId, [productId]);

  // Collect unique image URLs (main + gallery_images/images/gallery + variation images, max 9)
  const rawImageUrls = collectProductImageUrls(product, activeVars);
  if (rawImageUrls.length === 0) {
    throw new Error(`Produto "${product.name}" não possui imagem cadastrada.`);
  }

  // Upload main images (up to 9) in parallel batches of 4, tolerating secondary gallery errors if >= 1 succeeds
  const mainCandidates = rawImageUrls.slice(0, 9);
  const mainResults: Array<{ url: string; uri: string | null; err: string | null }> = new Array(mainCandidates.length);
  for (let i = 0; i < mainCandidates.length; i += 4) {
    const slice = mainCandidates.slice(i, i + 4);
    await Promise.all(
      slice.map(async (imgUrl, offset) => {
        try {
          const up = await tiktokUploadImage(ctx, imgUrl, "MAIN_IMAGE");
          mainResults[i + offset] = { url: imgUrl, uri: up.uri, err: null };
        } catch (e) {
          mainResults[i + offset] = { url: imgUrl, uri: null, err: String((e as Error)?.message || e) };
        }
      }),
    );
  }
  const mainImages: Array<{ uri: string }> = [];
  let firstValidMainImageUrl: string | null = null;
  let lastMainUploadError: string | null = null;
  for (const r of mainResults) {
    if (r?.uri) {
      if (!firstValidMainImageUrl) firstValidMainImageUrl = r.url;
      mainImages.push({ uri: r.uri });
    } else if (r?.err) {
      lastMainUploadError = r.err;
    }
  }
  if (mainImages.length === 0) {
    throw new Error(`Falha ao enviar imagens principais de "${product.name}": ${lastMainUploadError || "erro desconhecido"}`);
  }

  // Recommend leaf category via TikTok API 202309
  const safeDesc = buildSafeDescription(product.name, product.description);
  const categoryName = (product as any)?.categories?.name || null;
  const recommendTitle = async (titleCandidate: string) =>
    tiktokRequest(ctx, "POST", "/product/202309/categories/recommend", {
      body: {
        product_title: titleCandidate.slice(0, 255),
        description: safeDesc,
        images: mainImages.slice(0, 1),
      },
      supabase,
    });

  let rec: any;
  try {
    rec = await recommendTitle(String(product.name).trim());
  } catch (recErr) {
    const errMsg = String((recErr as Error)?.message || recErr);
    if (!/does not match any category/i.test(errMsg)) throw recErr;
    const catPrefix = /SAPATO|SNEAKER|TENIS/i.test(`${categoryName || ""} ${product.name}`)
      ? "Tênis Sapato Masculino"
      : categoryName
        ? `${categoryName} Masculino`
        : "Moda Masculina";
    rec = await recommendTitle(`${catPrefix} ${String(product.name).trim()}`);
  }

  const categories = Array.isArray(rec?.categories) ? rec.categories : [];
  const availableLeaf =
    categories.find((c: any) => c.is_leaf && Array.isArray(c.permission_statuses) && c.permission_statuses.includes("AVAILABLE")) ||
    categories.find((c: any) => c.is_leaf) ||
    categories[categories.length - 1];
  const categoryId = String(availableLeaf?.id || rec?.leaf_category_id || "");
  if (!categoryId) {
    throw new Error(`TikTok não retornou categoria recomendada para "${product.name}".`);
  }

  // Load category rules & attributes (cached per category)
  const { rules: categoryRules, attributes: categoryAttributes } = await loadCategoryMeta(ctx, supabase, categoryId, cache);

  // Map official SALES_PROPERTY IDs when available for this category (e.g. Cor=100000, Tamanho=100007)
  const salesPropIdByName = new Map<string, string>();
  for (const attr of categoryAttributes) {
    if (attr?.type !== "SALES_PROPERTY") continue;
    const upper = String(attr.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    if (/^COR|^COLOR/.test(upper)) salesPropIdByName.set("Cor", String(attr.id));
    else if (/^TAMANHO|^SIZE/.test(upper)) salesPropIdByName.set("Tamanho", String(attr.id));
  }

  // Size chart: attach whenever required or supported by category rules
  let sizeChartPayload: { image: { uri: string } } | undefined;
  if (categoryRules?.size_chart?.is_required || categoryRules?.size_chart?.is_supported) {
    const chartUrl = getSizeChartImageUrl(categoryName, product.name);
    let chartUri = cache.sizeChartUris.get(chartUrl);
    if (!chartUri) {
      const upChart = await tiktokUploadImage(ctx, chartUrl, "SIZE_CHART_IMAGE");
      chartUri = upChart.uri;
      cache.sizeChartUris.set(chartUrl, chartUri);
    }
    sizeChartPayload = { image: { uri: chartUri } };
  }

  // Required product attributes for this category
  const requiredProductAttributes = buildRequiredProductAttributes(categoryAttributes);

  // Build normalized SKUs with consistent sales_attributes and 100% consistent ATTRIBUTE_IMAGE URIs
  const skus: Record<string, unknown>[] = [];
  const localVarBySku = new Map<string, { variation_id: string | null; qty: number; variant_name: string | null }>();
  const localVarOrder: Array<{ seller_sku: string; variation_id: string | null; qty: number; variant_name: string | null }> = [];

  if (activeVars.length > 0) {
    const specs = buildNormalizedVariationSpecs(product, activeVars, attrsByVar, firstValidMainImageUrl);

    // Upload unique ATTRIBUTE_IMAGE URLs in parallel batches of 4
    const uploadedAttrCache = new Map<string, string>();
    const needsVariantImages = specs.some((s) => s.imageAxisIndex >= 0);
    if (needsVariantImages) {
      const uniqueAttrUrls = Array.from(
        new Set([firstValidMainImageUrl, ...specs.map((s) => s.variantImageUrl)].filter((u): u is string => Boolean(u))),
      );
      for (let i = 0; i < uniqueAttrUrls.length; i += 4) {
        const slice = uniqueAttrUrls.slice(i, i + 4);
        await Promise.all(
          slice.map(async (imgUrl) => {
            try {
              const up = await tiktokUploadImage(ctx, imgUrl, "ATTRIBUTE_IMAGE");
              uploadedAttrCache.set(imgUrl, up.uri);
            } catch {
              // Fallback handled below
            }
          }),
        );
      }
    }
    const fallbackAttrUri = firstValidMainImageUrl ? uploadedAttrCache.get(firstValidMainImageUrl) || null : null;
    const resolvedAttrUris = needsVariantImages
      ? specs.map((spec) => (spec.variantImageUrl ? uploadedAttrCache.get(spec.variantImageUrl) : null) || fallbackAttrUri)
      : [];
    const attachSkuImages = needsVariantImages && resolvedAttrUris.length === specs.length && resolvedAttrUris.every(Boolean);

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      if (spec.retail_price <= 0) throw new Error(`Variação ${spec.seller_sku} sem preço de varejo válido.`);
      const storeQty = stockMap.get(`${productId}:${spec.variation_id}`) ?? 0;
      const variantLabel = spec.attributes.map((a) => a.value_name).join(" / ") || null;
      const entry = {
        seller_sku: spec.seller_sku,
        variation_id: spec.variation_id,
        qty: storeQty,
        variant_name: variantLabel,
      };
      localVarBySku.set(spec.seller_sku.toUpperCase(), entry);
      localVarOrder.push(entry);

      const salesAttributes = spec.attributes.map((a, attrIdx) => {
        const propId = salesPropIdByName.get(a.name);
        const imgUri = attachSkuImages && attrIdx === spec.imageAxisIndex ? resolvedAttrUris[i] : null;
        return {
          ...(propId ? { id: propId } : {}),
          name: a.name,
          value_name: a.value_name,
          ...(imgUri ? { sku_img: { uri: imgUri } } : {}),
        };
      });

      skus.push({
        seller_sku: spec.seller_sku,
        price: { amount: spec.retail_price.toFixed(2), currency: "BRL" },
        inventory: [warehouseId ? { warehouse_id: warehouseId, quantity: storeQty } : { quantity: storeQty }],
        sales_attributes: salesAttributes,
      });
    }
  } else {
    const sellerSku = sanitizeSkuValue(product.barcode) || `FDG-${product.id.slice(0, 8)}`.toUpperCase();
    const retailPrice = Number(product.price ?? 0);
    if (retailPrice <= 0) throw new Error(`Produto "${product.name}" sem preço de varejo válido.`);
    const storeQty = stockMap.get(`${productId}:`) ?? 0;
    const entry = { seller_sku: sellerSku, variation_id: null, qty: storeQty, variant_name: null };
    localVarBySku.set(sellerSku.toUpperCase(), entry);
    localVarOrder.push(entry);
    skus.push({
      seller_sku: sellerSku,
      price: { amount: retailPrice.toFixed(2), currency: "BRL" },
      inventory: [warehouseId ? { warehouse_id: warehouseId, quantity: storeQty } : { quantity: storeQty }],
      sales_attributes: [],
    });
  }

  const weightKg = Number(product.weight_kg || overrides.weight_kg || ctx.config?.default_weight_kg || 0.3);
  const lengthCm = Math.max(1, Math.round(Number(product.depth_cm || overrides.length_cm || ctx.config?.default_length_cm || 25)));
  const widthCm = Math.max(1, Math.round(Number(product.width_cm || overrides.width_cm || ctx.config?.default_width_cm || 20)));
  const heightCm = Math.max(1, Math.round(Number(product.height_cm || overrides.height_cm || ctx.config?.default_height_cm || 5)));
  const saveMode = (overrides.save_mode || ctx.config?.default_save_mode || "LISTING") === "DRAFT" ? "AS_DRAFT" : "LISTING";

  const baseTitle = String(product.name).trim().slice(0, 255);
  const createPayload: Record<string, unknown> = {
    save_mode: saveMode,
    title: baseTitle,
    description: safeDesc,
    category_id: categoryId,
    brand_id: FDG_TIKTOK_BRAND_ID,
    main_images: mainImages,
    skus,
    ...(sizeChartPayload ? { size_chart: sizeChartPayload } : {}),
    ...(requiredProductAttributes.length > 0 ? { product_attributes: requiredProductAttributes } : {}),
    package_weight: { value: weightKg.toFixed(2), unit: "KILOGRAM" },
    package_dimensions: {
      length: String(lengthCm),
      width: String(widthCm),
      height: String(heightCm),
      unit: "CENTIMETER",
    },
  };

  let created: any;
  try {
    created = await tiktokRequest(ctx, "POST", "/product/202309/products", {
      body: createPayload,
      supabase,
    });
  } catch (firstErr) {
    const errMsg = String((firstErr as Error)?.message || firstErr);
    let retried = false;
    const retryPayload: Record<string, unknown> = { ...createPayload };

    if (/brand/i.test(errMsg) && retryPayload.brand_id) {
      delete retryPayload.brand_id;
      retried = true;
    }
    if (/title.*length|title.*character|title.*short/i.test(errMsg) && baseTitle.length < 30) {
      retryPayload.title = `${baseTitle} Masculino Fio de Gala`.slice(0, 255);
      retried = true;
    }
    if (!retried) throw firstErr;
    created = await tiktokRequest(ctx, "POST", "/product/202309/products", {
      body: retryPayload,
      supabase,
    });
  }

  const tiktokProductId = String(created?.product_id || "");
  if (!tiktokProductId) throw new Error("TikTok não retornou o ID do produto criado.");

  // Check actual listing status on TikTok (PENDING / ACTIVATE / DRAFT)
  let actualStatus = saveMode === "AS_DRAFT" ? "DRAFT" : "PENDING";
  try {
    const detail = await tiktokRequest(ctx, "GET", `/product/202309/products/${tiktokProductId}`, { supabase });
    if (detail?.status) actualStatus = String(detail.status);
  } catch {
    // Keep default status if read-after-write isn't ready yet
  }

  const returnedSkus = Array.isArray(created?.skus) ? created.skus : [];
  const nowIso = new Date().toISOString();
  const rowsToSave = returnedSkus.map((rSku: any, idx: number) => {
    const sellerSku = (rSku.seller_sku || "").trim();
    const localMatch = localVarBySku.get(sellerSku.toUpperCase()) || localVarOrder[idx];
    return {
      tiktok_product_id: tiktokProductId,
      tiktok_sku_id: rSku.id ? String(rSku.id) : "",
      seller_sku: sellerSku || null,
      tiktok_title: product.name,
      tiktok_status: actualStatus,
      ...(localMatch?.variant_name ? { tiktok_variant_name: localMatch.variant_name } : {}),
      tiktok_price: Number(product.price || 0) || null,
      tiktok_stock: localMatch?.qty ?? 0,
      last_pushed_stock: localMatch?.qty ?? 0,
      product_id: productId,
      variation_id: localMatch?.variation_id ?? null,
      sync_status: "linked",
      sync_error: null,
      last_synced_at: nowIso,
    };
  });

  if (rowsToSave.length > 0) {
    const { error: mapErr } = await supabase
      .from("tiktok_product_mappings")
      .upsert(rowsToSave, { onConflict: "tiktok_product_id,tiktok_sku_id", ignoreDuplicates: false });
    if (mapErr) throw new Error(`Produto criado no TikTok (${tiktokProductId}), mas falhou ao salvar vínculo: ${mapErr.message}`);
  }

  return {
    skipped: false as const,
    product_id: productId,
    product_name: product.name,
    tiktok_product_id: tiktokProductId,
    tiktok_status: actualStatus,
    category_id: categoryId,
    skus_created: rowsToSave.length,
  };
}

async function publishProducts(
  supabase: any,
  ctx: TikTokContext,
  productIds: string[],
  overrides: {
    save_mode?: string;
    weight_kg?: number;
    length_cm?: number;
    width_cm?: number;
    height_cm?: number;
  },
) {
  const ids = Array.from(new Set((productIds || []).filter(Boolean)));
  if (ids.length === 0) throw new Error("Selecione ao menos um produto para publicar.");

  const warehouseId = await getDefaultWarehouseId(ctx, supabase);
  const cache = createPublishCache();
  const published: any[] = [];
  const skipped: Array<{ product_id: string; reason: string; tiktok_product_id?: string }> = [];
  const failed: Array<{ product_id: string; error: string }> = [];

  // Process up to 3 products in parallel per wave to maximize throughput without hitting TikTok rate limits
  for (let i = 0; i < ids.length; i += 3) {
    const wave = ids.slice(i, i + 3);
    await Promise.all(
      wave.map(async (pid) => {
        try {
          const res = await publishSingleProduct(supabase, ctx, pid, warehouseId, overrides, cache);
          if (res.skipped) {
            skipped.push({ product_id: pid, reason: res.reason, tiktok_product_id: res.tiktok_product_id });
          } else {
            published.push(res);
          }
        } catch (err) {
          failed.push({ product_id: pid, error: String((err as Error)?.message || err) });
        }
      }),
    );
  }

  const status = failed.length === 0 ? "success" : published.length > 0 ? "partial" : "error";
  await logSync(
    supabase,
    "publish-products",
    "outbound",
    status,
    published.length,
    failed.length,
    `${published.length} produto(s) publicado(s) no TikTok${skipped.length ? `, ${skipped.length} já vinculado(s)` : ""}${failed.length ? `, ${failed.length} falha(s)` : ""}`,
    { published, skipped, failed },
  );

  return { published, skipped, failed };
}

/** Server-side batch publisher for remaining unlinked products (independent of browser tab). */
async function publishUnlinkedBatch(
  supabase: any,
  ctx: TikTokContext,
  opts: {
    batch_size?: number;
    product_ids?: string[];
    exclude_ids?: string[];
    only_with_stock?: boolean;
    skip_without_image?: boolean;
    save_mode?: string;
  } = {},
) {
  const batchSize = Math.min(Math.max(Number(opts.batch_size) || 4, 1), 10);
  const excludeSet = new Set((opts.exclude_ids || []).filter(Boolean));
  const stockStoreId = ctx.config?.stock_store_id || DEFAULT_STOCK_STORE_ID;

  // Load all already-linked product IDs (non-deleted)
  const linkedProductIds = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("tiktok_product_mappings")
      .select("product_id, tiktok_status")
      .not("product_id", "is", null)
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    for (const r of rows) {
      if (r.product_id && String(r.tiktok_status || "").toUpperCase() !== "DELETED") {
        linkedProductIds.add(r.product_id);
      }
    }
    if (rows.length < 1000) break;
  }

  // Load candidate products
  let candidates: any[] = [];
  if (Array.isArray(opts.product_ids) && opts.product_ids.length > 0) {
    const { data } = await supabase
      .from("products")
      .select("id, name, image_url, metadata")
      .in("id", opts.product_ids);
    candidates = data || [];
  } else {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, image_url, metadata")
        .order("name", { ascending: true })
        .range(from, from + 999);
      if (error) throw error;
      const rows = data || [];
      candidates.push(...rows);
      if (rows.length < 1000) break;
    }
  }

  const unlinked = candidates.filter((p) => !linkedProductIds.has(p.id) && !excludeSet.has(p.id));

  // Check which unlinked products have at least one image (product, gallery_images, or variation image)
  const unlinkedIds = unlinked.map((p) => p.id);
  const varImgProductIds = new Set<string>();
  for (let i = 0; i < unlinkedIds.length; i += 200) {
    const slice = unlinkedIds.slice(i, i + 200);
    const { data } = await supabase
      .from("product_variations")
      .select("product_id")
      .in("product_id", slice)
      .eq("is_active", true)
      .not("image_url", "is", null);
    for (const r of data || []) varImgProductIds.add(r.product_id);
  }

  const stockMap = opts.only_with_stock ? await getStoreStockMap(supabase, stockStoreId, unlinkedIds) : null;
  const stockTotalByProduct = new Map<string, number>();
  if (stockMap) {
    for (const [k, qty] of stockMap.entries()) {
      const pid = k.split(":")[0];
      stockTotalByProduct.set(pid, (stockTotalByProduct.get(pid) || 0) + qty);
    }
  }

  const eligible: any[] = [];
  const withoutImage: Array<{ product_id: string; name: string }> = [];

  for (const p of unlinked) {
    const validMainImg = typeof p.image_url === "string" && p.image_url.trim().startsWith("http");
    const hasImg =
      validMainImg ||
      varImgProductIds.has(p.id) ||
      (Array.isArray(p.metadata?.gallery_images) && p.metadata.gallery_images.length > 0) ||
      (Array.isArray(p.metadata?.images) && p.metadata.images.length > 0) ||
      (Array.isArray(p.metadata?.gallery) && p.metadata.gallery.length > 0);
    if (!hasImg) {
      withoutImage.push({ product_id: p.id, name: p.name });
      if (opts.skip_without_image !== false) continue;
    }
    if (opts.only_with_stock && (stockTotalByProduct.get(p.id) || 0) <= 0) continue;
    eligible.push(p);
  }

  const batch = eligible.slice(0, batchSize);
  if (batch.length === 0) {
    return {
      published: [],
      skipped: [],
      failed: [],
      remaining_eligible: 0,
      without_image_count: withoutImage.length,
      without_image: withoutImage,
    };
  }

  const res = await publishProducts(
    supabase,
    ctx,
    batch.map((p) => p.id),
    { save_mode: opts.save_mode || ctx.config?.default_save_mode || "LISTING" },
  );

  return {
    ...res,
    remaining_eligible: Math.max(0, eligible.length - batch.length),
    without_image_count: withoutImage.length,
  };
}

/* ---------------------- COMBOS: PUBLISH & STOCK SYNC ---------------------- */

async function loadPublishedComboSkus(
  supabase: any,
  opts: { comboId?: string; variationIds?: string[] } = {},
): Promise<ComboSkuSyncInput[]> {
  let targetComboSkuIds: string[] | null = null;

  if (Array.isArray(opts.variationIds) && opts.variationIds.length > 0) {
    const found = new Set<string>();
    for (let i = 0; i < opts.variationIds.length; i += 200) {
      const chunk = opts.variationIds.slice(i, i + 200);
      const { data, error } = await supabase
        .from("combo_sku_itens")
        .select("combo_sku_id")
        .in("variacao_id", chunk);
      if (error) throw error;
      for (const r of data || []) found.add(r.combo_sku_id);
    }
    if (found.size === 0) return [];
    targetComboSkuIds = Array.from(found);
  }

  const skuRows: any[] = [];
  if (targetComboSkuIds) {
    for (let i = 0; i < targetComboSkuIds.length; i += 200) {
      const chunk = targetComboSkuIds.slice(i, i + 200);
      const { data, error } = await supabase
        .from("combo_skus")
        .select("id, combo_id, seller_sku, tiktok_sku_id, last_pushed_stock, tiktok_stock, is_active, combos!inner(id, product_id, tiktok_product_id, tiktok_status, is_active)")
        .in("id", chunk)
        .eq("is_active", true)
        .not("tiktok_sku_id", "is", null)
        .neq("tiktok_sku_id", "");
      if (error) throw error;
      skuRows.push(...(data || []));
    }
  } else {
    for (let from = 0; ; from += 1000) {
      let q = supabase
        .from("combo_skus")
        .select("id, combo_id, seller_sku, tiktok_sku_id, last_pushed_stock, tiktok_stock, is_active, combos!inner(id, product_id, tiktok_product_id, tiktok_status, is_active)")
        .eq("is_active", true)
        .not("tiktok_sku_id", "is", null)
        .neq("tiktok_sku_id", "")
        .range(from, from + 999);
      if (opts.comboId) q = q.eq("combo_id", opts.comboId);
      const { data, error } = await q;
      if (error) throw error;
      const rows = data || [];
      skuRows.push(...rows);
      if (rows.length < 1000) break;
    }
  }

  const activePublished = skuRows.filter(
    (r) => r.combos?.is_active && r.combos?.tiktok_product_id && String(r.combos.tiktok_product_id).trim() !== "",
  );
  if (activePublished.length === 0) return [];

  const recipeBySkuId = new Map<string, Array<{ variacao_id: string; product_id: string; quantidade: number }>>();
  const ids = activePublished.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const { data, error } = await supabase
      .from("combo_sku_itens")
      .select("combo_sku_id, variacao_id, quantidade")
      .in("combo_sku_id", chunk);
    if (error) throw error;
    for (const r of data || []) {
      const arr = recipeBySkuId.get(r.combo_sku_id) || [];
      arr.push({ variacao_id: r.variacao_id, product_id: "", quantidade: Number(r.quantidade || 1) });
      recipeBySkuId.set(r.combo_sku_id, arr);
    }
  }

  return activePublished.map((r) => {
    const prodId = String(r.combos.product_id);
    const recipe = (recipeBySkuId.get(r.id) || []).map((item) => ({ ...item, product_id: prodId }));
    return {
      id: r.id,
      combo_id: r.combo_id,
      tiktok_product_id: String(r.combos.tiktok_product_id),
      tiktok_sku_id: String(r.tiktok_sku_id),
      seller_sku: String(r.seller_sku),
      tiktok_status: r.combos.tiktok_status || null,
      last_pushed_stock: r.last_pushed_stock,
      tiktok_stock: r.tiktok_stock,
      recipe,
    };
  });
}

async function pushComboStock(
  supabase: any,
  ctx: TikTokContext,
  opts: { comboId?: string; onlyChanged?: boolean; logType?: string } = {},
) {
  const comboSkus = await loadPublishedComboSkus(supabase, { comboId: opts.comboId });
  if (comboSkus.length === 0) {
    return { processed: 0, failed: 0, skipped: 0, errors: [] };
  }
  return pushComboStockForSkus(supabase, ctx, comboSkus, {
    onlyChanged: Boolean(opts.onlyChanged),
    logType: opts.logType || (opts.onlyChanged ? "combo-stock-reconcile" : "push-combo-stock"),
  });
}

async function publishSingleCombo(
  supabase: any,
  ctx: TikTokContext,
  comboId: string,
  overrides: {
    save_mode?: string;
    weight_kg?: number;
    length_cm?: number;
    width_cm?: number;
    height_cm?: number;
  } = {},
) {
  const { data: combo, error: comboErr } = await supabase
    .from("combos")
    .select("*")
    .eq("id", comboId)
    .single();
  if (comboErr || !combo) throw new Error("Combo não encontrado.");

  if (combo.tiktok_product_id && String(combo.tiktok_status || "").toUpperCase() !== "DELETED") {
    return {
      skipped: true as const,
      reason: "already_published",
      combo_id: comboId,
      tiktok_product_id: String(combo.tiktok_product_id),
      tiktok_status: combo.tiktok_status || null,
    };
  }

  const { data: product, error: prodErr } = await supabase
    .from("products")
    .select("id, name, description, price, image_url, weight_kg, width_cm, height_cm, depth_cm, metadata, category_id, categories(name)")
    .eq("id", combo.product_id)
    .single();
  if (prodErr || !product) throw new Error("Produto base do combo não encontrado.");

  // Load all active combo SKUs (paginated so > 1000 never truncates)
  const activeComboSkus: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("combo_skus")
      .select("id, seller_sku, size_name, colors_label, price, image_url, is_active")
      .eq("combo_id", comboId)
      .eq("is_active", true)
      .order("size_name", { ascending: true })
      .order("colors_label", { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    activeComboSkus.push(...rows);
    if (rows.length < 1000) break;
  }

  if (activeComboSkus.length === 0) {
    throw new Error("Nenhuma opção ativa neste combo. Marque ao menos uma combinação antes de publicar.");
  }
  if (activeComboSkus.length > 300) {
    throw new Error(
      `Este combo tem ${activeComboSkus.length} opções ativas, mas o TikTok Shop aceita no máximo 300 SKUs por anúncio. Desmarque combinações ou reduza as cores selecionadas até ficar em até 300 SKUs antes de publicar.`,
    );
  }

  // Load recipe items for all active combo SKUs
  const recipeBySkuId = new Map<string, Array<{ variacao_id: string; quantidade: number }>>();
  const skuIds = activeComboSkus.map((s) => s.id);
  for (let i = 0; i < skuIds.length; i += 200) {
    const chunk = skuIds.slice(i, i + 200);
    const { data, error } = await supabase
      .from("combo_sku_itens")
      .select("combo_sku_id, variacao_id, quantidade")
      .in("combo_sku_id", chunk);
    if (error) throw error;
    for (const r of data || []) {
      const arr = recipeBySkuId.get(r.combo_sku_id) || [];
      arr.push({ variacao_id: r.variacao_id, quantidade: Number(r.quantidade || 1) });
      recipeBySkuId.set(r.combo_sku_id, arr);
    }
  }

  // Load active variations for image fallback & Bernardo Sayão stock
  const { data: baseVars } = await supabase
    .from("product_variations")
    .select("id, image_url")
    .eq("product_id", combo.product_id)
    .eq("is_active", true);

  const stockStoreId = ctx.config?.stock_store_id || DEFAULT_STOCK_STORE_ID;
  const stockMap = await getStoreStockMap(supabase, stockStoreId, [combo.product_id]);
  const warehouseId = await getDefaultWarehouseId(ctx, supabase);
  const cache = createPublishCache();

  // Collect and upload main images (up to 9)
  const rawImageUrls = collectProductImageUrls(product, baseVars || []);
  if (rawImageUrls.length === 0) {
    throw new Error(`Produto base "${product.name}" não possui imagem cadastrada.`);
  }
  const mainCandidates = rawImageUrls.slice(0, 9);
  const mainResults: Array<{ url: string; uri: string | null; err: string | null }> = new Array(mainCandidates.length);
  for (let i = 0; i < mainCandidates.length; i += 4) {
    const slice = mainCandidates.slice(i, i + 4);
    await Promise.all(
      slice.map(async (imgUrl, offset) => {
        try {
          const up = await tiktokUploadImage(ctx, imgUrl, "MAIN_IMAGE");
          mainResults[i + offset] = { url: imgUrl, uri: up.uri, err: null };
        } catch (e) {
          mainResults[i + offset] = { url: imgUrl, uri: null, err: String((e as Error)?.message || e) };
        }
      }),
    );
  }
  const mainImages: Array<{ uri: string }> = [];
  let firstValidMainImageUrl: string | null = null;
  for (const r of mainResults) {
    if (r?.uri) {
      if (!firstValidMainImageUrl) firstValidMainImageUrl = r.url;
      mainImages.push({ uri: r.uri });
    }
  }
  if (mainImages.length === 0 || !firstValidMainImageUrl) {
    throw new Error(`Falha ao enviar imagens principais de "${combo.name}".`);
  }

  // Category recommendation
  const safeDesc = buildSafeDescription(combo.name, product.description);
  const categoryName = (product as any)?.categories?.name || null;
  const recommendTitle = async (titleCandidate: string) =>
    tiktokRequest(ctx, "POST", "/product/202309/categories/recommend", {
      body: {
        product_title: titleCandidate.slice(0, 255),
        description: safeDesc,
        images: mainImages.slice(0, 1),
      },
      supabase,
    });

  let rec: any;
  try {
    rec = await recommendTitle(String(combo.name).trim());
  } catch {
    const fallbackTitle = `${categoryName ? `${categoryName} Masculino ` : ""}${String(product.name).trim()}`;
    rec = await recommendTitle(fallbackTitle);
  }

  const categories = Array.isArray(rec?.categories) ? rec.categories : [];
  const availableLeaf =
    categories.find((c: any) => c.is_leaf && Array.isArray(c.permission_statuses) && c.permission_statuses.includes("AVAILABLE")) ||
    categories.find((c: any) => c.is_leaf) ||
    categories[categories.length - 1];
  const categoryId = String(availableLeaf?.id || rec?.leaf_category_id || "");
  if (!categoryId) throw new Error(`TikTok não retornou categoria recomendada para "${combo.name}".`);

  const { rules: categoryRules, attributes: categoryAttributes } = await loadCategoryMeta(ctx, supabase, categoryId, cache);

  // Map official Tamanho sales property ID if available
  let sizePropId: string | undefined;
  for (const attr of categoryAttributes) {
    if (attr?.type !== "SALES_PROPERTY") continue;
    const upper = String(attr.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    if (/^TAMANHO|^SIZE/.test(upper)) sizePropId = String(attr.id);
  }

  // Size chart for base product category
  let sizeChartPayload: { image: { uri: string } } | undefined;
  if (categoryRules?.size_chart?.is_required || categoryRules?.size_chart?.is_supported) {
    const chartUrl = getSizeChartImageUrl(categoryName, product.name);
    const upChart = await tiktokUploadImage(ctx, chartUrl, "SIZE_CHART_IMAGE");
    sizeChartPayload = { image: { uri: upChart.uri } };
  }

  const requiredProductAttributes = buildRequiredProductAttributes(categoryAttributes);

  // Pick ONE consistent image URL per distinct `colors_label` (falling back to main image)
  const imageUrlByColorsLabel = new Map<string, string>();
  for (const cs of activeComboSkus) {
    if (!imageUrlByColorsLabel.has(cs.colors_label)) {
      const u = typeof cs.image_url === "string" && cs.image_url.trim().startsWith("http")
        ? cs.image_url.trim()
        : firstValidMainImageUrl;
      imageUrlByColorsLabel.set(cs.colors_label, u);
    }
  }

  // Upload unique ATTRIBUTE_IMAGE URLs
  const uploadedAttrUriByUrl = new Map<string, string>();
  const uniqueAttrUrls = Array.from(new Set([firstValidMainImageUrl, ...imageUrlByColorsLabel.values()]));
  for (let i = 0; i < uniqueAttrUrls.length; i += 4) {
    const slice = uniqueAttrUrls.slice(i, i + 4);
    await Promise.all(
      slice.map(async (imgUrl) => {
        try {
          const up = await tiktokUploadImage(ctx, imgUrl, "ATTRIBUTE_IMAGE");
          uploadedAttrUriByUrl.set(imgUrl, up.uri);
        } catch {
          // Fallback to main image URI handled below
        }
      }),
    );
  }
  const fallbackAttrUri = uploadedAttrUriByUrl.get(firstValidMainImageUrl) || null;

  const skusPayload: Record<string, unknown>[] = [];
  const localBySellerSku = new Map<string, { id: string; qty: number }>();

  for (const cs of activeComboSkus) {
    const unitPrice = Number(cs.price || 0);
    if (unitPrice <= 0) throw new Error(`Opção ${cs.seller_sku} está sem preço válido.`);
    const recipe = recipeBySkuId.get(cs.id) || [];
    const comboQty = calculateComboStock(
      recipe.map((r) => ({
        quantidade: r.quantidade,
        stock: stockMap.get(`${combo.product_id}:${r.variacao_id}`) ?? 0,
      })),
    );
    localBySellerSku.set(String(cs.seller_sku).toUpperCase(), { id: cs.id, qty: comboQty });

    const colorImgUrl = imageUrlByColorsLabel.get(cs.colors_label) || firstValidMainImageUrl;
    const colorAttrUri = uploadedAttrUriByUrl.get(colorImgUrl) || fallbackAttrUri;

    skusPayload.push({
      seller_sku: cs.seller_sku,
      price: { amount: unitPrice.toFixed(2), currency: "BRL" },
      inventory: [warehouseId ? { warehouse_id: warehouseId, quantity: comboQty } : { quantity: comboQty }],
      sales_attributes: [
        {
          name: "Cores",
          value_name: cs.colors_label,
          ...(colorAttrUri ? { sku_img: { uri: colorAttrUri } } : {}),
        },
        {
          ...(sizePropId ? { id: sizePropId } : {}),
          name: "Tamanho",
          value_name: cs.size_name,
        },
      ],
    });
  }

  const baseWeight = Number(product.weight_kg || ctx.config?.default_weight_kg || 0.3);
  const weightKg = Number(overrides.weight_kg || Math.max(0.1, Number((baseWeight * combo.quantity).toFixed(2))));
  const lengthCm = Math.max(1, Math.round(Number(overrides.length_cm || product.depth_cm || ctx.config?.default_length_cm || 25)));
  const widthCm = Math.max(1, Math.round(Number(overrides.width_cm || product.width_cm || ctx.config?.default_width_cm || 20)));
  const heightCm = Math.max(1, Math.round(Number(overrides.height_cm || product.height_cm || ctx.config?.default_height_cm || 5)));
  const saveMode = (overrides.save_mode || ctx.config?.default_save_mode || "LISTING") === "DRAFT" ? "AS_DRAFT" : "LISTING";

  const baseTitle = String(combo.name).trim().slice(0, 255);
  const createPayload: Record<string, unknown> = {
    save_mode: saveMode,
    title: baseTitle,
    description: safeDesc,
    category_id: categoryId,
    brand_id: FDG_TIKTOK_BRAND_ID,
    main_images: mainImages,
    skus: skusPayload,
    ...(sizeChartPayload ? { size_chart: sizeChartPayload } : {}),
    ...(requiredProductAttributes.length > 0 ? { product_attributes: requiredProductAttributes } : {}),
    package_weight: { value: weightKg.toFixed(2), unit: "KILOGRAM" },
    package_dimensions: {
      length: String(lengthCm),
      width: String(widthCm),
      height: String(heightCm),
      unit: "CENTIMETER",
    },
  };

  let created: any;
  try {
    created = await tiktokRequest(ctx, "POST", "/product/202309/products", {
      body: createPayload,
      supabase,
    });
  } catch (firstErr) {
    const errMsg = String((firstErr as Error)?.message || firstErr);
    let retried = false;
    const retryPayload: Record<string, unknown> = { ...createPayload };
    if (/brand/i.test(errMsg) && retryPayload.brand_id) {
      delete retryPayload.brand_id;
      retried = true;
    }
    if (/title.*length|title.*character|title.*short/i.test(errMsg) && baseTitle.length < 30) {
      retryPayload.title = `${baseTitle} Masculino Fio de Gala`.slice(0, 255);
      retried = true;
    }
    if (!retried) throw firstErr;
    created = await tiktokRequest(ctx, "POST", "/product/202309/products", {
      body: retryPayload,
      supabase,
    });
  }

  const tiktokProductId = String(created?.product_id || "");
  if (!tiktokProductId) throw new Error("TikTok não retornou o ID do anúncio do combo.");

  let actualStatus = saveMode === "AS_DRAFT" ? "DRAFT" : "PENDING";
  try {
    const detail = await tiktokRequest(ctx, "GET", `/product/202309/products/${tiktokProductId}`, { supabase });
    if (detail?.status) actualStatus = String(detail.status);
  } catch {
    // Keep default status
  }

  await supabase
    .from("combos")
    .update({ tiktok_product_id: tiktokProductId, tiktok_status: actualStatus })
    .eq("id", comboId);

  const returnedSkus = Array.isArray(created?.skus) ? created.skus : [];
  const nowIso = new Date().toISOString();
  let linkedCount = 0;
  for (let i = 0; i < returnedSkus.length; i += 25) {
    const chunk = returnedSkus.slice(i, i + 25);
    await Promise.all(
      chunk.map(async (rSku: any) => {
        const sellerSku = String(rSku.seller_sku || "").trim();
        const local = localBySellerSku.get(sellerSku.toUpperCase());
        if (!local) return;
        linkedCount++;
        await supabase
          .from("combo_skus")
          .update({
            tiktok_sku_id: rSku.id ? String(rSku.id) : null,
            tiktok_stock: local.qty,
            last_pushed_stock: local.qty,
            sync_status: "linked",
            sync_error: null,
            last_synced_at: nowIso,
          })
          .eq("id", local.id);
      }),
    );
  }

  await logSync(
    supabase,
    "publish-combo",
    "outbound",
    "success",
    linkedCount,
    0,
    `Combo "${combo.name}" publicado no TikTok (#${tiktokProductId}, ${actualStatus}) com ${linkedCount} SKU(s)`,
    { combo_id: comboId, tiktok_product_id: tiktokProductId, tiktok_status: actualStatus, category_id: categoryId },
  );

  return {
    skipped: false as const,
    combo_id: comboId,
    combo_name: combo.name,
    tiktok_product_id: tiktokProductId,
    tiktok_status: actualStatus,
    category_id: categoryId,
    skus_created: linkedCount,
  };
}

/* ---------------------- ITEM 2: STOCK SYNC ---------------------- */

async function loadAllLinkedMappings(supabase: any) {
  const all: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("tiktok_product_mappings")
      .select("id, tiktok_product_id, tiktok_sku_id, product_id, variation_id, last_pushed_stock, tiktok_status, tiktok_stock, seller_sku, sync_status")
      .not("product_id", "is", null)
      .neq("tiktok_sku_id", "")
      .range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    all.push(...rows);
    if (rows.length < 1000) break;
  }
  return all;
}

async function pushStock(
  supabase: any,
  ctx: TikTokContext,
  opts: { onlyChanged?: boolean; onlyErrors?: boolean; mappingIds?: string[] } = {},
) {
  let mappings: any[] = [];
  if (Array.isArray(opts.mappingIds) && opts.mappingIds.length > 0) {
    for (let i = 0; i < opts.mappingIds.length; i += 200) {
      const chunk = opts.mappingIds.slice(i, i + 200);
      const { data, error } = await supabase
        .from("tiktok_product_mappings")
        .select("id, tiktok_product_id, tiktok_sku_id, product_id, variation_id, last_pushed_stock, tiktok_status, tiktok_stock, seller_sku, sync_status")
        .in("id", chunk)
        .not("product_id", "is", null)
        .neq("tiktok_sku_id", "");
      if (error) throw error;
      mappings.push(...(data || []));
    }
  } else {
    const all = await loadAllLinkedMappings(supabase);
    mappings = opts.onlyErrors ? all.filter((m) => m.sync_status === "error") : all;
  }

  if (mappings.length === 0) {
    const msg = opts.onlyErrors
      ? "Nenhum SKU com erro para reenviar."
      : "Nenhum SKU vinculado. Importe ou publique produtos primeiro.";
    await logSync(supabase, "push-stock", "outbound", "success", 0, 0, msg);
    return { processed: 0, failed: 0, skipped: 0, skipped_non_updatable: 0, errors: [], diff: { up: 0, down: 0, zeroed: 0, unchanged: 0 }, message: msg };
  }

  const res = await pushStockForMappings(supabase, ctx, mappings, {
    onlyChanged: Boolean(opts.onlyChanged),
    includeNonUpdatable: Boolean(opts.onlyErrors),
    logType: opts.onlyErrors
      ? "retry-errors"
      : opts.mappingIds?.length
        ? "push-stock-selected"
        : opts.onlyChanged
          ? "stock-reconcile"
          : "push-stock",
  });

  // Also push published combo SKUs during full / reconcile stock pushes (never alters simple SKU behavior)
  let comboRes: { processed: number; failed: number; skipped: number; errors: string[] } | null = null;
  if (!opts.onlyErrors && !opts.mappingIds?.length) {
    comboRes = await pushComboStock(supabase, ctx, {
      onlyChanged: Boolean(opts.onlyChanged),
      logType: opts.onlyChanged ? "combo-stock-reconcile" : "push-combo-stock",
    });
  }

  await supabase
    .from("tiktok_integration")
    .update({ last_sync_at: new Date().toISOString() })
    .eq("id", ctx.config.id);

  return comboRes
    ? {
        ...res,
        combo_processed: comboRes.processed,
        combo_failed: comboRes.failed,
      }
    : res;
}

async function flushStockQueue(supabase: any, ctx: TikTokContext) {
  if (!ctx.config?.is_active || !ctx.config?.auto_sync_stock) {
    return { skipped: true, reason: "Envio automático de estoque está desligado", processed: 0, failed: 0 };
  }

  const stockStoreId = ctx.config?.stock_store_id || DEFAULT_STOCK_STORE_ID;
  const { data: queueRows, error } = await supabase
    .from("tiktok_stock_sync_queue")
    .select("id, product_id, variation_id, store_id, quantity")
    .is("processed_at", null)
    .eq("store_id", stockStoreId)
    .order("queued_at", { ascending: true })
    .limit(100);
  if (error) throw error;

  const pending = queueRows || [];
  if (pending.length === 0) return { processed: 0, failed: 0, queue_drained: 0 };

  const productIds = Array.from(new Set(pending.map((r: any) => r.product_id)));
  const { data: mappings } = await supabase
    .from("tiktok_product_mappings")
    .select("id, tiktok_product_id, tiktok_sku_id, product_id, variation_id, last_pushed_stock, tiktok_status, tiktok_stock, seller_sku")
    .in("product_id", productIds)
    .neq("tiktok_sku_id", "");

  const pendingKeySet = new Set(pending.map((r: any) => `${r.product_id}:${r.variation_id || ""}`));
  const targetMappings = (mappings || []).filter((m: any) => pendingKeySet.has(`${m.product_id}:${m.variation_id || ""}`));

  const pushRes = await pushStockForMappings(supabase, ctx, targetMappings, {
    logType: "stock-realtime",
  });

  // Also recalculate & push stock for any published combo SKUs using the changed variations
  const changedVarIds = Array.from(
    new Set(pending.map((r: any) => r.variation_id).filter((v: any): v is string => Boolean(v))),
  );
  let comboPushRes: { processed: number; failed: number; skipped: number; errors: string[] } = {
    processed: 0,
    failed: 0,
    skipped: 0,
    errors: [],
  };
  if (changedVarIds.length > 0) {
    const affectedComboSkus = await loadPublishedComboSkus(supabase, { variationIds: changedVarIds });
    if (affectedComboSkus.length > 0) {
      comboPushRes = await pushComboStockForSkus(supabase, ctx, affectedComboSkus, {
        logType: "combo-stock-realtime",
      });
    }
  }

  const nowIso = new Date().toISOString();
  const queueIds = pending.map((r: any) => r.id);
  const firstErr = pushRes.errors[0] || comboPushRes.errors[0] || null;
  await supabase
    .from("tiktok_stock_sync_queue")
    .update({
      processed_at: nowIso,
      last_error: firstErr ? firstErr.slice(0, 500) : null,
    })
    .in("id", queueIds);

  return {
    ...pushRes,
    combo_processed: comboPushRes.processed,
    combo_failed: comboPushRes.failed,
    queue_drained: pending.length,
  };
}

/* ---------------------- ITEM 3: PULL ORDERS ---------------------- */

async function pullOrders(
  supabase: any,
  ctx: TikTokContext,
  sinceHours = 72,
  explicitOrderIds?: string[],
) {
  let pageToken = "";
  let created = 0;
  let updated = 0;
  let failed = 0;
  let processed = 0;
  const errors: string[] = [];
  const ordersSummary: any[] = [];

  const processOrderBatch = async (orders: any[]) => {
    for (const o of orders) {
      processed++;
      try {
        const res = await upsertTikTokOrder(supabase, ctx.config, o);
        if (res.outcome === "created") created++;
        else if (res.outcome === "updated") updated++;
        ordersSummary.push(res);
      } catch (err) {
        failed++;
        errors.push(`Pedido #${o?.id}: ${String((err as Error)?.message || err)}`);
      }
    }
  };

  const cleanIds = Array.from(new Set((explicitOrderIds || []).map((id) => String(id || "").trim()).filter(Boolean)));
  if (cleanIds.length > 0) {
    for (let i = 0; i < cleanIds.length; i += 50) {
      const slice = cleanIds.slice(i, i + 50);
      const detail = await tiktokRequest(ctx, "GET", "/order/202309/orders", {
        query: { ids: slice.join(",") },
        supabase,
      });
      const orders = Array.isArray(detail?.orders) ? detail.orders : [];
      await processOrderBatch(orders);
    }
  } else {
    const updateTimeGe = Math.floor(Date.now() / 1000) - sinceHours * 3600;
    for (let page = 0; page < 10; page++) {
      const query: Record<string, string> = {
        page_size: "50",
        sort_field: "update_time",
        sort_order: "DESC",
      };
      if (pageToken) query.page_token = pageToken;

      const data = await tiktokRequest(ctx, "POST", "/order/202309/orders/search", {
        query,
        body: { update_time_ge: updateTimeGe },
        supabase,
      });

      const orders = Array.isArray(data?.orders) ? data.orders : [];
      await processOrderBatch(orders);

      pageToken = (data?.next_page_token || "").trim();
      if (!pageToken || orders.length === 0) break;
    }
  }

  await supabase
    .from("tiktok_integration")
    .update({ last_order_sync_at: new Date().toISOString() })
    .eq("id", ctx.config.id);

  await logSync(
    supabase,
    cleanIds.length > 0 ? "retry-orders" : "pull-orders",
    "inbound",
    failed > 0 ? (created + updated > 0 ? "partial" : "error") : "success",
    processed,
    failed,
    `${created} pedido(s) novo(s), ${updated} atualizado(s)${failed ? `, ${failed} falha(s)` : ""}`,
    errors.length ? { errors: errors.slice(0, 20) } : null,
  );

  return { processed, created, updated, failed, errors: errors.slice(0, 10), orders: ordersSummary };
}

/* ---------------------- UNIFIED 5-MIN CRON SYNC ---------------------- */

async function cronSync(supabase: any, ctx: TikTokContext) {
  // Token refresh already ran inside loadTikTokContext when < 24h to expiry
  if (!ctx.config?.is_active) {
    return {
      ok: true,
      skipped: true,
      reason: "Integração desativada",
      token_refreshed: ctx.tokenRefreshed,
    };
  }

  const result: Record<string, unknown> = {
    ok: true,
    token_refreshed: ctx.tokenRefreshed,
  };

  if (ctx.config.auto_sync_stock) {
    try {
      result.stock_queue = await flushStockQueue(supabase, ctx);
      result.stock_reconcile = await pushStock(supabase, ctx, { onlyChanged: true });
    } catch (err) {
      const msg = String((err as Error)?.message || err);
      result.stock_error = msg;
      await logSync(supabase, "cron-stock", "outbound", "error", 0, 1, msg);
    }
  }

  if (ctx.config.auto_import_orders) {
    try {
      result.orders = await pullOrders(supabase, ctx, 2);
    } catch (err) {
      const msg = String((err as Error)?.message || err);
      result.orders_error = msg;
      await logSync(supabase, "cron-orders", "inbound", "error", 0, 1, msg);
    }
  }

  return result;
}

/* ------------------------- HTTP HANDLER ------------------------- */

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const action = url.searchParams.get("action") || String(body?.action || "");

  const supabase = serviceClient();

  // Route authentication per action
  if (action === "cron-sync") {
    const cronErr = authenticateCronRequest(req);
    if (cronErr) {
      const adminCheck = await requireAdmin(req);
      if (!adminCheck.ok) return cronErr;
    }
  } else if (action === "flush-stock-queue") {
    const triggerOk = await verifyTriggerToken(supabase, req);
    if (!triggerOk) {
      const cronErr = authenticateCronRequest(req);
      if (cronErr) {
        const adminCheck = await requireAdmin(req);
        if (!adminCheck.ok) return jsonResponse({ error: "Não autenticado" }, 401);
      }
    }
  } else {
    const auth = await requireAdmin(req);
    if (!auth.ok) return jsonResponse({ error: auth.error }, 401);
  }

  const { appKey, appSecret, envShopId } = getAppCredentials();
  if (!appKey || !appSecret) {
    return jsonResponse({ error: "APP KEY / APP SECRET do TikTok Shop não configurados." }, 400);
  }

  try {
    if (action === "authorize") return jsonResponse(await authorize(supabase, String(body.auth_code || "")));
    if (action === "refresh-token") {
      const saved = await refreshSellerToken(supabase, true);
      return jsonResponse({ refreshed: true, access_token_expires_at: saved.access_token_expires_at });
    }
    if (action === "auth-status") return jsonResponse(await authStatus(supabase));
    if (action === "auth-url") return jsonResponse(authUrl(String(body.service_id || "")));
    if (action === "clear-auth") return jsonResponse(await clearAuth(supabase));

    const ctx = await loadTikTokContext(supabase);

    // Local read/config actions work even before token check
    switch (action) {
      case "get-config":
        return jsonResponse(ctx.config);

      case "save-config": {
        const current = ctx.config;
        const salesStoreId = body.sales_store_id ?? body.store_id ?? current.sales_store_id ?? DEFAULT_TIKTOK_STORE_ID;
        const stockStoreId = body.stock_store_id ?? current.stock_store_id ?? DEFAULT_STOCK_STORE_ID;
        const nextIsActive = body.is_active ?? current.is_active;
        const nextAutoImport = body.auto_import_orders ?? current.auto_import_orders;
        const stockDeductionEnabledAt =
          body.stock_deduction_enabled_at !== undefined
            ? body.stock_deduction_enabled_at
            : current.stock_deduction_enabled_at ??
              (nextIsActive && nextAutoImport ? new Date().toISOString() : null);
        const { data, error } = await supabase
          .from("tiktok_integration")
          .update({
            store_id: salesStoreId,
            sales_store_id: salesStoreId,
            stock_store_id: stockStoreId,
            is_active: nextIsActive,
            auto_sync_stock: body.auto_sync_stock ?? current.auto_sync_stock,
            auto_sync_price: body.auto_sync_price ?? current.auto_sync_price,
            auto_import_orders: nextAutoImport,
            stock_deduction_enabled_at: stockDeductionEnabledAt,
            shop_name: body.shop_name ?? current.shop_name,
            shop_id: body.shop_id ?? current.shop_id ?? envShopId,
            default_weight_kg: body.default_weight_kg ?? current.default_weight_kg ?? 0.3,
            default_length_cm: body.default_length_cm ?? current.default_length_cm ?? 25,
            default_width_cm: body.default_width_cm ?? current.default_width_cm ?? 20,
            default_height_cm: body.default_height_cm ?? current.default_height_cm ?? 5,
            default_save_mode: body.default_save_mode ?? current.default_save_mode ?? "LISTING",
          })
          .eq("id", current.id)
          .select()
          .single();
        if (error) throw error;
        return jsonResponse(data);
      }

      case "get-logs": {
        const { data } = await supabase
          .from("tiktok_sync_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(60);
        return jsonResponse(data || []);
      }

      case "get-mapping-summary":
        return jsonResponse(await computeMappingSummary(supabase));

      case "get-product-mappings": {
        const all: any[] = [];
        for (let from = 0; from < 5000; from += 1000) {
          const { data, error } = await supabase
            .from("tiktok_product_mappings")
            .select("*, products(name, price), product_variations(sku, price)")
            .order("updated_at", { ascending: false })
            .range(from, from + 999);
          if (error) throw error;
          const rows = data || [];
          all.push(...rows);
          if (rows.length < 1000) break;
        }
        return jsonResponse(all);
      }

      case "get-order-mappings": {
        const { data } = await supabase
          .from("tiktok_order_mappings")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200);
        return jsonResponse(data || []);
      }

      case "link-mapping": {
        const mappingId = String(body.mapping_id || "").trim();
        const productId = String(body.product_id || "").trim();
        const variationId = body.variation_id ? String(body.variation_id).trim() : null;
        if (!mappingId || !productId) throw new Error("Informe o vínculo e o produto do sistema.");
        const { data, error } = await supabase
          .from("tiktok_product_mappings")
          .update({
            product_id: productId,
            variation_id: variationId,
            sync_status: "linked",
            sync_error: null,
            suggested_matches: null,
            match_reason: body.from_suggestion ? "Sugestão aprovada manualmente" : "Vinculado manualmente",
            last_synced_at: new Date().toISOString(),
          })
          .eq("id", mappingId)
          .select("*, products(name, price), product_variations(sku, price)")
          .single();
        if (error) throw error;
        await logSync(
          supabase,
          "link-mapping",
          "inbound",
          "success",
          1,
          0,
          `SKU ${data.seller_sku || data.tiktok_sku_id} ${body.from_suggestion ? "aprovado" : "vinculado manualmente"}`,
        );
        return jsonResponse(data);
      }

      case "dismiss-suggestion": {
        const mappingId = String(body.mapping_id || "").trim();
        if (!mappingId) throw new Error("Informe o ID do vínculo.");
        const { data, error } = await supabase
          .from("tiktok_product_mappings")
          .update({
            sync_status: "unmatched",
            suggested_matches: null,
            match_reason: "Sugestão ignorada manualmente",
          })
          .eq("id", mappingId)
          .select()
          .single();
        if (error) throw error;
        return jsonResponse(data);
      }

      case "unlink-mapping": {
        const mappingId = String(body.mapping_id || "").trim();
        if (!mappingId) throw new Error("Informe o ID do vínculo.");
        const { data, error } = await supabase
          .from("tiktok_product_mappings")
          .update({
            product_id: null,
            variation_id: null,
            sync_status: "unmatched",
            sync_error: null,
            suggested_matches: null,
            match_reason: null,
          })
          .eq("id", mappingId)
          .select()
          .single();
        if (error) throw error;
        return jsonResponse(data);
      }

      case "simulate-combo-order": {
        // Safe local-only simulation for combo order deduction + cancellation restore (never calls TikTok API)
        const sellerSku = String(body.seller_sku || "").trim();
        const boughtQty = Math.max(1, Math.floor(Number(body.quantity) || 1));
        const cleanup = body.cleanup !== false;
        if (!sellerSku) throw new Error("Informe seller_sku do combo para simular.");

        const { data: comboSku, error: csErr } = await supabase
          .from("combo_skus")
          .select("id, seller_sku, size_name, colors_label, price, combos(id, name, product_id)")
          .ilike("seller_sku", sellerSku)
          .single();
        if (csErr || !comboSku) throw new Error(`SKU de combo não encontrado: ${sellerSku}`);

        const { data: recipeRows } = await supabase
          .from("combo_sku_itens")
          .select("variacao_id, quantidade")
          .eq("combo_sku_id", comboSku.id);

        const stockStoreId = ctx.config?.stock_store_id || DEFAULT_STOCK_STORE_ID;
        const varIds = (recipeRows || []).map((r: any) => r.variacao_id);
        const readStocks = async () => {
          const { data } = await supabase
            .from("store_stock")
            .select("variation_id, quantity")
            .eq("store_id", stockStoreId)
            .in("variation_id", varIds);
          const map: Record<string, number> = {};
          for (const vid of varIds) map[vid] = 0;
          for (const row of data || []) map[row.variation_id] = Number(row.quantity || 0);
          return map;
        };

        const stockBefore = await readStocks();
        const fakeOrderId = `SIM-COMBO-${Date.now()}`;
        const nowSec = Math.floor(Date.now() / 1000);
        const unitPrice = Number(comboSku.price || 112.9);
        const lineItems = Array.from({ length: boughtQty }).map(() => ({
          sku_id: "",
          seller_sku: comboSku.seller_sku,
          product_name: comboSku.combos.name,
          sku_name: `${comboSku.size_name} · ${comboSku.colors_label}`,
          sale_price: unitPrice.toFixed(2),
        }));

        const baseOrder = {
          id: fakeOrderId,
          status: "AWAITING_SHIPMENT",
          create_time: nowSec,
          recipient_address: { name: "Teste Simulado Combo" },
          payment: { total_amount: (unitPrice * boughtQty).toFixed(2) },
          line_items: lineItems,
        };

        const startedAtIso = new Date(Date.now() - 1000).toISOString();
        const paidRes = await upsertTikTokOrder(supabase, ctx.config, baseOrder, { skipStockSyncTrigger: true });
        const stockAfterDeduct = await readStocks();

        const cancelRes = await upsertTikTokOrder(
          supabase,
          ctx.config,
          { ...baseOrder, status: "CANCELLED", cancel_reason: "Simulação de cancelamento" },
          { skipStockSyncTrigger: true },
        );
        const stockAfterCancel = await readStocks();

        // Verify idempotency: second cancel must NOT restore a second time
        const secondCancelRes = await upsertTikTokOrder(
          supabase,
          ctx.config,
          { ...baseOrder, status: "CANCELLED", cancel_reason: "Simulação duplicada" },
          { skipStockSyncTrigger: true },
        );
        const stockAfterSecondCancel = await readStocks();

        if (cleanup) {
          await supabase.from("tiktok_order_mappings").delete().eq("tiktok_order_id", fakeOrderId);
          if (paidRes.pos_sale_id) {
            await supabase.from("pos_sales").delete().eq("id", paidRes.pos_sale_id);
          }
          await supabase
            .from("tiktok_sync_logs")
            .delete()
            .gte("created_at", startedAtIso)
            .ilike("message", `%${fakeOrderId}%`);
        }

        return jsonResponse({
          fake_order_id: fakeOrderId,
          seller_sku: comboSku.seller_sku,
          cleaned_up: cleanup,
          stock_before: stockBefore,
          stock_after_deduct: stockAfterDeduct,
          stock_after_cancel: stockAfterCancel,
          stock_after_second_cancel: stockAfterSecondCancel,
          paid_result: paidRes,
          cancel_result: cancelRes,
          second_cancel_outcome: secondCancelRes.outcome,
        });
      }
    }

    if (!ctx.accessToken) {
      const msg = "Token do vendedor ausente. Cole o código de autorização e clique em Autorizar.";
      await logSync(supabase, action || "unknown", "n/a", "error", 0, 1, msg);
      return jsonResponse({ error: msg }, 400);
    }

    switch (action) {
      case "test-connection":
        return jsonResponse(await testConnection(supabase, ctx));

      case "pull-products":
        return jsonResponse(
          await pullProducts(supabase, ctx, {
            page_token: body.page_token,
            max_pages: body.max_pages,
          }),
        );

      case "inspect-product":
        return jsonResponse(await inspectProduct(supabase, ctx, String(body.tiktok_product_id || "")));

      case "inspect-category": {
        const categoryId = String(body.category_id || "").trim();
        if (!categoryId) throw new Error("Informe o category_id.");
        const [rules, attributes, templates] = await Promise.all([
          tiktokRequest(ctx, "GET", `/product/202309/categories/${categoryId}/rules`, { supabase }).catch((e) => ({ error: String(e) })),
          tiktokRequest(ctx, "GET", `/product/202309/categories/${categoryId}/attributes`, { supabase }).catch((e) => ({ error: String(e) })),
          tiktokRequest(ctx, "POST", "/product/202407/sizecharts/templates/search", {
            query: { page_size: "50" },
            body: {},
            supabase,
          }).catch((e) => ({ error: String(e) })),
        ]);
        return jsonResponse({ category_id: categoryId, rules, attributes, size_chart_templates: templates });
      }

      case "smart-match":
        return jsonResponse(await smartMatchUnlinked(supabase, ctx, body.enrich_variants !== false));

      case "publish-products":
        return jsonResponse(
          await publishProducts(supabase, ctx, body.product_ids || [], {
            save_mode: body.save_mode,
            weight_kg: body.weight_kg,
            length_cm: body.length_cm,
            width_cm: body.width_cm,
            height_cm: body.height_cm,
          }),
        );

      case "publish-batch":
        return jsonResponse(
          await publishUnlinkedBatch(supabase, ctx, {
            batch_size: body.batch_size,
            product_ids: Array.isArray(body.product_ids) ? body.product_ids : undefined,
            exclude_ids: Array.isArray(body.exclude_ids) ? body.exclude_ids : undefined,
            only_with_stock: Boolean(body.only_with_stock),
            skip_without_image: body.skip_without_image !== false,
            save_mode: body.save_mode,
          }),
        );

      case "publish-combo":
        return jsonResponse(
          await publishSingleCombo(supabase, ctx, String(body.combo_id || "").trim(), {
            save_mode: body.save_mode,
            weight_kg: body.weight_kg,
            length_cm: body.length_cm,
            width_cm: body.width_cm,
            height_cm: body.height_cm,
          }),
        );

      case "push-combo-stock":
        return jsonResponse(
          await pushComboStock(supabase, ctx, {
            comboId: body.combo_id ? String(body.combo_id).trim() : undefined,
            onlyChanged: Boolean(body.only_changed),
          }),
        );

      case "push-stock":
        return jsonResponse(
          await pushStock(supabase, ctx, {
            onlyChanged: Boolean(body.only_changed),
            onlyErrors: Boolean(body.only_errors),
            mappingIds: Array.isArray(body.mapping_ids) ? body.mapping_ids : undefined,
          }),
        );

      case "flush-stock-queue":
        return jsonResponse(await flushStockQueue(supabase, ctx));

      case "pull-orders":
        return jsonResponse(
          await pullOrders(
            supabase,
            ctx,
            Number(body.sinceHours) || 72,
            Array.isArray(body.order_ids) ? body.order_ids : undefined,
          ),
        );

      case "retry-order-errors": {
        let targetIds: string[] = Array.isArray(body.order_ids) ? body.order_ids : [];
        if (targetIds.length === 0) {
          const { data: failedRows } = await supabase
            .from("tiktok_order_mappings")
            .select("tiktok_order_id")
            .eq("sync_status", "error")
            .limit(100);
          targetIds = (failedRows || []).map((r: any) => String(r.tiktok_order_id));
        }
        if (targetIds.length === 0) {
          return jsonResponse({ processed: 0, created: 0, updated: 0, failed: 0, errors: [], orders: [] });
        }
        return jsonResponse(await pullOrders(supabase, ctx, 72, targetIds));
      }

      case "cron-sync":
        return jsonResponse(await cronSync(supabase, ctx));

      default:
        return jsonResponse({ error: `Ação desconhecida: ${action}` }, 400);
    }
  } catch (err) {
    const message = String(err instanceof Error ? err.message : err);
    console.error(`tiktok-sync [${action}] error:`, err);
    await logSync(supabase, action || "unknown", "n/a", "error", 0, 1, message);
    const isCredential = /auth code|access_token|Invalid credentials|Service ID|refresh token|shop_cipher/i.test(message);
    return jsonResponse({ error: message }, isCredential ? 400 : 500);
  }
});
