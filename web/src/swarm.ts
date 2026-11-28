import { hexToString, keccak256, sha256, type Address, type Hash } from "viem";
import { BURN, BURN_SHARE, DEVELOPER, DEV_SHARE, IMD, INTAKE, INTAKE_DEPLOY_BLOCK, JOB_ACTION, erc20Abi, intakeAbi, publicClient } from "./config";
import { leagueByName, LEAGUES } from "./games";

/* ---------- Swarm report (report.json as the job brief asks for it; every field optional, nothing filled in) ---------- */
export type Source = { url?: string; title?: string; accessedAt?: string };
export type ReportGame = {
  espnId?: string; league?: string; label?: string; start?: string; verdict?: string;
  pick?: { market?: string; selection?: string; side?: string | null } | null;
  probability?: number; bookmakerProbability?: number; edge?: number; confidence?: number | string; uncertainty?: number | string;
  supporting?: string[]; opposing?: string[]; upsetRisk?: string | number; sources?: (Source | string)[]; likelyWinner?: string;
};
export type Report = { generatedAt?: string; agents?: { count?: number; roles?: string[] }; games?: ReportGame[]; parlay?: { probability?: number; correlationNote?: string; weakest?: string }; strongest?: string; weakest?: string; followUp?: string };
/** One file a delivery manifest lists, and whether its bytes match the hash the (verified) manifest declares. */
export type Artifact = { name: string; url: string; mediaType?: string; bytes?: number; ok: boolean | null; err?: string };
/**
 * What was downloaded and what it proves. `hashOk` is about the exact bytes at the on-chain URI.
 * `jsonOk` is true only when the structured predictions shown are covered by a hash chain back to Ethereum: the
 * hashed bytes themselves, a JSON block embedded in them, or a manifest artifact whose declared hash verified inside
 * a manifest that matches the on-chain hash. A report.json fetched beside a report.md is not covered: it is shown
 * as unverified and never enters the Track Record.
 */
export type Fetched = {
  json?: Report; text?: string; url: string; hashOk: boolean | null; jsonSource?: "hashed" | "embedded" | "sibling" | "artifact"; jsonOk: boolean; siblingUrl?: string;
  /** Set when the on-chain URI is a delivery manifest: the files it lists, as checked. */
  artifacts?: Artifact[]; textUrl?: string; textOk?: boolean;
};

/** Public IPFS gateways tried in order; the first can rate-limit (HTTP 429), so a CID is never tied to one. */
export const GATEWAYS = ["https://ipfs.io", "https://ipfs.filebase.io", "https://gateway.pinata.cloud", "https://dweb.link"];
export const gateway = (u: string, i = 0) => (u.startsWith("ipfs://") ? `${GATEWAYS[i]}/ipfs/${u.slice(7)}` : u);
/** Downloads exact bytes, through every gateway in turn for an ipfs:// URI. */
export async function download(uri: string): Promise<{ bytes: Uint8Array; url: string; type: string }> {
  const urls = uri.startsWith("ipfs://") ? GATEWAYS.map((_, i) => gateway(uri, i)) : [uri];
  const errs: string[] = [];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) { errs.push(`${new URL(url).host} HTTP ${res.status}`); continue; }
      return { bytes: new Uint8Array(await res.arrayBuffer()), url, type: res.headers.get("content-type") ?? "" };
    } catch (e) { errs.push(`${new URL(url).host} ${String((e as Error)?.message ?? e).slice(0, 40)}`); }
  }
  throw new Error(errs.join("; "));
}
/** True when the bytes match a declared hash, given as Keccak-256 or SHA-256, with or without 0x. */
export const hashMatches = (bytes: Uint8Array, h: string) => {
  const x = (h.startsWith("0x") ? h : `0x${h}`).toLowerCase();
  return /^0x[0-9a-f]{64}$/.test(x) && (keccak256(bytes) === x || sha256(bytes) === x);
};
const prob = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v)); return Number.isFinite(n) ? (n > 1 ? n / 100 : n) : undefined; };
export const normGame = (g: ReportGame) => ({ ...g, probability: prob(g.probability), bookmakerProbability: prob(g.bookmakerProbability), edge: g.edge === undefined ? undefined : prob(g.edge) });
const asReport = (v: unknown): Report | undefined => (v && typeof v === "object" && !Array.isArray(v) && Array.isArray((v as Report).games) ? (v as Report) : undefined);
const embedded = (text: string) => {
  for (const m of text.matchAll(/```json\s*\n([\s\S]*?)\n```/g)) { try { const j = asReport(JSON.parse(m[1])); if (j) return j; } catch { /* not this block */ } }
  return undefined;
};
type ManifestFile = { name?: string; path?: string; url?: string; hash?: string; mediaType?: string; bytes?: number };
const asManifest = (v: unknown) => (v && typeof v === "object" && Array.isArray((v as { files?: unknown }).files) ? ((v as { files: unknown[] }).files.filter((f) => f && typeof f === "object") as ManifestFile[]) : undefined);

/**
 * Follows a delivery manifest: downloads each file it lists and checks it against the hash the manifest declares.
 * Only called once the manifest itself matched the on-chain hash, so a verified file is covered end to end.
 */
async function fromManifest(files: ManifestFile[], base: Omit<Fetched, "jsonOk">): Promise<Fetched> {
  const artifacts: Artifact[] = [];
  let text: string | undefined, textUrl: string | undefined, json: Report | undefined, jsonOk = false, jsonSource: Fetched["jsonSource"];
  for (const f of files.slice(0, 8)) {
    if (!f.url) continue;
    const name = f.path ?? f.name ?? f.url;
    const kind = /markdown|text\/plain/i.test(f.mediaType ?? "") || /\.md$/i.test(name) ? "md" : /json/i.test(f.mediaType ?? "") || /\.json$/i.test(name) ? "json" : null;
    if (!kind) { artifacts.push({ name, url: f.url, mediaType: f.mediaType, bytes: f.bytes, ok: null }); continue; }
    try {
      const d = await download(f.url);
      const ok = f.hash ? hashMatches(d.bytes, f.hash) : null;
      artifacts.push({ name, url: d.url, mediaType: f.mediaType, bytes: d.bytes.length, ok });
      if (ok !== true) continue; // an unverified file is linked, never rendered as the report
      const body = new TextDecoder().decode(d.bytes);
      if (kind === "md") {
        text ??= body; textUrl ??= d.url;
        const j = embedded(body); if (j && !json) { json = j; jsonOk = true; jsonSource = "embedded"; }
      } else {
        try { const j = asReport(JSON.parse(body)); if (j) { json = j; jsonOk = true; jsonSource = "artifact"; } } catch { /* not a report */ }
      }
    } catch (e) { artifacts.push({ name, url: f.url, mediaType: f.mediaType, bytes: f.bytes, ok: null, err: String((e as Error)?.message ?? e) }); }
  }
  return { ...base, artifacts, text: text ?? base.text, textUrl, textOk: !!text, json, jsonOk, jsonSource };
}

/** Downloads the Swarm's report and checks its bytes against the on-chain resultHash. */
export async function fetchReport(uri: string, resultHash?: Hash): Promise<Fetched> {
  const { bytes, url } = await download(uri);
  const zero = !resultHash || /^0x0+$/.test(resultHash);
  const hashOk = zero ? null : hashMatches(bytes, resultHash);
  const text = new TextDecoder().decode(bytes);
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { /* not JSON */ }
  const j = asReport(parsed);
  if (j) return { json: j, url, hashOk, jsonSource: "hashed", jsonOk: hashOk === true };
  const files = asManifest(parsed);
  if (files && hashOk === true) return fromManifest(files, { url, hashOk, text });
  // A fenced ```json block inside the hashed report.md is covered by the same hash.
  const e = embedded(text);
  if (e) return { json: e, text, url, hashOk, jsonSource: "embedded", jsonOk: hashOk === true };
  const sib = url.replace(/[^/]*$/, "report.json");
  if (sib !== url && !files) {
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

export type LegTx = { to: "developer" | "burn"; from: Address; value: bigint; tx: Hash; block: bigint; requestId?: Hash; why?: string };
/**
 * The developer and burn transfers sent by IMD PICKS payers, read from the IMD token's own Transfer logs, split by
 * whether the chain itself binds them to one IMD PICKS request. Checkout sends each leg as
 * IMD.transfer(to, 0.25 IMD) with the request id appended to the calldata (the token ignores trailing bytes), so the
 * transaction input names the request it pays for. A leg is attributed only when that input is exactly one
 * transfer of the checkout amount to the right address, from the payer of that request, at or after its block, and
 * it is the first such leg for that request. Every other transfer, of any amount, stays out of the site totals and
 * is listed as unattributed.
 */
export async function scanLegs(rows: Analysis[]): Promise<{ attributed: LegTx[]; unattributed: LegTx[] }> {
  const payers = [...new Set(rows.map((r) => r.payer))];
  if (!payers.length) return { attributed: [], unattributed: [] };
  const from = rows.reduce((m, r) => (r.block < m ? r.block : m), rows[0].block);
  const ev = erc20Abi[6];
  const head = await publicClient.getBlockNumber();
  const [dev, burn] = await Promise.all([
    chunks((fromBlock, toBlock) => publicClient.getLogs({ address: IMD, event: ev, args: { from: payers, to: DEVELOPER }, fromBlock, toBlock }), from, head),
    chunks((fromBlock, toBlock) => publicClient.getLogs({ address: IMD, event: ev, args: { from: payers, to: BURN }, fromBlock, toBlock }), from, head),
  ]);
  const map = (to: LegTx["to"]) => (l: (typeof dev)[number]): LegTx => ({ to, from: l.args.from as Address, value: l.args.value ?? 0n, tx: l.transactionHash, block: l.blockNumber });
  const legs = [...dev.map(map("developer")), ...burn.map(map("burn"))].sort((a, b) => Number(a.block - b.block));
  // Each leg's transaction input, read once per hash. A failed read rejects: totals are never guessed.
  const inputs = new Map<Hash, { input: string; to?: string | null; from: string }>();
  const hashes = [...new Set(legs.map((l) => l.tx))];
  for (let i = 0; i < hashes.length; i += 8) {
    await Promise.all(hashes.slice(i, i + 8).map(async (h) => { const t = await publicClient.getTransaction({ hash: h }); inputs.set(h, { input: t.input.toLowerCase(), to: t.to, from: t.from }); }));
  }
  const byId = new Map(rows.map((r) => [r.requestId.toLowerCase(), r]));
  const taken = new Set<string>();
  const attributed: LegTx[] = [], unattributed: LegTx[] = [];
  for (const l of legs) {
    const t = inputs.get(l.tx)!;
    const share = l.to === "developer" ? DEV_SHARE : BURN_SHARE;
    const dest = (l.to === "developer" ? DEVELOPER : BURN).slice(2).toLowerCase().padStart(64, "0");
    const id = t.input.length === 202 && t.input.startsWith(`0xa9059cbb${dest}`) ? `0x${t.input.slice(138)}` : null;
    const r = id ? byId.get(id) : undefined;
    const why = !id ? "no request id in the transaction" : !r ? "names no IMD PICKS request" : t.to?.toLowerCase() !== IMD.toLowerCase() ? "not a direct IMD transfer"
      : r.payer.toLowerCase() !== l.from.toLowerCase() || t.from.toLowerCase() !== l.from.toLowerCase() ? "not sent by that request's payer"
      : l.value !== share ? "not the checkout amount" : l.block < r.block ? "sent before the request" : taken.has(`${id}:${l.to}`) ? "a second leg for the same request" : null;
    if (why) unattributed.push({ ...l, why });
    else { taken.add(`${id}:${l.to}`); attributed.push({ ...l, requestId: r!.requestId }); }
  }
  const desc = (a: LegTx, b: LegTx) => Number(b.block - a.block);
  return { attributed: attributed.sort(desc), unattributed: unattributed.sort(desc) };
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
/**
 * The events listed in a job body, parsed back from its text. Two formats are on-chain:
 * current  "1. [NFL] A at B | starts <ISO> | espn football/nfl 401…"
 * earlier  "1. [NFL] A at B — starts <ISO> (ESPN id 2:401…:401…)", the suffix being leagueId:eventId:competitionId.
 * Both give the same canonical league path and competition id, so a selection paid with either is recognised.
 */
export function eventsOf(body: string) {
  return [...objectiveOf(body).matchAll(/(?:^|\n)\d+\. \[([^\]]+)\] (.+?) (?:\||—) starts (\S+)(?: \| espn (\S+) (\S+)| \(ESPN id (\d+):([^:\s)]+):([^:\s)]+)\))?/g)].map((m) => ({
    league: m[1], label: m[2], start: m[3],
    path: m[4] ?? (m[6] !== undefined ? LEAGUES.find((l) => l.id === Number(m[6]))?.path : undefined),
    espnId: m[5] ?? m[8],
  }));
}

export const blockTime = async (b: bigint) => Number((await publicClient.getBlock({ blockNumber: b })).timestamp) * 1000;

/* ---------- Automatic result verification against ESPN finals ---------- */
/** Markets settled from the winner flag alone. Anything else (handicaps, spreads, totals, props) is left for manual settlement. */
const WINNER_MARKETS = new Set(["moneyline", "money line", "ml", "h2h", "head to head", "1x2", "3-way", "three-way", "winner", "to win", "win", "match winner", "game winner", "fight winner", "bout winner", "match result", "game result", "fight result", "full time result", "full-time result", "ft result", "result"]);
export const winnerMarket = (m?: string) => WINNER_MARKETS.has((m ?? "moneyline").toLowerCase().replace(/\(.*?\)/g, "").replace(/[_\s]+/g, " ").trim());
export type Settlement = "won" | "lost" | "void" | "pending" | "manual";
type EspnCompetitor = { winner?: boolean; score?: string | { displayValue?: string }; homeAway?: string; team?: { displayName?: string }; athlete?: { displayName?: string }; linescores?: { value?: number }[] };
type EspnCompetition = { id?: string; status?: { type?: { completed?: boolean; name?: string } }; competitors?: EspnCompetitor[] };
const ESPN = "https://site.api.espn.com/apis/site/v2/sports";
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
/**
 * The competition as ESPN publishes it. Team sports have a summary per game. A tennis match or a UFC fight is one
 * competition inside a tournament or a card, and ESPN's summary route does not serve it (HTTP 400/404), so it is read
 * from the scoreboard of its scheduled day, one day either side for time zones, and picked out by its own id.
 * Returns null when it cannot be read: the pick stays pending.
 */
export async function competitionOf(path: string, espnId: string, teams: boolean, start?: string): Promise<EspnCompetition | null> {
  if (teams) {
    const r = await fetch(`${ESPN}/${path}/summary?event=${espnId}`);
    if (!r.ok) return null;
    return ((await r.json()) as { header?: { competitions?: EspnCompetition[] } }).header?.competitions?.[0] ?? null;
  }
  const t = Date.parse(start ?? "");
  if (!Number.isFinite(t)) return null;
  for (const d of [t, t - 864e5, t + 864e5]) {
    const r = await fetch(`${ESPN}/${path}/scoreboard?dates=${ymd(d)}&limit=500`).catch(() => null);
    if (!r?.ok) continue;
    const j = (await r.json()) as { events?: { competitions?: EspnCompetition[]; groupings?: { competitions?: EspnCompetition[] }[] }[] };
    for (const e of j.events ?? []) {
      const hit = [...(e.competitions ?? []), ...(e.groupings ?? []).flatMap((g) => g.competitions ?? [])].find((c) => String(c.id) === String(espnId));
      if (hit) return hit;
    }
  }
  return null;
}
const nameOf = (x: EspnCompetitor) => x.team?.displayName ?? x.athlete?.displayName ?? "";
const scoreOf = (x: EspnCompetitor) => (typeof x.score === "object" ? x.score?.displayValue : x.score) ?? (x.linescores?.length ? x.linescores.map((l) => l.value).join("-") : "");
/** Settles a winner (moneyline) pick from ESPN's final result. Other markets are listed as needing manual settlement, never guessed. */
export async function settle(g: ReportGame, path?: string, start?: string): Promise<{ result: Settlement; final?: string }> {
  const lg = path ? LEAGUES.find((l) => l.path === path) : g.league ? leagueByName(g.league) : undefined;
  if (!g.pick || g.verdict === "no-pick" || !g.pick.selection) return { result: "void" };
  if (!lg || !g.espnId) return { result: "manual" };
  const c = await competitionOf(lg.path, g.espnId, lg.teams, start ?? g.start);
  if (!c) return { result: "pending" };
  const st = c.status?.type;
  if (/POSTPONED|CANCELED|CANCELLED/i.test(st?.name ?? "")) return { result: "void" };
  if (!st?.completed || !c.competitors) return { result: "pending" };
  const w = c.competitors.find((x) => x.winner), l = c.competitors.find((x) => x !== w);
  // Fights and matches read "Winner def. Loser 6-1, 6-2"; team games list each side's score.
  const final = !lg.teams && w && l ? `${nameOf(w)} def. ${nameOf(l)}${w.linescores?.length && l.linescores?.length ? ` ${w.linescores.map((s, i) => `${s.value ?? "?"}-${l.linescores?.[i]?.value ?? "?"}`).join(", ")}` : ""}`
    : c.competitors.map((x) => `${nameOf(x) || "?"} ${scoreOf(x)}`.trim()).join(" · ");
  if (!winnerMarket(g.pick.market)) return { result: "manual", final };
  const sel = g.pick.selection.toLowerCase();
  if (/draw|tie/.test(sel) || g.pick.side === "draw") return { result: c.competitors.some((x) => x.winner) ? "lost" : "won", final };
  const mine = c.competitors.find((x) => (g.pick?.side && x.homeAway === g.pick.side) || (nameOf(x) && (sel.includes(nameOf(x).toLowerCase()) || nameOf(x).toLowerCase().includes(sel))));
  if (!mine) return { result: "manual", final };
  // A finished fight or match with no winner (draw, no contest) settles a winner pick as void; in team sports a draw loses a side pick.
  if (!lg.teams && !c.competitors.some((x) => x.winner)) return { result: "void", final };
  return { result: mine.winner ? "won" : "lost", final };
}
