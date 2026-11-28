import { TransactionNotFoundError, TransactionReceiptNotFoundError, hexToString, keccak256, parseEventLogs, toHex, type Address, type Hash, type TransactionReceipt } from "viem";
import { BURN, BURN_SHARE, DEVELOPER, DEV_SHARE, IMD, INTAKE, INTAKE_DEPLOY_BLOCK, JOB_ACTION, SWARM_SHARE, erc20Abi, intakeAbi, publicClient } from "./config";
import type { Game } from "./games";
import { eventsOf, legRequestId, objectiveOf, scanChunks } from "./swarm";
import { cleanQuestion } from "./prefs";

/** One paid slip. Saved per wallet so a reload resumes instead of charging twice. */
export type Order = {
  slipId: Hash; payer: Address; games: { key: string; label: string; league: string; start: string }[]; createdAt: number;
  approveTx?: Hash; requestTx?: Hash; requestId?: Hash; devTx?: Hash; burnTx?: Hash;
  /** Set only after the transaction's receipt and its expected events verified on-chain. A bare hash is never proof of payment. */
  requestOk?: boolean; devOk?: boolean; burnOk?: boolean;
  /** The nonce each sent transaction used, so a dropped or replaced one can be proven before its hash is forgotten. */
  nonces?: { swarm?: number; dev?: number; burn?: number };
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
  const q = questionOf(body);
  return selectionId([...ev.map((e) => (e.path && e.espnId ? eventKey(e.path, e.espnId, e.start) : `${e.league}|${e.label}@${e.start}`)), ...questionKey(q)]);
}
const Q_PREFIX = "Follow-up question from the customer: ";
/** The follow-up question carried by a job body, if any. */
export const questionOf = (body: string) => new RegExp(`(?:^|\\n)${Q_PREFIX}(.+)`).exec(objectiveOf(body))?.[1]?.trim() ?? "";
/** A follow-up question makes a different analysis, so it joins the duplicate key; without one the key is unchanged. */
const questionKey = (q: string) => (q ? [`question:${keccak256(toHex(q))}`] : []);

/** The job body sent to the Swarm: the JSON the IMD Intake's door takes for job.open. It carries the current line; the selection id does not. */
export function jobBody(games: Game[], question = "", feedback = "") {
  const q = cleanQuestion(question);
  const sorted = [...games].sort((a, b) => (a.key < b.key ? -1 : 1));
  const lines = sorted.map((g, i) => {
    const o = g.odds;
    const book = o && o.home !== undefined && o.away !== undefined ? ` | book ${o.provider}: away ${o.away > 0 ? "+" : ""}${o.away} home ${o.home > 0 ? "+" : ""}${o.home}${o.draw !== undefined ? ` draw ${o.draw > 0 ? "+" : ""}${o.draw}` : ""}` : "";
    const line = o?.details ? ` | ${o.details}` : "";
    const total = o?.overUnder !== undefined ? ` | total ${o.overUnder}` : "";
    return `${i + 1}. [${g.league.name}] ${g.label} | starts ${new Date(g.start).toISOString()} | espn ${g.league.path} ${g.espnId}${book}${line}${total}`;
  });
  const objective = [
    `IMD PICKS slip of ${sorted.length} event${sorted.length > 1 ? "s" : ""}. Research each event independently before it starts and reach your own evidence-based conclusion. Estimate your own probabilities; never copy or anchor on bookmaker odds, and never follow a single statistic blindly.`,
    "Use independent specialist agents per sport, a statistical model, an advocate for each side, a critical reviewer who attacks the leading view, and a mandatory final consensus that states where the agents disagreed. Scale the depth of research to the budget of this job and say what was not checked.",
    "Investigate playing styles, momentum, recent performances, injuries and health, opponent quality, competition level, experience, tactics, fatigue, recovery and schedule density, coaching, motivation, travel, weather, news and overlooked contextual factors.",
    "UFC: evaluate striking, wrestling, grappling, cardio, durability, fight IQ, defensive weaknesses, stylistic compatibility and each fighter's paths to victory. Veterans sometimes beat undefeated prospects and exceptional newcomers can dominate veterans; never favour either automatically. Apply equally careful contextual reasoning to every sport.",
    "Sport-specific: NHL starting goalies, special teams, back-to-backs and travel; NFL quarterback health, offensive and defensive line matchups, weather and rest; NBA rest, back-to-backs, rotation minutes and pace; MLB starting pitchers, bullpen usage, park and weather; tennis surface, serve and return, fatigue from earlier rounds and retirements; football (soccer) expected lineups, rotation, xG trends, home advantage and fixture congestion.",
    "Markets: do not stop at the winner. Independently evaluate the markets available for each event (moneyline or 1X2, spread or handicap, puck or run line, totals over/under, team totals, goalscorers, touchdown scorers, player statistics, UFC method of victory and rounds, tennis sets and games). For each, give your probability, the bookmaker's implied probability at the price you observed and the expected value. Name separately the selection with the highest probability and the one with the best value; they are often different. Compare risk, uncertainty and data quality, and flag correlated selections.",
    "Calibrate: compare your probabilities with how similar past calls resolved, without hindsight or information published after this request. For each event name the most probable winner when the evidence permits, separately from statistical value against the bookmaker. Say \"insufficient evidence\" instead of inventing certainty. Pick nothing when there is no edge. Never guarantee a result. Cite every source with URL and access time.",
    ...(feedback ? [`IMD PICKS verified record so far, settled before this request (use it to correct systematic bias, never to copy): ${feedback}`] : []),
    'Deliver report.md and report.json: {generatedAt, agents:{count, roles}, games:[{espnId, league, label, start, verdict:"pick"|"no-pick"|"insufficient-evidence", likelyWinner, winnerProbability, pick:{market, selection, line, side:"home"|"away"|"draw"|null}, probability, bookmakerProbability, edge, confidence, uncertainty, dataQuality, supporting[], opposing[], upsetRisk, markets:[{market, selection, line, odds, probability, bookmakerProbability, value, confidence, uncertainty, dataQuality, correlation, recommended}], sources:[{url, title, accessedAt}]}], strongest, weakest, parlay:{legs, probability, correlationNote, weakest}, followUp}.',
    ...(q ? [`${Q_PREFIX}${q}`, "Answer the follow-up question in report.md and in report.json as followUp."] : []),
    "Events:", ...lines,
  ].join("\n");
  const body = JSON.stringify({ skill: "research-report", objective });
  return { body, slipId: selectionId([...sorted.map((g) => eventKey(g.league.path, g.espnId, g.start)), ...questionKey(q)]), question: q, legacyId: keccak256(toHex(body)), games: sorted.map((g) => ({ key: g.key, label: g.label, league: g.league.name, start: g.start })) };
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
  const requestId = (hit.args.requestId as Hash).toLowerCase() as Hash;
  // Every 0.25 IMD developer or burn transfer from the payer after that request. Which request a leg pays for is read
  // from its own transaction input (checkout appends the request id), never from its amount or position.
  const head = await publicClient.getBlockNumber();
  const legs = (await scanChunks((fromBlock, toBlock) => publicClient.getLogs({ address: IMD, event: erc20Abi[6], args: { from: payer, to: [DEVELOPER, BURN] }, fromBlock, toBlock }), hit.blockNumber, head))
    .filter((l) => l.blockNumber > hit.blockNumber || l.logIndex > hit.logIndex)
    .sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : Number(a.blockNumber - b.blockNumber)));
  // A plain transfer with no request id (sent by an older checkout) is only a candidate inside this request's window,
  // before the payer's next request; even there it proves nothing, so it is reported for reconciliation, never attached.
  const next = logs.filter((l) => l.blockNumber > hit.blockNumber).reduce<bigint | null>((m, l) => (m === null || l.blockNumber < m ? l.blockNumber : m), null);
  const out: Duplicate = { requestId: hit.args.requestId as Hash, tx: hit.transactionHash as Hash, legacy: { dev: [], burn: [] } };
  for (const [step, dest, share, field] of [["dev", DEVELOPER, DEV_SHARE, "devTx"], ["burn", BURN, BURN_SHARE, "burnTx"]] as const) {
    const mine = legs.filter((l) => l.args.to?.toLowerCase() === dest.toLowerCase() && l.args.value === share);
    for (const l of mine) {
      const t = await publicClient.getTransaction({ hash: l.transactionHash });
      const id = legRequestId(t.input, step === "dev" ? "developer" : "burn");
      if (id === null) { if (next === null || l.blockNumber < next) out.legacy[step].push(l.transactionHash as Hash); continue; }
      if (id !== requestId || t.from.toLowerCase() !== payer.toLowerCase() || t.to?.toLowerCase() !== IMD.toLowerCase()) continue;
      // Bound by its calldata: the receipt must also show success and exactly the checkout amount moved.
      const r = await publicClient.getTransactionReceipt({ hash: l.transactionHash });
      if (r.status === "success" && imdMoved(r, payer, dest) === share) { out[field] = l.transactionHash as Hash; break; }
    }
  }
  return out;
}
export type Duplicate = { requestId: Hash; tx: Hash; devTx?: Hash; burnTx?: Hash; legacy: { dev: Hash[]; burn: Hash[] } };
/** Steps that have no request-bound leg but a same-amount transfer without a request id: they need reconciliation, not another transfer. */
export const needsReconciliation = (d: Duplicate) => (["dev", "burn"] as const).filter((s) => !(s === "dev" ? d.devTx : d.burnTx) && d.legacy[s].length > 0);

export type TxState = "ok" | "pending" | "failed" | "dropped" | "unknown" | "unseen";
/** True only for viem's "the node answered: no such transaction/receipt". An RPC error, timeout or HTTP 5xx is not that. */
const isNotFound = (e: unknown) => e instanceof TransactionReceiptNotFoundError || e instanceof TransactionNotFoundError
  || /^Transaction(Receipt)?NotFoundError$/.test(String((e as { name?: string })?.name ?? ""));
/** One lookup: the value, null when the chain says it does not exist, "error" when the chain could not be read. */
async function lookup<T>(f: () => Promise<T>): Promise<T | null | "error"> {
  try { return await f(); } catch (e) { return isNotFound(e) ? null : "error"; }
}
type Check = (r: TransactionReceipt) => boolean | Promise<boolean>;
async function fromReceipt(r: TransactionReceipt, check: Check): Promise<TxState> {
  if (r.status !== "success") return "failed";
  try { return (await check(r)) ? "ok" : "failed"; } catch { return "unknown"; }
}
/**
 * What a saved hash really is on Ethereum. Only a mined receipt (success or revert) or a proven drop settles it:
 * - "ok" / "failed": the receipt was read; "failed" means reverted or confirmed without the expected effect.
 * - "pending": the node still holds the transaction.
 * - "dropped": the node does not know it and the nonce it used is already taken by another confirmed transaction.
 * - "unseen": the node does not know it, but nothing proves it can no longer be mined. The hash is kept.
 * - "unknown": Ethereum could not be read. The hash is kept and nothing more may be sent.
 */
export async function txState(hash: Hash, from: Address, nonce: number | undefined, check: Check): Promise<{ state: TxState; nonce?: number }> {
  const r = await lookup(() => publicClient.getTransactionReceipt({ hash }));
  if (r === "error") return { state: "unknown", nonce };
  if (r) return { state: await fromReceipt(r, check), nonce };
  const t = await lookup(() => publicClient.getTransaction({ hash }));
  if (t === "error") return { state: "unknown", nonce };
  if (t) return { state: "pending", nonce: t.nonce };
  if (nonce === undefined) return { state: "unseen" };
  const mined = await publicClient.getTransactionCount({ address: from, blockTag: "latest" }).catch(() => null);
  if (mined === null) return { state: "unknown", nonce };
  if (mined <= nonce) return { state: "unseen", nonce };
  // The nonce is used. Read the receipt once more, so our own transaction mined in that slot is never taken for a drop.
  const again = await lookup(() => publicClient.getTransactionReceipt({ hash }));
  if (again === "error") return { state: "unknown", nonce };
  if (again) return { state: await fromReceipt(again, check), nonce };
  return { state: "dropped", nonce };
}
/** The nonce of a just-sent transaction, asked of the wallet first (it always knows its own), then of the public RPC. */
export async function nonceOf(hash: Hash, ask?: (h: Hash) => Promise<unknown>): Promise<number | undefined> {
  try { const t = (await ask?.(hash)) as { nonce?: string } | null | undefined; if (t?.nonce) return Number(BigInt(t.nonce)); } catch { /* ask the RPC */ }
  try { return (await publicClient.getTransaction({ hash })).nonce; } catch { return undefined; }
}
/** Checks the Intake.request receipt: success, a Requested event from the Intake, and at least 0.50 IMD moved by the payer. */
export async function requestReceiptOk(r: TransactionReceipt, payer: Address) {
  const ev = requestedIn(r);
  if (!ev) return false;
  const payTo = await publicClient.readContract({ address: INTAKE, abi: intakeAbi, functionName: "payTo" });
  return imdMoved(r, payer, INTAKE) + imdMoved(r, payer, payTo) >= SWARM_SHARE;
}

export type StepId = "swarm" | "dev" | "burn";
/**
 * Re-reads every hash an order holds and keeps only what the chain proves. Verified steps get their flag. A hash is
 * cleared only after a confirmed revert or a proven drop. Pending, unseen and unreadable hashes are all kept, and
 * every one of them blocks further sends until a later check settles it.
 */
export async function reconcileOrder(o: Order): Promise<{ order: Order; pending: StepId[]; unverified: { step: StepId; state: "unknown" | "unseen" }[] }> {
  const n: Order = { ...o, nonces: { ...o.nonces } };
  const pending: StepId[] = [];
  const unverified: { step: StepId; state: "unknown" | "unseen" }[] = [];
  const steps = [
    ["swarm", "requestTx", "requestOk", (r: TransactionReceipt) => requestReceiptOk(r, n.payer)],
    ["dev", "devTx", "devOk", (r: TransactionReceipt) => imdMoved(r, n.payer, DEVELOPER) === DEV_SHARE],
    ["burn", "burnTx", "burnOk", (r: TransactionReceipt) => imdMoved(r, n.payer, BURN) === BURN_SHARE],
  ] as const;
  for (const [step, tx, ok, check] of steps) {
    const h = n[tx];
    if (!h || n[ok]) continue;
    let rcpt: TransactionReceipt | undefined;
    const { state, nonce } = await txState(h, n.payer, n.nonces![step], async (r) => { rcpt = r; return check(r); });
    if (nonce !== undefined) n.nonces![step] = nonce;
    if (state === "ok") { n[ok] = true; if (step === "swarm" && rcpt) n.requestId = requestedIn(rcpt)!.args.requestId as Hash; }
    else if (state === "pending") pending.push(step);
    else if (state === "unknown" || state === "unseen") unverified.push({ step, state });
    else { n[tx] = undefined; if (step === "swarm") n.requestId = undefined; delete n.nonces![step]; }
  }
  return { order: n, pending, unverified };
}
/** The visitor says they cancelled a transaction the chain has never seen. Only then is an unproven hash forgotten. */
export function discardUnseen(o: Order, step: StepId): Order {
  const n: Order = { ...o, nonces: { ...o.nonces } };
  if (step === "swarm") { n.requestTx = undefined; n.requestId = undefined; } else if (step === "dev") n.devTx = undefined; else n.burnTx = undefined;
  delete n.nonces![step];
  return n;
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
