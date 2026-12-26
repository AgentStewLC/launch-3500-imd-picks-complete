/**
 * V18 best-bet selection. The Swarm researches every relevant market of an event and states its probability for each
 * outcome and the bookmaker price it observed. This module does NOT predict anything: it takes only those figures from
 * the delivered report, recomputes the implied probability (1 / decimal), the expected value (p × decimal − 1) and the
 * edge (p − implied), classifies the risk, and sorts every event into one of three classes:
 *
 *   HIGH PROBABILITY  p ≥ 65 %, EV ≥ +1 %, risk not high
 *   BEST VALUE        EV ≥ +3 %, p ≥ 40 %, risk not high
 *   NO BET            everything else, and every event the Swarm itself marked no-bet, lean, or insufficient evidence
 *
 * A likely outcome is not a profitable bet: an outcome at 80 % priced at 1.20 (implied 83 %) has negative EV and is
 * never recommended. The winner market gets no preference. V18.1: the recommendation is always the highest-scoring
 * qualifying outcome across every market; when the Swarm's own primary differs it stays visible as a separately
 * attributed forecast with the difference in probability, EV and risk. Each outcome is judged with its own market's
 * confidence, evidence and verdict (a market the Swarm marked no-pick is never recommended). Only the newest observation
 * per bookmaker and exact outcome (market, line, period, settlement rule, unit) counts, and only inside the freshness
 * window and not after the confirmed delivery. V18.2: the best price across books is taken among sourced quotes only;
 * push/half-settling markets need settlement probabilities in every format (EV = Σ settlement probability × net return);
 * every recommendation needs a quote URL and a complete market-coverage audit (structured or Markdown); and only an
 * explicit event-level decision vetoes every market. Nothing missing is filled in.
 */
import { isPrimaryPrice, isStamp, periodKey, marketAudit, pushCapable, type DocEvent, type Price, type ReportDoc } from "./reportdoc";
import { handicapDisplayMarket } from "./reportOutcomeLine";
import { outcomeEv } from "./engine/report";
export { pushCapable };

export type Tier = "high-probability" | "best-value" | "no-bet";
export type Risk = "low" | "moderate" | "high";

/** The published thresholds (README and the report's method note quote them). */
export const RULES = {
  highProbability: 0.65,
  highProbabilityMinEv: 0.01,
  valueMinEv: 0.03,
  valueMinProbability: 0.4,
  highRiskProbability: 0.4,
  moderateRiskProbability: 0.6,
  wideInterval: 0.25,
  mediumInterval: 0.15,
  /** EV counted in the strength score is capped, so a long shot's large EV cannot outrank a solid edge. */
  evCap: 0.2,
  /** A quote older than this before the report's cutoff (or the event start when no cutoff is known) is stale. */
  maxQuoteAgeHours: 72,
} as const;

export type Candidate = {
  key: string; market: string; selection: string; line?: number; period?: string;
  /** V18.2: the stated settlement rule and unit, part of the exact outcome (regulation vs overtime bets are distinct). */
  rule?: string; unit?: string;
  p: number; range?: [number, number]; decimal: number; book: string; at: string; url?: string;
  implied: number; ev: number; edge: number;
  risk: Risk; riskWhy: string[]; tier: Tier; strength: number;
  primary: boolean; winnerMarket: boolean; prop: boolean;
  /** This market's own confidence and evidence (never borrowed from another market). */
  confidence?: string; evidence?: string; support?: string;
  /** Settlement probabilities when the market can push or settle by halves. */
  push?: number;
  /** Why this outcome cannot be recommended whatever its figures (market marked no-pick, no quote source). */
  blocked?: string;
};
export type QuoteNote = { superseded: number; stale: number; late: number; unsettled: number; unsourced: number };
export type EventBet = {
  e: DocEvent; tier: Tier; best?: Candidate;
  /** The strongest priced outcome when the event is NO BET (shown as "closest market", never as a pick). */
  closest?: Candidate;
  /** The Swarm's own primary outcome when it is not the recommendation (shown as a separately attributed forecast). */
  swarmPrimary?: Candidate;
  candidates: Candidate[];
  /** Distinct markets the report covers for this event, priced or not. */
  markets: string[];
  pricedMarkets: number;
  reason: string; reasonVars?: Record<string, string | number>;
  source: "swarm-primary" | "swarm-market" | null;
  /** The class the Swarm itself stated, when it stated one. */
  swarmTier?: Tier;
  conflict?: { stated: Tier; computed: Tier };
  /** Observations not used: superseded by a newer one at the same book, outside the window, or missing settlement/source. */
  quotes: QuoteNote;
  rank?: number;
};
export type JudgeOpts = { cutoff?: string };

const WINNER = /\b(money ?line|moneyline|match winner|game winner|fight winner|bout winner|to win|winner|1x2|h2h|head to head|match result|full.?time result|three.?way)\b/i;
const NOT_WINNER = /double chance|draw no bet|handicap|spread|total|over|under|both teams|method|round|distance|player|prop|points|games|sets/i;
export const isWinnerMarket = (m: string) => WINNER.test(m) && !NOT_WINNER.test(m);
const confRank = (c?: string) => (!c ? 0 : /very high|high/i.test(c) ? 3 : /medium|moderate/i.test(c) ? 2 : /low/i.test(c) ? 1 : 0);
const nkey = (s?: string) => (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9.+-]+/g, " ").trim();
/** V18.2: the exact market: name, line, period, settlement rule and unit (normalised). */
const marketKey = (p: Pick<Price, "market" | "line" | "period" | "rule" | "unit">) => `${p.market.toLowerCase().replace(/\s+/g, " ").trim()}|${p.line ?? ""}|${periodKey(p.period)}|${nkey(p.rule)}|${nkey(p.unit)}`;
const outcomeKey = (p: Price) => p.key ?? `${marketKey(p)}|${p.outcome.toLowerCase().trim()}`;
/** V19.1: the exact outcome identity (structured market/outcome ids, else market, line, period, rule, unit and outcome). */
export const outcomeKeyOf = (p: Price) => outcomeKey(p);
export const usableQuote = (p: Price) => usable(p);
const usable = (p: Price) => p.probability !== undefined && p.probability > 0 && p.probability < 1 && typeof p.decimal === "number" && Number.isFinite(p.decimal) && p.decimal > 1 && !!p.book?.trim() && isStamp(p.at);
export const hasQuoteSource = (p: Pick<Price, "url">) => /^https?:\/\/\S+$/.test(p.url ?? "");

/** The quote's timing at delivery, never its age when somebody later opens an archived report. */
export function quoteTimeStatus(e: Pick<DocEvent, "start">, p: Pick<Price, "at">, opts: JudgeOpts = {}): "current" | "stale" | "late" | "untimed" {
  if (!isStamp(p.at)) return "untimed";
  const start = Date.parse(e.start ?? ""), cut = Date.parse(opts.cutoff ?? ""), t = Date.parse(p.at!);
  const ref = Number.isFinite(cut) ? cut : start;
  if ((Number.isFinite(start) && t >= start) || (Number.isFinite(cut) && t > cut)) return "late";
  return Number.isFinite(ref) && t < ref - RULES.maxQuoteAgeHours * 3600e3 ? "stale" : "current";
}

/** Risk from the figures the report states: probability, interval width, the market's confidence and evidence quality. */
export function riskOf(p: number, range: [number, number] | undefined, confidence?: string, evidence?: string, prop = false): { risk: Risk; why: string[] } {
  const high: string[] = [], mod: string[] = [];
  const width = range ? range[1] - range[0] : undefined;
  if (p < RULES.highRiskProbability) high.push("probability below 40%");
  else if (p < RULES.moderateRiskProbability) mod.push("probability below 60%");
  if (width !== undefined && width > RULES.wideInterval) high.push("wide probability range");
  else if (width !== undefined && width > RULES.mediumInterval) mod.push("moderate probability range");
  const c = confRank(confidence);
  if (c === 1) high.push("low confidence");
  else if (c === 0) mod.push("confidence not stated");
  if (evidence && /weak|limited|poor|thin/i.test(evidence)) high.push("weak evidence");
  if (prop) mod.push("single-player market");
  return high.length ? { risk: "high", why: [...high, ...mod] } : mod.length ? { risk: "moderate", why: mod } : { risk: "low", why: [] };
}
export const PENALTY: Record<Risk, number> = { low: 0, moderate: 0.05, high: 0.15 };
/** Strength used for ranking: probability plus 1.5 × EV (capped) minus a risk penalty. Higher is stronger. */
export const strengthOf = (p: number, ev: number, risk: Risk) => p + 1.5 * Math.min(ev, RULES.evCap) - PENALTY[risk];
export function tierOf(p: number, ev: number, risk: Risk): Tier {
  if (risk === "high") return "no-bet";
  if (p >= RULES.highProbability && ev >= RULES.highProbabilityMinEv) return "high-probability";
  if (ev >= RULES.valueMinEv && p >= RULES.valueMinProbability) return "best-value";
  return "no-bet";
}

/**
 * The observations that are current: inside the freshness window (not after the event start or the report cutoff, not
 * older than maxQuoteAgeHours before the cutoff, or before the start when no cutoff is known), and only the newest per
 * bookmaker and exact outcome. Returns the best current price per outcome and what was set aside.
 */
export function currentQuotes(e: DocEvent, opts: JudgeOpts = {}): { prices: Price[]; note: QuoteNote } {
  const note: QuoteNote = { superseded: 0, stale: 0, late: 0, unsettled: 0, unsourced: 0 };
  const newest = new Map<string, Price>();
  for (const p of e.prices.filter(usable)) {
    const t = Date.parse(p.at!);
    // V18.2: nothing after the confirmed cutoff (no grace period) and nothing at or after the start.
    const timing = quoteTimeStatus(e, p, opts);
    if (timing === "late") { note.late++; continue; }
    if (timing === "stale") { note.stale++; continue; }
    const k = `${outcomeKey(p)}|${p.book!.trim().toLowerCase()}`; const o = newest.get(k);
    if (!o) newest.set(k, p);
    else { note.superseded++; if (t > Date.parse(o.at!)) newest.set(k, p); }
  }
  // V18.2: the best current price across books is chosen among sourced quotes only. An unsourced quote is kept (as an
  // ineligible observation) only when the outcome has no sourced quote at all, so it can never displace one.
  const best = new Map<string, Price>(), loose = new Map<string, Price>();
  for (const p of newest.values()) {
    const k = outcomeKey(p);
    if (!hasQuoteSource(p)) { note.unsourced++; const o = loose.get(k); if (!o || p.decimal! > o.decimal!) loose.set(k, p); continue; }
    const o = best.get(k); if (!o || p.decimal! > o.decimal!) best.set(k, p);
  }
  for (const [k, p] of loose) if (!best.has(k)) best.set(k, p);
  return { prices: [...best.values()], note };
}

/** Every outcome of the event that can be judged: Swarm probability plus a current observed price with book and time. */
export function candidatesOf(e: DocEvent, opts: JudgeOpts = {}, note?: QuoteNote): Candidate[] {
  const q = currentQuotes(e, opts);
  if (note) Object.assign(note, q.note);
  const audit = marketAudit(e);
  const out: Candidate[] = [];
  for (const p of q.prices) {
    // V18.2: one settlement-aware formula for every normalised price (structured or Markdown).
    if (p.settleMissing || (!p.settle && pushCapable(p))) { if (note) note.unsettled++; continue; }
    const prob = p.probability!, d = p.decimal!;
    const implied = 1 / d, ev = outcomeEv({ kind: p.market, line: p.line }, { p: prob, settle: p.settle }, d);
    if (typeof ev !== "number" || !Number.isFinite(ev)) { if (note) note.unsettled++; continue; }
    const primary = isPrimaryPrice(e, p);
    // A market's own confidence and evidence; a Markdown row without them borrows only when it IS the primary.
    const confidence = p.confidence ?? (primary ? e.primary?.confidence : undefined);
    const evidence = p.evidence ?? (primary ? e.primary?.evidence : undefined);
    const { risk, why } = riskOf(prob, p.range, confidence, evidence, p.prop);
    const blocked = p.mverdict === "no-pick" || p.mverdict === "probability-only" ? "the Swarm marked this market no-pick"
      : p.mverdict === "lean" ? "the Swarm rated this market a lean only"
      : p.mverdict === "insufficient" ? "the Swarm found insufficient evidence for this market"
      : !hasQuoteSource(p) ? "no quote source URL"
      : audit.analysed && !audit.analysed(p) ? "this market is not recorded as analysed in the market coverage" : undefined;
    out.push({ key: outcomeKey(p), market: p.market, selection: p.outcome, line: p.line, period: p.period, rule: p.rule, unit: p.unit, p: prob, range: p.range, decimal: d, book: p.book!, at: p.at!, url: p.url, implied, ev, edge: prob - implied, risk, riskWhy: why, tier: blocked ? "no-bet" : tierOf(prob, ev, risk), strength: strengthOf(prob, ev, risk), primary, winnerMarket: isWinnerMarket(p.market), prop: p.prop, confidence, evidence, support: p.support, push: p.settle?.push, blocked });
  }
  return out.sort((a, b) => b.strength - a.strength);
}

const TIER_WORDS: [RegExp, Tier][] = [[/no[ -]?bet|no[ -]?pick|pass|avoid/i, "no-bet"], [/high[ -]?prob/i, "high-probability"], [/best[ -]?value|value/i, "best-value"]];
/** The class the Swarm stated for the event: report.json primary.tier, or a "Tier"/"Best bet tier" line in report.md. */
export function statedTier(e: DocEvent): Tier | undefined {
  if (e.tier) return e.tier;
  const n = e.notes.find((x) => /^(best[ -]?bet )?(tier|class|category)$/i.test(x.label.trim()));
  return n ? TIER_WORDS.find(([re]) => re.test(n.text))?.[1] : undefined;
}
const pp = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)} pts`;

export function judgeEvent(e: DocEvent, opts: JudgeOpts = {}): EventBet {
  const quotes: QuoteNote = { superseded: 0, stale: 0, late: 0, unsettled: 0, unsourced: 0 };
  const candidates = candidatesOf(e, opts, quotes);
  const markets = [...new Set(e.prices.map((p) => p.market.trim()).filter(Boolean))];
  const pricedMarkets = new Set(candidates.map((c) => c.market.toLowerCase())).size;
  const swarmTier = statedTier(e);
  const prim = candidates.find((c) => c.primary);
  const base = { e, candidates, markets, pricedMarkets, swarmTier, quotes, swarmPrimary: prim };
  const closest = candidates[0];
  const no = (reason: string, reasonVars?: Record<string, string | number>): EventBet => ({ ...base, tier: "no-bet", closest, source: null, reason, reasonVars });
  if (e.missing) return { ...no("No verified analysis was delivered for this purchased event."), closest: undefined };
  // V18.2: only an explicit event-level decision vetoes every market; a market's own verdict applies to that market alone.
  const decision = e.decision ?? e.verdict;
  if (decision === "insufficient") return no("The Swarm found insufficient evidence for this event.");
  if (decision === "no-pick" || swarmTier === "no-bet") return no("The Swarm did not recommend a wager on this event. These selections are forecasts.");
  if (decision === "lean") return no("The Swarm rated this event a lean only, not a bet.");
  const gaps = marketAudit(e).gaps;
  if (gaps.length) return no("Market coverage is incomplete ({g}), so no betting recommendation is verified.", { g: gaps.join("; ") });
  const ok = candidates.filter((c) => c.tier !== "no-bet");
  if (!ok.length) {
    if (!candidates.length) {
      const set = quotes.stale + quotes.late + quotes.unsettled;
      return no(set ? "No current, complete price: {n} observations were outside the freshness window, after the start, or missing settlement probabilities." : "No market in the report has both a Swarm probability and an observed price with bookmaker and time.", set ? { n: set } : undefined);
    }
    if (candidates.every((c) => c.ev <= 0)) return no("Every priced market has zero or negative expected value at the current recorded price.");
    const pos = candidates.filter((c) => c.ev > 0);
    if (pos.every((c) => c.blocked)) return no("The positive-value markets are not eligible: {w}.", { w: [...new Set(pos.map((c) => c.blocked!))].join("; ") });
    if (pos.every((c) => c.risk === "high" || c.blocked)) return no("The positive-value markets carry high risk.");
    return no("No market clears the thresholds: EV {ev} or more with probability {p} or more.", { ev: "+3%", p: "40%" });
  }
  // V18.1: the highest-scoring qualifying outcome is the recommendation, whoever proposed it.
  const best = ok[0];
  const conflict = swarmTier && swarmTier !== best.tier ? { stated: swarmTier, computed: best.tier } : undefined;
  if (best.primary) return { ...base, swarmPrimary: undefined, tier: best.tier, best, source: "swarm-primary", conflict, reason: "The Swarm's primary selection is also the strongest qualifying market." };
  if (!prim) return { ...base, tier: best.tier, best, source: "swarm-market", conflict, reason: "The strongest qualifying market in the Swarm's own figures; the report's primary selection has no current price." };
  return { ...base, tier: best.tier, best, source: "swarm-market", conflict,
    reason: "Stronger than the Swarm's primary ({sel}, {pt}): probability {dp}, EV {dev}, risk {r1} against {r2}.",
    reasonVars: { sel: prim.selection, pt: prim.tier === "no-bet" ? "does not qualify" : "also qualifies", dp: pp(best.p - prim.p), dev: pp(best.ev - prim.ev), r1: best.risk, r2: prim.risk } };
}

export type BoardSummary = {
  bets: EventBet[]; all: EventBet[]; high: number; value: number; none: number;
  marketsAnalysed: number; pricedOutcomes: number; winnerBets: number;
  averageEv: number | null; averageP: number | null; riskMix: Record<Risk, number>;
  purchased?: number; delivered?: number;
};
/** All events ranked: bets by strength (strongest first), then NO BET in report order. */
export function board(doc: Pick<ReportDoc, "events"> & { cutoff?: string; purchased?: number; delivered?: number }): BoardSummary {
  const judged = doc.events.map((e) => judgeEvent(e, { cutoff: doc.cutoff }));
  const bets = judged.filter((j) => j.best).sort((a, b) => b.best!.strength - a.best!.strength).map((j, i) => ({ ...j, rank: i + 1 }));
  const none = judged.filter((j) => !j.best);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const riskMix: Record<Risk, number> = { low: 0, moderate: 0, high: 0 };
  for (const b of bets) riskMix[b.best!.risk]++;
  return {
    bets, all: [...bets, ...none], high: bets.filter((b) => b.tier === "high-probability").length, value: bets.filter((b) => b.tier === "best-value").length, none: none.length,
    marketsAnalysed: judged.reduce((s, j) => s + j.markets.length, 0), pricedOutcomes: judged.reduce((s, j) => s + j.candidates.length, 0),
    winnerBets: bets.filter((b) => b.best!.winnerMarket).length,
    averageEv: avg(bets.map((b) => b.best!.ev)), averageP: avg(bets.map((b) => b.best!.p)), riskMix, purchased: doc.purchased, delivered: doc.delivered,
  };
}

/** The exact bet as one label (selection, market, line, period), used by the board, the match cards and the PDF. */
export const pickLabel = (c: Pick<Candidate, "selection" | "market" | "line" | "period"> & { rule?: string; unit?: string }) => `${c.selection} · ${handicapDisplayMarket(c.market, c.selection)}${c.line !== undefined && !c.market.includes(String(c.line)) && !c.selection.includes(String(Math.abs(c.line))) ? ` ${c.line > 0 && !/total|over|under/i.test(c.market) ? "+" : ""}${c.line}` : ""}${c.period && periodKey(c.period) !== "full" ? ` · ${c.period}` : ""}${c.unit ? ` · ${c.unit}` : ""}${c.rule ? ` · ${c.rule}` : ""}`;
/** V18.1: the one wagering decision every surface shows: a bet only when the board ranks one, otherwise NO BET. */
export const finalVerdict = (b?: EventBet): "pick" | "no-pick" => (b?.best ? "pick" : "no-pick");
export const TIER_LABEL: Record<Tier, string> = { "high-probability": "HIGH PROBABILITY", "best-value": "BEST VALUE", "no-bet": "Forecast only" };
export const RISK_LABEL: Record<Risk, string> = { low: "Low risk", moderate: "Moderate risk", high: "High risk" };
