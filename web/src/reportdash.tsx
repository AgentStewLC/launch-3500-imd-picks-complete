/**
 * V15.1 visual report. Shows a delivered Swarm report as match cards: the primary forecast, its probability, the
 * confidence the Swarm stated, the verified price and the wagering verdict. Everything else the Swarm delivered sits
 * in closed panels below each card. Every number and sentence comes from the report (see reportdoc.ts).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { LANGS, LOCALES, useLang, useT, type Lang } from "./i18n";
import { leagueByName, pct, timeFmt } from "./games";
import { Markdown } from "./markdown";
import { condText, freshness, jointBounds, winningCondition } from "./conditions";
import { SPORTS20 } from "./sports";
import { reportPicks, displayPrices, pickPct, primaryQuote, utcText, HISTORICAL_NOTE, type EventPicks } from "./toppicks";
import { ForecastCards } from "./forecastCardsView";
import { forecastCards } from "./forecastCards";
import { originalResearchText, reportReadiness } from "./reportReadiness";
import { CardPicks, PicksBoard } from "./toppicksboard";
import { verdictOf } from "./verdict";
import { canSharePdf, isIOS, savePdf, sharePdf, type PdfFile } from "./reportpdf";
import { alternatives, american, customerNote, customerText, decText, marketLabel, methodText, unverifiedPrimaryQuotes, sameEvent, specOf, type DocEvent, type Price, type ReportDoc, type Verdict } from "./reportdoc";

/** One colour per sport; DESIGN.md lists them. Unknown leagues use the brand mint. */
export const SPORT_COLOR: Record<string, string> = { ...Object.fromEntries(SPORTS20.map((s) => [s.name, s.color])), NHL: "#38BDF8", NBA: "#FB923C", NFL: "#A78BFA", MLB: "#F87171", UFC: "#FACC15", Football: "#84CC16", Tennis: "#E879F9", Cricket: "#2DD4BF" };
export const sportOf = (league?: string) => {
  if (!league) return undefined;
  const l = leagueByName(league);
  if (l) return l.sport;
  if (/soccer|premier|liga|serie a|bundesliga|ligue|mls|uefa|champions/i.test(league)) return "Football";
  if (/atp|wta|tennis/i.test(league)) return "Tennis";
  if (/ipl|t20|odi|test|cricket|bbl/i.test(league)) return "Cricket";
  if (/golf|pga|lpga|dp world/i.test(league)) return "Golf";
  if (/formula|\bf1\b|motogp|nascar|indycar|grand prix/i.test(league)) return "Motorsports";
  if (/rugby|six nations|super rugby|nrl/i.test(league)) return "Rugby";
  if (/volleyball|vnl/i.test(league)) return "Volleyball";
  return league.toUpperCase() in SPORT_COLOR ? league.toUpperCase() : undefined;
};
/** V20.1: sport and competition as the card and the PDF both print them ("Tennis · WTA 125"). */
export const eventMeta = (t: (s: string) => string, league?: string) => { const s = sportOf(league); return [s && s.toLowerCase() !== (league ?? "").toLowerCase() ? t(s) : undefined, league].filter(Boolean).join(" · "); };
export const colorOf = (league?: string) => SPORT_COLOR[sportOf(league) ?? ""] ?? "#40E5AC";

type Sent = { league: string; label: string; start: string; path?: string; espnId?: string };
const ESPN = "https://site.api.espn.com/apis/site/v2/sports";
const logoCache = new Map<string, Promise<Record<string, string>>>();
const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Team logos (or athlete flags) for one event from ESPN's public summary, keyed by normalised name. Empty on failure. */
function useLogos(path?: string, id?: string) {
  const [logos, setLogos] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!path || !id) return;
    const k = `${path}/${id}`;
    if (!logoCache.has(k)) logoCache.set(k, fetch(`${ESPN}/${path}/summary?event=${id}`).then((r) => (r.ok ? r.json() : {})).then((j: { header?: { competitions?: { competitors?: { team?: { displayName?: string; logos?: { href?: string }[]; logo?: string }; athlete?: { displayName?: string; flag?: { href?: string } } }[] }[] } }) => {
      const out: Record<string, string> = {};
      for (const c of j.header?.competitions?.[0]?.competitors ?? []) { const n = c.team?.displayName ?? c.athlete?.displayName; const u = c.team?.logos?.[0]?.href ?? c.team?.logo ?? c.athlete?.flag?.href; if (n && u && /^https:\/\//.test(u)) out[norm(n)] = u; }
      return out;
    }).catch(() => ({})));
    let live = true; logoCache.get(k)!.then((x) => live && setLogos(x));
    return () => { live = false; };
  }, [path, id]);
  return logos;
}
function Crest({ name, src, color }: { name: string; src?: string; color: string }) {
  const [bad, setBad] = useState(false);
  const initials = name.split(/\s+/).filter((w) => /^[A-Za-zÀ-ÿ]/.test(w)).slice(-2).map((w) => w[0]).join("").toUpperCase() || "?";
  return <span className="crest" style={{ "--c": color } as CSSProperties}>{src && !bad ? <img src={src} alt="" width={44} height={44} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /> : <span aria-hidden="true">{initials}</span>}</span>;
}

export const VERDICT: Record<Verdict, { label: string; cls: string; hint: string }> = {
  pick: { label: "Wager supported", cls: "v-pick", hint: "The Swarm's verdict supports a wager on this selection." },
  lean: { label: "Lean only", cls: "v-lean", hint: "A directional view with material uncertainty. Not a full wager recommendation." },
  "no-pick": { label: "No wager", cls: "v-none", hint: "The forecast stands; the Swarm does not recommend a wager." },
  insufficient: { label: "Insufficient evidence", cls: "v-none", hint: "The Swarm did not find enough reliable evidence for a forecast." },
  unknown: { label: "Verdict not stated", cls: "v-none", hint: "This report does not state a wagering verdict for this event." },
};
const CONF = (c?: string) => (!c ? 0 : /very high|high/i.test(c) ? 3 : /medium|moderate/i.test(c) ? 2 : /low/i.test(c) ? 1 : 0);
/** Interface market names the Swarm uses, shown in the reader's language; the line and anything else stay as written. */
export const MARKETS = ["Moneyline", "Puck line", "Run line", "Point spread", "Spread", "Total", "Totals", "Winner", "Match winner", "Draw no bet", "Both teams to score", "Double chance", "Method of victory", "Handicap", "Probability only"];
export const marketText = (t: (s: string) => string, m?: string) => {
  if (!m) return m;
  const k = MARKETS.find((x) => m.toLowerCase() === x.toLowerCase() || m.toLowerCase().startsWith(`${x.toLowerCase()} `));
  return k ? t(k) + m.slice(k.length) : m;
};
/** The report language as a name in the reader's language ("anglais" in French), never a bare code like "en". */
export const langName = (code: string, ui: Lang) => {
  try { const n = new Intl.DisplayNames([LOCALES[ui] ?? ui], { type: "language" }).of(code); if (n && n.toLowerCase() !== code.toLowerCase()) return n; } catch { /* unsupported code or engine */ }
  return LANGS.find((l) => l.id === code)?.label ?? code;
};
/** V16.1.2: the second line of every market cell: period and settlement rule, "not stated" when absent. */
export const specRest = (t: (s: string) => string, p: Parameters<typeof specOf>[0]) => { const s = specOf(p); return `${t("Period")}: ${s.period ?? t("not stated")} · ${t("Rule")}: ${s.rule ?? t("not stated")}`; };
export const lineCell = (t: (s: string) => string, p: Parameters<typeof specOf>[0]) => { const s = specOf(p); return s.lineState === "stated" ? `${s.line}${s.unit ? ` ${s.unit}` : ""}` : s.lineState === "none" ? t("No line") : t("not stated"); };
export const evText = (x?: number) => (x === undefined ? "–" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`);

function Bar({ p, range, color, label }: { p?: number; range?: [number, number]; color: string; label: string }) {
  const t = useT();
  if (p === undefined) return <p className="fine">{t("Probability not stated")}</p>;
  return (
    <div className="pbar" role="img" aria-label={`${label}: ${pct(p, 1)}${range ? `, ${t("range {a}–{b}", { a: pct(range[0], 1), b: pct(range[1], 1) })}` : ""}`} style={{ "--c": color, "--p": p } as CSSProperties}>
      {range && <span className="pbar-range" style={{ insetInlineStart: `${range[0] * 100}%`, width: `${(range[1] - range[0]) * 100}%` }} />}
      <span className="pbar-fill" />
    </div>
  );
}

function Panel({ title, n, children, open }: { title: string; n?: number; children: ReactNode; open?: boolean }) {
  return <details className="rpanel" open={open}><summary><span>{title}</span>{n !== undefined && <span className="rpanel-n num">{n}</span>}</summary><div className="rpanel-body">{children}</div></details>;
}
const Said = ({ list, lang }: { list: string[]; lang: string }) => <ul className="said" lang={lang}>{[...new Set(list)].map((s, i) => <li key={i}>{s}</li>)}</ul>;

function PriceTable({ list, name }: { list: Price[]; name: string }) {
  const t = useT();
  return (
    <div className="table-scroll" role="region" aria-label={name} tabIndex={0}><table className="ptable">
      <thead><tr><th scope="col">{t("Market")}</th><th scope="col">{t("Outcome")}</th><th scope="col">{t("Swarm")}</th><th scope="col">{t("Bookmaker")}</th><th scope="col">{t("Decimal")}</th><th scope="col">{t("American")}</th><th scope="col">{t("Implied")}</th><th scope="col">{t("Value")}</th></tr></thead>
      <tbody>{list.map((p, i) => <tr key={i}><td>{marketLabel(p, (m) => marketText(t, m))}<span className="block fine">{specRest(t, p)}</span></td><td className="strong">{p.outcome}</td><td className="num">{p.probability !== undefined ? pct(p.probability, 1) : "–"}</td><td>{p.book ?? "–"}{p.at && <span className="block fine num">{p.at}</span>}</td><td className="num">{decText(p.decimal) ?? "–"}</td><td className="num">{american(p.decimal) ?? "–"}</td><td className="num">{p.implied !== undefined ? pct(p.implied, 1) : "–"}</td><td className={`num ${p.ev === undefined ? "" : p.ev >= 0 ? "good-t" : "bad-t"}`}>{p.valueNote ? t(p.valueNote) : evText(p.ev)}</td></tr>)}</tbody>
    </table></div>
  );
}

const hostOf = (u: string) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return u; } };

/** V20: the final verdict, the same object the PDF draws (verdict.ts): pick, figures, the Swarm's reason and risks. */
function VerdictBox({ x, lang, preliminary }: { x?: EventPicks; lang: string; preliminary?: boolean }) {
  const t = useT();
  const v = verdictOf(t, x, { preliminary });
  if (!v) return null;
  return (
    <section className="fverdict" aria-label={t("Final verdict")}>
      <h4 className="fverdict-h">{t("Final verdict")}</h4>
      <p className="fverdict-pick">{v.pick}</p>
      <p className="fverdict-fig num">{v.figures}</p>
      {v.why && <p lang={lang}><span className="strong">{t("Why the Swarm selected this pick")}:</span> {v.why}</p>}
      <p className="strong bad-t">{t("Main risks")}</p>
      <ul className="dots" lang={lang}>{v.risks.map((r, i) => <li key={i}>{r}</li>)}</ul>
      {v.notes.map((n, i) => <p key={i} className="fine">{n}</p>)}
    </section>
  );
}

function MatchCard({ e, sent, lang, foreign, active, doc, picks, preliminary }: { e: DocEvent; sent?: Sent; lang: string; foreign: boolean; active: boolean; doc: ReportDoc; picks?: EventPicks; preliminary?: boolean }) {
  const t = useT();
  const league = e.league ?? sent?.league;
  const color = colorOf(league);
  const sport = sportOf(league);
  const logos = useLogos(sent?.path, e.espnId ?? sent?.espnId);
  // V19.4: the same price window as the ranked cards: a stale observation is labelled historical and gets no value.
  const pq = primaryQuote(e, doc.cutoff), price = pq.price, hist = pq.historical;
  const loose = price || hist ? [] : unverifiedPrimaryQuotes(e);
  const alts = alternatives(e);
  const display = displayPrices(e, doc.cutoff), games = display.filter((p) => !p.prop), props = display.filter((p) => p.prop);
  const books = new Set(e.prices.map((p) => p.book).filter(Boolean));
  const conf = CONF(e.primary?.confidence);
  const start = e.start ?? sent?.start;
  const why = e.explanation ?? e.topics.support[0];
  // V16: the "why" paragraph is the Swarm's own words, cut to at most three sentences; never written by the site.
  const short = why ? why.split(/(?<=[.!?。।])\s+/).slice(0, 3).join(" ") : undefined;
  // V16.4 revision: a field the localized report lacked comes from the English report.json and is labelled as English.
  const en = (f: NonNullable<DocEvent["enFields"]>[number]) => lang !== "en" && !!e.enFields?.includes(f);
  const enWhy = e.explanation ? en("explanation") : en("support");
  const enFact = e.topics.support[0] ? en("support") : false;
  const enDoubt = e.topics.risks[0] ? en("risks") : en("against");
  const cond = e.primary ? winningCondition(e.primary.market, e.primary.selection, { line: e.primary.line, sport: sport ?? league, kind: e.primary.kind, settlement: e.primary.settlement }) : undefined;
  const fresh = freshness(price?.at);
  // V19.5: extracted labels (Tier, Verdict, …) pass through the same customer-facing normalization as the full section.
  const extra = e.notes.filter((x) => x.label && !/^probability and price$/i.test(x.label)).map(customerNote);
  // V16.1: the facts and the main uncertainty stay visible under the explanation (the Swarm's own sentences).
  const fact = e.topics.support[0] ?? e.findings[0];
  const doubt = e.topics.risks[0] ?? e.topics.against[0];
  const reportSources = doc.sources ?? [];
  // V16.4 revision: up to three sources of this event (report-wide ones when the event lists none) stay visible on the card.
  const lead = (e.sources.length ? e.sources : reportSources).slice(0, 3);
  const all = e.sources.length + reportSources.length;
  const unavailable = !price && e.prices.some((p) => p.unavailable && e.primary && p.outcome === e.primary.selection) ? e.prices.find((p) => p.unavailable && p.outcome === e.primary!.selection)!.unavailable : undefined;
  return (
    <li id={`ev-${e.n}`} className={`mcard${active ? " is-active" : ""}`} style={{ "--c": color } as CSSProperties} tabIndex={-1}>
      <div className="mcard-top">
        <span className="mcard-n num" aria-hidden="true">{e.n}</span>
        <span className="sport-chip">{eventMeta(t, league) || t("Event")}</span>
        {start && <time className="fine num" dateTime={start}>{Number.isNaN(Date.parse(start)) ? start : timeFmt(start)}</time>}
      </div>
      <h3 className="mcard-title">
        {e.sides.length === 2 ? <span className="vs">
          <span className="side"><Crest name={e.sides[0]} src={logos[norm(e.sides[0])]} color={color} /><span>{e.sides[0]}</span></span>
          <span className="vs-x fine" aria-hidden="true">{/ at /i.test(e.label) ? "@" : "vs"}</span>
          <span className="side"><Crest name={e.sides[1]} src={logos[norm(e.sides[1])]} color={color} /><span>{e.sides[1]}</span></span>
        </span> : e.label}
        {e.sides.length === 2 && <span className="sr">{e.label}</span>}
      </h3>

      {/* V19: BEST PICK #1 and the ranked alternatives lead the card (same picks as the board and the PDF). */}
      <CardPicks x={picks} />
      <div className="rprimary">
        <p className="fine">{t("Primary Swarm prediction")}{sport ? ` · ${t(sport)}` : ""}</p>
        {e.primary ? <>
          <p className="primary-pick"><span className="strong">{e.primary.selection}</span>{e.primary.market && <span className="muted"> · {marketLabel(e.primary, (m) => marketText(t, m))}</span>}<span className="primary-p num">{e.primary.probability !== undefined ? pct(e.primary.probability, 1) : ""}</span></p>
          <dl className="mkt-spec">
            <div><dt>{t("Market")}</dt><dd>{marketText(t, e.primary.market) ?? t("not stated")}</dd></div>
            <div><dt>{t("Selection")}</dt><dd>{e.primary.selection}</dd></div>
            <div><dt>{t("Line")}</dt><dd className="num">{lineCell(t, e.primary)}</dd></div>
            <div><dt>{t("Period")}</dt><dd>{e.primary.period ?? t("not stated")}</dd></div>
            <div><dt>{t("Rule")}</dt><dd lang={e.primary.settlement ? lang : undefined}>{e.primary.settlement ?? t("not stated")}</dd></div>
          </dl>
          <Bar p={e.primary.probability} range={e.primary.range} color={color} label={e.primary.selection} />
          <div className="primary-meta">
            {e.primary.range && <span className="fine num">{t("Range {a}–{b}", { a: pct(e.primary.range[0], 1), b: pct(e.primary.range[1], 1) })}</span>}
            {doc.uncalibrated && <span className="chip-unc fine">{t("Uncalibrated estimate")}</span>}
            {e.primary.evidence && <span className="fine">{t("Evidence: {e}", { e: t(e.primary.evidence) })}</span>}
            <span className="conf" aria-label={t("Confidence: {c}", { c: e.primary.confidence ? t(e.primary.confidence) : t("not stated") })}><span className="fine">{t("Confidence")}</span><span className="dots3" aria-hidden="true">{[1, 2, 3].map((k) => <i key={k} className={k <= conf ? "on" : ""} />)}</span><span className="fine">{e.primary.confidence ? t(e.primary.confidence) : t("not stated")}</span></span>
          </div>
          {e.primary.settlement ? <p className="wincond"><span className="strong">{t("How it wins")}:</span> <span lang={lang}>{e.primary.settlement}</span></p>
            : cond && <p className="wincond"><span className="strong">{t("How it wins")}:</span> {condText(cond, t)}</p>}
        </> : <p className="muted">{t("No primary prediction is stated for this event.")}</p>}
      </div>

      <div className="odds-row">
        {!price && hist ? <><dl className="odds">
          <div><dt>{hist.book ?? t("Bookmaker")}</dt><dd className="num strong">{decText(hist.decimal)} <span className="muted">({american(hist.decimal)})</span></dd></div>
          <div><dt>{t("Value")}</dt><dd className="num">{t(HISTORICAL_NOTE)}</dd></div>
        </dl><p className="fine num odds-at">{t("Historical price, observed {d}", { d: utcText(hist.at!) })}</p></> : price ? <><dl className="odds">
          <div><dt>{price.book ?? t("Bookmaker")}</dt><dd className="num strong">{decText(price.decimal)} <span className="muted">({american(price.decimal)})</span></dd></div>
          <div><dt>{t("Implied")}</dt><dd className="num">{price.implied !== undefined ? pct(price.implied, 1) : "–"}</dd></div>
          <div><dt>{t("Value")}</dt><dd className={`num ${price.ev === undefined ? "" : price.ev >= 0 ? "good-t" : "bad-t"}`}>{evText(price.ev)}</dd></div>
        </dl>{price.at && <p className="fine num odds-at">{t("Observed {d}", { d: Number.isNaN(Date.parse(price.at)) ? price.at : timeFmt(price.at) })}{fresh ? ` · ${t("{n} min old", { n: fresh.minutes })}` : ""}</p>}</> : <p className="fine odds-none">{e.canon?.picks.some(p => p.rank === 1 && p.decimal !== undefined) ? t("No verified price for this selection in the report.") : <><span className="strong">{t("Bookmaker odds unavailable")}</span> · {unavailable ? t("The report observed no price for this selection ({w}).", { w: unavailable }) : t("No verified price for this selection in the report.")}</>}</p>}
        {loose.length > 0 && <p className="fine">{t("Also observed for this selection without its settlement rule, so not used as the verified price:")} {loose.map((q) => `${q.book ?? t("Bookmaker")} ${decText(q.decimal)} (${american(q.decimal)})`).join(" · ")}</p>}
      </div>

      {short && <div className="why-box"><h4>{t("Why the Swarm chose this")}</h4><p className="why" lang={enWhy ? "en" : lang}>{short}{enWhy ? <span className="untranslated fine"> {t("In English: the report has no translation of this text")}</span> : foreign && <span className="untranslated fine"> {t("Not translated")}</span>}</p>
        {fact && fact !== short && <p className="why-line" lang={enFact ? "en" : lang}><span className="strong good-t">{t("Key fact")}:</span> {fact}{enFact && <span className="untranslated fine"> {t("In English")}</span>}</p>}
        {doubt && <p className="why-line" lang={enDoubt ? "en" : lang}><span className="strong warn-t">{t("Main uncertainty")}:</span> {doubt}{enDoubt && <span className="untranslated fine"> {t("In English")}</span>}</p>}</div>}
      {/* V16.4 revision: the forecast's own sources are always visible (name and observation time); the complete
          bibliography stays in the Sources panel below. */}
      {lead.length > 0 && <div className="lead-srcs"><h4>{t("Sources for this forecast")}</h4>
        <ul className="srcs">{lead.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>{s.at && <span className="fine num"> · {s.at}</span>}{s.scope === "report" && <span className="fine"> · {t("Report-wide source")}</span>}</li>)}</ul>
        {all > lead.length && <p className="fine">{t("{n} more in Sources below.", { n: all - lead.length })}</p>}</div>}

      <div className="panels">
        {(alts.length > 0 || e.winner) && <Panel title={t("Alternative predictions")} n={alts.length}>
          {e.winner && e.winner.name !== e.primary?.selection && <p lang={lang}><span className="strong">{t("Most probable winner")}:</span> {e.winner.name}{e.winner.probability !== undefined ? ` · ${pct(e.winner.probability, 1)}` : ""}</p>}
          {e.winner?.text && <p className="fine" lang={lang}>{e.winner.text}</p>}
          <ul className="alts">{alts.slice(0, 12).map((p, i) => <li key={i}><span><span className="strong">{p.outcome}</span> <span className="muted">· {marketLabel(p, (m) => marketText(t, m))}</span><span className="block fine">{specRest(t, p)}{p.book ? ` · ${p.book}${p.at ? ` ${p.at}` : ""}` : ""}</span></span><span className="num">{pct(p.probability, 1)}</span><Bar p={p.probability} range={p.range} color={color} label={`${p.market} ${p.outcome}`} /></li>)}</ul>
          {alts.length > 12 && <p className="fine">{t("{n} more outcomes are in the bookmaker comparison.", { n: alts.length - 12 })}</p>}
        </Panel>}
        {(e.prices.length > 0 || e.topics.momentum.length > 0 || e.topics.injuries.length > 0 || e.findings.length > 0 || e.topics.support.length > 0) && <h4 className="stat-h">{t("Statistical analysis")}</h4>}
        {e.prices.length > 0 && <Panel title={t("Bookmaker comparison")} n={e.prices.length}>
          <p className="fine">{t("Recorded prices as stated in the report ({b}). They are snapshots, not live prices. American odds are converted from the decimal price.", { b: [...books].join(", ") || t("bookmaker not stated") })}</p>
          {games.length > 0 && <><h4>{t("Game markets")}</h4><PriceTable list={games} name={`${t("Game markets")} · ${e.label}`} /></>}
          {props.length > 0 && <details className="sub"><summary>{t("Player markets ({n})", { n: props.length })}</summary><PriceTable list={props} name={`${t("Player markets ({n})", { n: props.length })} · ${e.label}`} /></details>}
        </Panel>}
        {e.topics.momentum.length > 0 && <Panel title={t("Momentum and previous meetings")} n={e.topics.momentum.length}><Said list={e.topics.momentum} lang={lang} /></Panel>}
        {e.topics.injuries.length > 0 && <Panel title={t("Lineups, injuries and news")} n={e.topics.injuries.length}><Said list={e.topics.injuries} lang={lang} /></Panel>}
        {(e.findings.length > 0 || e.topics.risks.length > 0 || e.topics.support.length > 0) && <Panel title={t("Strengths, weaknesses and risks")}>
          {e.topics.support.length > 0 && <><h4 className="good-t">{t("Supporting evidence")}</h4><Said list={e.topics.support} lang={lang} /></>}
          {e.topics.against.length > 0 && <><h4 className="warn-t">{t("Evidence against")}</h4><Said list={e.topics.against} lang={lang} /></>}
          {e.findings.length > 0 && <><h4>{t("Key findings")}</h4><Said list={e.findings} lang={lang} /></>}
          {e.topics.risks.length > 0 && <><h4 className="bad-t">{t("Risks and uncertainty")}</h4><Said list={e.topics.risks} lang={lang} /></>}
        </Panel>}
        <Panel title={t("Complete Swarm analysis")}>
          {e.explanation && <p lang={lang}>{e.explanation}</p>}
          {!e.explanation && e.md === "" && <p className="fine">{t("This report states no written analysis for this event beyond the figures above.")}</p>}
          {extra.map((x, i) => <div key={i} className="note-block" lang={lang}><h4>{x.label}</h4><p>{x.text}</p></div>)}
          {!!e.coverage?.length && <><h4>{t("Markets checked")}</h4><div className="table-scroll" role="region" aria-label={`${t("Markets checked")} · ${e.label}`} tabIndex={0}><table className="ptable"><caption className="sr">{`${t("Markets checked")} · ${e.label}`}</caption>
            <thead><tr><th scope="col">{t("Market")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Reason")}</th><th scope="col">{t("Source")}</th></tr></thead>
            <tbody>{e.coverage.map((c, i) => <tr key={i}><td>{c.market}</td><td>{t(c.status || "not stated")}</td><td lang={lang}>{c.reason ?? "–"}</td><td>{c.url ? <a href={c.url} target="_blank" rel="noreferrer">{hostOf(c.url)}</a> : "–"}</td></tr>)}</tbody></table></div></>}
          {e.md && <details className="sub"><summary>{t("Full section as delivered")}</summary><div className="report-text" lang={lang}><Markdown text={customerText(e.md).replace(/<\/?(details|summary)>/gi, "")} /></div></details>}
        </Panel>
        {!!doc.gaps?.length && <Panel title={t("Research gaps stated by the Swarm")} n={doc.gaps.length}><Said list={doc.gaps} lang={lang} /></Panel>}
        <VerdictBox x={picks} lang={lang} preliminary={preliminary} />
        {(e.sources.length + reportSources.length) > 0 && <Panel title={t("Sources")} n={e.sources.length + reportSources.length}><ul className="srcs">{[...e.sources, ...reportSources].map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>{s.at && <span className="fine num"> · {s.at}</span>}{s.scope === "report" && <span className="fine"> · {t("Report-wide source")}</span>}</li>)}</ul></Panel>}
      </div>
    </li>
  );
}

/**
 * V20.1: one PDF export per report page. Every Download PDF button on the page runs this handler and shares its state:
 * progress, the finished file (Save / Open / Share), and an error with a retry, shown where the reader tapped. The
 * object URL of a finished file is released here, when a new file replaces it or the page closes.
 */
export type PdfExport = { ready: boolean; state: "idle" | "busy" | "err"; file?: PdfFile; err: string; at: string; run: (at: string) => void };
export function usePdfExport(make?: () => Promise<PdfFile>): PdfExport {
  const [state, setState] = useState<PdfExport["state"]>("idle");
  const [file, setFile] = useState<PdfFile>();
  const [err, setErr] = useState("");
  const [at, setAt] = useState("head");
  const busy = useRef(false);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  const run = (where: string) => {
    if (!make || busy.current) return;
    busy.current = true; setAt(where); setState("busy"); setErr("");
    // Yield one frame so "Preparing PDF…" paints before the pages are drawn.
    requestAnimationFrame(() => make().then((f) => { busy.current = false; setFile(f); setState("idle"); if (!isIOS()) savePdf(f); },
      (e) => { busy.current = false; console.error("PDF export failed", e); setErr(String((e as Error)?.message ?? e).slice(0, 160)); setState("err"); }));
  };
  return { ready: !!make, state, file, err, at, run };
}
/** The Download PDF button of one location ("head", "foot") of the shared export. */
export function PdfButton({ x, at, className = "btn primary small no-print" }: { x: PdfExport; at: string; className?: string }) {
  const t = useT();
  if (!x.ready) return null;
  return <button className={className} onClick={() => x.run(at)} disabled={x.state === "busy"} aria-busy={x.state === "busy"}>{t(x.state === "busy" ? "Preparing PDF…" : "Download PDF")}</button>;
}
/** Progress, the finished file and the error with retry, under the button the reader used. */
export function PdfStatus({ x, at, printable = true }: { x: PdfExport; at: string; printable?: boolean }) {
  const t = useT();
  if (!x.ready || x.at !== at) return null;
  if (x.state === "busy") return <p className="fine no-print" role="status">{t("Preparing PDF…")}</p>;
  if (x.state === "err") return <p className="note err no-print" role="alert">{printable ? t("The PDF could not be prepared in this browser. Use Print report under Verification and downloads.") : t("The PDF could not be prepared. Try Download PDF again.")}{x.err && <span className="block fine">{t("Error detail: {e}", { e: x.err })}</span>} <button type="button" className="btn ghost small" onClick={() => x.run(at)}>{t("Retry")}</button></p>;
  const f = x.file;
  if (!f) return null;
  return <div className="pdf-ready no-print" role="status">
    <span className="fine num">{t("PDF ready: {n} pages, {s} KB.", { n: f.pages, s: Math.round(f.bytes / 1024) })}</span>
    <a className="btn primary small" href={f.url} download={f.name}>{t("Save PDF")}</a>
    <a className="btn ghost small" href={f.url} target="_blank" rel="noopener">{t("Open PDF")}</a>
    {canSharePdf(f) && <button className="btn ghost small" onClick={() => void sharePdf(f).catch(() => undefined)}>{t("Share PDF")}</button>}
  </div>;
}

export function ReportDashboard({ doc, sent = [], reportLang = "en", title, reportId, onPdf, pdfx, share, printable = true, status, preliminary, originalText, originalLang }: { doc: ReportDoc; sent?: Sent[]; reportLang?: string; title?: string; reportId?: string; onPdf?: () => Promise<PdfFile>;
  /** The verified original text, kept readable when the card reader cannot recover a forecast. */ originalText?: string; originalLang?: string;
  /** V20.1: the page's shared PDF export (ReportView), so this header button and the one under Verification and downloads are one. */ pdfx?: PdfExport;
  /** V20.1: research recovered before its verification stage; the final verdicts say verification did not run. */ preliminary?: boolean; share?: ReactNode;
  /** V19.1: false where the page has no "Print report" control (recovered research): the PDF error then points to the retry. */ printable?: boolean;
  /** V19.1: a compact delivery status shown under the title (recovered research). */ status?: ReactNode }) {
  const t = useT();
  const lang = useLang();
  const foreign = reportLang !== lang && !(reportLang === "en" && lang === "en-NG");
  const [active, setActive] = useState(1);
  const [allOpen, setAllOpen] = useState(false);
  // V21.1: the event numbers the board's filters show (null = no filter); navigation and detail cards follow it.
  const [visible, setVisible] = useState<number[] | null>(null);
  const shown = (e: DocEvent) => !visible || visible.includes(e.n);
  // V20: the finished file stays available (Save / Open / Share) until a new one replaces it or the page closes.
  const ownPdf = usePdfExport(pdfx ? undefined : onPdf), px = pdfx ?? ownPdf;
  const root = useRef<HTMLDivElement>(null);
  const ev = doc.events;
  const stats = useMemo(() => {
    const withP = ev.filter((e) => e.primary?.probability !== undefined);
    const strongest = withP.reduce<DocEvent | undefined>((m, e) => (!m || e.primary!.probability! > m.primary!.probability! ? e : m), undefined);
    const weakest = withP.reduce<DocEvent | undefined>((m, e) => (!m || e.primary!.probability! < m.primary!.probability! ? e : m), undefined);
    const sports = [...new Set(ev.map((e, i) => sportOf(e.league ?? sent[i]?.league) ?? e.league ?? sent[i]?.league).filter(Boolean))] as string[];
    return { strongest, weakest: withP.length > 1 ? weakest : undefined, sports };
  }, [ev, sent]);
  const sentOf = (e: DocEvent, i: number) => sent.find((s) => (e.espnId && s.espnId === e.espnId) || sameEvent(s.label, e.label)) ?? (sent.length === ev.length ? sent[i] : undefined);
  const go = (n: number) => { setActive(n); const el = document.getElementById(`ev-${n}`); el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); el?.focus({ preventScroll: true }); };
  const toggleAll = () => { const open = !allOpen; root.current?.querySelectorAll<HTMLDetailsElement>("details.rpanel").forEach((d) => { d.open = open; }); setAllOpen(open); };
  // V16 overview: approximate combined odds of the primary forecasts (only when every one has a verified price) and
  // the Fréchet bounds on all of them winning; the independence product is shown as a labelled assumption.
  const pk = useMemo(() => reportPicks(doc), [doc]);
  const readiness = useMemo(() => reportReadiness(pk), [pk]);
  const researchText = originalResearchText(doc, originalText);
  const combo = useMemo(() => {
    const cards = forecastCards(t, pk, doc.cutoff);
    return { c: cards.combined, j: jointBounds(cards.legs.map(l => l.primary?.probability)), partial: cards.partial, missingEvents: cards.missingEvents };
  }, [pk, doc.cutoff, t]);
  const picksOf = (n: number) => pk.events.find((x) => x.e.n === n);
  const best = (e: DocEvent) => picksOf(e.n)?.picks[0];
  if (!ev.length) return null;
  // V19.1: a partial delivery is a delivery status (with the missing events named), never a betting verdict.
  const partial = doc.purchased !== undefined && doc.delivered !== undefined && doc.delivered < doc.purchased;
  const problems = (doc.problems ?? []).filter((p) => !(partial && /^Analysis delivered for \d+ of \d+ purchased events/.test(p)));
  return (
    <div className="rdash" id={reportId ? `report-${reportId}` : undefined} ref={root}>
      <div className="print-head" aria-hidden="true"><span className="logo-word">IMD <span className="logo-accent">PICKS</span></span><span className="fine">{t("Swarm report")}{reportId ? ` · ${reportId.slice(0, 10)}…` : ""}{doc.prepared ? ` · ${doc.prepared}` : ""}</span></div>
      <header className="rhead">
        {/* V19.4: the short title and Download PDF share one row; the meta line carries a compact delivery status, so
            BEST PICK #1 and its selection follow directly on the first phone screen (320 x 700 and up). */}
        <div className="rhead-top">
          <h1 id="rs-h" className="page-h">{doc.title ?? title ?? t("Swarm report")}</h1>
          <PdfButton x={px} at="head" />
        </div>
        <p className="fine">{t("{n} events", { n: ev.length })}{doc.prepared ? ` · ${t("Prepared {d}", { d: Number.isNaN(Date.parse(doc.prepared)) ? doc.prepared : timeFmt(doc.prepared) })}` : ""}{stats.sports.length ? ` · ${stats.sports.map((s) => t(s)).join(", ")}` : ""}{status ? <> · {status}</> : null}</p>
        <PdfStatus x={px} at="head" printable={printable} />
        {/* V19.1: reading problems stay one tap away, so BEST PICK #1 and the PDF action share the first phone screen. */}
        {/* V19.5: the delivery count stays in the header on one line; the missing fixtures sit in a collapsed list, so a
            partial paid report also opens on BEST PICK #1. Each missing event keeps its own Analysis unavailable row. */}
        {partial && !readiness.hasIssues && <details className="note warn rproblems rmissing" role="status"><summary className="strong">{t("Analysis delivered for {d} of {p} purchased events.", { d: doc.delivered!, p: doc.purchased! })}</summary><p className="fine">{t("Still missing:")}</p><ul>{ev.filter((e) => e.missing).map((e) => <li key={e.n}>{e.label}</li>)}</ul></details>}
        {!!problems.length && !readiness.hasIssues && <p className="fine">{t("Research is readable for {n} of {m} events.", { n: readiness.readable, m: readiness.total })}</p>}
      </header>
      {readiness.hasIssues && <section className="report-readiness" data-report-state={readiness.state} role="status">
        <h2>{t(readiness.state === "unavailable" ? "Report needs attention" : "Partial report")}</h2>
        <p className="strong">{t("Research is readable for {n} of {m} events.", { n: readiness.readable, m: readiness.total })}</p>
        <p>{t(readiness.state === "unavailable" ? "No forecast cards could be displayed. Read the original research below." : "Some forecasts could not be displayed. Read the available forecasts and the original research below.")}</p>
        <details className="report-affected"><summary>{t("Affected events")} · {readiness.affected.length}</summary><ul>{readiness.affected.map(({ e }) => <li key={e.n}>{e.label}</li>)}</ul></details>
        {!!problems.length && <details className="rproblems"><summary>{t("Report reading details")} · {problems.length}</summary><ul>{problems.map((problem, i) => <li key={i}>{problem}</li>)}</ul></details>}
        {researchText ? <details className="report-source" open={readiness.state === "unavailable"}>
          <summary>{t("Original report (verified text)")}</summary>
          <div className="report-text" lang={originalText ? originalLang ?? reportLang : reportLang}><Markdown text={researchText} /></div>
        </details> : <p className="fine">{t("Original research is unavailable in this view. Use the original file downloads.")}</p>}
      </section>}
      <ForecastCards picks={pk} cutoff={doc.cutoff} sent={sent} preliminary={preliminary} />
      {/* Complete forecast cards are not a partial delivery. Keep genuine source differences
          accessible on the page and in the PDF, after the result the customer purchased. */}
      {!!problems.length && !readiness.hasIssues && <details className="note warn rproblems report-consistency" role="note"><summary className="strong">{t("Report reading details")} · <span className="num">{problems.length}</span></summary><ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul></details>}
      {share && <div className="row-actions wrap-row no-print rutil">{share}</div>}
      {readiness.readable > 0 && <details className="forecast-details"><summary>{t("Complete Swarm analysis")}</summary>
      <PicksBoard s={pk} onGo={go} swarm={doc.swarm} onFilter={setVisible} />
      <div className="row-actions wrap-row no-print rutil">
        <button className="btn ghost small" onClick={toggleAll} aria-pressed={allOpen}>{t(allOpen ? "Collapse all" : "Expand all")}</button>
      </div>
      {ev.length > 1 && <nav className="mnavr no-print" aria-label={t("Matches in this report")}><ol>{ev.map((e, i) => {
        if (!shown(e)) return null;
        const c = colorOf(e.league ?? sentOf(e, i)?.league);
        return <li key={e.n}><button className={`mchip${active === e.n ? " on" : ""}`} style={{ "--c": c } as CSSProperties} aria-current={active === e.n ? "true" : undefined} onClick={() => go(e.n)}>
          <span className="mchip-n num">{e.n}</span><span className="mchip-l">{e.sides.length === 2 ? `${e.sides[0].split(" ").slice(-1)[0]} · ${e.sides[1].split(" ").slice(-1)[0]}` : e.label}</span>{best(e) && <span className="num fine">{pickPct(t, best(e)!)}</span>}{best(e) && <span className={`vdot conf-${best(e)!.confidence.toLowerCase()}`} aria-label={t(best(e)!.confidence === "HIGH" ? "HIGH confidence" : best(e)!.confidence === "MODERATE" ? "MODERATE confidence" : "LOW confidence")} />}
        </button></li>;
      })}</ol></nav>}
      {/* V16.1: one compact summary row so the first match's primary forecast stays on the first phone screen; the
          calculation, the cross-book and independence notes sit in a collapsed details control. */}
      {readiness.showCombined && <details className="rcombo-row">
        <summary aria-label={t("Combined selection")}><span className="fine">{t("Combined")}</span>
          <span className="num strong">{combo.c.decimal !== null ? `${combo.c.decimal.toFixed(2)} (${combo.c.american})` : t("Incomplete")}</span>
          <span className="num fine">{combo.j ? `${t("All win")} ${pct(combo.j.lower, 1)}–${pct(combo.j.upper, 1)}` : ""}</span></summary>
        <div className="rcombo-body">
          <dl className="odds">
            <div><dt>{t("Approximate combined odds")}</dt><dd className="num strong">{combo.c.decimal !== null ? <>{combo.c.decimal.toFixed(2)} <span className="muted">({combo.c.american})</span></> : "–"}</dd></div>
            <div><dt>{t("Chance all forecasts win")}</dt><dd className="num">{combo.j ? `${pct(combo.j.lower, 1)}–${pct(combo.j.upper, 1)}` : "–"}</dd></div>
          </dl>
          {combo.c.missing > 0 && <p className="fine">{t("{n} of {m} selections have no verified price, so the combined total is incomplete.", { n: combo.c.missing, m: combo.c.priced + combo.c.missing })}</p>}
          {combo.partial && <p className="fine">{combo.partial}</p>}
          {!!combo.missingEvents.length && <p className="fine">{t("Selections without verified odds")}: {combo.missingEvents.join("; ")}</p>}
          {combo.c.crossBook && <p className="fine">{t("Cross-book product: theoretical, not an executable offer.")}</p>}
          {doc.combined && <p className="fine" lang={reportLang}>{doc.combined}</p>}
          {combo.j && <p className="fine">{t("Supported bounds without a joint model: {a}–{b}.", { a: pct(combo.j.lower, 1), b: pct(combo.j.upper, 1) })} {combo.j.independent !== null && t("If the events were independent (an assumption, not a forecast): {p}.", { p: pct(combo.j.independent, 1) })}</p>}
          <p className="fine">{t("Probabilities are uncalibrated estimates unless the report cites a settled track record.")}</p>
        </div>
      </details>}
      <ol className="mcards">{ev.map((e, i) => !shown(e) ? null : <MatchCard key={e.n} e={e} doc={doc} sent={sentOf(e, i)} lang={reportLang} foreign={foreign} active={active === e.n} picks={picksOf(e.n)} preliminary={preliminary} />)}</ol>
      {(pk.strongest || foreign) && <section className="rhigh" aria-label={t("Highlights")}>
        {pk.strongest && <dl className="rstats" aria-label={t("Across all events in this report")}>
          <div><dt>{t("Strongest pick")}</dt><dd><span className="strong">{pk.strongest.picks[0].selection}</span> <span className="num">{pickPct(t, pk.strongest.picks[0])}</span> <span className="fine">· {pk.strongest.e.label}</span></dd></div>
          {pk.weakest && <div><dt>{t("Least certain pick")}</dt><dd><span className="strong">{pk.weakest.picks[0].selection}</span> <span className="num">{pickPct(t, pk.weakest.picks[0])}</span> <span className="fine">· {pk.weakest.e.label}</span></dd></div>}
        </dl>}
        {foreign && <p className="note" role="note">{t("The Swarm wrote this report in {l}. Labels are shown in your language; the Swarm's explanations are not translated.", { l: langName(reportLang, lang) })}</p>}
      </section>}
      {(doc.intro || doc.tail) && <section className="card rmethod">
        <Panel title={t("How the Swarm researched this report")}><div className="report-text" lang={reportLang}><Markdown text={methodText(doc)} /></div></Panel>
      </section>}
      </details>}
      {doc.disclaimer && <p className="fine" lang={reportLang}>{doc.disclaimer}</p>}
    </div>
  );
}

/** Opens the system print dialog with the branded print layout (Save as PDF). Every panel prints open. */
export function printReport(name: string) {
  const prev = document.title;
  const closed = [...document.querySelectorAll<HTMLDetailsElement>(".rdash details:not([open]), .rprint details:not([open])")];
  closed.forEach((d) => { d.open = true; });
  document.body.classList.add("printing");
  document.title = name;
  const done = () => { document.body.classList.remove("printing"); document.title = prev; closed.forEach((d) => { d.open = false; }); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
  // Browsers without afterprint (or with a non-blocking print) restore on the next tick after the dialog opens.
  setTimeout(() => { if (document.body.classList.contains("printing") && !matchMedia("print").matches) done(); }, 1000);
}
