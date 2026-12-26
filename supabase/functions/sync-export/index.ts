// GET /sync-export/:tabela/:cursor — exportação somente leitura para o servidor do novo sistema.
// Autenticação HMAC igual à de /store-orders (validateHmacAuth), permissão "sync:read", sem CORS.
import { getSupabaseClient, validateHmacAuth, logApiRequest } from "../_shared/utils.ts";
import { handleSyncExport } from "./handler.ts";

Deno.serve((req) => {
  const startTime = Date.now();
  const userAgent = req.headers.get("user-agent") || "";
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  return handleSyncExport(req, {
    authenticate: (request) => validateHmacAuth(request),

    async fetchPage(table, config, cursor, limit) {
      const supabase = getSupabaseClient();
      // deno-lint-ignore no-explicit-any
      const db = supabase as any;

      let pageQuery = db
        .from(table)
        .select(config.columns, { count: "exact" })
        .order(config.key, { ascending: true })
        .limit(limit);
      if (cursor !== null) pageQuery = pageQuery.gt(config.key, cursor);

      const [page, total] = await Promise.all([
        pageQuery,
        db.from(table).select(config.key, { count: "exact", head: true }),
      ]);

      if (page.error || total.error || page.count == null || total.count == null) {
        throw new Error("read failed");
      }
      return { rows: page.data ?? [], matching: page.count, total: total.count };
    },

    audit: (apiKeyId, endpoint, status) =>
      logApiRequest(apiKeyId, endpoint, "GET", status, clientIp, userAgent, Date.now() - startTime),
  });
});
