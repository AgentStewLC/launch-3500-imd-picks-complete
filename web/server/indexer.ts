/**
 * IMD PICKS payment-engine indexer and keeper. Runs on Node 22.6+ directly (`node server/indexer.ts`, type stripping).
 *
 * What it does, idempotently, on every pass:
 * 1. Reads every ImdPicksEscrow event after the stored cursor (confirmations deep), and upserts one durable record per
 *    order keyed by orderId. Each log is applied once (txHash:logIndex is remembered), so a restart or a re-read of the
 *    same range changes nothing.
 *    CallbackIgnored (a late or unknown Intake callback) names no order and is kept in `ignored`, never as an order.
 * 2. Keeps outcome and retrieval state per Swarm request (`attempts[requestId]`): the order's current request (a re-run
 *    after a failure gets a fresh attempt) is checked for completion through the Intake's Completed event.
 * 3. Downloads the report from IPFS (several gateways), verifies its bytes against the on-chain hash (keccak-256 or
 *    sha-256), and, when those bytes are a delivery manifest, downloads every file it lists and checks each against
 *    its own hash. Everything is stored under DATA_DIR/reports/<requestId>/. Storage is complete only when every
 *    hashed file is saved; missing files are retried later with back-off. Retrieval never costs the customer anything.
 * 4. Optional keeper (only when KEEPER_PRIVATE_KEY is set; the key pays gas only and has no power over funds):
 *    settles delivered orders and refunds timed-out ones. Both calls are permissionless and can only pay the fixed
 *    recipients or the payer.
 * 5. Optional read-only HTTP API (PORT): /health, /orders/<orderId>, /orders?payer=0x…, /accounting.
 *
 * State is one JSON file written atomically (temp file + rename) after each pass.
 *
 * Environment:
 *   ESCROW_ADDRESS   deployed ImdPicksEscrow (required; nothing is deployed by this repository)
 *   RPC_URL          Ethereum JSON-RPC (default https://ethereum-rpc.publicnode.com)
 *   START_BLOCK      first block to scan (the escrow's deployment block)
 *   DATA_DIR         default ./imd-picks-data
 *   CONFIRMATIONS    default 3;  INTERVAL_MS default 30000;  PORT optional;  KEEPER_PRIVATE_KEY optional
 *   --once           run a single pass and exit
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createPublicClient, createWalletClient, http as rpc, keccak256, sha256, type Hash, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import { EXPECTED, accounting, escrowEvents, getOrder, isBytes32, parseEscrow, phaseOf, refund, settle, swarmProgress, verifyEscrow, type EscrowOrder } from "../src/engine/sdk.ts";

/** One stored report file: the on-chain URI's bytes, or a file a verified manifest lists. */
export type StoredFile = { name: string; path: string; bytes: number; hashOk: boolean | null; source: string };
/**
 * Report storage for one Swarm request. `complete` only when the on-chain bytes and every file the manifest hashes
 * (the required ones) are saved and verified. `missing` lists required files still to download (free retries).
 */
export type StoredReport = { path: string; bytes: number; hashOk: boolean | null; source: string; at: string; manifest: boolean; files: StoredFile[]; missing: string[]; complete: boolean };
/** Outcome and retrieval state of one Swarm request. A re-run gets its own; the earlier attempt keeps its history. */
export type Attempt = {
  requestId: Hash; block?: string; swarmStatus?: number; uri?: string; resultHash?: Hash; report?: StoredReport;
  fetchAttempts: number; nextFetchAt: number; lastError?: string;
};
export type Rec = {
  orderId: Hash; payer?: string; events?: number; clientOrderId?: Hash; requestIds: Hash[]; paidTx?: Hash; paidBlock?: string;
  status: string; phase?: string;
  /** The current request's attempt id (o.requestId); its state is attempts[requestId]. */
  current?: Hash;
  attempts: Record<string, Attempt>;
  history: { name: string; block: string; tx: Hash }[]; settledTx?: Hash; refundedTx?: Hash; retriedTx?: Hash; updatedAt: string; lastError?: string;
};
export type State = { cursor: string; seen: Record<string, true>; orders: Record<string, Rec>; ignored?: { requestId: string; selector: string; block: string; tx: string }[] };

export const GATEWAYS = ["https://ipfs.filebase.io", "https://gateway.pinata.cloud", "https://dweb.link", "https://ipfs.io"];
const hashOk = (b: Uint8Array, h?: string) => (!h || /^0x0+$/.test(h) ? null : keccak256(b) === h.toLowerCase() || sha256(b) === h.toLowerCase());

export function loadState(file: string, start: bigint): State {
  let s: State;
  try { s = JSON.parse(fs.readFileSync(file, "utf8")) as State; } catch { return { cursor: (start - 1n).toString(), seen: {}, orders: {} }; }
  return repair(s);
}
/**
 * Drops records that are not orders (an earlier version stored CallbackIgnored under "0x"), and moves records written
 * before per-request attempts existed onto them, so an old state file keeps working.
 */
export function repair(s: State): State {
  for (const [k, r] of Object.entries(s.orders)) {
    if (!isBytes32(k)) { delete s.orders[k]; continue; }
    const old = r as Rec & { uri?: string; swarmStatus?: number; resultHash?: Hash; report?: { path: string; bytes: number; hashOk: boolean | null; source: string; at: string }; fetchAttempts?: number; nextFetchAt?: number };
    r.attempts ??= {};
    r.requestIds = (r.requestIds ?? []).filter(isBytes32);
    if ("uri" in old || "swarmStatus" in old || "report" in old || "fetchAttempts" in old) {
      // The old flat fields cannot say which request they described (a re-run never replaced them), so they are
      // dropped: the next pass re-reads the current request's outcome from the Intake and stores its report again.
      delete old.uri; delete old.swarmStatus; delete old.resultHash; delete old.report; delete old.fetchAttempts; delete old.nextFetchAt;
    }
  }
  return s;
}
export function saveState(file: string, s: State) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 1));
  fs.renameSync(tmp, file); // atomic on POSIX: a crash leaves the old or the new state, never half of one
}

export async function fetchVerified(uri: string, expect: string | undefined, fetcher: typeof fetch = fetch) {
  const urls = uri.startsWith("ipfs://") ? GATEWAYS.map((g) => `${g}/ipfs/${uri.slice(7)}`) : [uri];
  const errs: string[] = [];
  for (const url of urls) {
    try {
      const res = await fetcher(url, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) { errs.push(`${new URL(url).host} HTTP ${res.status}`); continue; }
      const bytes = new Uint8Array(await res.arrayBuffer());
      const ok = hashOk(bytes, expect);
      if (ok === false) { errs.push(`${new URL(url).host} wrong bytes`); continue; }
      return { bytes, url, ok };
    } catch (e) { errs.push(`${new URL(url).host} ${String((e as Error).message).slice(0, 60)}`); }
  }
  throw new Error(errs.join("; "));
}

export type Ctx = { pc: PublicClient; escrow: `0x${string}`; dataDir: string; confirmations: bigint; keeper?: ReturnType<typeof createWalletClient>; fetcher?: typeof fetch; log?: (m: string) => void };

type ManifestFile = { name?: string; path?: string; url?: string; hash?: string; mediaType?: string; bytes?: number };
/** The Swarm delivery manifest: `{ files: [{ name|path, url, hash?, mediaType?, bytes? }] }`, as the browser reads it (src/swarm.ts). */
export function asManifest(bytes: Uint8Array): ManifestFile[] | undefined {
  let v: unknown;
  try { v = JSON.parse(new TextDecoder().decode(bytes)); } catch { return undefined; }
  if (!v || typeof v !== "object" || !Array.isArray((v as { files?: unknown }).files)) return undefined;
  return ((v as { files: unknown[] }).files.filter((f) => f && typeof f === "object") as ManifestFile[]).slice(0, 32);
}
const safeName = (i: number, n: string) => `${String(i).padStart(2, "0")}-${(n.split("/").pop() || "file").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80)}`;

/**
 * Downloads (or, with `prev`, only re-downloads what is missing) one request's report: the on-chain URI's bytes and,
 * when those are a manifest, every file it lists, each checked against its own hash. Files are written under
 * DATA_DIR/reports/<requestId>/. A file the manifest hashes is required: storage is complete only when all of those
 * are saved and verified. Files without a hash are saved when reachable but never block completion.
 */
export async function storeReport(ctx: Ctx, reqId: Hash, uri: string, resultHash: Hash | undefined, prev?: StoredReport): Promise<StoredReport> {
  const dir = path.join(ctx.dataDir, "reports", reqId);
  fs.mkdirSync(dir, { recursive: true });
  let main: Omit<StoredReport, "files" | "missing" | "complete">;
  let bytes: Uint8Array;
  if (prev) {
    bytes = new Uint8Array(fs.readFileSync(path.join(ctx.dataDir, prev.path)));
    main = { path: prev.path, bytes: prev.bytes, hashOk: prev.hashOk, source: prev.source, at: prev.at, manifest: prev.manifest };
  } else {
    const got = await fetchVerified(uri, resultHash, ctx.fetcher);
    bytes = got.bytes;
    const name = path.basename(new URL(got.url).pathname).replace(/[^A-Za-z0-9._-]/g, "_") || "report";
    fs.writeFileSync(path.join(dir, name), bytes);
    main = { path: path.join("reports", reqId, name), bytes: bytes.length, hashOk: got.ok, source: got.url, at: new Date().toISOString(), manifest: false };
  }
  const files = asManifest(bytes);
  if (!files) return { ...main, manifest: false, files: [], missing: [], complete: main.hashOk !== false };
  const out: StoredFile[] = [];
  const missing: string[] = [];
  for (const [i, f] of files.entries()) {
    const name = f.path ?? f.name ?? f.url ?? `file-${i}`;
    const had = prev?.files.find((x) => x.name === name && (x.hashOk === true || !f.hash));
    if (had) { out.push(had); continue; }
    if (!f.url) { if (f.hash) missing.push(name); continue; }
    try {
      const got = await fetchVerified(f.url, f.hash, ctx.fetcher);
      if (f.hash && got.ok !== true) throw new Error("hash not verifiable");
      const file = safeName(i, name);
      fs.writeFileSync(path.join(dir, file), got.bytes);
      out.push({ name, path: path.join("reports", reqId, file), bytes: got.bytes.length, hashOk: got.ok, source: got.url });
    } catch (e) {
      if (f.hash) missing.push(name);
      ctx.log?.(`report ${reqId}: ${name} not stored yet: ${String((e as Error).message).slice(0, 120)}`);
    }
  }
  return { ...main, manifest: true, files: out, missing, complete: missing.length === 0 };
}

const fresh = (requestId: Hash, block?: string): Attempt => ({ requestId, block, fetchAttempts: 0, nextFetchAt: 0 });

/** One idempotent pass. Returns the new state; the caller persists it. */
export async function pass(ctx: Ctx, s: State): Promise<State> {
  const log = ctx.log ?? (() => {});
  repair(s);
  const head = (await ctx.pc.getBlockNumber()) - ctx.confirmations;
  let from = BigInt(s.cursor) + 1n;
  const touched = new Set<string>();
  while (from <= head) {
    const to = from + 4_999n < head ? from + 4_999n : head;
    for (const ev of await escrowEvents(ctx.pc, ctx.escrow, from, to)) {
      const key = `${ev.tx}:${ev.logIndex}`;
      if (s.seen[key]) continue; // idempotent: each log applied once
      s.seen[key] = true;
      const a = ev.args;
      if (!ev.orderId) {
        // CallbackIgnored (a late or unknown Intake callback) names no order: recorded, never turned into one.
        (s.ignored ??= []).push({ requestId: String(a.requestId), selector: String(a.selector), block: ev.block.toString(), tx: ev.tx });
        continue;
      }
      const r: Rec = (s.orders[ev.orderId] ??= { orderId: ev.orderId, requestIds: [], status: "Submitted", attempts: {}, history: [], updatedAt: "" });
      r.history.push({ name: ev.name, block: ev.block.toString(), tx: ev.tx });
      const addReq = (id: unknown) => {
        if (!isBytes32(id)) return;
        if (!r.requestIds.includes(id)) r.requestIds.push(id);
        r.attempts[id] ??= fresh(id, ev.block.toString());
      };
      if (ev.name === "OrderPaid") { r.payer = String(a.payer); r.events = Number(a.events); r.clientOrderId = a.clientOrderId as Hash; r.paidTx = ev.tx; r.paidBlock = ev.block.toString(); addReq(a.requestId); }
      if (ev.name === "OrderRetried") { r.retriedTx = ev.tx; addReq(a.newRequestId); }
      if (ev.name === "OrderSettled") r.settledTx = ev.tx;
      if (ev.name === "OrderRefunded") r.refundedTx = ev.tx;
      touched.add(ev.orderId);
    }
    s.cursor = to.toString();
    from = to + 1n;
  }
  const now = Date.now();
  for (const r of Object.values(s.orders)) {
    const final = r.status === "Settled" || r.status === "Refunded";
    const cur = r.current ? r.attempts[r.current] : undefined;
    // A request still owes work while its outcome is unknown, or it delivered and its report is not completely stored.
    const owes = !cur || cur.swarmStatus === undefined || (cur.swarmStatus === 0 && !cur.report?.complete);
    if (!touched.has(r.orderId) && final && !owes) continue;
    const o: EscrowOrder = await getOrder(ctx.pc, ctx.escrow, r.orderId);
    r.status = o.status; r.phase = phaseOf(o); r.updatedAt = new Date().toISOString();
    if (o.status === "None" || !isBytes32(o.requestId) || /^0x0{64}$/.test(o.requestId)) continue;
    const reqId = o.requestId;
    // The order's current request selects its attempt: after a re-run, a fresh one; the first keeps its own outcome.
    if (!r.requestIds.includes(reqId)) r.requestIds.push(reqId);
    const at: Attempt = (r.attempts[reqId] ??= fresh(reqId, reqId === r.requestIds[0] ? r.paidBlock : undefined));
    r.current = reqId;
    if (at.swarmStatus === undefined) {
      const fromBlock = BigInt(at.block ?? r.paidBlock ?? "0");
      const p = await swarmProgress(ctx.pc, reqId, fromBlock);
      if (p.completed && p.status !== undefined) { at.swarmStatus = p.status; at.uri = p.uri || undefined; at.resultHash = p.resultHash; }
    }
    if (at.uri && at.swarmStatus === 0 && !at.report?.complete && now >= at.nextFetchAt) {
      try {
        at.report = await storeReport(ctx, reqId, at.uri, at.resultHash, at.report);
        if (!at.report.complete) throw new Error(`manifest files not stored yet: ${at.report.missing.join(", ")}`);
        at.lastError = undefined;
        log(`report ${reqId} stored (${at.report.bytes} bytes${at.report.manifest ? ` + ${at.report.files.length} files` : ""}, hash ${at.report.hashOk})`);
      } catch (e) {
        at.fetchAttempts++;
        at.nextFetchAt = now + Math.min(3_600_000, 15_000 * 2 ** Math.min(at.fetchAttempts, 8)); // free retries with back-off
        at.lastError = String((e as Error).message).slice(0, 300);
      }
    }
    if (ctx.keeper) {
      try {
        if (o.status === "Delivered") { r.settledTx = await settle(ctx.pc, ctx.keeper as never, ctx.escrow, r.orderId); log(`settled ${r.orderId}`); }
        else if (r.phase === "refund-available" && o.escrow > 0n) { r.refundedTx = await refund(ctx.pc, ctx.keeper as never, ctx.escrow, r.orderId); log(`refunded ${r.orderId}`); }
        const n = await getOrder(ctx.pc, ctx.escrow, r.orderId); r.status = n.status; r.phase = phaseOf(n);
        r.lastError = undefined;
      } catch (e) { r.lastError = `keeper: ${String((e as Error).message).slice(0, 200)}`; }
    }
  }
  return s;
}

function serve(port: number, file: string, ctx: Ctx) {
  http.createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    const s: State = JSON.parse(fs.readFileSync(file, "utf8"));
    const send = (code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*" }); res.end(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v))); };
    if (u.pathname === "/health") return send(200, { ok: true, cursor: s.cursor, orders: Object.keys(s.orders).length });
    if (u.pathname === "/accounting") return send(200, await accounting(ctx.pc, ctx.escrow));
    const m = u.pathname.match(/^\/orders\/(0x[0-9a-fA-F]{64})$/);
    if (m) return s.orders[m[1]] ? send(200, s.orders[m[1]]) : send(404, { error: "unknown order" });
    if (u.pathname === "/orders") { const p = u.searchParams.get("payer")?.toLowerCase(); return send(200, Object.values(s.orders).filter((r) => !p || r.payer?.toLowerCase() === p)); }
    send(404, { error: "not found" });
  }).listen(port);
}

async function main() {
  const escrow = parseEscrow(process.env.ESCROW_ADDRESS);
  if (!escrow) { console.error("ESCROW_ADDRESS is not set. The escrow is not deployed by this repository; set it after an authorized deployment."); process.exit(2); }
  const pc = createPublicClient({ chain: mainnet, transport: rpc(process.env.RPC_URL ?? "https://ethereum-rpc.publicnode.com") }) as PublicClient;
  const bad = await verifyEscrow(pc, escrow);
  if (bad.length) { console.error(`Refusing escrow ${escrow}:\n- ${bad.join("\n- ")}`); process.exit(3); }
  const dataDir = path.resolve(process.env.DATA_DIR ?? "imd-picks-data");
  const file = path.join(dataDir, "state.json");
  const key = process.env.KEEPER_PRIVATE_KEY as `0x${string}` | undefined;
  const keeper = key ? createWalletClient({ account: privateKeyToAccount(key), chain: mainnet, transport: rpc(process.env.RPC_URL ?? "https://ethereum-rpc.publicnode.com") }) : undefined;
  const ctx: Ctx = { pc, escrow, dataDir, confirmations: BigInt(process.env.CONFIRMATIONS ?? 3), keeper, log: (m) => console.log(new Date().toISOString(), m) };
  let s = loadState(file, BigInt(process.env.START_BLOCK ?? 0));
  saveState(file, s);
  if (process.env.PORT) serve(Number(process.env.PORT), file, ctx);
  const once = process.argv.includes("--once");
  const every = Number(process.env.INTERVAL_MS ?? 30_000);
  for (;;) {
    try { s = await pass(ctx, s); saveState(file, s); ctx.log!(`pass ok: cursor ${s.cursor}, ${Object.keys(s.orders).length} orders`); }
    catch (e) { console.error("pass failed (state kept, retrying):", (e as Error).message); }
    if (once) break;
    await new Promise((r) => setTimeout(r, every));
  }
  if (!process.env.PORT) process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}`) void main();
export { EXPECTED };
