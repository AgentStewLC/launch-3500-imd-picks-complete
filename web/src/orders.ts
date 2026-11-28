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

/** The job body sent to the Swarm: the same JSON the IMD Intake's HTTP door takes for job.open. Deterministic per slip. */
export function jobBody(games: Game[]) {
  const sorted = [...games].sort((a, b) => (a.key < b.key ? -1 : 1));
  const lines = sorted.map((g, i) => `${i + 1}. [${g.league.name}] ${g.label} — starts ${new Date(g.start).toISOString()} (ESPN id ${g.key})`);
  const objective = [
    `IMD PICKS slip of ${sorted.length} game${sorted.length > 1 ? "s" : ""}. Research each game independently online before it starts: injuries, lineups, form, schedule, travel, weather where it matters, head-to-head, market odds from several books and expert previews, citing every source with its URL.`,
    "For each game choose the markets yourself (moneyline, spread, total, props or method of victory) and give: a win probability for each side, fair odds, the best available market odds, expected value, a confidence level, the key factors, the main risk, and a verdict of Bet or No bet. Say No bet when there is no value. Never guarantee a result.",
    "Deliver report.md with a combined summary and one section per game, and report.json shaped {games:[{label, league, start, probabilities, fairOdds, bestMarket, marketOdds, expectedValue, confidence, recommendation, reasoning, risks, sources}]}.",
    "Games:", ...lines,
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
