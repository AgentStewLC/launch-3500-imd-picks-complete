import { useSyncExternalStore } from "react";
import { LEAGUES } from "./games";
import { getLang, LOCALES, useT } from "./i18n";
import { hasLiveScores } from "./scoreboard";
import { ScoreDetails } from "./inlineScore";
import { scoreFeed } from "./scoreFeed";

const leagues = LEAGUES.filter(l => hasLiveScores(l.path));

export function Scoreboard({ query }: { query: string }) {
  const t = useT();
  const params = new URLSearchParams(query);
  const league = leagues.find(l => l.path === params.get("league")) ?? leagues.find(l => l.sport === "NHL")!;
  const event = params.get("event");
  const feed = scoreFeed(league.path);
  const data = useSyncExternalStore(feed.subscribe, feed.snapshot, () => undefined);
  const rows = data?.rows?.filter(row => !event || event === row.id);
  const locale = LOCALES[getLang()];
  return <section className="scoreboard">
    <h1 className="page-h">{t("Live scores")}</h1>
    <div className="score-controls">
      <label>{t("League")} <select value={league.path} onChange={e => { location.hash = "/live?league=" + encodeURIComponent(e.target.value); }}>
        {leagues.map(l => <option key={l.path} value={l.path}>{l.name}</option>)}
      </select></label>
      {event && <a href={"#/live?league=" + encodeURIComponent(league.path)}>{t("All events")}</a>}
      <span className="fine">ESPN · {t("Checks every minute")}{data?.time && " · " + t("Last checked {time}", { time: new Date(data.time).toLocaleTimeString(locale) })}</span>
    </div>
    {!data ? <p role="status">{t("Loading…")}</p> : !rows ? <p role="status">{t("Scores unavailable")} <button className="btn ghost small" onClick={() => void feed.retry()}>{t("Retry")}</button></p>
    : rows.length === 0 ? <p className="card" role="status">{event ? t("No current score for this event.") : t("No live games or recent finals for this league.")}</p>
    : <ul className="score-grid">{rows.map(row => <li className="card score-card" key={row.id}>
      <ScoreDetails row={row} path={league.path} />
    </li>)}</ul>}
  </section>;
}
