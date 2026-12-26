import { useId, useState } from "react";
import { settle, typeOfKind, type GradedPick } from "./swarm";
import { useLang, useT } from "./i18n";
import { InlineScore } from "./inlineScore";
import { leagueByName } from "./games";
import { forecastCards } from "./forecastCards";
import { rankingLabels, winRanking } from "./forecastRanking";
import { reportReadiness } from "./reportReadiness";
import type { PicksSummary, TopPick } from "./toppicks";

type Fixture = { path?: string; espnId?: string; start: string; league: string; label: string };
const RESULT_LABEL = { won: "Won", lost: "Lost", void: "Void", pending: "Final result pending", manual: "Needs verification" } as const;

function MainPickResult({ game, pick }: { game: Fixture; pick: TopPick }) {
  const t = useT();
  const [result, setResult] = useState<GradedPick>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  async function check() {
    setLoading(true);
    setError(false);
    try {
      setResult(await settle({ espnId: game.espnId, league: game.league, verdict: "pick",
        pick: { market: pick.market, selection: pick.selection, line: pick.line, unit: pick.unit,
          type: pick.kind ? typeOfKind(pick.kind) : undefined, period: pick.period, rule: pick.rule } }, game.path, game.start));
    } catch { setError(true); } finally { setLoading(false); }
  }
  return <div className="forecast-result">
    {result && <p role="status"><strong>{t("Main pick result")} · {t(RESULT_LABEL[result.result])}</strong>{result.result === "manual" && <> · {t(result.reason ?? "Market or selection requires review")}</>}{result.final && <span> · {result.final}</span>}</p>}
    {error && <p role="status">{t("The score could not be checked.")}</p>}
    {(!result || result.result === "pending" || result.result === "manual") && <button className="btn small ghost" disabled={loading} onClick={check}>{t(loading ? "Checking…" : result || error ? "Check again" : "Check main pick result")}</button>}
  </div>;
}

function Ranking({ picks, legs, id }: { picks: PicksSummary; legs: ReturnType<typeof forecastCards>["legs"]; id: string }) {
  const labels = rankingLabels(useLang());
  const [expanded, setExpanded] = useState(false);
  const rows = winRanking(picks).filter(row => row.rank !== undefined);
  const go = (index: number) => {
    const card = document.getElementById(id + index);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: "start" });
  };
  return <section className="win-ranking" aria-labelledby={id + "title"}>
    <header><h2 id={id + "title"}>{labels.title}</h2><p>{labels.note}</p></header>
    <ol id={id + "list"} data-preview={!expanded}>
      {rows.map(({ index, rank }) => {
        const { event, primary } = legs[index];
        return <li key={index} className="win-row">
          <span className="win-place num">{rank ? "#" + rank : "–"}</span>
          <div className="win-label">
            {rank && primary && <strong>{primary.label}</strong>}
            <span>{event}</span>
          </div>
          {rank && primary ? <strong className="win-rate num">{primary.percent}</strong> : <span className="win-unknown">{labels.unranked}</span>}
          <button type="button" className="no-print" aria-controls={id + index} aria-label={labels.view + " · " + event}
            onClick={() => go(index)}><span aria-hidden="true">›</span></button>
        </li>;
      })}
    </ol>
    {rows.length > 3 && <button type="button" className="win-expand no-print" aria-expanded={expanded} aria-controls={id + "list"}
      onClick={() => setExpanded(!expanded)}>{expanded ? labels.fewer : labels.all + " (" + rows.length + ")"}</button>}
  </section>;
}

export function ForecastCards({ picks, cutoff, sent = [], preliminary }: { picks: PicksSummary; cutoff?: string; sent?: Fixture[]; preliminary?: boolean }) {
  const t = useT();
  const cardId = useId() + "-pick-";
  const { legs, total, note, breakEven, partial, missingEvents } = forecastCards(t, picks, cutoff);
  const readiness = reportReadiness(picks);
  if (!readiness.readable) return null;
  return <section className="forecast-cards" aria-label={t("Your forecasts at a glance")}>
    {!preliminary && readiness.showRanking && <Ranking picks={picks} legs={legs} id={cardId} />}
    <ol>{legs.map(({ id, event, league, primary, alternative, missing, riskNote }, i) => {
      const row = picks.events[i];
      if (!readiness.available.includes(row)) return null;
      const pick = primary && row.picks.find(p => p.rank === 1);
      const fixtures = sent.filter(s => row.e.espnId ? s.espnId === row.e.espnId : s.label === row.e.label);
      const game = fixtures.length === 1 ? fixtures[0] : undefined;
      const scorePath = game?.path ?? leagueByName(game?.league ?? row.e.league ?? "")?.path;
      return (
      <li className="forecast-card" key={id} id={cardId + i} tabIndex={-1} data-league={row.e.league}>
        <header>{league && <span className="forecast-league">{league}</span>}<h2>{event}</h2></header>
        {primary ? <>
          <div className="forecast-primary">
            <div className="forecast-selection">
              <p className="forecast-kicker">{t(!preliminary && legs.length > 1 ? "Primary Swarm prediction" : "BEST PICK #1")}</p>
              <h3 className="forecast-choice">{primary.choice}</h3>
              <p className="forecast-market">{[primary.market, primary.period].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="forecast-prob">
              <span>{t("Swarm probability")}</span><strong>{primary.percent}</strong>
              {primary.probability !== undefined && <progress max={1} value={primary.probability} aria-label={t("Swarm probability")} />}
              {primary.range && <small>{primary.range}</small>}
            </div>
          </div>
          <InlineScore path={scorePath} id={game?.espnId ?? row.e.espnId} start={game?.start ?? row.e.start} />
          <div className="forecast-meta" data-confidence={pick?.confidence} data-risk={pick?.risk}>
            <span title={primary.confidenceNote}>{primary.confidence}</span>
            <span>{primary.risk}</span>{primary.status && <span>{primary.status}</span>}
          </div>
          {primary.confidenceConflict && <p className="forecast-risk">{primary.confidenceNote}</p>}
          <p className="forecast-quote"><b>{t("Odds")}</b> {primary.price}</p>
          {primary.settlement && <details className="forecast-rule"><summary>{t("Rule")}</summary><p>{primary.settlement}</p></details>}
          <div className="forecast-answer"><h4>{t("Why the Swarm chose this")}</h4><p>{primary.why}</p>
            {riskNote && <p className="forecast-risk"><strong>{t("Risks and uncertainty")}</strong> · {riskNote}</p>}
          </div>
        </> : <p className="forecast-missing">{missing}</p>}
        {alternative ? <div className="forecast-alt">
          <h4>{t("Alternative #{n}", { n: 1 })}</h4>
          <p className="forecast-alt-choice"><strong>{alternative.choice}</strong><b>{alternative.percent}</b></p>
          <p>{[alternative.market, alternative.period, alternative.price, alternative.status].filter(Boolean).join(" · ")}</p>
          {alternative.settlement && <details className="forecast-rule"><summary>{t("Rule")}</summary><p>{alternative.settlement}</p></details>}
          <p>{alternative.why}</p>
        </div> : primary && <p className="forecast-alt-empty">{t("The Swarm named no supported alternative for this event.")}</p>}
      {!primary && <InlineScore path={scorePath} id={game?.espnId ?? row.e.espnId} start={game?.start ?? row.e.start} />}
      {game?.path && game.espnId && pick && Date.parse(game.start) <= Date.now() &&
          <MainPickResult key={[game.path, game.espnId, pick.key].join("|")} game={game} pick={pick} />}
      </li>); })}</ol>
    {readiness.showCombined && <div className="forecast-total"><h2>{t("Approximate combined odds")}</h2><strong>{total}</strong>{breakEven && <p>{t("Break-even")} · {breakEven}</p>}<p>{note}</p>{partial && <p>{partial}</p>}{missingEvents.length > 0 && <details><summary>{t("Selections without verified odds")}</summary><ul>{missingEvents.map((event, i) => <li key={i}>{event}</li>)}</ul></details>}</div>}
  </section>;
}
