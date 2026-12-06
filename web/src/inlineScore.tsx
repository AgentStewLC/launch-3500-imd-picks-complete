import { useEffect, useState, useSyncExternalStore } from "react";
import { getLang, LOCALES, useT } from "./i18n";
import { scoreFeed } from "./scoreFeed";
import { hasLiveScores, scoreWindow, type ScoreRow } from "./scoreboard";

export function ScoreDetails({ row, path }: { row: ScoreRow; path: string }) {
  const t = useT();
  return <>
    <div className="score-status"><strong className={row.phase === "live" ? "score-live" : ""}>{t(row.phase === "final" ? "Final" : row.phase === "break" ? "Paused" : "Live")}</strong>
      {row.round && <span>{t("Round {n}", { n: row.round })}{row.clock ? " · " + row.clock : ""}</span>}
      {row.detail && <span>{row.detail}</span>}
    </div>
    {row.sides.map((side, i) => <div className="score-side" key={i}><strong>{side.name}</strong>
      {side.won && <small>{t("Winner")}</small>}
      <b className="num">{side.score ?? (!side.sets?.length && !path.startsWith("mma/") ? "—" : "")}</b>
      {!!side.sets?.length && <small className="score-sets">{t("Sets")} · {side.sets.join(" · ")}</small>}
    </div>)}
  </>;
}

export function InlineScore({ path, id, start }: { path?: string; id?: string; start?: string }) {
  const [now, setNow] = useState(Date.now);
  const time = Date.parse(start ?? "");
  const supported = !!path && hasLiveScores(path) && !!id && /^\d+$/.test(id) && Number.isFinite(time);
  const window = scoreWindow(path, time, now);
  useEffect(() => {
    if (!supported || !Number.isFinite(window.next)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(2147483647, Math.max(1, window.next - Date.now())));
    return () => clearTimeout(timer);
  }, [supported, window.next, now]);
  if (!supported || !window.active) return null;
  return <FixtureScore path={path!} id={id!} started={now >= time} />;
}

function FixtureScore({ path, id, started }: { path: string; id: string; started: boolean }) {
  const t = useT();
  const feed = scoreFeed(path);
  const data = useSyncExternalStore(feed.subscribe, feed.snapshot, () => undefined);
  const row = data?.rows?.find(row => row.id === id);
  if (!row && !started) return null;
  if (!row) return <div className="inline-score-note fine no-print">{t("Live scores")} · {t(!data ? "Loading…" : data.rows ? "No current score for this event." : "Scores unavailable")}</div>;
  return <section className="inline-score no-print" aria-label={t("Live scores")}>
    <ScoreDetails row={row} path={path} />
    {data?.time && <small className="fine">ESPN · {t("Last checked {time}", { time: new Date(data.time).toLocaleTimeString(LOCALES[getLang()], { hour: "2-digit", minute: "2-digit" }) })}</small>}
  </section>;
}
