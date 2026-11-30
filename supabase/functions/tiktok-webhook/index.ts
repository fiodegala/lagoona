import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  corsHeaders,
  jsonResponse,
  serviceClient,
  loadTikTokContext,
  tiktokRequest,
  verifyWebhookSignature,
  upsertTikTokOrder,
  logSync,
} from "../_shared/tiktokClient.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // Allow Partner Center URL healthcheck via GET/HEAD
  if (req.method === "GET" || req.method === "HEAD") {
    return jsonResponse({ ok: true, service: "tiktok-webhook" });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const rawBody = await req.text();
  const authHeader = req.headers.get("authorization") || req.headers.get("Authorization");

  // Validate TikTok Shop HMAC-SHA256 signature
  const validSig = await verifyWebhookSignature(rawBody, authHeader);
  if (!validSig) {
    console.error("Invalid TikTok webhook signature");
    return jsonResponse({ error: "Invalid signature" }, 401);
  }

  let event: any = {};
  try {
    event = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  const supabase = serviceClient();

  try {
    const ctx = await loadTikTokContext(supabase);
    const eventType = String(event.event_type || event.type || "unknown");
    const orderId = event.data?.order_id ? String(event.data.order_id) : null;

    // If integration or order import is disabled, acknowledge cleanly without creating sales
    if (!ctx.config?.is_active || !ctx.config?.auto_import_orders) {
      await logSync(
        supabase,
        "webhook",
        "inbound",
        "success",
        0,
        0,
        `Webhook recebido (${eventType}${orderId ? ` #${orderId}` : ""}) — ignorado porque integração/pedidos está desligado`,
      );
      return jsonResponse({ received: true, skipped: true });
    }

    const isOrderEvent =
      eventType === "ORDER_STATUS_CHANGE" ||
      eventType === "1" ||
      Number(event.type) === 1 ||
      Boolean(orderId);

    if (isOrderEvent && orderId) {
      const detail = await tiktokRequest(ctx, "GET", "/order/202309/orders", {
        query: { ids: orderId },
        supabase,
      });
      const order = detail?.orders?.[0];
      if (!order) {
        await logSync(supabase, "webhook", "inbound", "partial", 0, 1, `Pedido #${orderId} não retornado pela API`);
        return jsonResponse({ received: true, order_id: orderId, found: false });
      }

      const res = await upsertTikTokOrder(supabase, ctx.config, order);
      await supabase
        .from("tiktok_integration")
        .update({ last_order_sync_at: new Date().toISOString() })
        .eq("id", ctx.config.id);

      await logSync(
        supabase,
        "webhook",
        "inbound",
        "success",
        1,
        0,
        `Webhook pedido #${orderId} (${order.status}): ${res.outcome}${res.stock_deducted ? " · estoque baixado" : res.stock_deduction_skipped_reason ? ` · sem baixa (${res.stock_deduction_skipped_reason})` : ""}`,
        { order_id: orderId, status: order.status, outcome: res.outcome, stock_deducted: res.stock_deducted },
      );
      return jsonResponse({ received: true, order_id: orderId, outcome: res.outcome, stock_deducted: res.stock_deducted });
    }

    await logSync(
      supabase,
      "webhook",
      "inbound",
      "success",
      0,
      0,
      `Evento TikTok recebido (${eventType})`,
      { type: event.type, event_type: event.event_type },
    );
    return jsonResponse({ received: true, event_type: eventType });
  } catch (err) {
    const msg = String((err as Error)?.message || err);
    console.error("tiktok-webhook error:", err);
    await logSync(supabase, "webhook", "inbound", "error", 0, 1, msg);
    return jsonResponse({ error: msg }, 500);
  }
});