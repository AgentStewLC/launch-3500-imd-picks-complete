/**
 * V16.3 revision: read-only ingestion of the atomic checkout customers actually pay through (ImdPicksCheckout,
 * 0x7Ab2…AeF1, `Purchased`) and of each purchase's IdentityMD Intake outcome (`Requested` with the 0.5 IMD Swarm
 * payment in the same transaction, then `Completed`). These rows drive paid-job capacity, measured latency, owner-scoped
 * archive lookup and delivery evidence. Escrow orders (keeper.ts) keep their own processing and settlement; nothing here
 * signs or sends, and no contract or payment distribution changes.
 *
 * Example: tx 0x55a96dd1…8152 (block 26,530,964) holds a `Purchased` for 14 events and an Intake `Requested` for 0.5 IMD
 * from the checkout; the escrow 0xa198…8e98 has no log in that block, which is why the escrow keeper never saw it.
 */
import { decodeEventLog, getAddress, parseAbi, type Hash, type PublicClient } from "viem";
import { checkoutAbi } from "../../src/engine/checkout-artifact.ts";
import { EXPECTED } from "../../src/engine/sdk.ts";
import { ensureSchema, type D1 } from "./store.ts";

export const CHECKOUT_ADDRESS = getAddress("0x7Ab255626b971f65CFFa1778400653B48140AeF1");
/** First block with code at the checkout address (eth_getCode bisection, 2026-12-01). */
export const CHECKOUT_FROM_BLOCK = 26_521_559n;
export const INTAKE_ADDRESS = getAddress(EXPECTED.INTAKE);
export const IMD_ADDRESS = getAddress("0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7");
export const SWARM_SHARE_WEI = 5n * 10n ** 17n;
export const intakeEvents = parseAbi([
  "event Requested(bytes32 indexed requestId, address indexed payer, bytes32 indexed action, bytes body, address callbackTarget, bytes4 callbackSelector, address asset, uint256 amount)",
  "event Completed(bytes32 indexed requestId, uint8 status, bytes32 resultHash, string uri, bool delivered)",
]);
const purchasedEvent = checkoutAbi.find((x) => x.type === "event" && x.name === "Purchased")!;

export type Purchase = { requestId: Hash; customer: string; clientOrderId: Hash; events: number; price: bigint; swarm: bigint; burn: bigint; wallet1: bigint; wallet2: bigint; bodyHash: Hash; tx: Hash; block: bigint };
export type IntakeRequest = { requestId: Hash; payer: string; asset: string; amount: bigint; tx: Hash; block: bigint };
export type IntakeCompletion = { requestId: Hash; status: number; resultHash: Hash; uri: string; delivered: boolean; tx: Hash; block: bigint };
export interface CheckoutReader {
  head(): Promise<bigint>;
  purchases(from: bigint, to: bigint): Promise<Purchase[]>;
  requests(from: bigint, to: bigint): Promise<IntakeRequest[]>;
  completions(ids: Hash[], from: bigint, to: bigint): Promise<IntakeCompletion[]>;
  blockTime(block: bigint): Promise<number>;
}

export function viemCheckoutReader(pc: PublicClient): CheckoutReader {
  return {
    head: () => pc.getBlockNumber(),
    async purchases(from, to) {
      const logs = await pc.getLogs({ address: CHECKOUT_ADDRESS, event: purchasedEvent as never, fromBlock: from, toBlock: to });
      return (logs as unknown as { args: Record<string, unknown>; transactionHash: Hash; blockNumber: bigint }[]).map((l) => { const a = l.args; return { requestId: a.requestId as Hash, customer: String(a.customer).toLowerCase(), clientOrderId: a.clientOrderId as Hash, events: Number(a.events), price: a.price as bigint, swarm: a.swarm as bigint, burn: a.burn as bigint, wallet1: a.wallet1 as bigint, wallet2: a.wallet2 as bigint, bodyHash: a.bodyHash as Hash, tx: l.transactionHash as Hash, block: l.blockNumber as bigint }; });
    },
    async requests(from, to) {
      const logs = await pc.getLogs({ address: INTAKE_ADDRESS, event: intakeEvents[0], args: { payer: CHECKOUT_ADDRESS }, fromBlock: from, toBlock: to });
      return logs.map((l) => ({ requestId: l.args.requestId as Hash, payer: String(l.args.payer).toLowerCase(), asset: String(l.args.asset).toLowerCase(), amount: l.args.amount as bigint, tx: l.transactionHash as Hash, block: l.blockNumber as bigint }));
    },
    async completions(ids, from, to) {
      if (!ids.length) return [];
      const logs = await pc.getLogs({ address: INTAKE_ADDRESS, event: intakeEvents[1], args: { requestId: ids }, fromBlock: from, toBlock: to });
      return logs.map((l) => ({ requestId: l.args.requestId as Hash, status: Number(l.args.status), resultHash: l.args.resultHash as Hash, uri: String(l.args.uri), delivered: !!l.args.delivered, tx: l.transactionHash as Hash, block: l.blockNumber as bigint }));
    },
    async blockTime(block) { return Number((await pc.getBlock({ blockNumber: block })).timestamp); },
  };
}
/** Decodes a raw receipt's logs (used by tests and the live check on the public receipt). */
export function purchasesInReceipt(logs: { address: string; topics: Hash[]; data: Hash; transactionHash: Hash; blockNumber: bigint }[]) {
  const out: { purchase?: Purchase; request?: IntakeRequest } = {};
  for (const l of logs) {
    try {
      if (getAddress(l.address) === CHECKOUT_ADDRESS) {
        const d = decodeEventLog({ abi: [purchasedEvent], topics: l.topics as [Hash, ...Hash[]], data: l.data }) as unknown as { eventName: string; args: Record<string, unknown> };
        if (d.eventName === "Purchased") { const a = d.args; out.purchase = { requestId: a.requestId as Hash, customer: String(a.customer).toLowerCase(), clientOrderId: a.clientOrderId as Hash, events: Number(a.events), price: a.price as bigint, swarm: a.swarm as bigint, burn: a.burn as bigint, wallet1: a.wallet1 as bigint, wallet2: a.wallet2 as bigint, bodyHash: a.bodyHash as Hash, tx: l.transactionHash, block: l.blockNumber }; }
      } else if (getAddress(l.address) === INTAKE_ADDRESS) {
        const d = decodeEventLog({ abi: intakeEvents, topics: l.topics as [Hash, ...Hash[]], data: l.data });
        if (d.eventName === "Requested") out.request = { requestId: d.args.requestId, payer: d.args.payer.toLowerCase(), asset: d.args.asset.toLowerCase(), amount: d.args.amount, tx: l.transactionHash, block: l.blockNumber };
      }
    } catch { /* another event */ }
  }
  return out;
}

export const CHECKOUT_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS checkout_orders (request_id TEXT PRIMARY KEY, customer TEXT NOT NULL, client_order_id TEXT, events INTEGER NOT NULL, price TEXT NOT NULL, swarm TEXT, burn TEXT, wallet1 TEXT, wallet2 TEXT, body_hash TEXT, paid_tx TEXT NOT NULL, paid_block INTEGER NOT NULL, paid_at INTEGER, intake_amount TEXT, intake_asset TEXT, intake_ok INTEGER, status TEXT NOT NULL, completed_at INTEGER, completed_tx TEXT, completed_block INTEGER, swarm_status INTEGER, uri TEXT, result_hash TEXT, delivered INTEGER, latency_sec INTEGER, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS checkout_orders_customer ON checkout_orders (customer)",
  "CREATE INDEX IF NOT EXISTS checkout_orders_status ON checkout_orders (status)",
  "CREATE TABLE IF NOT EXISTS checkout_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)",
  // V16.4 revision (additive): per-delivery archive progress. complete = 1 once the result and every file its verified
  // manifest lists are archived and hash-checked; until then the delivery stays in the retry set (oldest check first).
  "CREATE TABLE IF NOT EXISTS checkout_archive (request_id TEXT PRIMARY KEY, complete INTEGER NOT NULL, missing TEXT NOT NULL DEFAULT '[]', tries INTEGER NOT NULL DEFAULT 0, checked_at INTEGER NOT NULL)",
];
/** Researching = paid, Intake request recorded, no Completed yet. Status names mirror the site's STATUS_TEXT. */
export const OUTCOME = ["Delivered", "Refused", "Ended"] as const;
export type CheckoutRow = { request_id: string; customer: string; client_order_id: string | null; events: number; price: string; paid_tx: string; paid_block: number; paid_at: number | null; intake_amount: string | null; intake_ok: number | null; status: string; completed_at: number | null; completed_tx: string | null; swarm_status: number | null; uri: string | null; result_hash: string | null; delivered: number | null; latency_sec: number | null };

async function ensure(db: D1) { await ensureSchema(db, CHECKOUT_SCHEMA); }
const getM = async (db: D1, k: string) => (await db.prepare("SELECT v FROM checkout_meta WHERE k = ?").bind(k).first<{ v: string }>())?.v ?? null;
const setM = (db: D1, k: string, v: string) => db.prepare("INSERT INTO checkout_meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, v).run();

/**
 * One bounded ingestion pass: scans up to `windows` × `span` confirmed blocks after the cursor for Purchased, the Intake
 * Requested of the same transactions (payer = checkout; amount and asset must be exactly 0.5 IMD) and Completed for
 * every open purchase. Idempotent: rows are keyed by request id and the cursor only advances past fully read windows.
 */
export async function checkoutPass(db: D1, r: CheckoutReader, o: { nowMs?: number; span?: bigint; windows?: number; confirmations?: bigint; startBlock?: bigint; maxLag?: bigint } = {}) {
  await ensure(db);
  // Preserve the live public-RPC compatibility hotfix: small log windows, with the existing bounded catch-up loop.
  const now = o.nowMs ?? Date.now(), span = o.span ?? 10n, conf = o.confirmations ?? 2n;
  await setM(db, "lastPassAt", String(now));
  let head: bigint;
  try { head = (await r.head()) - conf; }
  catch (e) { await recordScan(db, now, null, ["head " + String((e as Error)?.name ?? "error")], o.maxLag); throw e; }
  let from = BigInt((await getM(db, "cursor")) ?? String((o.startBlock ?? CHECKOUT_FROM_BLOCK) - 1n)) + 1n;
  const out = { from, to: from - 1n, purchases: 0, completions: 0, errors: [] as string[] };
  const times = new Map<bigint, number>();
  const tsOf = async (b: bigint) => { if (!times.has(b)) times.set(b, await r.blockTime(b)); return times.get(b)!; };
  for (let w = 0; w < (o.windows ?? 20) && from <= head; w++) {
    const to = from + span - 1n > head ? head : from + span - 1n;
    try {
      const ps = await r.purchases(from, to);
      const rq = ps.length ? await r.requests(from, to) : [];
      for (const p of ps) {
        const q = rq.find((x) => x.requestId.toLowerCase() === p.requestId.toLowerCase() && x.tx.toLowerCase() === p.tx.toLowerCase());
        const ok = !!q && q.amount === SWARM_SHARE_WEI && q.asset === IMD_ADDRESS.toLowerCase() && q.payer === CHECKOUT_ADDRESS.toLowerCase();
        await db.prepare("INSERT INTO checkout_orders (request_id, customer, client_order_id, events, price, swarm, burn, wallet1, wallet2, body_hash, paid_tx, paid_block, paid_at, intake_amount, intake_asset, intake_ok, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(request_id) DO NOTHING")
          .bind(p.requestId.toLowerCase(), p.customer, p.clientOrderId, p.events, p.price.toString(), p.swarm.toString(), p.burn.toString(), p.wallet1.toString(), p.wallet2.toString(), p.bodyHash, p.tx, Number(p.block), await tsOf(p.block), q ? q.amount.toString() : null, q?.asset ?? null, ok ? 1 : 0, ok ? "Researching" : "IntakeMissing", now).run();
        out.purchases++;
      }
      const open = (await db.prepare("SELECT request_id, paid_at FROM checkout_orders WHERE status = 'Researching'").all<{ request_id: string; paid_at: number | null }>()).results;
      for (let i = 0; i < open.length; i += 50) {
        for (const c of await r.completions(open.slice(i, i + 50).map((x) => x.request_id as Hash), from, to)) {
          const row = open.find((x) => x.request_id === c.requestId.toLowerCase());
          const at = await tsOf(c.block);
          await db.prepare("UPDATE checkout_orders SET status = ?, completed_at = ?, completed_tx = ?, completed_block = ?, swarm_status = ?, uri = ?, result_hash = ?, delivered = ?, latency_sec = ?, updated_at = ? WHERE request_id = ? AND status = 'Researching'")
            .bind(OUTCOME[c.status] ?? "Ended", at, c.tx, Number(c.block), c.status, c.uri, c.resultHash, c.delivered ? 1 : 0, row?.paid_at ? at - row.paid_at : null, now, c.requestId.toLowerCase()).run();
          out.completions++;
        }
      }
      await setM(db, "cursor", to.toString());
      out.to = to; from = to + 1n;
    } catch (e) { out.errors.push(String((e as Error)?.name ?? "error")); break; }
  }
  const lag = await recordScan(db, now, head, out.errors, o.maxLag);
  return { ...out, head, lag };
}

/** V16.4 revision: blocks the atomic scanner may trail the confirmed head and still count as caught up (~10 min). */
export const CHECKOUT_MAX_LAG = 50n;
/**
 * Records one atomic scan attempt. `okAt` (the heartbeat new orders depend on) advances only when the pass read every
 * required log range without an error and its cursor is within `maxLag` blocks of the confirmed head.
 */
async function recordScan(db: D1, now: number, head: bigint | null, errors: string[], maxLag = CHECKOUT_MAX_LAG) {
  const cursor = BigInt((await getM(db, "cursor")) ?? "0");
  const lag = head === null ? null : head > cursor ? head - cursor : 0n;
  await setM(db, "errors", JSON.stringify(errors.slice(0, 10)));
  if (head !== null) await setM(db, "head", head.toString());
  if (!errors.length && lag !== null && lag <= maxLag) await setM(db, "okAt", String(now));
  return lag;
}
/** The atomic scanner's state for /health and /capacity: cursor, head, lag, last attempt, last good pass and errors. */
export async function checkoutScanState(db: D1) {
  await ensure(db);
  const rows = await db.prepare("SELECT k, v FROM checkout_meta WHERE k IN ('cursor','head','errors','lastPassAt','okAt')").all<{ k: string; v: string }>();
  const values = Object.fromEntries(rows.results.map(row => [row.k, row.v]));
  const n = (k: string) => { const v = Number(values[k] ?? 0); return Number.isFinite(v) && v > 0 ? v : null; };
  const cursor = values.cursor ?? null, head = values.head ?? null;
  let errors: string[] = [];
  try { const v: unknown = JSON.parse(values.errors ?? "[]"); errors = Array.isArray(v) && v.every(e => typeof e === "string") ? v : ["unreadable"]; } catch { errors = ["unreadable"]; }
  let lag: number | null = null;
  try { if (cursor && head) { const v = Number(BigInt(head) - BigInt(cursor)); if (Number.isFinite(v)) lag = v; } } catch { errors = [...errors, "unreadable"]; }
  return { cursor, head, lag, lastPassAt: n("lastPassAt"), okAt: n("okAt"), errors };
}

export async function checkoutOpenCount(db: D1): Promise<number> {
  await ensure(db);
  return Number((await db.prepare("SELECT COUNT(*) AS n FROM checkout_orders WHERE status = 'Researching'").first<{ n: number }>())?.n ?? 0);
}
export async function checkoutCustomerOf(db: D1, requestId: string): Promise<string | undefined> {
  await ensure(db);
  return (await db.prepare("SELECT customer FROM checkout_orders WHERE request_id = ?").bind(requestId.toLowerCase()).first<{ customer: string }>())?.customer ?? undefined;
}
export async function checkoutByCustomer(db: D1, customer: string, limit = 100) {
  await ensure(db);
  return (await db.prepare("SELECT * FROM checkout_orders WHERE customer = ? ORDER BY paid_block DESC LIMIT ?").bind(customer.toLowerCase(), limit).all<CheckoutRow>()).results.map(publicCheckout);
}
export async function checkoutRow(db: D1, requestId: string) {
  await ensure(db);
  return db.prepare("SELECT * FROM checkout_orders WHERE request_id = ?").bind(requestId.toLowerCase()).first<CheckoutRow>();
}
/** Delivered rows whose report bytes are not archived yet (the keeper archives them within its budget). */
export async function checkoutToArchive(db: D1, limit = 2) {
  await ensure(db);
  // V16.4 revision: a delivery leaves the set only when its archive is complete (result + verified manifest files), not
  // when the result row alone exists; incomplete ones rotate by their last check so one stuck file cannot starve others.
  return (await db.prepare("SELECT co.request_id, co.uri, co.result_hash FROM checkout_orders co LEFT JOIN checkout_archive ca ON ca.request_id = co.request_id WHERE co.status = 'Delivered' AND co.uri IS NOT NULL AND COALESCE(ca.complete, 0) = 0 ORDER BY COALESCE(ca.checked_at, 0), co.completed_block LIMIT ?").bind(limit).all<{ request_id: string; uri: string; result_hash: string }>()).results;
}
/** Records one archive attempt's outcome (see checkoutToArchive). */
export async function markArchive(db: D1, requestId: string, complete: boolean, missing: string[], nowMs = Date.now()) {
  await ensure(db);
  await db.prepare("INSERT INTO checkout_archive (request_id, complete, missing, tries, checked_at) VALUES (?, ?, ?, 1, ?) ON CONFLICT(request_id) DO UPDATE SET complete = excluded.complete, missing = excluded.missing, tries = checkout_archive.tries + 1, checked_at = excluded.checked_at")
    .bind(requestId.toLowerCase(), complete ? 1 : 0, JSON.stringify(missing.slice(0, 40)), nowMs).run();
}
/** Delivery evidence as served to the owner (chain facts only). */
export const publicCheckout = (r: CheckoutRow) => ({
  kind: "checkout", requestId: r.request_id, customer: r.customer, clientOrderId: r.client_order_id, events: r.events, price: r.price, paidTx: r.paid_tx, paidBlock: r.paid_block, paidAt: r.paid_at,
  intake: { amount: r.intake_amount, ok: r.intake_ok === 1 }, status: r.status, completedAt: r.completed_at, completedTx: r.completed_tx, swarmStatus: r.swarm_status, uri: r.uri, resultHash: r.result_hash, delivered: r.delivered === 1, latencySec: r.latency_sec,
});
/** Latency samples and failures from checkout outcomes (delivered = sample; refused/ended = failure). */
export async function checkoutLatency(db: D1) {
  await ensure(db);
  const rows = (await db.prepare("SELECT events, status, completed_at, latency_sec FROM checkout_orders WHERE status IN ('Delivered','Refused','Ended') ORDER BY completed_block DESC LIMIT 500").all<{ events: number; status: string; completed_at: number; latency_sec: number | null }>()).results;
  return {
    samples: rows.filter((x) => x.status === "Delivered" && typeof x.latency_sec === "number" && x.latency_sec > 0).map((x) => ({ events: x.events, seconds: x.latency_sec!, at: x.completed_at * 1000 })),
    failures: rows.filter((x) => x.status !== "Delivered").map((x) => ({ events: x.events, at: x.completed_at * 1000, kind: x.status === "Refused" ? "refused" : "failed" })),
    lastPassAt: Number((await getM(db, "lastPassAt")) ?? 0) || null,
  };
}
