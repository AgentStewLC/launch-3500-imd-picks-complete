/**
 * V18 best-bet board: every event of the report ranked from strongest to weakest opportunity, split into HIGH
 * PROBABILITY, BEST VALUE and NO BET (rules in bestbet.ts). Shows market, selection, observed odds with book and time,
 * the Swarm's probability, the implied probability, EV, confidence, risk and why. Every figure is the Swarm's or is
 * recomputed from the Swarm's figures; nothing is filled in.
 */
import { useState, type CSSProperties } from "react";
import { useT } from "./i18n";
import { pct, timeFmt } from "./games";
import { american, decText } from "./reportdoc";
import { RULES, pickLabel, type BoardSummary, type Candidate, type EventBet, type Risk, type Tier } from "./bestbet";
import { colorOf } from "./reportdash";

type T = ReturnType<typeof useT>;
export const tierText = (t: T, k: Tier) => (k === "high-probability" ? t("HIGH PROBABILITY") : k === "best-value" ? t("BEST VALUE") : t("NO BET"));
export const riskText = (t: T, r: Risk) => (r === "low" ? t("Low risk") : r === "moderate" ? t("Moderate risk") : t("High risk"));
const WHY: Record<string, (t: T) => string> = {
  "probability below 40%": (t) => t("probability below 40%"), "probability below 60%": (t) => t("probability below 60%"),
  "wide probability range": (t) => t("wide probability range"), "moderate probability range": (t) => t("moderate probability range"),
  "low confidence": (t) => t("low confidence"), "confidence not stated": (t) => t("confidence not stated"),
  "weak evidence": (t) => t("weak evidence"), "single-player market": (t) => t("single-player market"),
};
export const whyText = (t: T, w: string) => WHY[w]?.(t) ?? w;
export const evSigned = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
const at = (s: string) => (Number.isNaN(Date.parse(s)) ? s : timeFmt(s));
const pickText = pickLabel;

export function TierBadge({ tier }: { tier: Tier }) {
  const t = useT();
  return <span className={`tier tier-${tier}`}>{tierText(t, tier)}</span>;
}

function Figures({ c }: { c: Candidate }) {
  const t = useT();
  return (
    <dl className="bb-fig">
      <div><dt>{t("Odds")}</dt><dd className="num strong">{decText(c.decimal)} <span className="muted">({american(c.decimal)})</span></dd></div>
      <div><dt>{t("Swarm")}</dt><dd className="num">{pct(c.p, 1)}</dd></div>
      <div><dt>{t("Implied")}</dt><dd className="num">{pct(c.implied, 1)}</dd></div>
      <div><dt>{t("Expected value")}</dt><dd className={`num ${c.ev >= 0 ? "good-t" : "bad-t"}`}>{evSigned(c.ev)}</dd></div>
    </dl>
  );
}

function Row({ b, onGo }: { b: EventBet; onGo?: (n: number) => void }) {
  const t = useT();
  const c = b.best ?? b.closest;
  const color = colorOf(b.e.league);
  return (
    <li className={`bb-row bb-${b.tier}`} style={{ "--c": color } as CSSProperties}>
      <div className="bb-head">
        <span className="bb-rank num" aria-label={b.rank ? t("Rank {n}", { n: b.rank }) : undefined}>{b.rank ?? "–"}</span>
        <div className="bb-ev">
          <h3 className="bb-title">{b.e.label}</h3>
          <p className="fine">{b.e.league ?? t("Event")}{b.e.start ? ` · ${at(b.e.start)}` : ""} · {t("{n} markets analysed", { n: b.markets.length })}</p>
        </div>
        <TierBadge tier={b.tier} />
      </div>
      {b.best ? <>
        <p className="bb-pick"><span className="strong">{pickText(b.best)}</span></p>
        <Figures c={b.best} />
        <p className="fine num">{b.best.book} · {t("Observed {d}", { d: at(b.best.at) })} · {t("Confidence")}: {b.best.confidence ? t(b.best.confidence) : t("not stated")}{b.best.url && <> · <a href={b.best.url} target="_blank" rel="noreferrer">{t("Odds source")}</a></>} · <span className={`risk risk-${b.best.risk}`}>{riskText(t, b.best.risk)}</span>{b.best.riskWhy.length ? ` (${b.best.riskWhy.map((w) => whyText(t, w)).join(", ")})` : ""}</p>
        <div className="bb-why">
          <h4>{t("Why this is the best opportunity")}</h4>
          <p>{t("{p} estimated against {i} implied by the price: expected value {ev} per unit staked.", { p: pct(b.best.p, 1), i: pct(b.best.implied, 1), ev: evSigned(b.best.ev) })}{b.best.push !== undefined && ` ${t("Probability basis: win {w}, stake refunded {r}; EV sums each settlement's return.", { w: pct(b.best.p, 1), r: pct(b.best.push, 1) })}`} {t("Strongest of {n} priced outcomes across {m} markets.", { n: b.candidates.length, m: b.pricedMarkets })}</p>
          <p className="fine">{t(b.reason, b.reasonVars)}</p>
          {b.source === "swarm-primary" && b.e.explanation && <p className="fine">{b.e.explanation.split(/(?<=[.!?。।])\s+/).slice(0, 2).join(" ")}</p>}
          {b.source === "swarm-market" && b.best.support && <p className="fine">{b.best.support}</p>}
          {b.swarmPrimary && <p className="fine">{t("Swarm primary forecast (not the recommendation)")}: <span className="strong">{pickText(b.swarmPrimary)}</span> · {decText(b.swarmPrimary.decimal)} {b.swarmPrimary.book} · {t("Swarm")} {pct(b.swarmPrimary.p, 1)} · {t("Expected value")} {evSigned(b.swarmPrimary.ev)} · {riskText(t, b.swarmPrimary.risk)}</p>}
          {b.conflict && <p className="fine warn-t">{t("The Swarm labelled this {a}; the recorded figures meet {b}.", { a: tierText(t, b.conflict.stated), b: tierText(t, b.conflict.computed) })}</p>}
        </div>
      </> : <div className="bb-why">
        <p>{t(b.reason, b.reasonVars)}</p>
        {c && c.blocked && <p className="fine">{t("Not eligible")}: {c.blocked}</p>}
        {c && <p className="fine">{t("Closest market (not a pick)")}: <span className="strong">{pickText(c)}</span> · {decText(c.decimal)} {c.book} · {t("Swarm")} {pct(c.p, 1)} · {t("Implied")} {pct(c.implied, 1)} · {t("Expected value")} <span className={c.ev >= 0 ? "good-t" : "bad-t"}>{evSigned(c.ev)}</span> · {riskText(t, c.risk)}</p>}
      </div>}
      {onGo && <button type="button" className="btn ghost small no-print" onClick={() => onGo(b.e.n)}>{t("View analysis")}</button>}
    </li>
  );
}

type Filter = "all" | Tier;
export function BestBetBoard({ s, onGo }: { s: BoardSummary; onGo?: (n: number) => void }) {
  const t = useT();
  const [f, setF] = useState<Filter>("all");
  const list = f === "all" ? s.all : s.all.filter((b) => b.tier === f);
  const n = s.all.length, bets = s.bets.length;
  const counts: [Filter, number][] = [["all", n], ["high-probability", s.high], ["best-value", s.value], ["no-bet", s.none]];
  return (
    <section className="bboard" aria-labelledby="bb-h">
      <div className="bb-top">
        <h2 id="bb-h">{t("Best bets ranked")}</h2>
        <p className="fine">{t("{b} of {n} events have a qualifying bet.", { b: bets, n })} {t("{n} markets analysed", { n: s.marketsAnalysed })}</p>
        {s.purchased !== undefined && s.delivered !== undefined && s.delivered < s.purchased && <p className="note err" role="note">{t("Partial report: {d} of {p} purchased events have a delivered analysis; the rest are listed as NO BET.", { d: s.delivered, p: s.purchased })}</p>}
      </div>
      <div className="chips bb-filter no-print" role="group" aria-label={t("Filter best bets")}>
        {counts.map(([k, c]) => <button key={k} type="button" className="chip" aria-pressed={f === k} onClick={() => setF(k)}>{k === "all" ? t("All") : tierText(t, k)} <span className="count num">{c}</span></button>)}
      </div>
      {list.length ? <ol className="bb-list">{list.map((b) => <Row key={b.e.n} b={b} onGo={onGo} />)}</ol> : <p className="muted">{t("No events in this class.")}</p>}
      {n > 1 && <details className="rpanel bb-sum">
        <summary><span>{t("Overall summary and warnings")}</span></summary>
        <div className="rpanel-body">
          <dl className="rstats">
            <div className="v-pick"><dt>{t("Average estimated probability of the bets")}</dt><dd className="num">{s.averageP !== null ? pct(s.averageP, 1) : "–"}</dd></div>
            <div className="v-pick"><dt>{t("Average expected value of the bets")}</dt><dd className="num">{s.averageEv !== null ? evSigned(s.averageEv) : "–"}</dd></div>
            <div className="v-lean"><dt>{t("Risk mix")}</dt><dd className="num bb-mix">{(["low", "moderate", "high"] as const).map((r) => `${riskText(t, r)} ${s.riskMix[r]}`).join(" · ")}</dd></div>
          </dl>
          {bets > 0 && <p className="fine">{t("{n} of {b} best bets are match-winner markets.", { n: s.winnerBets, b: bets })}</p>}
          <h4>{t("Important warnings")}</h4>
          <ul className="said">
            <li>{t("Probabilities are the Swarm's estimates, not certainties. No pick is guaranteed and losses are possible.")}</li>
            <li>{t("Odds are recorded snapshots from the report. Check the live price before betting: expected value changes with the price.")}</li>
            {bets > 1 && <li>{t("Selections on the same day or league can be correlated; combining them raises risk.")}</li>}
            <li>{t("Bet only what you can afford to lose. 18+ only.")}</li>
          </ul>
          <p className="fine">{t("Rules: HIGH PROBABILITY needs at least {hp} and EV of {he} or more; BEST VALUE needs EV of {ve} or more and at least {vp}; high risk is never a bet. The site recomputes implied probability and EV from the Swarm's figures; it does not make its own predictions.", { hp: pct(RULES.highProbability), he: evSigned(RULES.highProbabilityMinEv).replace(".0", ""), ve: evSigned(RULES.valueMinEv).replace(".0", ""), vp: pct(RULES.valueMinProbability) })}</p>
        </div>
      </details>}
    </section>
  );
}

/** The best-bet line on each match card. */
export function CardBestBet({ b }: { b?: EventBet }) {
  const t = useT();
  if (!b) return null;
  return (
    <div className={`bb-card bb-${b.tier}`}>
      <p><span className="fine">{t("Best bet")}: </span><TierBadge tier={b.tier} />{b.best && <> <span className="strong">{pickText(b.best)}</span> <span className="num">{decText(b.best.decimal)} · {t("Expected value")} {evSigned(b.best.ev)} · {riskText(t, b.best.risk)}</span></>}</p>
      {!b.best && <p className="fine">{t(b.reason, b.reasonVars)}</p>}
    </div>
  );
}
