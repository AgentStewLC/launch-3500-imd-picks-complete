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
 * never recommended. The winner market gets no preference. When the Swarm's own primary selection qualifies it is kept
 * (the Swarm decides); only when it does not qualify is the strongest qualifying market from the Swarm's own figures
 * shown, and labelled as such. Nothing missing is filled in: an outcome without a probability, a price, a bookmaker and
 * an observation time cannot be recommended.
 */
import type { DocEvent, Price, ReportDoc } from "./reportdoc";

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
} as const;

export type Candidate = {
  key: string; market: string; selection: string; line?: number; period?: string;
  p: number; range?: [number, number]; decimal: number; book: string; at: string;
  implied: number; ev: number; edge: number;
  risk: Risk; riskWhy: string[]; tier: Tier; strength: number;
  primary: boolean; winnerMarket: boolean; prop: boolean;
};
export type EventBet = {
  e: DocEvent; tier: Tier; best?: Candidate;
  /** The strongest priced outcome when the event is NO BET (shown as "closest market", never as a pick). */
  closest?: Candidate;
  candidates: Candidate[];
  /** Distinct markets the report covers for this event, priced or not. */
  markets: string[];
  pricedMarkets: number;
  reason: string; reasonVars?: Record<string, string | number>;
  source: "swarm-primary" | "swarm-market" | null;
  /** The class the Swarm itself stated, when it stated one. */
  swarmTier?: Tier;
  conflict?: { stated: Tier; computed: Tier };
  rank?: number;
};

const WINNER = /\b(money ?line|moneyline|match winner|game winner|fight winner|bout winner|to win|winner|1x2|h2h|head to head|match result|full.?time result|three.?way)\b/i;
const NOT_WINNER = /double chance|draw no bet|handicap|spread|total|over|under|both teams|method|round|distance|player|prop|points|games|sets/i;
export const isWinnerMarket = (m: string) => WINNER.test(m) && !NOT_WINNER.test(m);
const confRank = (c?: string) => (!c ? 0 : /very high|high/i.test(c) ? 3 : /medium|moderate/i.test(c) ? 2 : /low/i.test(c) ? 1 : 0);
const marketKey = (p: Pick<Price, "market" | "line" | "period">) => `${p.market.toLowerCase().replace(/\s+/g, " ").trim()}|${p.line ?? ""}|${(p.period ?? "").toLowerCase()}`;
const outcomeKey = (p: Price) => p.key ?? `${marketKey(p)}|${p.outcome.toLowerCase().trim()}`;
const usable = (p: Price) => p.probability !== undefined && p.probability > 0 && p.probability < 1 && typeof p.decimal === "number" && p.decimal > 1 && !!p.book && !!p.at && !Number.isNaN(Date.parse(p.at));

/** Risk from the figures the report states: probability, interval width, the Swarm's confidence and evidence quality. */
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

/** Every outcome of the event that can be judged: Swarm probability plus an observed price with book and time. */
export function candidatesOf(e: DocEvent): Candidate[] {
  const best = new Map<string, Price>();
  // The same outcome quoted by several books: the best (highest) observed price is the one a bettor can take.
  for (const p of e.prices.filter(usable)) { const k = outcomeKey(p); const o = best.get(k); if (!o || p.decimal! > o.decimal!) best.set(k, p); }
  const pk = e.primary?.key;
  return [...best.values()].map((p) => {
    const prob = p.probability!, d = p.decimal!;
    const implied = 1 / d, ev = prob * d - 1;
    const primary = !!e.primary && (pk ? p.key === pk : p.outcome.trim().toLowerCase() === e.primary.selection.trim().toLowerCase() && (!e.primary.market || p.market.toLowerCase() === e.primary.market.toLowerCase()));
    const conf = e.primary?.confidence;
    const { risk, why } = riskOf(prob, p.range, conf, e.primary?.evidence, p.prop);
    return { key: outcomeKey(p), market: p.market, selection: p.outcome, line: p.line, period: p.period, p: prob, range: p.range, decimal: d, book: p.book!, at: p.at!, implied, ev, edge: prob - implied, risk, riskWhy: why, tier: tierOf(prob, ev, risk), strength: strengthOf(prob, ev, risk), primary, winnerMarket: isWinnerMarket(p.market), prop: p.prop };
  }).sort((a, b) => b.strength - a.strength);
}

const TIER_WORDS: [RegExp, Tier][] = [[/no[ -]?bet|no[ -]?pick|pass|avoid/i, "no-bet"], [/high[ -]?prob/i, "high-probability"], [/best[ -]?value|value/i, "best-value"]];
/** The class the Swarm stated for the event: report.json primary.tier, or a "Tier"/"Best bet tier" line in report.md. */
export function statedTier(e: DocEvent): Tier | undefined {
  if (e.tier) return e.tier;
  const n = e.notes.find((x) => /^(best[ -]?bet )?(tier|class|category)$/i.test(x.label.trim()));
  return n ? TIER_WORDS.find(([re]) => re.test(n.text))?.[1] : undefined;
}

export function judgeEvent(e: DocEvent): EventBet {
  const candidates = candidatesOf(e);
  const markets = [...new Set(e.prices.map((p) => p.market.trim()).filter(Boolean))];
  const pricedMarkets = new Set(candidates.map((c) => c.market.toLowerCase())).size;
  const swarmTier = statedTier(e);
  const base = { e, candidates, markets, pricedMarkets, swarmTier };
  const closest = candidates[0];
  if (e.verdict === "insufficient") return { ...base, tier: "no-bet", closest, source: null, reason: "The Swarm found insufficient evidence for this event." };
  if (e.verdict === "no-pick" || swarmTier === "no-bet") return { ...base, tier: "no-bet", closest, source: null, reason: "The Swarm's verdict is NO BET for this event." };
  if (e.verdict === "lean") return { ...base, tier: "no-bet", closest, source: null, reason: "The Swarm rated this event a lean only, not a bet." };
  const ok = candidates.filter((c) => c.tier !== "no-bet");
  if (!ok.length) {
    if (!candidates.length) return { ...base, tier: "no-bet", source: null, reason: "No market in the report has both a Swarm probability and an observed price with bookmaker and time." };
    if (candidates.every((c) => c.ev <= 0)) return { ...base, tier: "no-bet", closest, source: null, reason: "Every priced market has zero or negative expected value at the recorded price." };
    if (candidates.filter((c) => c.ev > 0).every((c) => c.risk === "high")) return { ...base, tier: "no-bet", closest, source: null, reason: "The positive-value markets carry high risk." };
    return { ...base, tier: "no-bet", closest, source: null, reason: "No market clears the thresholds: EV {ev} or more with probability {p} or more.", reasonVars: { ev: "+3%", p: "40%" } };
  }
  // The Swarm's own primary is kept whenever it qualifies; otherwise the strongest qualifying market of the Swarm's figures.
  const prim = ok.find((c) => c.primary);
  const best = prim ?? ok[0];
  const conflict = swarmTier && swarmTier !== best.tier ? { stated: swarmTier, computed: best.tier } : undefined;
  return { ...base, tier: best.tier, best, source: prim ? "swarm-primary" : "swarm-market", conflict,
    reason: prim ? "The Swarm's primary selection clears the thresholds." : "The Swarm's primary selection does not clear the thresholds; this is the strongest qualifying market in the Swarm's own figures." };
}

export type BoardSummary = {
  bets: EventBet[]; all: EventBet[]; high: number; value: number; none: number;
  marketsAnalysed: number; pricedOutcomes: number; winnerBets: number;
  averageEv: number | null; averageP: number | null; riskMix: Record<Risk, number>;
};
/** All events ranked: bets by strength (strongest first), then NO BET in report order. */
export function board(doc: Pick<ReportDoc, "events">): BoardSummary {
  const judged = doc.events.map(judgeEvent);
  const bets = judged.filter((j) => j.best).sort((a, b) => b.best!.strength - a.best!.strength).map((j, i) => ({ ...j, rank: i + 1 }));
  const none = judged.filter((j) => !j.best);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const riskMix: Record<Risk, number> = { low: 0, moderate: 0, high: 0 };
  for (const b of bets) riskMix[b.best!.risk]++;
  return {
    bets, all: [...bets, ...none], high: bets.filter((b) => b.tier === "high-probability").length, value: bets.filter((b) => b.tier === "best-value").length, none: none.length,
    marketsAnalysed: judged.reduce((s, j) => s + j.markets.length, 0), pricedOutcomes: judged.reduce((s, j) => s + j.candidates.length, 0),
    winnerBets: bets.filter((b) => b.best!.winnerMarket).length,
    averageEv: avg(bets.map((b) => b.best!.ev)), averageP: avg(bets.map((b) => b.best!.p)), riskMix,
  };
}

export const TIER_LABEL: Record<Tier, string> = { "high-probability": "HIGH PROBABILITY", "best-value": "BEST VALUE", "no-bet": "NO BET" };
export const RISK_LABEL: Record<Risk, string> = { low: "Low risk", moderate: "Moderate risk", high: "High risk" };
