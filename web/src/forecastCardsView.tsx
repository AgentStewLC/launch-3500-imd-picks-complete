import { useT } from "./i18n";
import { forecastCards } from "./forecastCards";
import type { PicksSummary } from "./toppicks";

export function ForecastCards({ picks, cutoff }: { picks: PicksSummary; cutoff?: string }) {
  const t = useT();
  const { legs, total, note, breakEven } = forecastCards(t, picks, cutoff);
  return <section className="forecast-cards" aria-label={t("Your forecasts at a glance")}>
    <ol>{legs.map(({ id, event, league, primary, alternative, missing }) =>
      <li className="forecast-card" key={id}>
        <header>{league && <span className="forecast-league">{league}</span>}<h2>{event}</h2></header>
        {primary ? <>
          <div className="forecast-primary">
            <div className="forecast-selection">
              <p className="forecast-kicker">{t("BEST PICK #1")}</p>
              <h3 className="forecast-choice">{primary.choice}</h3>
              <p className="forecast-market">{[primary.market, primary.period].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="forecast-prob">
              <span>{t("Swarm probability")}</span><strong>{primary.percent}</strong>
              {primary.probability !== undefined && <progress max={1} value={primary.probability} aria-label={t("Swarm probability")} />}
              {primary.range && <small>{primary.range}</small>}
            </div>
          </div>
          <div className="forecast-meta">
            <span title={primary.confidenceNote}>{primary.confidence}</span>
            <span>{primary.risk}</span>{primary.status && <span>{primary.status}</span>}
          </div>
          <p className="forecast-quote"><b>{t("Odds")}</b> {primary.price}</p>
          {primary.settlement && <details className="forecast-rule"><summary>{t("Rule")}</summary><p>{primary.settlement}</p></details>}
          <div className="forecast-answer"><h4>{t("Why the Swarm chose this")}</h4><p>{primary.why}</p></div>
        </> : <p className="forecast-missing">{missing}</p>}
        {alternative ? <div className="forecast-alt">
          <h4>{t("Alternative #{n}", { n: 1 })}</h4>
          <p className="forecast-alt-choice"><strong>{alternative.choice}</strong><b>{alternative.percent}</b></p>
          <p>{[alternative.market, alternative.period, alternative.price, alternative.status].filter(Boolean).join(" · ")}</p>
          {alternative.settlement && <details className="forecast-rule"><summary>{t("Rule")}</summary><p>{alternative.settlement}</p></details>}
          <p>{alternative.why}</p>
        </div> : primary && <p className="forecast-alt-empty">{t("The Swarm named no supported alternative for this event.")}</p>}
      </li>)}</ol>
    {legs.length > 1 && <div className="forecast-total"><h2>{t("Approximate combined odds")}</h2><strong>{total}</strong>{breakEven && <p>{t("Break-even")} · {breakEven}</p>}<p>{note}</p></div>}
  </section>;
}
