/**
 * V19 customer picks. Every delivered event gets a BEST PICK #1 and, when the Swarm's own figures support them, two
 * ranked alternatives from other markets. Paying customers never see "NO BET": when no outcome clears the V18 value
 * thresholds, the strongest available outcome is still shown as BEST PICK #1, with its real (lower) confidence, its
 * higher risk and the reason in plain words.
 *
 * Nothing here predicts. Every probability is the Swarm's stated probability; every price is a price the report
 * recorded (book, time and source as written). Implied probability and expected value are recomputed from those two
 * figures (bestbet.ts). An outcome without a recorded price is shown as "Odds not recorded", never with an invented
 * price. Confidence is the Swarm's own word mapped to HIGH / MODERATE / LOW; when the report states none it is derived
 * from the stated probability and interval and labelled as derived.
 *
 * The web report (toppicksboard.tsx) and the PDF (reportpdf.ts) both call `reportPicks` and the text helpers below,
 * so both formats show exactly the same picks, figures and reasons.
 */
import { candidatesOf, currentQuotes, outcomeKeyOf, usableQuote, hasQuoteSource, quoteTimeStatus, riskOf, PENALTY, RULES, pickLabel, isWinnerMarket, type Candidate, type Risk } from "./bestbet";
import { customerText, american, decText, isPrimaryPrice, isPrimaryQuote, isStamp, primaryPrice, nestedReasons, norm, pushCapable, sentences, type CanonPick, type DocEvent, type Price, type ReportDoc } from "./reportdoc";
export { isStamp };

// Presentation only: retain complete, distinct source statements and drop repeated clauses.
export function distinctReasons(...values: (string | undefined)[]): string[] {
  const out: string[] = [];
  const key = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}.+−%-]+/gu, " ").trim().replace(/[.!?]+$/, "");
  const contains = (a: string, b: string) => a === b || (b.length >= 18 && (" " + a + " ").includes(" " + b + " "));
  for (const raw of values) {
    if (!raw) continue;
    for (const part of customerText(raw).split(/\s+·\s+/).flatMap(sentences)) {
      const k = key(part);
      if (!k || out.some(v => contains(key(v), k))) continue;
      const prior = out.findIndex(v => contains(k, key(v)));
      if (prior >= 0) out[prior] = part;
      else out.push(part);
    }
  }
  return out;
}
import { canPush, familyOf, matchesDerived, outcomeEv, validSettlement } from "./engine/report";

export type Conf = "HIGH" | "MODERATE" | "LOW";
export type TopPick = {
  rank: number;
  key: string; market: string; selection: string; line?: number; period?: string; rule?: string; unit?: string;
  /** The Swarm's stated probability of this outcome winning (0-1) and its interval when stated. */
  p: number; range?: [number, number];
  /** V20.1: a qualitative forecast (selection and reasons, no stated probability). `p` is 0 and is never shown or charted. */
  noP?: boolean;
  /** V20.1: the confidence word the Swarm stated when the display shows LOW because the evidence is limited. */
  statedConfidence?: string;
  /** The recorded price (best current sourced quote); undefined when the report recorded none for this outcome. */
  odds?: { decimal: number; book: string; at: string; url?: string };
  implied?: number; ev?: number;
  /** V19.2: a real recorded quote older than the price window, shown labelled and never used for value or ranking. */
  historical?: { decimal: number; book: string; at: string; url?: string };
  /**
   * V20.2: the price the report recorded for this exact outcome without a usable observation time. Shown as recorded
   * ("observation time not stated"); no timestamp is invented and it is never used for value, qualification or ranking.
   */
  untimed?: { decimal: number; book?: string; url?: string };
  /** V19.1: why value is not computed although a price is recorded (push-capable market without its settlement split). */
  valueNote?: string;
  confidence: Conf; confidenceDerived: boolean;
  confidenceConflict?: { forecast: string; market: string };
  risk: Risk; riskWhy: string[];
  /** Meets the V18 value thresholds (HIGH PROBABILITY or BEST VALUE) at the recorded price. */
  qualifying: boolean;
  primary: boolean; winnerMarket: boolean; prop: boolean;
  /** The Swarm's own reasoning for this exact pick (sentences as delivered); empty when the report gives none. */
  why: string[];
  /** V21: an original Swarm forecast copied verbatim (no site ranking); its stated tier and the event's stated risk. */
  canonical?: boolean; undatedQuote?: boolean; quoteUnavailable?: boolean; tierStated?: string; riskStated?: string; kind?: string;
  /** Plain cautions shown with the pick (no price, negative value, the Swarm's own reservation). */
  cautions: Caution[];
  score: number;
};
export type Caution = { k: string; v?: Record<string, string | number> };
export type EventPicks = {
  e: DocEvent; picks: TopPick[];
  /** "undelivered": the report carries no Swarm probability for this event, so no pick can be shown without inventing one. */
  status: "ok" | "undelivered" | "nobet";
  markets: number; outcomes: number; rank?: number;
  /** V21.1: the Swarm's explicit NO BET for an insufficient-evidence decision, with its stated reason (no primary is made up). */
  noBet?: { verdict: string; reason?: string };
  /** V21.1: a declared original forecast that could not be read from the verified artifacts (shown as a recovery gap). */
  gap?: string;
};
export type PicksSummary = {
  events: EventPicks[]; withPick: number; undelivered: number;
  conf: Record<Conf, number>; risk: Record<Risk, number>;
  averageP: number | null; marketsAnalysed: number; nonWinner: number;
  strongest?: EventPicks; weakest?: EventPicks;
};

/**
 * Binary calibration and combined break-even need a win/loss-only outcome. Read the original forecast and exact
 * outcome rows, not just a usable current quote: a missing, stale or unsourced price does not remove a stated push.
 */
export function isBinaryPick(event: Pick<DocEvent, "canon" | "prices">, pick: Pick<TopPick, "key" | "p" | "noP" | "kind" | "market" | "line" | "rule">): boolean {
  if (pick.noP || canPush({ kind: pick.kind, label: pick.market, line: pick.line }) || pushCapable(pick)) return false;
  const original = [...(event.canon?.picks.filter(p => p.key === pick.key) ?? []), ...event.prices.filter(p => outcomeKeyOf(p) === pick.key)];
  // `settleMissing` also labels textual "win/loss" cells with no numeric split; it alone does not imply a push.
  return original.every(p => !pushCapable(p)
    && (!p.settle || (validSettlement(p.settle, pick.p) && !(p.settle.push || p.settle.halfWin || p.settle.halfLoss))));
}

/** Alternatives must have at least this Swarm probability to be called "supported". */
export const ALT_MIN_P = 0.4;
/** Ranking: probability + 1.5 × EV (capped ±20 %) − risk penalty; no recorded price −3 pts; a market the Swarm declined −10 pts. */
export const NO_PRICE_PENALTY = 0.03;
export const DECLINED_PENALTY = 0.1;

const nk = (s?: string) => (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9.+-]+/g, " ").trim();
/** V19.1: the exact market of an outcome key: the structured market id, else market, line, period, rule and unit. */
const exactMarket = (k: string) => (k.includes("|") ? k.slice(0, k.lastIndexOf("|")) : k.split("/")[0]);
export const VALUE_PUSH = "Value unavailable: push probability was not reported";
/**
 * V19.1: a reason the report states for this exact outcome outside its row: a finding or note that names the market and
 * the selection ("Alternative #2: Both teams to score because …").
 * V19.5: the selection must be named explicitly and uniquely: a line that also names another outcome of the same
 * market is ambiguous, "No" must follow (or precede) the market name ("BTTS No"; a bare claim such as "Both teams to
 * score because …" supports Yes only while the line names no "No" outcome), and counter-evidence,
 * evidence against and risk notes argue against a pick, so they stay in the event analysis and never become its reason.
 */
const AGAINST = /^(counter[- ]?evidence|evidence against|against|opposing|risks?|main risk|main uncertainty|uncertaint(y|ies))\b/i;
function citedReasons(e: DocEvent, market: string, selection: string): string[] {
  const m = nk(market), sel = nk(selection);
  if (!m || !sel) return [];
  const has = (t: string, w: string) => ` ${t} `.includes(` ${w} `);
  const yn = sel === "yes" || sel === "no";
  const others = yn ? [sel === "yes" ? "no" : "yes"] : [...new Set(e.prices.filter((p) => nk(p.market) === m).map((p) => nk(p.outcome)))].filter((o) => o && o !== sel && !has(sel, o) && !has(o, sel));
  const names = (t: string, o: string) => (yn ? has(t, `${m} ${o}`) || has(t, `${o} ${m}`) : has(t, o));
  return [...e.findings, ...e.notes.filter((n) => !AGAINST.test(n.label.trim())).map((n) => (n.label ? `${n.label}: ${n.text}` : n.text))]
    .filter((l) => { const t = nk(l); return !AGAINST.test(l.trim()) && has(t, m) && (names(t, sel) || (sel === "yes" && !names(t, "no"))) && !others.some((o) => names(t, o)) && /because|as |since|why|reason|:|—/i.test(l); });
}

/** The Swarm's confidence word as HIGH / MODERATE / LOW; derived from the stated figures only when no word is stated. */
export function confOf(stated: string | undefined, p: number, range?: [number, number], risk?: Risk): { c: Conf; derived: boolean } {
  if (stated) {
    if (/very high|high|élev|alta|alto|高|उच्च/i.test(stated)) return { c: "HIGH", derived: false };
    if (/medium|moderate|moyen|media|medio|中|मध्यम/i.test(stated)) return { c: "MODERATE", derived: false };
    if (/low|faible|baja|baixa|bassa|低|निम्न|कम/i.test(stated)) return { c: "LOW", derived: false };
  }
  const width = range ? range[1] - range[0] : undefined;
  const c: Conf = p >= 0.65 && (width === undefined || width <= RULES.mediumInterval) && risk !== "high" ? "HIGH" : p >= 0.5 && risk !== "high" ? "MODERATE" : "LOW";
  return { c, derived: true };
}
const declined = (v?: string) => v === "no-pick" || v === "probability-only" || v === "lean" || v === "insufficient";
const firstSentences = (s: string | undefined, n: number) => (s ? sentences(s).slice(0, n).join(" ") : undefined);

/** Every outcome of the event with a Swarm probability, priced (current recorded quote) or not, as a scored pick. */
export function poolOf(e: DocEvent, cutoff?: string): TopPick[] {
  const priced = candidatesOf(e, { cutoff });
  const out = new Map<string, TopPick>();
  const decision = e.decision ?? e.verdict;
  const eventCaution: Caution | undefined = decision === "insufficient" ? { k: "The Swarm found limited evidence for this event, so this pick carries extra risk." }
    : decision === "no-pick" || e.tier === "no-bet" ? { k: "The Swarm did not recommend a wager on this event. These selections are forecasts." }
    : decision === "lean" ? { k: "The Swarm rated this event a lean, so treat this pick with caution." } : undefined;
  // V19.1: the reason the Swarm gave with its event verdict ("NO BET: prices too short"), when it gave one.
  const verdictReason = eventCaution && e.verdictText ? /^[^—–:]*?[—–:]\s*(.{4,})$/.exec(e.verdictText)?.[1]?.trim() : undefined;
  // V19.1: recorded quotes are read independently of value eligibility (a push market without its split keeps its price).
  const quotes = new Map(currentQuotes(e, { cutoff }).prices.map((q) => [outcomeKeyOf(q), q] as const));
  // V19.2: real observations outside the price window (older than allowed before the start), newest first per outcome.
  const startMs = Date.parse(e.start ?? ""), cutMs = Date.parse(cutoff ?? "");
  const history = (key: string) => e.prices.filter((q) => usableQuote(q) && isStamp(q.at) && outcomeKeyOf(q) === key && !(Number.isFinite(startMs) && Date.parse(q.at!) >= startMs) && !(Number.isFinite(cutMs) && Date.parse(q.at!) > cutMs))
    .sort((a, b) => Number(!!b.url) - Number(!!a.url) || Date.parse(b.at!) - Date.parse(a.at!))[0];
  // V20.2: a recorded price for this exact outcome whose observation time is missing or unreadable: it cannot be placed
  // in the price window, so it is shown as recorded (sourced first, then the best price) and never valued.
  const untimedQuote = (key: string) => e.prices.filter((q) => typeof q.decimal === "number" && q.decimal > 1 && !isStamp(q.at) && outcomeKeyOf(q) === key)
    .sort((a, b) => Number(!!b.url) - Number(!!a.url) || Number(!!b.book) - Number(!!a.book) || b.decimal! - a.decimal!)[0];
  // V19.2: reasons nested under a line that names exactly this outcome (historical reports), keyed by outcome label.
  const nested = nestedReasons(e);
  const row = (src: Price | undefined, c: Candidate | undefined): TopPick | undefined => {
    const market = c?.market ?? src?.market ?? e.primary?.market ?? "";
    const selection = c?.selection ?? src?.outcome ?? e.primary?.selection ?? "";
    const p = c?.p ?? src?.probability;
    if (p === undefined || !(p > 0 && p < 1) || !selection) return undefined;
    const range = c?.range ?? src?.range;
    const primary = c?.primary ?? (src ? isPrimaryPrice(e, src) : false);
    const confidenceWord = c?.confidence ?? src?.confidence ?? (primary ? e.primary?.confidence : undefined);
    const evidence = c?.evidence ?? src?.evidence ?? (primary ? e.primary?.evidence : undefined);
    const prop = c?.prop ?? src?.prop ?? false;
    let { risk, why: riskWhy } = c ? { risk: c.risk, why: c.riskWhy } : riskOf(p, range, confidenceWord, evidence, prop);
    if (eventCaution && risk !== "high") { risk = "high"; riskWhy = [...riskWhy, "the Swarm's caution on this event"]; }
    // V19.1: the stated confidence is shown as stated; the event caution is carried by the separate risk label.
    // V20.1: except under limited evidence: an event the Swarm declared insufficient, or a selection whose own evidence
    // is weak or limited, is shown as LOW confidence; the Swarm's own word is kept and attributed beside it.
    const limited = decision === "insufficient" || LIMITED.test(evidence ?? "");
    const conf0 = confOf(confidenceWord, p, range, risk), conf = limited ? { c: "LOW" as Conf, derived: conf0.derived } : conf0;
    const statedConfidence = limited && conf0.c !== "LOW" && confidenceWord ? confidenceWord : undefined;
    const key = c?.key ?? (src ? outcomeKeyOf(src) : "");
    const q = !c && src ? quotes.get(key) : undefined;
    const pushNote = !!q && !q.settle && pushCapable(q);
    const old = !c && !q && key ? history(key) : undefined;
    const untimed = !c && !q && !old && key ? untimedQuote(key) : undefined;
    const cautions: Caution[] = [];
    if (eventCaution) cautions.push(eventCaution);
    if (eventCaution && verdictReason) cautions.push({ k: "Reason given by the Swarm: {r}", v: { r: verdictReason } });
    if (untimed) cautions.push({ k: "The recorded price states no observation time, so value is not computed." });
    else if (!c && !q && !old) cautions.push({ k: src?.unavailable ? "Odds not recorded: the report observed no price ({w})." : "Odds not recorded in the report, so value cannot be computed.", v: src?.unavailable ? { w: src.unavailable } : undefined });
    else if (c && hasQuoteSource(c) && c.ev < 0) cautions.push({ k: "At the recorded price this pick has negative expected value ({ev}); a better price is needed for value.", v: { ev: signed(c.ev) } });
    if (src && declined(src.mverdict)) cautions.push({ k: "The Swarm did not recommend this market on its own." });
    if (c?.blocked === "no quote source URL") cautions.push({ k: "The recorded price has no source link." });
    // V19.4: only this outcome's own reason (structured why, or a table Why matched to this outcome). A market-level
    // supporting argument is shared by every outcome of the market, so it stays in the event evidence, never here.
    const why = [src?.why, primary ? firstSentences(e.explanation, 2) : undefined, ...nested.filter((n) => norm(n.outcome) === norm(selection)).flatMap((n) => n.reasons), ...(e.audit?.strict ? [] : citedReasons(e, market, selection))].filter((x): x is string => !!x && !!x.trim());
    const ev = c && hasQuoteSource(c) ? c.ev : undefined;
    const qualifying = !!c && c.tier !== "no-bet" && !eventCaution;
    // Quote display guards do not change the legacy forecast ordering.
    const rankEv = c?.ev;
    const score = p - PENALTY[risk] + (rankEv !== undefined ? 1.5 * Math.max(-RULES.evCap, Math.min(rankEv, RULES.evCap)) : -NO_PRICE_PENALTY) - (src && declined(src.mverdict) ? DECLINED_PENALTY : 0);
    return {
      rank: 0, key,
      market, selection, line: c?.line ?? src?.line, period: c?.period ?? src?.period, rule: c?.rule ?? src?.rule, unit: c?.unit ?? src?.unit,
      p, range, odds: c ? { decimal: c.decimal, book: c.book, at: c.at, url: c.url } : q ? { decimal: q.decimal!, book: q.book!, at: q.at!, url: q.url } : undefined, implied: c?.implied ?? (q ? 1 / q.decimal! : undefined), ev,
      valueNote: pushNote ? VALUE_PUSH : q?.settleMissing ? "Value not computed" : undefined,
      historical: old ? { decimal: old.decimal!, book: old.book!, at: old.at!, url: old.url } : undefined,
      untimed: untimed ? { decimal: untimed.decimal!, book: untimed.book?.trim() || undefined, url: untimed.url } : undefined,
      confidence: conf.c, confidenceDerived: conf.derived, statedConfidence, risk, riskWhy, qualifying, primary, winnerMarket: isWinnerMarket(market), prop,
      why: [...new Set(why)], cautions, score,
    };
  };
  // Source rows for the priced candidates (to read the market verdict and the "unavailable" words).
  // V19.1: matched by the exact outcome identity (structured ids, else market, line, period, unit, rule and outcome).
  const srcOf = (c: Candidate) => e.prices.find((p) => outcomeKeyOf(p) === c.key && p.probability !== undefined);
  for (const c of priced) { const r = row(srcOf(c), c); if (r && !out.has(r.key)) out.set(r.key, r); }
  for (const s of e.prices) { if (s.probability === undefined) continue; const r = row(s, undefined); if (r && !out.has(r.key)) out.set(r.key, r); }
  // The Swarm's primary prediction is always in the pool, even when the price table does not repeat it.
  if (e.primary?.probability !== undefined && ![...out.values()].some((x) => x.primary)) {
    const pr = e.primary;
    const r = row({ market: pr.market ?? "", line: pr.line, period: pr.period, rule: pr.settlement, unit: pr.unit, outcome: pr.selection, key: pr.key, probability: pr.probability, range: pr.range, confidence: pr.confidence, evidence: pr.evidence, prop: false }, undefined);
    if (r) { r.primary = true; if (!r.why.length && e.explanation) r.why = [firstSentences(e.explanation, 2)!]; if (!out.has(r.key)) out.set(r.key, r); }
  }
  // Qualifying picks first (they clear the value thresholds at a recorded price), then by score.
  return [...out.values()].sort((a, b) => Number(b.qualifying) - Number(a.qualifying) || b.score - a.score || b.p - a.p);
}

/** V20.1: evidence words that mean the Swarm's support for a selection is limited. */
const LIMITED = /\b(weak|limited|thin|poor|insufficient|scarce|sparse)\b/i;
/**
 * V20.1: a delivered primary selection with the Swarm's reasoning but no stated probability. It is BEST PICK #1 with
 * LOW confidence and its stated risks, shown as "Probability not stated": no figure, chart or value is invented for it.
 */
export function qualitativePick(e: DocEvent): TopPick | undefined {
  const pr = e.primary;
  if (!pr?.selection || pr.probability !== undefined) return undefined;
  const why = [...new Set([firstSentences(e.explanation, 2), ...e.topics.support].filter((x): x is string => !!x && !!x.trim()))];
  if (!why.length) return undefined;
  const decision = e.decision ?? e.verdict;
  const riskWhy = ["probability not stated", ...(decision === "insufficient" ? ["the Swarm's caution on this event"] : [])];
  const cautions: Caution[] = [{ k: "The Swarm stated no probability for this pick, so it is ranked with low confidence and no value is computed." }];
  if (decision === "insufficient") cautions.push({ k: "The Swarm found limited evidence for this event, so this pick carries extra risk." });
  else if (decision === "lean") cautions.push({ k: "The Swarm rated this event a lean, so treat this pick with caution." });
  return {
    rank: 1, key: pr.key ?? `${pr.market ?? ""}/${pr.selection}`, market: pr.market ?? "", selection: pr.selection, line: pr.line, period: pr.period, rule: pr.settlement, unit: pr.unit,
    p: 0, noP: true, confidence: "LOW", confidenceDerived: !pr.confidence, statedConfidence: pr.confidence && !/low/i.test(pr.confidence) ? pr.confidence : undefined,
    risk: "high", riskWhy, qualifying: false, primary: true, winnerMarket: isWinnerMarket(pr.market ?? ""), prop: false, why, cautions, score: -1,
  };
}

/** V21: an event risk word the Swarm stated ("MODERATE–HIGH") as a risk class; the stated word is shown as written. */
export const riskClass = (s?: string): Risk | undefined => (!s ? undefined : /high/i.test(s) ? "high" : /moderate|medium/i.test(s) ? "moderate" : /low/i.test(s) ? "low" : undefined);
/**
 * The Swarm's original primary and alternatives stay in their own order, with their stated probability and confidence.
 * A recorded quote remains visible even when its time, source or settlement cannot support a current value claim.
 */
export function canonPicks(e: DocEvent, cutoff?: string): TopPick[] {
  const c = e.canon;
  if (!c) return [];
  const stated = riskClass(c.overallRisk);
  return c.picks.map((x): TopPick => {
    const r0 = riskOf(x.p, x.range, x.confidence, x.evidence, false);
    const risk = stated ?? r0.risk;
    const conf = confOf(x.confidence, x.p, x.range, risk);
    const price = canonicalPrice(e, x, cutoff);
    const cautions: Caution[] = [];
    if (x.decimal === undefined) cautions.push({ k: "Odds not recorded in the report, so value cannot be computed." });
    else if (price.ev !== undefined && price.ev < 0) cautions.push({ k: "At the recorded price this pick has negative expected value ({ev}); a better price is needed for value.", v: { ev: signed(price.ev, 2) } });
    if (price.untimed) cautions.push({ k: "The recorded price states no observation time, so value is not computed." });
    if (x.decimal !== undefined && !hasQuoteSource(x)) cautions.push({ k: "The recorded price has no source link." });
    if (x.recovered?.length) cautions.push({ k: "Recovered from the verified Markdown report: {f}.", v: { f: x.recovered.join(", ") } });
    return {
      rank: x.rank, key: x.key, market: x.market, selection: x.selection, line: x.line, period: x.period, rule: x.rule, unit: x.unit, p: x.p, range: x.range,
      ...price,
      confidence: conf.c, confidenceDerived: conf.derived, confidenceConflict: x.confidenceConflict, risk, riskWhy: stated ? [] : r0.why, qualifying: price.ev !== undefined && price.ev > 0,
      primary: x.rank === 1, winnerMarket: isWinnerMarket(x.market), prop: /player|prop/i.test(x.market),
      why: [distinctReasons(x.why, x.outcomeWhy).join(" ")].filter(Boolean), cautions, score: 0,
      canonical: true, undatedQuote: x.undatedQuote, quoteUnavailable: x.quoteUnavailable, tierStated: x.tier, riskStated: c.overallRisk, kind: x.kind,
    };
  });
}

/** Keep the original quote; a newer price may invalidate its value but never rewrites the Swarm's chosen price. */
function canonicalPrice(e: DocEvent, x: CanonPick, cutoff?: string): Pick<TopPick, "odds" | "historical" | "untimed" | "implied" | "ev" | "valueNote"> {
  if (typeof x.decimal !== "number" || !Number.isFinite(x.decimal) || x.decimal <= 1) return {};
  const quote = { decimal: x.decimal, book: x.book ?? "", at: x.at ?? "", url: x.url };
  const q: Price = { ...x, ...quote, outcome: x.selection, probability: x.p, prop: false };
  const opts = { cutoff: cutoff ?? e.canon?.researchCutoff };
  const timing = quoteTimeStatus(e, q, opts);
  if (timing === "untimed") return { untimed: { decimal: quote.decimal, book: x.book, url: quote.url }, valueNote: UNTIMED_NOTE };
  const primary = { ...x, probability: x.p, settlement: x.rule };
  const superseded = timing === "current" && e.prices.some(p => usableQuote(p) && isPrimaryQuote({ primary }, p)
    && p.book!.trim().toLowerCase() === quote.book.trim().toLowerCase() && quoteTimeStatus(e, p, opts) === "current" && Date.parse(p.at!) > Date.parse(quote.at));
  if (timing !== "current" || superseded) return { historical: quote, valueNote: superseded ? "Value not computed" : HISTORICAL_NOTE };
  const missingSplit = !x.settle && pushCapable(q);
  const value = x.settleMissing || missingSplit ? undefined : outcomeEv({ kind: x.kind, label: x.market, line: x.line }, { p: x.p, settle: x.settle }, quote.decimal);
  const timedReport = isStamp(opts.cutoff) || isStamp(e.start);
  const ev = timedReport && quote.book.trim() && hasQuoteSource(quote) && value !== undefined && matchesDerived(x.ev, value) ? x.ev : undefined;
  const valueNote = missingSplit ? VALUE_PUSH : ev === undefined ? "Value not computed" : undefined;
  return { odds: quote, implied: matchesDerived(x.implied, 1 / quote.decimal) ? x.implied : 1 / quote.decimal, ev, valueNote };
}

/** The comparison tables use the same value guard as the cards without changing the delivered report data. */
export function displayPrices(e: DocEvent, cutoff?: string): Price[] {
  return e.prices.map(p => {
    const display = canonicalPrice(e, { ...p, rank: 0, key: outcomeKeyOf(p), selection: p.outcome, p: p.probability ?? NaN, evStated: p.ev !== undefined }, cutoff);
    return { ...p, ev: display.ev, valueNote: display.valueNote };
  });
}

/** BEST PICK #1 plus up to two alternatives from other markets (another market family first, then another line). */
export function eventPicks(e: DocEvent, cutoff?: string): EventPicks {
  // V19.2: one count per exact market (structured market id, else market, line, period, settlement and unit), however
  // many outcomes and book observations it has.
  // V19.4: only markets the Swarm analysed: the delivered coverage's analysed entries when stated, else markets with
  // at least one outcome probability. Rows stating an unavailable or excluded market stay in the quote table only.
  // V19.5: coverage entries are resolved to the delivered market identity (an entry may name the market by its label or
  // by its id), so the same market listed twice counts once. An entry naming no delivered market counts by its label.
  const ids = new Set(e.prices.map((p) => exactMarket(outcomeKeyOf(p)))), byLabel = new Map(e.prices.map((p) => [nk(p.market), exactMarket(outcomeKeyOf(p))] as const));
  const identity = (m: string) => (ids.has(m.trim()) ? m.trim() : byLabel.get(nk(m)) ?? `label:${nk(m)}`);
  const analysedCov = new Set((e.coverage ?? []).filter((c) => c.status === "analysed").map((c) => identity(c.market))).size;
  const markets = analysedCov || new Set(e.prices.filter((p) => (p.market.trim() || p.key) && p.probability !== undefined).map((p) => exactMarket(outcomeKeyOf(p)))).size || (e.primary?.market ? 1 : 0);
  if (e.missing) return { e, picks: [], status: "undelivered", markets: 0, outcomes: 0 };
  const outcomesAll = new Set(e.prices.filter((p) => p.probability !== undefined).map((p) => outcomeKeyOf(p))).size;
  // V21.1: a report that declares its forecasts is shown exactly as declared. An explicit insufficient-evidence decision
  // is NO BET with the Swarm's reason (declared alternatives keep their own ranks); an unreadable declared forecast is a
  // recovery gap. Neither falls through to the outcome pool, so no market is ever promoted in place of the Swarm's.
  if (e.canon) {
    const picks = canonPicks(e, cutoff);
    if (e.canon.insufficient) return { e, picks, status: "nobet", markets, outcomes: outcomesAll, noBet: { verdict: e.canon.eventVerdict ?? "NO BET", reason: e.canon.decisionWhy && customerText(e.canon.decisionWhy) } };
    if (picks[0]?.rank === 1) return { e, picks, status: "ok", markets, outcomes: outcomesAll };
    return { e, picks: [], status: "undelivered", markets, outcomes: outcomesAll, gap: e.canon.gap ?? "The declared primary forecast could not be read from the verified report." };
  }
  const pool = poolOf(e, cutoff);
  if (!pool.length) {
    const q = qualitativePick(e);
    return q ? { e, picks: [q], status: "ok", markets, outcomes: 0 } : { e, picks: [], status: "undelivered", markets, outcomes: 0 };
  }
  const picks: TopPick[] = [pool[0]];
  const fam = (x: TopPick) => familyOf(`${x.market} ${x.period ?? ""}`);
  const ok = (x: TopPick) => x.why.length > 0 && !picks.some((y) => exactMarket(y.key) === exactMarket(x.key));
  for (const pass of [0, 1]) for (const x of pool.slice(1)) {
    if (picks.length >= 3) break;
    if (picks.includes(x) || !ok(x)) continue;
    if (pass === 0 && picks.some((y) => fam(y) === fam(x))) continue;
    picks.push(x);
  }
  return { e, picks: picks.map((x, i) => ({ ...x, rank: i + 1 })), status: "ok", markets, outcomes: pool.length };
}

/** Every event of the report, strongest BEST PICK #1 first; events without a delivered probability last. */
export function reportPicks(doc: Pick<ReportDoc, "events"> & { cutoff?: string; swarm?: ReportDoc["swarm"] }): PicksSummary {
  const all = doc.events.map((e) => eventPicks(e, doc.cutoff));
  // V21: the Swarm's own event ranking (summary.rankedEventIds) when delivered; otherwise a report of original Swarm
  // forecasts keeps its delivered order. Only legacy reports without declared forecasts use the site's score.
  const order = doc.swarm?.rankedEventIds ?? [], at = (x: EventPicks) => { const k = order.findIndex((id) => id.toLowerCase() === (x.e.eventId ?? "").toLowerCase()); return k < 0 ? order.length + x.e.n : k; };
  const canonical = all.some((x) => !!x.e.canon);
  const ranked = all.filter((x) => x.status === "ok" || x.status === "nobet").sort((a, b) => (canonical || a.status === "nobet" || b.status === "nobet" ? at(a) - at(b) : Number(b.picks[0].qualifying) - Number(a.picks[0].qualifying) || b.picks[0].score - a.picks[0].score)).map((x, i) => ({ ...x, rank: i + 1 }));
  const ok = ranked.filter((x) => x.status === "ok");
  const none = all.filter((x) => x.status === "undelivered");
  const conf: Record<Conf, number> = { HIGH: 0, MODERATE: 0, LOW: 0 }, risk: Record<Risk, number> = { low: 0, moderate: 0, high: 0 };
  for (const x of ok) { conf[x.picks[0].confidence]++; risk[x.picks[0].risk]++; }
  const ps = ok.filter((x) => !x.picks[0].noP).map((x) => x.picks[0].p);
  return {
    events: [...ranked, ...none], withPick: ok.length, undelivered: none.length, conf, risk,
    averageP: ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null,
    marketsAnalysed: all.reduce((s, x) => s + x.markets, 0), nonWinner: ok.filter((x) => !x.picks[0].winnerMarket).length,
    strongest: ok[0], weakest: ok.length > 1 ? ok[ok.length - 1] : undefined,
  };
}

/**
 * V21.1: the market group used by the report's Market filter: the validated structured market kind when the artifact
 * states one, else the market label read in plain terms (a "Game total" is a game total in every sport, never tennis
 * sets/games). Team totals and player markets are checked before game totals.
 */
export const MARKET_GROUPS = ["winner", "handicap", "totals", "team-totals", "btts", "player", "period", "other"] as const;
export type MarketGroup = (typeof MARKET_GROUPS)[number];
export const MARKET_GROUP_LABEL: Record<MarketGroup, string> = { winner: "Winner", handicap: "Handicaps and spreads", totals: "Game totals", "team-totals": "Team totals", btts: "Both teams to score", player: "Player props", period: "Periods", other: "Other markets" };
export function marketGroup(x: Pick<TopPick, "kind" | "market" | "period" | "prop">): MarketGroup {
  const k = (x.kind ?? "").toLowerCase();
  if (k) {
    if (/team[-_ ]?total/.test(k)) return "team-totals";
    if (/player|prop|scorer/.test(k)) return "player";
    if (/btts|both/.test(k)) return "btts";
    if (/total/.test(k)) return "totals";
    if (/handicap|spread|puck|run[-_ ]?line/.test(k)) return "handicap";
    if (/winner|moneyline|1x2|double|draw[-_ ]?no[-_ ]?bet|dnb|method|fight/.test(k)) return "winner";
    if (/period|half|quarter|set|round|inning/.test(k)) return "period";
  }
  const m = x.market.toLowerCase();
  if (x.prop || /player|scorer|assists|rebounds|touchdown|yards|strikeouts|\bshots? on goal\b/.test(m)) return "player";
  if (/team total/.test(m)) return "team-totals";
  if (/both teams|btts/.test(m)) return "btts";
  if (/total|over\/under|totals/.test(m)) return "totals";
  if (/puck line|run line|spread|handicap/.test(m)) return "handicap";
  if (/moneyline|winner|1x2|match result|draw no bet|dnb|double chance|to win/.test(m)) return "winner";
  if (/period|half|quarter|set|round|inning/.test(m)) return "period";
  return "other";
}

// ---- Shared text: the web report and the PDF format every figure with these, so both read identically. ----
type Tr = (k: string, v?: Record<string, string | number>) => string;
/** V21: a signed percentage with a true minus sign (U+2212), so negative EV never reads as a hyphen. */
export const signed = (x: number, digits = 1) => `${x >= 0 ? "+" : "\u2212"}${Math.abs(x * 100).toFixed(digits)}%`;
/** V21.1: a pick's EV as shown everywhere: an original Swarm forecast keeps the report's two-decimal precision (+4.44%). */
export const evText = (x: Pick<TopPick, "ev" | "canonical">) => (x.ev === undefined ? "" : signed(x.ev, x.canonical ? 2 : 1));
export const pctText = (p: number) => `${(p * 100).toFixed(1)}%`;
/** V20.1: a pick's probability as shown in both formats; a qualitative pick reads "Probability not stated". */
export const pickPct = (t: Tr, x: Pick<TopPick, "p" | "noP">) => (x.noP ? t("Probability not stated") : pctText(x.p));
export const label = (pick: TopPick) => pickLabel({ ...pick, period: undefined, rule: undefined, unit: undefined });
export const settlementText = (pick: TopPick) => pick.rule || pick.period;
export function forecastStatus(t: Tr, ev: EventPicks, pick: TopPick): string | undefined {
  const declined = /no[ -_]?bet|no[ -_]?pick|forecast[ _-]only/i;
  if (ev.noBet || declined.test(ev.e.canon?.eventVerdict ?? "") || declined.test(pick.tierStated ?? "")
    || ev.e.tier === "no-bet" || (ev.e.decision ?? ev.e.verdict) === "no-pick") return t("Forecast only");
  if (!pick.qualifying || pick.ev === undefined || pick.ev <= 0) return t("Forecast only");
  return undefined;
}
export const forecastTitle = (t: Tr, pick: TopPick) =>
  t(pick.primary || pick.canonical ? "Primary Swarm prediction" : "Best supported pick");
export const rankTitle = (t: Tr, r: number) => (r === 1 ? t("BEST PICK #1") : t("Alternative #{n}", { n: r }));
export const confText = (t: Tr, c: Conf) => (c === "HIGH" ? t("HIGH confidence") : c === "MODERATE" ? t("MODERATE confidence") : t("LOW confidence"));
export const riskWord = (t: Tr, r: Risk) => (r === "low" ? t("Low risk") : r === "moderate" ? t("Moderate risk") : t("High risk"));
/** V19.2: an observation time as written in both formats ("2027-02-25 10:00 UTC"). */
export const utcText = (s: string) => (!isStamp(s) ? s : `${new Date(s).toISOString().slice(0, 16).replace("T", " ")} UTC`);
export const oddsText = (t: Tr, x: TopPick) => (x.odds ? `${decText(x.odds.decimal)} (${american(x.odds.decimal)}) · ${x.odds.book}`
  : x.historical ? `${decText(x.historical.decimal)} (${american(x.historical.decimal)}) · ${x.historical.book} · ${t("Historical price, observed {d}", { d: utcText(x.historical.at) })}`
  : x.untimed ? `${decText(x.untimed.decimal)} (${american(x.untimed.decimal)}) · ${x.untimed.book ?? t("bookmaker not stated")} · ${t("Recorded odds; observation time not stated")}` : t("Odds not recorded"));
export const UNTIMED_NOTE = "Observation time not stated. Value not computed.";
export const HISTORICAL_NOTE = "Outside the price window. Value not computed.";
export const valueText = (t: Tr, x: TopPick) => (x.ev !== undefined && x.implied !== undefined ? t("Implied {i} · Value {ev}", { i: pctText(x.implied), ev: evText(x) }) : x.valueNote ? t(x.valueNote) : x.historical ? t(HISTORICAL_NOTE) : x.untimed ? t(UNTIMED_NOTE) : t("Value not computed"));
export const confNote = (t: Tr, x: TopPick) => (x.statedConfidence ? t("Shown as LOW confidence because the evidence is limited (the Swarm stated {c})", { c: x.statedConfidence })
  : x.noP ? t("LOW confidence: the Swarm stated no probability") : x.confidenceDerived ? t("Confidence derived from the stated probability") : t("Confidence stated by the Swarm"));
const RISK_WHY: Record<string, string> = {
  "probability below 40%": "probability below 40%", "probability below 60%": "probability below 60%", "wide probability range": "wide probability range",
  "moderate probability range": "moderate probability range", "low confidence": "low confidence", "confidence not stated": "confidence not stated",
  "weak evidence": "weak evidence", "single-player market": "single-player market", "the Swarm's caution on this event": "the Swarm's caution on this event", "probability not stated": "probability not stated",
};
export const riskText = (t: Tr, x: TopPick) => `${riskWord(t, x.risk)}${x.riskWhy.length ? ` (${x.riskWhy.map((w) => t(RISK_WHY[w] ?? w)).join(", ")})` : ""}`;
/** V19.1: the Swarm's own reasons for this exact pick, or a plain statement that the report gives none. */
export const reasonText = (t: Tr, x: TopPick): string[] => (x.why.length ? x.why : [t("The report gives no reason for this pick")]);
/** V19.1: the site's ranking calculation and cautions for the pick (never presented as the Swarm's reasons). */
export function calcText(t: Tr, x: TopPick, ev: EventPicks): string[] {
  const lead = x.noP ? t("The Swarm gives no probability for this pick; it is its stated primary selection.") : x.odds && x.ev !== undefined
    ? t("The Swarm estimates {p} against {i} implied by odds of {d} at {b}: expected value {ev}.", { p: pctText(x.p), i: pctText(x.implied!), d: decText(x.odds.decimal)!, b: x.odds.book, ev: evText(x) })
    : t("The Swarm estimates a {p} chance this pick wins.", { p: pctText(x.p) });
  const rankLine = x.canonical ? (x.rank === 1 ? t("The Swarm's original primary forecast, chosen from {n} outcomes across {m} markets.", { n: ev.outcomes, m: ev.markets }) : t("The Swarm's original alternative #{n}.", { n: x.rank })) : x.rank === 1 ? t("Strongest of {n} outcomes the Swarm estimated across {m} markets.", { n: ev.outcomes, m: ev.markets }) : undefined;
  return [lead, ...(rankLine ? [rankLine] : []), ...x.cautions.map((c) => t(c.k, c.v))];
}
/** Both lists, reasons first (tests and plain-text exports). */
export const whyText = (t: Tr, x: TopPick, ev: EventPicks) => [...reasonText(t, x), ...calcText(t, x, ev)];
export const CANON_RULE = "Forecasts, alternatives, probabilities, confidence and verdicts are the Swarm's original conclusions, shown in its own order. Recorded odds remain visible. Value requires a dated source quote within the report's timing rules and the settlement probabilities required by the market. Implied probability is 1 ÷ decimal odds.";
export const RANK_RULE = "Ranking: picks that clear the value rules come first, then the Swarm probability plus 1.5 × expected value (capped at 20%) minus a risk penalty. Alternatives come from other markets and need at least 40% Swarm probability. Every probability is the Swarm's; odds are as recorded in the report.";

/**
 * V19.4: the primary forecast's price under the same time window as the ranked cards: a current quote (inside the
 * window, newest per book, then best across books, sourced first) or, failing that, the newest real observation outside it, labelled historical.
 * The primary block, the PDF and the combined odds use this; a historical price never gets a value or joins the combination.
 */
export function primaryQuote(e: DocEvent, cutoff?: string): { price?: Price; historical?: Price } {
  const P = e.primary;
  if (e.canon) {
    const pick = canonPicks(e, cutoff).find(x => x.rank === 1);
    if (!pick) return {};
    const quote = pick.odds ?? pick.historical;
    if (!quote || (!pick.historical && !hasQuoteSource(quote))) return {};
    const price: Price = { ...quote, key: pick.key, market: pick.market, outcome: pick.selection, probability: pick.p,
      line: pick.line, period: pick.period, unit: pick.unit, rule: pick.rule, range: pick.range, prop: pick.prop, implied: pick.implied, ev: pick.ev };
    return pick.historical ? { historical: price } : { price };
  }
  if (!P || !primaryPrice(e)) return {};
  const same = (q: Price) => isPrimaryQuote(e, q);
  const startMs = Date.parse(e.start ?? ""), cutMs = Date.parse(cutoff ?? ""), ref = Number.isFinite(cutMs) ? cutMs : startMs;
  const cands = e.prices.filter((q) => same(q) && typeof q.decimal === "number" && q.decimal > 1);
  const timed = cands.filter((q) => isStamp(q.at));
  const late = (q: Price) => (Number.isFinite(startMs) && Date.parse(q.at!) >= startMs) || (Number.isFinite(cutMs) && Date.parse(q.at!) > cutMs);
  const stale = (q: Price) => Number.isFinite(ref) && Date.parse(q.at!) < ref - RULES.maxQuoteAgeHours * 3600e3;
  // V19.5: the ranked pick's current-quote rule: only the newest observation per bookmaker counts (an older quote the
  // same book has since replaced is superseded), then the best price across books, sourced quotes first.
  const newest = new Map<string, Price>();
  for (const q of timed.filter((q) => !late(q) && !stale(q))) { const k = (q.book ?? "").trim().toLowerCase(), o = newest.get(k); if (!o || Date.parse(q.at!) > Date.parse(o.at!)) newest.set(k, q); }
  const cur = [...newest.values()].sort((a, b) => Number(!!b.url) - Number(!!a.url) || b.decimal! - a.decimal! || Date.parse(b.at!) - Date.parse(a.at!))[0];
  if (cur && hasQuoteSource(cur) && cur.book?.trim()) return { price: displayPrices({ ...e, prices: [cur] }, cutoff)[0] };
  const old = timed.filter((q) => !late(q) && stale(q)).sort((a, b) => Number(!!b.url) - Number(!!a.url) || Date.parse(b.at!) - Date.parse(a.at!))[0];
  if (old) return { historical: old };
  // Untimed/unsourced observations remain on the pick and in its snapshot table, never in combined-price arithmetic.
  return {};
}
