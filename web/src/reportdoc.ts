/**
 * V15.1 report reader. Turns a delivered Swarm report (report.md, with or without the structured report.json) into
 * the parts the visual report shows: one entry per event with its primary forecast, wagering verdict, verified prices,
 * findings and sources. Every value is copied from the report as written. Nothing is estimated, translated or filled
 * in here; a field the report does not state stays undefined and the view says it is not stated.
 * Sentences are only grouped by topic (injuries, momentum, risks) for navigation; the full section stays available.
 * Only call it with verified inputs: the caller passes text whose hash matched and structured data whose hash matched.
 */
import type { ReportGame } from "./swarm";
import type { ResearchRequestData } from "./feed";
import { sportFor } from "./sports";
import { signedHandicapOutcomeLine, handicapDisplayMarket } from "./reportOutcomeLine";
import { auditGaps, analysedMarkets, breakEven, bundledEvent, canPush, familyOf, isResearchEventId, outcomeEv, prefixFits, reportEventIdOf, researchRequestErrors, settleEv, validSettlement, validate, validateBundle, type Bundle, type Report, type RequestReview, type Settle } from "./engine/report";

export type Price = { market: string; line?: number; /** V16.1.1 market specification, as stated */ unit?: string; period?: string; rule?: string; outcome: string; key?: string; probability?: number; range?: [number, number]; book?: string; decimal?: number; at?: string; implied?: number; ev?: number; prop: boolean; /** V16.1: the report's own words when it observed no price ("not observed"). */ unavailable?: string;
  /** V18.1: the quote's source page, its own market's confidence, evidence, verdict and first supporting reason. */
  url?: string; confidence?: string; evidence?: string; mverdict?: string; support?: string; /** V19.1: the Swarm's own reason for this exact outcome (Markdown "Why" column or structured outcome why). */ why?: string;
  /** V18.1: settlement probabilities (push/half markets); settleMissing = push-capable market without them (EV withheld). */
  settle?: Settle; settleMissing?: boolean;
  /** Display-only explanation when an observed quote cannot support value; the original report row stays unchanged. */
  valueNote?: string;
  /** V21.1: the row's declared role in the Markdown Verdict column (1 = BEST PICK #1 / primary, 2-3 = Alternative #n). */ vrank?: number };
export type Link = { label: string; url: string; at?: string; /** V16.1: "report" when the report lists the source once for all events. */ scope?: "event" | "report" };
export type Verdict = "pick" | "lean" | "no-pick" | "insufficient" | "unknown";
export type Primary = { selection: string; market?: string; line?: number; /** V16.1.1 */ unit?: string; key?: string; probability?: number; range?: [number, number]; confidence?: string; kind?: string; settlement?: string; /** V16.1 */ period?: string; lineText?: string; evidence?: string };
export type BetTier = "high-probability" | "best-value" | "no-bet";
/** V18: the Swarm's words for a best-bet class ("HIGH PROBABILITY", "best-value", "NO BET"); undefined when unrecognised. */
export const tierWord = (s?: unknown): BetTier | undefined => { const x = String(s ?? ""); return /best[ -_]?available/i.test(x) ? undefined : /no[ -_]?bet|no[ -_]?pick|forecast[ _-]only/i.test(x) ? "no-bet" : /high[ -_]?prob/i.test(x) ? "high-probability" : /best[ -_]?value|^\s*value\b/i.test(x) ? "best-value" : undefined; };
export type DocEvent = {
  n: number; label: string; sides: string[]; league?: string; start?: string; espnId?: string;
  /** V16.1: the report's stable event id ("tennis:espn:186853") and sport prefix, when stated. */
  eventId?: string; sport?: string;
  /** Customer claims and the Swarm's own verification statement, never a verified schedule feed. */
  sourceKind?: "research"; research?: ResearchRequestData; requestReview?: RequestReview;
  primary?: Primary;
  /** V18: the best-bet class the Swarm stated (report.json primary.tier or a "Tier" line in report.md). */
  tier?: BetTier;
  verdict: Verdict; verdictText?: string; explanation?: string;
  /** V16.4 revision: text fields taken from the English report.json because the (localized) Markdown had none. */
  enFields?: ("explanation" | "support" | "against" | "risks")[];
  winner?: { name: string; probability?: number; text: string };
  findings: string[]; notes: { label: string; text: string }[];
  prices: Price[]; sources: Link[];
  topics: { injuries: string[]; momentum: string[]; risks: string[]; support: string[]; against: string[] };
  /** The event's whole section as delivered, for the "complete analysis" panel. */
  md: string;
  /** V18.1: a purchased event the delivered report does not cover. */ missing?: boolean;
  /** V18.1: structured reports must record market coverage and quote URLs before a recommendation is ranked. V18.2: and the analysed market ids/labels. */ audit?: { strict: boolean; gaps: string[]; analysed?: string[] };
  /** V18.2: the explicit event-level decision (structured: primary.decision / primary.tier; Markdown: the event's Verdict line). */ decision?: Verdict;
  /** V18.2: the Markdown "Markets checked" entries, as written (URLs kept). */ marketsChecked?: string[];
  /** V19.4: the structured report's coverage entries as delivered (market, status, reason, source URL). */ coverage?: CoverageEntry[];
  /** V21: the Swarm's original primary and alternatives, verbatim from the validated JSON (single source of truth). */ canon?: Canon;
};
export type CoverageEntry = { market: string; status: string; reason?: string; url?: string };
/**
 * V21: one of the Swarm's ORIGINAL declared forecasts (primary.marketId/outcomeId, then alternatives[] in the Swarm's
 * rank order), with every figure copied from the validated JSON: probability, interval, price, bookmaker, observation
 * time, stated EV and break-even, the market's stated confidence and the Swarm's tier and reason. Nothing is reranked,
 * replaced or recomputed; a missing price stays missing.
 */
export type CanonPick = { rank: number; key: string; market: string; selection: string; line?: number; unit?: string; period?: string; rule?: string;
  p: number; range?: [number, number]; decimal?: number; book?: string; at?: string; url?: string; implied?: number; ev?: number; evStated: boolean; undatedQuote?: boolean;
  /** The original canonical quote was excluded from the display copy; no replacement price is implied. */
  quoteUnavailable?: boolean;
  /** The same settlement evidence used by the fallback price path; a legacy binary EV cannot replace a missing split. */
  settle?: Settle; settleMissing?: boolean;
  confidence?: string; evidence?: string; tier?: string; why?: string; outcomeWhy?: string;
  /** An explicit forecast confidence differs from the broader market's confidence. */
  confidenceConflict?: { forecast: string; market: string };
  /** V21.1: fields missing from the structured artifact that were read from the verified Markdown for the same selection. */ recovered?: string[];
  /** V21.1: the validated structured market kind ("total", "handicap", …) when the artifact states one. */ kind?: string };
/**
 * V21.1: `picks` may be empty: an explicit insufficient-evidence decision (`insufficient`, with the Swarm's `decisionWhy`)
 * or a declared forecast that cannot be read from the verified artifacts (`gap`). Neither is ever replaced by another outcome.
 */
type NamedForecast = { market?: string; selection: string; line?: number | null; period?: string };
export type Canon = { picks: CanonPick[]; eventVerdict?: string; overallRisk?: string; createdAt?: string; researchCutoff?: string; modelVersion?: string;
  insufficient?: boolean; decisionWhy?: string; gap?: string; unmatched?: NamedForecast; source?: "json" | "markdown";
  /** V21.1: the verified Markdown companion's own event verdict, kept to label a conflict with the structured verdict. */ mdVerdict?: string };
/** V21: report-wide Swarm fields as delivered. */
export type SwarmMeta = { rankedEventIds?: string[]; warning?: string; parlay?: Record<string, unknown>; methodology?: Record<string, unknown>; delivery?: string; researchCutoff?: string };
/**
 * V19.4: delivered text as customers see it. Paying customers never see a "NO BET" label: a legacy event verdict is shown
 * as "Forecast only" with the Swarm's stated reason kept. The original downloadable report keeps its exact bytes.
 */
export const customerText = (s: string) => s.replace(/(?<!draw\s)\bno[ _-]bet\b/gi, "Forecast only");
export type ReportDoc = { title?: string; prepared?: string; intro: string; tail: string; events: DocEvent[]; disclaimer?: string; structured: boolean;
  /** V16.1: the report says its probabilities are uncalibrated. */ uncalibrated?: boolean;
  /** V16.1: research the report says did not run or was not checked, quoted. */ gaps?: string[];
  /** V16.1: report-wide sources (a "## Sources" list), shown on every card as report-wide. */ sources?: Link[];
  /** V16.1: what the report says about the combined probability, quoted. */ combined?: string;
  /** V16.1: problems found while reading (malformed or partial report). Nothing is filled in for them. */ problems?: string[];
  /** V18.1: confirmed delivery time, or the report's explicit research cutoff, and purchased vs delivered counts. */ cutoff?: string; purchased?: number; delivered?: number;
  /** V21: the delivered report-wide Swarm fields (event ranking, warning, parlay disclosure, methodology). */ swarm?: SwarmMeta };
/** An event the customer sent (from the on-chain brief), used to recognise unnumbered and localized matchup headings. */
export type Known = { label: string; espnId?: string; eventId?: string; league?: string; start?: string; /** Provider path or explicit research/<sport>; the report's namespace must fit it. */ path?: string; research?: ResearchRequestData };

/** "74.7" or "74,7" → 0.747 without binary rounding noise (0.8270000000000001). */
const p100 = (s: string) => Math.round(Number(s.replace(",", ".")) * 1e4) / 1e6;
const NUM = "(-?\\d+(?:[.,]\\d+)?)\\s?%";
const pctOf = (s?: string) => { const m = new RegExp(NUM).exec(s ?? ""); return m ? p100(m[1]) : undefined; };
const numOf = (s?: string) => { const m = /^\s*([+-]?\d+(?:\.\d+)?)\s*$/.exec(s ?? ""); return m ? Number(m[1]) : undefined; };
/** V19.1: signed American odds ("+120", "-150") as the equivalent decimal price; undefined unless clearly American. */
export const americanToDecimal = (s?: string) => { const m = /^\s*([+-])?(\d{3,5})(?:\.0+)?\s*$/.exec(s ?? ""); if (!m) return undefined; const a = Number(m[2]) * (m[1] === "-" ? -1 : 1); if (Math.abs(a) < 100) return undefined; return Math.round((a > 0 ? 1 + a / 100 : 1 + 100 / -a) * 1e4) / 1e4; };
const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim().replace(/\*\*/g, ""));
/** V19.5: an extracted label and its text (Tier, Verdict notes) as customers see them, online and in the PDF. */
export const customerNote = <N extends { label: string; text: string }>(n: N): N => ({ ...n, label: customerText(n.label), text: customerText(n.text) });
const plain = (s: string) => s.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/`([^`]+)`/g, "$1").trim();
/**
 * Sentences of a report paragraph. V19.3: a full stop between two digits ("3.72", ".932") is a decimal point, never a
 * sentence end: a split before a digit needs whitespace after the stop, so "SJS's 3.72 GA/g" stays whole. CJK stops
 * (。！？) still split without a space; Latin stops split before a capital letter or quote with or without one.
 */
export const sentences = (s: string) => plain(s).split(/(?<=[。！？])\s*(?=\S)|(?<=[.!?])(?:\s+(?=[A-Z0-9"“(\p{Lu}\p{Lo}])|(?=[A-Z"“(\p{Lu}\p{Lo}]))/u).map((x) => x.trim()).filter(Boolean);
export const splitSides = (label: string) => label.split(/\s+(?:vs\.?|v\.?|at|@|contre|contra|против|対|对|พบ|बनाम)\s+/i).map((x) => x.trim()).filter(Boolean);
/** Lower case, accents removed, punctuation to single spaces; letters of every script are kept. */
export const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Two labels name the same matchup when both sides match (in either order, by full name or by the last word of a name). */
export function sameEvent(a: string, b: string) {
  if (norm(a) === norm(b)) return true;
  const sa = splitSides(a.replace(/^\[[^\]]+\]\s*/, "")).map(norm), sb = splitSides(b.replace(/^\[[^\]]+\]\s*/, "")).map(norm);
  if (sa.length !== 2 || sb.length !== 2) return false;
  const one = (x: string, y: string) => x === y || ` ${y} `.includes(` ${x.split(" ").pop()} `) || ` ${x} `.includes(` ${y.split(" ").pop()} `);
  return (one(sa[0], sb[0]) && one(sa[1], sb[1])) || (one(sa[0], sb[1]) && one(sa[1], sb[0]));
}
/** Identity inference requires complete participant names, never a shared nickname or surname. */
function sameFullEvent(a: string, b: string) {
  // Context annotations need their explicit research-section matching rules;
  // punctuation normalisation alone must not erase an empty or malformed one.
  if (a.split("|").length !== b.split("|").length) return false;
  // A heading may append `— League (kick-off YYYY-MM-DD...)`; that dated
  // annotation is metadata, not part of either participant's complete name.
  const name = (s: string) => s.replace(/^\[[^\]]+\]\s*/, "").replace(/\s+[—–]\s+[^—–]*\([^)]*\d{4}-\d{2}-\d{2}[^)]*\)\s*$/, "");
  a = name(a);b = name(b);
  if (norm(a) === norm(b)) return true;
  const sa = splitSides(a).map(norm), sb = splitSides(b).map(norm);
  return sa.length === 2 && sb.length === 2 && ((sa[0] === sb[0] && sa[1] === sb[1]) || (sa[0] === sb[1] && sa[1] === sb[0]));
}

// Labels the Swarm uses for the primary forecast, the winner estimate and the sources, in every interface language.
const PRIMARY_LABEL = /^(primary (forecast|prediction)|main (forecast|prediction)|prévision principale|pronostic principal|pronóstico principal|predicción principal|previsão principal|prognóstico principal|previsione principale|pronostico principale|основной прогноз|главный прогноз|主要予測|メイン予測|主な予測|主要预测|主预测|首要预测|การคาดการณ์หลัก|मुख्य पूर्वानुमान|प्राथमिक पूर्वानुमान|hauptprognose)/i;
const WINNER_LABEL = /^((outright|likely|most probable) winner|vainqueur (probable|estimé)|ganador probable|vencedor provável|vincitore probabile|вероятный победитель|勝者予想|最有力|最可能获胜|ผู้ชนะที่เป็นไปได้|संभावित विजेता)/i;
const SOURCES_LABEL = /^(sources?|fuentes|fontes|fonti|источники|情報源|出典|来源|แหล่งที่มา|स्रोत)\b/i;
const CONF_WORD = "(?:confiden\\w*|confian\\w*|fiducia|уверенн\\w*|信頼度?|置信度?|ความมั่นใจ|विश्वास)";
const SCHED = /^(Scheduled|Starts?\b|Kick-?off|First pitch|Puck drop|Prévu|Programado|Agendado|Previsto|Начало|開始|开始|เริ่ม|निर्धारित)/i;

/** Maps a stated confidence ("medium confidence", "confiance moyenne") to the interface level, or keeps the words. */
export function confLevel(s?: string) {
  if (!s) return undefined;
  const c = s.replace(new RegExp(CONF_WORD, "i"), "").trim().toLowerCase();
  if (/very/.test(c)) return s.trim();
  if (/high|élev|alta|alto|hoch|высок|高|สูง|उच्च/.test(c)) return "high";
  if (/medium|moderate|moyen|media|médi|medio|mittel|средн|中|ปานกลาง|मध्यम/.test(c)) return "medium";
  if (/low|faible|baja|baixa|bassa|niedrig|низк|低|ต่ำ|निम्न|कम/.test(c)) return "low";
  return s.trim();
}

/** "Boston Bruins (Moneyline), **74.7%** (65.4%–82.7%), medium confidence. **No pick.** text…" (any interface language). */
export function parsePrimary(p: string) {
  const body = p.replace(/^\*\*[^*]+\*\*\s*[—–:-]\s*/, "");
  const head = new RegExp(`^(.+?)\\s*\\(([^)]+)\\),\\s*\\*{0,2}${NUM}\\*{0,2}(?:\\s*\\(${NUM}\\s*[–-]\\s*${NUM}\\))?(?:,\\s*([^.,*]*${CONF_WORD}[^.,*]*))?\\.?`, "iu").exec(body);
  const verdictM = /\*\*([^*]{2,40}?)\.?\*\*/.exec(body.slice(head ? head[0].length : 0));
  const rest = body.slice(head ? head[0].length : 0).replace(verdictM ? verdictM[0] : "", "").trim();
  return {
    primary: head ? { selection: head[1].replace(/\*\*/g, "").trim(), market: head[2], probability: p100(head[3]), range: head[4] ? [p100(head[4]), p100(head[5])] as [number, number] : undefined, confidence: confLevel(head[6]) } : undefined,
    verdictText: verdictM?.[1].trim(), explanation: plain(rest) || undefined,
  };
}

/** V18.2: the "Markets checked" label of report.md (one line separated by semicolons, or a list). */
const MARKETS_CHECKED = /^markets? (checked|covered|analy[sz]ed|reviewed)$/i;
/** Items of a "Markets checked" line: split on semicolons, else on commas outside parentheses. Markdown links keep their URL. */
function checkItems(val: string): string[] {
  const t = val.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1 $2").replace(/\*\*/g, "").trim();
  if (!t) return [];
  if (t.includes(";")) return t.split(";").map((x) => x.trim()).filter(Boolean);
  const out: string[] = []; let depth = 0, cur = "";
  for (const ch of t) { if (ch === "(") depth++; if (ch === ")") depth = Math.max(0, depth - 1); if (ch === "," && !depth) { out.push(cur); cur = ""; } else cur += ch; }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}
// Negated and "no bet" verdicts are recognised first; only an explicit affirmative verdict counts as a pick.
const NO_BET = /\bno[ -]?(pick|bet|wager|play|value)\b|\bnot (recommended|advised|a (pick|bet|wager))\b|\b(do not|don't|dont) (bet|wager|play)\b|^(pass|avoid|skip)\b|probability[- ]only|forecast[ _-]only|pas de pari|aucun pari|ne pas parier|non recommandé|sin apuesta|no apostar|no recomendad|sem aposta|não apostar|não recomendad|nessuna scommessa|non consigliat|non scommettere|без ставки|не рекомендуется|не ставить|ベットなし|見送り|推奨しない|不下注|不推荐|ไม่แนะนำ|ไม่เดิมพัน|दांव नहीं|अनुशंसित नहीं|no bet/i;
const LEAN = /\blean\b|léger penchant|légère préférence|inclinación|ligera preferencia|tendência|leve preferência|propensione|leggera preferenza|склонность|やや|倾向|เอนเอียง|झुकाव/i;
const PICK = /^(pick|bet|wager|play|back|value (pick|bet)|best bet|recommended|recommended (pick|bet|wager)|wager supported|bet recommended|pari recommandé|apuesta recomendada|aposta recomendada|scommessa consigliata|рекомендуемая ставка|ставка рекомендуется|推奨ベット|推荐下注|แนะนำให้เดิมพัน|अनुशंसित दांव)$/i;
export function verdictOf(s?: string): Verdict {
  const v = (s ?? "").trim().replace(/[.!。]+$/, "").trim();
  if (!v) return "unknown";
  if (/insufficient|insuffisant|insuficiente|insufficiente|недостаточно|不十分|不足|ไม่เพียงพอ|अपर्याप्त/i.test(v)) return "insufficient";
  if (NO_BET.test(v)) return "no-pick";
  if (LEAN.test(v)) return "lean";
  if (PICK.test(v)) return "pick";
  return "unknown";
}

/**
 * V20.1: an observation time counts only when it is complete: a date, a time and a zone (Z, UTC, GMT or an offset).
 * Anything else ("Under 0.5", "18:00", "Nov 28") is a recorded price with an unknown observation time.
 */
export const isStamp = (s?: string) => !!s && /\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}/.test(s) && /(Z|\bUTC|\bGMT|[+-]\d{2}:?\d{2})\s*\)?$/i.test(s.trim()) && !Number.isNaN(Date.parse(s));
/** V20.1: a whole observation-time header ("Observed (UTC)", "Time", "Timestamp"), never a word that merely contains "utc" ("Outcome"). */
const TIME_HEAD = /^(observ|captured|recorded at|quoted? (at|time)|as of|timestamp|time\b|utc\b|\(?utc\)?$|heure|hora|время|時刻|时间|เวลา|समय)/;
function tableAt(lines: string[], i: number) {
  const head = cells(lines[i]).map((x) => x.toLowerCase());
  const rows: string[][] = [];
  let j = i + 2;
  for (; j < lines.length && /^\s*\|/.test(lines[j]); j++) rows.push(cells(lines[j]));
  return { head, rows, end: j };
}
function pricesOf(t: { head: string[]; rows: string[][] }, prop: boolean): Price[] {
  const c = (re: RegExp) => t.head.findIndex((x) => re.test(x));
  const cm = c(/^market|^marché|^mercado|^mercato|^рынок|^市場|^市场|^ตลาด|^बाज़ार/), co = c(/outcome|selection|side|résultat|sélection|resultado|selección|esito|исход|結果|结果|ผล|परिणाम/), cp = c(/model|swarm|probab|estimate|modèle|modelo|modello|модель|モデル|模型|โมเดล|मॉडल/), cb = c(/book/), cdx = c(/decimal|décimal/), ca = c(/americ|\bus odds|moneyline odds/), cd = cdx >= 0 ? cdx : t.head.findIndex((x, k) => k !== ca && /odds|price|cote|cuota|quota|odd|коэф|オッズ|赔率|ราคา|ऑड्स/.test(x)), ci = c(/implied|impl/), ce = c(/^ev(?!id)|^expected|value|edge|valeur|valor|valore|ценность|期待値|价值|มูลค่า|मूल्य/), ct0 = c(TIME_HEAD), ct = ct0 === co || ct0 === cm ? -1 : ct0;
  const cper = c(/^period|^période|^periodo|^período|^scope|^half|^segment/), cl = c(/^line$|^ligne$|^línea$|^linha$|^linea$|^handicap$/), cu = c(/^unit/), cr = c(/^(?!.*split)(settle|rule|règle|regla)/), cs = c(/^source|^url|^link|^quote/), cc = c(/^confiden|^confian/), cev = c(/^evidence/), cv = c(/^verdict|^veredicto|^verdetto/), cw = c(/^why|^reason|^rationale/), csp = c(/split|win\s*\/\s*push|w\/p\/l/);
  if (co < 0 || cp < 0) return [];
  // V19.1: an explicitly decimal column is read as decimal; an American column is read as signed American odds and
  // converted only when it is the row's sole quote; a generic odds cell holding a signed or ambiguous figure is withheld.
  const priceOf = (r: string[]) => {
    const dash = (s?: string) => (!s || /^[—–-]$/.test(s.trim()) ? undefined : s.trim());
    const dv = cd >= 0 ? dash(r[cd]) : undefined;
    if (dv !== undefined) { if (cdx < 0 && /^[+-]/.test(dv)) return undefined; const d = numOf(dv); return d !== undefined && d > 1 && (cdx >= 0 || d < 100) ? d : undefined; }
    const av = ca >= 0 ? dash(r[ca]) : undefined;
    return av !== undefined ? americanToDecimal(av) : undefined;
  };
  return t.rows.map((r) => {
    const range = new RegExp(`\\(${NUM}\\s*[–-]\\s*${NUM}\\)`).exec(r[cp] ?? "");
    const dash = (s?: string) => (!s || /^[—–-]$/.test(s) ? undefined : s);
    const probabilityCell = r[cp];
    const probability = /%/.test(t.head[cp] ?? "") && /^\d+(?:[.,]\d+)?$/.test(probabilityCell ?? "")
      ? p100(probabilityCell.replace(",", ".")) : pctOf(probabilityCell);
    return { market: r[cm] ?? "", outcome: r[co] ?? "", probability, range: range ? [p100(range[1]), p100(range[2])] as [number, number] : probOf(r[cp])?.range,
      book: dash(r[cb]), decimal: priceOf(r), implied: pctOf(dash(r[ci])), ev: pctOf(dash(r[ce])), ...(ct >= 0 && ct !== cd && ct !== ca && isStamp(dash(r[ct])) ? { at: dash(r[ct]) } : {}), prop,
      ...(cper >= 0 && dash(r[cper]) ? { period: dash(r[cper]) } : {}), ...(cl >= 0 && numOf(dash(r[cl])) !== undefined ? { line: numOf(dash(r[cl])) } : {}), ...(cu >= 0 && dash(r[cu]) ? { unit: dash(r[cu]) } : {}), ...(cr >= 0 && dash(r[cr]) ? { rule: dash(r[cr]) } : {}),
      ...(cs >= 0 && /https?:\/\//.test(r[cs] ?? "") ? { url: /(https?:\/\/[^\s)\]]+)/.exec(r[cs])![1] } : {}), ...(cc >= 0 && dash(r[cc]) ? { confidence: confLevel(dash(r[cc])) } : {}),
      // V18.2: the row's own evidence quality, market verdict and settlement distribution (push/half markets).
      ...(cev >= 0 && dash(r[cev]) ? { evidence: dash(r[cev]) } : {}), ...(cv >= 0 && dash(r[cv]) ? { mverdict: verdictOf(dash(r[cv])) } : {}), ...(cw >= 0 && dash(r[cw]) ? { support: plain(dash(r[cw])!), why: plain(dash(r[cw])!) } : {}), ...(csp >= 0 && dash(r[csp]) ? { settle: splitOf(r[csp]), settleMissing: !splitOf(r[csp]) } : {}), ...(cv >= 0 && roleOf(r[cv]) ? { vrank: roleOf(r[cv]) } : {}) };
  }).filter((p) => p.outcome).map((p): Price => {
    // V18.2: the same settlement-aware EV as structured reports; a push-capable row without its split has no EV.
    const q = p as Price;
    if (q.settleMissing || (q.settle && !validSettlement(q.settle, q.probability))) return { ...q, ev: undefined, settleMissing: true };
    if (q.settle && typeof q.decimal === "number" && q.decimal > 1) return { ...q, ev: settleEv(q.settle, q.decimal) };
    return pushCapable(q) ? { ...q, ev: undefined, settleMissing: typeof q.decimal === "number" && q.decimal > 1 } : q;
  });
}
/**
 * V18.2: a market that can push or settle by halves (draw no bet, Asian or whole/quarter lines, or a rule that refunds
 * stakes). Its EV needs the settlement distribution; the binary p × decimal − 1 is never used for it.
 */
export const pushCapable = (p: Pick<Price, "market" | "line" | "rule">) => {
  // A stated "no push" / "sans push" describes a binary settlement, not a refund.
  // The market's line still wins over prose: an integer or quarter handicap needs its split.
  const rule = (p.rule ?? "").replace(/\b(?:no|without|sans)\s+(?:push(?:es)?|refunds?|void(?:s)?|half[- ](?:wins?|losses?))\b/gi, "");
  return canPush({ kind: p.market, label: p.market, line: p.line }) || /refund|push|void|half|stake(s)? returned|money back/i.test(rule);
};
/**
 * V18.2: a Markdown settlement split ("win 50% push 25% loss 25%", "half-win 10% …", or the delivered W/P/L aliases). Kept only when the five parts sum
 * to 100% (±0.5 percentage points) and every part is in range; otherwise its EV is withheld.
 */
export function splitOf(cell?: string): Settle | undefined {
  const text = cell ?? "";
  const m = [...text.matchAll(/\b(half[- ]?win|half[- ]?loss|win|push|void|loss|hw|hl|w|p|l)\b\s*:?\s*([+\u2212-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(%)?(?=$|[\s,;|/)\]]|\.(?!\d))/gi)];
  const named = text.match(/\b(?:half[- ]?win|half[- ]?loss|win|push|void|loss|hw|hl|w|p|l)\b/gi) ?? [];
  if (!m.length || m.length !== named.length) return undefined;
  const v: Record<string, number> = {};
  const aliases: Record<string, string> = { w: "win", p: "push", l: "loss", hw: "halfwin", hl: "halfloss", void: "push" };
  for (const x of m) { const name = x[1].toLowerCase().replace(/[- ]/g, ""), k = aliases[name] ?? name; if (v[k] !== undefined) return undefined; v[k] = Number(x[2].replace("\u2212", "-").replace(",", ".")); }
  const pct = m.some(x => x[3] === "%") || Object.values(v).some((x) => x > 1);
  const n = (k: string) => (v[k] === undefined ? undefined : pct ? v[k] / 100 : v[k]);
  const s: Settle = { win: n("win") ?? NaN, halfWin: n("halfwin"), push: n("push"), halfLoss: n("halfloss"), loss: n("loss") ?? NaN };
  return validSettlement(s) ? s : undefined;
}
const linkRe = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)(?:\s*\(([^)]+)\))?/g;
const linksOf = (s: string): Link[] => [...s.matchAll(linkRe)].map((m) => ({ label: m[1], url: m[2], at: m[3] }));

const TOPIC = {
  injuries: /injur|\bout\b|\bIR\b|questionable|doubtful|lineup|line-up|starting|will start|starter|goalie|returning|suspend|absence|missing|scratch|news|reported|confirmed|playing XI|team news|bless|gardien|titulaire|lesion|portero|infortun|травм|怪我|伤|บาดเจ็บ|चोट/i,
  momentum: /won \d|lost \d|straight|streak|last (played|\d)|previous|recent|form|dropped|beat|beating|head-to-head|h2h|meeting|series|in this building|\d+\s*[–-]\s*\d+\s*[–-]\s*\d+|victoire|défaite|série|racha|victoria|vitória|serie|vittori|побед|連勝|连胜|ชนะ|जीत/i,
  risks: /risk|uncertain|sensitiv|limit|small sample|caution|volatil|could|weaker|unverified|not verified|noise|noisy|stale|risque|incertain|riesgo|incierto|risco|rischio|incert|риск|リスク|风险|ความเสี่ยง|जोखिम/i,
};
/** Section headings that describe the report rather than an event. */
const NOT_EVENT = /^(method|scope|summary|overview|sources?|disclaimer|schedule|notes?|appendix|calibration|track record|parlay|résumé|méthode|resumen|método|metodolog|sommario|riepilogo|обзор|метод|方法|概要|总结|摘要|สรุป|วิธี|सारांश|पद्धति)/i;

/**
 * Splits report.md into the intro, one section per event and the tail after the last event. An event section is a
 * numbered "## 1. A at B" heading, an unnumbered "## A at B" heading naming an event the customer sent, or an
 * unnumbered matchup heading whose section states a primary forecast. A one-event report without such a heading is
 * read as a single section when it states a primary forecast.
 */
export function parseMarkdown(md: string, known: Known[] = []): ReportDoc {
  const text = md.replace(/\r\n/g, "\n");
  let lines = text.split("\n");
  // Fenced code (JSON or other machine output) is never prose: it stays in the full delivered text only.
  let fence = false;
  const prose = lines.map((l) => { if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return ""; } return fence ? "" : l; });
  const title = /^#\s+(.+)$/m.exec(text)?.[1]?.trim();
  const prepared = /Prepared\s+([0-9T:\-]+Z?)/.exec(text)?.[1];
  const h2 = (l: string) => /^##\s+(?!#)\S/.test(l);
  const headText = (l: string) => l.replace(/^##\s+/, "").replace(/^\d+[.)]\s+/, "").replace(/^\[[^\]]+\]\s*/, "").trim();
  const sectionHasPrimary = (i: number) => { for (let j = i + 1; j < prose.length && !h2(prose[j]); j++) { const b = /^\*\*([^*]+?)\*\*/.exec(prose[j].trim()); if (b && PRIMARY_LABEL.test(b[1])) return true; } return false; };
  const isStart = (i: number) => {
    const l = prose[i];
    if (!h2(l)) return false;
    if (/^##\s+\d+[.)]\s+\S/.test(l)) return true;
    const h = headText(l);
    if (NOT_EVENT.test(h)) return false;
    if (known.some((k) => sameEvent(h, k.label))) return true;
    return splitSides(h).length === 2 && sectionHasPrimary(i);
  };
  let starts: number[] = [];
  prose.forEach((_, i) => { if (isStart(i)) starts.push(i); });
  // V16.1: events as numbered "### 1. A vs B: ESPN event tennis:espn:186853, start …" headings under a report-level
  // "## Per-event analysis" heading. Used only when no "##" event heading exists; each section ends at the next "##".
  let h3 = false;
  if (!starts.length) {
    const h3s = prose.map((l, i) => (/^###\s+\d+[.)]\s+\S/.test(l) && (splitSides(eventLabel(l)).length === 2 || known.some((k) => sameEvent(eventLabel(l), k.label))) ? i : -1)).filter((i) => i >= 0);
    if (h3s.length) { starts = h3s; h3 = true; }
  }
  let single = false;
  if (!starts.length && prose.some((l) => { const b = /^\*\*([^*]+?)\*\*/.exec(l.trim()); return !!b && PRIMARY_LABEL.test(b[1]); })) {
    // One event, no matchup heading: the whole body after the title is its section.
    const ti = lines.findIndex((l) => /^#\s+/.test(l));
    const label = known.length === 1 ? known[0].label : (title ?? "").replace(/^IMD PICKS\s*[·:|-]\s*/i, "") || "Event";
    lines = [...lines.slice(0, ti + 1), `## ${label}`, ...lines.slice(ti + 1)];
    prose.splice(ti + 1, 0, `## ${label}`);
    starts = [ti + 1]; single = true;
  }
  const events: DocEvent[] = starts.map((s, k) => {
    let end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    if (h3) { for (let j = s + 1; j < end; j++) if (h2(prose[j])) { end = j; break; } }
    else if (k + 1 === starts.length && !single) {
      // After the last event: an unnumbered non-event "##" heading, or a "###" heading after the event's source list, starts the tail.
      const src = prose.findIndex((l, j) => j > s && /^\*\*Sources?\b/i.test(l.trim()));
      for (let j = s + 1; j < end; j++) if (h2(prose[j]) || (src > 0 && j > src && /^###\s/.test(prose[j]))) { end = j; break; }
    }
    return { ...parseSection(prose.slice(s, end), k + 1), md: lines.slice(s, end).join("\n") };
  });
  const lastEnd = (() => { if (!starts.length) return lines.length; const ev = events[events.length - 1]; return starts[starts.length - 1] + ev.md.split("\n").length; })();
  const tailLines = lines.slice(lastEnd);
  const disclaimer = [...prose.slice(lastEnd)].reverse().find((l) => l.trim() && !/^[-|#<{}\[\]"]/.test(l.trim()));
  const firstTable = prose.findIndex((l) => /^\s*\|/.test(l));
  const introFrom = firstTable >= 0 && firstTable < (starts[0] ?? lines.length) ? tableAt(prose, firstTable).end : 1;
  const intro = lines.slice(introFrom, starts[0] ?? lines.length).join("\n").trim();
  // An explicit UTC research cutoff is report metadata, never the reader's clock
  // or an inferred quote time. A confirmed delivery time supersedes it in reconcile.
  const cutoffText = prose.slice(0, starts[0] ?? prose.length).map(plain).join("\n");
  const cutoffs = [...new Set([...cutoffText.matchAll(/\bresearch cutoff\s*:\s*(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?:Z|\s+UTC)\b/gi)].map(x => `${x[1]}T${x[2]}Z`).filter(isStamp))];
  const cutoff = cutoffs.length === 1 ? cutoffs[0] : undefined;
  // Overview table: supplies a verdict or a probability when an event section does not state one.
  if (firstTable >= 0 && firstTable < (starts[0] ?? lines.length)) {
    const t = tableAt(prose, firstTable), c = (re: RegExp) => t.head.findIndex((x) => re.test(x));
    const ce = c(/event|match|game|bout|fixture/), cv = c(/verdict/), cf = c(/forecast|pick|selection/), cp = c(/probab|estimate/), cc = c(/confidence/);
    const cf2 = cf >= 0 ? cf : c(/prediction|prévision|pronóstico|previsão|previsione|прогноз|予測|预测|คาดการณ์|पूर्वानुमान/), cp2 = cp >= 0 ? cp : c(/^p\b|^p\s*\[/), cev = c(/^evidence/);
    t.rows.forEach((r, i) => {
      const cell = (r[ce] ?? "").replace(/\s*\([^)]*\)\s*$/, "");
      // V16.1.1: a row joins its event by a stated id, else by a UNIQUE label match; position only when the row names no event.
      const rid = /\b([a-z][a-z0-9-]*:(?:espn:\d+|research:r-[a-f0-9]{64}))\b/i.exec(r.join(" "))?.[1];
      const byLabel = events.filter((x) => sameEvent(x.label, cell));
      const e = rid ? events.find((x) => x.eventId === rid) : byLabel.length === 1 ? byLabel[0] : !cell.trim() && events.length === t.rows.length ? events[i] : undefined;
      if (!e) return;
      if (e.verdict === "unknown" && cv >= 0) { e.verdictText = r[cv]; e.verdict = verdictOf(r[cv]); }
      if (!e.primary && cf2 >= 0 && r[cf2] && !/^[—–-]$/.test(r[cf2])) { const m = /^(.+?)\s*\(([^)]+)\)$/.exec(r[cf2]); const pr = probOf(r[cp2]); e.primary = { selection: (m ? m[1] : r[cf2]).replace(/\s+to win$/i, ""), market: m?.[2], probability: pr?.p, range: pr?.range, confidence: cc >= 0 ? confLevel(r[cc]) : undefined }; }
      // The overview's probability fills a section's primary only when the row names the SAME selection (and market,
      // when both state one); a probability for another side is never moved onto it.
      if (e.primary && e.primary.probability === undefined && cp2 >= 0 && cf2 >= 0 && r[cf2]) {
        const m = /^(.+?)\s*\(([^)]+)\)$/.exec(r[cf2]); const sel = (m ? m[1] : r[cf2]).replace(/\s+to win$/i, "");
        const pr = probOf(r[cp2]);
        if (pr && norm(sel) === norm(e.primary.selection) && (!m || !e.primary.market || mkey(m[2]) === mkey(e.primary.market))) { e.primary.probability = pr.p; e.primary.range ??= pr.range; }
        else if (pr) (e as DocEvent & { mismatch?: string[] }).mismatch = [...((e as { mismatch?: string[] }).mismatch ?? []), `The overview table gives ${pr.p * 100}% for “${sel}”, not for the stated primary “${e.primary.selection}”; it is not used.`];
      }
      if (e.primary && !e.primary.evidence && cev >= 0 && r[cev]) e.primary.evidence = r[cev];
    });
  }
  // V16.1: a report-level markets table (event | market | "A 0.66 / B 0.34" | book price | implied | EV) adds every
  // outcome the Swarm priced to its event. "not observed" prices stay unavailable, never filled in.
  for (let i = 0; i < prose.length; i++) {
    if (!/^\s*\|/.test(prose[i]) || !/^\|?\s*:?-{2,}/.test((prose[i + 1] ?? "").trim()) || starts.some((s, k) => i > s && i < s + events[k].md.split("\n").length)) continue;
    const t = tableAt(prose, i); i = t.end - 1;
    const c = (re: RegExp) => t.head.findIndex((x) => re.test(x));
    const ce = c(/^event|^match|^game|^fixture/), cm = c(/^market/), co = c(/outcome|selection/), cb = c(/book|price|odds/), ci = c(/implied/), cx = c(/^ev\b|value/);
    if (ce < 0 || cm < 0 || co < 0) continue;
    for (const r of t.rows) {
      const e = events.find((x) => sameEvent(x.label, r[ce] ?? ""));
      if (!e) continue;
      const lm = /^(.*?)\s+([+-]?\d+(?:\.\d+)?)$/.exec(r[cm] ?? ""), market = lm ? lm[1] : r[cm], line = lm ? Number(lm[2]) : undefined;
      const unavailable = cb >= 0 && /not observed|n\/a|unavailable|none|^[—–-]$/i.test(r[cb] ?? "") ? r[cb] : undefined;
      for (const part of (r[co] ?? "").split(/\s+\/\s+/)) {
        const m = /^(.+?)\s+(\d*[.,]\d+|\d+(?:[.,]\d+)?\s?%)$/.exec(part.trim());
        if (!m) continue;
        if (e.prices.some((p) => mkey(p.market) === mkey(market) && mkey(p.outcome) === mkey(m[1]) && p.line === line)) continue;
        e.prices.push({ market, line, outcome: m[1], probability: probOf(m[2])?.p, book: unavailable ? undefined : r[cb], decimal: unavailable ? undefined : numOf(r[cb]), implied: ci >= 0 ? pctOf(r[ci]) : undefined, ev: cx >= 0 ? pctOf(r[cx]) : undefined, prop: false, unavailable });
      }
    }
  }
  // V16.1: report-wide facts. Sources listed once for the whole report are matched to an event by a participant's
  // name in the link or its description; the rest apply to every event and are labelled report-wide.
  const docSources: Link[] = [];
  { let inSrc = false; for (const l of prose.slice(starts.length ? starts[starts.length - 1] + events[events.length - 1].md.split("\n").length : 0)) {
    const tl = l.trim();
    if (/^##\s/.test(tl)) { inSrc = SOURCES_LABEL.test(tl.replace(/^#+\s*/, "")); continue; }
    if (!inSrc || !/^[-*]\s+/.test(tl)) continue;
    const item = tl.replace(/^[-*]\s+/, "");
    const md = linksOf(item);
    if (md.length) { docSources.push(...md); continue; }
    const m = /^<?(https?:\/\/[^\s>]+)>?\s*(?:[—–-]\s*(.*?))?(?:\s*[—–-]\s*accessed\s+(\S+))?$/i.exec(item);
    if (m) docSources.push({ url: m[1], label: m[2]?.trim() || host(m[1]), at: m[3] });
  } }
  const squash = (s: string) => norm(s).replace(/\s+/g, "");
  for (const e of events) {
    const own = docSources.filter((s) => e.sides.some((p) => { const toks = norm(p).split(" ").filter((x) => x.length > 1); return toks.length > 0 && toks.every((tk) => squash(s.url + " " + s.label).includes(tk)); }));
    for (const s of own) if (!e.sources.some((x) => x.url === s.url)) e.sources.push({ ...s, scope: "event" });
  }
  const anyOwn = (s: Link) => events.some((e) => e.sources.some((x) => x.url === s.url && x.scope === "event"));
  const reportWide = docSources.filter((s) => !anyOwn(s)).map((s) => ({ ...s, scope: "report" as const }));
  const gaps = prose.map((l) => l.trim()).filter((l) => /^[-*]?\s*\*\*(did not run|not checked|not run|gaps?)\b[^*]*\*\*/i.test(l)).map((l) => plain(l.replace(/^[-*]\s+/, "")));
  const combinedLine = prose.map((l) => l.trim()).find((l) => /^\*\*combined probability/i.test(l));
  // Facts the customer's own order states (ESPN id, league, start) fill what a heading leaves out.
  for (const e of events) {
    const candidates = known.filter(x => {
      if (e.start && x.start && Date.parse(e.start) !== Date.parse(x.start) && e.start !== x.start) return false;
      if (!e.espnId) return sameFullEvent(e.label, x.label);
      if (x.espnId !== e.espnId) return false;
      if (!e.eventId || !x.path) return true;
      const rawPathId = `${x.path}:${x.path.startsWith("research/") ? "research" : "espn"}:${x.espnId}`;
      return e.eventId.toLowerCase() === rawPathId.toLowerCase() || prefixFits(e.eventId, x.path, e.sport);
    });
    const k = candidates.length === 1 ? candidates[0] : undefined;
    if (k) { e.espnId ??= k.espnId; e.league ??= k.league; e.start ??= k.start; }
    if (!e.league && e.sport) e.league = e.sport.charAt(0).toUpperCase() + e.sport.slice(1);
  }
  const problems: string[] = [];
  if (!events.length && text.trim()) problems.push("No event sections could be recognised in this report.");
  // V21.1: the Swarm's declared primary and alternatives, read from the verified Markdown exactly as stated.
  for (const e of events) {
    const c = mdCanon(e);
    if (!c) continue;
    e.canon = c;
    if (c.gap) { problems.push(`Event ${e.n} (${e.label}): ${c.gap}`); continue; }
    // A canonical Markdown forecast and its uniquely matching price observation
    // must share an identity for quote freshness and combined-odds checks.
    for (const pick of c.picks) {
      const quotes = e.prices.filter(row => pick.decimal !== undefined && row.decimal === pick.decimal && row.book === pick.book && row.at === pick.at && row.url === pick.url
        && sameForecastMarket(row.market, pick.market) && forecastName(row.outcome) === forecastName(pick.selection)
        && forecastLine(row.market, row.outcome, row.line) === forecastLine(pick.market, pick.selection, pick.line)
        && (!row.period || !pick.period || forecastPeriod(row.period) === forecastPeriod(pick.period)));
      if (quotes.length === 1) quotes[0].key = pick.key;
    }
    const p0 = c.picks[0];
    if (p0?.rank === 1) e.primary = { selection: p0.selection, market: p0.market, line: p0.line, period: p0.period, unit: p0.unit, key: p0.key, probability: p0.p, range: p0.range, confidence: p0.confidence, evidence: p0.evidence };
  }
  for (const e of events) {
    if (!e.primary && !e.canon) problems.push(`Event ${e.n} (${e.label}): no primary prediction is stated.`);
    else if (e.primary && e.primary.probability === undefined) problems.push(`Event ${e.n} (${e.label}): the primary prediction states no readable probability.`);
  }
  for (const e of events) {
    // V18.1: a stated probability that disagrees with the same selection's row in the odds table is flagged, never merged.
    const row = e.primary?.probability !== undefined ? e.prices.find((p) => p.probability !== undefined && isPrimaryPrice(e, p)) : undefined;
    if (row && Math.abs(row.probability! - e.primary!.probability!) > 0.005) problems.push(`Event ${e.n} (${e.label}): the stated probability ${Math.round(e.primary!.probability! * 1000) / 10}% for “${e.primary!.selection}” differs from the odds table's ${Math.round(row.probability! * 1000) / 10}%.`);
  }
  if (known.length && events.length && events.length < known.length) problems.push(`The order lists ${known.length} events; the report covers ${events.length}.`);
  return { title, prepared: prepared ?? /Created\s+(\d{4}-\d{2}-\d{2}T[0-9:]+Z?)/.exec(text)?.[1], intro, cutoff, tail: tailLines.join("\n").trim(), events, disclaimer: disclaimer?.trim(), structured: false,
    uncalibrated: /\buncalibrated\b|non calibr|no calibrad|não calibrad|не откалибр|未校准|未較正|ไม่ได้ปรับเทียบ|अंशांकित नहीं/i.test(text) || undefined,
    gaps: gaps.length ? gaps : undefined, sources: reportWide.length ? reportWide : undefined, combined: combinedLine ? plain(combinedLine) : undefined, problems: problems.length ? problems : undefined };
}

/** V21.1: a Markdown Verdict cell's declared role: "BEST PICK #1" / "Primary" is 1, "Alternative #n" is n. */
export function roleOf(cell?: string): number | undefined {
  const v = (cell ?? "").replace(/\*\*/g, "").trim();
  if (/^(best pick\s*#?\s*1|primary)\b/i.test(v)) return 1;
  const a = /^alternative\s*#?\s*(\d)\b/i.exec(v);
  return a ? Number(a[1]) : undefined;
}
const pctNum = (s?: string) => { if (!s) return undefined; const x = Number(s.replace("\u2212", "-").replace(/^\+/, "")); return Number.isFinite(x) ? x / 100 : undefined; };
/** V21.1: a stated decimal that refines a rounded table decimal ("1.740741" for "1.7407"); otherwise the table's figure stays. */
const refine = (table: number | undefined, stated: number | undefined) => (table !== undefined && stated !== undefined && Math.abs(table - stated) < 0.00051 ? stated : table ?? stated);

/** Some Swarm reports put the model estimate in labelled prose and use the table for bookmaker prices only. */
function proseForecasts(e: Pick<DocEvent, "md" | "prices">): Canon | undefined {
  const fields = e.md.split(/\r?\n/).map((line) => plain(line.trim().replace(/^[-*]\s+/, "")).trim());
  const field = (label: string) => {
    const pattern = new RegExp(`^(?:${label})\\s*(?:[:\\u2013\\u2014-]\\s*(.*)|$)$`, "i");
    const index = fields.findIndex((line) => pattern.test(line));
    return index < 0 ? undefined : pattern.exec(fields[index])?.[1]?.trim() || fields.slice(index + 1).find(Boolean);
  };
  const primaryText = field("Primary (?:prediction|forecast)|Prévision principale|Pronostic principal");
  const declared = /^BEST PICK\s*#?1[.:]?\s*Market:\s*(.+?)\.\s*Selection:\s*(.+?)\.(?=\s*(?:Line:|Period:|$))(?:\s*Line:\s*(.+?)(?:\.(?=\s*(?:Period:|$))|$))?(?:\s*Period:\s*(.+))?$/i.exec(primaryText ?? "");
  const pickFields = declared ?? /^BEST PICK\s*#?1:\s*([^,]+),\s*([^,]+),\s*line:\s*([^,]+),\s*period:\s*(.+?)\.?$/i.exec(primaryText ?? "");
  const french = frenchPrimary(primaryText ?? "");
  if (!pickFields && !french) return undefined;
  const verdict = field("(?:Wagering )?Verdict"), tier = field("Tier");
  const confidence = field("Confidence"), risk = /\b(?:event )?risk:\s*([a-z]+)/i.exec(confidence ?? "")?.[1]
    ?? /\b(?:risque global|overall risk|risk global)\s*:?\s*(HIGH|MEDIUM|LOW)\b/i.exec(field("Risks|Risques") ?? "")?.[1];
  const estimate = (value?: string) => {
    if (!value || !/^\d/.test(value)) return undefined;
    return probOf(value.replace(/\(judgmental interval\s+/i, "(interval "));
  };
  const signedName = (label: string) => norm(label.replace(/([+\u2212-])(?=\d)/g, (sign) => sign === "+" ? " plus " : " minus "));
  const scope = (period: string) => forecastPeriod(period);
  const make = (rank: number, market: string, selection: string, line?: number, period?: string, model?: ReturnType<typeof probOf>, namedQuote?: { book: string; decimal: number }): CanonPick | undefined => {
    const matches = e.prices.filter((row) => sameForecastMarket(row.market, market) && signedName(row.outcome) === signedName(selection)
      && (!namedQuote || (norm(row.book ?? "") === norm(namedQuote.book) && row.decimal !== undefined && Math.abs(row.decimal - namedQuote.decimal) < 0.00051))
      && (line === undefined || forecastLine(row.market, row.outcome, row.line) === forecastLine(market, selection, line)));
    const valid = matches.filter((row) => period && row.period && scope(row.period) === scope(period));
    const row = valid.length === 1 ? valid[0] : !valid.length && matches.length === 1 && (!period || !matches[0].period) ? matches[0] : undefined;
    const p = model?.p ?? row?.probability;
    if (p === undefined || p <= 0 || p >= 1) return undefined;
    const quote = row && row.book && isStamp(row.at) && row.decimal && row.decimal > 1 ? row : undefined;
    const settleMissing = row?.settleMissing || (row?.settle && !validSettlement(row.settle, p));
    const ev = quote && !settleMissing ? quote.ev ?? (!pushCapable(quote) ? pctNum(/\bEV\s*([+\u2212-]?\d+(?:\.\d+)?)\s*%/i.exec(quote.why ?? "")?.[1]) : undefined) : undefined;
    const pickConfidence = rank === 1 ? confidence?.split(/[.;]/)[0] : row?.confidence;
    const confidenceConflict = rank === 1 && pickConfidence && row?.confidence && confLevel(pickConfidence) !== confLevel(row.confidence)
      ? { forecast: pickConfidence, market: row.confidence } : undefined;
    return { rank, key: `prose:${signedName(market)}|${line ?? row?.line ?? ""}|${norm(period ?? row?.period ?? "")}/${signedName(selection)}`, market, selection, line: line ?? row?.line,
      period: period ?? row?.period, rule: row?.rule, unit: row?.unit, p, range: model?.range ?? row?.range,
      decimal: quote?.decimal, book: quote?.book, at: quote?.at, url: quote?.url, implied: quote?.implied ?? (quote?.decimal ? 1 / quote.decimal : undefined), ev, evStated: ev !== undefined,
      settle: row?.settle, settleMissing,
      confidence: pickConfidence, confidenceConflict, tier: rank === 1 ? tier : row?.mverdict === "no-pick" ? "NO BET" : undefined,
      why: rank === 1 ? field("Why|Reasoning|Rationale") : row?.why };
  };
  const named = french ?? { market: pickFields![1].trim(), selection: pickFields![2].trim(), line: lineOf(pickFields![3]), period: pickFields![4]?.replace(/\.$/, "") };
  const price = french && /\.\s+C[oô]te\s+(.+?)\s+(\d+[.,]\d+)\s*\(/i.exec(primaryText ?? "");
  const quote = price ? { book: price[1].trim(), decimal: Number(price[2].replace(",", ".")) } : undefined;
  const primary = make(1, named.market, named.selection, named.line, named.period, estimate(field("Probability|Probabilité")), quote);
  if (!primary) return undefined;
  const picks = [primary];
  const single = /^(.+?)\s+\(([^()]+?)\s+(\d+[.,]\d+)\)\s*[\u2013\u2014-]\s*p\s*=?\s*(\d[^;]*)/i.exec(field("Alternative") ?? "");
  if (single && signedName(single[1]) !== signedName(primary.selection)) {
    const selection = single[1].trim();
    const stated = { book: single[2].trim(), decimal: Number(single[3].replace(",", ".")) };
    const rows = e.prices.filter(row => signedName(row.outcome) === signedName(selection)
      && norm(row.book ?? "") === norm(stated.book) && row.decimal !== undefined && Math.abs(row.decimal - stated.decimal) < 0.00051);
    const row = rows.length === 1 ? rows[0] : undefined;
    const model = estimate(single[4]);
    if (model && model.p > 0 && model.p < 1) {
      const pick = row && make(2, row.market, selection, row.line, row.period, model, stated);
      picks.push(pick ?? { rank: 2, key: "prose:alternative/" + signedName(selection), market: "", selection, p: model.p, range: model.range, evStated: false });
    }
  }
  const grouped = field("Alternatives\\s*\\([^)]*\\)") ?? "";
  for (const alt of grouped.matchAll(/\(([12])\)\s*([^:\r\n]+):\s*p\s*=?\s*(\d+(?:\.\d+)?%?)/gi)) {
    const model = estimate(alt[3]);
    const selection = alt[2].trim();
    const matches = e.prices.filter((row) => signedName(row.outcome) === signedName(selection) && row.probability !== undefined && model && Math.abs(row.probability - model.p) <= 0.00051);
    if (matches.length !== 1) continue;
    const row = matches[0];
    const candidate = make(Number(alt[1]) + 1, row.market, selection, row.line, row.period, model);
    if (candidate && !picks.some((pick) => pick.key === candidate.key)) picks.push(candidate);
  }
  for (const n of [1, 2]) {
    const alt = /^([^,;]+),\s*([^,;]+)[,;]\s*(.*)$/i.exec(field(`Alternative\\s*#${n}`) ?? "");
    if (!alt) continue;
    const p = /\bp\s*=\s*(\d[^;]*)/i.exec(alt[3]);
    const candidate = make(n + 1, alt[2].trim(), alt[1].trim(), undefined, undefined, estimate(p?.[1]));
    if (candidate && !picks.some((pick) => pick.key === candidate.key)) picks.push(candidate);
  }
  return { picks, source: "markdown", eventVerdict: verdict ?? tier, overallRisk: risk };
}
// Signed handicaps and settlement periods identify different bets even when the team is the same.
const forecastName = (s: string) => norm(s.replace(/([+\u2212-])(?=\d)/g, sign => sign === "+" ? " plus " : " minus "));
// The delivered NHL Markdown defines W/L as normal completion with exceptional
// voids excluded; JSON spells that same binary rule out. Other clauses, absent
// rules and push/half settlements stay distinct. Period and line match separately.
const forecastSettlement = (s: string) => {
  const value = forecastName(s);
  return ["w l", "win loss", "win loss normal completion no push or halves"].includes(value) ? "win loss" : value;
};
const forecastPeriod = (s: string) => {
  const value = norm(s);
  if (/^(?:ft|full time(?: 90 min (?:and )?stoppage(?: time)?)?|temps reglementaire(?: 90 min arrets)?|90 arrets|regulation 90 min stoppage time)$/.test(value)) return "regulation";
  return value.replace(/^full game (?:incl|including) (?:ot|overtime) (?:and )?(?:so|shootout)$/, "full game including overtime and shootout");
};
// Handicap tables may put the favourite's line in the market name while naming
// the selected underdog explicitly. Only the exact selected side supplies its sign.
const forecastLine = (market: string, selection: string, line?: number) => {
  const side = /handicap|spread|puck line|run line/i.test(market) && /\s([+\u2212-]\d+(?:[.,]\d+)?)$/.exec(selection);
  const value = side ? Number(side[1].replace("\u2212", "-").replace(",", ".")) : undefined;
  return value !== undefined && (line === undefined || Math.abs(value) === Math.abs(line)) ? value : line;
};
const sameForecastMarket = (a: string, b: string) => {
  if (forecastName(a) === forecastName(b)) return true;
  // Changing the named favourite does not change the market, but a period,
  // handicap kind or a different absolute line does. The selection is checked separately.
  const qualified = (label: string) => familyOf(label).endsWith(":period")
    || /\b(?:q[1-4]|[1-4]q|h[12]|[12]h|p[1-3]|[1-3]p|ot|overtime|extra time|mi temps|halbzeit|asian|european|three way|3 way|corners?|cards?|shots?)\b/.test(norm(label));
  if (qualified(a) || qualified(b)) return false;
  const handicap = /^(?:Handicap(?: \(spread\))?|Spread)\s+(?:.+\s+)?([+\u2212-]\d+(?:[.,]\d+)?)$/i;
  const x = handicap.exec(a), y = handicap.exec(b);
  return !!x && !!y && x[1].replace("\u2212", "-").replace(",", ".") === y[1].replace("\u2212", "-").replace(",", ".");
};

function namedForecast(head: string): NamedForecast {
  const qualified = /^([^,;]+),\s*(.+?)[,;]\s*line\s*:?\s*(none|n\/a|[+\u2212-]?\d+(?:\.\d+)?)[,;]\s*(?:period\s*:\s*)?([^,;]+)$/i.exec(head);
  if (qualified) {
    const [, market, selection, line, period] = qualified;
    return { market: market.trim(), selection: selection.trim(), line: /^(none|n\/a)$/i.test(line) ? null : Number(line.replace("\u2212", "-")), period: period.trim() };
  }
  const [label] = head.split(";");
  const comma = label.indexOf(",");
  return comma < 0 ? { selection: label.trim() } : { market: label.slice(0, comma).trim(), selection: label.slice(comma + 1).trim() };
}

function matchesForecast(decl: NamedForecast, row: Price) {
  return forecastName(decl.selection) === forecastName(row.outcome)
    && (!decl.market || norm(decl.market) === norm(row.market))
    && (decl.line === undefined || (decl.line ?? undefined) === row.line)
    && (!decl.period || (!!row.period && forecastPeriod(decl.period) === forecastPeriod(row.period)));
}

/**
 * V21.1: the Swarm's ORIGINAL forecasts from a verified Markdown report: the "**Primary prediction** — **BEST PICK #1:
 * Market, Selection; …**" line resolved to the one outcome-table row declared "BEST PICK #1" for that market and
 * selection, the "Alternative #n" rows (with the "- **Alternative #n: …**" lines' exact figures), the event "**Verdict**"
 * and the stated confidence and overall risk. Nothing is scored or substituted: a declared primary that cannot be matched
 * to exactly one row is a recovery gap. Undefined when the section declares no primary in this form (legacy reports).
 */
// Forecast-only prose can arrive before the JSON. Require agreement with one
// same-event table row. Never infer a price, recommendation or missing side.
function tableForecast(e: Pick<DocEvent,"md">): Canon | undefined {
  // Ignore declarations in fenced examples; accept harmless Markdown formatting
  // and numerically identical percentages without weakening outcome matching.
  const lines: string[] = [];
  let fence: string | undefined;
  for (const line of e.md.split(/\r?\n/)) {
    const marker = /^\s*(\x60{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length && /^\s*(?:\x60{3,}|~{3,})\s*$/.test(line)) fence = undefined;
      continue;
    }
    if (!fence) lines.push(line);
  }
  const headers = lines.filter(line => /^\s*\S[^\n]*\|\s*verdict\s+\*\*forecast-only\*\*\s*\|\s*overall risk\b/i.test(line));
  if (headers.length !== 1) return;
  const rows = researchTables({md:lines.join("\n")}).filter(t => t.head.slice(0,4).join("|").toLowerCase()==="market|outcome|p|interval").flatMap(t=>t.rows);
  const picks: CanonPick[] = [];
  const percent = (value: string) => /^\d+(?:\.\d+)?\s*%$/.test(value.trim()) ? Number(value.trim().replace(/\s*%$/, ""))/100 : NaN;
  for (const [index, tag] of ["BEST PICK #1", "Alternative"].entries()) {
    const prefix = new RegExp("^\\s*(?:[-*]\\s+)?\\*\\*" + tag + ":?\\*\\*\\s*:?\\s*", "i");
    const declared = lines.filter(line => prefix.test(line));
    if (declared.length !== 1) break;
    const match = /^(.+),\s*p\s*=?\s*(\d+(?:\.\d+)?\s*%),\s*tier\s+forecast-only\.\s+(.+)$/i.exec(declared[0].replace(prefix,""));
    if (!match) break;
    const found = rows.filter(([market, selection]) => market && selection && selection+" ("+market+")" === plain(match[1]));
    if (found.length !== 1) break;
    const [market, selection, percentage, bounds] = found[0];
    const p = percent(match[2]);
    const range = /^(\d+(?:\.\d+)?\s*%)\s*(?:to|–|—|-)\s*(\d+(?:\.\d+)?\s*%)$/i.exec(bounds ?? "");
    const low = range ? percent(range[1]) : NaN, high = range ? percent(range[2]) : NaN;
    if (percent(percentage ?? "") !== p || !(0 < p && p < 1 && 0 <= low && low <= p && p <= high && high <= 1)) break;
    const key = "md:"+market+"/"+selection;
    if (picks.some(x=>x.key===key)) break;
    picks.push({rank:index+1,key,market,selection,p,range:[low,high],evStated:false,tier:"forecast-only",why:match[3]});
  }
  if (picks.length) return {source:"markdown",picks,eventVerdict:"forecast-only",overallRisk:/overall risk \*\*(high|medium|low)\*\*/i.exec(headers[0])?.[1]};
}

export function mdCanon(e: Pick<DocEvent, "md" | "prices">): Canon | undefined {
  const md = e.md;
  const prose = proseForecasts(e);
  if (prose) return prose;
  const pl = /\*\*(?:primary (?:prediction|forecast))\*\*\s*[—–:-]\s*\*\*(?:BEST PICK\s*#?1\s*:\s*)?([^*]+?)\*\*/i.exec(md);
  const listed = /^\*\*Primary (?:prediction|forecast)\*\*\s*[:\u2013\u2014-]\s*\*\*BEST PICK\s*#?1:\*\*\s*([^;\r\n]+);\s*([^;\r\n]+);\s*line\s+([^;\r\n]+);/im.exec(md);
  const roles = e.prices.filter((p) => p.vrank !== undefined);
  if (!pl && !listed && !roles.length) return tableForecast(e);
  const verdictM = /\*\*Verdict\*\*\s*[—–:-]\s*(?:event\s*\d+\s*:\s*)?\*\*([^*]+?)\*\*\s*,?\s*([^;.]*)/i.exec(md);
  const eventVerdict = verdictM?.[1].trim();
  const tierAfter = verdictM?.[2]?.trim() || undefined;
  const overallRisk = /\*\*Overall risk\*\*\s*[—–:-]\s*([^*\n]+?)\.?\s*(?:\*\*|$)/im.exec(md)?.[1].trim();
  const confStated = /\*\*Confidence\*\*\s*[—–:-]\s*([A-Za-z–-]+)/.exec(md)?.[1];
  const head = pl?.[1].trim().replace(/\.$/, "");
  const declaration = head ? namedForecast(head) : undefined;
  const same = (a?: string, b?: string) => !!a && !!b && norm(a) === norm(b);
  const keyOf = (p: Price) => `md:${norm(p.market)}|${p.line ?? ""}|${norm(p.period ?? "")}/${forecastName(p.outcome)}`;
  const whyOf = (p: Price) => p.why?.replace(/^EV\s*[+\-−]?\d+(?:\.\d+)?%\.?\s*/i, "").trim() || undefined;
  const evOfRow = (p: Price) => pctNum(/^EV\s*([+\-−]?\d+(?:\.\d+)?)%/i.exec(p.why ?? "")?.[1]);
  const pick = (rank: number, p: Price, stated: { decimal?: number; ev?: number; tier?: string; confidence?: string; why?: string }): CanonPick => {
    const decimal = refine(typeof p.decimal === "number" && p.decimal > 1 ? p.decimal : undefined, stated.decimal);
    const settleMissing = p.settleMissing || (p.settle && !validSettlement(p.settle, p.probability));
    const ev = settleMissing ? undefined : p.settle && decimal !== undefined ? settleEv(p.settle, decimal)
      : pushCapable(p) ? undefined : stated.ev ?? p.ev ?? evOfRow(p);
    return { rank, key: keyOf(p), market: p.market, selection: p.outcome, line: p.line, unit: p.unit, period: p.period, rule: p.rule, p: p.probability!, range: p.range,
      decimal, book: decimal !== undefined ? p.book : undefined, at: decimal !== undefined ? p.at : undefined, url: decimal !== undefined ? p.url : undefined,
      implied: decimal !== undefined ? 1 / decimal : undefined, ev: decimal !== undefined ? ev : undefined, evStated: decimal !== undefined && ev !== undefined,
      settle: p.settle, settleMissing: settleMissing || (decimal !== undefined && !p.settle && pushCapable(p)),
      confidence: stated.confidence ?? p.confidence, evidence: p.evidence, tier: stated.tier, why: stated.why ?? whyOf(p) };
  };
  const base = { eventVerdict, overallRisk, source: "markdown" as const };
  if (listed) {
    const match = (market: string, selection: string, line?: string) => {
      const rows = e.prices.filter((p) => same(p.market, market) && same(p.outcome, selection)
        && Number.isFinite(p.probability) && p.probability! > 0 && p.probability! < 1
        && (!line || lineOf(line.trim()) === p.line));
      return rows.length === 1 ? rows[0] : undefined;
    };
    const row = match(listed[1], listed[2], listed[3]);
    if (!row) return { ...base, picks: [], gap: "The declared primary forecast could not be matched to exactly one outcome." };
    const make = (rank: number, price: Price) => {
      const quoted = price.book?.trim() && price.url && isStamp(price.at);
      const forecast = pick(rank, quoted ? price : { ...price, decimal: undefined }, {
        tier: price.mverdict === "no-pick" ? "no-bet" : undefined,
      });
      return { ...forecast, ev: quoted ? price.ev : undefined, settle: price.settle };
    };
    const picks = [make(1, row)];
    for (const alt of md.matchAll(/^\*\*Alternative\s*#([12])\*\*\s*[:\u2013\u2014-]\s*([^,\r\n]+),\s*([^,;\r\n]+)[,;]/gim)) {
      const alternative = match(alt[3], alt[2]);
      if (alternative && !picks.some((p) => p.key === keyOf(alternative))) picks.push(make(Number(alt[1]) + 1, alternative));
    }
    return { ...base, eventVerdict: eventVerdict ?? (row.mverdict === "no-pick" ? "NO BET" : undefined), picks };
  }
  // The primary: the row declared BEST PICK #1 that names the stated market and selection (or the only declared row).
  const declared1 = roles.filter((p) => p.vrank === 1 && p.probability !== undefined);
  const candidates = roles.length ? declared1 : e.prices.filter(p => p.probability !== undefined);
  const byName = declaration ? candidates.filter(p => matchesForecast(declaration, p)) : declared1;
  const uniq = [...new Map(byName.map((p) => [keyOf(p), p])).values()];
  if (uniq.length !== 1) return { ...base, picks: [], unmatched: declaration, gap: `the declared primary forecast${head ? ` “${head}”` : ""} could not be matched to exactly one outcome in the verified report, so no forecast is shown in its place; check the original research.` };
  const row1 = uniq[0];
  const probLine = /\*\*Probability\*\*\s*[—–:-]\s*([^\n]+)/i.exec(md)?.[1] ?? "";
  const p1 = pick(1, row1, {
    decimal: Number(/decimal\s*\*{0,2}(\d+\.\d+)\*{0,2}/i.exec(probLine)?.[1]) || undefined,
    ev: pctNum(/central EV\s*\*{0,2}([+\-−]?\d+(?:\.\d+)?)%/i.exec(probLine)?.[1]),
    tier: tierAfter && /high prob|best value|best available|forecast[ -]only|no bet/i.test(tierAfter) ? tierAfter : undefined,
    confidence: confStated,
  });
  const picks: CanonPick[] = [p1];
  for (const n of [2, 3]) {
    const line = new RegExp(`^[-*]\\s+\\*\\*Alternative\\s*#${n}\\s*:\\s*([^*]+?)\\*\\*\\.?\\s*(.*)$`, "im").exec(md);
    const sel = line ? line[1].split(/\s+[—–]\s+/)[0].trim() : undefined;
    const rows = [...new Map(roles.filter((p) => p.vrank === n && p.probability !== undefined && (!sel || same(p.outcome, sel))).map((p) => [keyOf(p), p])).values()];
    if (rows.length !== 1) continue;
    const rest = line?.[2] ?? "";
    picks.push(pick(n, rows[0], { decimal: Number(/decimal\s+(\d+\.\d+)/i.exec(rest)?.[1]) || undefined, ev: pctNum(/\bEV\s*([+\-−]?\d+(?:\.\d+)?)%/.exec(rest)?.[1]),
      tier: /tier\s+([A-Z][A-Z ]+?)(?:\.|,|$)/.exec(rest)?.[1].trim(), confidence: /confidence\s+([A-Z]+)/.exec(rest)?.[1] }));
  }
  return { ...base, picks };
}

/** "Lisa Pigato vs Anna-Lena Friedsam: ESPN event tennis:espn:186853, start …" → "Lisa Pigato vs Anna-Lena Friedsam". */
export function eventLabel(heading: string) {
  return heading.replace(/^#+\s+/, "").replace(/^(?:event\s+\d+\s*:\s*|\d+[.)]\s+)/i, "").replace(/\s*[:—–]\s*(ESPN|research|event|start|id)\b.*$/i, "").replace(/\s*\((?:\d{1,2}:\d{2}|ESPN[^)]*)\)\s*$/i, "").trim();
}
/** A stated probability: "0.66", "66%", "66,0 %", optionally with "[0.56, 0.76]", "(interval 0.56 to 0.76)" or "(56%–76%)". */
export function probOf(s?: string): { p: number; range?: [number, number] } | undefined {
  if (!s) return undefined;
  const one = (x: string) => { const t = x.trim().replace(",", "."); if (/%$/.test(t)) return p100(t.replace(/\s?%$/, "")); const v = Number(t); return Number.isFinite(v) && v >= 0 && v <= 1 ? v : undefined; };
  const m = /(\d*[.,]?\d+\s?%?)(?:\s*(?:\[|\()\s*(?:interval(?:le)?|range)?\s*(\d*[.,]?\d+\s?%?)\s*(?:,|to|–|-|…)\s*(\d*[.,]?\d+\s?%?)\s*(?:\]|\)))?/i.exec(s);
  if (!m) return undefined;
  const p = one(m[1]);
  if (p === undefined) return undefined;
  const a = m[2] ? one(m[2]) : undefined, b = m[3] ? one(m[3]) : undefined;
  return { p, range: a !== undefined && b !== undefined && a <= b ? [a, b] : undefined };
}
/** Some French reports quote the handicap from the market's perspective, then name the selected side explicitly. */
function frenchPrimary(text: string) {
  const fields = /^BEST PICK\s*#?1\s*[:.\u2013\u2014-]\s*marché\s+(.+?)[,;]\s*sélection\s+(.+?)[,;]\s*ligne\s+(.+?)[,;]\s*période\s+(.+?)(?:\.\s+(?:Cote|Côte)\b|\.?$)/i.exec(plain(text));
  if (!fields) return undefined;
  const [, market, selection, statedLine, period] = fields;
  const sideLine = /handicap|spread/i.test(market) && /\s([+\u2212-]\d+(?:[.,]\d+)?)$/.exec(selection);
  const line = lineOf((sideLine ? sideLine[1] : statedLine).replace(",", ".").replace("\u2212", "-"));
  return { market, selection, line, period };
}
/** "market *Match winner*, selection **Lisa Pigato**, line none, period full match. It wins if …" */
function primaryOfList(s: string): Primary | undefined {
  const french = frenchPrimary(s);
  if (french) return french;
  const sel = /selection\s+\*\*([^*]+)\*\*|selection\s+([^,;]+)/i.exec(s);
  if (!sel) return undefined;
  const after = s.slice(sel.index);
  const market = /market\s+\*?([^*,;]+?)\*?\s*[,;]/i.exec(s)?.[1]?.trim();
  const lineT = /\bline\s+([^,;.]+(?:\.\d+)?)/i.exec(after)?.[1]?.trim();
  const period = /\bperiod\s+([^,;.]+)/i.exec(after)?.[1]?.trim();
  const settle = /((?:It|This) wins if[^]*?)(?:$)/i.exec(s)?.[1]?.trim();
  const ln = lineT && !/^(none|n\/a|—|-)$/i.test(lineT) ? lineOf(lineT.replace(/[^\d.+-]/g, "")) : undefined;
  return { selection: (sel[1] ?? sel[2]).trim(), market, line: ln, lineText: lineT && !/^(none|n\/a)$/i.test(lineT) ? lineT : undefined, period, settlement: settle ? plain(settle) : undefined };
}
const WHY_LABEL = /^(why|reason(ing)?|rationale|pourquoi|por qué|porque|perché|почему|なぜ|理由|为什么|原因|ทำไม|क्यों|कारण)\b/i;
const GROUP = { facts: /^(facts?|key facts|evidence|faits|hechos|fatos|fatti|факты|事実|事实|ข้อเท็จจริง|तथ्य)\b/i, against: /^(counter|evidence against|advocate|contre|en contra|contra|contro|против|反対|反方|ฝ่ายค้าน|विपक्ष)/i, risks: /^(risks?|gaps?|data gaps|uncertaint|risques|riesgos|riscos|rischi|риски|リスク|风险|ความเสี่ยง|जोखिम)/i };

function parseSection(sec: string[], n: number): DocEvent {
  const md = sec.join("\n");
  const head = sec[0].replace(/^#+\s+/, "").replace(/^\d+[.)]\s+/, "").trim();
  const label = eventLabel(sec[0]);
  // V16.1: a stable id and start stated in the heading ("ESPN event tennis:espn:186853, start 2026-11-30T13:30:00.000Z").
  // Keep a delivered provider path whole. Reading only `nhl:espn:...` from
  // `hockey/nhl:espn:...` loses the identity that must be checked against the order.
  const idM = /\b([a-z][a-z0-9.-]*(?:\/[a-z0-9.-]+)?):(?:espn:(\d+)|research:(r-[a-f0-9]{64}))\b/i.exec(head);
  const headStart = /\bstart\s+(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z)/i.exec(head)?.[1];
  const sched = sec.map(plain).find((l) => SCHED.test(l.trim()));
  const espnLine = sec.slice(0, 8).find((l) => /ESPN\s+(?:id\s+)?\d{5,}/i.test(l));
  const espnId = idM?.[2] ?? idM?.[3] ?? (espnLine ? /ESPN\s+(?:id\s+)?(\d{5,})/i.exec(espnLine)?.[1] : undefined);
  const start = sched ? /(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?(?:\s*UTC|Z)?)/.exec(sched)?.[1] : undefined;
  const league = /^\[([^\]]+)\]/.exec(label)?.[1] ?? (sched ? /\b(NHL|NBA|NFL|MLB|UFC|ATP|WTA|MLS|EPL|IPL)\b/.exec(sched)?.[1] : undefined);
  const e: DocEvent = { n, label: label.replace(/^\[[^\]]+\]\s*/, ""), sides: [], league, start: headStart ?? start?.replace(" UTC", "Z").replace(" ", "T"), espnId, eventId: idM?.[0], sport: idM?.[1].toLowerCase(), ...(idM?.[3] ? { sourceKind: "research" as const } : {}), verdict: "unknown", findings: [], notes: [], prices: [], sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md };
  e.sides = splitSides(e.label);
  let inDetails = false, inSources = false, mcList = false, group: keyof typeof GROUP | "other" | null = null;
  for (let i = 1; i < sec.length; i++) {
    const l = sec[i], tl = l.trim();
    if (!tl) continue;
    // V16.1: "- **Label:** text" fields (primary prediction, probability, confidence, why, verdict, …).
    const lb = /^[-*]\s+\*\*([^*]+?)\*\*\s*:?\s*(.*)$/.exec(tl);
    if (lb && !group) {
      const name = lb[1].replace(/[.:]\s*$/, "").trim(), val = lb[2].trim();
      if (PRIMARY_LABEL.test(name)) { const p = primaryOfList(val); if (p) { e.primary = { ...e.primary, ...p, probability: e.primary?.probability ?? p.probability, range: e.primary?.range ?? p.range, confidence: e.primary?.confidence ?? p.confidence }; continue; } const pp = parsePrimary(`**${name}:** ${val}`); if (pp.primary) { e.primary = pp.primary; e.verdictText ??= pp.verdictText; if (pp.verdictText) e.verdict = verdictOf(pp.verdictText); e.explanation ??= pp.explanation; continue; } }
      if (/^probabilit|^probabilidad|^probabilità|^вероятност|^確率|^概率|^ความน่าจะเป็น|^संभावना/i.test(name)) {
        // V18.1: strip the stated selection first, so a line inside it ("Over 0.5") is never read as the probability.
        const pv = plain(val), sel0 = e.primary?.selection?.trim();
        // An unnamed estimate may contain several further numbers (interval, break-even, EV).
        // It belongs to an already declared selection and cannot supply a selection name.
        if (/^(?:[01]?[.,]\d+|\d+(?:[.,]\d+)?\s*%|[01])(?=\s*(?:[\(\[]|[,;:]|\.?$))/u.test(pv)) {
          const bare = probOf(pv);
          if (e.primary && bare) e.primary = { ...e.primary, probability: bare.p, range: bare.range };
          e.notes.push({ label: name, text: pv });
          continue;
        }
        const lead = sel0 && pv.toLowerCase().startsWith(sel0.toLowerCase()) && /^\s+\S/.test(pv.slice(sel0.length)) ? [pv, sel0] as unknown as RegExpExecArray : null;
        const m = lead ?? /^(.+?)\s+(\d*[.,]\d+|\d+(?:[.,]\d+)?\s?%)(?=\s*(?:\(|\[|,|;|\.?\s*$))/.exec(pv), pr = m ? probOf(lead ? pv.slice(sel0!.length) : pv.slice(m.index + m[1].length)) : undefined;
        // The probability is taken only for the stated primary selection; a probability for another side is never moved onto it.
        if (m && pr && (!e.primary || sameName(m[1], e.primary.selection))) { e.primary = { selection: e.primary?.selection ?? m[1].trim(), ...e.primary, probability: pr.p, range: pr.range }; }
        e.notes.push({ label: name, text: plain(val) }); continue;
      }
      if (new RegExp(`^${CONF_WORD}`, "i").test(name)) { const c = plain(val).split(/[.;]/)[0]; const ev = /evidence(?: quality)?:\s*([\w-]+)/i.exec(val)?.[1]; if (e.primary) { e.primary.confidence = confLevel(c); if (ev) e.primary.evidence = ev; } else e.notes.push({ label: name, text: plain(val) }); continue; }
      if (WHY_LABEL.test(name)) { e.explanation = plain(val); continue; }
      if (MARKETS_CHECKED.test(name)) { e.marketsChecked = [...(e.marketsChecked ?? []), ...checkItems(val)]; e.notes.push({ label: "Markets checked", text: plain(val) }); continue; }
      if (/^(best[ -]?bet\s+)?(tier|class)$/i.test(name)) { e.tier = tierWord(plain(val)); e.notes.push({ label: name, text: plain(val) }); continue; }
      if (/^(wagering )?verdict|^verdict|^veredicto|^verdetto|^вердикт|^判定|^结论|^คำตัดสิน|^निर्णय/i.test(name)) { e.verdictText = plain(val).replace(/\.$/, ""); e.verdict = verdictOf(e.verdictText); continue; }
      e.findings.push(plain(tl.replace(/^[-*]\s+/, ""))); continue;
    }
    // V16.1: "**Facts** (…):" / "**Risks and data gaps (labelled):**" followed by a list: the list belongs to that group.
    const gh = /^\*\*([^*]+?)\*\*\s*(\([^)]*\))?\s*:?\s*$/.exec(tl);
    if (gh && (sec[i + 1] ?? "").trim().match(/^[-*]\s+/) || (gh && !(sec[i + 1] ?? "").trim() && (sec[i + 2] ?? "").trim().match(/^[-*]\s+/))) {
      const name = gh![1].replace(/[.:]\s*$/, "").trim();
      if (MARKETS_CHECKED.test(name)) { e.marketsChecked = e.marketsChecked ?? []; mcList = true; continue; }
      group = GROUP.facts.test(name) ? "facts" : GROUP.against.test(name) ? "against" : GROUP.risks.test(name) ? "risks" : SOURCES_LABEL.test(name) ? null : "other";
      if (group === null) inSources = true;
      continue;
    }
    if (mcList && /^[-*]\s+/.test(tl)) { e.marketsChecked!.push(...checkItems(tl.replace(/^[-*]\s+/, ""))); continue; }
    mcList = false;
    if (group && /^[-*]\s+/.test(tl)) {
      const item = plain(tl.replace(/^[-*]\s+/, ""));
      if (group === "facts") { e.findings.push(item); e.topics.support.push(item); }
      else if (group === "against") e.topics.against.push(item);
      else if (group === "risks") e.topics.risks.push(item.replace(/^GAP\/RISK:\s*/i, ""));
      else e.findings.push(item);
      continue;
    }
    group = null;
    if (/^<details/i.test(tl)) { inDetails = true; continue; }
    if (/^<\/details>/i.test(tl)) { inDetails = false; continue; }
    if (/^\|/.test(tl) && i + 1 < sec.length && /^\|?\s*:?-{2,}/.test(sec[i + 1].trim())) { const t = tableAt(sec, i); e.prices.push(...pricesOf(t, inDetails || t.rows.some((r) => /assists|goals|points|shots|saves|rebounds|yards|strikeouts|hits|player/i.test(r[0] ?? "")) && inDetails)); i = t.end - 1; continue; }
    const bold = /^\*\*([^*]+?)\*\*\s*(?:[—–:-]\s*)?(.*)$/.exec(tl);
    if (bold && PRIMARY_LABEL.test(bold[1].trim())) { const p = parsePrimary(tl); e.primary = p.primary; e.verdictText = p.verdictText; e.verdict = verdictOf(p.verdictText); e.explanation = p.explanation; inSources = false; continue; }
    if (bold && WINNER_LABEL.test(bold[1].trim())) { const m = new RegExp(`^(.+?)\\s+${NUM}`).exec(plain(bold[2])); e.winner = { name: m ? m[1] : plain(bold[2]).split(/[.,]/)[0], probability: m ? p100(m[2]) : undefined, text: plain(bold[2]) }; continue; }
    if (bold && SOURCES_LABEL.test(bold[1].trim())) { inSources = true; continue; }
    if (/^#{3,}\s/.test(tl)) { inSources = SOURCES_LABEL.test(tl.replace(/^#+\s*/, "")); continue; }
    if (/^[-*]\s+/.test(tl)) {
      const item = tl.replace(/^[-*]\s+/, "");
      const links = linksOf(item);
      if (inSources || (links.length && plain(item).length < links.map((x) => x.label).join(" ").length + 40)) { e.sources.push(...links); continue; }
      e.findings.push(plain(item));
      continue;
    }
    if (bold && bold[2]) { e.notes.push({ label: bold[1].replace(/[.:]\s*$/, ""), text: plain(bold[2]) }); continue; }
    if (tl && !sched?.includes(tl) && !/^<\/?summary/i.test(tl) && !/^#\s/.test(tl)) {
      const links = linksOf(tl);
      if (links.length && plain(tl).replace(/\([^)]*\)/g, "").replace(/·/g, "").length <= links.map((x) => x.label).join("").length + 20) { links.forEach((x) => { if (!e.sources.some((s) => s.url === x.url)) e.sources.push(x); }); continue; }
      if (espnLine && tl === espnLine.trim()) continue;
      e.notes.push({ label: "", text: plain(tl) });
    }
  }
  const seen = new Set<string>(); e.sources = e.sources.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
  for (const s of [...e.findings, ...e.notes.filter((x) => !x.label || /context|news|injur|lineup|form|momentum|risk/i.test(x.label)).map((x) => x.text)].flatMap(sentences)) {
    if (TOPIC.injuries.test(s)) e.topics.injuries.push(s);
    if (TOPIC.momentum.test(s)) e.topics.momentum.push(s);
    if (TOPIC.risks.test(s)) e.topics.risks.push(s);
  }
  for (const x of e.notes) if (/risk|uncertain|risque|riesgo|risco|rischio|риск|リスク|风险|ความเสี่ยง|जोखिम/i.test(x.label)) e.topics.risks.push(x.text);
  return e;
}

/** Two names for the same side: equal, or one contains the other's last word ("Pridankina" in "Elena Pridankina"). */
const sameOpt = (a: string | undefined, b: string | undefined, k: (s: string) => string) => a === undefined || b === undefined || k(a) === k(b);
/** Winner-market names, with the localized labels the Swarm writes in reports (Vainqueur, Ganador, Vencedor, ...). */
const WIN = /^(moneyline|money line|match winner|winner|1x2|to win|vainqueur|vainqueur du match|ganador|ganador del partido|vencedor|vencedor da partida|vincitore|vincente|победитель|победитель матча|勝者|勝敗|获胜者|胜者|ผู้ชนะ|विजेता|मैच विजेता|winner \(moneyline\))$/i;
const specifiedPeriodKey = (s: string) => forecastPeriod(s).replace(/[^\p{L}\p{N}]+/gu, "").replace(/^(fullmatch|fullgame|match|game)$/, "full");
function samePick(a: Primary, b: Primary) {
  if (!sameName(a.selection, b.selection)) return false;
  const mk = (s: string) => (WIN.test(s.trim()) ? "winner" : s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}.+-]+/gu, ""));
  return (sameOpt(a.market, b.market, mk) || (!!a.market && !!b.market && sameForecastMarket(a.market, b.market)))
    && (a.line === undefined || b.line === undefined || forecastLine(a.market ?? "", a.selection, a.line) === forecastLine(b.market ?? "", b.selection, b.line))
    && sameOpt(a.unit, b.unit, (s) => s.toLowerCase()) && sameOpt(a.period, b.period, specifiedPeriodKey) && sameOpt(a.settlement, b.settlement, (s) => s.toLowerCase().trim());
}
/**
 * A verified NHL companion can abbreviate the winner market to just "(incl. OT/SO)".
 * Treat that as the structured winner ONLY when the same-event Markdown outcome table
 * independently identifies one exact market, period, team and rounded probability.
 * Never infer this from the team name alone, accept a different period, or change JSON.
 */
function sameStructuredPrimary(md: DocEvent, primary: Primary): boolean {
  const a = md.primary;
  if (!a) return false;
  if (samePick(a, primary)) return true;
  if (!a.market || !/^(?:incl|including) (?:ot|overtime) (?:and )?(?:so|shootout)$/.test(norm(a.market))
      || !primary.market || norm(primary.market) !== "winner including overtime and shootout"
      || !["moneyline", "winner"].includes(primary.kind ?? "")
      || !primary.period || forecastPeriod(primary.period) !== "full game including overtime and shootout"
      || (a.period && forecastPeriod(a.period) !== forecastPeriod(primary.period))
      || a.line !== undefined || primary.line !== undefined || (a.unit && a.unit !== primary.unit)
      || (a.settlement && a.settlement !== primary.settlement)
      || !a.selection || forecastName(a.selection) !== forecastName(primary.selection)
      || a.probability === undefined || primary.probability === undefined
      || Math.abs(a.probability - primary.probability) > 0.0005 + Number.EPSILON) return false;
  const rows = researchTables(md).filter(t => t.head.slice(0, 4).map(norm).join("|") === "market|settles on|outcome|p")
    .flatMap(t => t.rows).filter(([market, period, outcome]) => market && period && outcome
      && norm(market) === norm(primary.market!) && forecastPeriod(period) === forecastPeriod(primary.period!)
      && forecastName(outcome) === forecastName(primary.selection));
  if (rows.length !== 1) return false;
  const stated = /^(\d+(?:\.\d+)?)%$/.exec(rows[0][3] ?? "");
  return !!stated && Math.abs(Number(stated[1]) / 100 - a.probability) <= 1e-9;
}
/**
 * V19.2: every table in an event's delivered section (research tables such as "Master factors"), with the heading or bold
 * label above it, cells as plain text. The online "Full section as delivered" renders the same tables from the same
 * section; the PDF draws this projection, so both formats carry the same evidence rows.
 */
export function researchTables(e: Pick<DocEvent, "md">): { title?: string; head: string[]; rows: string[][] }[] {
  const lines = e.md.split("\n"), out: { title?: string; head: string[]; rows: string[][] }[] = [];
  let fence = false, title: string | undefined;
  for (let i = 1; i < lines.length; i++) {
    const tl = lines[i].trim();
    if (/^(```|~~~)/.test(tl)) { fence = !fence; continue; }
    if (fence) continue;
    const h = /^#{2,6}\s+(.+)$/.exec(tl) ?? /^\*\*([^*]+?)\*\*\s*:?\s*$/.exec(tl);
    if (h) { title = plain(h[1]).replace(/:$/, ""); continue; }
    if (/^\|/.test(tl) && /^\|?\s*:?-{2,}/.test((lines[i + 1] ?? "").trim())) {
      const head = cells(lines[i]).map(plain), rows: string[][] = [];
      let j = i + 2;
      for (; j < lines.length && /^\s*\|/.test(lines[j]); j++) rows.push(cells(lines[j]).map(plain));
      if (rows.length) out.push({ title, head, rows });
      i = j - 1;
    }
  }
  return out;
}
/** V19.3: one block of an event's delivered section, in the order the Swarm wrote it. */
export type AnalysisBlock =
  | { kind: "heading"; text: string }
  | { kind: "para"; label?: string; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "table"; title?: string; head: string[]; rows: string[][] }
  | { kind: "code"; text: string };
/**
 * V19.3: the delivered event section projected into ordered blocks (headings, paragraphs, lists, tables, code), the same
 * content and order the online "Full section as delivered" renders with the Markdown reader. The PDF draws these blocks,
 * so standalone paragraphs such as a note under a price table ("… were not observed at any book") appear in both formats.
 * The section's own "## N. A vs B" heading line is skipped (the card already names the event); <details>/<summary> tags
 * are dropped as the web view drops them; their text is kept.
 */
/** V19.3: report text as the web Markdown reader shows it: bold, links, code and *italic* markers removed. */
const flat = (s: string) => plain(s).replace(/(^|[^*\p{L}\p{N}])\*([^*\s][^*]*?)\*(?![\p{L}\p{N}*])/gu, "$1$2");
/** V19.5: a safe HTTP(S) link keeps its destination in the PDF projection: "[label](url)" becomes "label (url)". */
const keepLinks = (s: string) => s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, l: string, u: string) => (l.trim() === u ? u : `${l} (${u})`));
export function analysisBlocks(e: Pick<DocEvent, "md">): AnalysisBlock[] {
  const lines = keepLinks(customerText(e.md)).replace(/\r\n/g, "\n").replace(/<\/?(details|summary)>/gi, "").split("\n"), out: AnalysisBlock[] = [];
  let title: string | undefined;
  for (let i = /^#{1,6}\s/.test(lines[0] ?? "") ? 1 : 0; i < lines.length; i++) {
    const tl = lines[i].trim();
    if (!tl || /^(-{3,}|\*{3,}|_{3,})$/.test(tl)) continue;
    if (/^(```|~~~)/.test(tl)) { const body: string[] = []; i++; while (i < lines.length && !/^(```|~~~)/.test(lines[i].trim())) body.push(lines[i++]); out.push({ kind: "code", text: body.join("\n") }); continue; }
    const h = /^#{1,6}\s+(.+)$/.exec(tl) ?? /^\*\*([^*]+?)\*\*\s*:?\s*$/.exec(tl);
    if (h) { title = flat(h[1]).replace(/:$/, ""); out.push({ kind: "heading", text: title }); continue; }
    if (/^\|/.test(tl) && /^\|?\s*:?-{2,}/.test((lines[i + 1] ?? "").trim())) {
      const head = cells(lines[i]).map(plain), rows: string[][] = [];
      let j = i + 2;
      for (; j < lines.length && /^\s*\|/.test(lines[j]); j++) rows.push(cells(lines[j]).map(plain));
      out.push({ kind: "table", title, head, rows }); i = j - 1; continue;
    }
    if (/^([-*+]|\d+\.)\s+/.test(tl)) {
      const ordered = /^\d+\./.test(tl), items: string[] = [];
      for (; i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i]); i++) items.push(flat(lines[i].trim().replace(/^([-*+]|\d+\.)\s+/, "")));
      i--; out.push({ kind: "list", ordered, items }); continue;
    }
    const q = tl.replace(/^>\s?/, ""), lab = /^\*\*([^*]+?)\*\*\s*:?\s*(.+)$/.exec(q);
    if (lab) out.push({ kind: "para", label: flat(lab[1]).replace(/[.:]\s*$/, ""), text: flat(lab[2]) });
    else out.push({ kind: "para", text: flat(q) });
  }
  return out;
}
/** V19.2: two price rows describe the same market: same name, and line, period, unit and settlement equal where both state them. */
export function sameSpec(a: Pick<Price, "market" | "line" | "period" | "unit" | "rule">, b: Pick<Price, "market" | "line" | "period" | "unit" | "rule">) {
  const mk = (s: string) => (WIN.test(s.trim()) ? "winner" : s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}.+-]+/gu, ""));
  return mk(a.market) === mk(b.market) && (a.line === undefined || b.line === undefined || a.line === b.line) && sameOpt(a.unit, b.unit, (s) => s.toLowerCase().trim()) && sameOpt(a.period, b.period, specifiedPeriodKey) && sameOpt(a.rule, b.rule, (s) => s.toLowerCase().trim());
}
/**
 * V19.2: reasons nested under a list item that names exactly one of the event's estimated outcomes ("Best value
 * candidate: Under 6.5 at 0.58" with indented caveats). Kept only when that outcome label belongs to one exact market.
 */
export function nestedReasons(e: Pick<DocEvent, "md" | "prices">): { outcome: string; reasons: string[] }[] {
  const labels = [...new Set(e.prices.filter((p) => p.probability !== undefined && p.outcome.trim()).map((p) => p.outcome.trim()))];
  const markets = (l: string) => new Set(e.prices.filter((p) => p.probability !== undefined && norm(p.outcome) === norm(l)).map((p) => `${p.market.toLowerCase()}|${p.line ?? ""}|${(p.period ?? "").toLowerCase()}|${(p.unit ?? "").toLowerCase()}|${(p.rule ?? "").toLowerCase()}`)).size;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const names = (t: string) => labels.filter((l) => new RegExp(`(^|[^\\p{L}\\p{N}.])${esc(l)}(?=$|[^\\p{L}\\p{N}.]|\\.(?!\\d))`, "iu").test(t));
  const out: { outcome: string; reasons: string[] }[] = [];
  const lines = e.md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!/^[-*]\s+\S/.test(lines[i])) continue;
    const kids: string[] = [];
    for (let j = i + 1; j < lines.length && /^\s{2,}[-*]\s+\S/.test(lines[j]); j++) kids.push(plain(lines[j].trim().replace(/^[-*]\s+/, "")));
    const named = names(plain(lines[i].replace(/^[-*]\s+/, "")));
    if (kids.length && named.length === 1 && markets(named[0]) === 1) out.push({ outcome: named[0], reasons: kids });
  }
  return out;
}
const sameName = (a: string, b: string) => { const x = norm(a), y = norm(b); return x === y || ` ${x} `.includes(` ${y.split(" ").pop()} `) || ` ${y} `.includes(` ${x.split(" ").pop()} `); };
const pickVerdict = (g: ReportGame): Verdict => (g.verdict === "insufficient-evidence" ? "insufficient" : g.verdict === "no-pick" || !g.pick ? "no-pick" : /lean/i.test(String(g.verdict)) ? "lean" : "pick");
const str = (x: unknown) => (x === undefined || x === null || x === "" ? undefined : String(x));
const asP = (v?: number) => (v === undefined || !Number.isFinite(v) ? undefined : v > 1 ? v / 100 : v);
const lineOf = (x: unknown) => { const n = typeof x === "number" ? x : typeof x === "string" ? Number(x) : NaN; return Number.isFinite(n) ? n : undefined; };
const blank = (n: number, label: string): DocEvent => ({ n, label, sides: splitSides(label), verdict: "unknown", findings: [], notes: [], prices: [], sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md: "" });
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

/**
 * Schema 3 (imd-picks.report/3): one report per event, every market with its outcomes. The primary forecast is the
 * Swarm's designated outcome: the best-value outcome of a "pick" market, then of a "lean" market, otherwise the most
 * likely outcome of the winner market. Its interval, confidence, price and verdict are the market's own.
 */
/** Why each schema-3 report was not projected: its validation errors, or an event that was not purchased. */
export function v3Checks(b: Bundle, opts: { deliveredAtMs?: number; known?: Known[] } = {}) {
  const want = (opts.known ?? []).map((k) => k.espnId).filter(Boolean) as string[];
  const seen = new Set<string>();
  return b.reports.map((r) => {
    let errors: string[];
    try {
      const prefix = `${r?.event?.id ?? "?"}: `;
      errors = opts.deliveredAtMs !== undefined ? validateBundle({ schema: b.schema, reports: [r] }, opts.deliveredAtMs).errors.map(x => x.startsWith(prefix) ? x.slice(prefix.length) : x)
        : validate(bundledEvent(b.schema, r)).filter((x) => !/needs deliveredAt/.test(x));
    } catch (e) { errors = [`unreadable report: ${String((e as Error)?.message ?? e).slice(0, 80)}`]; }
    const id = reportEventIdOf(r?.event?.id);
    if (!id) errors.push(want.length ? `${String(r?.event?.id ?? "?")} is not one of the purchased events` : `${String(r?.event?.id ?? "?")} has no recognised event identity`);
    else if (want.length && !want.includes(id)) errors.push(`${String(r?.event?.id ?? "?")} is not one of the purchased events`);
    // V16.1.2: the full identity: "hockey:espn:1" is not the booked WTA event 1.
    else if (id) { const k = (opts.known ?? []).find((x) => x.espnId === id); if (k?.path && !prefixFits(String(r.event.id), k.path, r.event.sport)) errors.push(`${String(r.event.id)} is not one of the purchased events (purchased ${k.path} ${id})`); }
    if (isResearchEventId(r?.event?.id) && opts.known?.length) {
      const k = opts.known.find(x => x.espnId === id && x.path?.startsWith("research/") && prefixFits(r.event.id, x.path));
      errors.push(...researchRequestErrors(r, k ?? {}));
    }
    const full = String(r?.event?.id ?? "").toLowerCase();
    if (full && seen.has(full)) errors.unshift("duplicate");
    seen.add(full);
    return errors;
  });
}

/** Quarantine unusable observations only in a display copy, then run every report check again. */
function withoutUnusableOdds(r: Report, errors: string[]) {
  if (!errors.length || !r?.primary?.marketId || !r.primary.outcomeId) return;
  // Structural failures are not price repairs. In particular, never turn a malformed
  // market/outcome collection into an apparently complete forecast.
  if (!Array.isArray(r.sources) || r.sources.some(s => !s || typeof s !== "object")
      || !Array.isArray(r.markets) || r.markets.some(m => !m || !Array.isArray(m.outcomes)
        || !["pick", "lean", "no-pick", "probability-only"].includes(m.verdict)
        || (m.verdict === "pick" && m.evidenceQuality === "weak")
        || m.outcomes.some(o => !o || typeof o !== "object" || (o.prices != null && !Array.isArray(o.prices))))) return;
  const undated = (at: unknown) => typeof at !== "string" || !Number.isFinite(Date.parse(at));
  const badSources = r.sources.filter(s => undated(s.fetchedAt) && /^https?:\/\/\S+$/.test(s.url)
    && (/\b(?:odds|prices?|bookmaker)\b/i.test(s.kind) || /\/odds(?:[/?#]|$)/i.test(s.url)));
  const urls = new Set(badSources.map(s => s.url));
  const sources = r.sources.filter(s => !badSources.includes(s));
  if (!sources.length) return;
  type Reason = "decimal" | "bookmaker" | "time" | "source";
  const issues = (value: unknown): Reason[] => {
    const q = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const reasons: Reason[] = [];
    if (typeof q.decimal !== "number" || !Number.isFinite(q.decimal) || q.decimal <= 1) reasons.push("decimal");
    if (typeof q.book !== "string" || !q.book.trim()) reasons.push("bookmaker");
    if (undated(q.observedAt) || (typeof q.url === "string" ? urls.has(q.url) : urls.size > 0)) reasons.push("time");
    if (q.url !== undefined && (typeof q.url !== "string" || !/^https?:\/\/\S+$/.test(q.url))) reasons.push("source");
    return reasons;
  };
  const withheld = new Map<string, Reason[]>(), excluded: { key: string; reasons: Reason[] }[] = [];
  const markets = r.markets.map(m => {
    const lost = new Set<string>();
    let outcomes = m.outcomes.map(o => {
      const key = `${m.id}/${o.id}`;
      const prices = o.prices?.filter(q => {
        if (q == null) return false;
        const reasons = issues(q);
        if (!reasons.length) return true;
        excluded.push({ key, reasons });return false;
      });
      const reasons = o.price == null ? [] : issues(o.price);
      if (!reasons.length) return { ...o, prices };
      withheld.set(key, reasons);excluded.push({ key, reasons });lost.add(o.id);
      return { ...o, price: undefined, prices, ev: undefined, breakEven: undefined, noVig: undefined, edge: undefined };
    });
    // A missing side invalidates this market's no-vig comparison, not an independently
    // usable quote or the exact probability and forecast on another outcome.
    if (lost.size) outcomes = outcomes.map(o => ({ ...o, noVig: undefined, edge: undefined }));
    const unpriced = outcomes.every(o => !o.price);
    return { ...m, outcomes, bestValue: unpriced || (m.bestValue && lost.has(m.bestValue)) ? null : m.bestValue,
      verdict: lost.size && unpriced && (m.verdict === "pick" || m.verdict === "lean") ? "probability-only" as const : m.verdict };
  });
  if (!excluded.length && !badSources.length) return;
  return { report: { ...r, markets, sources }, withheld, excluded, removedSources: badSources.length };
}

/** A research section may append one context annotation to the complete matchup. */
function researchNameWithContext(label: string, event: Report["event"]): boolean {
  const parts = label.split("|");
  if (parts.length !== 2) return false;
  const [matchup, context] = parts.map(x => x.trim());
  // Only one plain trailing annotation can be omitted. Another matchup, URL,
  // list or multiline field is not an event-name formatting difference.
  if (!matchup || !context || /[\r\n]/.test(label)
      || !/^[\p{L}\p{N}][\p{L}\p{N}\s,.'’()&–—-]*$/u.test(context)
      || splitSides(context).length !== 1 || norm(matchup) !== norm(event.name)) return false;
  const reportSides = splitSides(event.name).map(norm), sectionSides = splitSides(matchup).map(norm);
  if (reportSides.length !== 2 || sectionSides.length !== 2 || reportSides[0] === reportSides[1]
      || !Array.isArray(event.participants) || event.participants.length !== 2) return false;
  const names = event.participants.map(p => typeof p?.name === "string" ? norm(p.name) : "");
  return names.every(Boolean) && names[0] !== names[1]
    && names.every(name => reportSides.includes(name) && sectionSides.includes(name));
}

/**
 * Some delivered reports copied the complete purchased provider path into the
 * event-id namespace. Recover that serialization only when the immutable order
 * identifies one exact path, provider id, matchup and start. This is a display
 * copy: the original artifact and the strict delivery validator are unchanged.
 */
function purchasedPathIdentity(r: Report, known: Known[] = []): string | undefined {
  const id = r?.event?.id;
  const m = typeof id === "string" ? /^([a-z][a-z0-9-]*\/[a-z0-9.-]+):(espn|research):([^:\s]+)$/i.exec(id) : undefined;
  if (!m) return;
  const path = m[1].toLowerCase(), provider = m[2].toLowerCase(), fixture = m[3];
  const [sport, league] = path.split("/");
  if ((sport === "research") !== (provider === "research")) return;
  if (provider === "espn" ? !/^\d+$/.test(fixture) : !/^r-[a-f0-9]{64}$/.test(fixture)) return;
  const matches = known.filter(k => k.path?.toLowerCase() === path && k.espnId === fixture);
  if (matches.length !== 1) return;
  const k = matches[0];
  if (!k.label || typeof r.event.name !== "string" || norm(k.label) !== norm(r.event.name)
      || !k.start || !Number.isFinite(Date.parse(k.start)) || Date.parse(k.start) !== Date.parse(r.event.start)) return;
  // Copying a path cannot turn a different sport into the purchased category.
  // Customer categories also retain their separate requestReview gate.
  const eventSport = typeof r.event.sport === "string" ? r.event.sport.trim().toLowerCase() : "";
  if (provider === "espn" ? !(eventSport === path || prefixFits(`sports:espn:${fixture}`, path, eventSport))
      : eventSport !== league && eventSport !== path) return;
  const canonical = `${provider === "research" ? league : sport}:${provider}:${fixture}`;
  return reportEventIdOf(canonical) === fixture && prefixFits(canonical, path, r.event.sport) ? canonical : undefined;
}

/**
 * Schema 3 (imd-picks.report/3): one report per event, every market with its outcomes. V16.1.1: each report is
 * validated (schema, delivered time when known, purchased ids) BEFORE projection; an invalid report contributes no
 * numbers. Markdown prose joins a report only by the full event id ("tennis:espn:186853"), or, when no section states
 * an id, by a unique label match; never by position. The event id, start and the forecast come from the verified JSON.
 * The primary forecast is the best-value outcome of a "pick" market, then of a "lean" market, otherwise the most likely
 * outcome of the winner market.
 */
function fromV3(b: Bundle, mdDoc: ReportDoc, opts: { deliveredAtMs?: number; known?: Known[] } = {}): { events: DocEvent[]; problems: string[]; resolvedMdWarnings: Set<string>; eventIdAliases: Map<string, string> } {
  const problems: string[] = [];
  const rejected: Report[] = [];
  const invalidForecastGap = "The structured forecast could not be validated. No other market or Markdown table row is substituted; the original research remains available.";
  const originals = b.reports;
  const eventIdAliases = new Map<string, string>();
  b = { ...b, reports: originals.map(r => {
    const id = purchasedPathIdentity(r, opts.known);
    if (!id) return r;
    eventIdAliases.set(r.event.id.toLowerCase(), id);
    return { ...r, event: { ...r.event, id } };
  }) };
  const checks = v3Checks(b, opts);
  const used = new Set<DocEvent>();
  const noIds = mdDoc.events.every(e => !e.eventId && !e.espnId);
  const sameLabel = (a: string, c: string) => noIds ? sameEvent(a, c) : sameFullEvent(a, c);
  const sameStart = (a?: string, c?: string) => !a || !c || Date.parse(a) === Date.parse(c) || a === c;
  const canonicalId = (id: string) => eventIdAliases.get(id.toLowerCase()) ?? id;
  const sameIdentity = (e: DocEvent, r: Report) => {
    const id = String(r?.event?.id ?? ""), espn = reportEventIdOf(id);
    if (e.eventId && canonicalId(e.eventId).toLowerCase() === id.toLowerCase()) return true;
    if (!espn || e.espnId !== espn) return false;
    if (!e.eventId) return !e.sport || id.toLowerCase().startsWith(`${e.sport}:`);
    // The sport and its league alias may name the same exact purchased fixture.
    // Matching the numeric suffix alone would cross sports and is never enough.
    const purchased = (opts.known ?? []).filter(k => k.espnId === espn && k.path && prefixFits(id, k.path, r.event?.sport));
    return purchased.length === 1 && prefixFits(e.eventId, purchased[0].path!, e.sport);
  };
  const sectionNamesEvent = (e: DocEvent, r: Report) => {
    if (!isResearchEventId(r?.event?.id)) return sameLabel(e.label, r?.event?.name ?? "");
    if (!e.label.includes("|")) return sameFullEvent(e.label, r.event.name);
    if (!researchNameWithContext(e.label, r.event)) return false;
    const purchased = (opts.known ?? []).filter(k => k.path?.startsWith("research/")
      && k.espnId === reportEventIdOf(r.event.id) && prefixFits(r.event.id, k.path));
    if (purchased.length !== 1) return false;
    const k = purchased[0], sport = typeof r.event.sport === "string" ? r.event.sport.trim().toLowerCase() : "";
    const expectedSport = sportFor(k.path!.split("/")[1])?.id;
    const statedSport = e.league && (!k.league || norm(e.league) !== norm(k.league)) ? sportFor(e.league)?.id : undefined;
    if (expectedSport && statedSport && expectedSport !== statedSport) return false;
    return norm(k.label) === norm(r.event.name) && !!k.start && Number.isFinite(Date.parse(k.start))
      && Date.parse(k.start) === Date.parse(r.event.start) && (sport === k.path || sport === k.path!.split("/")[1]);
  };
  const joinOf = (r: Report) => {
    const direct = mdDoc.events.filter(e => sameIdentity(e, r) && sameStart(e.start, r.event?.start));
    if (direct.length) return direct.length === 1 ? direct[0] : undefined;
    // An id-less section can join its own unambiguous event even if another
    // section has an id. Previously one identified section disabled all joins.
    const lab = mdDoc.events.filter(e => !e.eventId && !e.espnId && sectionNamesEvent(e, r) && sameStart(e.start, r.event?.start));
    const rivals = b.reports.filter(x => lab[0] && sectionNamesEvent(lab[0], x) && sameStart(lab[0].start, x?.event?.start));
    return lab.length === 1 && rivals.length === 1 ? lab[0] : undefined;
  };
  const resolvedMdWarnings = new Set<string>();
  const events0 = b.reports.map((r, i): DocEvent | null => {
    const label = String(r?.event?.name ?? `Event ${i + 1}`);
    const md = joinOf(r);
    if (md) used.add(md);
    const base = md ?? blank(i + 1, label);
    let errs = checks[i];
    // Bundle identity checks cannot be repeated on a one-report display copy:
    // keep the original duplicate decision before any recoverable field repair.
    if (errs[0] === "duplicate") { problems.push(`${label}: the structured report lists event ${String(r?.event?.id)} more than once; only the first is shown.`); return null; }
    // Internal specialist documents are provenance, not web citations. Keep them
    // as disclosed notes in the display copy; the original artifact and delivery
    // validation stay unchanged. Arbitrary malformed or non-web URLs still fail.
    const internalSources = (Array.isArray(r.sources) ? r.sources : []).filter(s => s && typeof s === "object" && ((s.kind === "model:prior-contributor" && s.url === "specialist-stats.md")
      || (s.kind === "market-notes:prior-contributor" && s.url === "specialist-markets.md")
      || (/^stage-[12]-file$/.test(s.kind)
      && /^reports\/[a-z0-9][a-z0-9._-]*\.md$/i.test(s.url))) && isStamp(s.fetchedAt));
    if (internalSources.length && errs.includes("every source needs an http(s) URL")) {
      r = { ...r, sources: r.sources.filter(s => !internalSources.includes(s)) };
      errs = v3Checks({ ...b, reports: [r] }, opts)[0];
    }
    const recovery = withoutUnusableOdds(r, errs);
    if (recovery) {
      r = recovery.report;
      errs = v3Checks({ ...b, reports: [r] }, opts)[0];
    }
    // No-vig is derived. Suppress only inconsistent comparisons on the display copy.
    const badComparison = new Set(errs.filter(e => e.endsWith(": no-vig must come from the same market, book and time")));
    if (badComparison.size) {
      r = { ...r, markets: r.markets.map(m => ({ ...m, outcomes: m.outcomes.map(o =>
        badComparison.has(m.id + "/" + o.id + ": no-vig must come from the same market, book and time")
          ? { ...o, noVig: undefined, edge: undefined } : o) })) };
      errs = v3Checks({ ...b, reports: [r] }, opts)[0];
    }
    const calculatedEv = new Set<string>();
    const repairMath = errs.length > 0 && errs.every(error => /: (break-even|EV) wrong$/.test(error))
      && !!r?.primary?.marketId && !!r.primary.outcomeId;
    if (repairMath) {
      // Only the display copy is repaired. The original bundle and its delivery checks stay intact.
      const issues = new Set(errs);
      r = { ...r, markets: r.markets.map(market => ({
        ...market, outcomes: market.outcomes.map(outcome => {
          if (!outcome.price || !Number.isFinite(outcome.price.decimal) || outcome.price.decimal <= 1 ||
              !Number.isFinite(outcome.p) || outcome.p < 0 || outcome.p > 1) return outcome;
          const key = `${market.id}/${outcome.id}`;
          const copy = { ...outcome };
          if (issues.has(key + ": break-even wrong")) copy.breakEven = breakEven(outcome.price.decimal);
          if (issues.has(key + ": EV wrong")) {
            copy.ev = typeof outcome.evUnavailableReason === "string" && outcome.evUnavailableReason.trim() && !outcome.settle ? null : outcomeEv(market, outcome, outcome.price.decimal);
            calculatedEv.add(key);
          }
          return copy;
        }),
      })) };
      errs = v3Checks({ ...b, reports: [r] }, opts)[0];
    }
    if (errs.length) {
      rejected.push(r);
      problems.push(`Event ${i + 1} (${label}): the structured report failed validation (${errs.slice(0, 3).join("; ")}${errs.length > 3 ? "; …" : ""}). Its numbers are not shown; the original research stays available.`);
      if (md) resolvedMdWarnings.add(`Event ${md.n} (${md.label}): no primary prediction is stated.`);
      if (isResearchEventId(r?.event?.id)) return { ...blank(i + 1, label), eventId: r.event.id, espnId: reportEventIdOf(r.event.id), sport: r.event.sport, sourceKind: "research", start: r.event.start, md: base.md,
        canon: { picks: [], gap: "The customer event verification or requested-market review could not be validated. Read the original report for its findings." } };
      return { ...base, n: i + 1, label: base.label || label, eventId: r?.event?.id ?? base.eventId, espnId: reportEventIdOf(r?.event?.id) ?? base.espnId,
        sport: r?.event?.sport ?? base.sport, start: r?.event?.start ?? base.start, primary: undefined, winner: undefined, prices: [],
        canon: { picks: [], gap: invalidForecastGap } };
    }
    // Recent reports attach source metadata to each claim. The report views consume text.
    const evidenceText = (items: unknown): string[] => Array.isArray(items)
      ? items.flatMap((item) => {
        const claim = typeof item === "string" ? item : item?.claim;
        return typeof claim === "string" && claim.trim() ? [claim.trim()] : [];
      })
      : [];
    const markets = r.markets.map((market) => ({
      ...market,
      supporting: evidenceText(market.supporting),
      opposing: evidenceText(market.opposing),
      risks: evidenceText(market.risks),
    }));
    // V16.1.2: a declared primary {marketId, outcomeId, why} is rendered exactly, with its own explanation; a declared
    // pair that is not in the markets shows no primary (never another market's). Only an undeclared legacy report
    // falls back to the heuristic, and then a free-standing "why" is attached only when there is one market to own it.
    const decl = (r as Report).primary;
    const insufficient = decl?.decision === "insufficient-evidence";
    const declared = !!decl?.marketId;
    const heur = markets.find((m) => m.verdict === "pick") ?? markets.find((m) => m.verdict === "lean") ?? markets.find((m) => ["moneyline", "1x2", "winner"].includes(m.kind)) ?? markets[0];
    const designated = insufficient ? undefined : declared ? markets.find((m) => m.id === decl!.marketId) : heur;
    const oid = declared ? decl!.outcomeId : designated && (designated.verdict === "pick" || designated.verdict === "lean") ? designated.bestValue ?? designated.mostLikely : designated?.mostLikely;
    const o = designated?.outcomes.find((x) => x.id === oid);
    if (declared && !o) problems.push(`Event ${i + 1} (${label}): the declared primary ${String(decl!.marketId)}/${String(decl!.outcomeId)} is not among the delivered markets, so no primary is shown; check the original research.`);
    const spec = (m: (typeof markets)[number]) => { const x = m as { unit?: unknown; period?: unknown }; return { unit: str(x.unit), period: str(x.period), rule: m.settlement || undefined }; };
    const outcomeLine = (m: (typeof markets)[number], x: (typeof markets)[number]["outcomes"][number]) => signedHandicapOutcomeLine(r.event, m, x) ?? lineOf(m.line);
    // V19.2: the Swarm's reason for one outcome: a structured outcome why first, else the Markdown table row's Why when
    // that row and this outcome match each other uniquely (market, line, period, unit, settlement and outcome).
    const mdRows = (md?.prices ?? []).filter((p) => !!p.why);
    const matches = (p: Price, m: (typeof markets)[number], x: (typeof markets)[number]["outcomes"][number]) => { const sp = spec(m); return sameSpec(p, { market: m.label, line: outcomeLine(m, x), period: sp.period, unit: sp.unit, rule: sp.rule }) && norm(p.outcome) === norm(x.label); };
    const outcomeWhy = (m: (typeof markets)[number], x: (typeof markets)[number]["outcomes"][number]): string | undefined => {
      const own = typeof x.why === "string" && x.why.trim() ? x.why.trim() : undefined;
      if (own) return own;
      const hits = mdRows.filter((p) => matches(p, m, x) && markets.flatMap((mm) => mm.outcomes.map((xx) => [mm, xx] as const)).filter(([mm, xx]) => matches(p, mm, xx)).length === 1);
      const ws = [...new Set(hits.map((p) => p.why!))];
      return ws.length === 1 ? ws[0] : undefined;
    };
    // One row per verified observation: the outcome's price plus any further comparable observations (prices[]).
    // A price is attached only when it is usable (finite decimal above 1, named book, parseable observation time).
    const prices: Price[] = markets.flatMap((m) => m.outcomes.flatMap((x) => {
      const obs = [x.price, ...(((x as { prices?: unknown }).prices as typeof x.price[] | undefined) ?? [])].filter((q, k, a) => q && usablePrice(q) && a.findIndex((y) => y && y.book === q.book && y.decimal === q.decimal && y.observedAt === q.observedAt) === k);
      const row = (pr?: typeof x.price): Price => { const evx = pr ? outcomeEv(m, x, pr.decimal) : undefined; return { market: m.label, line: outcomeLine(m, x), ...spec(m), outcome: x.label, key: `${m.id}/${x.id}`, probability: x.p, range: x.interval, book: pr?.book, decimal: pr?.decimal, at: pr?.observedAt,
        implied: pr ? 1 / pr.decimal : undefined, ev: evx, prop: /player|prop/i.test(m.kind),
        // V18.1: each row keeps its own market's confidence, evidence, verdict, reasoning, settlement and quote source.
        url: pr?.url, confidence: m.confidence, evidence: m.evidenceQuality, mverdict: m.verdict, support: m.supporting?.[0], why: outcomeWhy(m, x), settle: x.settle, settleMissing: !!pr && evx === undefined }; };
      return obs.length ? obs.map(row) : [row(undefined)];
    }));
    const winM = markets.find((m) => ["moneyline", "1x2", "winner"].includes(m.kind));
    const winO = winM?.outcomes.find((x) => x.id === winM.mostLikely);
    const verdict: Verdict = insufficient ? "insufficient" : !designated || (declared && !o) ? "unknown" : designated.verdict === "probability-only" ? "no-pick" : designated.verdict;
    const others = markets.filter((m) => m !== designated && (m.supporting.length || m.opposing.length || m.risks.length));
    const primary: Primary | undefined = designated && o ? { selection: o.label, market: designated.label, line: outcomeLine(designated, o), ...(({ unit, period, rule }) => ({ unit, period, settlement: rule }))(spec(designated)), key: `${designated.id}/${o.id}`, probability: o.p, range: o.interval, confidence: designated.confidence, kind: designated.kind, evidence: designated.evidenceQuality } : undefined;
    // V21: the Swarm's original declared forecasts, verbatim. The primary first, then alternatives[] in the Swarm's own
    // rank order; a declared pair that is not among the delivered markets is reported, never replaced by another outcome.
    const canonOf = (rank: number, d: { marketId?: unknown; outcomeId?: unknown; tier?: unknown; why?: unknown; confidence?: unknown } | undefined): CanonPick | undefined => {
      if (!d || !d.marketId) return undefined;
      const cm = markets.find((m) => m.id === d.marketId), cx = cm?.outcomes.find((x) => x.id === d.outcomeId);
      if (!cm || !cx) { if (rank > 1) problems.push(`Event ${i + 1} (${label}): the Swarm's alternative ${String(d.marketId)}/${String(d.outcomeId)} is not among the delivered markets, so it is not shown.`); return undefined; }
      const pr = cx.price && usablePrice(cx.price) ? cx.price : undefined;
      // V21.1: a price the structured artifact lacks is recovered from the verified Markdown only when exactly one of its
      // declared forecasts names the same market, line, period and selection with a timestamped quote; JSON values stay.
      const mdHits = pr || recovery?.withheld.has(cm.id + "/" + cx.id) ? [] : (md?.canon?.picks ?? []).filter((q) => q.decimal !== undefined && isStamp(q.at)
        && norm(q.market) === norm(cm.label) && forecastName(q.selection) === forecastName(cx.label) && q.line === outcomeLine(cm, cx)
        && forecastPeriod(q.period ?? "") === forecastPeriod(spec(cm).period ?? "")
        && norm(q.unit ?? "") === norm(spec(cm).unit ?? "") && forecastSettlement(q.rule ?? "") === forecastSettlement(spec(cm).rule ?? ""));
      const rec = mdHits.length === 1 ? mdHits[0] : undefined;
      const evS = typeof cx.ev === "number" && Number.isFinite(cx.ev) ? cx.ev : undefined;
      const be = typeof cx.breakEven === "number" && Number.isFinite(cx.breakEven) ? cx.breakEven : undefined;
      const dec = pr?.decimal ?? rec?.decimal;
      const computed = dec === undefined || (!cx.settle && pushCapable({ market: cm.label, line: lineOf(cm.line), rule: cm.settlement })) ? undefined : outcomeEv(cm, cx, dec);
      const recoveredEv = !pr && rec?.p === cx.p ? rec.ev : undefined;
      const ev = computed === undefined ? undefined : evS ?? recoveredEv ?? computed;
      // A confidence stated for this exact forecast is more specific than a
      // market-wide rating. The verified companion can supply that statement
      // only when selection, market, line, period and probability all agree.
      const mdForecasts = rank === 1 && /^\s*(?:[-*]\s+)?\*\*Confidence\s*:?\*\*/im.test(md?.md ?? "")
        ? (md?.canon?.picks ?? []).filter(q => q.rank === 1 && forecastName(q.selection) === forecastName(cx.label)
          && q.p === cx.p && samePick(q, { selection: cx.label, market: cm.label, line: outcomeLine(cm, cx), period: spec(cm).period })) : [];
      const statedConfidence = (value: unknown) => typeof value === "string" && ["low", "medium", "high"].includes(confLevel(value) ?? "") ? value.trim() : undefined;
      const forecastConfidence = statedConfidence(d.confidence) ?? (mdForecasts.length === 1 ? statedConfidence(mdForecasts[0].confidence) : undefined);
      const marketConfidence = str(cm.confidence);
      const confidence = forecastConfidence ?? marketConfidence;
      const confidenceConflict = forecastConfidence && marketConfidence && confLevel(forecastConfidence) !== confLevel(marketConfidence)
        ? { forecast: forecastConfidence, market: marketConfidence } : undefined;
      return { rank, key: `${cm.id}/${cx.id}`, kind: str(cm.kind), market: cm.label, selection: cx.label, line: outcomeLine(cm, cx), ...(({ unit, period, rule }) => ({ unit, period, rule }))(spec(cm)),
        p: cx.p, range: cx.interval,
        quoteUnavailable: dec === undefined && recovery?.withheld.has(cm.id + "/" + cx.id) || undefined,
        undatedQuote: dec === undefined && recovery?.withheld.get(cm.id + "/" + cx.id)?.every(reason => reason === "time") || undefined,
        decimal: dec, book: pr?.book ?? rec?.book, at: pr?.observedAt ?? rec?.at, url: pr?.url ?? rec?.url,
        implied: dec !== undefined ? be ?? 1 / dec : undefined, ev, evStated: ev !== undefined && !calculatedEv.has(`${cm.id}/${cx.id}`) && (evS !== undefined || (recoveredEv !== undefined && rec?.evStated === true)),
        settle: cx.settle, settleMissing: dec !== undefined && computed === undefined,
        confidence, confidenceConflict, evidence: str(cm.evidenceQuality), tier: str(d.tier), why: str(typeof d.why === "string" ? d.why.trim() : undefined), outcomeWhy: str(typeof cx.why === "string" ? cx.why.trim() : undefined),
        recovered: rec ? ["odds", "bookmaker", "observation time", ...(ev !== undefined && evS === undefined && recoveredEv !== undefined ? ["EV"] : [])] : undefined };
    };
    const altDecl = Array.isArray((r as { alternatives?: unknown }).alternatives) ? ((r as unknown as { alternatives: { rank?: unknown; marketId?: unknown; outcomeId?: unknown; tier?: unknown; why?: unknown }[] }).alternatives) : [];
    const altSorted = altDecl.map((a, k) => ({ a, k })).sort((x, y) => (Number(x.a?.rank) || 99 + x.k) - (Number(y.a?.rank) || 99 + y.k)).map((x) => x.a);
    // V21.1: an explicit insufficient-evidence decision keeps any declared alternatives in their own ranks, never as a primary.
    const declaredPicks = [...(insufficient ? [] : [canonOf(1, decl)]), ...altSorted.slice(0, 2).map((a, k) => canonOf(k + 2, a))].filter((x): x is CanonPick => !!x);
    // Never display the very same original outcome twice or promote a lower-ranked
    // market when an alternative is duplicated. Original artifacts remain untouched.
    const seenPicks = new Set<string>();
    const canonPicks = declaredPicks.filter(p => {
      if (seenPicks.has(p.key)) return false;
      seenPicks.add(p.key); return true;
    });
    if (primary && canonPicks[0]?.rank === 1) primary.confidence = canonPicks[0].confidence;
    const rx = r as unknown as Record<string, unknown>;
    const canonMeta = { eventVerdict: str(rx.eventVerdict), overallRisk: str(rx.overallRisk), createdAt: str(rx.createdAt), researchCutoff: str(rx.researchCutoff), modelVersion: str(rx.modelVersion), source: "json" as const, mdVerdict: md?.canon?.eventVerdict };
    // V21.1: the structured event verdict travels with the event whatever the pick array holds. A declared primary that is
    // not among the delivered markets is a recovery gap: no outcome pool or other market is ever promoted in its place.
    const canon: Canon | undefined = insufficient ? { ...canonMeta, picks: canonPicks, insufficient: true, eventVerdict: canonMeta.eventVerdict ?? "NO BET", decisionWhy: str(typeof decl?.why === "string" ? decl.why.trim() : undefined) }
      : canonPicks[0]?.rank === 1 ? { ...canonMeta, picks: canonPicks }
      : declared && !o ? { ...canonMeta, picks: [], gap: `the declared primary forecast ${String(decl!.marketId)}/${String(decl!.outcomeId)} is not among the delivered markets, so no forecast is shown in its place.` }
      : md?.canon ? md.canon : undefined;
    // V21: delivered research fields beyond the core schema (statistics, goaltending, availability, counter-evidence,
    // price movement, reviewer challenges) are recovered as labelled notes, exactly as written.
    const EXTRA: [string, string][] = [["facts", "Statistics and form"], ["goaltending", "Goaltending"], ["availability", "Injuries and availability"], ["lineups", "Lineups"], ["matchups", "Matchups"], ["rest", "Rest and schedule"], ["weather", "Weather"], ["news", "News"], ["counterEvidence", "Counter-evidence"], ["priceMovement", "Price movement"], ["disagreements", "Reviewer challenges"]];
    const extraNotes = EXTRA.flatMap(([k, lab]) => { const v = rx[k]; const t = typeof v === "string" ? v.trim() : Array.isArray(v) ? v.filter((y) => typeof y === "string" && y.trim()).join(" ") : ""; return t ? [{ label: lab, text: t }] : []; });
    if (originals[i]?.event?.id !== r.event.id) extraNotes.push({ label: "Event identity format", text: `The delivered identifier ${originals[i].event.id} matches the purchased path, fixture, matchup and start. Its display namespace is ${r.event.id}; the original artifact is unchanged and every forecast check was repeated.` });
    if (declaredPicks.length !== canonPicks.length) extraNotes.push({ label: "Alternative forecast", text: "The original report repeats a declared selection. The duplicate is not shown as a distinct alternative; no replacement was invented." });
    if (recovery) {
      const reasons = [...new Set(recovery.excluded.flatMap(q => q.reasons))].map(reason => ({ decimal: "missing or invalid decimal odds", bookmaker: "missing or invalid bookmaker", time: "unverified observation time", source: "invalid source URL" })[reason]);
      extraNotes.push({ label: "Unavailable price observations", text: `${recovery.excluded.length} price observation(s) excluded${reasons.length ? `: ${reasons.join(", ")}` : ""}.${recovery.removedSources ? ` ${recovery.removedSources} undated odds-source reference(s) excluded.` : ""} Declared forecasts and valid independent observations are preserved; unavailable canonical prices are not replaced. The original artifact is unchanged.` });
    }
    if (badComparison.size) extraNotes.push({label: "Market comparison", text: "Unverified no-vig estimates and related edges omitted."});
    if (repairMath) extraNotes.push({ label: "Price calculations", text: "IMD PICKS recalculated derived price figures from the recorded odds, probabilities and settlement rules where available." });
    if (internalSources.length) extraNotes.push({ label: "Internal research references", text: `${internalSources.map(s => s.url).join(", ")} — listed by the Swarm as specialist documents; not external web citations.` });
    for (const pick of canonPicks) if (pick.confidenceConflict) extraNotes.push({ label: "Confidence in source report", text: `${pick.selection}: the forecast states ${pick.confidenceConflict.forecast} confidence; its market table states ${pick.confidenceConflict.market}. The forecast-specific confidence is shown.` });
    if (md && (canon?.picks.some(p => p.rank === 1) || canon?.insufficient || primary))
      resolvedMdWarnings.add(`Event ${md.n} (${md.label}): no primary prediction is stated.`);
    // A verified, matching structured primary supplies the probability missing in the prose.
    // Other warnings, especially conflicting selections or invalid structured reports, remain.
    if (md && primary && Number.isFinite(primary.probability) && primary.probability! >= 0 && primary.probability! <= 1)
      resolvedMdWarnings.add(`Event ${md.n} (${md.label}): the primary prediction states no readable probability.`);
    if (md?.canon?.gap && canon?.source === "json" && canon.picks[0]?.rank === 1) {
      const warning = `Event ${md.n} (${md.label}): ${md.canon.gap}`;
      const name = md.canon.unmatched;
      const keys = new Set(name ? prices.filter(row => matchesForecast(name, row)).map(row => row.key) : []);
      resolvedMdWarnings.add(warning);
      if (keys.size !== 1 || !keys.has(canon.picks[0].key)) {
        problems.push(`Event ${i + 1} (${label}): the original research text could not be reconciled with the verified primary forecast. The card shows the verified selection “${canon.picks[0].selection}”.`);
      }
    }
    // Markdown prose is joined only on a matching event and matching selection/market.
    const compatiblePrimary = !!(md && primary && sameStructuredPrimary(md, primary));
    if (md?.primary && primary && sameName(md.primary.selection, primary.selection) && !compatiblePrimary) problems.push(`Event ${i + 1} (${label}): the Markdown states “${md.primary.selection}” for a different market, line or period than the verified structured report; the structured value is shown without the Markdown explanation. Check the original research.`);
    if (md?.primary && primary && !sameName(md.primary.selection, primary.selection)) problems.push(`Event ${i + 1} (${label}): the Markdown states “${md.primary.selection}” as the primary forecast but the verified structured report states “${primary.selection}”. The structured value is shown; check the original research.`);
    if (!md && mdDoc.events.length) problems.push(`Event ${i + 1} (${label}): no Markdown section matches event ${r.event.id}, so only the structured fields are shown.`);
    const why = (declared && o) || insufficient || markets.length === 1 ? decl?.why : undefined;
    // V16.4 revision: when the verified Markdown section states the same primary pick, its (localized) reasoning and
    // risk text are used; the numbers, pick and odds stay the validated JSON's. A field that has to come from report.json
    // (always English) is listed in enFields so the report labels it as English.
    const localized = compatiblePrimary;
    const mdWhy = localized ? base.explanation?.trim() : undefined;
    const jsonWhy = typeof why === "string" && why.trim() ? why.trim() : undefined;
    const fallbackWhy = declared ? undefined : compatiblePrimary ? base.explanation : md && !md.primary ? base.explanation : undefined;
    const explanation = mdWhy || jsonWhy || fallbackWhy;
    const pickText = (mdList: string[], jsonList: string[] | undefined) => (localized && mdList.length ? mdList : jsonList?.length ? jsonList : mdList);
    const support = pickText(base.topics.support, designated?.supporting), against = pickText(base.topics.against, designated?.opposing);
    const risks = localized && base.topics.risks.length ? base.topics.risks : [...new Set([...(designated?.risks ?? []), ...base.topics.risks])];
    const enFields = ([
      ["explanation", !!explanation && explanation === jsonWhy && explanation !== mdWhy],
      ["support", !!designated?.supporting.length && support === designated.supporting],
      ["against", !!designated?.opposing.length && against === designated.opposing],
      ["risks", !!designated?.risks.length && !(localized && base.topics.risks.length)],
    ] as const).filter(([, v]) => v).map(([k]) => k);
    return {
      ...base, n: i + 1, label: (base.label || label).replace(/^Event\s+\d+\s*[—–:-]\s*/i, ""), sides: r.event.participants?.length === 2 ? r.event.participants.map((p) => p.name) : base.sides.length ? base.sides : splitSides(label),
      league: base.league ?? r.event.sport, start: r.event.start ?? base.start, espnId: reportEventIdOf(r.event.id) ?? base.espnId ?? String(r.event.id).split(":").pop(), eventId: r.event.id, sport: r.event.sport || String(r.event.id).split(":")[0] || base.sport,
      ...(isResearchEventId(r.event.id) ? { sourceKind: "research" as const, requestReview: r.requestReview } : {}),
      audit: { strict: true, gaps: auditGaps(r as Report), analysed: analysedMarkets(r as Report) },
      // V19.4: every coverage entry as delivered (unavailable and excluded markets with their reasons and sources too).
      coverage: (Array.isArray((r as Report).coverage) ? (r as Report).coverage! : []).filter((c) => c && typeof c.market === "string" && c.market.trim())
        .map((c) => ({ market: c.market.trim(), status: String(c.status ?? ""), reason: typeof c.reason === "string" && c.reason.trim() ? c.reason.trim() : undefined, url: typeof c.url === "string" && /^https?:\/\//.test(c.url) ? c.url : undefined })),
      // V18.2: only primary.decision / primary.tier are event-level decisions; the primary market's own verdict is not.
      decision: insufficient ? "insufficient" : tierWord(decl?.tier) === "no-bet" ? "no-pick" : "unknown",
      primary: declared && !o ? undefined : primary, explanation, tier: tierWord(decl?.tier) ?? base.tier, enFields: enFields.length ? [...enFields] : undefined, canon,
      verdict, verdictText: designated?.verdict === "probability-only" ? "Probability only" : base.verdictText,
      winner: winO ? { name: winO.label, probability: winO.p, text: base.winner?.text ?? "" } : base.winner,
      prices,
      sources: [...(r.sources ?? []).map((s) => ({ label: `${host(s.url)}${s.kind ? ` · ${s.kind}` : ""}`, url: s.url, at: s.fetchedAt })), ...base.sources].filter((s, k, a) => /^https?:/.test(s.url) && a.findIndex((x) => x.url === s.url) === k),
      notes: [...base.notes, ...extraNotes.filter((n) => !base.notes.some((b) => b.text === n.text)), ...others.map((m) => ({ label: m.label, text: [...m.supporting, ...m.opposing, ...m.risks].join(" ") })), ...(r.agents ?? []).filter((a) => a.participated && a.summary).map((a) => ({ label: a.role, text: a.summary! }))],
      topics: { ...base.topics, support, against, risks },
    };
  });
  const events = events0.filter((x): x is DocEvent => !!x).map((e, k) => ({ ...e, n: k + 1 }));
  // Markdown sections that no structured report covers stay visible as Markdown-only cards, with a note.
  for (const e of mdDoc.events) if (!used.has(e)) {
    if (b.reports.some(r => sameIdentity(e, r))) {
      resolvedMdWarnings.add(`Event ${e.n} (${e.label}): no primary prediction is stated.`);
      if (!events.some(x => x.md === e.md)) problems.push(`${e.label}: an additional Markdown section names an already covered event. It is retained in the original research, without adding another forecast card.`);
      continue;
    }
    problems.push(`${e.label}: covered in the Markdown only, not in the verified structured report.`);
    // A paid-id mismatch can prevent a Markdown section from joining the rejected
    // JSON. It is still the same rejected event, not a second chance to rank its table.
    const failed = rejected.some(r => (e.eventId && e.eventId === r.event?.id)
      || (e.espnId && e.espnId === reportEventIdOf(r.event?.id)) || sameEvent(e.label, r.event?.name ?? ""));
    events.push(failed ? { ...e, n: events.length + 1, primary: undefined, winner: undefined, prices: [], canon: { picks: [], gap: invalidForecastGap } } : { ...e, n: events.length + 1 });
  }
  return { events, problems, resolvedMdWarnings, eventIdAliases };
}

/**
 * Builds the view from verified sources only. Schema 3 bundles are projected directly (fromV3); legacy structured
 * games (report.json, schema 2 flattened by the existing reader) give the numbers, and the matching Markdown section
 * adds the prose, prices, findings and sources it states. Markdown alone is read as written.
 */
export function buildDoc(md: string | undefined, games: ReportGame[] = [], opts: { v3?: Bundle; known?: Known[]; deliveredAtMs?: number } = {}): ReportDoc {
  return reconcile(buildDoc0(md, games, opts), opts);
}
/**
 * V18.1: a paid report accounts for every purchased fixture. V19.1: fixtures the delivery does not cover are appended as
 * "Analysis unavailable" rows (no Swarm assessment, never a betting verdict), and the partial delivery is stated with its counts.
 */
function reconcile(doc: ReportDoc, opts: { known?: Known[]; deliveredAtMs?: number }): ReportDoc {
  const cutoff = opts.deliveredAtMs !== undefined && Number.isFinite(opts.deliveredAtMs) ? new Date(opts.deliveredAtMs).toISOString() : doc.cutoff;
  // V18.2: a purchase is identified by provider path plus fixture id; label and start only for a fixture without an id.
  // Two meetings of the same teams are two purchases.
  const idKey = (k: Known) => (k.espnId ? `id|${(k.path ?? "").toLowerCase()}|${k.espnId}` : `label|${norm(k.label)}|${k.start ?? ""}`);
  const known = (opts.known ?? []).filter((k, i, a) => a.findIndex((x) => idKey(x) === idKey(k)) === i);
  if (!known.length) return cutoff ? { ...doc, cutoff } : doc;
  const taken = new Set<DocEvent>();
  const claims = new Map<DocEvent, Known>();
  const sameStart = (a?: string, b?: string) => !a || !b || Date.parse(a) === Date.parse(b) || a === b;
  const match = (k: Known): DocEvent | undefined => {
    const free = doc.events.filter((e) => !taken.has(e));
    if (k.espnId) {
      const byId = free.filter((e) => e.espnId === k.espnId && (!k.path || !e.eventId || prefixFits(e.eventId, k.path, e.sport)));
      if (byId.length) return byId[0];
      // An event the report names without an id joins only when the label and start identify it uniquely.
      const cands = free.filter((e) => !e.espnId && !e.eventId && sameEvent(e.label, k.label) && sameStart(e.start, k.start));
      const rivals = known.filter((x) => sameEvent(x.label, k.label) && sameStart(x.start, cands[0]?.start ?? k.start));
      return cands.length === 1 && rivals.length === 1 ? cands[0] : undefined;
    }
    const cands = free.filter((e) => sameEvent(e.label, k.label) && sameStart(e.start, k.start));
    const rivals = known.filter((x) => sameEvent(x.label, k.label) && sameStart(x.start, k.start));
    return cands.length === 1 && rivals.length === 1 ? cands[0] : undefined;
  };
  // Fixtures with ids are matched first, so an id-less label match cannot take another purchase's row.
  const missing: Known[] = [];
  for (const k of [...known.filter((x) => x.espnId), ...known.filter((x) => !x.espnId)]) { const e = match(k); if (e) { taken.add(e); claims.set(e, k); } else missing.push(k); }
  const events = doc.events.map(e => {
    const k = claims.get(e);
    if (!k?.path?.startsWith("research/")) return e;
    const tagged: DocEvent = { ...e, sourceKind: "research", research: k.research, eventId: e.eventId ?? k.eventId,
      notes: [...e.notes, { label: "Customer-supplied event", text: "The event details and time were supplied by the customer. Any verification is the Swarm's cited research, not a schedule-feed confirmation; results are not graded automatically." }] };
    if (!e.requestReview) return { ...tagged, primary: undefined, winner: undefined, prices: [], canon: { picks: [], gap: e.canon?.gap ?? "The structured customer event verification and requested-market review are unavailable." } };
    return tagged;
  });
  for (const k of missing) events.push({ ...blank(events.length + 1, k.label), league: k.league, start: k.start, espnId: k.espnId, eventId: k.eventId, ...(k.path?.startsWith("research/") ? { sourceKind: "research" as const, research: k.research } : {}), verdict: "insufficient", missing: true });
  const problems = (doc.problems ?? []).filter((x) => !/^The order lists \d+ events; the report covers/.test(x));
  const when = (k: Known) => (k.start && missing.filter((x) => sameEvent(x.label, k.label)).length > 1 ? `${k.label} ${k.start.slice(0, 10)}` : k.label);
  if (missing.length) problems.unshift(`Analysis delivered for ${known.length - missing.length} of ${known.length} purchased events. Still missing: ${missing.map(when).join(", ")}.`);
  return { ...doc, events, cutoff, purchased: known.length, delivered: known.length - missing.length, problems: problems.length ? problems : undefined };
}
function buildDoc0(md: string | undefined, games: ReportGame[] = [], opts: { v3?: Bundle; known?: Known[]; deliveredAtMs?: number } = {}): ReportDoc {
  const doc = md ? parseMarkdown(md, opts.known) : { intro: "", tail: "", events: [], structured: false } as ReportDoc;
  const mism = doc.events.flatMap((e) => (e as { mismatch?: string[] }).mismatch?.map((x) => `Event ${e.n} (${e.label}): ${x}`) ?? []);
  if (mism.length) doc.problems = [...(doc.problems ?? []), ...mism];
  if (opts.v3?.reports?.length) {
    const v = fromV3(opts.v3, doc, opts);
    // V21: a validated structured report is the single source of truth: Markdown-only "no primary stated" notes about
    // events the JSON covers are not shown as problems.
    const problems = [...(doc.problems ?? []).filter(x => !v.resolvedMdWarnings.has(x)), ...v.problems];
    const b = opts.v3, sm = b.summary && typeof b.summary === "object" ? b.summary : undefined;
    const swarm: SwarmMeta = { rankedEventIds: Array.isArray(sm?.rankedEventIds) ? sm!.rankedEventIds!.filter((x): x is string => typeof x === "string").map(x => v.eventIdAliases.get(x.toLowerCase()) ?? x) : undefined, warning: str(sm?.warning),
      parlay: b.parlay && typeof b.parlay === "object" ? b.parlay : undefined, methodology: b.methodology && typeof b.methodology === "object" ? b.methodology : undefined, delivery: str(b.delivery), researchCutoff: str(b.researchCutoff) };
    return { ...doc, events: v.events, structured: true, problems: problems.length ? problems : undefined, swarm };
  }
  if (!games.length) return doc;
  const extra: string[] = [];
  const events = games.map((g, i): DocEvent => {
    // V16.1.1: legacy games join a section by ESPN id, else a unique label match; never by position.
    const lab = doc.events.filter((e) => sameEvent(e.label, g.label ?? ""));
    const m = doc.events.find((e) => g.espnId && e.espnId === g.espnId) ?? (lab.length === 1 && games.filter((x) => sameEvent(lab[0].label, x.label ?? "")).length === 1 ? lab[0] : undefined);
    const sel = g.pick?.selection;
    const base: DocEvent = m ?? blank(i + 1, g.label ?? `Event ${i + 1}`);
    const okP = (v?: number) => { const x = asP(v); return x !== undefined && x >= 0 && x <= 1 ? x : undefined; };
    // Verified structured fields win over Markdown; the Markdown primary is used only when the JSON states none.
    const fromJson: Primary | undefined = sel ? { selection: sel, market: g.pick?.market, line: lineOf(g.pick?.line), period: str((g.pick as { period?: unknown } | undefined)?.period), settlement: str((g.pick as { rule?: unknown } | undefined)?.rule), probability: okP(g.probability), confidence: confLevel(str(g.confidence)) } : g.likelyWinner ? { selection: g.likelyWinner, market: "Winner", probability: okP(g.winnerProbability), confidence: confLevel(str(g.confidence)) } : undefined;
    if (fromJson && m?.primary && !sameName(m.primary.selection, fromJson.selection)) extra.push(`Event ${i + 1} (${g.label ?? ""}): the Markdown states “${m.primary.selection}” but the verified structured report states “${fromJson.selection}”. The structured value is shown.`);
    // The same selection (also when the Markdown names it in another language, "Canadiens de Montréal") keeps the
    // Markdown's wording; the verified JSON's probability wins when both state one.
    // V16.1.2: the same pick means the same selection AND market, line, unit, period and rule wherever both state them.
    const sameSel = !!(fromJson && m?.primary && samePick(m.primary, fromJson));
    if (fromJson && m?.primary && sameName(m.primary.selection, fromJson.selection) && !sameSel) extra.push(`Event ${i + 1} (${g.label ?? ""}): the Markdown states “${m.primary.selection}” for ${[m.primary.market, m.primary.line, m.primary.period].filter((x) => x !== undefined).join(" ")} but the verified structured report states it for ${[fromJson.market, fromJson.line, fromJson.period].filter((x) => x !== undefined).join(" ")}. The structured value is shown; check the original research.`);
    const primary = sameSel ? { ...m!.primary!, ...(fromJson!.probability !== undefined ? { probability: fromJson!.probability } : {}) } : fromJson ?? m?.primary;
    const prices = base.prices.length ? base.prices : (g.markets ?? []).map((x) => ({ market: x.market ?? "", line: lineOf((x as { line?: unknown }).line), outcome: x.selection ?? "", probability: asP(x.probability), book: x.sportsbook, decimal: typeof x.odds === "number" ? x.odds : numOf(String(x.odds ?? "")), implied: asP(x.bookmakerProbability), ev: x.value, prop: x.type === "player" }));
    const sources = base.sources.length ? base.sources : (g.sources ?? []).map((s) => (typeof s === "string" ? { label: s, url: s } : { label: s.title ?? s.url ?? "", url: s.url ?? "", at: s.accessedAt })).filter((s) => /^https?:/.test(s.url));
    return { ...base, n: i + 1, league: base.league ?? g.league, start: g.start ?? base.start, espnId: g.espnId ?? base.espnId, primary, explanation: fromJson && m?.primary && !sameSel ? undefined : base.explanation,
      verdict: base.verdict !== "unknown" ? base.verdict : pickVerdict(g), verdictText: base.verdictText,
      winner: base.winner ?? (g.likelyWinner ? { name: g.likelyWinner, probability: asP(g.winnerProbability), text: "" } : undefined),
      prices, sources,
      topics: { ...base.topics, support: base.topics.support.length ? base.topics.support : g.supporting ?? [], against: base.topics.against.length ? base.topics.against : g.opposing ?? [], risks: base.topics.risks.length ? base.topics.risks : [...(g.risks ?? []), ...(g.upsetRisk !== undefined && typeof g.upsetRisk === "string" ? [g.upsetRisk] : [])] } };
  });
  const problems = [...(doc.problems ?? []), ...extra];
  return { ...doc, events, structured: true, problems: problems.length ? problems : undefined };
}

/** American odds from a decimal price (a conversion of the stated price, not a new quote). */
export const american = (d?: number) => (d === undefined || d <= 1 ? undefined : d >= 2 ? `+${Math.round((d - 1) * 100)}` : `${Math.round(-100 / (d - 1))}`);
/** A decimal price at the precision it was delivered (1.336 stays 1.336), with at least two places. */
export const decText = (d?: number) => (d === undefined || !Number.isFinite(d) ? undefined : d.toFixed(2));
/** Market and selection compared as written: case, accents, spacing and punctuation aside ("Puck line" = "puck-line"). */
const mkey = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}.+-]+/gu, "");
/** Lines match only when both are stated and equal, or both absent; a missing line never matches a stated one. */
const sameLine = (a?: number, b?: number) => a === b;
/** A usable verified quote: finite decimal above 1, a named book and a parseable observation time. */
export const usablePrice = (q: { decimal?: number; book?: string; observedAt?: string }) =>
  typeof q.decimal === "number" && Number.isFinite(q.decimal) && q.decimal > 1 && !!q.book?.trim() && !!q.observedAt && !Number.isNaN(Date.parse(q.observedAt));
/**
 * The stated game-line price for the primary selection: the same market (with its line) and the same selection, or
 * the same structured market and outcome ids. A price from another market (regulation time, another total) never counts.
 */
export function primaryPrice(e: DocEvent): Price | undefined {
  return e.prices.find((p) => typeof p.decimal === "number" && Number.isFinite(p.decimal) && p.decimal > 1 && isPrimaryQuote(e, p));
}

/** The exact quote identity. Unlike forecast association, a missing line or required rule cannot match a priced bet. */
export function isPrimaryQuote(e: Pick<DocEvent, "primary">, p: Price): boolean {
  const P = e.primary;
  if (!P?.market || (P.key && p.key && P.key !== p.key)) return false;
  return sameForecastMarket(p.market, P.market) && mkey(p.outcome) === mkey(P.selection) && sameLine(p.line, P.line)
    && periodKey(p.period) === periodKey(P.period) && norm(p.unit ?? "") === norm(P.unit ?? "") && forecastSettlement(p.rule ?? "") === forecastSettlement(P.settlement ?? "");
}
/** "full" for an unstated or full-game period; otherwise the normalised period ("first period" = "1st period"). */
const periodKey = (s?: string) => {
  const x = (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\bfirst\b/g, "1st").replace(/\bsecond\b/g, "2nd").replace(/\bthird\b/g, "3rd").replace(/\bfourth\b/g, "4th").replace(/[^a-z0-9]+/g, "");
  return !x || /^(full|fullgame|fullmatch|fulltime|game|match|wholegame|ft)$/.test(x) || /^full(game|match)incl/.test(x) ? "full" : x;
};
export { periodKey };
/**
 * V18.1: the price row IS the primary selection: the same structured ids, else the same market and selection in the same
 * period (normalised; unstated = full game) and the same line wherever both state one.
 */
export function isPrimaryPrice(e: Pick<DocEvent, "primary">, p: Price) {
  const P = e.primary;
  if (!P) return false;
  if (P.key && p.key) return P.key === p.key;
  return mkey(p.outcome) === mkey(P.selection) && (!P.market || mkey(p.market) === mkey(P.market)) && (P.line === undefined || p.line === undefined || P.line === p.line) && periodKey(p.period) === periodKey(P.period)
    // V18.2: a settlement rule or unit stated on both sides must match (regulation-only is not the overtime-inclusive bet).
    && bothSame(p.unit, P.unit) && bothSame(p.rule, P.settlement);
}
const bothSame = (a?: string, b?: string) => !skey(a) || !skey(b) || skey(a) === skey(b);
/**
 * V16.2.2: a scope field the primary states must be stated identically by the quote (normalised); a quote that omits
 * it is not verified for the primary and stays a separate observation. A field the primary leaves unstated is not compared.
 */
const skey = (s?: string) => (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const optSame = (quote?: string, primary?: string) => !skey(primary) || skey(quote) === skey(primary);
/**
 * V16.2.1: one complete market identity for matching and filtering: market, outcome, line and period always; unit and
 * settlement rule wherever both state them. A full-game row never stands in for a first-period primary.
 */
function sameIdentity(p: Price, P: Primary) {
  const pp = p as Price & { unit?: string; period?: string; rule?: string };
  return mkey(p.outcome) === mkey(P.selection) && mkey(p.market) === mkey(P.market ?? "") && sameLine(p.line, P.line)
    && periodKey(pp.period) === periodKey(P.period) && optSame(pp.unit, P.unit) && optSame(pp.rule, P.settlement);
}
/**
 * V16.2.2: the same pick observed without a scope field the primary states (unit or settlement rule): not the verified
 * primary price, kept as a separate, labelled observation of the primary selection, never offered as an alternative.
 */
function samePickScopeUnstated(p: Price, P: Primary) {
  const pp = p as Price & { unit?: string; rule?: string };
  return !sameIdentity(p, P) && mkey(p.outcome) === mkey(P.selection) && mkey(p.market) === mkey(P.market ?? "") && sameLine(p.line, P.line)
    && periodKey(p.period) === periodKey(P.period) && (!skey(pp.unit) || optSame(pp.unit, P.unit)) && (!skey(pp.rule) || optSame(pp.rule, P.settlement));
}
/** Quotes of the primary selection that state less than the primary's scope (see samePickScopeUnstated). */
export const unverifiedPrimaryQuotes = (e: DocEvent) => (e.primary && !e.primary.key && e.primary.market ? e.prices.filter((p) => typeof p.decimal === "number" && p.decimal > 1 && samePickScopeUnstated(p, e.primary!)) : []);
const isPrimaryRow = (e: DocEvent, p: Price) => !!e.primary && (p.key && e.primary.key ? p.key === e.primary.key : !!e.primary.market && (sameIdentity(p, e.primary) || samePickScopeUnstated(p, e.primary)));
/** Other outcomes the Swarm priced, most probable first, excluding the primary selection itself. */
export const alternatives = (e: DocEvent) => e.prices.filter((p) => p.probability !== undefined && !isPrimaryRow(e, p)).sort((a, b) => (b.probability ?? 0) - (a.probability ?? 0));

/**
 * V16.1.2: one market specification for the card, alternatives, comparison table and PDF. The line is the stated
 * `line`/`lineText`, else the threshold written in the selection itself ("Montreal Canadiens +1.5", "Under 2.5");
 * a winner market has no line; anything else unstated stays "not stated". Nothing is computed or guessed.
 */
const NO_LINE_MKT = /^(moneyline|money line|match winner|winner|1x2|to win|outright|draw no bet|method of victory|both teams to score|double chance)\b/i;
export type Spec = { market?: string; line?: string; lineState: "stated" | "none" | "missing"; unit?: string; period?: string; rule?: string };
export function specOf(p: { market?: string; line?: number; lineText?: string; unit?: string; period?: string; rule?: string; settlement?: string; selection?: string; outcome?: string }): Spec {
  const sel = p.selection ?? p.outcome ?? "";
  const fromSel = /(?:^|\s)([+-]\d+(?:\.\d+)?)\s*$/.exec(sel)?.[1] ?? /^(?:over|under|o|u)\s+(\d+(?:\.\d+)?)\b/i.exec(sel)?.[1];
  const line = p.lineText ?? (p.line !== undefined ? `${p.line > 0 && /handicap|spread|puck|run line|line/i.test(p.market ?? "") ? "+" : ""}${p.line}` : fromSel);
  return { market: p.market, line, lineState: line !== undefined ? "stated" : NO_LINE_MKT.test(p.market ?? "") ? "none" : "missing", unit: p.unit, period: p.period, rule: p.rule ?? p.settlement };
}
/** "Total sets 2.5", "Puck line +1.5", "Moneyline": the market with its threshold, as one label. */
export function marketLabel(p: Parameters<typeof specOf>[0], name: (m?: string) => string | undefined = (m) => m) {
  const s = specOf(p);
  const m = name(s.market ? handicapDisplayMarket(s.market, p.selection ?? p.outcome ?? "") : undefined) ?? "";
  return s.line !== undefined && !m.includes(s.line) && !(p.selection ?? p.outcome ?? "").includes(s.line) ? `${m} ${s.line}${s.unit ? ` ${s.unit}` : ""}`.trim() : m;
}

/**
 * V18.2: the market-coverage audit every recommendation needs, structured or Markdown. Structured reports use
 * engine/report auditGaps (distinct sport-relevant market families, an analysed entry for every priced market, evidence
 * for every unavailable or excluded check). Markdown reports need a "Markets checked" entry with the same rules: at least
 * three distinct market families, a reason and an evidence URL for every unavailable or excluded market, and the ranked
 * market among the analysed ones. Purchased events with no delivered analysis are already NO BET.
 */
export function marketAudit(e: DocEvent): { gaps: string[]; analysed?: (p: Price) => boolean } {
  if (e.missing) return { gaps: [] };
  const k = (x: string) => norm(x).replace(/\s+/g, " ");
  if (e.audit?.strict) {
    const set = new Set((e.audit.analysed ?? []).map(k));
    return { gaps: e.audit.gaps, analysed: e.audit.analysed ? (p) => set.has(k(p.market)) || (!!p.key && set.has(k(p.key.split("/")[0]))) : undefined };
  }
  const items = e.marketsChecked ?? [];
  if (!items.length) return { gaps: ["markets checked were not recorded"] };
  const parsed = items.map((t) => {
    const name = t.split(/\s*(?:[:(]|\s[—–-]\s|https?:\/\/)/)[0].trim();
    const status = /unavailable|not available|not offered|no price|not priced|not listed/i.test(t) ? "unavailable" : /excluded|skipped|not checked|not analy[sz]ed|insufficient|thin data/i.test(t) ? "excluded" : "analysed";
    const url = /https?:\/\/\S+/.test(t), reason = t.replace(/https?:\/\/\S+/g, "").replace(name, "").replace(/unavailable|excluded|analy[sz]ed|[():;,—–-]/gi, "").trim();
    return { name, status, url, reason };
  });
  const gaps: string[] = [];
  const fam = new Set(parsed.map((x) => familyOf(x.name)));
  if (fam.size < 3) gaps.push(`only ${fam.size} distinct market famil${fam.size === 1 ? "y" : "ies"} recorded as checked (at least 3 required)`);
  const bad = parsed.filter((x) => x.status !== "analysed" && (!x.url || !x.reason));
  if (bad.length) gaps.push(`unavailable or excluded market${bad.length > 1 ? "s" : ""} without a reason and evidence URL: ${bad.map((x) => x.name).join(", ")}`);
  const ok = parsed.filter((x) => x.status === "analysed").map((x) => k(x.name)).filter(Boolean);
  return { gaps, analysed: (p) => ok.some((n) => n === k(p.market) || k(p.market).startsWith(`${n} `) || n.startsWith(`${k(p.market)} `)) };
}

/** V19.1: the report-wide research method and closing analysis, one projection for the web panel and the PDF. */
export const methodText = (doc: Pick<ReportDoc, "intro" | "tail">) => [doc.intro, doc.tail].filter(Boolean).join("\n\n").replace(/<\/?(details|summary)>/gi, "").trim();
