/**
 * Durable storage of the settlement Worker on Cloudflare D1 (free tier: 5 GB, 5M row reads and 100k row writes a day).
 * Only the subset of the D1 API below is used, so tests run the same code on node:sqlite (test/d1-shim.mjs).
 */
export interface D1Result { results?: unknown[]; meta?: { changes?: number } }
export interface D1Stmt { bind(...v: unknown[]): D1Stmt; run(): Promise<D1Result>; all<T = unknown>(): Promise<{ results: T[] }>; first<T = unknown>(): Promise<T | null> }
export interface D1 { prepare(sql: string): D1Stmt; exec(sql: string): Promise<unknown> }

export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS orders (order_id TEXT PRIMARY KEY, payer TEXT, request_id TEXT, status TEXT NOT NULL, final INTEGER NOT NULL DEFAULT 0, next_try_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0, doc TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS orders_payer ON orders (payer)",
  "CREATE INDEX IF NOT EXISTS orders_request ON orders (request_id)",
  "CREATE INDEX IF NOT EXISTS orders_open ON orders (final, next_try_at)",
  "CREATE TABLE IF NOT EXISTS seen (k TEXT PRIMARY KEY)",
  "CREATE TABLE IF NOT EXISTS artifacts (request_id TEXT NOT NULL, name TEXT NOT NULL, media_type TEXT, hash TEXT, hash_ok INTEGER, size INTEGER NOT NULL, source TEXT, body BLOB, PRIMARY KEY (request_id, name))",
];

/** One order as the keeper tracks it. Everything here is public chain data or derived from public artifacts. */
export type OrderDoc = {
  orderId: string; payer?: string; events?: number; clientOrderId?: string; requestId?: string; paidTx?: string; paidBlock?: string;
  status: string; phase?: string; price?: string; submittedAt?: number; deliverBy?: number; reportedAt?: number; verifiedAt?: number;
  /** Intake outcome: 0 delivered, 1 refused, 2 failed; with the delivered URI and hash. */
  swarmStatus?: number; uri?: string; resultHash?: string;
  /** Retrieval: complete only when the on-chain bytes and every hashed manifest file are fetched and match. */
  reportComplete?: boolean; missing?: string[]; files?: { name: string; hash?: string | null; hashOk: boolean | null; size: number }[];
  /** ESPN ids of the purchased events, read from the Intake request body whose keccak256 equals the order's bodyHash. */
  purchased?: string[];
  verification?: "pending" | "verified" | "invalid"; schemaErrors?: string[]; artifactsHash?: string;
  fetchAttempts?: number; lastError?: string;
  verifiedTx?: string; rejectedTx?: string; settledTx?: string; refundedTx?: string; topUp?: string; toppedUpTx?: string;
  /** A transaction sent but whose receipt was not seen yet (the invocation may have ended): checked before anything else is sent. */
  pending?: { kind: string; tx: string; at: number };
  latencySec?: number; history: { name: string; block: string; tx: string }[];
};

export const FINAL = (d: OrderDoc, reserveOwed: boolean) => (d.status === "Settled" || (d.status === "Refunded" && !reserveOwed)) && !d.pending;

export class Store {
  readonly db: D1;
  constructor(db: D1) { this.db = db; }
  private ready = false;
  async init() { if (this.ready) return; for (const s of SCHEMA) await this.db.prepare(s).run(); this.ready = true; }

  async meta(k: string): Promise<string | null> { return (await this.db.prepare("SELECT v FROM meta WHERE k = ?").bind(k).first<{ v: string }>())?.v ?? null; }
  async setMeta(k: string, v: string) { await this.db.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, v).run(); }

  /**
   * A lease so two overlapping invocations (a cron run that outlives its minute, or a manual /admin/pass) never act on
   * the same orders at once. Compare-and-set in one statement; the loser does nothing this time.
   */
  async lease(token: string, nowMs: number, ttlMs: number): Promise<boolean> {
    await this.db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('lease', '0|')").run();
    const r = await this.db.prepare("UPDATE meta SET v = ? WHERE k = 'lease' AND CAST(substr(v, 1, instr(v, '|') - 1) AS INTEGER) < ?").bind(`${nowMs + ttlMs}|${token}`, nowMs).run();
    return (r.meta?.changes ?? 0) === 1;
  }
  async release(token: string) { await this.db.prepare("UPDATE meta SET v = '0|' WHERE k = 'lease' AND substr(v, instr(v, '|') + 1) = ?").bind(token).run(); }

  /** Marks a log as applied; false when it already was (idempotent ingestion). */
  async markSeen(k: string): Promise<boolean> { const r = await this.db.prepare("INSERT OR IGNORE INTO seen (k) VALUES (?)").bind(k).run(); return (r.meta?.changes ?? 0) === 1; }

  async get(orderId: string): Promise<OrderDoc | null> {
    const r = await this.db.prepare("SELECT doc FROM orders WHERE order_id = ?").bind(orderId.toLowerCase()).first<{ doc: string }>();
    return r ? (JSON.parse(r.doc) as OrderDoc) : null;
  }
  async put(d: OrderDoc, opts: { final: boolean; nextTryAt: number; nowMs: number }) {
    await this.db.prepare("INSERT INTO orders (order_id, payer, request_id, status, final, next_try_at, updated_at, doc) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(order_id) DO UPDATE SET payer = excluded.payer, request_id = excluded.request_id, status = excluded.status, final = excluded.final, next_try_at = excluded.next_try_at, updated_at = excluded.updated_at, doc = excluded.doc")
      .bind(d.orderId.toLowerCase(), d.payer?.toLowerCase() ?? null, d.requestId?.toLowerCase() ?? null, d.status, opts.final ? 1 : 0, opts.nextTryAt, opts.nowMs, JSON.stringify(d)).run();
  }
  /** Open orders due for work, oldest deadline first (bounded per pass: the rest wait for the next minute). */
  async due(nowMs: number, limit: number): Promise<OrderDoc[]> {
    const r = await this.db.prepare("SELECT doc FROM orders WHERE final = 0 AND next_try_at <= ? ORDER BY next_try_at, updated_at LIMIT ?").bind(nowMs, limit).all<{ doc: string }>();
    return r.results.map((x) => JSON.parse(x.doc) as OrderDoc);
  }
  async byPayer(payer: string, limit = 100): Promise<OrderDoc[]> {
    const r = await this.db.prepare("SELECT doc FROM orders WHERE payer = ? ORDER BY updated_at DESC LIMIT ?").bind(payer.toLowerCase(), limit).all<{ doc: string }>();
    return r.results.map((x) => JSON.parse(x.doc) as OrderDoc);
  }
  async all(limit = 2000): Promise<OrderDoc[]> {
    const r = await this.db.prepare("SELECT doc FROM orders ORDER BY updated_at DESC LIMIT ?").bind(limit).all<{ doc: string }>();
    return r.results.map((x) => JSON.parse(x.doc) as OrderDoc);
  }
  async openCount(): Promise<number> {
    return Number((await this.db.prepare("SELECT COUNT(*) AS n FROM orders WHERE status = 'Submitted'").first<{ n: number }>())?.n ?? 0);
  }

  async putArtifact(a: { requestId: string; name: string; mediaType?: string; hash?: string | null; hashOk: boolean | null; size: number; source?: string; body: Uint8Array | null }) {
    await this.db.prepare("INSERT INTO artifacts (request_id, name, media_type, hash, hash_ok, size, source, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(request_id, name) DO UPDATE SET media_type = excluded.media_type, hash = excluded.hash, hash_ok = excluded.hash_ok, size = excluded.size, source = excluded.source, body = excluded.body")
      .bind(a.requestId.toLowerCase(), a.name, a.mediaType ?? null, a.hash ?? null, a.hashOk === null ? null : a.hashOk ? 1 : 0, a.size, a.source ?? null, a.body).run();
  }
  async artifact(requestId: string, name: string): Promise<{ name: string; mediaType: string | null; hash: string | null; hashOk: boolean | null; size: number; body: Uint8Array | null } | null> {
    const r = await this.db.prepare("SELECT name, media_type, hash, hash_ok, size, body FROM artifacts WHERE request_id = ? AND name = ?").bind(requestId.toLowerCase(), name).first<{ name: string; media_type: string | null; hash: string | null; hash_ok: number | null; size: number; body: ArrayBuffer | Uint8Array | number[] | null }>();
    if (!r) return null;
    const b = r.body == null ? null : r.body instanceof Uint8Array ? r.body : Array.isArray(r.body) ? new Uint8Array(r.body) : new Uint8Array(r.body);
    return { name: r.name, mediaType: r.media_type, hash: r.hash, hashOk: r.hash_ok === null ? null : r.hash_ok === 1, size: r.size, body: b };
  }
  async artifacts(requestId: string) {
    const r = await this.db.prepare("SELECT name, media_type, hash, hash_ok, size FROM artifacts WHERE request_id = ? ORDER BY name").bind(requestId.toLowerCase()).all<{ name: string; media_type: string | null; hash: string | null; hash_ok: number | null; size: number }>();
    return r.results.map((x) => ({ name: x.name, mediaType: x.media_type, hash: x.hash, hashOk: x.hash_ok === null ? null : x.hash_ok === 1, size: x.size }));
  }
}
