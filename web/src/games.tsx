import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { MAX_GAMES } from "./config";

export type League = { id: number; sport: string; name: string; path: string; teams: boolean };
export const LEAGUES: League[] = [
  { id: 0, sport: "UFC", name: "UFC", path: "mma/ufc", teams: false },
  { id: 1, sport: "NHL", name: "NHL", path: "hockey/nhl", teams: true },
  { id: 2, sport: "NFL", name: "NFL", path: "football/nfl", teams: true },
  { id: 3, sport: "NBA", name: "NBA", path: "basketball/nba", teams: true },
  { id: 4, sport: "MLB", name: "MLB", path: "baseball/mlb", teams: true },
  { id: 5, sport: "Soccer", name: "Premier League", path: "soccer/eng.1", teams: true },
  { id: 6, sport: "Soccer", name: "LaLiga", path: "soccer/esp.1", teams: true },
  { id: 7, sport: "Soccer", name: "UEFA Champions League", path: "soccer/uefa.champions", teams: true },
  { id: 8, sport: "Soccer", name: "MLS", path: "soccer/usa.1", teams: true },
  { id: 9, sport: "Tennis", name: "ATP tennis", path: "tennis/atp", teams: false },
  { id: 10, sport: "Tennis", name: "WTA tennis", path: "tennis/wta", teams: false },
];
export const SPORTS = ["UFC", "NHL", "NFL", "NBA", "MLB", "Soccer", "Tennis"];
const TOO_SOON = 3 * 3600_000;

export type Competitor = { name: string; logo?: string };
export type Game = { key: string; league: League; label: string; title: string; start: string; competitors: Competitor[]; venue?: string; odds?: string };

const ESPN = "https://site.api.espn.com/apis/site/v2/sports";
const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
const clean = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 .,'&\-()/:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

type Raw = { id?: string; name?: string; date?: string; competitions?: RawComp[]; groupings?: { competitions?: RawComp[] }[]; status?: { type?: { state?: string } } };
type RawComp = { id?: string; date?: string; startDate?: string; venue?: { fullName?: string }; odds?: { details?: string }[]; status?: { type?: { state?: string } };
  competitors?: { homeAway?: string; team?: { displayName?: string; logo?: string }; athlete?: { displayName?: string; fullName?: string; flag?: { href?: string } } }[] };

function parse(json: { events?: Raw[] }, lg: League): Game[] {
  const out: Game[] = [];
  for (const ev of json.events ?? []) {
    for (const c of [...(ev.competitions ?? []), ...(ev.groupings ?? []).flatMap((g) => g.competitions ?? [])]) {
      const state = c.status?.type?.state ?? ev.status?.type?.state ?? "pre";
      if (state !== "pre") continue;
      let comps = (c.competitors ?? []).map((x) => ({ name: x.team?.displayName ?? x.athlete?.displayName ?? x.athlete?.fullName ?? "TBD", logo: x.team?.logo ?? x.athlete?.flag?.href, homeAway: x.homeAway }));
      if (comps.length < 2 || comps.some((x) => x.name === "TBD")) continue;
      if (lg.teams) comps = [...comps].sort((a) => (a.homeAway === "away" ? -1 : 1));
      out.push({
        key: `${lg.id}:${ev.id}:${c.id ?? ev.id}`, league: lg, title: lg.teams ? lg.name : String(ev.name ?? lg.name),
        label: clean(lg.teams ? `${comps[0].name} at ${comps[1].name}` : `${comps[0].name} vs ${comps[1].name}`),
        start: String(c.date ?? c.startDate ?? ev.date), competitors: comps.map(({ name, logo }) => ({ name, logo })),
        venue: c.venue?.fullName, odds: c.odds?.[0]?.details,
      });
    }
  }
  return out;
}

async function loadLeague(lg: League, signal: AbortSignal): Promise<Game[]> {
  const days = lg.teams ? 7 : 30;
  const now = new Date();
  const r = await fetch(`${ESPN}/${lg.path}/scoreboard?dates=${ymd(now)}-${ymd(new Date(now.getTime() + days * 864e5))}&limit=300`, { signal });
  if (r.ok) return parse(await r.json(), lg);
  if (r.status !== 400) throw new Error(`${lg.name} ${r.status}`);
  // Some leagues reject a date range: read the week day by day instead.
  const each = await Promise.all(Array.from({ length: 7 }, (_, i) =>
    fetch(`${ESPN}/${lg.path}/scoreboard?dates=${ymd(new Date(now.getTime() + i * 864e5))}&limit=300`, { signal }).then((x) => (x.ok ? x.json() : { events: [] }))));
  const seen = new Set<string>();
  return each.flatMap((j) => parse(j, lg)).filter((g) => !seen.has(g.key) && seen.add(g.key));
}

export async function loadGames(signal: AbortSignal) {
  const res = await Promise.allSettled(LEAGUES.map((l) => loadLeague(l, signal)));
  const events = res.flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .filter((g) => new Date(g.start).getTime() > Date.now())
    .sort((a, b) => +new Date(a.start) - +new Date(b.start));
  const failed = LEAGUES.filter((_, i) => res[i].status === "rejected").map((l) => l.name);
  return { events, failed };
}

/* ---- the slip, saved in this browser ---- */
const SLIP = "imd-picks:slip";
let slip: Game[] = (() => { try { return JSON.parse(localStorage.getItem(SLIP) ?? "[]") as Game[]; } catch { return []; } })();
const ls = new Set<() => void>();
const setSlip = (s: Game[]) => { slip = s; localStorage.setItem(SLIP, JSON.stringify(s)); ls.forEach((f) => f()); };
export const useSlip = () => useSyncExternalStore((f) => (ls.add(f), () => ls.delete(f)), () => slip);
export const clearSlip = () => setSlip([]);
export const liveSlip = (s: Game[]) => s.filter((g) => new Date(g.start).getTime() - Date.now() > TOO_SOON);
export function toggle(g: Game): "added" | "removed" | "full" | "too-soon" {
  if (slip.some((x) => x.key === g.key)) { setSlip(slip.filter((x) => x.key !== g.key)); return "removed"; }
  if (slip.length >= MAX_GAMES) return "full";
  if (new Date(g.start).getTime() - Date.now() < TOO_SOON) return "too-soon";
  setSlip([...slip, g]);
  return "added";
}
export const removeKey = (k: string) => setSlip(slip.filter((x) => x.key !== k));

const dayFmt = (s: string) => new Date(s).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
export const timeFmt = (s: string) => new Date(s).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

export function SportArt({ sport, className }: { sport: string; className?: string }) {
  const s = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, vectorEffect: "non-scaling-stroke" as const };
  const art: Record<string, JSX.Element> = {
    NBA: <><rect x="4" y="4" width="152" height="82" rx="2" {...s} /><line x1="80" y1="4" x2="80" y2="86" {...s} /><circle cx="80" cy="45" r="12" {...s} /><rect x="4" y="30" width="30" height="30" {...s} /><rect x="126" y="30" width="30" height="30" {...s} /></>,
    NHL: <><rect x="4" y="4" width="152" height="82" rx="26" {...s} /><line x1="80" y1="4" x2="80" y2="86" {...s} /><line x1="54" y1="4" x2="54" y2="86" {...s} /><line x1="106" y1="4" x2="106" y2="86" {...s} /><circle cx="80" cy="45" r="10" {...s} /></>,
    NFL: <><rect x="4" y="4" width="152" height="82" rx="2" {...s} />{[30, 55, 80, 105, 130].map((x) => <line key={x} x1={x} y1="4" x2={x} y2="86" {...s} />)}</>,
    MLB: <><path d="M80 82 L20 30 A85 85 0 0 1 140 30 Z" {...s} /><rect x="72" y="46" width="16" height="16" transform="rotate(45 80 54)" {...s} /></>,
    Soccer: <><rect x="4" y="4" width="152" height="82" rx="2" {...s} /><line x1="80" y1="4" x2="80" y2="86" {...s} /><circle cx="80" cy="45" r="14" {...s} /><rect x="4" y="25" width="22" height="40" {...s} /><rect x="134" y="25" width="22" height="40" {...s} /></>,
    Tennis: <><rect x="4" y="4" width="152" height="82" rx="2" {...s} /><line x1="80" y1="4" x2="80" y2="86" {...s} /><line x1="4" y1="18" x2="156" y2="18" {...s} /><line x1="4" y1="72" x2="156" y2="72" {...s} /><line x1="40" y1="18" x2="40" y2="72" {...s} /><line x1="120" y1="18" x2="120" y2="72" {...s} /><line x1="40" y1="45" x2="120" y2="45" {...s} /></>,
    UFC: <><path d="M48 4h64l44 44-44 38H48L4 48z" {...s} /><circle cx="80" cy="45" r="14" {...s} /></>,
  };
  return <svg viewBox="0 0 160 90" className={className} aria-hidden="true">{art[sport] ?? art.Soccer}</svg>;
}

export function GamesList() {
  const [all, setAll] = useState<Game[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [sport, setSport] = useState("All");
  const [q, setQ] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const s = useSlip();
  const picked = useMemo(() => new Set(s.map((g) => g.key)), [s]);
  useEffect(() => {
    const ac = new AbortController();
    loadGames(ac.signal).then((d) => { setAll(d.events); setFailed(d.failed); }).catch((e) => !ac.signal.aborted && setErr(String(e)));
    return () => ac.abort();
  }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (all ?? []).filter((g) => (sport === "All" || g.league.sport === sport) && (!t || `${g.label} ${g.title} ${g.league.name}`.toLowerCase().includes(t))).slice(0, 120);
  }, [all, sport, q]);
  const counts = useMemo(() => Object.fromEntries(SPORTS.map((x) => [x, (all ?? []).filter((g) => g.league.sport === x).length])), [all]);
  const onPick = (g: Game) => {
    const r = toggle(g);
    setHint(r === "full" ? `A slip holds at most ${MAX_GAMES} games. Remove one to add this game.` : r === "too-soon" ? "This game starts in under 3 hours, too soon for the Swarm to research it." : null);
  };
  let day = "";
  return (
    <section aria-labelledby="games-h" className="games">
      <h2 id="games-h" className="sr">Upcoming games</h2>
      <div className="filters">
        <div className="chips" role="group" aria-label="Filter by sport">
          {["All", ...SPORTS].map((x) => (
            <button key={x} className="chip" aria-pressed={sport === x} onClick={() => setSport(x)}>{x}{all && x !== "All" ? <span className="count">{counts[x]}</span> : null}</button>
          ))}
        </div>
        <label className="search"><span className="sr">Search teams, fighters or players</span>
          <input type="search" placeholder="Search teams, fighters, players" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      <p className="hint" role="status">{hint ?? `Tap a game to add it to your slip. Up to ${MAX_GAMES} games, 1 IMD in total.`}</p>
      {err && <p className="note err">Games could not load: {err}</p>}
      {!all && !err && <ul className="grid" aria-hidden="true">{[0, 1, 2, 3].map((i) => <li key={i} className="game skeleton" />)}</ul>}
      {all && failed.length > 0 && <p className="fine">Schedules did not load from ESPN for: {failed.join(", ")}.</p>}
      {all && shown.length === 0 && <p className="muted pad">No upcoming {sport === "All" ? "" : `${sport} `}games{q ? " match that search" : " on the schedule right now"}. Team sports show the next 7 days, UFC and tennis the next 30.</p>}
      <ul className="grid">
        {shown.flatMap((g) => {
          const d = dayFmt(g.start);
          const head = d !== day ? ((day = d), <li key={`d-${d}`} className="day"><h3>{d}</h3></li>) : null;
          const on = picked.has(g.key);
          const soon = new Date(g.start).getTime() - Date.now() < TOO_SOON;
          return [head, (
            <li key={g.key}>
              <button className="game" aria-pressed={on} onClick={() => onPick(g)} disabled={soon && !on}>
                <SportArt sport={g.league.sport} className="game-art" />
                <span className="game-meta"><span className="league">{g.league.name}</span><span>{timeFmt(g.start)}</span></span>
                <span className="teams">{g.competitors.map((c) => (
                  <span key={c.name} className="team">{c.logo ? <img src={c.logo} alt="" width={28} height={28} loading="lazy" /> : <span className="dot" aria-hidden="true" />}<span className="tname">{c.name}</span></span>
                ))}</span>
                <span className="game-foot"><span className="fine">{soon ? "Starts too soon" : g.odds ?? g.venue ?? ""}</span><span className="add">{on ? "On slip ✓" : "Add"}</span></span>
              </button>
            </li>
          )];
        })}
      </ul>
    </section>
  );
}

export function Slip({ onCheckout }: { onCheckout: () => void }) {
  const s = useSlip();
  const ok = liveSlip(s);
  return (
    <div className="slip">
      <div className="slip-head"><h2>Your slip</h2><span className="slip-count num">{s.length} of {MAX_GAMES}</span></div>
      <div className="meter" aria-hidden="true"><span style={{ width: `${(s.length / MAX_GAMES) * 100}%` }} /></div>
      {s.length === 0 ? <p className="muted">Add upcoming games from any sport. The Swarm picks the markets and says Bet or No bet for each one.</p> : (
        <ul className="slip-list">{s.map((g) => (
          <li key={g.key} className={`slip-game${ok.includes(g) ? "" : " stale"}`}>
            <span><span className="league">{g.league.name}</span><span className="block">{g.label}</span><span className="fine">{timeFmt(g.start)}</span></span>
            <button className="x" aria-label={`Remove ${g.label}`} onClick={() => removeKey(g.key)}>×</button>
          </li>))}
        </ul>
      )}
      <div className="price"><span>Total</span><span className="total num">1 IMD</span></div>
      <p className="fine">0.50 IMD buys the Swarm job · 0.25 IMD developer · 0.25 IMD burned</p>
      <button className="btn primary block" disabled={ok.length === 0} onClick={onCheckout}>{ok.length ? `Research ${ok.length} game${ok.length > 1 ? "s" : ""} for 1 IMD` : "Add a game to continue"}</button>
    </div>
  );
}
