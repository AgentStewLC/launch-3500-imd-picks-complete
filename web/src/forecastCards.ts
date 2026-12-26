import { currentQuotes, hasQuoteSource, outcomeKeyOf } from "./bestbet";
import { combine } from "./conditions";
import { customerText, decText, isStamp, sentences } from "./reportdoc";
import { participantDisplayName, handicapDisplayMarket } from "./reportOutcomeLine";
import { distinctReasons, isBinaryPick, marketGroup, pctText, confText, forecastStatus, label, oddsText, pickPct, riskWord, type EventPicks, type PicksSummary, type TopPick } from "./toppicks";

type Translate = (key: string, values?: Record<string, string | number>) => string;

function cardPick(t: Translate, event: EventPicks, pick: TopPick) {
  const reasons = distinctReasons(...pick.why).slice(0, 2);
  const group = marketGroup(pick);
  const suffix = /^(.*?)(\s+(?:[+\-\u2212]\d+(?:\.\d+)?|(?:Over|Under)\s+\d+(?:\.\d+)?))?$/i.exec(pick.selection);
  const team = ["winner", "handicap", "team-totals"].includes(group) && suffix ? participantDisplayName(event.e.sides, suffix[1]) : undefined;
  const selection = team && suffix ? team + (suffix[2] ?? "") : pick.selection;
  const market = handicapDisplayMarket(pick.market, pick.selection);
  const status = forecastStatus(t, event, pick);
  const hasLine = pick.line !== undefined && !new RegExp("(^|[^0-9.,])" + String(Math.abs(pick.line)).replace(".", "[.,]") + "($|[^0-9.,])").test(pick.selection);
  const line = hasLine ? (pick.line! > 0 && marketGroup(pick) === "handicap" ? "+" : "") + pick.line : "";
  const price = pick.odds;
  let priceText = pick.undatedQuote ? t("Odds unavailable because the quote time could not be verified")
    : pick.quoteUnavailable ? t("Odds unavailable because the recorded quote could not be verified") : oddsText(t, pick);
  if (price && !isStamp(price.at)) priceText += " · " + t("Recorded odds; observation time not stated");
  else if (price?.book) priceText = price.book + " · " + decText(price.decimal);
  return {
    market, choice: [selection, line].filter(Boolean).join(" "),
    label: label({ ...pick, selection, market }), period: pick.period, settlement: pick.rule, rules: [pick.period, pick.rule].filter(Boolean).join(" · "),
    probability: pick.noP ? undefined : pick.p, percent: pickPct(t, pick), range: !pick.noP && pick.range ? t("Range {a}–{b}", { a: pctText(pick.range[0]), b: pctText(pick.range[1]) }) : undefined,
    confidence: confText(t, pick.confidence), confidenceNote: pick.confidenceConflict
      ? t("Forecast confidence: {forecast}; market table confidence: {market}.", pick.confidenceConflict)
      : pick.confidenceDerived ? t("Confidence derived from the stated probability") : undefined,
    confidenceConflict: !!pick.confidenceConflict,
    risk: riskWord(t, pick.risk), price: priceText, status: status ? t("Forecast only") : undefined,
    why: reasons.join(" ") || t("The report gives no reason for this pick"),
  };
}

export function forecastCards(t: Translate, summary: PicksSummary, cutoff?: string) {
  const legs = summary.events.map(event => {
    const primary = event.status === "ok" ? event.picks.find(p => p.rank === 1) : undefined;
    const alt = event.picks.filter(p => p.rank > 1 && p.key !== primary?.key).sort((a, b) => a.rank - b.rank)[0];
    const price = primary?.odds;
    const riskNote = event.e.topics?.risks?.flatMap(sentences).find(text => text.trim() && !primary?.why.some(reason => reason.includes(text)));
    // A consensus feed may name its publisher while explicitly withholding the bookmaker.
    const unnamedBook = /consensus|unidentified|not (?:identified|stated|named)|unknown book/i.test(price?.book ?? "");
    const quote = price && hasQuoteSource(price) && !unnamedBook ? currentQuotes({ ...event.e, prices: event.e.prices.filter(q => q.book === price.book) }, { cutoff }).prices.find(q =>
      outcomeKeyOf(q) === primary?.key && q.decimal === price.decimal && q.book === price.book && q.at === price.at && q.url === price.url) : undefined;
    const missing = event.noBet?.reason || t(event.noBet ? "The Swarm found insufficient evidence for a primary forecast on this event."
      : event.gap ? "Original forecast could not be recovered" : "Analysis unavailable");
    return { id: event.e.n, event: event.e.label, league: event.e.league ?? event.e.sport,
      primary: primary && cardPick(t, event, primary), alternative: alt && cardPick(t, event, alt), missing, riskNote: riskNote && customerText(riskNote), quote, binary: !!primary && isBinaryPick(event.e, primary) };
  });
  const combined = combine(legs.map(l => ({ decimal: l.quote?.decimal, book: l.quote?.book })));
  const total = combined.decimal !== null ? combined.decimal.toFixed(2) + " (" + combined.american + ")" : t("Incomplete");
  const note = combined.missing ? t("{n} of {m} selections have no verified price, so the combined total is incomplete.", { n: combined.missing, m: legs.length })
    : t("Theoretical combined odds (not executable)");
  const breakEven = combined.decimal && legs.every(leg => leg.binary) ? pctText(1 / legs.reduce((product, leg) => product * leg.quote!.decimal!, 1)) : undefined;
  const partial = combined.missing > 0 && combined.partialDecimal !== null
    ? t("Partial theoretical odds ({n}/{m} selections; not executable): {odds}", { n: combined.priced, m: legs.length, odds: combined.partialDecimal.toFixed(2) }) : undefined;
  const missingEvents = legs.filter(l => !l.quote).map(l => l.event);
  return { legs, combined, total, note, breakEven, partial, missingEvents };
}
