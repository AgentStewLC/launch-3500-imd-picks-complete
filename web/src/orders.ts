import { keccak256, parseEventLogs, toHex, type Address, type Hash, type TransactionReceipt } from "viem";
import { IMD, INTAKE, JOB_ACTION, erc20Abi, intakeAbi, publicClient } from "./config";
import type { Game } from "./games";

/** One paid slip. Saved per wallet so a reload resumes instead of charging twice. */
export type Order = {
  slipId: Hash; payer: Address; games: { key: string; label: string; league: string; start: string }[]; createdAt: number;
  approveTx?: Hash; requestTx?: Hash; requestId?: Hash; devTx?: Hash; burnTx?: Hash;
};
const KEY = "imd-picks:orders";
const all = (): Record<string, Order> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
export const ordersOf = (payer: Address) => Object.values(all()).filter((o) => o.payer.toLowerCase() === payer.toLowerCase()).sort((a, b) => b.createdAt - a.createdAt);
export const getOrder = (slipId: string, payer: Address) => all()[`${payer.toLowerCase()}:${slipId}`];
export const saveOrder = (o: Order) => { const a = all(); a[`${o.payer.toLowerCase()}:${o.slipId}`] = o; localStorage.setItem(KEY, JSON.stringify(a)); };

/** The job body sent to the Swarm: the JSON the IMD Intake's door takes for job.open. Deterministic per selection, so it doubles as the duplicate key. */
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
  return { body, slipId: keccak256(toHex(body)), games: sorted.map((g) => ({ key: g.key, label: g.label, league: g.league.name, start: g.start })) };
}

/** Exact IMD moved from `from` to `to` in this receipt, read from the token's own Transfer logs. */
export function imdMoved(r: TransactionReceipt, from: Address, to: Address) {
  return parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: r.logs })
    .filter((l) => l.address.toLowerCase() === IMD.toLowerCase() && l.args.from.toLowerCase() === from.toLowerCase() && l.args.to.toLowerCase() === to.toLowerCase())
    .reduce((s, l) => s + l.args.value, 0n);
}
export const requestedIn = (r: TransactionReceipt) =>
  parseEventLogs({ abi: intakeAbi, eventName: "Requested", logs: r.logs }).find((l) => l.address.toLowerCase() === INTAKE.toLowerCase());

/** Looks back on Ethereum for a Requested event from this payer with this exact body: the on-chain duplicate guard. */
export async function findOnchainDuplicate(payer: Address, slipId: Hash, blocks = 45_000n) {
  const head = await publicClient.getBlockNumber();
  const step = 9_000n;
  for (let to = head; to > head - blocks; to -= step) {
    const from = to - step + 1n;
    const logs = await publicClient.getLogs({ address: INTAKE, event: intakeAbi[4], args: { payer, action: JOB_ACTION }, fromBlock: from, toBlock: to }).catch(() => []);
    const hit = logs.find((l) => keccak256(l.args.body ?? "0x") === slipId);
    if (hit) return { requestId: hit.args.requestId as Hash, tx: hit.transactionHash as Hash };
  }
  return null;
}

export type Outcome = { status: number; resultHash: Hash; uri: string; tx: Hash } | null;
/** The Swarm's answer, written on-chain by the plane's writer through Intake.complete. */
export async function outcomeOf(requestId: Hash, fromBlock?: bigint): Promise<Outcome> {
  const head = await publicClient.getBlockNumber();
  const start = fromBlock ?? head - 40_000n;
  for (let f = start; f <= head; f += 9_000n) {
    const logs = await publicClient.getLogs({ address: INTAKE, event: intakeAbi[5], args: { requestId }, fromBlock: f, toBlock: f + 8_999n > head ? head : f + 8_999n }).catch(() => []);
    if (logs[0]) return { status: logs[0].args.status!, resultHash: logs[0].args.resultHash!, uri: logs[0].args.uri!, tx: logs[0].transactionHash };
  }
  return null;
}
export const STATUS = ["Report delivered", "Refused by the Swarm", "Ended without a result"];
