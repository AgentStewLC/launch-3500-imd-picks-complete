/**
 * V19 picks board. Every event shows BEST PICK #1 (large probability ring, odds, confidence, risk and the Swarm's
 * reasons) and up to two ranked alternatives with probability bars. The PDF draws the same `reportPicks` result with the
 * same text helpers (toppicks.ts), so both formats carry identical picks, figures and reasons.
 */
import { useState, type CSSProperties } from "react";
import { useT } from "./i18n";
import { timeFmt } from "./games";
import { colorOf } from "./reportdash";
import { RANK_RULE, calcText, confNote, confText, label, oddsText, pctText, pickPct, rankTitle, reasonText, riskText, riskWord, valueText, type Conf, type EventPicks, type PicksSummary, type TopPick } from "./toppicks";

const when = (s?: string) => (!s ? "" : Number.isNaN(Date.parse(s)) ? s : timeFmt(s));
const confCls = (c: Conf) => `conf-${c.toLowerCase()}`;

export function ConfBadge({ c }: { c: Conf }) {
  const t = useT();
  return <span className={`cbadge ${confCls(c)}`}>{confText(t, c)}</span>;
}

function Hero({ x, ev }: { x: TopPick; ev: EventPicks }) {
  const t = useT();
  return (
    <div className="pk-hero">
      {x.noP ? <div className="pk-ring num" style={{ "--p": 0 } as CSSProperties} role="img" aria-label={t("Probability not stated")}><span aria-hidden="true">–</span></div>
        : <div className="pk-ring num" style={{ "--p": x.p } as CSSProperties} role="img" aria-label={t("Estimated winning probability {p}", { p: pctText(x.p) })}><span>{pctText(x.p)}</span></div>}
      <div className="pk-main">
        <p className="pk-rank">{rankTitle(t, 1)}</p>
        <p className="pk-label">{label(x)}</p>
        <div className="pk-badges"><ConfBadge c={x.confidence} /><span className={`risk risk-${x.risk}`}>{riskWord(t, x.risk)}</span></div>
      </div>
      <dl className="pk-fig">
        <div><dt>{t("Winning probability")}</dt><dd className="num">{pickPct(t, x)}{x.range && <span className="fine"> ({pctText(x.range[0])}–{pctText(x.range[1])})</span>}</dd></div>
        <div><dt>{t("Odds")}</dt><dd className="num">{oddsText(t, x)}</dd></div>
        <div><dt>{t("Value")}</dt><dd className={`num ${x.ev === undefined ? "" : x.ev >= 0 ? "good-t" : "bad-t"}`}>{valueText(t, x)}</dd></div>
        <div><dt>{t("Risk")}</dt><dd>{riskText(t, x)}</dd></div>
      </dl>
      <div className="pk-why">
        <h4>{t("Why the Swarm selected this pick")}</h4>
        <ul className={x.why.length ? undefined : "muted"}>{reasonText(t, x).map((w, i) => <li key={i}>{w}</li>)}</ul>
        <h4>{t("Ranking calculation")}</h4>
        <ul className="pk-calc">{calcText(t, x, ev).map((w, i) => <li key={i}>{w}</li>)}</ul>
        <p className="fine">{confNote(t, x)}{x.odds && <> · {t("Observed {d}", { d: when(x.odds.at) })}{x.odds.url && <> · <a href={x.odds.url} target="_blank" rel="noreferrer">{t("Odds source")}</a></>}</>}{!x.odds && (x.historical ?? x.untimed)?.url && <> · <a href={(x.historical ?? x.untimed)!.url} target="_blank" rel="noreferrer">{t("Odds source")}</a></>}</p>
      </div>
    </div>
  );
}

function Alt({ x, ev, color }: { x: TopPick; ev: EventPicks; color: string }) {
  const t = useT();
  return (
    <li className="pk-alt">
      <div className="pk-alt-head">
        <span className="pk-alt-n num" aria-hidden="true">{x.rank}</span>
        <div className="pk-alt-t"><p className="fine">{rankTitle(t, x.rank)}</p><p className="strong">{label(x)}</p></div>
        <span className="pk-alt-p num">{pctText(x.p)}</span>
      </div>
      <div className="pbar" role="img" aria-label={t("Estimated winning probability {p}", { p: pctText(x.p) })} style={{ "--c": color, "--p": x.p } as CSSProperties}><span className="pbar-fill" /></div>
      <p className="fine num">{oddsText(t, x)} · {valueText(t, x)} · <ConfBadge c={x.confidence} /> · <span className={`risk risk-${x.risk}`}>{riskWord(t, x.risk)}</span></p>
      <p className="pk-alt-h">{t("Why the Swarm selected this pick")}</p>
      <ul className={`pk-alt-why${x.why.length ? "" : " muted"}`}>{reasonText(t, x).map((w, i) => <li key={i}>{w}</li>)}</ul>
      <p className="pk-alt-h">{t("Ranking calculation")}</p>
      <ul className="pk-alt-why pk-calc">{calcText(t, x, ev).map((w, i) => <li key={i}>{w}</li>)}</ul>
    </li>
  );
}

export function EventPicksCard({ x, onGo, heading = true }: { x: EventPicks; onGo?: (n: number) => void; heading?: boolean }) {
  const t = useT();
  const color = colorOf(x.e.league);
  const [best, ...alts] = x.picks;
  return (
    <li className="pk-ev" style={{ "--c": color } as CSSProperties}>
      {heading && <div className="pk-ev-head">
        <span className="bb-rank num" aria-label={x.rank ? t("Rank {n}", { n: x.rank }) : undefined}>{x.rank ?? "–"}</span>
        <div className="bb-ev"><h3 className="bb-title">{x.e.label}</h3><p className="fine">{x.e.league ?? t("Event")}{x.e.start ? ` · ${when(x.e.start)}` : ""} · {t("{n} markets analysed", { n: x.markets })}</p></div>
      </div>}
      {best ? <>
        <Hero x={best} ev={x} />
        {alts.length > 0 ? <ol className="pk-alts" aria-label={t("Ranked alternatives")}>{alts.map((a) => <Alt key={a.key} x={a} ev={x} color={color} />)}</ol>
          : <p className="fine">{t("No other market reached the 40% Swarm probability needed for a supported alternative.")}</p>}
      </> : <UnavailableNote missing={!!x.e.missing} />}
      {onGo && <button type="button" className="btn ghost small no-print" onClick={() => onGo(x.e.n)}>{t("View full analysis")}</button>}
    </li>
  );
}

/** V19.1: an event without a delivered Swarm probability: no pick and no betting verdict, only the delivery gap. */
export function UnavailableNote({ missing }: { missing: boolean }) {
  const t = useT();
  return <p className="note"><span className="strong">{t("Analysis unavailable")}</span> · {missing ? t("No analysis was delivered for this purchased event.") : t("The delivered report has no Swarm probability for this event, so no pick is shown rather than an invented one.")}</p>;
}

type Filter = "all" | Conf;
export function PicksBoard({ s, onGo }: { s: PicksSummary; onGo?: (n: number) => void }) {
  const t = useT();
  const [f, setF] = useState<Filter>("all");
  // V19.4: the leading BEST PICK #1 comes first (directly under the report title and Download PDF); the board summary
  // and the confidence filters follow it and filter the remaining events.
  const lead = s.events[0];
  const list = (f === "all" ? s.events : s.events.filter((x) => x.picks[0]?.confidence === f)).filter((x) => x !== lead);
  const n = s.events.length;
  // V19.5: the chips count the rows they filter (every event except the pinned lead), so count, list and empty state agree.
  const others = s.events.filter((x) => x !== lead), cnt = (c: Conf) => others.filter((x) => x.picks[0]?.confidence === c).length;
  const counts: [Filter, number][] = [["all", others.length], ["HIGH", cnt("HIGH")], ["MODERATE", cnt("MODERATE")], ["LOW", cnt("LOW")]];
  return (
    <section className="pboard" aria-labelledby="pk-h">
      <h2 id="pk-h" className="sr">{t("Swarm picks")}</h2>
      {lead && <ol className="pk-list pk-lead"><EventPicksCard x={lead} onGo={onGo} /></ol>}
      <div className="bb-top">
        <p className="fine">{t("{b} of {n} events have a BEST PICK #1.", { b: s.withPick, n })} {t("{n} markets analysed", { n: s.marketsAnalysed })}</p>
      </div>
      {n > 2 && <div className="chips bb-filter no-print" role="group" aria-label={t("Filter other picks by confidence")}>
        {counts.map(([k, c]) => <button key={k} type="button" className="chip" aria-pressed={f === k} onClick={() => setF(k)}>{k === "all" ? t("All") : <><span className="chip-long">{confText(t, k)}</span><span className="chip-short">{t(k === "HIGH" ? "High" : k === "MODERATE" ? "Moderate" : "Low")}</span></>} <span className="count num">{c}</span></button>)}
      </div>}
      {list.length ? <ol className="pk-list">{list.map((x) => <EventPicksCard key={x.e.n} x={x} onGo={onGo} />)}</ol> : n > 1 && f !== "all" ? <p className="muted">{t("No other events at this confidence.")}</p> : null}
      <dl className="pk-sum">
        <div><dt>{t("Average BEST PICK #1 probability")}</dt><dd className="num">{s.averageP !== null ? pctText(s.averageP) : "–"}</dd></div>
        <div><dt>{t("Confidence mix")}</dt><dd className="pk-mix">{(["HIGH", "MODERATE", "LOW"] as const).map((c) => <span key={c} className={`cbadge ${confCls(c)}`}>{c === "HIGH" ? t("HIGH") : c === "MODERATE" ? t("MODERATE") : t("LOW")} <span className="num">{s.conf[c]}</span></span>)}</dd></div>
        <div><dt>{t("Beyond the match winner")}</dt><dd className="num">{t("{n} of {b} best picks", { n: s.nonWinner, b: s.withPick })}</dd></div>
      </dl>
      <details className="rpanel bb-sum">
        <summary><span>{t("How picks are ranked and important warnings")}</span></summary>
        <div className="rpanel-body">
          <p className="fine">{t(RANK_RULE)}</p>
          <ul className="said">
            <li>{t("Probabilities are the Swarm's estimates, not certainties. No pick is guaranteed and losses are possible.")}</li>
            <li>{t("Odds are recorded snapshots from the report. Check the live price before betting: expected value changes with the price.")}</li>
            {s.withPick > 1 && <li>{t("Selections on the same day or league can be correlated; combining them raises risk.")}</li>}
            <li>{t("Bet only what you can afford to lose. 18+ only.")}</li>
          </ul>
        </div>
      </details>
    </section>
  );
}

/** The picks on each match card: the same three picks as the board, in one compact list. */
export function CardPicks({ x }: { x?: EventPicks }) {
  const t = useT();
  if (!x) return null;
  if (!x.picks.length) return <UnavailableNote missing={!!x.e.missing} />;
  return (
    <ol className="pk-card" aria-label={t("Swarm picks")}>
      {x.picks.map((p) => <li key={p.key} className={p.rank === 1 ? "is-best" : undefined}>
        <span className="fine">{rankTitle(t, p.rank)}</span>
        <span className="strong">{label(p)}</span>
        <span className="num pk-card-p">{pickPct(t, p)}</span>
        <span className="fine num pk-card-m">{oddsText(t, p)} · <ConfBadge c={p.confidence} /> · <span className={`risk risk-${p.risk}`}>{riskWord(t, p.risk)}</span></span>
      </li>)}
    </ol>
  );
}
