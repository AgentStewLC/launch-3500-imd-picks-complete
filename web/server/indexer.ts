/**
 * IMD PICKS payment-engine indexer and keeper. Runs on Node 22.6+ directly (`node server/indexer.ts`, type stripping).
 *
 * What it does, idempotently, on every pass:
 * 1. Reads every ImdPicksEscrow event after the stored cursor (confirmations deep), and upserts one durable record per
 *    order keyed by orderId. Each log is applied once (txHash:logIndex is remembered), so a restart or a re-read of the
 *    same range changes nothing.
 * 2. For orders whose Swarm request completed, reads the Intake's Completed event for the URI and result hash.
 * 3. Downloads the report from IPFS (several gateways), verifies its bytes against the on-chain hash (keccak-256 or
 *    sha-256), and stores it permanently under DATA_DIR/reports/<requestId>/. Failed downloads are retried later with
 *    back-off. Retrieval never costs the customer anything.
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
import { EXPECTED, accounting, escrowEvents, getOrder, parseEscrow, phaseOf, refund, settle, swarmProgress, verifyEscrow, type EscrowOrder } from "../src/engine/sdk.ts";

export type Rec = {
  orderId: Hash; payer?: string; events?: number; clientOrderId?: Hash; requestIds: Hash[]; paidTx?: Hash; paidBlock?: string;
  status: string; phase?: string; resultHash?: Hash; uri?: string; swarmStatus?: number;
  report?: { path: string; bytes: number; hashOk: boolean | null; source: string; at: string };
  fetchAttempts: number; nextFetchAt: number; lastError?: string;
  history: { name: string; block: string; tx: Hash }[]; settledTx?: Hash; refundedTx?: Hash; updatedAt: string;
};
export type State = { cursor: string; seen: Record<string, true>; orders: Record<string, Rec> };

export const GATEWAYS = ["https://ipfs.filebase.io", "https://gateway.pinata.cloud", "https://dweb.link", "https://ipfs.io"];
const hashOk = (b: Uint8Array, h?: string) => (!h || /^0x0+$/.test(h) ? null : keccak256(b) === h.toLowerCase() || sha256(b) === h.toLowerCase());

export function loadState(file: string, start: bigint): State {
  try { return JSON.parse(fs.readFileSync(file, "utf8")) as State; } catch { return { cursor: (start - 1n).toString(), seen: {}, orders: {} }; }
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

/** One idempotent pass. Returns the new state; the caller persists it. */
export async function pass(ctx: Ctx, s: State): Promise<State> {
  const log = ctx.log ?? (() => {});
  const head = (await ctx.pc.getBlockNumber()) - ctx.confirmations;
  let from = BigInt(s.cursor) + 1n;
  const touched = new Set<string>();
  while (from <= head) {
    const to = from + 4_999n < head ? from + 4_999n : head;
    for (const ev of await escrowEvents(ctx.pc, ctx.escrow, from, to)) {
      const key = `${ev.tx}:${ev.logIndex}`;
      if (s.seen[key]) continue; // idempotent: each log applied once
      s.seen[key] = true;
      const r: Rec = (s.orders[ev.orderId] ??= { orderId: ev.orderId, requestIds: [], status: "Submitted", fetchAttempts: 0, nextFetchAt: 0, history: [], updatedAt: "" });
      r.history.push({ name: ev.name, block: ev.block.toString(), tx: ev.tx });
      const a = ev.args;
      if (ev.name === "OrderPaid") { r.payer = String(a.payer); r.events = Number(a.events); r.clientOrderId = a.clientOrderId as Hash; r.paidTx = ev.tx; r.paidBlock = ev.block.toString(); if (!r.requestIds.includes(a.requestId as Hash)) r.requestIds.push(a.requestId as Hash); }
      if (ev.name === "OrderRetried" && !r.requestIds.includes(a.newRequestId as Hash)) r.requestIds.push(a.newRequestId as Hash);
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
    const needsReport = !r.report?.hashOk && r.requestIds.length > 0;
    if (!touched.has(r.orderId) && final && !needsReport) continue;
    const o: EscrowOrder = await getOrder(ctx.pc, ctx.escrow, r.orderId);
    r.status = o.status; r.phase = phaseOf(o); r.updatedAt = new Date().toISOString();
    const reqId = o.requestId;
    if (!r.uri && r.paidBlock) {
      const p = await swarmProgress(ctx.pc, reqId, BigInt(r.paidBlock));
      if (p.completed) { r.swarmStatus = p.status; r.uri = p.uri || undefined; r.resultHash = p.resultHash; }
    }
    if (r.uri && r.swarmStatus === 0 && !r.report?.hashOk && now >= r.nextFetchAt) {
      try {
        const got = await fetchVerified(r.uri, r.resultHash, ctx.fetcher);
        const dir = path.join(ctx.dataDir, "reports", reqId);
        fs.mkdirSync(dir, { recursive: true });
        const name = path.basename(new URL(got.url).pathname) || "report";
        fs.writeFileSync(path.join(dir, name), got.bytes);
        r.report = { path: path.join("reports", reqId, name), bytes: got.bytes.length, hashOk: got.ok, source: got.url, at: new Date().toISOString() };
        r.lastError = undefined;
        log(`report ${reqId} stored (${got.bytes.length} bytes, hash ${got.ok})`);
      } catch (e) {
        r.fetchAttempts++;
        r.nextFetchAt = now + Math.min(3_600_000, 15_000 * 2 ** Math.min(r.fetchAttempts, 8)); // free retries with back-off
        r.lastError = String((e as Error).message).slice(0, 300);
      }
    }
    if (ctx.keeper) {
      try {
        if (o.status === "Delivered") { r.settledTx = await settle(ctx.pc, ctx.keeper as never, ctx.escrow, r.orderId); log(`settled ${r.orderId}`); }
        else if (r.phase === "refund-available" && o.escrow > 0n) { r.refundedTx = await refund(ctx.pc, ctx.keeper as never, ctx.escrow, r.orderId); log(`refunded ${r.orderId}`); }
        const n = await getOrder(ctx.pc, ctx.escrow, r.orderId); r.status = n.status; r.phase = phaseOf(n);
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
