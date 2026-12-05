import { useT } from "./i18n";
import { forecastCards } from "./forecastCards";
import type { PicksSummary } from "./toppicks";

export function ForecastCards({ picks, cutoff }: { picks: PicksSummary; cutoff?: string }) {
  const t = useT();
  const { legs, total, note, breakEven } = forecastCards(t, picks, cutoff);
  return <section className="forecast-cards" aria-label={t("Your forecasts at a glance")}>
    <ol>{legs.map(leg => <li className="forecast-card" key={leg.id}>
      <header><span>{leg.league}</span><h2>{leg.event}</h2></header>
      {leg.primary ? <>
        <p className="forecast-market">{leg.primary.market}{leg.primary.rules && ` · ${leg.primary.rules}`}</p>
        <div className="forecast-choice"><strong>{leg.primary.choice}</strong><span aria-label={t("Winning probability")}>{leg.primary.percent}</span></div>
        {leg.primary.probability !== undefined && <progress max={1} value={leg.primary.probability} aria-label={t("Winning probability")} />}
        <div className="forecast-meta"><span title={leg.primary.confidenceNote}>{leg.primary.confidence} · {leg.primary.risk}</span><span>{leg.primary.price}</span></div>
        {leg.primary.range && <p className="fine">{t("Probability range")} · {leg.primary.range}</p>}
        {leg.primary.status && <p className="fine">{leg.primary.status}</p>}
        <p className="forecast-why"><strong>{t("Why the Swarm chose this")}</strong> {leg.primary.why}</p>
      </> : <p>{leg.missing}</p>}
      {leg.alternative ? <div className="forecast-alt">
        <strong>{t("Alternative #{n}", { n: 1 })}</strong>
        <p>{leg.alternative.label}{leg.alternative.rules && ` · ${leg.alternative.rules}`} <b>{leg.alternative.percent}</b></p>
        <p className="fine">{[leg.alternative.price, leg.alternative.status].filter(Boolean).join(" · ")}</p>
        <p>{leg.alternative.why}</p>
      </div> : leg.primary && <p className="fine forecast-alt">{t("The Swarm named no supported alternative for this event.")}</p>}
    </li>)}</ol>
    {legs.length > 1 && <div className="forecast-total"><h2>{t("Approximate combined odds")}</h2><strong>{total}</strong>{breakEven && <p>{t("Break-even")} · {breakEven}</p>}<p>{note}</p></div>}
  </section>;
}
