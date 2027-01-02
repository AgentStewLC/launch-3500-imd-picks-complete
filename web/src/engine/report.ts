import { expandP3 } from "../sportsP3.mjs";
/**
 * Structured report schema v3 (multi-market) and its validator. Pure; used by the site, the backend and the tests.
 * Rules enforced: mutually exclusive outcomes sum to 1 (±0.005), the full overlapping double-chance set to 2;
 * each interval contains its point estimate;
 * no-vig probabilities only from prices of the SAME market at the SAME book and observation; break-even = 1/decimal;
 * EV per unit = p * decimal - 1; edge = p - noVig; a "pick" needs a price, positive EV and evidence; a market with no
 * reliable price is reported without EV and can only be "no-pick" or "probability-only". Late reports are labelled.
 */
import type { ResearchRequestData } from "../feed";

export const REPORT_SCHEMA_V3 = "imd-picks.report/3";
/**
 * V16.1.2: schema 4, written by every new job. It adds what the failed tennis job skipped and a prompt alone cannot
 * enforce: research attempts for odds, current news, injuries/lineups and sport statistics (source, UTC time, result,
 * gap reason), all sixteen master factors keyed by id, and an explicit primary: a declared market/outcome pair, or a
 * documented insufficient-evidence decision (then markets may be empty). Schema 3 keeps its own rules for old jobs.
 */
export const REPORT_SCHEMA_V4 = "imd-picks.report/4";
/**
 * V17: schema 5, written by every new single-stage job. Same markets, primary, sources and agents rules as schema 4;
 * the per-event research attempts table and the sixteen-factor table become optional (validated only when delivered).
 * They were the largest part of the old two-stage brief and the failed job 2ca87b37 spent its run producing them.
 */
export const REPORT_SCHEMA = "imd-picks.report/5";
export type ReportSchema = typeof REPORT_SCHEMA | typeof REPORT_SCHEMA_V4 | typeof REPORT_SCHEMA_V3;
/** Every schema this site reads: 5 for new jobs, 4 and 3 for jobs delivered before V17. */
export const KNOWN_SCHEMAS: readonly string[] = [REPORT_SCHEMA, REPORT_SCHEMA_V4, REPORT_SCHEMA_V3];
export const FACTOR_IDS = ["playing-style", "momentum", "recent-form", "injuries-health", "opponent-quality", "competition-level", "experience", "tactics", "fatigue", "recovery-schedule", "coaching", "motivation", "travel", "weather", "news", "overlooked-context"] as const;
export const ATTEMPT_KINDS = ["odds", "news", "injuries-lineups", "sport-stats"] as const;
export type Attempt = { kind: string; source: string; url?: string; at: string; result: "found" | "partial" | "not-found" | "blocked" | "failed"; reason?: string };
export type Factor = { id: string; status: "checked" | "not-applicable" | "not-checked"; finding?: string; reason?: string };
export type PrimaryDecl = { marketId?: string; outcomeId?: string; why?: string; decision?: "insufficient-evidence"; /** V18: "high-probability" | "best-value" | "no-bet", as the Swarm classed its best bet. */ tier?: string };
/** V18.1: `url` is the page the quote was read from (required for a ranked recommendation in structured reports). */
export type Price = { decimal: number; book: string; observedAt: string; url?: string };
/**
 * V18.1: how a stake on one outcome settles, for markets that can push or settle by halves (draw no bet, integer and
 * quarter lines). Probabilities of: full win (= the outcome's p), half win, stake refunded, half loss, full loss; sum 1.
 */
export type Settle = { win: number; halfWin?: number; push?: number; halfLoss?: number; loss: number };
const settlementParts = (s: Settle) => [s.win, s.halfWin === undefined ? 0 : s.halfWin, s.push === undefined ? 0 : s.push, s.halfLoss === undefined ? 0 : s.halfLoss, s.loss];
/** The display and validator use the same tolerances; omitted optional parts mean zero, never a missing win or loss. */
export function validSettlement(s: Settle, p?: number): boolean {
  const parts = settlementParts(s);
  return parts.every(x => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1)
    && Math.abs(parts.reduce((a, x) => a + x, 0) - 1) <= 0.005
    && (p === undefined || (Number.isFinite(p) && Math.abs(s.win - p) <= 0.0005));
}
/** V18.1: one market the Swarm checked for an event, with its status and the reason when it was not analysed. */
export type Coverage = { market: string; status: "analysed" | "unavailable" | "excluded"; reason?: string; url?: string };
/** The Swarm's explicit review of customer-supplied event data, never a schedule-feed verification. */
export type RequestReview = {
  sourceUrl: string; verification: "verified" | "unverified"; verifiedStart?: string; verificationUrl?: string;
  market: string; selection: string; period: string; coverage: "analysed" | "unavailable" | "excluded";
  reason: string; marketId?: string; outcomeId?: string;
};
/** `prices`: further comparable observations of the identical market, line, period and settlement (optional). */
export type Outcome = { id: string; label: string; /** V19.2: the Swarm's own reason for this outcome (optional). */ why?: string; p: number; interval: [number, number]; settle?: Settle; price?: Price; prices?: Price[]; noVig?: number; breakEven?: number; ev?: number | null; evUnavailableReason?: string; edge?: number };
export type Market = {
  id: string; kind: string; label: string; line?: number; period?: string; unit?: string; settlement: string; outcomes: Outcome[];
  mostLikely: string; bestValue: string | null; confidence: "low" | "medium" | "high"; evidenceQuality: "weak" | "moderate" | "strong";
  verdict: "pick" | "lean" | "no-pick" | "probability-only"; supporting: string[]; opposing: string[]; risks: string[];
};
export type Report = {
  schema: ReportSchema; reportId: string; modelVersion: string; createdAt: string; deliveredAt?: string;
  event: { id: string; sport: string; name: string; start: string; participants: { id: string; name: string }[] };
  markets: Market[]; sources: { url: string; fetchedAt: string; kind: string }[];
  agents: { role: string; model: string; participated: boolean; summary?: string }[];
  timing: "pre-event" | "late"; disclaimer: string;
  /** Schema 4 (optional in schema 3). */
  primary?: PrimaryDecl; factors?: Factor[]; attempts?: Attempt[];
  /** V18.1: every relevant market checked (analysed, unavailable or excluded). */ coverage?: Coverage[];
  /** Required only for a customer research event. Its claims remain attributed to the Swarm. */ requestReview?: RequestReview;
};

export const breakEven = (decimal: number) => 1 / decimal;
export const ev = (p: number, decimal: number) => p * decimal - 1;
/** Integer/quarter lines can push or settle by halves; an Asian half line is still a binary win/loss market. */
export function canPush(m: { kind?: string; label?: string; line?: number | string }) {
  const name = `${m.kind ?? ""} ${m.label ?? ""}`;
  if (/draw.?no.?bet|\bdnb\b/i.test(name)) return true;
  const l = typeof m.line === "number" ? m.line : typeof m.line === "string" && m.line.trim() ? Number(m.line) : NaN;
  return Number.isFinite(l) ? Math.abs((Math.abs(l) % 1) - 0.5) > 1e-9 : /asian/i.test(name);
}
/** Net return per unit for each settlement: win d−1, half win (d−1)/2, push 0, half loss −½, loss −1. */
export const settleEv = (s: Settle, decimal: number) => s.win * (decimal - 1) + (s.halfWin ?? 0) * (decimal - 1) / 2 - (s.halfLoss ?? 0) / 2 - s.loss;
/**
 * EV of one priced outcome: the settlement sum when the outcome states its settlement probabilities, p × decimal − 1 for
 * a market that settles win/lose only, and undefined (withheld) for a push-capable market without them.
 */
export const evWithheld = (o: Pick<Outcome, "ev" | "evUnavailableReason" | "settle">) =>
  !o.settle && o.ev == null && typeof o.evUnavailableReason === "string" && !!o.evUnavailableReason.trim();

export function outcomeEv(m: Parameters<typeof canPush>[0], o: Pick<Outcome, "p" | "ev" | "evUnavailableReason" | "settle">, decimal: number): number | undefined {
  if (evWithheld(o)) return undefined;
  if (o.settle) return validSettlement(o.settle, o.p) ? settleEv(o.settle, decimal) : undefined;
  return canPush(m) ? undefined : ev(o.p, decimal);
}
const settleSum = (s: Settle) => s.win + (s.halfWin ?? 0) + (s.push ?? 0) + (s.halfLoss ?? 0) + s.loss;
/** Σ p for binary/overlapping markets; settled exclusive outcomes also include half wins and the shared push. */
export const marketTotal = (m: Market) => {
  const sum = m.outcomes.reduce((a, o) => a + o.p, 0);
  if (overlappingDoubleChance(m)) return sum;
  // A separately listed refund is the same mass as the two sides' common push.
  const refund = m.outcomes.find(o => ((o.id === m.id + ":push" && /^push \(stake refunded\)$/i.test(o.label))
    || (canPush(m) && /draw.?no.?bet|\bdnb\b/i.test(m.kind + " " + m.label) && o.id === "push"
      && /^draw, stake refunded$/i.test(o.label)))
    && !o.settle && !o.price && !o.prices?.length);
  const sides = m.outcomes.filter(o => o !== refund);
  if (refund && sides.length === 2 && sides.every((o, i) => o.settle && validSettlement(o.settle, o.p)
      && o.settle.push === refund.p && (o.settle.halfWin ?? 0) === 0 && (o.settle.halfLoss ?? 0) === 0
      && Math.abs(o.settle.loss - sides[1 - i].p) <= 0.0005)) return sum;
  return sum + m.outcomes.reduce((a,o) => a + (o.settle?.halfWin ?? 0), 0)
    + (m.outcomes.find(o => o.settle)?.settle?.push ?? 0);
};
/**
 * V18.2: the market family a coverage entry or market belongs to, so "Total goals 1.5" and "Total goals 2.5" (or three
 * copies of one entry) count once. Unrecognised names fall back to their words without numbers.
 */
const FAMILIES: [RegExp, string][] = [
  [/double.?chance/i, "double-chance"], [/draw.?no.?bet|\bdnb\b/i, "draw-no-bet"], [/both.?teams|\bbtts\b/i, "btts"],
  [/team.?total/i, "team-total"], [/player|prop|scorer|assists|rebounds|strikeouts|shots on/i, "player-prop"],
  [/asian|handicap|spread|puck.?line|run.?line|\bats\b/i, "handicap"], [/method|round|distance|duration|ko\b|submission|decision/i, "fight-result"],
  [/set|games? (total|handicap)|tie.?break/i, "sets-games"], [/correct.?score/i, "correct-score"],
  [/total|over|under|\bo\/u\b/i, "total"], [/money.?line|1x2|match.?result|winner|\bh2h\b|head.?to.?head|three.?way|to win|full.?time result/i, "winner"],
];
const PERIOD_FAM = /(1st|2nd|3rd|first|second|third|half|period|quarter|inning|innings|map|frame)\b/i;
export function familyOf(name: string): string {
  const n = String(name ?? "");
  const f = FAMILIES.find(([re]) => re.test(n))?.[1] ?? (n.toLowerCase().replace(/[^a-z]+/g, " ").trim() || "unnamed");
  return PERIOD_FAM.test(n) ? `${f}:period` : f;
}
const isDoubleChance = (m: Pick<Market, "kind" | "label">) => familyOf(`${m.kind} ${m.label}`).split(":")[0] === "double-chance";
/** The three pairs overlap: each of home win, draw and away win appears in exactly two selections. */
function overlappingDoubleChance(m: Market): boolean {
  if (!isDoubleChance(m) || m.outcomes.length !== 3) return false;
  const pair = (o: Outcome) => {
    for (const text of [typeof o.id === "string" && o.id.startsWith(m.id + ":") ? o.id.slice(m.id.length + 1) : o.id, o.label]) {
      const key = String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/^(?:doublechance|dc)/, "").replace(/or/g, "");
      if (["1x", "x1", "homedraw", "drawhome"].includes(key)) return "1x";
      if (["x2", "2x", "drawaway", "awaydraw"].includes(key)) return "x2";
      if (["12", "21", "homeaway", "awayhome"].includes(key)) return "12";
    }
    return undefined;
  };
  const pairs = m.outcomes.map(pair);
  return pairs.every(Boolean) && new Set(pairs).size === 3
    && m.outcomes.every(o => !o.settle || !(o.settle.push || o.settle.halfWin || o.settle.halfLoss));
}
const ckey = (x: string) => String(x ?? "").toLowerCase().replace(/[^a-z0-9.+-]+/g, "");
/** V18.2: ids and labels of the markets the coverage records as analysed (and that the report delivered). */
export function analysedMarkets(r: Pick<Report, "coverage" | "markets">): string[] {
  const c = Array.isArray(r.coverage) ? r.coverage : [];
  const ok = new Set(c.filter((x) => x?.status === "analysed").map((x) => ckey(String(x.market ?? ""))));
  return (r.markets ?? []).filter((m) => ok.has(ckey(m.id)) || ok.has(ckey(m.label))).flatMap((m) => [m.id, m.label]);
}
/**
 * V18.1 audit for a ranked recommendation, V18.2 stricter: market coverage recorded with at least three DISTINCT
 * market families (repeated entries count once), every delivered market listed, every priced market listed as
 * analysed, and every unavailable or excluded check linked to its evidence (a reason and an http(s) URL). Empty = complete.
 */
export function auditGaps(r: Pick<Report, "coverage" | "markets">): string[] {
  const c = (Array.isArray(r.coverage) ? r.coverage : []).filter((x) => x && typeof x === "object" && String(x.market ?? "").trim());
  if (!c.length) return ["market coverage (markets checked and their status) was not recorded"];
  const g: string[] = [];
  const byKey = (x: string) => (r.markets ?? []).find((m) => ckey(m.id) === ckey(x) || ckey(m.label) === ckey(x));
  const fams = new Set(c.map((x) => { const m = byKey(String(x.market)); return m ? familyOf(`${m.kind} ${m.label} ${(m as { period?: string }).period ?? ""}`) : familyOf(String(x.market)); }));
  if (fams.size < 3) g.push(`only ${fams.size} distinct market famil${fams.size === 1 ? "y" : "ies"} recorded as checked (at least 3 required)`);
  const listed = new Set(c.map((x) => ckey(String(x.market))));
  const miss = (r.markets ?? []).filter((m) => !listed.has(ckey(m.id)) && !listed.has(ckey(m.label)));
  if (miss.length) g.push(`analysed market${miss.length > 1 ? "s" : ""} missing from coverage: ${miss.map((m) => m.label).join(", ")}`);
  const analysed = new Set(analysedMarkets(r).map(ckey));
  const notAnalysed = (r.markets ?? []).filter((m) => listed.has(ckey(m.id)) || listed.has(ckey(m.label))).filter((m) => m.outcomes?.some((o) => o.price) && !analysed.has(ckey(m.id)));
  if (notAnalysed.length) g.push(`priced market${notAnalysed.length > 1 ? "s" : ""} not recorded as analysed: ${notAnalysed.map((m) => m.label).join(", ")}`);
  const bare = c.filter((x) => x.status !== "analysed" && (!String(x.reason ?? "").trim() || !/^https?:\/\/\S+$/.test(String(x.url ?? ""))));
  if (bare.length) g.push(`unavailable or excluded market${bare.length > 1 ? "s" : ""} without a reason and evidence URL: ${[...new Set(bare.map((x) => String(x.market)))].join(", ")}`);
  return g;
}
/** Proportional no-vig at one book/time; exclusive outcomes total 1, the full overlapping double-chance set totals 2. */
export function noVig(prices: (Price | undefined)[], total: 1 | 2 = 1): number[] | null {
  if (prices.length < 2 || prices.some((x) => !x || !Number.isFinite(x.decimal) || !(x.decimal > 1))) return null;
  const p = prices as Price[];
  if (new Set(p.map((x) => x.book)).size !== 1 || new Set(p.map((x) => x.observedAt)).size !== 1) return null;
  const inv = p.map((x) => 1 / x.decimal), s = inv.reduce((a, b) => a + b, 0);
  const result = inv.map((x) => total * x / s);
  return result.every(x => x >= 0 && x <= 1) ? result : null;
}
const marketNoVig = (m: Market) => isDoubleChance(m) && m.outcomes.length === 3 && !overlappingDoubleChance(m)
  ? null : noVig(m.outcomes.map(o => o.price), overlappingDoubleChance(m) ? 2 : 1);
/** American odds -> decimal. */
export const decimalOf = (american: number) => (american > 0 ? 1 + american / 100 : 1 + 100 / -american);

/** Fills the derived numbers of a market from its probabilities and prices (never invents a price). */
export function derive(m: Market): Market {
  const nv = marketNoVig(m);
  const outcomes = m.outcomes.map((o, i) => o.price ? { ...o, breakEven: breakEven(o.price.decimal), ev: outcomeEv(m, o, o.price.decimal), noVig: nv?.[i], edge: nv ? o.p - nv[i] : undefined } : { ...o, breakEven: undefined, ev: undefined, noVig: undefined, edge: undefined });
  const mostLikely = [...outcomes].sort((a, b) => b.p - a.p)[0]?.id ?? "";
  const priced = outcomes.filter((o) => o.ev !== undefined && o.ev > 0).sort((a, b) => (b.ev ?? 0) - (a.ev ?? 0));
  return { ...m, outcomes, mostLikely, bestValue: priced[0]?.id ?? null };
}

const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;
// Published reports may round unit EV and break-even probability to four decimal places.
export function matchesDerived(stated: unknown, expected: number): boolean {
  if (typeof stated !== "number" || !Number.isFinite(stated) || !Number.isFinite(expected)) return false;
  if (near(stated, expected)) return true;
  const rounded = Number(stated.toFixed(4)) === stated;
  return rounded && near(stated, expected, 0.00005 + Number.EPSILON);
}
/** V21: a stated confidence word as low / medium / high (case-insensitive; "moderate" = medium), else undefined. */
export const confKey = (c: unknown): "low" | "medium" | "high" | undefined => { const x = String(c ?? "").trim().toLowerCase(); return x === "low" ? "low" : x === "medium" || x === "moderate" ? "medium" : x === "high" ? "high" : undefined; };
/** A v5 event tag has the v5 report contract only when nested in a v5 bundle. */
export function bundledEvent(schema: ReportSchema, r: Report): Report {
  return schema === REPORT_SCHEMA && String(r?.schema) === "imd-picks.event/5" ? { ...r, schema: REPORT_SCHEMA } : r;
}
export function validate(r: Report): string[] {
  const e: string[] = [];
  if (!KNOWN_SCHEMAS.includes(r.schema)) e.push(`schema must be ${REPORT_SCHEMA} (or ${REPORT_SCHEMA_V4} / ${REPORT_SCHEMA_V3} for older jobs)`);
  const v4 = r.schema === REPORT_SCHEMA_V4 || r.schema === REPORT_SCHEMA;
  const insufficient = v4 && r.primary?.decision === "insufficient-evidence";
  if (r.schema === REPORT_SCHEMA_V4) e.push(...v4Errors(r));
  else if (r.schema === REPORT_SCHEMA) e.push(...v5Errors(r));
  if (!r.event?.id || !r.event.participants?.every((p) => p.id)) e.push("event and participant ids are required");
  if (typeof r.event?.id === "string" && r.event.id.includes(":research:") && !isResearchEventId(r.event.id)) e.push("customer research: invalid namespaced event identity");
  if (!r.modelVersion) e.push("modelVersion is required");
  if (r.deliveredAt && Date.parse(r.deliveredAt) >= Date.parse(r.event.start) && r.timing !== "late") e.push("a report delivered at or after the start must be labelled late");
  if (r.timing === "pre-event" && !r.deliveredAt) e.push("pre-event timing needs deliveredAt");
  if (!r.agents?.length || !r.agents.some((a) => a.participated)) e.push("agent participation must be recorded");
  // An unsuccessful customer verification must not invent a successfully fetched source to satisfy this gate.
  // Its dated attempts remain required, and it may deliver no probabilities or prices.
  const documentedFailure = isResearchEventId(r.event?.id) && r.requestReview?.verification === "unverified"
    && insufficient && Array.isArray(r.markets) && r.markets.length === 0
    && Array.isArray(r.attempts) && r.attempts.some(a => validVerificationAttempt(a, r.deliveredAt));
  if (!r.sources?.length && !(Array.isArray(r.sources) && documentedFailure)) e.push("sources are required");
  for (const s of r.sources ?? []) {
    if (!/^https?:\/\/\S+$/.test(s?.url ?? "")) e.push("every source needs an http(s) URL");
    if (Number.isNaN(Date.parse(s?.fetchedAt ?? ""))) e.push(`source ${s?.url || "(blank)"}: fetchedAt must be a valid time`);
  }
  // Completeness: an event report is research only with at least one analysed market (a "no-pick" verdict counts; it
  // still carries probabilities, confidence and arguments). Metadata, sources and agent labels alone are incomplete.
  if (!Array.isArray(r.markets) || (r.markets.length === 0 && !insufficient)) e.push("no market analysis: at least one market with probabilities, confidence, arguments and a verdict (no-pick included) is required");
  for (const m of Array.isArray(r.markets) ? r.markets : []) {
    if (!m || typeof m !== "object") { e.push("no market analysis: a market entry is not an object"); continue; }
    if (!Array.isArray(m.outcomes) || m.outcomes.length < 2) { e.push(`${m.id}: no market analysis: a market needs at least two outcomes with probabilities`); continue; }
    if (m.outcomes.some(o => !o || typeof o !== "object")) { e.push(`${m.id}: every outcome must be an object`); continue; }
    if (m.outcomes.some(o => typeof o.id !== "string" || !o.id.trim()) || new Set(m.outcomes.map(o => o.id)).size !== m.outcomes.length) e.push(`${m.id}: outcome ids must be present and distinct`);
    if (!["pick", "lean", "no-pick", "probability-only"].includes(m.verdict)) e.push(`${m.id}: verdict must be pick, lean, no-pick or probability-only`);
    // V21: confidence is matched case-insensitively and "moderate" is the same level as "medium" (the Swarm writes
    // "LOW" / "MODERATE"); the delivered word is kept as written for display.
    if (!confKey(m.confidence)) e.push(`${m.id}: confidence must be low, medium or high`);
    if (!Array.isArray(m.risks)) e.push(`${m.id}: risks must be listed (an empty list when none)`);
    for (const o of m.outcomes) if (o?.settle) {
      const st = o.settle; const xs = settlementParts(st);
      if (!xs.every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1)) e.push(`${m.id}/${o.id}: settle probabilities must be between 0 and 1`);
      else if (!near(settleSum(st), 1, 0.005)) e.push(`${m.id}/${o.id}: settle probabilities sum to ${settleSum(st).toFixed(4)}`);
      if (!near(st.win, o.p, 0.0005)) e.push(`${m.id}/${o.id}: settle.win must equal p`);
    }
    const sum = m.outcomes.every(o => typeof o.p === "number" && Number.isFinite(o.p)) ? marketTotal(m) : NaN;
    const overlapping = overlappingDoubleChance(m);
    if (isDoubleChance(m) && m.outcomes.length === 3 && !overlapping) e.push(`${m.id}: overlapping double chance requires distinct 1X, X2 and 12 outcomes without pushes`);
    if (!near(sum, overlapping ? 2 : 1, 0.005)) e.push(`${m.id}: probabilities sum to ${sum.toFixed(4)}`);
    if (!m.settlement) e.push(`${m.id}: settlement rule missing`);
    const nv = marketNoVig(m);
    m.outcomes.forEach((o, i) => {
      if (!(typeof o.p === "number" && Number.isFinite(o.p) && o.p >= 0 && o.p <= 1)) e.push(`${m.id}/${o.id}: p out of range`);
      if (!(Array.isArray(o.interval) && o.interval.length === 2 && o.interval.every(x => typeof x === "number" && Number.isFinite(x)) && o.interval[0] <= o.p && o.p <= o.interval[1] && o.interval[0] >= 0 && o.interval[1] <= 1)) e.push(`${m.id}/${o.id}: interval must contain p`);
      for (const q of [o.price, ...(o.prices ?? [])].filter(Boolean) as Price[]) {
        if (!(typeof q.decimal === "number" && Number.isFinite(q.decimal) && q.decimal > 1)) e.push(`${m.id}/${o.id}: price must be a finite decimal above 1`);
        if (!q.book?.trim()) e.push(`${m.id}/${o.id}: price needs a named bookmaker`);
        if (Number.isNaN(Date.parse(q.observedAt ?? ""))) e.push(`${m.id}/${o.id}: price needs a valid observation time`);
      }
      if (o.price) {
        if (!matchesDerived(o.breakEven, 1 / o.price.decimal)) e.push(`${m.id}/${o.id}: break-even wrong`);
        // V18.1: settled outcomes use the settlement sum; a push-capable market without settle may omit EV (withheld) or
        // carry the legacy binary figure, which the site never uses for a recommendation.
        const want = outcomeEv(m, o, o.price.decimal);
        if (!evWithheld(o) && (want !== undefined || o.ev !== undefined)
            && !matchesDerived(o.ev, want ?? ev(o.p, o.price.decimal))) e.push(`${m.id}/${o.id}: EV wrong`);
        for (const q of [o.price, ...(o.prices ?? [])]) if (q?.url !== undefined && !/^https?:\/\/\S+$/.test(q.url)) e.push(`${m.id}/${o.id}: price url must be http(s)`);
        if (o.noVig !== undefined && (!nv || !near(o.noVig, nv[i]))) e.push(`${m.id}/${o.id}: no-vig must come from the same market, book and time`);
      } else if (o.ev != null || o.noVig != null || o.edge != null) e.push(`${m.id}/${o.id}: EV/no-vig without a price`);
    });
    const top = [...m.outcomes].sort((a, b) => b.p - a.p)[0];
    if (top && m.mostLikely !== top.id) e.push(`${m.id}: mostLikely must be the highest probability`);
    if (m.verdict === "pick") {
      const bv = m.outcomes.find((o) => o.id === m.bestValue);
      // V21: a Swarm pick at negative EV is the Swarm's original conclusion: it is shown as delivered with a
      // negative-value flag (never rejected, replaced or reranked), the pick verdict is not a validity rule.
      void bv;
      if (m.evidenceQuality === "weak") e.push(`${m.id}: no pick on weak evidence`);
    }
    if (m.outcomes.every((o) => !o.price) && (m.verdict === "pick" || m.verdict === "lean")) e.push(`${m.id}: unpriced market can only be no-pick or probability-only`);
    if (!m.opposing?.length) e.push(`${m.id}: opposing arguments are required`);
  }
  for (const c of Array.isArray(r.coverage) ? r.coverage : r.coverage === undefined ? [] : [null]) {
    if (!c || typeof c !== "object" || !String(c.market ?? "").trim()) { e.push("coverage: every entry needs a market"); continue; }
    if (!["analysed", "unavailable", "excluded"].includes(c.status)) e.push(`coverage/${c.market}: status must be analysed, unavailable or excluded`);
    else if (c.status !== "analysed" && !String(c.reason ?? "").trim()) e.push(`coverage/${c.market}: an unavailable or excluded market needs its reason`);
  }
  e.push(...researchReportErrors(r));
  return e;
}

/** Schema-5 checks: the schema-4 rules, except that attempts and factors are optional and checked only when present. */
export function v5Errors(r: Report): string[] {
  const hasA = Array.isArray(r.attempts), hasF = Array.isArray(r.factors);
  return v4Errors(r).filter((x) => !(x.startsWith("attempts") && (!hasA || x.startsWith("attempts: no "))) && !(x.startsWith("factors") && (!hasF || / missing$/.test(x))));
}
const isoUtc = (s: unknown) => typeof s === "string" && /(Z|[+-]00:?00)$/.test(s) && !Number.isNaN(Date.parse(s));
/** Schema-4 research checks. Each is a delivered field, never inferred from prose. */
export function v4Errors(r: Report): string[] {
  const e: string[] = [];
  const at = Array.isArray(r.attempts) ? r.attempts : [];
  if (!Array.isArray(r.attempts)) e.push("attempts are required (odds, news, injuries-lineups, sport-stats)");
  for (const k of ATTEMPT_KINDS) {
    const xs = at.filter((a) => a?.kind === k);
    if (!xs.length) { e.push(`attempts: no ${k} attempt recorded`); continue; }
    for (const a of xs) {
      if (!String(a.source ?? "").trim()) e.push(`attempts/${k}: source is required`);
      if (!isoUtc(a.at)) e.push(`attempts/${k}: at must be a UTC time`);
      if (!["found", "partial", "not-found", "blocked", "failed"].includes(a.result)) e.push(`attempts/${k}: result must be found, partial, not-found, blocked or failed`);
      if (a.result !== "found" && !String(a.reason ?? "").trim()) e.push(`attempts/${k}: a gap needs its reason`);
      if (a.url !== undefined && !/^https?:\/\/\S+$/.test(a.url)) e.push(`attempts/${k}: url must be http(s)`);
    }
  }
  const fs = Array.isArray(r.factors) ? r.factors : [];
  const ids = fs.map((f) => f?.id);
  for (const id of FACTOR_IDS) if (!ids.includes(id)) e.push(`factors: ${id} missing`);
  if (new Set(ids).size !== ids.length) e.push("factors: an id is listed twice");
  for (const f of fs) {
    if (!(FACTOR_IDS as readonly string[]).includes(f?.id)) e.push(`factors: unknown id ${String(f?.id)}`);
    if (!["checked", "not-applicable", "not-checked"].includes(f?.status)) e.push(`factors/${f?.id}: status must be checked, not-applicable or not-checked`);
    if (f?.status === "checked" && !String(f.finding ?? "").trim()) e.push(`factors/${f.id}: a checked factor needs its finding`);
    if (f && f.status !== "checked" && !String(f.reason ?? "").trim()) e.push(`factors/${f.id}: needs the reason it was not checked`);
  }
  const p = r.primary;
  if (!p || typeof p !== "object") e.push("primary is required: {marketId, outcomeId, why} or {decision:\"insufficient-evidence\", why}");
  else if (p.decision === "insufficient-evidence") { if (!String(p.why ?? "").trim()) e.push("primary: an insufficient-evidence decision needs its why"); }
  else {
    const m = Array.isArray(r.markets) ? r.markets.find((x) => x?.id === p.marketId) : undefined;
    if (!m) e.push(`primary: market ${String(p.marketId)} is not in markets`);
    else if (!m.outcomes?.some((o) => o.id === p.outcomeId)) e.push(`primary: outcome ${String(p.outcomeId)} is not an outcome of ${m.id}`);
    if (!String(p.why ?? "").trim()) e.push("primary: why is required");
  }
  return e;
}

/**
 * Combined probability for a multi-leg selection. Legs on DIFFERENT events are treated as independent (product).
 * Legs on the SAME event are correlated; without a joint model the combination is refused (null), never guessed.
 */
export function combined(legs: { eventId: string; p: number }[]): { p: number | null; reason: string } {
  const ids = legs.map((l) => l.eventId);
  if (new Set(ids).size !== ids.length) return { p: null, reason: "same-event legs are correlated; no joint model, not combined" };
  return { p: legs.reduce((a, l) => a * l.p, 1), reason: "independent events: product of probabilities" };
}

/** Scoring for settled binary predictions (track record and model promotion). */
export function scores(xs: { p: number; won: boolean }[]) {
  const n = xs.length;
  if (!n) return { n, brier: NaN, logLoss: NaN, accuracy: NaN, calibration: [] as { bin: string; n: number; meanP: number; hitRate: number }[] };
  const clip = (p: number) => Math.min(1 - 1e-9, Math.max(1e-9, p));
  const brier = xs.reduce((a, x) => a + (x.p - (x.won ? 1 : 0)) ** 2, 0) / n;
  const logLoss = -xs.reduce((a, x) => a + (x.won ? Math.log(clip(x.p)) : Math.log(1 - clip(x.p))), 0) / n;
  const accuracy = xs.filter((x) => (x.p >= 0.5) === x.won).length / n;
  const bins = Array.from({ length: 10 }, (_, i) => xs.filter((x) => x.p >= i / 10 && (x.p < (i + 1) / 10 || (i === 9 && x.p === 1))));
  return { n, brier, logLoss, accuracy, calibration: bins.map((b, i) => ({ bin: `${i * 10}-${i * 10 + 10}%`, n: b.length, meanP: b.length ? b.reduce((a, x) => a + x.p, 0) / b.length : NaN, hitRate: b.length ? b.filter((x) => x.won).length / b.length : NaN })).filter((b) => b.n) };
}
/** Hypothetical flat-stake ROI over settled priced picks (voids excluded and counted). */
export function roi(xs: { decimal: number; result: "win" | "loss" | "void" }[]) {
  const s = xs.filter((x) => x.result !== "void");
  const profit = s.reduce((a, x) => a + (x.result === "win" ? x.decimal - 1 : -1), 0);
  return { staked: s.length, voids: xs.length - s.length, profit, roi: s.length ? profit / s.length : NaN };
}
/** Leakage guard: a training row is usable only if its result was known strictly before the cutoff. */
export const leakFree = <T extends { recordedAt: number; knownAt?: number }>(rows: T[], cutoff: number) => rows.filter((r) => r.recordedAt < cutoff && r.knownAt !== undefined && r.knownAt < cutoff);

/**
 * A delivered v3 report file (report.json): one Report per selected event, `{ schema, reports: Report[] }`, or a
 * single Report for a one-event order. Each report is validated against the CONFIRMED delivery time (the chain's
 * reportedAt), never the time the report claims for itself: a report confirmed at or after its event's start, or after
 * the order's escrow deadline, must say timing "late" and is never pre-event.
 */
export type Bundle = { schema: ReportSchema; requestId?: string; reports: Report[];
  /** V21: report-wide fields as delivered (never recomputed): the Swarm's event ranking, warnings, parlay disclosure and method. */
  summary?: { rankedEventIds?: string[]; warning?: string }; parlay?: Record<string, unknown>; methodology?: Record<string, unknown>; delivery?: string; researchCutoff?: string; briefVersion?: string };
export function parseBundle(v: unknown): Bundle | null {
  if (!v || typeof v !== "object") return null;
  const x = v as Partial<Bundle> & Partial<Report>;
  if (!KNOWN_SCHEMAS.includes(x.schema as string)) return null;
  if (Array.isArray(x.reports)) return x as Bundle;
  if (x.event && Array.isArray(x.markets)) return { schema: x.schema as ReportSchema, reports: [x as Report] };
  return null;
}
/**
 * V16.1.1: the ONE parser for a delivered report file, shared by the browser, the settlement Worker and the indexer.
 * A hash-verified standalone report.json is parsed whole; a hash-verified report.md (the Markdown fallback the brief asks
 * for) yields the schema-3 bundle from its fenced ```json block, which the same artifact hash covers. Anything else is
 * null. The caller still applies the same validateBundle gate (completeness, timing, schema) to either form.
 */
export function bundleFromText(text: string): Bundle | null {
  const t = text.replace(/^\uFEFF/, "");
  try { const b = parseBundle(JSON.parse(t)); if (b) return b; } catch { /* not whole-file JSON */ }
  for (const m of t.matchAll(/```json[ \t]*\r?\n([\s\S]*?)\r?\n```/g)) {
    try { const b = parseBundle(JSON.parse(m[1])); if (b) return b; } catch { /* not this block */ }
  }
  return null;
}
/** Every bundle a text carries, whole-file JSON first, then each fenced block in order. */
export function bundlesFromText(text: string): Bundle[] {
  const t = text.replace(/^\uFEFF/, "");
  const out: Bundle[] = [];
  try { const b = parseBundle(JSON.parse(t)); if (b) out.push(b); } catch { /* not whole-file JSON */ }
  for (const m of t.matchAll(/```json[ \t]*\r?\n([\s\S]*?)\r?\n```/g)) { try { const b = parseBundle(JSON.parse(m[1])); if (b) out.push(b); } catch { /* not this block */ } }
  return out;
}
export const bundlesFromBytes = (bytes: Uint8Array) => { try { return bundlesFromText(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return []; } };
/**
 * V16.1.2: the gate over every hash-verified candidate in JSON-first order. A candidate that fails validation does not
 * veto the next one: the first fully valid bundle is used, and every rejected candidate is kept in `rejected` with its
 * reasons, so the delivery record shows which file failed and which fallback was used.
 */
export function firstValid<T>(cands: { name: string; bundles: Bundle[] }[], check: (b: Bundle) => { errors: string[] } & T): { ok: boolean; errors: string[]; used?: string; rejected: { name: string; errors: string[] }[]; result?: T } {
  const ordered = cands.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c.name) - rank(b.c.name) || a.i - b.i).map((x) => x.c);
  const rejected: { name: string; errors: string[] }[] = [];
  for (const c of ordered) for (const b of c.bundles) {
    const r = check(b);
    if (!r.errors.length) return { ok: true, errors: [], used: c.name, rejected, result: r };
    rejected.push({ name: c.name, errors: r.errors });
  }
  return { ok: false, errors: rejected.flatMap((x) => x.errors.map((e) => `${x.name}: ${e}`)), rejected };
}
const rank = (n: string) => (/report\.json$/i.test(n) ? 0 : /report\.md$/i.test(n) ? 1 : 2);
export const bundleFromBytes = (bytes: Uint8Array) => { try { return bundleFromText(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return null; } };
/** Delivered files that can carry the schema-3 bundle: report.json itself or report.md with its fenced block. */
export const isReportCandidate = (name: string) => /(^|[\\/])report\.(json|md)$/i.test(name.split("?")[0]);

/**
 * V9.1: the ESPN ids of the events a job body purchased, in body order ("1. [NHL] A at B | starts … | espn hockey/nhl 7").
 * The same line format jobBody() writes and eventsOf() reads. V9.2: checkout submits the body as
 * JSON.stringify({ skill, objective }), whose newlines are escaped, so the event lines are read from the parsed
 * objective; a legacy plain-text body is read as it is. Call it only on a body whose hash has already been verified.
 */
export function objectiveText(body: string): string {
  try { const j = JSON.parse(body) as { objective?: unknown }; if (j && typeof j === "object" && typeof j.objective === "string") return expandP3(j.objective); } catch { /* plain text */ }
  return body;
}
/**
 * V19.5: the league keys of a compact job body ("Leagues: A=Premier League (espn soccer/eng.1); B=NHL (espn hockey/nhl)").
 * Compact rows reference the key in place of the league name and the ESPN path ("1. [A] X at Y | starts … | espn A 401…").
 */
export function leagueKeys(objective: string): Map<string, { name: string; path: string }> {
  const out = new Map<string, { name: string; path: string }>();
  const m = /(?:^|\n)Leagues: ([^\n]+)/.exec(objective);
  if (m) for (const x of m[1].matchAll(/(?:^|; )([A-Z])=(.+?) \((?:espn|research) ([^\s)]+)\)(?=;|$)/g)) out.set(x[1], { name: x[2], path: x[3] });
  return out;
}
export const isResearchPath = (path?: string) => /^research\/[a-z][a-z0-9-]*$/.test(path ?? "");
export const isResearchEventId = (id: unknown) => typeof id === "string" && /^[a-z][a-z0-9-]*:research:r-[a-f0-9]{64}$/.test(id);
/** The internal fixture key may be a provider id or an explicitly namespaced customer request. */
export const reportEventIdOf = (id: unknown) => typeof id === "string" && isResearchEventId(id) ? id.split(":")[2] : espnIdOf(id);
/** Customer data is parsed as data only. Its URL, price and time are never promoted to observed evidence. */
export function researchDataOf(value: unknown): ResearchRequestData | undefined {
  let v: unknown = value;
  if (typeof value === "string") { try { v = JSON.parse(value); } catch { return; } }
  if (!v || typeof v !== "object" || Array.isArray(v)) return;
  const x = v as Record<string, unknown>;
  for (const k of ["categoryId", "categoryName", "sourceUrl", "market", "period", "selection"])
    if (typeof x[k] !== "string" || (k !== "selection" && !(x[k] as string).trim()) || (x[k] as string).length > 2048 || /[\u0000-\u001f]/.test(x[k] as string)) return;
  if (!["sport", "esport", "simulation", "special"].includes(String(x.categoryKind))) return;
  try { const u = new URL(x.sourceUrl as string); if (!/^https?:$/.test(u.protocol) || u.username || u.password) return; } catch { return; }
  for (const k of ["line", "decimalOdds"]) if (x[k] !== undefined && (typeof x[k] !== "number" || !Number.isFinite(x[k]))) return;
  if (x.decimalOdds !== undefined && (x.decimalOdds as number) <= 1) return;
  for (const k of ["unit", "settlement", "observedAt"]) if (x[k] !== undefined && (typeof x[k] !== "string" || (x[k] as string).length > 2048 || /[\u0000-\u001f]/.test(x[k] as string))) return;
  if (x.observedAt !== undefined && !Number.isFinite(Date.parse(x.observedAt as string))) return;
  return x as unknown as ResearchRequestData;
}
export type PurchasedEvent = { league: string; label: string; start: string; provider: "espn" | "research"; path: string; id: string; research?: ResearchRequestData };
/** Reads the exact new-format event rows; existing ESPN/provider rows retain their original identities. */
export function purchasedEvents(body: string): PurchasedEvent[] {
  const text = objectiveText(body), keys = leagueKeys(text);
  return [...text.matchAll(/(?:^|\n)\d+\. \[([^\]\n]+)\] ([^\n]+?) \| starts (\S+) \| (espn|research) (\S+) (\S+)(?: \| customer ([^\n]+))?/g)].map(m => ({
    league: keys.get(m[1])?.name ?? m[1], label: m[2], start: m[3], provider: m[4] as "espn" | "research",
    path: keys.get(m[5])?.path ?? m[5], id: m[6], ...(m[4] === "research" ? { research: researchDataOf(m[7]) } : {}),
  }));
}
export const purchasedResearchEvents = (body: string) => purchasedEvents(body).filter(e => e.provider === "research");
export function purchasedEventIds(body: string): string[] {
  return purchasedEvents(body).map(e => e.id);
}
/** V16.1.2: the ESPN feed path of each purchased event, in body order ("basketball/nba"), aligned with purchasedEventIds. */
export function purchasedEventPaths(body: string): string[] {
  return purchasedEvents(body).map(e => e.path);
}
const ALIAS: Record<string, string[]> = { soccer: ["football", "soccer"], mma: ["mma", "ufc"], racing: ["racing", "motorsport", "motorsports", "f1"] };
/** A report names the purchased sport/league; legacy "sports" ids also need an explicit matching event sport. */
export function prefixFits(eventId: string, path: string, eventSport?: unknown) {
  const pre = eventId.split(":")[0]?.toLowerCase() ?? "";
  const [sport, league] = path.toLowerCase().split("/");
  if (sport === "research") return isResearchEventId(eventId) && pre === league;
  if (isResearchEventId(eventId) || eventId.includes(":research:")) return false;
  const names = [sport, league, ...(ALIAS[sport] ?? [])];
  // ESPN fixture numbers alone are not a sport identity. Callers also require the exact purchased ESPN id.
  return pre === "sports" ? typeof eventSport === "string" && names.includes(eventSport.trim().toLowerCase()) : names.includes(pre);
}
/** The ESPN id inside a report event id "<sport>:espn:<espn id>"; undefined for any other shape. */
export const espnIdOf = (eventId: unknown) => (typeof eventId === "string" ? /^[a-z0-9.-]+:espn:([^:\s]+)$/i.exec(eventId)?.[1] : undefined);
const sameClaim = (a: unknown, b: unknown) => typeof a === "string" && typeof b === "string" && a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
const validVerificationAttempt = (a: Attempt | undefined, deliveredAt?: string) => a?.kind === "event-verification"
  && typeof a.source === "string" && !!a.source.trim() && /^https?:\/\/\S+$/.test(a.url ?? "")
  && isoUtc(a.at) && (!deliveredAt || Date.parse(a.at) <= Date.parse(deliveredAt))
  && ["blocked", "not-found", "failed", "partial"].includes(a.result) && typeof a.reason === "string" && !!a.reason.trim();
/** An unverified customer event can yield an explanation, never invented forecasts or prices. */
export function researchReportErrors(r: Report): string[] {
  if (!isResearchEventId(r.event?.id)) return [];
  const e: string[] = [], q = r.requestReview;
  if (!q || typeof q !== "object") return ["customer research: requestReview is required"];
  if (!["verified", "unverified"].includes(q.verification)) e.push("customer research: verification must be verified or unverified");
  if (!/^https?:\/\/\S+$/.test(q.sourceUrl ?? "")) e.push("customer research: the supplied source URL must be recorded");
  if (typeof q.market !== "string" || !q.market.trim() || typeof q.period !== "string" || !q.period.trim() || typeof q.selection !== "string") e.push("customer research: the requested market, period and selection must be recorded");
  if (!["analysed", "unavailable", "excluded"].includes(q.coverage) || typeof q.reason !== "string" || !q.reason.trim()) e.push("customer research: requested-market coverage and its reason are required");
  if (q.verification === "unverified") {
    const attempts = Array.isArray(r.attempts) ? r.attempts.filter(a => a?.kind === "event-verification") : [];
    if (!attempts.length || attempts.some(a => !validVerificationAttempt(a, r.deliveredAt))) e.push("customer research: unsuccessful event verification needs source, URL, actual UTC attempt, result and reason");
    if (q.coverage === "analysed") e.push("customer research: an unverified event cannot have analysed market coverage");
  }
  if (q.verification !== "verified" || q.coverage !== "analysed") {
    if (r.primary?.decision !== "insufficient-evidence" || r.markets?.length || (r as Report & { alternatives?: unknown[] }).alternatives?.length)
      e.push("customer research: unverified or unsupported requests require insufficient-evidence without numeric forecasts or prices");
  } else {
    if (!q.verifiedStart || !Number.isFinite(Date.parse(q.verifiedStart)) || Date.parse(q.verifiedStart) !== Date.parse(r.event.start)) e.push("customer research: the independently verified start must match the reported event");
    const source = Array.isArray(r.sources) ? r.sources.find(s => s?.url === q.verificationUrl) : undefined;
    if (!source || !Number.isFinite(Date.parse(source.fetchedAt)) || (r.deliveredAt && Date.parse(source.fetchedAt) > Date.parse(r.deliveredAt))) e.push("customer research: dated independent event verification must be cited");
    const m = Array.isArray(r.markets) ? r.markets.find(x => x?.id === q.marketId) : undefined;
    if (!m || !Array.isArray(m.outcomes) || !m.outcomes.some(o => o?.id === q.outcomeId)) e.push("customer research: analysed request must identify its market and outcome");
  }
  return e;
}
/** Compare the report's review with the immutable customer data committed in the paid body. */
export function researchRequestErrors(r: Report, request: { start?: string; research?: ResearchRequestData }): string[] {
  if (!isResearchEventId(r.event?.id)) return [];
  const data = request.research, q = r.requestReview;
  if (!data) return ["customer research: the original request data is unavailable"];
  if (!q) return [];
  const e: string[] = [];
  if (q.sourceUrl !== data.sourceUrl || !sameClaim(q.market, data.market) || !sameClaim(q.period, data.period) || !sameClaim(q.selection, data.selection)) e.push("customer research: requestReview does not match the supplied source and exact market request");
  if (request.start && Date.parse(r.event.start) !== Date.parse(request.start)) e.push("customer research: the supplied event time changed; do not substitute another fixture");
  if (data.categoryKind === "simulation" && (q.verification === "verified" || r.markets?.length)) e.push("customer research: opaque simulated outcomes cannot be forecast or assigned an edge");
  if (q.coverage === "analysed" && data.selection) {
    const m = Array.isArray(r.markets) ? r.markets.find(x => x?.id === q.marketId) : undefined;
    const o = Array.isArray(m?.outcomes) ? m.outcomes.find(x => x?.id === q.outcomeId) : undefined;
    if (!m || !sameClaim(m.label, data.market) || !sameClaim(m.period, data.period) || !o || !sameClaim(o.label, data.selection)
        || (data.line !== undefined && m.line !== data.line) || (data.unit && !sameClaim(m.unit, data.unit)) || (data.settlement && !sameClaim(m.settlement, data.settlement)))
      e.push("customer research: analysed market must preserve the requested selection, line, period, unit and settlement rules");
  }
  return e;
}
/**
 * V9.1 completeness: exactly one report per purchased event. `purchased` are the ESPN ids from the Intake request whose
 * body hash the escrow committed. Missing, duplicate and unrelated events are each an error, so a partial delivery
 * can never be attested or settled as the complete paid delivery.
 */
export function completenessErrors(reports: { event?: { id?: unknown; sport?: unknown } }[], purchased: string[] | undefined, events: number | undefined, paths?: string[]): string[] {
  const errors: string[] = [];
  if (!purchased) return ["the purchased event list (the Intake request body committed by the escrow) is not available"];
  const want = [...new Set(purchased)];
  if (want.length !== purchased.length) errors.push("the purchased request lists an event twice");
  if (events !== undefined && want.length !== events) errors.push(`the purchased request lists ${want.length} events but the order is for ${events}`);
  const seen = new Map<string, number>();
  for (const r of reports) {
    const id = reportEventIdOf(r?.event?.id);
    if (!id) { errors.push(`${String(r?.event?.id ?? "?")}: event id is not "<sport>:espn:<espn id>" or "<sport>:research:<research id>"`); continue; }
    seen.set(id, (seen.get(id) ?? 0) + 1);
    if (!want.includes(id)) errors.push(`${String(r.event!.id)}: not one of the purchased events`);
    else if (paths?.length === purchased.length && !prefixFits(String(r.event!.id), paths[purchased.indexOf(id)], r.event!.sport)) errors.push(`${String(r.event!.id)}: not one of the purchased events (purchased espn ${paths[purchased.indexOf(id)]} ${id})`);
  }
  for (const [id, n] of seen) if (n > 1 && want.includes(id)) errors.push(`espn ${id}: ${n} reports for one purchased event`);
  const missing = want.filter((id) => !seen.has(id));
  if (missing.length) errors.push(`${missing.length} purchased event${missing.length > 1 ? "s have" : " has"} no report: espn ${missing.join(", ")}`);
  return errors;
}
export function validateBundle(b: Bundle, confirmedAtMs: number, opts: { deliverByMs?: number; maxEvents?: number; purchased?: string[]; purchasedPaths?: string[]; researchRequests?: PurchasedEvent[]; requireComplete?: boolean } = {}): { errors: string[]; reports: Report[] } {
  const errors: string[] = [];
  if (!b.reports.length) errors.push("the bundle has no reports");
  if (opts.maxEvents && b.reports.length > opts.maxEvents) errors.push(`the bundle has ${b.reports.length} reports for ${opts.maxEvents} events`);
  if (opts.requireComplete) errors.push(...completenessErrors(b.reports, opts.purchased, opts.maxEvents, opts.purchasedPaths));
  const reports = b.reports.map((r) => {
    const late = confirmedAtMs >= Date.parse(r?.event?.start ?? "") || (opts.deliverByMs !== undefined && confirmedAtMs > opts.deliverByMs);
    const fixed = { ...bundledEvent(b.schema, r), deliveredAt: new Date(confirmedAtMs).toISOString() } as Report;
    if (late && r.timing !== "late") errors.push(`${r?.event?.id ?? "?"}: confirmed at ${fixed.deliveredAt}, after the deadline or start, but not labelled late`);
    for (const e of validate(fixed)) errors.push(`${r?.event?.id ?? "?"}: ${e}`);
    if (isResearchEventId(r?.event?.id) && (opts.requireComplete || opts.researchRequests)) {
      const request = opts.researchRequests?.find(x => x.id === reportEventIdOf(r.event.id) && prefixFits(r.event.id, x.path));
      for (const e of researchRequestErrors(fixed, request ?? {})) errors.push(`${r.event.id}: ${e}`);
    }
    return late ? { ...fixed, timing: "late" as const } : fixed;
  });
  return { errors, reports };
}
