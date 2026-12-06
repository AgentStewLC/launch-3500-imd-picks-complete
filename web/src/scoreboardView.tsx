import { useEffect, useState } from "react";
import { LEAGUES } from "./games";
import { getLang, LOCALES, useT } from "./i18n";
import { hasLiveScores, readScores, type ScoreRow } from "./scoreboard";

const leagues = LEAGUES.filter(l => hasLiveScores(l.path));
const interval = 60000;

export function Scoreboard({ query }: { query: string }) {
  const t = useT();
  const params = new URLSearchParams(query);
  const league = leagues.find(l => l.path === params.get("league")) ?? leagues.find(l => l.sport === "NHL")!;
  const event = params.get("event");
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ path: string; rows?: ScoreRow[]; time?: number }>({ path: "" });
  useEffect(() => {
    let stopped = false;
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      clearTimeout(timer);
      if (document.hidden || request || stopped) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const url = "https://site.api.espn.com/apis/site/v2/sports/" + league.path + "/scoreboard";
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw Error("Scoreboard HTTP " + response.status);
        const rows = readScores(await response.json(), league.path);
        if (!stopped) setResult({ path: league.path, rows, time: Date.now() });
      } catch {
        if (!stopped) setResult({ path: league.path });
      } finally {
        clearTimeout(timeout);
        request = undefined;
        if (!stopped && !document.hidden) timer = setTimeout(read, interval);
      }
    }
    void read();
    document.addEventListener("visibilitychange", read);
    return () => { stopped = true; request?.abort(); clearTimeout(timer); document.removeEventListener("visibilitychange", read); };
  }, [league, attempt]);
  const data = result.path === league.path ? result : undefined;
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
    {!data ? <p role="status">{t("Loading…")}</p> : !rows ? <p role="status">{t("Scores unavailable")} <button className="btn ghost small" onClick={() => retry(n => n + 1)}>{t("Retry")}</button></p>
    : rows.length === 0 ? <p className="card" role="status">{event ? t("No current score for this event.") : t("No live games or recent finals for this league.")}</p>
    : <ul className="score-grid">{rows.map(row => <li className="card score-card" key={row.id}>
      <div className="score-status"><strong className={row.phase === "live" ? "score-live" : ""}>{t(row.phase === "final" ? "Final" : row.phase === "break" ? "Paused" : "Live")}</strong>
        {row.round && <span>{t("Round {n}", { n: row.round })}{row.clock ? " · " + row.clock : ""}</span>}
        {row.detail && <span>{row.detail}</span>}
      </div>
      {row.sides.map((side, i) => <div className="score-side" key={i}><strong>{side.name}</strong>
        {side.won && <small>{t("Winner")}</small>}
        <b className="num">{side.score ?? (!side.sets?.length && league.sport !== "UFC" ? "—" : "")}</b>
        {!!side.sets?.length && <small className="score-sets">{t("Sets")} · {side.sets.join(" · ")}</small>}
      </div>)}
    </li>)}</ul>}
  </section>;
}
