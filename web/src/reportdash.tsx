/**
 * V15.1 visual report. Shows a delivered Swarm report as match cards: the primary forecast, its probability, the
 * confidence the Swarm stated, the verified price and the wagering verdict. Everything else the Swarm delivered sits
 * in closed panels below each card. Every number and sentence comes from the report (see reportdoc.ts).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useLang, useT } from "./i18n";
import { leagueByName, pct, timeFmt } from "./games";
import { Markdown } from "./markdown";
import { alternatives, american, primaryPrice, type DocEvent, type Price, type ReportDoc, type Verdict } from "./reportdoc";

/** One colour per sport; DESIGN.md lists them. Unknown leagues use the brand mint. */
export const SPORT_COLOR: Record<string, string> = { NHL: "#38BDF8", NBA: "#FB923C", NFL: "#A78BFA", MLB: "#F87171", UFC: "#FACC15", Football: "#84CC16", Tennis: "#E879F9", Cricket: "#2DD4BF" };
export const sportOf = (league?: string) => {
  if (!league) return undefined;
  const l = leagueByName(league);
  if (l) return l.sport;
  if (/soccer|premier|liga|serie a|bundesliga|ligue|mls|uefa|champions/i.test(league)) return "Football";
  if (/atp|wta|tennis/i.test(league)) return "Tennis";
  if (/ipl|t20|odi|test|cricket|bbl/i.test(league)) return "Cricket";
  return league.toUpperCase() in SPORT_COLOR ? league.toUpperCase() : undefined;
};
const colorOf = (league?: string) => SPORT_COLOR[sportOf(league) ?? ""] ?? "#40E5AC";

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

const VERDICT: Record<Verdict, { label: string; cls: string; hint: string }> = {
  pick: { label: "Wager supported", cls: "v-pick", hint: "The Swarm found enough value at the recorded price to support a wager." },
  lean: { label: "Lean only", cls: "v-lean", hint: "A directional view with material uncertainty. Not a full wager recommendation." },
  "no-pick": { label: "No wager", cls: "v-none", hint: "The forecast stands, but the recorded price does not offer enough value to bet." },
  insufficient: { label: "Insufficient evidence", cls: "v-none", hint: "The Swarm did not find enough reliable evidence for a forecast." },
  unknown: { label: "Verdict not stated", cls: "v-none", hint: "This report does not state a wagering verdict for this event." },
};
const CONF = (c?: string) => (!c ? 0 : /very high|high/i.test(c) ? 3 : /medium|moderate/i.test(c) ? 2 : /low/i.test(c) ? 1 : 0);
const evText = (x?: number) => (x === undefined ? "–" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`);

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

function PriceTable({ list }: { list: Price[] }) {
  const t = useT();
  return (
    <div className="table-scroll"><table className="ptable">
      <thead><tr><th scope="col">{t("Market")}</th><th scope="col">{t("Outcome")}</th><th scope="col">{t("Swarm")}</th><th scope="col">{t("Bookmaker")}</th><th scope="col">{t("Decimal")}</th><th scope="col">{t("American")}</th><th scope="col">{t("Implied")}</th><th scope="col">{t("Value")}</th></tr></thead>
      <tbody>{list.map((p, i) => <tr key={i}><td>{p.market}</td><td className="strong">{p.outcome}</td><td className="num">{p.probability !== undefined ? pct(p.probability, 1) : "–"}</td><td>{p.book ?? "–"}</td><td className="num">{p.decimal?.toFixed(2) ?? "–"}</td><td className="num">{american(p.decimal) ?? "–"}</td><td className="num">{p.implied !== undefined ? pct(p.implied, 1) : "–"}</td><td className={`num ${p.ev === undefined ? "" : p.ev >= 0 ? "good-t" : "bad-t"}`}>{evText(p.ev)}</td></tr>)}</tbody>
    </table></div>
  );
}

function MatchCard({ e, sent, lang, foreign, active }: { e: DocEvent; sent?: Sent; lang: string; foreign: boolean; active: boolean }) {
  const t = useT();
  const league = e.league ?? sent?.league;
  const color = colorOf(league);
  const sport = sportOf(league);
  const logos = useLogos(sent?.path, e.espnId ?? sent?.espnId);
  const v = VERDICT[e.verdict];
  const price = primaryPrice(e);
  const alts = alternatives(e);
  const games = e.prices.filter((p) => !p.prop), props = e.prices.filter((p) => p.prop);
  const books = new Set(e.prices.map((p) => p.book).filter(Boolean));
  const conf = CONF(e.primary?.confidence);
  const start = e.start ?? sent?.start;
  const short = e.explanation ? e.explanation.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ") : undefined;
  const extra = [...e.notes.filter((x) => x.label && !/^probability and price$/i.test(x.label))];
  return (
    <li id={`ev-${e.n}`} className={`mcard${active ? " is-active" : ""}`} style={{ "--c": color } as CSSProperties} tabIndex={-1}>
      <div className="mcard-top">
        <span className="mcard-n num" aria-hidden="true">{e.n}</span>
        <span className="sport-chip">{league ?? t("Event")}</span>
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

      <div className="primary">
        <p className="fine">{t("Primary Swarm prediction")}{sport ? ` · ${t(sport)}` : ""}</p>
        {e.primary ? <>
          <p className="primary-pick"><span className="strong">{e.primary.selection}</span>{e.primary.market && <span className="muted"> · {e.primary.market}</span>}<span className="primary-p num">{e.primary.probability !== undefined ? pct(e.primary.probability, 1) : ""}</span></p>
          <Bar p={e.primary.probability} range={e.primary.range} color={color} label={e.primary.selection} />
          <div className="primary-meta">
            {e.primary.range && <span className="fine num">{t("Range {a}–{b}", { a: pct(e.primary.range[0], 1), b: pct(e.primary.range[1], 1) })}</span>}
            <span className="conf" aria-label={t("Confidence: {c}", { c: e.primary.confidence ? t(e.primary.confidence) : t("not stated") })}><span className="fine">{t("Confidence")}</span><span className="dots3" aria-hidden="true">{[1, 2, 3].map((k) => <i key={k} className={k <= conf ? "on" : ""} />)}</span><span className="fine">{e.primary.confidence ? t(e.primary.confidence) : t("not stated")}</span></span>
          </div>
        </> : <p className="muted">{t("No primary prediction is stated for this event.")}</p>}
      </div>

      <div className="odds-row">
        {price ? <dl className="odds">
          <div><dt>{price.book ?? t("Bookmaker")}</dt><dd className="num strong">{price.decimal?.toFixed(2)} <span className="muted">({american(price.decimal)})</span></dd></div>
          <div><dt>{t("Implied")}</dt><dd className="num">{price.implied !== undefined ? pct(price.implied, 1) : "–"}</dd></div>
          <div><dt>{t("Value")}</dt><dd className={`num ${price.ev === undefined ? "" : price.ev >= 0 ? "good-t" : "bad-t"}`}>{evText(price.ev)}</dd></div>
        </dl> : <p className="fine">{t("No verified price for this selection in the report.")}</p>}
      </div>

      <div className={`verdict ${v.cls}`}>
        <p className="strong">{t(v.label)}{e.verdictText && verdictTextDiffers(e.verdictText, v.label) ? <span className="muted"> · <span lang={lang}>{e.verdictText}</span></span> : null}</p>
        <p className="fine">{t(v.hint)}</p>
      </div>
      {short && <p className="why" lang={lang}>{short}{foreign && <span className="untranslated fine"> {t("Not translated")}</span>}</p>}

      <div className="panels">
        {(alts.length > 0 || e.winner) && <Panel title={t("Alternative predictions")} n={alts.length}>
          {e.winner && e.winner.name !== e.primary?.selection && <p lang={lang}><span className="strong">{t("Most probable winner")}:</span> {e.winner.name}{e.winner.probability !== undefined ? ` · ${pct(e.winner.probability, 1)}` : ""}</p>}
          {e.winner?.text && <p className="fine" lang={lang}>{e.winner.text}</p>}
          <ul className="alts">{alts.slice(0, 12).map((p, i) => <li key={i}><span><span className="strong">{p.outcome}</span> <span className="muted">· {p.market}</span></span><span className="num">{pct(p.probability, 1)}</span><Bar p={p.probability} range={p.range} color={color} label={`${p.market} ${p.outcome}`} /></li>)}</ul>
          {alts.length > 12 && <p className="fine">{t("{n} more outcomes are in the bookmaker comparison.", { n: alts.length - 12 })}</p>}
        </Panel>}
        {e.prices.length > 0 && <Panel title={t("Bookmaker comparison")} n={e.prices.length}>
          <p className="fine">{t("Recorded prices as stated in the report ({b}). They are snapshots, not live prices. American odds are converted from the decimal price.", { b: [...books].join(", ") || t("bookmaker not stated") })}</p>
          {games.length > 0 && <><h4>{t("Game markets")}</h4><PriceTable list={games} /></>}
          {props.length > 0 && <details className="sub"><summary>{t("Player markets ({n})", { n: props.length })}</summary><PriceTable list={props} /></details>}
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
          {extra.map((x, i) => <div key={i} className="note-block" lang={lang}><h4>{x.label}</h4><p>{x.text}</p></div>)}
          {e.md && <details className="sub"><summary>{t("Full section as delivered")}</summary><div className="report-text" lang={lang}><Markdown text={e.md.replace(/<\/?(details|summary)>/gi, "")} /></div></details>}
        </Panel>
        {e.sources.length > 0 && <Panel title={t("Sources")} n={e.sources.length}><ul className="srcs">{e.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>{s.at && <span className="fine num"> · {s.at}</span>}</li>)}</ul></Panel>}
      </div>
    </li>
  );
}
const verdictTextDiffers = (a: string, b: string) => norm(a) !== norm(b) && !(norm(a) === "no pick" && b === "No wager");

export function ReportDashboard({ doc, sent = [], reportLang = "en", title, reportId, onPdf }: { doc: ReportDoc; sent?: Sent[]; reportLang?: string; title?: string; reportId?: string; onPdf?: () => void }) {
  const t = useT();
  const lang = useLang();
  const foreign = reportLang !== lang && !(reportLang === "en" && lang === "en-NG");
  const [active, setActive] = useState(1);
  const root = useRef<HTMLDivElement>(null);
  const ev = doc.events;
  const stats = useMemo(() => {
    const withP = ev.filter((e) => e.primary?.probability !== undefined);
    const by = (k: Verdict) => ev.filter((e) => e.verdict === k).length;
    const strongest = withP.reduce<DocEvent | undefined>((m, e) => (!m || e.primary!.probability! > m.primary!.probability! ? e : m), undefined);
    const weakest = withP.reduce<DocEvent | undefined>((m, e) => (!m || e.primary!.probability! < m.primary!.probability! ? e : m), undefined);
    const sports = [...new Set(ev.map((e, i) => sportOf(e.league ?? sent[i]?.league) ?? e.league ?? sent[i]?.league).filter(Boolean))] as string[];
    return { pick: by("pick"), lean: by("lean"), none: by("no-pick") + by("insufficient") + by("unknown"), strongest, weakest: withP.length > 1 ? weakest : undefined, sports };
  }, [ev, sent]);
  const sentOf = (e: DocEvent, i: number) => sent.find((s) => (e.espnId && s.espnId === e.espnId) || norm(s.label) === norm(e.label)) ?? (sent.length === ev.length ? sent[i] : undefined);
  const go = (n: number) => { setActive(n); const el = document.getElementById(`ev-${n}`); el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); el?.focus({ preventScroll: true }); };
  const setAll = (open: boolean) => root.current?.querySelectorAll<HTMLDetailsElement>("details.rpanel").forEach((d) => { d.open = open; });
  if (!ev.length) return null;
  return (
    <div className="rdash" ref={root}>
      <div className="print-head" aria-hidden="true"><span className="logo-word">IMD <span className="logo-accent">PICKS</span></span><span className="fine">{t("Swarm report")}{reportId ? ` · ${reportId.slice(0, 10)}…` : ""}{doc.prepared ? ` · ${doc.prepared}` : ""}</span></div>
      <section className="roverview" aria-labelledby="rov-h">
        <div className="roverview-head">
          <div>
            <h2 id="rov-h">{doc.title ?? title ?? t("Swarm report")}</h2>
            <p className="fine">{t("{n} events", { n: ev.length })}{doc.prepared ? ` · ${t("Prepared {d}", { d: Number.isNaN(Date.parse(doc.prepared)) ? doc.prepared : timeFmt(doc.prepared) })}` : ""}{stats.sports.length ? ` · ${stats.sports.map((s) => t(s)).join(", ")}` : ""}</p>
          </div>
          <div className="row-actions wrap-row no-print">
            {onPdf && <button className="btn primary small" onClick={onPdf}>{t("Download PDF")}</button>}
            <button className="btn ghost small" onClick={() => setAll(true)}>{t("Expand all")}</button>
            <button className="btn ghost small" onClick={() => setAll(false)}>{t("Collapse all")}</button>
          </div>
        </div>
        <dl className="rstats">
          <div className="v-pick"><dt>{t("Wager supported")}</dt><dd className="num">{stats.pick}</dd></div>
          <div className="v-lean"><dt>{t("Lean only")}</dt><dd className="num">{stats.lean}</dd></div>
          <div className="v-none"><dt>{t("No wager")}</dt><dd className="num">{stats.none}</dd></div>
          {stats.strongest && <div className="wide"><dt>{t("Strongest forecast")}</dt><dd><span className="strong">{stats.strongest.primary!.selection}</span> <span className="num">{pct(stats.strongest.primary!.probability, 1)}</span> <span className="fine">· {stats.strongest.label}</span></dd></div>}
          {stats.weakest && <div className="wide"><dt>{t("Least certain forecast")}</dt><dd><span className="strong">{stats.weakest.primary!.selection}</span> <span className="num">{pct(stats.weakest.primary!.probability, 1)}</span> <span className="fine">· {stats.weakest.label}</span></dd></div>}
        </dl>
        {foreign && <p className="note" role="note">{t("The Swarm wrote this report in {l}. Labels are shown in your language; the Swarm's explanations are not translated.", { l: reportLang })}</p>}
        {ev.length > 1 && <nav className="mnavr no-print" aria-label={t("Matches in this report")}><ol>{ev.map((e, i) => {
          const c = colorOf(e.league ?? sentOf(e, i)?.league);
          return <li key={e.n}><button className={`mchip${active === e.n ? " on" : ""}`} style={{ "--c": c } as CSSProperties} aria-current={active === e.n ? "true" : undefined} onClick={() => go(e.n)}>
            <span className="mchip-n num">{e.n}</span><span className="mchip-l">{e.sides.length === 2 ? `${e.sides[0].split(" ").slice(-1)[0]} · ${e.sides[1].split(" ").slice(-1)[0]}` : e.label}</span>{e.primary?.probability !== undefined && <span className="num fine">{pct(e.primary.probability)}</span>}<span className={`vdot ${VERDICT[e.verdict].cls}`} aria-label={t(VERDICT[e.verdict].label)} />
          </button></li>;
        })}</ol></nav>}
      </section>
      <ol className="mcards">{ev.map((e, i) => <MatchCard key={e.n} e={e} sent={sentOf(e, i)} lang={reportLang} foreign={foreign} active={active === e.n} />)}</ol>
      {(doc.intro || doc.tail) && <section className="card rmethod">
        <Panel title={t("How the Swarm researched this report")}><div className="report-text" lang={reportLang}><Markdown text={[doc.intro, doc.tail].filter(Boolean).join("\n\n").replace(/<\/?(details|summary)>/gi, "")} /></div></Panel>
      </section>}
      {doc.disclaimer && <p className="fine" lang={reportLang}>{doc.disclaimer}</p>}
    </div>
  );
}

/** Opens the system print dialog with the branded print layout (Save as PDF). Every panel prints open. */
export function printReport(name: string) {
  const prev = document.title;
  const closed = [...document.querySelectorAll<HTMLDetailsElement>(".rdash details:not([open])")];
  closed.forEach((d) => { d.open = true; });
  document.body.classList.add("printing");
  document.title = name;
  const done = () => { document.body.classList.remove("printing"); document.title = prev; closed.forEach((d) => { d.open = false; }); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
  // Browsers without afterprint (or with a non-blocking print) restore on the next tick after the dialog opens.
  setTimeout(() => { if (document.body.classList.contains("printing") && !matchMedia("print").matches) done(); }, 1000);
}
