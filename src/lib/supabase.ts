// Self-hosted data client — Supabase-shaped API, Worker-backed storage.
//
// This used to be a real @supabase/supabase-js client pointed at a Supabase
// project that no longer exists (its DNS is gone, and with it every chat,
// status and gallery file). Per the owner's decision the backend now lives
// in this app's own Cloudflare Worker instead:
//
//   tables   → D1, via POST /api/db/query        (src/lib/backend.server.ts)
//   files    → KV, via /api/files/*              (buckets: gallery, status)
//   realtime → polling over D1, via /api/rt/*    (broadcast + presence +
//              postgres_changes on `messages`; adaptive cadence — next poll
//              ~200 ms after the previous one finishes, all requests in a
//              cycle in parallel)
//
// The exported surface intentionally mimics the supabase-js calls the
// screens already use (from/select/eq/insert/update/delete/upsert, storage
// upload/list/remove/getPublicUrl, channel/on/send/track/presenceState),
// so no screen code had to change. Auth is stubbed: hub identity is
// localStorage-based (src/lib/identity.ts) and never used Supabase auth.
//
// Known downgrades vs real Supabase: realtime latency is poll-bound
// (one request round-trip instead of push), and KV file values cap at
// 25 MB, so very large gallery videos cannot be stored yet.

export const GALLERY_BUCKET = "gallery";

type Row = Record<string, unknown>;
interface DbResult {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  error: { message: string } | null;
}

const api = async (path: string, init?: RequestInit): Promise<Response> =>
  fetch(path, init);

async function dbQuery(spec: Record<string, unknown>): Promise<DbResult> {
  try {
    const res = await api("/api/db/query", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(spec),
    });
    const json = (await res.json()) as DbResult;
    return { data: json.data ?? null, error: json.error ?? null };
  } catch (e) {
    return {
      data: null,
      error: { message: e instanceof Error ? e.message : "Failed to fetch" },
    };
  }
}

// ---------------------------------------------------------------------------
// Query builder (PostgREST shape)
// ---------------------------------------------------------------------------

interface Filter {
  col: string;
  op: string;
  value: unknown;
}

class QueryBuilder {
  private table: string;
  private action: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private columns = "*";
  private values: Row | Row[] | undefined;
  private filters: Filter[] = [];
  private orderBy: { col: string; ascending: boolean }[] = [];
  private limitN: number | undefined;
  private onConflict: string | undefined;
  private wantSingle = false;
  private wantRows = false;

  constructor(table: string) {
    this.table = table;
  }

  select(columns = "*"): this {
    // After insert/update, .select() means "return the affected rows".
    if (this.action !== "select") this.wantRows = true;
    this.columns = columns;
    return this;
  }
  insert(values: Row | Row[]): this {
    this.action = "insert";
    this.values = values;
    return this;
  }
  update(values: Row): this {
    this.action = "update";
    this.values = values;
    return this;
  }
  upsert(values: Row | Row[], opts?: { onConflict?: string }): this {
    this.action = "upsert";
    this.values = values;
    this.onConflict = opts?.onConflict;
    return this;
  }
  delete(): this {
    this.action = "delete";
    return this;
  }
  eq(col: string, value: unknown): this {
    this.filters.push({ col, op: "eq", value });
    return this;
  }
  gt(col: string, value: unknown): this {
    this.filters.push({ col, op: "gt", value });
    return this;
  }
  gte(col: string, value: unknown): this {
    this.filters.push({ col, op: "gte", value });
    return this;
  }
  lt(col: string, value: unknown): this {
    this.filters.push({ col, op: "lt", value });
    return this;
  }
  lte(col: string, value: unknown): this {
    this.filters.push({ col, op: "lte", value });
    return this;
  }
  in(col: string, values: unknown[]): this {
    this.filters.push({ col, op: "in", value: values });
    return this;
  }
  like(col: string, pattern: string): this {
    this.filters.push({ col, op: "like", value: pattern });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }): this {
    this.orderBy.push({ col, ascending: opts?.ascending !== false });
    return this;
  }
  limit(n: number): this {
    this.limitN = n;
    return this;
  }
  single(): this {
    this.wantSingle = true;
    return this;
  }
  maybeSingle(): this {
    this.wantSingle = true;
    return this;
  }

  private async execute(): Promise<DbResult> {
    const spec: Record<string, unknown> = {
      table: this.table,
      action: this.action,
      columns: this.columns,
      filters: this.filters,
      order: this.orderBy,
    };
    if (this.values !== undefined) spec.values = this.values;
    if (this.limitN !== undefined) spec.limit = this.limitN;
    if (this.onConflict) spec.onConflict = this.onConflict;
    // Inserts that don't ask for the row back skip the server's select-back
    // round trip — the chat send path is one of these, so this is pure
    // send-latency saved.
    if (this.action === "insert" || this.action === "upsert") {
      spec.returning = this.wantRows || this.wantSingle;
    }
    const res = await dbQuery(spec);
    if (res.error) return res;
    const rows = (res.data as Row[] | null) ?? [];
    if (this.wantSingle) {
      if (!rows.length) {
        return { data: null, error: { message: "No rows returned" } };
      }
      return { data: rows[0], error: null };
    }
    if ((this.action === "insert" || this.action === "upsert") && !this.wantRows) {
      return { data: null, error: null };
    }
    if (this.action === "update" || this.action === "delete") {
      return { data: null, error: null };
    }
    return { data: rows, error: null };
  }

  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?: ((value: DbResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

// ---------------------------------------------------------------------------
// Storage (KV-backed, Supabase Storage shape)
// ---------------------------------------------------------------------------

export interface StorageEntry {
  name: string;
  id: string | null;
  created_at?: string;
  updated_at?: string;
  metadata?: { size?: number; mimetype?: string } | null;
}

class StorageBucket {
  private bucket: string;
  constructor(bucket: string) {
    this.bucket = bucket;
  }

  async upload(
    path: string,
    data: Blob | File | ArrayBuffer | Uint8Array,
    opts?: { contentType?: string; upsert?: boolean },
  ): Promise<{ data: { path: string } | null; error: { message: string } | null }> {
    try {
      const body: BodyInit =
        data instanceof Uint8Array ? new Blob([data as BlobPart]) : (data as Blob);
      const type =
        opts?.contentType ?? (data instanceof Blob ? data.type : undefined) ?? "application/octet-stream";
      const res = await api(
        `/api/files/upload?bucket=${encodeURIComponent(this.bucket)}&path=${encodeURIComponent(path)}`,
        { method: "POST", headers: { "content-type": type }, body },
      );
      const json = (await res.json()) as { data: { path: string } | null; error: { message: string } | null };
      return json;
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : "Upload failed" } };
    }
  }

  async list(
    prefix = "",
    opts?: { limit?: number; sortBy?: { column: string; order: string } },
  ): Promise<{ data: StorageEntry[] | null; error: { message: string } | null }> {
    try {
      const res = await api("/api/files/list", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bucket: this.bucket, prefix, limit: opts?.limit, sortBy: opts?.sortBy }),
      });
      return (await res.json()) as { data: StorageEntry[] | null; error: { message: string } | null };
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : "Failed to fetch" } };
    }
  }

  async remove(
    paths: string[],
  ): Promise<{ data: Row[] | null; error: { message: string } | null }> {
    try {
      const res = await api("/api/files/remove", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bucket: this.bucket, paths }),
      });
      return (await res.json()) as { data: Row[] | null; error: { message: string } | null };
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : "Remove failed" } };
    }
  }

  getPublicUrl(path: string): { data: { publicUrl: string } } {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return {
      data: {
        publicUrl: `${origin}/api/files/get?bucket=${encodeURIComponent(this.bucket)}&path=${encodeURIComponent(path)}`,
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Realtime (polling over D1 — broadcast + presence + postgres_changes)
// ---------------------------------------------------------------------------

const CLIENT_ID =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `c-${Date.now()}-${Math.random().toString(36).slice(2)}`;

interface BroadcastHandler {
  kind: "broadcast";
  event: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cb: (msg: { type: string; event: string; payload: any }) => void;
}
interface PresenceHandler {
  kind: "presence";
  cb: () => void;
}
interface PgHandler {
  kind: "postgres_changes";
  table: string;
  filterCol: string;
  filterVal: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cb: (payload: { eventType: string; new: any; old: Record<string, never>; table: string }) => void;
  lastId: number;
  lastUpd: string;
  ready: boolean;
}
type Handler = BroadcastHandler | PresenceHandler | PgHandler;

function parsePgFilter(filter?: string): { col: string; val: string } {
  const m = /^([^=]+)=eq\.(.*)$/.exec(filter ?? "");
  return m ? { col: m[1], val: m[2] } : { col: "room_code", val: "" };
}

type ChannelOptions = {
  config?: { broadcast?: { self?: boolean }; presence?: { key?: string } };
};

class CompatChannel {
  readonly name: string;
  private config: { broadcast?: { self?: boolean }; presence?: { key?: string } };
  private handlers: Handler[] = [];
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private pollInFlight = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lastEventId = 0;
  private presence: Record<string, unknown[]> = {};
  private trackedState: Row | null = null;
  private subscribed = false;

  constructor(name: string, options?: ChannelOptions) {
    this.name = name;
    this.config = options?.config ?? {};
  }

  on(
    type: string,
    filter: { event?: string; table?: string; filter?: string; schema?: string },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    cb: (...args: any[]) => void,
  ): this {
    if (type === "broadcast") {
      this.handlers.push({ kind: "broadcast", event: filter.event ?? "*", cb: cb as BroadcastHandler["cb"] });
    } else if (type === "presence") {
      this.handlers.push({ kind: "presence", cb: cb as PresenceHandler["cb"] });
    } else if (type === "postgres_changes") {
      const { col, val } = parsePgFilter(filter.filter);
      this.handlers.push({
        kind: "postgres_changes",
        table: filter.table ?? "messages",
        filterCol: col,
        filterVal: val,
        cb: cb as PgHandler["cb"],
        lastId: 0,
        lastUpd: "",
        ready: false,
      });
    }
    return this;
  }

  presenceState(): Record<string, unknown[]> {
    return this.presence;
  }

  private presenceKey(): string {
    return this.config.presence?.key ?? CLIENT_ID;
  }

  async track(state: Row): Promise<"ok"> {
    this.trackedState = state;
    await this.postTrack();
    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => void this.postTrack(), 5000);
    }
    return "ok";
  }

  private async postTrack(): Promise<void> {
    if (!this.trackedState) return;
    try {
      await api("/api/rt/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel: this.name, key: this.presenceKey(), state: this.trackedState }),
      });
    } catch {
      /* next heartbeat retries */
    }
  }

  async untrack(): Promise<"ok"> {
    this.trackedState = null;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    try {
      await api("/api/rt/untrack", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel: this.name, key: this.presenceKey() }),
      });
    } catch {
      /* presence entry expires server-side anyway */
    }
    return "ok";
  }

  async send(msg: { type: string; event: string; payload?: Row }): Promise<"ok"> {
    if (msg.type === "broadcast") {
      try {
        await api("/api/rt/send", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            channel: this.name,
            event: msg.event,
            payload: msg.payload ?? {},
            from: CLIENT_ID,
          }),
        });
      } catch {
        /* fire-and-forget, like the original broadcast */
      }
    }
    return "ok";
  }

  subscribe(cb?: (status: string) => void): this {
    if (this.subscribed) {
      cb?.("SUBSCRIBED");
      return this;
    }
    this.subscribed = true;
    // Join fast: poll loop + SUBSCRIBED callback (which triggers presence
    // track) start IMMEDIATELY. Cursor init for postgres_changes runs in
    // parallel — it used to block subscribe for a full round trip
    // (0.4–1.9 s), so entering a room code felt like a long join wait.
    // pg handlers stay gated on h.ready until their cursor lands, so no
    // old rows leak in; broadcast/presence work from the first poll.
    void (async () => {
      await Promise.all(
        this.handlers
          .filter((h): h is PgHandler => h.kind === "postgres_changes")
          .map(async (h) => {
            const res = await dbQuery({
              table: h.table,
              action: "select",
              columns: "id",
              filters: [{ col: h.filterCol, op: "eq", value: h.filterVal }],
              order: [{ col: "id", ascending: false }],
              limit: 1,
            });
            const rows = (res.data as Row[] | null) ?? [];
            h.lastId = rows.length ? Number(rows[0].id ?? 0) : 0;
            h.lastUpd = new Date().toISOString();
            h.ready = true;
          }),
      );
    })();
    void (async () => {
      // Self-scheduling loop instead of a fixed interval: the next poll is
      // queued only after the previous one finishes, so slow round trips
      // (each request to the Worker+D1 can take 0.4–1.9 s) never pile up
      // overlapping polls competing with each other (overlaps also delivered
      // watch-party state events out of order). The gap is a short 200 ms
      // for every channel — message chat AND watch/call broadcast sync both
      // ride this loop, and start-to-start cadence is round-trip + gap, so
      // a long gap directly becomes sync lag. Coming back to the tab polls
      // at once.
      const loop = async () => {
        if (!this.subscribed) return;
        await this.poll();
        if (!this.subscribed) return;
        this.pollTimer = setTimeout(() => void loop(), 200);
      };
      void loop();
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", this.onVisible);
      }
      cb?.("SUBSCRIBED");
    })();
    return this;
  }

  private onVisible = (): void => {
    if (document.visibilityState === "visible" && this.subscribed && !this.pollInFlight) {
      void this.poll();
    }
  };

  private async poll(): Promise<void> {
    if (this.pollInFlight) return;
    this.pollInFlight = true;
    try {
      // Every request in the cycle runs IN PARALLEL. The old version awaited
      // them one by one (rt/poll → new rows → updated rows), and with each
      // Worker+D1 round trip taking 0.4–1.9 s a message could sit 2–5 s
      // before it reached the screen. Now delivery costs one round trip.
      const jobs: Promise<void>[] = [this.pollBroadcast()];
      for (const h of this.handlers) {
        if (h.kind === "postgres_changes" && h.ready) jobs.push(this.pollPg(h));
      }
      await Promise.all(jobs);
    } finally {
      this.pollInFlight = false;
    }
  }

  private async pollBroadcast(): Promise<void> {
    try {
      const res = await api(
        `/api/rt/poll?channel=${encodeURIComponent(this.name)}&after=${this.lastEventId}`,
      );
      if (!res.ok) return;
      const json = (await res.json()) as {
        events: { id: number; event: string; payload: Row; from: string }[];
        presence: Record<string, unknown[]>;
      };
      const selfBroadcast = this.config.broadcast?.self === true;
      for (const ev of json.events ?? []) {
        this.lastEventId = Math.max(this.lastEventId, ev.id);
        if (!selfBroadcast && ev.from === CLIENT_ID) continue;
        for (const h of this.handlers) {
          if (h.kind === "broadcast" && (h.event === "*" || h.event === ev.event)) {
            try {
              h.cb({ type: "broadcast", event: ev.event, payload: ev.payload });
            } catch {
              /* handler errors must not kill the poll loop */
            }
          }
        }
      }
      const newPresence = json.presence ?? {};
      if (JSON.stringify(newPresence) !== JSON.stringify(this.presence)) {
        this.presence = newPresence;
        for (const h of this.handlers) {
          if (h.kind === "presence") {
            try {
              h.cb();
            } catch {
              /* ignore */
            }
          }
        }
      }
    } catch {
      /* next tick retries */
    }
  }

  private async pollPg(h: PgHandler): Promise<void> {
    // New rows (INSERT deliveries) and edits to existing rows (UPDATE
    // deliveries via updated_at — delete-for-everyone tombstones, read
    // marks) are fetched in parallel, then delivered in order.
    const [res, ures] = await Promise.all([
      dbQuery({
        table: h.table,
        action: "select",
        columns: "*",
        filters: [
          { col: h.filterCol, op: "eq", value: h.filterVal },
          { col: "id", op: "gt", value: h.lastId },
        ],
        order: [{ col: "id", ascending: true }],
        limit: 100,
      }),
      h.table === "messages" && h.lastUpd
        ? dbQuery({
            table: h.table,
            action: "select",
            columns: "*",
            filters: [
              { col: h.filterCol, op: "eq", value: h.filterVal },
              { col: "updated_at", op: "gt", value: h.lastUpd },
            ],
            order: [{ col: "updated_at", ascending: true }],
            limit: 100,
          })
        : Promise.resolve(null),
    ]);
    const rows = (res.data as Row[] | null) ?? [];
    const delivered = new Set<number>();
    for (const row of rows) {
      h.lastId = Math.max(h.lastId, Number(row.id ?? 0));
      delivered.add(Number(row.id ?? 0));
      try {
        h.cb({ eventType: "INSERT", new: row, old: {}, table: h.table });
      } catch {
        /* ignore */
      }
    }
    const urows = (ures?.data as Row[] | null) ?? [];
    for (const row of urows) {
      const u = String(row.updated_at ?? "");
      if (u > h.lastUpd) h.lastUpd = u;
      if (delivered.has(Number(row.id ?? 0))) continue;
      try {
        h.cb({ eventType: "UPDATE", new: row, old: {}, table: h.table });
      } catch {
        /* ignore */
      }
    }
  }

  async unsubscribe(): Promise<"ok"> {
    this.subscribed = false;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisible);
    }
    if (this.trackedState) await this.untrack();
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    return "ok";
  }
}

// ---------------------------------------------------------------------------
// Client facade
// ---------------------------------------------------------------------------

const authStub = {
  getSession: async () => ({ data: { session: null }, error: null }),
  getUser: async () => ({ data: { user: null }, error: null }),
  onAuthStateChange: (_cb: (event: string, session: null) => void) => ({
    data: { subscription: { unsubscribe: () => undefined } },
  }),
  signOut: async () => ({ error: null }),
  signUp: async (_args?: unknown) => ({
    data: { user: null, session: null },
    error: { message: "Accounts are not used in this build — the hub opens with your room code." },
  }),
  signInWithPassword: async (_args?: unknown) => ({
    data: { user: null, session: null },
    error: { message: "Accounts are not used in this build — the hub opens with your room code." },
  }),
  signInWithOAuth: async (_args?: unknown) => ({
    data: null,
    error: { message: "Accounts are not used in this build — the hub opens with your room code." },
  }),
};

export const supabase = {
  from: (table: string) => new QueryBuilder(table),
  storage: {
    from: (bucket: string) => new StorageBucket(bucket),
  },
  channel: (name: string, options?: ChannelOptions) => new CompatChannel(name, options),
  removeChannel: (ch: CompatChannel) => ch.unsubscribe(),
  auth: authStub,
};
