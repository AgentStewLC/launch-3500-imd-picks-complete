import { hexToString, keccak256, parseEventLogs, toHex, type Address, type Hash, type TransactionReceipt } from "viem";
import { BURN, BURN_SHARE, DEVELOPER, DEV_SHARE, IMD, INTAKE, INTAKE_DEPLOY_BLOCK, JOB_ACTION, SWARM_SHARE, erc20Abi, intakeAbi, publicClient } from "./config";
import type { Game } from "./games";
import { eventsOf, scanChunks } from "./swarm";

/** One paid slip. Saved per wallet so a reload resumes instead of charging twice. */
export type Order = {
  slipId: Hash; payer: Address; games: { key: string; label: string; league: string; start: string }[]; createdAt: number;
  approveTx?: Hash; requestTx?: Hash; requestId?: Hash; devTx?: Hash; burnTx?: Hash;
  /** Set only after the transaction's receipt and its expected events verified on-chain. A bare hash is never proof of payment. */
  requestOk?: boolean; devOk?: boolean; burnOk?: boolean;
  /** Older orders were keyed by the hash of the whole job body. Kept so they still open. */
  legacyId?: Hash;
};
const KEY = "imd-picks:orders";
const all = (): Record<string, Order> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
export const ordersOf = (payer: Address) => Object.values(all()).filter((o) => o.payer.toLowerCase() === payer.toLowerCase()).sort((a, b) => b.createdAt - a.createdAt);
export const getOrder = (slipId: string, payer: Address, legacyId?: string) => {
  const a = all();
  const hit = a[`${payer.toLowerCase()}:${slipId}`];
  if (hit || !legacyId) return hit;
  const old = a[`${payer.toLowerCase()}:${legacyId}`];
  return old && !old.legacyId && old.slipId === legacyId ? old : undefined;
};
export const saveOrder = (o: Order) => { const a = all(); a[`${o.payer.toLowerCase()}:${o.slipId}`] = o; localStorage.setItem(KEY, JSON.stringify(a)); };

/** One event's identity: league path, ESPN id and start time. Odds, labels and prompt wording are not part of it. */
const eventKey = (path: string, espnId: string, start: string) => {
  const t = Date.parse(start);
  return `${path}/${espnId}@${Number.isFinite(t) ? new Date(t).toISOString() : start}`;
};
/** The selection id, the duplicate-payment key: the sorted event identities. The payer is the other half of the key. */
export const selectionId = (keys: string[]) => keccak256(toHex(`imd-picks-selection:v1|${[...new Set(keys)].sort().join("|")}`));
/** The same id recomputed from a job body already on-chain, in the current or the older body format. */
export function selectionIdOfBody(body: string) {
  const ev = eventsOf(body);
  if (!ev.length) return null;
  return selectionId(ev.map((e) => (e.path && e.espnId ? eventKey(e.path, e.espnId, e.start) : `${e.league}|${e.label}@${e.start}`)));
}

/** The job body sent to the Swarm: the JSON the IMD Intake's door takes for job.open. It carries the current line; the selection id does not. */
export function jobBody(games: Game[]) {
  const sorted = [...games].sort((a, b) => (a.key < b.key ? -1 : 1));
  const lines = sorted.map((g, i) => {
    const o = g.odds;
    const book = o && o.home !== undefined && o.away !== undefined ? ` | book ${o.provider}: away ${o.away > 0 ? "+" : ""}${o.away} home ${o.home > 0 ? "+" : ""}${o.home}${o.draw !== undefined ? ` draw ${o.draw > 0 ? "+" : ""}${o.draw}` : ""}` : "";
    return `${i + 1}. [${g.league.name}] ${g.label} | starts ${new Date(g.start).toISOString()} | espn ${g.league.path} ${g.espnId}${book}`;
  });
  const objective = [
    `IMD PICKS slip of ${sorted.length} event${sorted.length > 1 ? "s" : ""}. Research each event independently before it starts. Estimate your own probabilities; do not copy bookmaker odds.`,
    "Use specialist agents per sport, a statistical model, an advocate for each side and a critical reviewer. Weigh statistics, injuries and health, opponent quality, competition level, experience, tactics, fatigue, motivation, coaching, travel, weather, news and expert opinion. Explain why favourites lose and underdogs win here. For UFC separate undefeated regional newcomers from proven veterans and exceptional prospects.",
    "Pick nothing when there is no edge. Never guarantee a result. Cite every source with URL and access time.",
    'Deliver report.md and report.json: {generatedAt, agents:{count, roles}, games:[{espnId, league, label, start, verdict:"pick"|"no-pick", pick:{market, selection, side:"home"|"away"|"draw"|null}, probability, bookmakerProbability, edge, confidence, uncertainty, supporting[], opposing[], upsetRisk, sources:[{url, title, accessedAt}]}], parlay:{legs, probability, correlationNote, weakest}}.',
    "Events:", ...lines,
  ].join("\n");
  const body = JSON.stringify({ skill: "research-report", objective });
  return { body, slipId: selectionId(sorted.map((g) => eventKey(g.league.path, g.espnId, g.start))), legacyId: keccak256(toHex(body)), games: sorted.map((g) => ({ key: g.key, label: g.label, league: g.league.name, start: g.start })) };
}

/** Exact IMD moved from `from` to `to` in this receipt, read from the token's own Transfer logs. */
export function imdMoved(r: TransactionReceipt, from: Address, to: Address) {
  return parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: r.logs })
    .filter((l) => l.address.toLowerCase() === IMD.toLowerCase() && l.args.from.toLowerCase() === from.toLowerCase() && l.args.to.toLowerCase() === to.toLowerCase())
    .reduce((s, l) => s + l.args.value, 0n);
}
export const requestedIn = (r: TransactionReceipt) =>
  parseEventLogs({ abi: intakeAbi, eventName: "Requested", logs: r.logs }).find((l) => l.address.toLowerCase() === INTAKE.toLowerCase());

/**
 * Looks through every Requested event this payer ever sent to the Intake for the same selection: the on-chain
 * duplicate guard. Bodies are compared by their events, so a moved line or reworded brief still matches.
 * If any range cannot be read this rejects, and checkout stays closed rather than risk a second charge.
 */
export async function findOnchainDuplicate(payer: Address, slipId: Hash, legacyId?: Hash) {
  const logs = await scanChunks((fromBlock, toBlock) => publicClient.getLogs({ address: INTAKE, event: intakeAbi[4], args: { payer, action: JOB_ACTION }, fromBlock, toBlock }), INTAKE_DEPLOY_BLOCK);
  const hit = logs.find((l) => {
    if (legacyId && keccak256(l.args.body ?? "0x") === legacyId) return true;
    let text = ""; try { text = hexToString(l.args.body ?? "0x"); } catch { return false; }
    return selectionIdOfBody(text) === slipId;
  });
  if (!hit) return null;
  // The developer and burn legs that belong to that request: exact 0.25 IMD transfers from the payer after it and before the payer's next request.
  const next = logs.filter((l) => l.blockNumber > hit.blockNumber).reduce<bigint | null>((m, l) => (m === null || l.blockNumber < m ? l.blockNumber : m), null);
  const head = await publicClient.getBlockNumber();
  const to = next !== null ? next - 1n : head;
  const legs = await scanChunks((fromBlock, toBlock) => publicClient.getLogs({ address: IMD, event: erc20Abi[6], args: { from: payer, to: [DEVELOPER, BURN] }, fromBlock, toBlock }), hit.blockNumber, to);
  const leg = (dest: Address, amt: bigint) => legs.find((l) => l.args.to?.toLowerCase() === dest.toLowerCase() && l.args.value === amt && (l.blockNumber > hit.blockNumber || l.logIndex > hit.logIndex))?.transactionHash as Hash | undefined;
  return { requestId: hit.args.requestId as Hash, tx: hit.transactionHash as Hash, devTx: leg(DEVELOPER, DEV_SHARE), burnTx: leg(BURN, BURN_SHARE) };
}

export type TxState = "ok" | "pending" | "failed" | "missing";
/** What a saved hash really is on Ethereum: confirmed with the expected effect, still pending, reverted, or unknown to the chain (dropped or replaced). */
async function txState(hash: Hash, check: (r: TransactionReceipt) => boolean | Promise<boolean>): Promise<TxState> {
  const r = await publicClient.getTransactionReceipt({ hash }).catch(() => null);
  if (r) return r.status === "success" && (await check(r)) ? "ok" : "failed";
  const t = await publicClient.getTransaction({ hash }).catch(() => null);
  return t ? "pending" : "missing";
}
/** Checks the Intake.request receipt: success, a Requested event from the Intake, and at least 0.50 IMD moved by the payer. */
export async function requestReceiptOk(r: TransactionReceipt, payer: Address) {
  const ev = requestedIn(r);
  if (!ev) return false;
  const payTo = await publicClient.readContract({ address: INTAKE, abi: intakeAbi, functionName: "payTo" });
  return imdMoved(r, payer, INTAKE) + imdMoved(r, payer, payTo) >= SWARM_SHARE;
}

/**
 * Re-reads every hash an order holds and keeps only what the chain proves. Verified steps get their flag;
 * pending ones stay pending; reverted or vanished ones are cleared so the step can be retried safely.
 * Returns the reconciled order and the steps still pending.
 */
export async function reconcileOrder(o: Order): Promise<{ order: Order; pending: ("swarm" | "dev" | "burn")[] }> {
  const n: Order = { ...o };
  const pending: ("swarm" | "dev" | "burn")[] = [];
  if (n.requestTx && !n.requestOk) {
    let id: Hash | undefined;
    const st = await txState(n.requestTx, async (r) => { const ok = await requestReceiptOk(r, n.payer); if (ok) id = requestedIn(r)!.args.requestId as Hash; return ok; });
    if (st === "ok") { n.requestOk = true; n.requestId = id; }
    else if (st === "pending") pending.push("swarm");
    else { n.requestTx = undefined; n.requestId = undefined; }
  }
  for (const [step, to, amt, tx, ok] of [["dev", DEVELOPER, DEV_SHARE, "devTx", "devOk"], ["burn", BURN, BURN_SHARE, "burnTx", "burnOk"]] as const) {
    const h = n[tx];
    if (!h || n[ok]) continue;
    const st = await txState(h, (r) => imdMoved(r, n.payer, to) === amt);
    if (st === "ok") n[ok] = true;
    else if (st === "pending") pending.push(step);
    else n[tx] = undefined;
  }
  return { order: n, pending };
}

export type Outcome = { status: number; resultHash: Hash; uri: string; tx: Hash } | null;
/** The Swarm's answer, written on-chain by the plane's writer through Intake.complete. */
export async function outcomeOf(requestId: Hash, fromBlock?: bigint): Promise<Outcome> {
  const head = await publicClient.getBlockNumber();
  const start = fromBlock ?? head - 40_000n;
  for (let f = start; f <= head; f += 9_000n) {
    const logs = await publicClient.getLogs({ address: INTAKE, event: intakeAbi[5], args: { requestId }, fromBlock: f, toBlock: f + 8_999n > head ? head : f + 8_999n });
    if (logs[0]) return { status: logs[0].args.status!, resultHash: logs[0].args.resultHash!, uri: logs[0].args.uri!, tx: logs[0].transactionHash };
  }
  return null;
}
export const STATUS = ["Report delivered", "Refused by the Swarm", "Ended without a result"];
