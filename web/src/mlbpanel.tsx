/**
 * V16.8: the MLB additions to the existing Sports view, built only from classes the site already styles
 * (note, facts, center, table-wrap, cmp). The Baseball tab gets a source line and live / latest final scores;
 * an MLB matchup gets season statistics and probable pitchers. Nothing here touches selection or payment.
 */
import { useEffect, useState } from "react";
import { useT } from "./i18n";
import type { Game } from "./feed";
import { locale } from "./games";
import { MLB_TERMS_URL, mlbMeta, mlbScores, pitcherStats, teamStats, type MlbGame, type MlbPerson, type TeamStats } from "./mlb";

const sourceDay = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString(locale(), { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const stamp = (v: string) => new Date(v).toLocaleString(locale());
const LABELS: Record<string, string> = { homeRuns: "Home runs", battingAverage: "Batting average", runsBattedIn: "Runs batted in", earnedRunAverage: "Earned run average", strikeouts: "Strikeouts" };

/** MLBAM's notice, shown wherever Stats API data is shown. */
export function MlbCredit() {
  const t = useT();
  return <p className="fine">{t("MLB data © MLB Advanced Media, L.P., read from the MLB Stats API. Individual, non-commercial use only.")} <a href={MLB_TERMS_URL} target="_blank" rel="noopener noreferrer">{t("Terms")}</a></p>;
}

/** Shown above the Baseball list: where the list came from, the window it covers, and the scores. */
export function MlbBoard({ listed, pending = false }: { listed: number; pending?: boolean }) {
  const t = useT();
  const m = mlbMeta();
  return (
    <div className="note mlb-board" role="region" aria-label={t("MLB schedule and scores")}>
      {pending ? <p role="status">{t("Loading the MLB schedule…")}</p> : m?.source === "mlb-statsapi" && m.listed === 0 ? (
        <p>{t("No upcoming MLB games have been published in the schedule window.")} {t("Schedule from the MLB Stats API, read {d}.", { d: stamp(m.readAt) })}</p>
      ) : m?.source === "mlb-statsapi" ? <>
        <p>{m.offseason && m.from && m.to ? t("MLB off-season: these are the next scheduled MLB games, {a} to {b}.", { a: sourceDay(m.from), b: sourceDay(m.to) }) : t("MLB games for the next 7 days.")} {t("Schedule from the MLB Stats API, read {d}.", { d: stamp(m.readAt) })}</p>
        {listed > 0 && m.joined < m.listed && <p className="fine">{t("Games ESPN does not list yet can be viewed but not researched until ESPN lists them.")}</p>}
      </> : m?.source === "espn-fallback" ? <p>{t("MLB Stats API unavailable: showing ESPN's MLB schedule.")}</p> : null}
      <MlbScores />
      <MlbCredit />
    </div>
  );
}

const line = (g: MlbGame) => `${g.away.abbr ?? g.away.name} ${g.away.score ?? "–"} · ${g.home.abbr ?? g.home.name} ${g.home.score ?? "–"}`;
function MlbScores() {
  const t = useT();
  const [s, setS] = useState<{ data?: Awaited<ReturnType<typeof mlbScores>>; err?: boolean; n: number }>({ n: 0 });
  useEffect(() => {
    let live = true;
    const read = () => mlbScores().then((data) => live && setS((x) => ({ data, n: x.n })), () => live && setS((x) => ({ err: true, n: x.n })));
    read();
    const i = setInterval(read, 60_000);
    return () => { live = false; clearInterval(i); };
  }, [s.n]); // eslint-disable-line
  if (s.err) return <p className="fine" role="alert">{t("MLB scores could not be loaded.")} <button className="linkish" onClick={() => setS((x) => ({ n: x.n + 1 }))}>{t("Retry")}</button></p>;
  if (!s.data) return <p className="fine" role="status">{t("Loading MLB scores…")}</p>;
  const d = s.data;
  return (
    <details className="mlb-scores">
      <summary className="strong">{d.live.length ? t("{n} MLB games live now", { n: d.live.length }) : t("No live MLB games right now.")}{d.finals.length && d.finalsDate ? ` · ${t("Latest final scores, {d}", { d: sourceDay(d.finalsDate) })}` : ""}</summary>
      <ul className="dots">
        {d.live.map((g) => <li key={g.pk}><span className="strong">{t("Live")}</span> · <span className="num">{line(g)}</span>{g.inning ? <span className="fine"> · {g.inning}</span> : null}</li>)}
        {d.finals.map((g) => <li key={g.pk}><span className="strong">{t("Final")}</span> · <span className="num">{line(g)}</span>{g.series ? <span className="fine"> · {g.series}</span> : null}</li>)}
      </ul>
    </details>
  );
}

const v = (x?: string | number) => (x === undefined || x === null || x === "" ? "–" : String(x));
function TeamCol({ name, s, probable, season }: { name: string; s: TeamStats | null; probable?: MlbPerson; season: string }) {
  const t = useT();
  const h = s?.hitting, p = s?.pitching;
  return (
    <section className="center-col" aria-label={t("Season statistics: {x}", { x: name })}>
      <h4 className="center-h">{name}</h4>
      {s ? <>
        <p className="fine">{t("Season {s}", { s: s.season })}{p?.wins !== undefined ? ` · ${p.wins}-${p.losses}` : ""}</p>
        <dl className="facts">
          {h && <div><dt>{t("Hitting")}</dt><dd className="num">AVG {v(h.avg)} · OBP {v(h.obp)} · SLG {v(h.slg)} · OPS {v(h.ops)} · HR {v(h.homeRuns)} · R {v(h.runs)}</dd></div>}
          {p && <div><dt>{t("Pitching")}</dt><dd className="num">ERA {v(p.era)} · WHIP {v(p.whip)} · K {v(p.strikeOuts)} · BB {v(p.baseOnBalls)} · SV {v(p.saves)}</dd></div>}
        </dl>
        {!!s.leaders.length && <ul className="dots">{s.leaders.map((l) => <li key={l.category}>{t(LABELS[l.category] ?? l.category)} · <span className="strong">{l.name}</span> <span className="num">{l.value}</span></li>)}</ul>}
      </> : <p className="fine">{t("No season statistics published.")}</p>}
      <Probable p={probable} season={season} />
    </section>
  );
}
function Probable({ p, season }: { p?: MlbPerson; season: string }) {
  const t = useT();
  const [st, setSt] = useState<Awaited<ReturnType<typeof pitcherStats>> | undefined>(undefined);
  useEffect(() => { let live = true; if (p) pitcherStats(p.id, season).then((x) => live && setSt(x), () => live && setSt(null)); return () => { live = false; }; }, [p?.id, season]); // eslint-disable-line
  if (!p) return <p className="fine">{t("Probable pitcher")}: {t("Not announced yet")}</p>;
  const s = st?.stat;
  return <p className="fine">{t("Probable pitcher")}: <span className="strong">{p.name}</span>{s ? <span className="num"> · {st!.season} · {v(s.wins)}-{v(s.losses)} · ERA {v(s.era)} · WHIP {v(s.whip)} · K {v(s.strikeOuts)} · IP {v(s.inningsPitched)}</span> : null}</p>;
}

/** Season statistics for both clubs and the probable pitchers, from the MLB Stats API. */
export function MlbStats({ g }: { g: Game }) {
  const t = useT();
  const m = g.mlb!;
  // Spring Training and exhibitions, and any game before its season has begun, show the last completed season.
  const season = m.type === "S" || m.type === "E" || new Date().getUTCFullYear() < Number(m.season) ? String(Number(m.season) - 1) : m.season;
  const [s, setS] = useState<{ away?: TeamStats | null; home?: TeamStats | null; err?: boolean; n: number }>({ n: 0 });
  useEffect(() => {
    let live = true;
    Promise.all([teamStats(m.awayId, season), teamStats(m.homeId, season)])
      .then(([away, home]) => live && setS((x) => ({ away, home, n: x.n })), () => live && setS((x) => ({ err: true, n: x.n })));
    return () => { live = false; };
  }, [m.pk, s.n]); // eslint-disable-line
  const away = g.competitors.find((c) => c.side === "away")?.name ?? "", home = g.competitors.find((c) => c.side === "home")?.name ?? "";
  return (
    <div className="center mlb-stats">
      <p className="strong">{t("MLB statistics")}{m.series ? ` · ${m.series}` : ""}</p>
      {s.err ? <p className="fine" role="alert">{t("Statistics could not be loaded from the MLB Stats API.")} <button className="linkish" onClick={() => setS((x) => ({ n: x.n + 1 }))}>{t("Retry")}</button></p>
        : s.away === undefined ? <p className="fine" role="status">{t("Loading MLB statistics…")}</p>
        : <div className="center-grid">
            <TeamCol name={away} s={s.away} probable={m.awayProbable} season={season} />
            <TeamCol name={home} s={s.home ?? null} probable={m.homeProbable} season={season} />
          </div>}
      <MlbCredit />
    </div>
  );
}
