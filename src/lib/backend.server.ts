// Self-hosted backend for the hub — replaces the dead Supabase project.
//
// Storage: Cloudflare D1 (binding `DB`) for tabular data and Cloudflare KV
// (binding `FILES`) for file blobs, both declared in the project-root
// wrangler.json and auto-provisioned by `wrangler deploy --temporary`.
// The client talks to this through the /api/db, /api/files and /api/rt
// server routes; src/lib/supabase.ts is a compat client over those routes,
// so no screen code had to change.
//
// Tables mirror the old Postgres schema the screens were written against:
//   messages(id, room_code, sender, sender_id, sender_name, content, created_at)
//   statuses(id, room_code, sender, sender_name, media_url, media_type, expires_at, created_at)
//   status_views(status_id, viewer, viewer_name, created_at)
//   reels(id, url, created_at)
//   files(bucket, path, name, size, content_type, created_at)  — blob index for KV
//   rt_events / rt_presence — polling-based realtime (broadcast + presence)

interface D1Prepared {
  bind(...vals: unknown[]): D1Prepared;
  run(): Promise<unknown>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}
interface D1Db {
  prepare(sql: string): D1Prepared;
  batch(stmts: D1Prepared[]): Promise<unknown>;
}
interface KvNs {
  get(key: string, type: "arrayBuffer"): Promise<ArrayBuffer | null>;
  put(key: string, value: ArrayBuffer | ArrayBufferView | string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface Backend {
  db: D1Db;
  kv: KvNs;
}

let cached: Backend | null = null;
let backendPromise: Promise<Backend | null> | null = null;

export function getBackend(): Promise<Backend | null> {
  if (cached) return Promise.resolve(cached);
  // Share one in-flight init across concurrent first requests so the schema
  // setup runs once per isolate, not once per racing request.
  backendPromise ??= (async () => {
    try {
      const mod = (await import("cloudflare:workers")) as {
        env?: Record<string, unknown>;
      };
      const db = mod.env?.DB as D1Db | undefined;
      const kv = mod.env?.FILES as KvNs | undefined;
      if (!db || typeof db.prepare !== "function" || !kv) return null;
      await ensureSchema(db);
      cached = { db, kv };
      return cached;
    } catch {
      backendPromise = null;
      return null;
    }
  })();
  return backendPromise;
}

async function ensureSchema(db: D1Db): Promise<void> {
  const stmts = [
    `CREATE TABLE IF NOT EXISTS messages (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       room_code TEXT, sender TEXT, sender_id TEXT, sender_name TEXT,
       content TEXT,
       created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
       updated_at TEXT
     )`,
    `CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(room_code, id)`,
    // Generic per-scope key/value state that must survive across devices:
    // block / ignore / archive lists, room settings, etc.
    // scope e.g. "room:ABCD:user:uid1", skey e.g. "blocked", value JSON.
    `CREATE TABLE IF NOT EXISTS kv_state (
       scope TEXT NOT NULL, skey TEXT NOT NULL, value TEXT,
       updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
       PRIMARY KEY (scope, skey)
     )`,
    `CREATE TABLE IF NOT EXISTS statuses (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       room_code TEXT, sender TEXT, sender_name TEXT,
       media_url TEXT, media_type TEXT, expires_at TEXT,
       created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
     )`,
    `CREATE INDEX IF NOT EXISTS idx_statuses_room ON statuses(room_code, id)`,
    `CREATE TABLE IF NOT EXISTS status_views (
       status_id INTEGER NOT NULL, viewer TEXT NOT NULL, viewer_name TEXT,
       created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
       PRIMARY KEY (status_id, viewer)
     )`,
    `CREATE TABLE IF NOT EXISTS reels (
       id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT,
       created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
     )`,
    `CREATE TABLE IF NOT EXISTS files (
       bucket TEXT NOT NULL, path TEXT NOT NULL, name TEXT NOT NULL,
       size INTEGER NOT NULL DEFAULT 0, content_type TEXT,
       created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
       PRIMARY KEY (bucket, path)
     )`,
    `CREATE TABLE IF NOT EXISTS rt_events (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       channel TEXT NOT NULL, event TEXT NOT NULL, payload TEXT, sender TEXT,
       created_at INTEGER NOT NULL
     )`,
    `CREATE INDEX IF NOT EXISTS idx_rt_events_channel ON rt_events(channel, id)`,
    `CREATE TABLE IF NOT EXISTS rt_presence (
       channel TEXT NOT NULL, pkey TEXT NOT NULL, state TEXT,
       updated_at INTEGER NOT NULL,
       PRIMARY KEY (channel, pkey)
     )`,
  ];
  // One batch = one D1 round trip. The old version ran these 13 statements
  // sequentially on every cold isolate, and with each D1 round trip taking
  // 0.4–1.9 s the first request after an idle spell could hang for many
  // seconds (76 s observed once) — that first request is often a message
  // poll, so sync looked frozen.
  await db.batch(stmts.map((sql) => db.prepare(sql)));
  // Realtime delete-for-everyone: message edits (tombstone rewrites) stamp
  // updated_at; the compat client's postgres_changes poll watches it.
  // Fresh DBs already have the column from CREATE TABLE above; older DBs
  // get it here. Failure just means it already exists.
  try {
    await db.prepare(`ALTER TABLE messages ADD COLUMN updated_at TEXT`).run();
  } catch {
    /* column already exists */
  }
  // The UPDATE poll filters on (room_code, updated_at); index it so the
  // poll stays a lookup instead of a room scan as history grows.
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_messages_room_upd ON messages(room_code, updated_at)`,
    )
    .run();
}

// ---------------------------------------------------------------------------
// Generic table query (the compat client's PostgREST-shaped requests)
// ---------------------------------------------------------------------------

export const TABLE_COLUMNS: Record<string, string[]> = {
  messages: ["id", "room_code", "sender", "sender_id", "sender_name", "content", "created_at", "updated_at"],
  kv_state: ["scope", "skey", "value", "updated_at"],
  statuses: ["id", "room_code", "sender", "sender_name", "media_url", "media_type", "expires_at", "created_at"],
  status_views: ["status_id", "viewer", "viewer_name", "created_at"],
  reels: ["id", "url", "created_at"],
};

export interface QueryFilter {
  col: string;
  op: "eq" | "gt" | "gte" | "lt" | "lte" | "in" | "like";
  value: unknown;
}
export interface QuerySpec {
  table: string;
  action: "select" | "insert" | "update" | "delete" | "upsert";
  columns?: string;
  values?: Record<string, unknown> | Record<string, unknown>[];
  filters?: QueryFilter[];
  order?: { col: string; ascending: boolean }[];
  limit?: number;
  onConflict?: string;
  /** insert/upsert: false = caller doesn't need the row back, skip select-back. */
  returning?: boolean;
}

const OP_SQL: Record<QueryFilter["op"], string> = {
  eq: "=", gt: ">", gte: ">=", lt: "<", lte: "<=", in: "IN", like: "LIKE",
};

// ---------------------------------------------------------------------------
// Access guards (security pass 2026-12-08; WIRED IN by audit #2 — the first
// version of validateSpec was defined but never called from runQuery, so
// none of this was actually enforced, and its messages/statuses mutation
// rule did not match the real client: tombstone updates and status deletes
// filter by `id` alone, with no room_code. The rules below match the real
// call sites in hub.chat / hub.index / hub.status / the compat poller)
//
// This endpoint is unauthenticated BY DESIGN — the hub runs on the room-code
// model with no user accounts, so the room code is the only access boundary
// there is. These rules enforce that boundary server-side instead of
// trusting the client to scope its own queries:
//  - messages / statuses selects MUST carry an eq filter on room_code
//    (no cross-room dumps).
//  - messages / statuses update / delete MUST carry room_code eq OR an eq
//    filter on id (single-row mutation — the tombstone/status-delete
//    pattern), never a broad unscoped predicate.
//  - messages / statuses inserts must carry a room_code value.
//  - update / delete on ANY table needs at least one filter.
//  - kv_state reads and mutations MUST carry an eq filter on scope, and
//    kv_state inserts/upserts must carry a scope value in every row.
//  - status_views reads need at least one filter (status_id in practice).
//  - reels is a read-only catalogue for clients.
//  - selects are hard-capped, inserts are capped in rows and value size.
// ---------------------------------------------------------------------------

const MAX_SELECT_LIMIT = 1000;
const MAX_INSERT_ROWS = 25;
const MAX_VALUE_CHARS = 100_000;

function hasEqFilter(spec: QuerySpec, col: string): boolean {
  return (spec.filters ?? []).some((f) => f.col === col && f.op === "eq");
}

function validateSpec(table: string, spec: QuerySpec): string | null {
  const action = spec.action;
  if (!["select", "insert", "update", "delete", "upsert"].includes(action)) {
    return `Unknown action: ${action}`;
  }
  if (table === "reels" && action !== "select") return "reels is read-only";
  if (action === "update" || action === "delete") {
    if (!spec.filters?.length) return "Refused: mutation without a filter";
  }
  if (table === "messages" || table === "statuses") {
    if (action === "select") {
      if (!hasEqFilter(spec, "room_code")) return "Refused: room_code scope required";
    }
    if (action === "update" || action === "delete") {
      // Room-scoped (room_code eq) or single-row (id eq) — nothing broader.
      if (!hasEqFilter(spec, "room_code") && !hasEqFilter(spec, "id")) {
        return "Refused: room_code or id scope required";
      }
    }
    if (action === "insert" || action === "upsert") {
      const rows = Array.isArray(spec.values) ? spec.values : [spec.values ?? {}];
      for (const r of rows) {
        if (typeof r?.room_code !== "string" || !r.room_code) {
          return "Refused: room_code required";
        }
      }
    }
  }
  if (table === "kv_state") {
    if (action === "insert" || action === "upsert") {
      const rows = Array.isArray(spec.values) ? spec.values : [spec.values ?? {}];
      for (const r of rows) {
        if (typeof r?.scope !== "string" || !r.scope) {
          return "Refused: scope required";
        }
      }
    } else if (!hasEqFilter(spec, "scope")) {
      return "Refused: scope required";
    }
  }
  if (table === "status_views" && action === "select") {
    if (!spec.filters?.length) return "Refused: filter required";
  }
  if (action === "insert" || action === "upsert") {
    const rows = Array.isArray(spec.values) ? spec.values : [spec.values ?? {}];
    if (rows.length > MAX_INSERT_ROWS) return "Refused: too many rows";
    for (const r of rows) {
      for (const v of Object.values(r ?? {})) {
        if (typeof v === "string" && v.length > MAX_VALUE_CHARS) {
          return "Refused: value too large";
        }
      }
    }
  }
  return null;
}

function pickColumns(table: string, columns?: string): string[] {
  const allowed = TABLE_COLUMNS[table];
  if (!columns || columns.trim() === "*") return allowed;
  const wanted = columns.split(",").map((c) => c.trim()).filter(Boolean);
  const cols = wanted.filter((c) => allowed.includes(c));
  return cols.length ? cols : allowed;
}

function whereClause(
  table: string,
  filters: QueryFilter[] | undefined,
  params: unknown[],
): string {
  const allowed = TABLE_COLUMNS[table];
  const parts: string[] = [];
  for (const f of filters ?? []) {
    if (!allowed.includes(f.col) || !(f.op in OP_SQL)) continue;
    if (f.op === "in") {
      const arr = Array.isArray(f.value) ? f.value : [f.value];
      if (!arr.length) {
        parts.push("1=0");
        continue;
      }
      parts.push(`${f.col} IN (${arr.map(() => "?").join(",")})`);
      params.push(...arr);
    } else {
      parts.push(`${f.col} ${OP_SQL[f.op]} ?`);
      params.push(f.value);
    }
  }
  return parts.length ? ` WHERE ${parts.join(" AND ")}` : "";
}

function project(row: Record<string, unknown>, cols: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const c of cols) out[c] = row[c] ?? null;
  return out;
}

/** Normalise a row before insert: keep only known columns, mirror sender. */
function cleanRow(table: string, raw: Record<string, unknown>): Record<string, unknown> {
  const allowed = TABLE_COLUMNS[table];
  const row: Record<string, unknown> = {};
  for (const c of allowed) {
    if (c === "id") continue;
    if (raw[c] !== undefined) row[c] = raw[c];
  }
  if (table === "messages") {
    // Screens were written against a table that effectively had both
    // `sender` and `sender_id`; different screens fill only one of them.
    if (!row.sender && row.sender_id) row.sender = row.sender_id;
    if (!row.sender_id && row.sender) row.sender_id = row.sender;
  }
  return row;
}

export async function runQuery(
  db: D1Db,
  spec: QuerySpec,
): Promise<{ data: Record<string, unknown>[] | null; error: string | null }> {
  const table = spec.table;
  if (!TABLE_COLUMNS[table]) return { data: null, error: `Unknown table: ${table}` };
  // Audit #2: validateSpec existed but was never called — every guard in it
  // was dead code and the endpoint ran unscoped. Enforce it now.
  const invalid = validateSpec(table, spec);
  if (invalid) return { data: null, error: invalid };
  const cols = pickColumns(table, spec.columns);
  try {
    if (spec.action === "select") {
      const params: unknown[] = [];
      const where = whereClause(table, spec.filters, params);
      let sql = `SELECT ${cols.join(",")} FROM ${table}${where}`;
      const order = (spec.order ?? []).filter((o) => TABLE_COLUMNS[table].includes(o.col));
      if (order.length) {
        sql += " ORDER BY " + order.map((o) => `${o.col} ${o.ascending ? "ASC" : "DESC"}`).join(", ");
        if (order.some((o) => o.col === "created_at")) sql += ", id ASC";
      }
      // Hard cap regardless of what the client asked for (and apply the
      // cap when it asked for nothing — an unbounded select on messages
      // would return a whole room's history in one response).
      const limit = Math.min(
        typeof spec.limit === "number" && spec.limit > 0 ? spec.limit : MAX_SELECT_LIMIT,
        MAX_SELECT_LIMIT,
      );
      sql += " LIMIT ?";
      params.push(limit);
      const { results } = await db.prepare(sql).bind(...params).all();
      return { data: results.map((r) => project(r, cols)), error: null };
    }

    if (spec.action === "insert" || spec.action === "upsert") {
      const rows = (Array.isArray(spec.values) ? spec.values : [spec.values ?? {}]).map((r) =>
        cleanRow(table, r),
      );
      const out: Record<string, unknown>[] = [];
      for (const row of rows) {
        const keys = Object.keys(row);
        if (!keys.length) return { data: null, error: "Empty insert" };
        let sql = `INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`;
        if (spec.action === "upsert" && spec.onConflict) {
          const conflictCols = spec.onConflict
            .split(",")
            .map((c) => c.trim())
            .filter((c) => TABLE_COLUMNS[table].includes(c));
          if (conflictCols.length) {
            const updCols = keys.filter((k) => !conflictCols.includes(k));
            sql += updCols.length
              ? ` ON CONFLICT (${conflictCols.join(",")}) DO UPDATE SET ${updCols.map((k) => `${k} = excluded.${k}`).join(", ")}`
              : ` ON CONFLICT (${conflictCols.join(",")}) DO NOTHING`;
          }
        }
        const res = (await db
          .prepare(sql)
          .bind(...keys.map((k) => row[k]))
          .run()) as { meta?: { last_row_id?: number } };
        const rid = res?.meta?.last_row_id;
        if (spec.returning === false) {
          // Caller doesn't need the stored row (chat send path) — skipping
          // the select-back saves a full D1 round trip per message sent.
          out.push(rid ? { id: rid } : { ...row });
          continue;
        }
        let full: Record<string, unknown> | null = null;
        if (table === "status_views") {
          full = await db
            .prepare(`SELECT * FROM status_views WHERE status_id = ? AND viewer = ?`)
            .bind(row.status_id, row.viewer)
            .first();
        } else if (table === "kv_state") {
          full = await db
            .prepare(`SELECT * FROM kv_state WHERE scope = ? AND skey = ?`)
            .bind(row.scope, row.skey)
            .first();
        } else if (rid) {
          full = await db.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(rid).first();
        }
        out.push(full ? project(full, cols) : { ...row });
      }
      return { data: out, error: null };
    }

    if (spec.action === "update") {
      const row = cleanRow(table, spec.values && !Array.isArray(spec.values) ? spec.values : {});
      if ((table === "messages" || table === "kv_state") && row.updated_at === undefined) {
        row.updated_at = new Date().toISOString();
      }
      const keys = Object.keys(row);
      if (!keys.length) return { data: null, error: "Empty update" };
      const params: unknown[] = keys.map((k) => row[k]);
      const where = whereClause(table, spec.filters, params);
      await db
        .prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(",")}${where}`)
        .bind(...params)
        .run();
      return { data: null, error: null };
    }

    if (spec.action === "delete") {
      const params: unknown[] = [];
      const where = whereClause(table, spec.filters, params);
      await db.prepare(`DELETE FROM ${table}${where}`).bind(...params).run();
      return { data: null, error: null };
    }

    return { data: null, error: `Unknown action: ${spec.action}` };
  } catch (e) {
    // Raw D1/SQLite error text fingerprints the backend for an attacker;
    // keep it in the server log, return a generic message.
    console.error("[db] query failed:", e instanceof Error ? e.message : e);
    return { data: null, error: "Query failed" };
  }
}

// ---------------------------------------------------------------------------
// Files (KV blobs + D1 index)
// ---------------------------------------------------------------------------

export const fileKey = (bucket: string, path: string) => `f:${bucket}/${path}`;

export interface FileRow {
  bucket: string;
  path: string;
  name: string;
  size: number;
  content_type: string | null;
  created_at: string;
}

export async function listFileRows(db: D1Db, bucket: string): Promise<FileRow[]> {
  const { results } = await db
    .prepare(`SELECT bucket, path, name, size, content_type, created_at FROM files WHERE bucket = ?`)
    .bind(bucket)
    .all<FileRow>();
  return results;
}
