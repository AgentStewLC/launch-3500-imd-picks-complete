/**
 * IMD PICKS settlement Worker (Cloudflare Workers + D1 + one Cron Trigger).
 *
 * scheduled: one keeper pass (keeper.ts): track every escrow order, retrieve and verify the Swarm report, attest and
 *   settle it, or reject and refund it, and top up eligible refunds from the reserve.
 * fetch (read-only, public chain data and hash-verified report bytes only):
 *   GET /health                      keeper freshness, configuration problems, queue
 *   GET /capacity                    whether new paid orders should be accepted now, and why not
 *   GET /latency                     measured delivery latency of verified orders (the site's dynamic deadlines)
 *   GET /auth/challenge?address=0x…  V16.2.2: a single-use sign-in message for one wallet (no gas, no transaction)
 *   POST /auth/session               {address, nonce, signature} -> a 24 h private session token for that wallet
 *   GET /orders/<orderId>            one order's tracked state            (session: the payer or an ADMIN_ADDRESSES wallet)
 *   GET /orders?payer=0x…            wallet-based recovery                (session: that payer or an admin)
 *   GET /reports/<requestId>         the archive index of one delivery    (session: the payer or an admin)
 *   GET /reports/<requestId>/<name>  archived bytes; the site re-checks every hash (session: the payer or an admin)
 * Private answers carry `cache-control: private, no-store`.
 *   POST /admin/pass                 run a pass now; requires `Authorization: Bearer <ADMIN_TOKEN>`; no CORS
 * Developer accounting is not served: it is read on chain in the site's signed-in #/admin view.
 */
import { formatEther, verifyMessage, type Hash } from "viem";
import { pass, latencyOf, safeError, archiveResult, type Budget } from "./keeper.ts";
import { checkoutPass, viemCheckoutReader, checkoutOpenCount, checkoutCustomerOf, checkoutByCustomer, checkoutRow, checkoutLatency, checkoutToArchive, markArchive, publicCheckout, checkoutScanState, CHECKOUT_MAX_LAG, type CheckoutReader } from "./checkout.ts";
import { Store, ensureSchema, type D1, type OrderDoc } from "./store.ts";
import { DEPLOYED, keeperAccount, viemChain } from "./chain.ts";
import { readSchedule, syncSchedules } from "./schedule.ts";
import { oddsResult } from "./providers.ts";

export interface Env {
  DB: D1;
  RPC_URL?: string; VERIFIER_PRIVATE_KEY?: string; ADMIN_TOKEN?: string;
  ALLOWED_ORIGINS?: string; ADMIN_ADDRESSES?: string; PAYMENTS_OPEN?: string; MAX_OPEN_ORDERS?: string; MIN_VERIFIER_WEI?: string;
  SUBREQUEST_BUDGET?: string; RATE_LIMIT_PER_MIN?: string; THESPORTSDB_KEY?: string; PANDASCORE_TOKEN?: string; SCHEDULE_DAYS?: string; SCHEDULE_SLICE?: string; STALE_MS?: string;
  /** V16.3 priority feed (secret): The Odds API. V16.5 removed Big Balls Data and SportStatsAPI (see providers.ts). */
  ODDS_API_KEY?: string; ODDS_REFRESH_H?: string; ODDS_RESERVE?: string; ARCHIVE_MAX_BYTES?: string;
  /**
   * V16.4: which payment engine new orders use. "atomic" (default): ImdPicksCheckout 0x7Ab2…AeF1 pays the Swarm, burn and
   * both developer wallets in one transaction, so new orders need no verifier key, no funded keeper and no escrow
   * settlement; the cron pass only tracks purchases and archives reports (read-only). "escrow": the old ImdPicksEscrow
   * 0xa198…8E98 flow, which still requires the verifier key and its gas. Old escrow orders are tracked in both modes.
   */
  SETTLEMENT_MODE?: string;
  /** V16.4 revision: subrequests reserved for the atomic scanner (default 16) and its allowed head lag in blocks (default 50). */
  CHECKOUT_SUBREQUESTS?: string; CHECKOUT_MAX_LAG?: string;
}
export const settlementMode = (env: Env): "atomic" | "escrow" => ((env.SETTLEMENT_MODE ?? "atomic").trim().toLowerCase() === "escrow" ? "escrow" : "atomic");
const secretsOf = (env: Env) => [env.RPC_URL, env.VERIFIER_PRIVATE_KEY, env.ADMIN_TOKEN];

/**
 * The public shape of one order (recovery and status). An explicit allow-list of chain-derived fields: nothing is
 * passed through by default, and the diagnostic error is re-sanitized (safeError) so no RPC URL, key or token can be
 * reflected, including from rows an older Worker version wrote.
 */
export function publicOrder(d: OrderDoc, secrets: (string | undefined)[] = []) {
  return {
    orderId: d.orderId, payer: d.payer, events: d.events, clientOrderId: d.clientOrderId, requestId: d.requestId, paidTx: d.paidTx, paidBlock: d.paidBlock,
    status: d.status, phase: d.phase, price: d.price, submittedAt: d.submittedAt, deliverBy: d.deliverBy, reportedAt: d.reportedAt, verifiedAt: d.verifiedAt,
    swarmStatus: d.swarmStatus, uri: d.uri, resultHash: d.resultHash, reportComplete: d.reportComplete, missing: d.missing, files: d.files, purchased: d.purchased,
    verification: d.verification, schemaErrors: d.schemaErrors, artifactsHash: d.artifactsHash, fetchAttempts: d.fetchAttempts,
    lastError: d.lastError ? safeError(d.lastError, secrets) : undefined,
    verifiedTx: d.verifiedTx, rejectedTx: d.rejectedTx, settledTx: d.settledTx, refundedTx: d.refundedTx, topUp: d.topUp, toppedUpTx: d.toppedUpTx,
    pending: d.pending ? { kind: d.pending.kind, tx: d.pending.tx, at: d.pending.at } : undefined, latencySec: d.latencySec, history: d.history,
  };
}
type Ctx = { waitUntil(p: Promise<unknown>): void };

const DEFAULT_RPC = "https://ethereum-rpc.publicnode.com";
/** V16.2.2: the same-domain preview (imdpicks-v15-preview.imd.site) is allowed by default alongside production. */
export const DEFAULT_ORIGINS = "https://imdpicks-v15-preview.imd.site,https://imdpicks.com,https://www.imdpicks.com,https://imd-picks-you-select-the-ga-e617.imd.site";
const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
const isHash = (v: string) => /^0x[0-9a-fA-F]{64}$/.test(v);
const isAddr = (v: string) => /^0x[0-9a-fA-F]{40}$/.test(v);

/** Exact origins from ALLOWED_ORIGINS, plus `https://*.<suffix>` wildcards (e.g. https://*.imd-picks.pages.dev). */
export function originAllowed(origin: string | null, list: string): boolean {
  if (!origin) return false;
  return list.split(",").map((s) => s.trim()).filter(Boolean).some((o) => {
    if (o === origin) return true;
    const m = /^https:\/\/\*\.([a-z0-9.-]+)$/i.exec(o);
    return !!m && /^https:\/\/[a-z0-9-]+\./i.test(origin) && origin.toLowerCase().endsWith(`.${m[1].toLowerCase()}`);
  });
}
function headers(env: Env, req: Request, extra: Record<string, string> = {}): Headers {
  const h = new Headers({ "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store", ...extra });
  const origin = req.headers.get("origin");
  if (originAllowed(origin, env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS)) { h.set("access-control-allow-origin", origin!); h.set("vary", "Origin"); h.set("access-control-allow-methods", "GET, POST, OPTIONS"); h.set("access-control-allow-headers", "content-type, authorization"); h.set("access-control-max-age", "86400"); }
  return h;
}
/** Chain cursors are bigint; logging a completed pass must not turn it into a failed invocation. */
export const stringifyJson = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
const json = (env: Env, req: Request, v: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(stringifyJson(v), { status, headers: headers(env, req, { "content-type": "application/json; charset=utf-8", ...extra }) });

/** Per-isolate fixed-window limiter (best effort). Add a Cloudflare WAF rate-limiting rule for a global limit. */
const hits = new Map<string, { n: number; reset: number }>();
export function limited(ip: string, perMin: number, now = Date.now()): boolean {
  const h = hits.get(ip);
  if (!h || now >= h.reset) { hits.set(ip, { n: 1, reset: now + 60_000 }); if (hits.size > 5000) hits.clear(); return false; }
  return ++h.n > perMin;
}
/** Constant-time bearer token comparison (both sides hashed first, so length leaks nothing). */
export async function authorized(req: Request, token: string | undefined): Promise<boolean> {
  if (!token || token.length < 32) return false;
  const got = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  const [a, b] = await Promise.all([got, token].map((s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

/**
 * One cron pass. V16.4 revision: in atomic mode the checkout scanner (purchases, Intake requests and outcomes of
 * ImdPicksCheckout) runs FIRST on its own subrequest budget and its own heartbeat, so the legacy escrow keeper can neither
 * starve it nor vouch for it. The legacy pass still runs afterwards for existing escrow orders (read-only without a key).
 */
export async function runPass(env: Env, deps: { chain?: import("./keeper.ts").Chain; fetcher?: typeof fetch; nowMs?: () => number; startBlock?: bigint; checkout?: CheckoutReader | null } = {}) {
  const total = num(env.SUBREQUEST_BUDGET, 45);
  const atomic = settlementMode(env) === "atomic";
  const reserve = Math.min(total, num(env.CHECKOUT_SUBREQUESTS, 16));
  const budget: Budget = { left: total };
  const store = new Store(env.DB);
  const v = deps.chain ? { chain: deps.chain, pc: null, problem: undefined } : viemChain(env.RPC_URL || DEFAULT_RPC, env.VERIFIER_PRIVATE_KEY, budget);
  const fetcher: typeof fetch = deps.fetcher ?? ((i, init) => fetch(i, init));
  const nowMs = deps.nowMs ?? Date.now;
  const reader = deps.checkout !== undefined ? deps.checkout : v.pc ? viemCheckoutReader(v.pc) : null;
  const scanErrors: string[] = [];
  let checkout: unknown;
  const scan = async () => {
    if (!reader) { scanErrors.push("checkout reader unavailable"); return; }
    try { checkout = await checkoutPass(env.DB, reader, { nowMs: nowMs(), maxLag: BigInt(Math.floor(num(env.CHECKOUT_MAX_LAG, Number(CHECKOUT_MAX_LAG)))) }); }
    catch (e) { scanErrors.push(`checkout ${safeError(e, secretsOf(env)).slice(0, 120)}`); }
    for (const x of await checkoutToArchive(env.DB).catch(() => [])) {
      if (budget.left < 3) break;
      try {
        const a = await archiveResult({ fetcher, budget, store, secrets: secretsOf(env), log: (m) => console.log(m) }, x.request_id, x.uri, x.result_hash, num(env.ARCHIVE_MAX_BYTES, 20_000_000));
        await markArchive(env.DB, x.request_id, a.complete, a.missing, nowMs());
        if (!a.complete) scanErrors.push(`checkout archive ${x.request_id.slice(0, 10)} incomplete: ${a.missing.slice(0, 3).join(", ")}`);
      } catch (e) { await markArchive(env.DB, x.request_id, false, ["result"], nowMs()).catch(() => {}); scanErrors.push(`checkout archive ${x.request_id.slice(0, 10)} ${safeError(e, secretsOf(env)).slice(0, 80)}`); }
    }
  };
  // Atomic mode: the scanner owns the first `reserve` subrequests; the legacy pass gets the rest.
  if (atomic) { await scan(); budget.left = Math.max(0, total - Math.max(reserve, total - budget.left)); }
  const r = await pass({ store, chain: v.chain, fetcher, budget, nowMs, startBlock: deps.startBlock ?? DEPLOYED.block, reserve: true, log: (m) => console.log(m), secrets: secretsOf(env), archiveMaxBytes: num(env.ARCHIVE_MAX_BYTES, 20_000_000) });
  if (r.ran) {
    await store.setMeta("keeperProblem", v.problem ?? "");
    if (v.pc && v.chain.keeper && budget.left > 0) { try { await store.setMeta("verifierWei", (await v.pc.getBalance({ address: v.chain.keeper.address as Hash })).toString()); } catch { /* next pass */ } }
    // Escrow mode keeps the old order: the checkout tracker runs after the escrow pass, when budget remains.
    if (!atomic && budget.left > 6) await scan();
  }
  (r as typeof r & { checkout?: unknown }).checkout = checkout;
  r.errors.push(...scanErrors);
  return r;
}

/**
 * Whether a new paid order should be accepted now. The site disables payment unless `accepting` is true.
 * V16.4 revision: in atomic mode the answer rests only on the atomic scanner (fresh successful heartbeat, no errors in
 * its last pass, cursor within the defined head lag) and the atomic queue; old escrow orders are reported but neither
 * vouch for nor block new atomic purchases. Escrow mode keeps the legacy keeper, key, gas and combined-queue checks.
 */
export async function capacity(env: Env, store: Store, nowMs = Date.now()) {
  const reasons: string[] = [];
  if ((env.PAYMENTS_OPEN ?? "false").trim().toLowerCase() !== "true") reasons.push("payments-switched-off");
  const mode = settlementMode(env);
  // Atomic purchases do not use the legacy signing key or its gas. Deriving that account on a read-only HTTP hot
  // path wastes the free Worker's CPU allowance and an invalid legacy key must not break atomic status reads.
  const key = mode === "escrow" ? keeperAccount(env.VERIFIER_PRIVATE_KEY) : null;
  const stale = num(env.STALE_MS, 600_000);
  const legacy = await store.metaValues(["lastPassAt", "verifierWei"]);
  const last = Number(legacy.lastPassAt ?? 0);
  const scan = await checkoutScanState(store.db as D1);
  const escrowQueue = await store.openCount();
  const checkoutQueue = await checkoutOpenCount(store.db as D1);
  const wei = mode === "escrow" ? BigInt(legacy.verifierWei ?? "0") : 0n;
  if (mode === "atomic") {
    if (!scan.okAt || nowMs - scan.okAt > stale) reasons.push("checkout-scanner-not-running");
    if (scan.errors.length) reasons.push("checkout-scanner-failing");
    if (scan.lag === null || scan.lag > num(env.CHECKOUT_MAX_LAG, Number(CHECKOUT_MAX_LAG))) reasons.push("checkout-scanner-behind");
  } else {
    if (!key?.account) reasons.push("verifier-key-not-configured");
    if (!last || nowMs - last > stale) reasons.push("keeper-not-running");
    if (key?.account && wei < BigInt(Math.floor(num(env.MIN_VERIFIER_WEI, 2e15)))) reasons.push("verifier-gas-low");
  }
  const queue = mode === "atomic" ? checkoutQueue : escrowQueue + checkoutQueue;
  const maxOpen = num(env.MAX_OPEN_ORDERS, 8);
  if (queue >= maxOpen) reasons.push("queue-full");
  return { accepting: reasons.length === 0, reasons, queue, maxOpen, at: nowMs, mode, checkout: DEPLOYED_CHECKOUT, scanner: scan, escrowQueue, checkoutQueue, lastPassAt: (mode === "atomic" ? scan.okAt : last) || null, legacyPassAt: last || null, verifierEth: key?.account ? formatEther(wei) : null, escrow: DEPLOYED.escrow, chainId: DEPLOYED.chainId };
}

/** Largest admission-check payload forwarded: the Intake body limit plus the {action, input} wrapper. */
export const ADMISSION_MAX_BYTES = 20_000;
export const ADMISSION_URL = "https://api.imd.fun/requests/check";
/**
 * V16.1.1: the free admission check for the browser. api.imd.fun refuses browser origins on /requests/check, so the site
 * posts the exact proposed job.open body here and the Worker forwards it unchanged (server-side, no key, no state). Only
 * the {action:"job.open", input} shape is forwarded; the answer's status and JSON come back as they are.
 */
export async function admissionProxy(text: string, fetcher: typeof fetch = (i, init) => fetch(i, init)): Promise<[unknown, number]> {
  if (new TextEncoder().encode(text).length > ADMISSION_MAX_BYTES) return [{ error: "too_large", detail: "the payload is larger than a job body can be" }, 413];
  let v: { action?: unknown; input?: unknown };
  try { v = JSON.parse(text); } catch { return [{ error: "invalid_request", detail: "not JSON" }, 400]; }
  if (!v || v.action !== "job.open" || !v.input || typeof v.input !== "object") return [{ error: "invalid_request", detail: "only {action:\"job.open\", input} is checked" }, 400];
  try {
    const r = await fetcher(ADMISSION_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "job.open", input: v.input }), signal: AbortSignal.timeout(15_000) });
    // V16.2.1: only a JSON object is relayed. HTML or other non-JSON, and a 2xx answer without the job.open decision
    // shape (blockers array), become 502 so no caller can mistake a transport success for an admission decision.
    const j = await r.json().catch(() => undefined) as Record<string, unknown> | undefined;
    if (!j || typeof j !== "object" || Array.isArray(j)) return [{ error: "bad_gateway", detail: `admission answered HTTP ${r.status} without JSON` }, 502];
    if (r.ok && !Array.isArray(j.blockers)) return [{ error: "bad_gateway", detail: `admission answered HTTP ${r.status} without a job.open decision` }, 502];
    // V16.2.2: a 2xx answer with no blockers is relayed only when it is a well-formed job.open plan (see planValid).
    if (r.ok && !(j.blockers as unknown[]).length && !planValid(j)) return [{ error: "bad_gateway", detail: `admission answered HTTP ${r.status} with a malformed job.open plan` }, 502];
    return [j, r.ok ? 200 : r.status];
  } catch (e) { return [{ error: "unreachable", detail: safeError(e).slice(0, 120) }, 502]; }
}

/**
 * V16.2.2: the affirmative job.open answer as api.imd.fun returns it: action "job.open", a non-empty string `kind`, and a
 * non-empty `plan` whose every stage is an object with a non-empty string title and skill and a stage number or name.
 * The site applies the same check (src/orders.ts admissionDecision).
 */
export function planValid(j: Record<string, unknown>): boolean {
  if (j.action !== "job.open" || typeof j.kind !== "string" || !j.kind.trim() || !Array.isArray(j.plan) || !j.plan.length) return false;
  const str = (v: unknown) => typeof v === "string" && v.trim() !== "";
  return j.plan.every((x) => !!x && typeof x === "object" && !Array.isArray(x) && str((x as Record<string, unknown>).title) && str((x as Record<string, unknown>).skill)
    && (str((x as Record<string, unknown>).stage) || (typeof (x as Record<string, unknown>).stage === "number" && Number.isFinite((x as Record<string, unknown>).stage))));
}

/* ---------- V16.2.2 wallet sessions: private orders and archives need a signed wallet, verified server-side ---------- */
export const AUTH_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS auth_challenges (nonce TEXT PRIMARY KEY, address TEXT NOT NULL, message TEXT NOT NULL, expires INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, address TEXT NOT NULL, expires INTEGER NOT NULL)",
];
const CHALLENGE_MS = 10 * 60_000, SESSION_MS = 24 * 3600_000;
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
async function authInit(db: D1) { await ensureSchema(db, AUTH_SCHEMA); }
/** The exact text the wallet signs. It names the wallet, the site origin, the nonce and the expiry; it approves nothing. */
export const challengeText = (address: string, origin: string, nonce: string, issued: number, expires: number) =>
  `IMD PICKS private dashboard sign-in\n\nWallet: ${address.toLowerCase()}\nSite: ${origin}\nNonce: ${nonce}\nIssued: ${new Date(issued).toISOString()}\nExpires: ${new Date(expires).toISOString()}\n\nSigning proves you control this wallet. It costs no gas and approves no transaction or token spending.`;
export async function issueChallenge(db: D1, address: string, origin: string, now = Date.now()) {
  await authInit(db);
  const nonce = randomHex(16), expires = now + CHALLENGE_MS;
  const message = challengeText(address, origin || "unknown origin", nonce, now, expires);
  await db.prepare("DELETE FROM auth_challenges WHERE expires < ?").bind(now).run();
  await db.prepare("INSERT INTO auth_challenges (nonce, address, message, expires) VALUES (?, ?, ?, ?)").bind(nonce, address.toLowerCase(), message, expires).run();
  return { nonce, message, expiresAt: new Date(expires).toISOString() };
}
/**
 * Verifies the signature over the stored single-use challenge (EOA personal_sign) and opens a session for that wallet.
 * V16.4 revision: the challenge is bound to the origin that asked for it (the session request must come from the same,
 * allowed origin), and it is consumed atomically: one DELETE that matches the nonce, wallet, origin-bound message and
 * expiry must remove exactly one row before a token is issued, so two overlapping completions can open one session only.
 */
export async function openSession(db: D1, body: { address?: unknown; nonce?: unknown; signature?: unknown }, now = Date.now(), verify: typeof verifyMessage = verifyMessage, origin: string | null = null, allowed: string = DEFAULT_ORIGINS): Promise<[unknown, number]> {
  await authInit(db);
  const address = String(body.address ?? ""), nonce = String(body.nonce ?? ""), signature = String(body.signature ?? "");
  if (!isAddr(address) || !/^[0-9a-f]{32}$/.test(nonce) || !/^0x[0-9a-fA-F]{130,}$/.test(signature)) return [{ error: "invalid_request" }, 400];
  if (!originAllowed(origin, allowed)) return [{ error: "origin_not_allowed" }, 403];
  const c = await db.prepare("SELECT address, message, expires FROM auth_challenges WHERE nonce = ?").bind(nonce).first<{ address: string; message: string; expires: number }>();
  if (!c || c.expires < now || c.address !== address.toLowerCase()) return [{ error: "challenge_expired" }, 401];
  // The stored message must name this wallet, this origin and this nonce (it was written by issueChallenge for them).
  const f = challengeFields(c.message);
  if (f.wallet !== address.toLowerCase() || f.site !== origin || f.nonce !== nonce) return [{ error: "challenge_origin_mismatch" }, 401];
  // Single use: exactly one row must be consumed by this request before the signature is even checked; a concurrent or
  // repeated completion consumes zero rows and is refused, and a failed signature burns the nonce too.
  const del = await db.prepare("DELETE FROM auth_challenges WHERE nonce = ? AND address = ? AND message = ? AND expires >= ?").bind(nonce, address.toLowerCase(), c.message, now).run();
  if ((del.meta?.changes ?? 0) !== 1) return [{ error: "challenge_used" }, 401];
  let ok = false;
  try { ok = await verify({ address: address as Hash, message: c.message, signature: signature as Hash }); } catch { ok = false; }
  if (!ok) return [{ error: "bad_signature" }, 401];
  const token = randomHex(32), expires = now + SESSION_MS;
  await db.prepare("DELETE FROM auth_sessions WHERE expires < ?").bind(now).run();
  await db.prepare("INSERT INTO auth_sessions (token_hash, address, expires) VALUES (?, ?, ?)").bind(await sha(token), address.toLowerCase(), expires).run();
  return [{ token, address: address.toLowerCase(), expiresAt: new Date(expires).toISOString() }, 200];
}
/** The wallet, site, nonce and expiry a challenge message names (the same parser the site uses before signing). */
export function challengeFields(message: string) {
  const g = (k: string) => new RegExp(`^${k}: (.+)$`, "m").exec(message)?.[1]?.trim() ?? null;
  const exp = Date.parse(g("Expires") ?? "");
  return { wallet: g("Wallet"), site: g("Site"), nonce: g("Nonce"), expires: Number.isFinite(exp) ? exp : null };
}
/** The wallet a bearer session token belongs to, or null (missing, unknown or expired). */
export async function sessionWallet(db: D1, req: Request, now = Date.now()): Promise<string | null> {
  const tok = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!tok) return null;
  await authInit(db);
  const r = await db.prepare("SELECT address, expires FROM auth_sessions WHERE token_hash = ?").bind(await sha(tok)).first<{ address: string; expires: number }>();
  return r && r.expires >= now ? r.address : null;
}
/** V16.4: the atomic checkout new orders pay through (ImdPicksCheckout on Ethereum chain 1). Reported by /capacity. */
export const DEPLOYED_CHECKOUT = "0x7Ab255626b971f65CFFa1778400653B48140AeF1";
export const isAdmin = (env: Env, wallet: string | null) => !!wallet && (env.ADMIN_ADDRESSES ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(isAddr).includes(wallet);
const PRIVATE = { "cache-control": "private, no-store", vary: "Origin, Authorization" };

export default {
  async scheduled(_e: unknown, env: Env, ctx: Ctx) {
    ctx.waitUntil(runPass(env).then((r) => console.log(stringifyJson(r))));
    // V16.2: a separate, bounded schedule slice (own subrequests; a feed failure never touches settlement).
    ctx.waitUntil(syncSchedules(env.DB as never, env).then((r) => console.log(JSON.stringify({ schedule: r })), (e) => console.log(JSON.stringify({ scheduleError: String((e as Error)?.message ?? e).slice(0, 200) }))));
  },

  async fetch(req: Request, env: Env, ctx: Ctx): Promise<Response> {
    try {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(env, req) });
    const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
    if (limited(ip, num(env.RATE_LIMIT_PER_MIN, 120))) return json(env, req, { error: "rate limited" }, 429, { "retry-after": "60" });
    const p = url.pathname.replace(/\/+$/, "") || "/";

    if (p === "/admin/pass") {
      if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
      if (!(await authorized(req, env.ADMIN_TOKEN))) return new Response("unauthorized", { status: 401 });
      const r = await runPass(env);
      return new Response(stringifyJson(r), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }
    if (p === "/auth/challenge") {
      const address = url.searchParams.get("address") ?? "";
      if (req.method !== "GET" || !isAddr(address)) return json(env, req, { error: "address required" }, 400, PRIVATE);
      // V16.4 revision: a challenge is issued only to an allowed site origin and names that origin (domain-bound).
      const origin = req.headers.get("origin");
      if (!originAllowed(origin, env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS)) return json(env, req, { error: "origin_not_allowed" }, 403, PRIVATE);
      return json(env, req, await issueChallenge(env.DB, address, origin!), 200, PRIVATE);
    }
    if (p === "/auth/session") {
      if (req.method !== "POST") return json(env, req, { error: "method not allowed" }, 405);
      let b: Record<string, unknown> = {};
      try { b = JSON.parse(await req.text()) as Record<string, unknown>; } catch { /* invalid below */ }
      return json(env, req, ...(await openSession(env.DB, b ?? {}, Date.now(), verifyMessage, req.headers.get("origin"), env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS)), PRIVATE);
    }
    if (p === "/admission/check") {
      if (req.method !== "POST") return json(env, req, { error: "method not allowed" }, 405);
      return json(env, req, ...(await admissionProxy(await req.text())));
    }
    if (req.method !== "GET" && req.method !== "HEAD") return json(env, req, { error: "method not allowed" }, 405);
    // Public admission and wallet authentication do not need legacy settlement tables. Initialize them only for the
    // routes that read those tables; schedule/result providers own their own schemas as before.
    if (p === "/schedule") return json(env, req, await readSchedule(env.DB as never, url.searchParams.get("sport")), 200, { "cache-control": "public, max-age=60" });
    { const mr = /^\/results\/oddsapi\/([^/]{1,100})$/.exec(p); if (mr) return json(env, req, ...(await oddsResult(env.DB as never, env, decodeURIComponent(mr[1]))), { "cache-control": "public, max-age=300" }); }
    const store = new Store(env.DB);
    await store.init();

    if (p === "/" || p === "/health") {
      const c = await capacity(env, store);
      const problem = (await store.meta("keeperProblem")) || null;
      const legacyErrors = (JSON.parse((await store.meta("lastErrors")) ?? "[]") as string[]).map((x) => safeError(String(x), secretsOf(env)));
      const legacy = { ok: !!c.legacyPassAt && Date.now() - c.legacyPassAt <= num(env.STALE_MS, 600_000), keeperProblem: problem, head: await store.meta("head"), cursor: await store.meta("cursor"), lastPassAt: c.legacyPassAt, queue: c.escrowQueue, lastErrors: legacyErrors };
      // V16.4 revision: in atomic mode health is the atomic scanner's (recovery of new purchases depends on it alone).
      const scannerReasons = c.reasons.filter((x) => x.startsWith("checkout-scanner"));
      const healthy = c.mode === "atomic" ? scannerReasons.length === 0 : legacy.ok;
      const body = c.mode === "atomic"
        ? { ok: healthy, mode: c.mode, problems: scannerReasons, head: c.scanner.head, cursor: c.scanner.cursor, lag: c.scanner.lag, lastPassAt: c.scanner.lastPassAt, lastOkAt: c.scanner.okAt, queue: c.checkoutQueue, lastErrors: c.scanner.errors.map((x) => safeError(String(x), secretsOf(env))), legacy }
        : { ...legacy, ok: healthy, mode: c.mode };
      return json(env, req, body, healthy ? 200 : 503);
    }
    if (p === "/capacity") return json(env, req, await capacity(env, store), 200, { "cache-control": "public, max-age=20" });
    if (p === "/latency") {
      // V16.3 revision: measured from escrow deliveries and from atomic-checkout Purchased -> Intake Completed.
      const l = latencyOf(await store.latencyRows(), Number((await store.meta("lastPassAt")) ?? 0) || null);
      const c = await checkoutLatency(env.DB);
      return json(env, req, { ...l, samples: [...l.samples, ...c.samples], failures: [...l.failures, ...c.failures], queue: l.queue + (await checkoutOpenCount(env.DB)), source: `${l.source}; ImdPicksCheckout Purchased -> Intake Completed (delivered = sample)` }, 200, { "cache-control": "public, max-age=30" });
    }
    // V16.2.2: everything below is private to the paying wallet (or a configured admin wallet) with a verified session.
    const who = /^\/(orders|reports)(\/|$)/.test(p) ? await sessionWallet(env.DB, req) : null;
    const deny = (why: string, status: number) => json(env, req, { error: why }, status, PRIVATE);
    const may = (payer: string | undefined) => !!who && (isAdmin(env, who) || (!!payer && payer.toLowerCase() === who));
    const payerOfRequest = async (rid: string) => (await env.DB.prepare("SELECT payer FROM orders WHERE request_id = ? OR request_id = ?").bind(rid, rid.toLowerCase()).first<{ payer: string | null }>())?.payer ?? (await checkoutCustomerOf(env.DB, rid));
    if (p === "/orders") {
      const payer = url.searchParams.get("payer") ?? "";
      if (!isAddr(payer)) return json(env, req, { error: "payer must be an address" }, 400, PRIVATE);
      if (!who) return deny("wallet_session_required", 401);
      if (!may(payer)) return deny("forbidden", 403);
      return json(env, req, { payer: payer.toLowerCase(), orders: (await store.byPayer(payer)).map((d) => publicOrder(d, secretsOf(env))), checkout: await checkoutByCustomer(env.DB, payer) }, 200, PRIVATE);
    }
    let m = /^\/orders\/(0x[0-9a-fA-F]{64})$/.exec(p);
    if (m) {
      if (!who) return deny("wallet_session_required", 401);
      const d = await store.get(m[1]);
      // An unknown order and another wallet's order answer the same, so ids cannot be probed.
      if (d) return may(d.payer) ? json(env, req, publicOrder(d, secretsOf(env)), 200, PRIVATE) : deny("unknown order", 404);
      // V16.3 revision: an atomic-checkout purchase by its request id (delivery evidence, owner or admin only).
      const c = await checkoutRow(env.DB, m[1]);
      return c && may(c.customer) ? json(env, req, publicCheckout(c), 200, PRIVATE) : deny("unknown order", 404);
    }
    m = /^\/reports\/(0x[0-9a-fA-F]{64})$/.exec(p);
    if (m) {
      if (!who) return deny("wallet_session_required", 401);
      if (!may(await payerOfRequest(m[1]))) return deny("not archived", 404);
      const files = await store.artifacts(m[1]); return files.length ? json(env, req, { requestId: m[1].toLowerCase(), files }, 200, PRIVATE) : deny("not archived", 404);
    }
    m = /^\/reports\/(0x[0-9a-fA-F]{64})\/([^/]{1,200})$/.exec(p);
    if (m && isHash(m[1])) {
      if (!who) return deny("wallet_session_required", 401);
      if (!may(await payerOfRequest(m[1]))) return deny("not archived", 404);
      const name = decodeURIComponent(m[2]);
      let a = await store.artifact(m[1], name);
      if (!a) { const list = await store.artifacts(m[1]); const hit = list.find((f) => f.name.split("/").pop() === name); if (hit) a = await store.artifact(m[1], hit.name); }
      // Only bytes whose hash verified (or that had no hash to check) are served; the site checks them again.
      if (!a?.body || a.hashOk === false) return json(env, req, { error: "not archived" }, 404);
      return new Response(a.body as unknown as BodyInit, { headers: headers(env, req, { "content-type": a.mediaType || "application/octet-stream", ...PRIVATE, "content-security-policy": "default-src 'none'; sandbox" }) });
    }
    void ctx;
    return json(env, req, { error: "not found" }, 404);
    } catch (error) {
      // Database/runtime failures must remain readable by the allowed site, without exposing configuration or
      // accidentally admitting a purchase. CPU-limit termination itself still requires the hot-path work reduction.
      console.error(stringifyJson({ serviceError: safeError(error, secretsOf(env)) }));
      if (new URL(req.url).pathname.replace(/\/+$/, "") === "/admin/pass")
        return new Response(stringifyJson({ error: "service_unavailable" }), { status: 503, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" } });
      return json(env, req, { error: "service_unavailable" }, 503, { "cache-control": "private, no-store" });
    }
  },
};
