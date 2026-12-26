// Regras da exportação somente leitura para o servidor do novo sistema.
// Sem dependências de runtime: o index.ts injeta a autenticação HMAC e a leitura no banco.

export const SYNC_SCOPE = "sync:read";
export const PAGE_SIZE = 1000;

type KeyType = "uuid" | "int";

export interface SyncTable {
  columns: string;
  key: string;
  keyType: KeyType;
}

const uuidById: SyncTable = { columns: "*", key: "id", keyType: "uuid" };
const intById: SyncTable = { columns: "*", key: "id", keyType: "int" };
const uuidByUser: SyncTable = { columns: "*", key: "user_id", keyType: "uuid" };

export const SYNC_TABLES: Record<string, SyncTable> = {
  stores: uuidById,
  categories: uuidById,
  products: uuidById,
  product_variations: uuidById,
  product_attributes: uuidById,
  product_attribute_values: uuidById,
  product_variation_values: uuidById,
  store_stock: uuidById,
  profiles: { columns: "id,user_id,full_name,updated_at", key: "id", keyType: "uuid" },
  customers: uuidById,
  sale_action_tags: uuidById,
  pos_sales: uuidById,
  orders: uuidById,
  quotes: uuidById,
  cashback_settings: intById,
  cashback_viewers: uuidByUser,
  cashback_reminders: uuidById,
  birthday_settings: intById,
  birthday_viewers: uuidByUser,
  birthday_reminders: uuidById,
  black_settings: intById,
  black_viewers: uuidByUser,
  black_reminders: uuidById,
};

export interface SyncAuthResult {
  valid: boolean;
  error?: string;
  apiKey?: { id: string; scopes: string[] };
}

export interface SyncPage {
  rows: Record<string, unknown>[];
  /** Linhas depois do cursor (incluindo as desta página). */
  matching: number;
  /** Contagem exata da tabela inteira. */
  total: number;
}

export interface SyncDeps {
  /** Valida a assinatura HMAC e o anti-replay, sem checar permissão. */
  authenticate(req: Request): Promise<SyncAuthResult>;
  fetchPage(
    table: string,
    config: SyncTable,
    cursor: string | number | null,
    limit: number,
  ): Promise<SyncPage>;
  /** Registro de auditoria: nunca recebe linhas, cursores nem chaves. */
  audit?(apiKeyId: string, endpoint: string, status: number): Promise<void>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function reply(body: unknown, status: number, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

function parseCursor(raw: string, type: KeyType): string | number | null | undefined {
  if (raw === "start") return null;
  if (type === "uuid") return UUID_RE.test(raw) ? raw.toLowerCase() : undefined;
  if (!/^-?\d{1,15}$/.test(raw)) return undefined;
  return Number(raw);
}

export async function handleSyncExport(req: Request, deps: SyncDeps): Promise<Response> {
  if (req.method !== "GET") {
    return reply({ error: "Method not allowed" }, 405, { Allow: "GET" });
  }

  const auth = await deps.authenticate(req);
  if (!auth.valid || !auth.apiKey) {
    return reply({ error: auth.error || "Unauthorized" }, 401);
  }
  if (!Array.isArray(auth.apiKey.scopes) || !auth.apiKey.scopes.includes(SYNC_SCOPE)) {
    return reply({ error: `Missing required scope: ${SYNC_SCOPE}` }, 403);
  }

  const apiKeyId = auth.apiKey.id;
  const audit = async (endpoint: string, status: number) => {
    try {
      await deps.audit?.(apiKeyId, endpoint, status);
    } catch {
      // auditoria não pode derrubar a leitura
    }
  };

  const parts = new URL(req.url).pathname.split("/").filter(Boolean);
  const idx = parts.indexOf("sync-export");
  const args = idx >= 0 ? parts.slice(idx + 1) : [];
  const table = args[0];
  const config = table && Object.prototype.hasOwnProperty.call(SYNC_TABLES, table)
    ? SYNC_TABLES[table]
    : undefined;

  if (args.length !== 2 || !config) {
    await audit("/sync-export", 400);
    return reply({ error: "Table not allowed. Use /sync-export/:tabela/:cursor" }, 400);
  }

  const endpoint = `/sync-export/${table}`;
  const cursor = parseCursor(args[1], config.keyType);
  if (cursor === undefined) {
    await audit(endpoint, 400);
    return reply({ error: 'Invalid cursor. Use "start" or the last id received' }, 400);
  }

  let page: SyncPage;
  try {
    page = await deps.fetchPage(table, config, cursor, PAGE_SIZE);
  } catch {
    console.error(`sync-export: read failed for table ${table}`);
    await audit(endpoint, 500);
    return reply({ error: "Internal server error" }, 500);
  }

  const rows = page.rows;
  const last = rows.length > 0 ? rows[rows.length - 1][config.key] : null;
  const hasMore = rows.length > 0 && page.matching > rows.length;

  await audit(endpoint, 200);
  return reply({ table, rows, total: page.total, next: hasMore ? last : null }, 200);
}
