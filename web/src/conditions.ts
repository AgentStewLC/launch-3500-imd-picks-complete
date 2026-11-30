/**
 * V16: what a forecast means, and what a combination of forecasts costs.
 *   - winningCondition(): the plain-language rule for a market/selection/line (e.g. "Nashville +1.5 goals: Nashville
 *     must win, or lose by no more than one goal"). It explains a Swarm forecast; it never makes one.
 *   - combine(): approximate combined decimal/American odds of 1-14 legs. Cross-book products are theoretical, not an
 *     executable offer; a missing price makes the total incomplete instead of guessing.
 *   - jointBounds(): what can be said about all legs succeeding without a joint model (Fréchet bounds), with the
 *     independence product labelled as an assumption, not a forecast.
 *   - countdownBand(): green above 60 minutes, yellow 31-60 or delivery risk, red (locked) at 30 or less.
 * Strings are English source text with {placeholders} so the UI translates them through tr().
 * Pure module (Node-testable).
 */
import { sportFor } from "./sports";

export type Cond = { text: string; vars: Record<string, string | number>; kind: string };
const num = (x: number) => (Number.isInteger(x) ? String(x) : String(x));

/** Pulls a signed line out of the selection or market text ("Nashville Predators +1.5", "Over 6.5", "Total 220.5"). */
export function lineOf(selection: string, market = "", line?: number): number | undefined {
  if (line !== undefined && Number.isFinite(line)) return line;
  const m = /([+-−]?\d+(?:[.,]\d+)?)\s*$/.exec(selection.trim()) ?? /([+-−]\d+(?:[.,]\d+)?)/.exec(selection) ?? /(\d+(?:[.,]\d+)?)/.exec(market);
  return m ? parseFloat(m[1].replace("−", "-").replace(",", ".")) : undefined;
}
const stripLine = (s: string) => s.replace(/\s*[+-−]?\d+(?:[.,]\d+)?\s*$/, "").replace(/^(over|under)\b\s*/i, "").trim() || s;

/** Scoring unit named by the market itself ("Set handicap" -> sets), before the sport's default unit. */
const MARKET_UNITS: [RegExp, string, string][] = [
  [/three.?pointers?|threes\b|3pt/, "three-pointer", "three-pointers"], [/shots? on (goal|target)/, "shot on goal", "shots on goal"], [/\bshots?\b/, "shot", "shots"],
  [/\bsaves?\b/, "save", "saves"], [/rebounds?/, "rebound", "rebounds"], [/assists?/, "assist", "assists"], [/strikeouts?|\bks?\b/, "strikeout", "strikeouts"],
  [/\baces?\b/, "ace", "aces"], [/double faults?/, "double fault", "double faults"], [/yards?/, "yard", "yards"], [/touchdowns?/, "touchdown", "touchdowns"],
  [/\bhits?\b/, "hit", "hits"], [/corners?/, "corner", "corners"], [/\bcards?\b/, "card", "cards"], [/180s?/, "180", "180s"], [/\bsets?\b/, "set", "sets"],
  [/\bmaps?\b/, "map", "maps"], [/frames?/, "frame", "frames"], [/\blegs?\b/, "leg", "legs"], [/rounds?/, "round", "rounds"], [/\bgames?\b/, "game", "games"],
  [/\bruns?\b|run line/, "run", "runs"], [/goals?|puck line/, "goal", "goals"], [/\bpoints?\b/, "point", "points"], [/strokes?/, "stroke", "strokes"],
];
const marketUnit = (m: string, sport?: string): [string, string] => {
  const hit = MARKET_UNITS.find(([re]) => re.test(m));
  if (hit) return [hit[1], hit[2]];
  const sp = sportFor(sport);
  return sp ? [sp.unit.one, sp.unit.many] : ["point", "points"];
};
/** Period named by the market ("Regulation 3-way", "1st half") before the sport's default for winner markets. */
function marketPeriod(m: string, sport?: string): string | undefined {
  const id = sportFor(sport)?.id;
  if (/1st half|first half|\b1h\b/.test(m)) return "the first half only";
  if (/2nd half|second half|\b2h\b/.test(m)) return "the second half only";
  if (/1st quarter|first quarter|\b1q\b/.test(m)) return "the first quarter only";
  if (/1st period|first period|\b1p\b/.test(m)) return "the first period only";
  if (/first (5|five) innings|\bf5\b/.test(m)) return "the first five innings only";
  if (/1st set|first set/.test(m)) return "the first set only";
  if (/regulation|60.?min|3.?way|three.?way|1x2/.test(m)) {
    if (id === "hockey") return "regulation time (60 minutes); overtime and shootout excluded";
    if (id === "basketball" || id === "american-football") return "regulation time; overtime excluded";
    if (id === "football") return undefined; // the sport default already is regulation time (90 minutes plus stoppage)
    if (/regulation/.test(m)) return "regulation time; overtime excluded";
  }
  return undefined;
}
const PLAYER_MARKET = /player|prop|scorer|goalscorer|points|rebounds|assists|yards|shots|saves|strikeouts|aces|double faults|touchdowns|hits\b|three.?pointers|180s|corners|cards/;
/** "LeBron James Over 25.5" -> "LeBron James"; "Over 1.5" with market "Casey Mittelstadt shots on goal 1.5" -> "Casey Mittelstadt". */
function subjectOf(sel: string, market: string): string | undefined {
  const before = /^(.+?)\s+(over|under)\b/i.exec(sel)?.[1]?.trim();
  if (before) return before;
  const fromMarket = /^(.+?)\s+(shots? on goal|shots?|points|rebounds|assists|saves|yards|strikeouts|aces|hits|three.?pointers|touchdowns|180s|total)\b/i.exec(market)?.[1]?.trim();
  if (fromMarket && !/^(player|team|match|game|total|alternate|alt)$/i.test(fromMarket)) return fromMarket;
  return undefined;
}

/**
 * The winning condition for a selection. `sport` may be a legacy label ("NHL") or a registry id. The market's own
 * subject, statistic, unit, line and period come first; sport defaults only fill what the market does not say.
 * `settlement` is the report's cited rule for this market; without one the condition says the rule is not verified.
 * Returns English source text plus variables; unknown markets get an honest generic condition.
 */
export function winningCondition(market: string | undefined, selection: string, opts: { line?: number; sport?: string; period?: string; kind?: string; settlement?: string } = {}): Cond {
  const c = baseCondition(market, selection, opts);
  const rule = opts.settlement?.trim();
  return { ...c, text: c.text + (rule ? " {settleLabel} {settlement}" : " {unverified}"), vars: { ...c.vars, ...(rule ? { settleLabel: "Settlement:", settlement: rule } : { unverified: "Settlement rule not verified." }) } };
}
function baseCondition(market: string | undefined, selection: string, opts: { line?: number; sport?: string; period?: string; kind?: string }): Cond {
  const m = (market ?? "").toLowerCase();
  const kind = (opts.kind ?? "").toLowerCase();
  const sel = selection.trim();
  const s = sportFor(opts.sport);
  const specific = marketPeriod(m, opts.sport);
  const period = opts.period ?? specific ?? s?.period ?? "the official result";
  const L = lineOf(sel, market ?? "", opts.line);
  const [unitOne, units] = marketUnit(m, opts.sport);
  const unitN = (n: number) => (n === 1 ? unitOne : units);
  const who = stripLine(sel);
  const isOver = /\bover\b/i.test(sel) || (/total|o\/u/.test(m) && /^o\b/i.test(sel));
  const isUnder = /\bunder\b/i.test(sel) || (/total|o\/u/.test(m) && /^u\b/i.test(sel));
  // Player and team totals: the named subject's own statistic, never the combined total.
  const subj = subjectOf(sel, market ?? "");
  const isPlayer = kind === "player" || (PLAYER_MARKET.test(m) && !/^total\b|^totals?$|game total|match total/.test(m));
  const isTeam = kind === "team-total" || /team total/.test(m);
  if ((isOver || isUnder) && L !== undefined && (isPlayer || isTeam) && subj) {
    const push = Number.isInteger(L) ? " Exactly {line} is a push (stake returned)." : "";
    if (isOver) { const need = Number.isInteger(L) ? L + 1 : Math.ceil(L); return { kind: isTeam ? "team-over" : "player-over", text: "{who} over {line} {units}: {who} must record at least {need} {unitn} ({period}).{push}", vars: { who: subj, line: num(L), units, need, unitn: unitN(need), period, push } }; }
    const max = Number.isInteger(L) ? L - 1 : Math.floor(L);
    return { kind: isTeam ? "team-under" : "player-under", text: "{who} under {line} {units}: {who} must record {max} {unitn} or fewer ({period}).{push}", vars: { who: subj, line: num(L), units, max, unitn: unitN(max), period, push } };
  }
  if (isOver) {
    if (L === undefined) return { kind: "over", text: "{who}: the total must go over the stated line ({period}).", vars: { who: sel, period } };
    const need = Number.isInteger(L) ? L + 1 : Math.ceil(L);
    return { kind: "over", text: "Over {line} {units}: the combined total must be {need} or more ({period}).{push}", vars: { line: num(L), units, need, period, push: Number.isInteger(L) ? " Exactly {line} is a push (stake returned)." : quarter(L) } };
  }
  if (isUnder) {
    if (L === undefined) return { kind: "under", text: "{who}: the total must stay under the stated line ({period}).", vars: { who: sel, period } };
    const max = Number.isInteger(L) ? L - 1 : Math.floor(L);
    return { kind: "under", text: "Under {line} {units}: the combined total must be {max} or fewer ({period}).{push}", vars: { line: num(L), units, max, period, push: Number.isInteger(L) ? " Exactly {line} is a push (stake returned)." : quarter(L) } };
  }
  if (/both teams to score|btts/.test(m)) {
    return /\bno\b/i.test(sel) ? { kind: "btts-no", text: "Both teams to score: No: at least one team must fail to score ({period}).", vars: { period } }
      : { kind: "btts-yes", text: "Both teams to score: Yes: each team must score at least once ({period}).", vars: { period } };
  }
  if (/double chance/.test(m)) return { kind: "double-chance", text: "Double chance {who}: wins if either of the two named results happens ({period}).", vars: { who: sel, period } };
  if (/draw no bet|dnb/.test(m)) return { kind: "dnb", text: "{who} draw no bet: {who} must win; a draw returns the stake ({period}).", vars: { who, period } };
  if (kind === "spread" || /spread|handicap|puck line|run line|(?<!money)line\b|asian/.test(m) || (L !== undefined && /^[^\d]+\s[+-−]\d/.test(sel))) {
    if (L === undefined) return { kind: "spread", text: "{who}: must cover the stated handicap ({period}).", vars: { who, period } };
    const abs = Math.abs(L);
    const q = quarter(abs);
    if (L > 0) {
      const margin = Number.isInteger(abs) ? abs - 1 : Math.floor(abs);
      return margin <= 0 ? { kind: "spread-plus", text: "{who} +{line} {units}: {who} must win or draw ({period}).{push}", vars: { who, line: num(abs), units, period, push: q } }
        : { kind: "spread-plus", text: "{who} +{line} {units}: {who} must win, or lose by no more than {margin} {unitm} ({period}).{push}", vars: { who, line: num(abs), units, margin, unitm: unitN(margin), period, push: Number.isInteger(abs) ? " Losing by exactly {line} is a push." : q } };
    }
    if (L < 0) {
      const need = Number.isInteger(abs) ? abs + 1 : Math.ceil(abs);
      return { kind: "spread-minus", text: "{who} −{line} {units}: {who} must win by at least {need} {unitn} ({period}).{push}", vars: { who, line: num(abs), units, need, unitn: unitN(need), period, push: Number.isInteger(abs) ? " Winning by exactly {line} is a push." : q } };
    }
    return { kind: "spread-zero", text: "{who} 0: {who} must win; a draw returns the stake ({period}).", vars: { who, period } };
  }
  if (/method|ko|tko|submission|decision/.test(m) || /\b(ko|tko|submission|decision|points)\b/i.test(sel)) return { kind: "method", text: "{who}: the fight must end exactly this way, as recorded in the official result.", vars: { who: sel } };
  if (/round/.test(m)) return { kind: "round", text: "{who}: the stated round outcome must match the official time of the result.", vars: { who: sel } };
  if (/distance/.test(m)) return { kind: "distance", text: "{who}: decided by whether the bout reaches the final bell.", vars: { who: sel } };
  if (/^draw$|\bdraw\b/i.test(sel) && /1x2|3-way|result|regulation/.test(m)) return { kind: "draw", text: "Draw: the score must be level at the end of {period}.", vars: { period } };
  if (/1x2|3-way|three-way|regulation|full.?time|match result/.test(m)) return { kind: "1x2", text: "{who} must win within {period}; a draw loses.", vars: { who: sel, period } };
  if (isPlayer || /player|scorer|goalscorer|touchdown/.test(m)) return { kind: "player", text: "{who}: the player's official statistic must meet the stated condition; the market is void if the player does not take part under most books' rules.", vars: { who: sel } };
  if (!m || /moneyline|money line|winner|to win|h2h|match|fight|bout|game|ml|outright|race/.test(m)) {
    const draws = s && ["football", "handball", "rugby", "cricket", "boxing"].includes(s.id);
    return { kind: "winner", text: draws ? "{who} must win ({period}). Check the book's rule for a draw." : "{who} must win ({period}).", vars: { who: sel, period } };
  }
  return { kind: "other", text: "{who} ({market}): settles under the bookmaker's stated rule for this market.", vars: { who: sel, market: market ?? "" } };
}
/** Asian quarter lines (x.25 / x.75) split the stake across the two neighbouring half-lines. */
const quarter = (abs: number) => {
  const f = Math.round((Math.abs(abs) % 1) * 100);
  if (f !== 25 && f !== 75) return "";
  return ` Quarter line: half the stake settles at ${num(Math.abs(abs) - 0.25)} and half at ${num(Math.abs(abs) + 0.25)}.`;
};
/** Fills a Cond through a translator (tr) so the template and its nested placeholders are localized. */
export const condText = (c: Cond, tr: (s: string, v?: Record<string, string | number>) => string = (s, v) => fill(s, v)) => {
  const inner = Object.fromEntries(Object.entries(c.vars).map(([k, v]) => [k, typeof v === "string" && v.includes("{") ? tr(v, c.vars) : typeof v === "string" && (/^(goals?|points?|runs?|rounds?|games?|sets?|maps?|frames?|legs?|strokes?|positions?|lengths?|shots?( on goal)?|saves?|rebounds?|assists?|strikeouts?|aces?|yards?|hits?|corners?|cards?|touchdowns?|three-pointers?|double faults?)$/.test(v) || k === "period" || k === "unverified" || k === "settleLabel") ? tr(v) : v]));
  return tr(c.text, inner);
};
export const fill = (s: string, v?: Record<string, string | number>) => { let o = s; if (v) for (const k in v) o = o.split(`{${k}}`).join(String(v[k])); return o; };

export const toAmerican = (d: number) => (d >= 2 ? `+${Math.round((d - 1) * 100)}` : `${Math.round(-100 / (d - 1))}`);
export type Leg = { decimal?: number | null; book?: string | null; probability?: number | null };
export type Combined = { decimal: number | null; american: string | null; partialDecimal: number | null; priced: number; missing: number; crossBook: boolean; books: string[] };
/** Approximate combined odds. Complete only when every leg has a verified price > 1. */
export function combine(legs: Leg[]): Combined {
  const priced = legs.filter((l) => typeof l.decimal === "number" && l.decimal > 1);
  const partial = priced.length ? priced.reduce((a, l) => a * (l.decimal as number), 1) : null;
  const books = [...new Set(priced.map((l) => l.book).filter((b): b is string => !!b))];
  const complete = legs.length > 0 && priced.length === legs.length;
  const decimal = complete ? Math.round((partial as number) * 1000) / 1000 : null;
  return { decimal, american: decimal ? toAmerican(decimal) : null, partialDecimal: partial === null ? null : Math.round(partial * 1000) / 1000, priced: priced.length, missing: legs.length - priced.length, crossBook: books.length > 1, books };
}
export type Joint = { lower: number; upper: number; independent: number | null };
/** Fréchet bounds on P(all legs win) from marginals alone; independence is an assumption, labelled separately. */
export function jointBounds(ps: (number | null | undefined)[]): Joint | null {
  if (!ps.length || ps.some((p) => typeof p !== "number" || !(p >= 0 && p <= 1))) return null;
  const q = ps as number[];
  return { lower: Math.max(0, q.reduce((a, p) => a + p, 0) - (q.length - 1)), upper: Math.min(...q), independent: q.reduce((a, p) => a * p, 1) };
}

export type Band = "green" | "yellow" | "red";
/** Delivery-countdown band: red and locked at 30 minutes or less; yellow at 31-60 or when the delivery is at risk. */
export function countdownBand(minutesLeft: number, deliveryRisk = false): { band: Band; locked: boolean } {
  if (minutesLeft <= 30) return { band: "red", locked: true };
  if (minutesLeft <= 60 || deliveryRisk) return { band: "yellow", locked: false };
  return { band: "green", locked: false };
}

/** Freshness of a recorded price: minutes since observation, and a label. */
export function freshness(observedAt: string | undefined, now = Date.now()): { minutes: number; label: "fresh" | "recent" | "stale" } | null {
  const t = observedAt ? Date.parse(observedAt) : NaN;
  if (Number.isNaN(t)) return null;
  const minutes = Math.max(0, Math.round((now - t) / 60000));
  return { minutes, label: minutes <= 60 ? "fresh" : minutes <= 360 ? "recent" : "stale" };
}
