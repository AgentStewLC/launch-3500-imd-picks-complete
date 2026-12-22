import type { ForecastTarget, RecordedQuote, ReportGame, Settlement } from "./swarm";
import type { ReportDoc } from "./reportdoc";

/** Honor the stated format. Only old untyped scalar quotes use the legacy decimal/American magnitude convention. */
export const decimalOdds = (v: unknown, format?: RecordedQuote["oddsFormat"]) => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim()) ? Number(v) : NaN;
  if (!Number.isFinite(n)) return undefined;
  if (format === "decimal") return n > 1 ? n : undefined;
  if (format !== undefined && format !== "american") return undefined;
  if (Math.abs(n) >= 100) return n > 0 ? 1 + n / 100 : 1 + 100 / -n;
  if (format === "american") return undefined;
  return n > 1 && n < 100 ? n : undefined;
};

const INVALID = Symbol("invalid identity");
const stated = (v: unknown) => v !== undefined && v !== null && !(typeof v === "string" && !v.trim());
const text = (v: unknown, fold = true): string | undefined | typeof INVALID => {
  if (!stated(v)) return undefined;
  if (typeof v !== "string") return INVALID;
  const s = v.trim().replace(/\s+/g, " ");
  return fold ? s.toLowerCase() : s;
};
const number = (v: unknown): number | undefined | typeof INVALID => {
  if (!stated(v)) return undefined;
  if (typeof v !== "number" && (typeof v !== "string" || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim()))) return INVALID;
  const n = Number(v);
  return Number.isFinite(n) ? n : INVALID;
};

/** Read only explicit thresholds. No line is inferred from a market family, a team name or the quote's price. */
function lineOf(t: ForecastTarget) {
  const own = number(t.line);
  if (own === INVALID) return INVALID;
  const market = text(t.market), selection = text(t.selection);
  if (market === INVALID || selection === INVALID) return INVALID;
  const total = /\b(?:total|totals)\b/.test(market ?? "") || /^(?:over|under)\b/.test(selection ?? "") || t.type === "total" || t.type === "team-total";
  const spread = /\b(?:spread|handicap|puck line|run line)\b/.test(market ?? "") || t.type === "spread";
  const lines: number[] = [];
  for (const label of [selection, market]) {
    if (!label) continue;
    const ou = /\b(?:over|under)\s*([+-]?\d+(?:\.\d+)?)(?![\d.])/g;
    for (const match of label.matchAll(ou)) lines.push(Number(match[1]));
    if (spread) {
      const signed = /(?:^|\s)([+-]\d+(?:\.\d+)?)(?:\s*\([^)]*\))?$/.exec(label);
      if (signed) lines.push(Number(signed[1]));
    }
  }
  // A legacy label such as "Total 6.5" states its threshold even when it has no separate line field.
  if (total && market) {
    const trailing = /\b(?:total|totals)(?:\s+(?:goals|points|runs|sets|games))?\s*:?\s*([+-]?\d+(?:\.\d+)?)(?:\s*\([^)]*\))?$/.exec(market);
    if (trailing) lines.push(Number(trailing[1]));
  }
  if (own !== undefined) lines.push(own);
  const distinct = [...new Set(lines)];
  if (distinct.length > 1) return INVALID;
  if (distinct.length === 1) return distinct[0];
  // "Over" against "Over" does not establish which total was forecast.
  return total || spread ? INVALID : undefined;
}

/** Market labels are compared exactly after whitespace/case normalization, never by their display family. */
function sameTarget(pick: ForecastTarget, quote: ForecastTarget) {
  const label = text(pick.market), selection = text(pick.selection);
  if (!label || !selection || label === INVALID || selection === INVALID) return false;
  const fields: (keyof ForecastTarget)[] = ["market", "selection", "side", "type", "unit", "period", "rule"];
  const ids: (keyof ForecastTarget)[] = ["marketId", "outcomeId", "participantId"];
  for (const field of [...fields, ...ids]) {
    const a = text(pick[field], !ids.includes(field)), b = text(quote[field], !ids.includes(field));
    if (a === INVALID || b === INVALID || a !== b) return false;
  }
  const a = lineOf(pick), b = lineOf(quote);
  return a !== INVALID && b !== INVALID && a === b;
}

const provenance = (q: RecordedQuote) => [text(q.sportsbook), text(q.observedAt, false), text(q.quoteUrl, false)];

/**
 * Keep the quote attached to the original pick. For older reports without one, accept only an exact target and an
 * unambiguous recorded quote. Missing book/time is left missing, never replaced by a best price or a later snapshot.
 */
export function priceOf(g: Pick<ReportGame, "pick" | "markets">) {
  const pick = g.pick;
  if (!pick) return undefined;
  if (stated(pick.odds)) return decimalOdds(pick.odds, pick.oddsFormat);
  const wanted = provenance(pick);
  if (wanted.includes(INVALID)) return undefined;
  const quotes = (g.markets ?? []).filter(m => sameTarget(pick, m)).map(m => ({ odds: decimalOdds(m.odds, m.oddsFormat), source: provenance(m) }))
    .filter(q => q.odds !== undefined && !q.source.includes(INVALID) && wanted.every((v, i) => v === undefined || v === q.source[i]));
  const first = quotes[0];
  if (!first || quotes.some(q => q.odds !== first.odds || q.source.some((v, i) => v !== first.source[i]))) return undefined;
  return first.odds;
}

/** The verified Markdown's original forecast, verdict and stated price rows, as read by the Track Record. */
export const legacyRecordGames = (doc: Pick<ReportDoc, "events"> | null | undefined) => doc?.events.filter(e => e.primary).map(e => ({
  label: e.label, espnId: e.espnId, league: e.league, start: e.start, confidence: e.primary!.confidence, probability: e.primary!.probability,
  verdict: e.verdict === "pick" ? "pick" : e.verdict === "lean" ? "lean" : "no-pick",
  pick: e.verdict === "pick" || e.verdict === "lean" ? { market: e.primary!.market ?? "", selection: e.primary!.selection, side: null, line: e.primary!.line, unit: e.primary!.unit, period: e.primary!.period, rule: e.primary!.settlement } : undefined,
  likelyWinner: e.winner?.name, winnerProbability: e.winner?.probability,
  markets: e.prices.map(q => ({ market: q.market, selection: q.outcome, line: q.line, unit: q.unit, period: q.period, rule: q.rule, odds: q.decimal, oddsFormat: q.decimal != null ? "decimal" as const : undefined, sportsbook: q.book, observedAt: q.at, quoteUrl: q.url })),
  _primary: { selection: e.primary!.selection, market: e.primary!.market ?? "", line: e.primary!.line, unit: e.primary!.unit, period: e.primary!.period, rule: e.primary!.settlement, probability: e.primary!.probability, confidence: e.primary!.confidence },
})) ?? [];

/** Hypothetical return at 1 unit per price-verified settled pick; missing prices never enter stake or profit. */
export function roiOf(settled: { odds?: number; result: Settlement }[]) {
  const priced = settled.filter(p => p.odds !== undefined);
  let s = 0;
  const series = priced.map(p => (s += p.result === "won" ? p.odds! - 1 : -1));
  const stake = priced.length;
  return { priced: stake, settled: settled.length, net: s, stake, roi: stake ? s / stake : null, series };
}
