import { hexToString, keccak256, sha256, type Address, type Hash } from "viem";
import { BURN, DEVELOPER, IMD, INTAKE, INTAKE_DEPLOY_BLOCK, JOB_ACTION, erc20Abi, intakeAbi, publicClient } from "./config";
import { leagueByName, LEAGUES } from "./games";

/* ---------- Swarm report (report.json as the job brief asks for it; every field optional, nothing filled in) ---------- */
export type Source = { url?: string; title?: string; accessedAt?: string };
export type ReportGame = {
  espnId?: string; league?: string; label?: string; start?: string; verdict?: string;
  pick?: { market?: string; selection?: string; side?: string | null } | null;
  probability?: number; bookmakerProbability?: number; edge?: number; confidence?: number | string; uncertainty?: number | string;
  supporting?: string[]; opposing?: string[]; upsetRisk?: string | number; sources?: (Source | string)[];
};
export type Report = { generatedAt?: string; agents?: { count?: number; roles?: string[] }; games?: ReportGame[]; parlay?: { probability?: number; correlationNote?: string; weakest?: string } };
/**
 * What was downloaded and what it proves. `hashOk` is about the exact bytes at the on-chain URI.
 * `jsonOk` is true only when the structured predictions shown are those same hashed bytes, or a JSON block
 * embedded inside them. A report.json fetched beside a report.md is not covered by the hash: it is shown
 * as unverified and never enters the Track Record.
 */
export type Fetched = { json?: Report; text?: string; url: string; hashOk: boolean | null; jsonSource?: "hashed" | "embedded" | "sibling"; jsonOk: boolean; siblingUrl?: string };

export const gateway = (u: string) => (u.startsWith("ipfs://") ? `https://ipfs.io/ipfs/${u.slice(7)}` : u);
const prob = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v)); return Number.isFinite(n) ? (n > 1 ? n / 100 : n) : undefined; };
export const normGame = (g: ReportGame) => ({ ...g, probability: prob(g.probability), bookmakerProbability: prob(g.bookmakerProbability), edge: g.edge === undefined ? undefined : prob(g.edge) });
const asReport = (v: unknown): Report | undefined => (v && typeof v === "object" && !Array.isArray(v) && Array.isArray((v as Report).games) ? (v as Report) : undefined);

/** Downloads the Swarm's report and checks its bytes against the on-chain resultHash. */
export async function fetchReport(uri: string, resultHash?: Hash): Promise<Fetched> {
  const url = gateway(uri);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const zero = !resultHash || /^0x0+$/.test(resultHash);
  const hashOk = zero ? null : keccak256(bytes) === resultHash || sha256(bytes) === resultHash;
  const text = new TextDecoder().decode(bytes);
  try { const j = asReport(JSON.parse(text)); if (j) return { json: j, url, hashOk, jsonSource: "hashed", jsonOk: hashOk === true }; } catch { /* not JSON */ }
  // A fenced ```json block inside the hashed report.md is covered by the same hash.
  for (const m of text.matchAll(/```json\s*\n([\s\S]*?)\n```/g)) {
    try { const j = asReport(JSON.parse(m[1])); if (j) return { json: j, text, url, hashOk, jsonSource: "embedded", jsonOk: hashOk === true }; } catch { /* not this block */ }
  }
  const sib = url.replace(/[^/]*$/, "report.json");
  if (sib !== url) {
    try { const r = await fetch(sib); if (r.ok) { const j = asReport(await r.json()); if (j) return { json: j, text, url, hashOk, jsonSource: "sibling", jsonOk: false, siblingUrl: sib }; } } catch { /* no sibling */ }
  }
  return { text, url, hashOk, jsonOk: false };
}

/* ---------- Parlay probability with correlation ---------- */
/** Inverse normal CDF (Acklam's rational approximation). */
function invNorm(p: number): number {
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const q = Math.min(Math.max(p, 1e-9), 1 - 1e-9);
  if (q < 0.02425) { const r = Math.sqrt(-2 * Math.log(q)); return (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1); }
  if (q > 1 - 0.02425) return -invNorm(1 - q);
  const r = q - 0.5, s = r * r;
  return (((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
}
export type Leg = { p: number; event: string; league: string; day: string };
/** Pairwise correlation assumed between two legs. Stated on the page: same event 0.6, same league on the same day 0.1, otherwise 0. */
export const rho = (a: Leg, b: Leg) => (a.event === b.event ? 0.6 : a.league === b.league && a.day === b.day ? 0.1 : 0);
/**
 * Probability that every leg wins, with a Gaussian copula over the assumed correlations.
 * Deterministic: a fixed-seed generator and 40,000 draws, so the same report gives the same number.
 */
export function parlay(legs: Leg[]) {
  const independent = legs.reduce((s, l) => s * l.p, 1);
  const n = legs.length;
  if (n < 2 || legs.every((a, i) => legs.every((b, j) => i === j || rho(a, b) === 0))) return { independent, adjusted: independent };
  // Cholesky of the correlation matrix.
  const S = legs.map((a, i) => legs.map((b, j) => (i === j ? 1 : rho(a, b))));
  const L = S.map(() => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let sum = S[i][j];
    for (let k = 0; k < j; k++) sum -= L[i][k] * L[j][k];
    L[i][j] = i === j ? Math.sqrt(Math.max(sum, 1e-9)) : sum / L[j][j];
  }
  const thr = legs.map((l) => invNorm(l.p));
  let seed = 0x9e3779b9;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) + 0.5) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const N = 40_000;
  let hits = 0;
  for (let t = 0; t < N; t++) {
    const z = legs.map(() => gauss());
    let all = true;
    for (let i = 0; i < n && all; i++) { let x = 0; for (let k = 0; k <= i; k++) x += L[i][k] * z[k]; if (x > thr[i]) all = false; }
    if (all) hits++;
  }
  return { independent, adjusted: hits / N };
}

/* ---------- On-chain record of IMD PICKS analyses ---------- */
export type Analysis = {
  requestId: Hash; payer: Address; tx: Hash; block: bigint; amount: bigint; body: string; games: number;
  outcome?: { status: number; resultHash: Hash; uri: string; tx: Hash; block: bigint };
};
export const STATUS = ["Report delivered", "Refused by the Swarm", "Ended without a result"];
const STEP = 9_000n;

/**
 * Reads every block range from `from` to the head. A range that fails is retried once, then the whole scan
 * rejects: an unreadable ledger is reported as unreadable, never as an empty one.
 */
async function chunks<T>(fn: (from: bigint, to: bigint) => Promise<T[]>, from: bigint = INTAKE_DEPLOY_BLOCK, head?: bigint) {
  const top = head ?? (await publicClient.getBlockNumber());
  const ranges: [bigint, bigint][] = [];
  for (let f = from; f <= top; f += STEP) ranges.push([f, f + STEP - 1n > top ? top : f + STEP - 1n]);
  const out: T[] = [];
  for (let i = 0; i < ranges.length; i += 4) {
    const got = await Promise.all(ranges.slice(i, i + 4).map(([f, t]) => fn(f, t).catch(() => fn(f, t)).catch((e) => {
      throw new Error(`Ethereum logs for blocks ${f}–${t} could not be read (${String((e as Error)?.message ?? e).split("\n")[0].slice(0, 80)}). Nothing is shown as zero; try again.`);
    })));
    got.forEach((x) => out.push(...x));
  }
  return out;
}
export const scanChunks = chunks;

const toAnalysis = (l: { args: { requestId?: Hash; payer?: Address; amount?: bigint; body?: `0x${string}` }; transactionHash: Hash; blockNumber: bigint }): Analysis | null => {
  let text = ""; try { text = hexToString(l.args.body!); } catch { return null; }
  return { requestId: l.args.requestId as Hash, payer: l.args.payer as Address, tx: l.transactionHash, block: l.blockNumber, amount: l.args.amount ?? 0n, body: text, games: eventsOf(text).length };
};

let scan: Promise<Analysis[]> | null = null;
/**
 * Every IMD PICKS analysis ever paid through the Intake, from its deployment block to the head, with the Swarm's
 * on-chain answer. Read from public logs only. A failed scan is not cached, so Retry reads the chain again.
 */
export function scanAnalyses(): Promise<Analysis[]> {
  scan ??= (async () => {
    const head = await publicClient.getBlockNumber();
    const req = await chunks((fromBlock, toBlock) => publicClient.getLogs({ address: INTAKE, event: intakeAbi[4], args: { action: JOB_ACTION }, fromBlock, toBlock }), INTAKE_DEPLOY_BLOCK, head);
    const rows = req.map(toAnalysis).filter((r): r is Analysis => !!r && r.body.includes("IMD PICKS slip"));
    if (rows.length) {
      const first = rows.reduce((m, r) => (r.block < m ? r.block : m), head);
      const done = await chunks((fromBlock, toBlock) => publicClient.getLogs({ address: INTAKE, event: intakeAbi[5], args: { requestId: rows.map((r) => r.requestId) }, fromBlock, toBlock }), first, head);
      for (const c of done) { const r = rows.find((x) => x.requestId === c.args.requestId); if (r) r.outcome = { status: c.args.status!, resultHash: c.args.resultHash!, uri: c.args.uri!, tx: c.transactionHash, block: c.blockNumber }; }
    }
    return rows.sort((a, b) => Number(b.block - a.block));
  })().catch((e) => { scan = null; throw e; });
  return scan;
}
/** Forgets the session copy, so the next read goes to the chain again. */
export const rescan = () => { scan = null; };

export type LegTx = { to: "developer" | "burn"; from: Address; value: bigint; tx: Hash; block: bigint };
/** The developer and burn legs sent by IMD PICKS payers, matched from the IMD token's own Transfer logs. */
export async function scanLegs(payers: Address[], from: bigint = INTAKE_DEPLOY_BLOCK): Promise<LegTx[]> {
  if (!payers.length) return [];
  const ev = erc20Abi[6];
  const head = await publicClient.getBlockNumber();
  const [dev, burn] = await Promise.all([
    chunks((fromBlock, toBlock) => publicClient.getLogs({ address: IMD, event: ev, args: { from: payers, to: DEVELOPER }, fromBlock, toBlock }), from, head),
    chunks((fromBlock, toBlock) => publicClient.getLogs({ address: IMD, event: ev, args: { from: payers, to: BURN }, fromBlock, toBlock }), from, head),
  ]);
  const map = (to: LegTx["to"]) => (l: (typeof dev)[number]): LegTx => ({ to, from: l.args.from as Address, value: l.args.value ?? 0n, tx: l.transactionHash, block: l.blockNumber });
  return [...dev.map(map("developer")), ...burn.map(map("burn"))].sort((a, b) => Number(b.block - a.block));
}

/** One analysis by request id and the block it was paid in: the public, shareable view. */
export async function analysisById(requestId: Hash, block: bigint): Promise<Analysis | null> {
  const [l] = await publicClient.getLogs({ address: INTAKE, event: intakeAbi[4], args: { requestId }, fromBlock: block, toBlock: block });
  if (!l) return null;
  const a = toAnalysis(l) ?? { requestId, payer: l.args.payer as Address, tx: l.transactionHash, block, amount: l.args.amount ?? 0n, body: "", games: 0 };
  const done = await chunks((fromBlock, toBlock) => publicClient.getLogs({ address: INTAKE, event: intakeAbi[5], args: { requestId }, fromBlock, toBlock }), block);
  const c = done[0];
  if (c) a.outcome = { status: c.args.status!, resultHash: c.args.resultHash!, uri: c.args.uri!, tx: c.transactionHash, block: c.blockNumber };
  return a;
}

/** The objective text inside a job body: the JSON envelope's objective, or the body itself for the older plain-text format. */
export function objectiveOf(body: string) {
  try { const j = JSON.parse(body) as { objective?: unknown }; if (j && typeof j.objective === "string") return j.objective; } catch { /* plain text */ }
  return body;
}
/** The events listed in a job body, parsed back from its text. */
export function eventsOf(body: string) {
  return [...objectiveOf(body).matchAll(/(?:^|\n)\d+\. \[([^\]]+)\] (.+?) (?:\||—) starts (\S+)(?: \| espn (\S+) (\S+))?/g)].map((m) => ({ league: m[1], label: m[2], start: m[3], path: m[4], espnId: m[5] }));
}

export const blockTime = async (b: bigint) => Number((await publicClient.getBlock({ blockNumber: b })).timestamp) * 1000;

/* ---------- Automatic result verification against ESPN finals ---------- */
/** Markets settled from the winner flag alone. Anything else (handicaps, spreads, totals, props) is left for manual settlement. */
const WINNER_MARKETS = new Set(["moneyline", "money line", "ml", "h2h", "head to head", "1x2", "3-way", "three-way", "winner", "to win", "win", "match winner", "game winner", "fight winner", "bout winner", "match result", "game result", "fight result", "full time result", "full-time result", "ft result", "result"]);
export const winnerMarket = (m?: string) => WINNER_MARKETS.has((m ?? "moneyline").toLowerCase().replace(/\(.*?\)/g, "").replace(/[_\s]+/g, " ").trim());
export type Settlement = "won" | "lost" | "void" | "pending" | "manual";
/** Settles a winner (moneyline) pick from ESPN's final score. Other markets are listed as needing manual settlement, never guessed. */
export async function settle(g: ReportGame, path?: string): Promise<{ result: Settlement; final?: string }> {
  const lg = path ? LEAGUES.find((l) => l.path === path) : g.league ? leagueByName(g.league) : undefined;
  if (!g.pick || g.verdict === "no-pick" || !g.pick.selection) return { result: "void" };
  if (!lg || !g.espnId) return { result: "manual" };
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${lg.path}/summary?event=${g.espnId}`);
  if (!r.ok) return { result: "pending" };
  const j = await r.json() as { header?: { competitions?: { status?: { type?: { completed?: boolean; name?: string } }; competitors?: { winner?: boolean; score?: string; homeAway?: string; team?: { displayName?: string }; athlete?: { displayName?: string } }[] }[] } };
  const c = j.header?.competitions?.[0];
  const st = c?.status?.type;
  if (/POSTPONED|CANCELED|CANCELLED/i.test(st?.name ?? "")) return { result: "void" };
  if (!st?.completed || !c?.competitors) return { result: "pending" };
  const final = c.competitors.map((x) => `${x.team?.displayName ?? x.athlete?.displayName ?? "?"} ${x.score ?? ""}`.trim()).join(" · ");
  if (!winnerMarket(g.pick.market)) return { result: "manual", final };
  const sel = g.pick.selection.toLowerCase();
  if (/draw|tie/.test(sel) || g.pick.side === "draw") return { result: c.competitors.some((x) => x.winner) ? "lost" : "won", final };
  const mine = c.competitors.find((x) => (g.pick?.side && x.homeAway === g.pick.side) || sel.includes((x.team?.displayName ?? x.athlete?.displayName ?? "\u0000").toLowerCase()) || (x.team?.displayName ?? x.athlete?.displayName ?? "").toLowerCase().includes(sel));
  if (!mine) return { result: "manual", final };
  return { result: mine.winner ? "won" : "lost", final };
}
