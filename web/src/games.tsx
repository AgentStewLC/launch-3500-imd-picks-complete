import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { MAX_GAMES } from "./config";

export type League = { id: number; sport: string; name: string; path: string; teams: boolean };
export const LEAGUES: League[] = [
  { id: 0, sport: "UFC", name: "UFC", path: "mma/ufc", teams: false },
  { id: 1, sport: "NHL", name: "NHL", path: "hockey/nhl", teams: true },
  { id: 2, sport: "NFL", name: "NFL", path: "football/nfl", teams: true },
  { id: 3, sport: "NBA", name: "NBA", path: "basketball/nba", teams: true },
  { id: 4, sport: "MLB", name: "MLB", path: "baseball/mlb", teams: true },
  { id: 5, sport: "Football", name: "Premier League", path: "soccer/eng.1", teams: true },
  { id: 6, sport: "Football", name: "LaLiga", path: "soccer/esp.1", teams: true },
  { id: 7, sport: "Football", name: "Champions League", path: "soccer/uefa.champions", teams: true },
  { id: 8, sport: "Football", name: "MLS", path: "soccer/usa.1", teams: true },
  { id: 9, sport: "Tennis", name: "ATP", path: "tennis/atp", teams: false },
  { id: 10, sport: "Tennis", name: "WTA", path: "tennis/wta", teams: false },
];
export const SPORTS = ["UFC", "NHL", "NFL", "NBA", "MLB", "Tennis", "Football"];
export const leagueByName = (n: string) => LEAGUES.find((l) => l.name === n || l.name.toLowerCase() === n.toLowerCase());
const TOO_SOON = 3 * 3600_000;

export type Competitor = { name: string; logo?: string; record?: string; side?: "home" | "away" };
/** Bookmaker line as ESPN publishes it, with the provider named. American odds; no-vig probabilities are derived, not invented. */
export type Odds = { provider: string; details?: string; overUnder?: number; home?: number; away?: number; draw?: number };
export type Game = { key: string; league: League; label: string; title: string; start: string; competitors: Competitor[]; venue?: string; odds?: Odds; espnId: string };

/** American odds to the bookmaker's implied probability (vig included). */
export const implied = (a: number) => (a > 0 ? 100 / (a + 100) : -a / (-a + 100));
/** Implied probabilities with the bookmaker margin removed proportionally. Returns null when the book line is incomplete. */
export function noVig(o?: Odds) {
  if (!o || o.home === undefined || o.away === undefined) return null;
  const raw = { home: implied(o.home), away: implied(o.away), draw: o.draw !== undefined ? implied(o.draw) : 0 };
  const sum = raw.home + raw.away + raw.draw;
  return { home: raw.home / sum, away: raw.away / sum, draw: raw.draw ? raw.draw / sum : undefined, margin: sum - 1 };
}
export const pct = (p?: number | null, d = 0) => (p === undefined || p === null || Number.isNaN(p) ? "n/a" : `${(p * 100).toFixed(d)}%`);
export const american = (a?: number) => (a === undefined ? "n/a" : a > 0 ? `+${a}` : `${a}`);

const ESPN = "https://site.api.espn.com/apis/site/v2/sports";
const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
const clean = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 .,'&\-()/:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
const num = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/^EVEN$/i, "100")); return Number.isFinite(n) && n !== 0 ? n : undefined; };

type RawOdds = { provider?: { displayName?: string; name?: string }; details?: string; overUnder?: number; drawOdds?: { moneyLine?: number };
  homeTeamOdds?: { moneyLine?: number }; awayTeamOdds?: { moneyLine?: number };
  moneyline?: { home?: { close?: { odds?: string }; open?: { odds?: string } }; away?: { close?: { odds?: string }; open?: { odds?: string } }; draw?: { close?: { odds?: string } } } };
type RawComp = { id?: string; date?: string; startDate?: string; venue?: { fullName?: string }; odds?: RawOdds[]; status?: { type?: { state?: string } };
  competitors?: { homeAway?: string; records?: { summary?: string }[]; team?: { displayName?: string; logo?: string }; athlete?: { displayName?: string; fullName?: string; flag?: { href?: string } } }[] };
type Raw = { id?: string; name?: string; date?: string; competitions?: RawComp[]; groupings?: { competitions?: RawComp[] }[]; status?: { type?: { state?: string } } };

function parseOdds(r?: RawOdds): Odds | undefined {
  if (!r) return undefined;
  const o: Odds = {
    provider: r.provider?.displayName ?? r.provider?.name ?? "Bookmaker", details: r.details, overUnder: r.overUnder,
    home: num(r.moneyline?.home?.close?.odds ?? r.homeTeamOdds?.moneyLine ?? r.moneyline?.home?.open?.odds),
    away: num(r.moneyline?.away?.close?.odds ?? r.awayTeamOdds?.moneyLine ?? r.moneyline?.away?.open?.odds),
    draw: num(r.moneyline?.draw?.close?.odds ?? r.drawOdds?.moneyLine),
  };
  return o.details || o.home !== undefined ? o : undefined;
}

export function parse(json: { events?: Raw[] }, lg: League): Game[] {
  const out: Game[] = [];
  for (const ev of json.events ?? []) {
    for (const c of [...(ev.competitions ?? []), ...(ev.groupings ?? []).flatMap((g) => g.competitions ?? [])]) {
      const state = c.status?.type?.state ?? ev.status?.type?.state ?? "pre";
      if (state !== "pre") continue;
      let comps = (c.competitors ?? []).map((x) => ({
        name: x.team?.displayName ?? x.athlete?.displayName ?? x.athlete?.fullName ?? "TBD", logo: x.team?.logo ?? x.athlete?.flag?.href,
        record: x.records?.[0]?.summary, side: x.homeAway === "home" ? "home" as const : x.homeAway === "away" ? "away" as const : undefined,
      }));
      if (comps.length < 2 || comps.some((x) => x.name === "TBD")) continue;
      if (lg.teams) comps = [...comps].sort((a) => (a.side === "away" ? -1 : 1));
      out.push({
        key: `${lg.id}:${ev.id}:${c.id ?? ev.id}`, espnId: String(c.id ?? ev.id), league: lg, title: lg.teams ? lg.name : String(ev.name ?? lg.name),
        label: clean(lg.teams ? `${comps[0].name} at ${comps[1].name}` : `${comps[0].name} vs ${comps[1].name}`),
        start: String(c.date ?? c.startDate ?? ev.date), competitors: comps, venue: c.venue?.fullName, odds: parseOdds(c.odds?.[0]),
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
  return { events, failed, at: Date.now() };
}

/** One shared schedule load per page session, so Home and Sports do not fetch twice. */
let cache: Promise<Awaited<ReturnType<typeof loadGames>>> | null = null;
export function useSchedule() {
  const [d, setD] = useState<Awaited<ReturnType<typeof loadGames>> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    cache ??= loadGames(new AbortController().signal);
    cache.then((x) => live && setD(x)).catch((e) => { cache = null; if (live) setErr(String(e)); });
    return () => { live = false; };
  }, []);
  return { data: d, err };
}

/* ---- the selection, saved in this browser ---- */
const SLIP = "imd-picks:slip";
const SAVED = "imd-picks:saved";
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "") as T; } catch { return d; } };
let slip: Game[] = read<Game[]>(SLIP, []);
const ls = new Set<() => void>();
const setSlip = (s: Game[]) => { slip = s; localStorage.setItem(SLIP, JSON.stringify(s)); ls.forEach((f) => f()); };
export const useSlip = () => useSyncExternalStore((f) => (ls.add(f), () => ls.delete(f)), () => slip);
export const clearSlip = () => setSlip([]);
export const liveSlip = (s: Game[]) => s.filter((g) => new Date(g.start).getTime() - Date.now() > TOO_SOON);
export const tooSoon = (g: Game) => new Date(g.start).getTime() - Date.now() < TOO_SOON;
export function toggle(g: Game): "added" | "removed" | "full" | "too-soon" {
  if (slip.some((x) => x.key === g.key)) { setSlip(slip.filter((x) => x.key !== g.key)); return "removed"; }
  if (slip.length >= MAX_GAMES) return "full";
  if (tooSoon(g)) return "too-soon";
  setSlip([...slip, g]);
  return "added";
}
export const removeKey = (k: string) => setSlip(slip.filter((x) => x.key !== k));

export type Saved = { id: string; name: string; savedAt: number; games: Game[] };
let saved: Saved[] = read<Saved[]>(SAVED, []);
const ss = new Set<() => void>();
const setSaved = (s: Saved[]) => { saved = s; localStorage.setItem(SAVED, JSON.stringify(s)); ss.forEach((f) => f()); };
export const useSaved = () => useSyncExternalStore((f) => (ss.add(f), () => ss.delete(f)), () => saved);
export const saveSelection = (name: string) => slip.length && setSaved([{ id: String(Date.now()), name: name || `Selection of ${slip.length}`, savedAt: Date.now(), games: slip }, ...saved].slice(0, 30));
export const deleteSaved = (id: string) => setSaved(saved.filter((s) => s.id !== id));
export const loadSaved = (s: Saved) => setSlip(liveSlip(s.games).slice(0, MAX_GAMES));

export const dayFmt = (s: string) => new Date(s).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
export const timeFmt = (s: string) => new Date(s).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const DAYS = [{ id: "any", label: "Any day" }, { id: "today", label: "Today" }, { id: "tomorrow", label: "Tomorrow" }, { id: "week", label: "Next 7 days" }, { id: "later", label: "Later" }];
const dayStart = (offset: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() + offset * 864e5; };
const inDay = (g: Game, f: string) => {
  const t = new Date(g.start).getTime();
  return f === "any" || (f === "today" && t < dayStart(1)) || (f === "tomorrow" && t >= dayStart(1) && t < dayStart(2)) || (f === "week" && t < dayStart(7)) || (f === "later" && t >= dayStart(7));
};

export function Logo({ c }: { c: Competitor }) {
  return c.logo ? <img src={c.logo} alt="" width={28} height={28} loading="lazy" referrerPolicy="no-referrer" /> : <span className="mono-badge" aria-hidden="true">{c.name.slice(0, 1)}</span>;
}

/** One event row: competitors, records, bookmaker line and the add control. */
export function GameCard({ g, on, onPick }: { g: Game; on: boolean; onPick: (g: Game) => void }) {
  const nv = noVig(g.odds);
  const soon = tooSoon(g);
  return (
    <button className="game" aria-pressed={on} onClick={() => onPick(g)} disabled={soon && !on}>
      <span className="game-meta"><span className="league">{g.league.name}</span><time dateTime={g.start}>{timeFmt(g.start)}</time></span>
      <span className="teams">{g.competitors.map((c) => (
        <span key={c.name} className="team"><Logo c={c} /><span className="tname">{c.name}</span>
          <span className="tside num">{c.record ? c.record : ""}{nv && c.side ? <span className="prob"> {pct(c.side === "home" ? nv.home : nv.away)}</span> : null}</span></span>
      ))}</span>
      <span className="game-foot">
        <span className="fine">{soon ? "Starts too soon to research" : g.odds ? `${g.odds.provider}${g.odds.details ? ` · ${g.odds.details}` : ""}${nv?.draw ? ` · draw ${pct(nv.draw)}` : ""}` : "No bookmaker line yet"}</span>
        <span className="add">{on ? "Added" : "Add"}</span>
      </span>
    </button>
  );
}

export function GamesList({ limit, compact }: { limit?: number; compact?: boolean }) {
  const { data, err } = useSchedule();
  const all = data?.events ?? null;
  const [sport, setSport] = useState("All");
  const [day, setDay] = useState("any");
  const [q, setQ] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const s = useSlip();
  const picked = useMemo(() => new Set(s.map((g) => g.key)), [s]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (all ?? []).filter((g) => (sport === "All" || g.league.sport === sport) && inDay(g, day) && (!t || `${g.label} ${g.title} ${g.league.name}`.toLowerCase().includes(t))).slice(0, limit ?? 160);
  }, [all, sport, q, day, limit]);
  const counts = useMemo(() => Object.fromEntries(SPORTS.map((x) => [x, (all ?? []).filter((g) => g.league.sport === x).length])), [all]);
  const onPick = (g: Game) => {
    const r = toggle(g);
    setHint(r === "full" ? `You can select at most ${MAX_GAMES} events. Remove one to add this.` : r === "too-soon" ? "This event starts in under 3 hours, too soon for the Swarm to research it." : r === "added" ? `Added ${g.label}.` : `Removed ${g.label}.`);
  };
  let dayHead = "";
  return (
    <section aria-labelledby="games-h" className="games">
      <h2 id="games-h" className={compact ? "" : "sr"}>Upcoming events</h2>
      {!compact && (
        <div className="filters">
          <div className="chips" role="group" aria-label="Filter by sport">
            {["All", ...SPORTS].map((x) => (
              <button key={x} className="chip" aria-pressed={sport === x} onClick={() => setSport(x)}>{x}{all && x !== "All" ? <span className="count num">{counts[x]}</span> : null}</button>
            ))}
          </div>
          <div className="filter-row">
            <label className="field-inline"><span>Date</span>
              <select value={day} onChange={(e) => setDay(e.target.value)}>{DAYS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
            <label className="search"><span className="sr">Search teams, fighters or players</span>
              <input type="search" placeholder="Search teams, fighters, players" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          </div>
        </div>
      )}
      <p className="hint" role="status">{hint ?? `Tap an event to add it. Select 1 to ${MAX_GAMES} events from any sports.`}</p>
      {err && <p className="note err">Schedules could not load from ESPN: {err}</p>}
      {!all && !err && <ul className="grid" aria-hidden="true">{[0, 1, 2, 3].map((i) => <li key={i} className="game skeleton" />)}</ul>}
      {data && data.failed.length > 0 && <p className="fine">ESPN did not answer for: {data.failed.join(", ")}.</p>}
      {all && shown.length === 0 && <p className="muted pad">No upcoming {sport === "All" ? "" : `${sport} `}events{q ? " match that search" : " in this window"}. Team sports list the next 7 days, UFC and tennis the next 30.</p>}
      <ul className="grid">
        {shown.flatMap((g) => {
          const d = dayFmt(g.start);
          const head = !compact && d !== dayHead ? ((dayHead = d), <li key={`d-${d}`} className="day"><h3>{d}</h3></li>) : null;
          return [head, <li key={g.key}><GameCard g={g} on={picked.has(g.key)} onPick={onPick} /></li>];
        })}
      </ul>
    </section>
  );
}

/** The selection panel: what is selected, how many remain, and the one action. */
export function Slip({ onCheckout }: { onCheckout: () => void }) {
  const s = useSlip();
  const ok = liveSlip(s);
  const [name, setName] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  return (
    <div className="slip">
      <div className="slip-head"><h2>Your selection</h2><span className="slip-count num">{s.length} of {MAX_GAMES}</span></div>
      <div className="meter" aria-hidden="true"><span style={{ width: `${(s.length / MAX_GAMES) * 100}%` }} /></div>
      {s.length === 0 ? <p className="muted">Add 1 to {MAX_GAMES} upcoming events from any sports. The Swarm chooses the markets and may recommend no pick.</p> : (
        <ul className="slip-list">{s.map((g) => (
          <li key={g.key} className={`slip-game${ok.includes(g) ? "" : " stale"}`}>
            <span><span className="league">{g.league.name}</span><span className="block">{g.label}</span><span className="fine">{ok.includes(g) ? timeFmt(g.start) : "Starts too soon, will be left out"}</span></span>
            <button className="x" aria-label={`Remove ${g.label}`} onClick={() => removeKey(g.key)}>×</button>
          </li>))}
        </ul>
      )}
      <div className="price"><span>One analysis</span><span className="total num">1 IMD</span></div>
      <p className="fine">0.50 funds Swarm research · 0.25 developer · 0.25 burned</p>
      <button className="btn primary block" disabled={ok.length === 0} onClick={onCheckout}>{ok.length ? `Research ${ok.length} event${ok.length > 1 ? "s" : ""} for 1 IMD` : "Add an event to continue"}</button>
      {s.length > 0 && (
        <form className="save-row" onSubmit={(e) => { e.preventDefault(); saveSelection(name.trim()); setName(""); setSavedMsg("Saved to My Dashboard."); }}>
          <label className="sr" htmlFor="save-name">Name this selection</label>
          <input id="save-name" placeholder="Name this selection" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <button className="btn ghost small" type="submit">Save</button>
          <span className="fine" role="status">{savedMsg}</span>
        </form>
      )}
    </div>
  );
}
