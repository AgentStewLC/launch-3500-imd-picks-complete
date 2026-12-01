/**
 * V16.8: MLB from the MLB Stats API (statsapi.mlb.com/api/v1), the primary MLB source. Kept free of React so Node
 * tests can run it with a stub fetcher.
 *
 * Why MLB was missing: every team sport reads ESPN for the next 7 days. In the MLB off-season (November to mid
 * February) that window has no MLB games, so the Baseball tab disappeared. The Stats API publishes the whole next
 * season, so the MLB list now reads the next 7 days and, when they hold no MLB game, the first 7 days that do.
 *
 * Paid research is unchanged: a Stats API game is joined to the same game on ESPN's scoreboard (same two teams,
 * nearest start). A joined game keeps ESPN's id, key, start and odds, so the job line, recheck and Swarm research
 * read exactly what they read before. A game ESPN does not list yet is shown but cannot be selected (no id the
 * paid pipeline can verify). When the Stats API cannot be read, the previous ESPN-only MLB read is used.
 *
 * Terms: every Stats API response carries MLBAM's copyright notice (http://gdx.mlb.com/components/copyright.txt):
 * "individual, non-commercial, non-bulk use". Each visitor's browser reads it directly; commercial use needs MLBAM's
 * written authorization. Set VITE_MLB_STATSAPI=off at build time to fall back to ESPN only.
 */
import { parse, type DayGap, type Game, type League } from "./feed";

export const MLB_API = "https://statsapi.mlb.com/api/v1";
export const MLB_NOTICE = "Copyright MLB Advanced Media, L.P. Use of MLB data acknowledges agreement to the terms at http://gdx.mlb.com/components/copyright.txt";
export const MLB_TERMS_URL = "http://gdx.mlb.com/components/copyright.txt";
const ESPN = "https://site.api.espn.com/apis/site/v2/sports";
/** Days listed (as for every other team sport). */
export const MLB_DAYS = 7;
/** How far ahead the off-season search for the next scheduled MLB game looks. */
export const MLB_LOOKAHEAD_DAYS = 200;

type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
const f0: Fetch = (u, i) => fetch(u, i);

export type MlbPerson = { id: number; name: string };
export type MlbSide = { id: number; name: string; abbr?: string; record?: string; score?: number; probable?: MlbPerson };
export type MlbGame = { pk: number; date: string; officialDate: string; tbd: boolean; type: string; series?: string; state: "Preview" | "Live" | "Final" | string;
  detail: string; venue?: string; season: string; away: MlbSide; home: MlbSide; inning?: string; dayNight?: string };
/** What the MLB list was built from, for the source note under the Baseball tab. */
export type MlbMeta = { source: "mlb-statsapi" | "espn-fallback"; from?: string; to?: string; offseason: boolean; listed: number; joined: number; readAt: string; error?: string };

type RawSide = { team?: { id?: number; name?: string; abbreviation?: string }; leagueRecord?: { wins?: number; losses?: number }; score?: number; probablePitcher?: { id?: number; fullName?: string } };
type RawGame = { gamePk?: number; gameDate?: string; officialDate?: string; gameType?: string; seriesDescription?: string; season?: string; dayNight?: string;
  status?: { abstractGameState?: string; detailedState?: string; startTimeTBD?: boolean }; venue?: { name?: string };
  teams?: { away?: RawSide; home?: RawSide }; linescore?: { currentInningOrdinal?: string; inningHalf?: string } };
type RawSchedule = { totalGames?: number; dates?: { date?: string; totalGames?: number; games?: RawGame[] }[] };

const day = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (ymdDash: string, n: number) => day(new Date(Date.parse(`${ymdDash}T12:00:00Z`) + n * 864e5));
const side = (s: RawSide | undefined): MlbSide => ({ id: Number(s?.team?.id ?? 0), name: String(s?.team?.name ?? "TBD"), abbr: s?.team?.abbreviation,
  record: s?.leagueRecord && typeof s.leagueRecord.wins === "number" && (s.leagueRecord.wins || s.leagueRecord.losses) ? `${s.leagueRecord.wins}-${s.leagueRecord.losses}` : undefined,
  score: typeof s?.score === "number" ? s.score : undefined,
  probable: s?.probablePitcher?.id && s.probablePitcher.fullName ? { id: s.probablePitcher.id, name: s.probablePitcher.fullName } : undefined });

/** The schedule endpoint's games, one shape. Games without a pk, a date or both teams are dropped. */
export function parseMlbSchedule(json: unknown): MlbGame[] {
  const out: MlbGame[] = [];
  for (const d of (json as RawSchedule)?.dates ?? []) for (const g of d.games ?? []) {
    if (!g.gamePk || !g.gameDate || !g.teams?.away?.team?.name || !g.teams?.home?.team?.name) continue;
    const ls = g.linescore;
    out.push({ pk: g.gamePk, date: g.gameDate, officialDate: g.officialDate ?? d.date ?? g.gameDate.slice(0, 10), tbd: !!g.status?.startTimeTBD, type: g.gameType ?? "R",
      series: g.seriesDescription, state: g.status?.abstractGameState ?? "Preview", detail: g.status?.detailedState ?? "", venue: g.venue?.name, season: String(g.season ?? g.gameDate.slice(0, 4)),
      away: side(g.teams.away), home: side(g.teams.home), dayNight: g.dayNight,
      inning: ls?.currentInningOrdinal ? `${ls.inningHalf ? `${ls.inningHalf} ` : ""}${ls.currentInningOrdinal}` : undefined });
  }
  return out;
}

export const scheduleUrl = (from: string, to: string, hydrate = "team,probablePitcher,linescore") =>
  `${MLB_API}/schedule?sportId=1&startDate=${from}&endDate=${to}${hydrate ? `&hydrate=${hydrate}` : ""}`;
export const datesUrl = (from: string, to: string) => `${MLB_API}/schedule?sportId=1&startDate=${from}&endDate=${to}&fields=dates,date,totalGames`;

async function getJson(url: string, signal: AbortSignal | undefined, fx: Fetch) {
  const r = await fx(url, { signal });
  if (!r.ok) throw new Error(`MLB Stats API ${r.status}`);
  return r.json();
}

/**
 * The upcoming MLB games: the next MLB_DAYS days, or (off-season) the first MLB_DAYS days from the next date the
 * Stats API lists a game. Only games not yet started (abstractGameState "Preview") and starting after `now`.
 */
export async function upcomingMlb(now: Date, signal?: AbortSignal, fx: Fetch = f0): Promise<{ games: MlbGame[]; from: string; to: string; offseason: boolean }> {
  // Revision: the schedule selects by official (US) calendar date, so an evening game is still on the previous
  // official date after UTC midnight. The request starts one day earlier; the future-instant filter drops finished days.
  const from = addDays(day(now), -1);
  let to = addDays(day(now), MLB_DAYS);
  // A date-only (TBD) game keeps the previous rule: listed from the current UTC date on.
  const pre = (gs: MlbGame[]) => gs.filter((g) => g.state === "Preview" && (g.tbd ? g.officialDate >= day(now) && Date.parse(g.date) > now.getTime() - 864e5 : Date.parse(g.date) > now.getTime()));
  let games = pre(parseMlbSchedule(await getJson(scheduleUrl(from, to), signal, fx)));
  if (games.length) return { games, from, to, offseason: false };
  // V16.8.2 revision: discovery starts the day after the window already read (a final or a cancelled fixture inside
  // it, such as the season's last game, must not be picked again). A discovered window whose fixtures are all
  // completed, cancelled or past moves on to the next listed date after it, up to MLB_DISCOVERY_WINDOWS windows.
  const start = addDays(to, 1);
  const dates = (((await getJson(datesUrl(start, addDays(from, MLB_LOOKAHEAD_DAYS)), signal, fx)) as RawSchedule).dates ?? [])
    .filter((d) => (d.totalGames ?? 0) > 0 && d.date && d.date >= start).map((d) => d.date!).sort();
  let after = to;
  for (let i = 0; i < MLB_DISCOVERY_WINDOWS; i++) {
    const first = dates.find((d) => d > after);
    if (!first) break;
    const end = addDays(first, MLB_DAYS - 1);
    games = pre(parseMlbSchedule(await getJson(scheduleUrl(first, end), signal, fx)));
    if (games.length) return { games, from: first, to: end, offseason: true };
    after = end;
  }
  return { games: [], from, to, offseason: true };
}
/** How many discovered 7-day windows are read before the off-season search reports an empty schedule. */
export const MLB_DISCOVERY_WINDOWS = 4;
/**
 * V16.8.2 revision: a date-only (start time to be confirmed) MLB fixture stays listed through its published official
 * date, the same rule upcomingMlb applies, even after the Stats API's placeholder instant has passed.
 */
export const mlbDateOnlyOpen = (g: { mlb?: unknown; dateOnly?: boolean; startDate?: string }, now = new Date()) =>
  !!g.mlb && !!g.dateOnly && !!g.startDate && g.startDate >= day(now);

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
/** Same club: equal names, or one name ending in the other's last two words ("Athletics" / "Oakland Athletics"). */
export const sameTeam = (a: string, b: string) => {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const tail = (s: string) => norm(s.trim().split(/\s+/).slice(-2).join(" "));
  return x.endsWith(tail(b)) && tail(b).length >= 6 || y.endsWith(tail(a)) && tail(a).length >= 6;
};

/**
 * Joins each Stats API game to one ESPN game: same away and home club, nearest start within 18 hours (doubleheaders
 * and split squads pick the closest start; ESPN dates a time-to-be-announced game at midnight Eastern).
 */
export function joinEspn(mlb: MlbGame[], espn: Game[]): Map<number, Game> {
  const out = new Map<number, Game>();
  const used = new Set<string>();
  const sorted = [...mlb].sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const m of sorted) {
    let best: Game | undefined, gap = Infinity;
    for (const e of espn) {
      if (used.has(e.key)) continue;
      const away = e.competitors.find((c) => c.side === "away"), home = e.competitors.find((c) => c.side === "home");
      if (!away || !home || !sameTeam(away.name, m.away.name) || !sameTeam(home.name, m.home.name)) continue;
      const d = Math.abs(Date.parse(e.start) - Date.parse(m.date));
      if (d < gap && d <= 18 * 3600_000) { gap = d; best = e; }
    }
    if (best) { used.add(best.key); out.set(m.pk, best); }
  }
  return out;
}

/** Extra Stats API fields carried on an MLB Game (statistics panel, series label). */
export type MlbRef = { pk: number; season: string; type: string; series?: string; awayId: number; homeId: number; awayProbable?: MlbPerson; homeProbable?: MlbPerson; joined: boolean };

/**
 * One calendar Game per Stats API game. Joined games keep ESPN's identity; the others are listed, never selectable.
 * Revision: the MLB Stats API is the schedule source. A confirmed MLB start is the instant shown (card, Compare, the
 * research deadline). A joined game stays selectable only when ESPN's own time is confirmed and agrees with MLB's
 * (within a minute; ESPN's start string is then kept so the payment recheck reads exactly what it read before).
 * Otherwise it keeps ESPN's identity for research but is View only (`mlbHold`) until the sources agree.
 */
export function toGames(mlb: MlbGame[], joined: Map<number, Game>, lg: League, tentative: Set<string> = new Set()): Game[] {
  return mlb.map((m) => {
    const e = joined.get(m.pk);
    const ref: MlbRef = { pk: m.pk, season: m.season, type: m.type, series: m.series, awayId: m.away.id, homeId: m.home.id, awayProbable: m.away.probable, homeProbable: m.home.probable, joined: !!e };
    const tbd = m.tbd ? { dateOnly: true, startDate: m.officialDate, unconfirmed: true } : {};
    const mlbStart = new Date(m.date).toISOString();
    const agree = !!e && !tentative.has(e.key) && Math.abs(Date.parse(e.start) - Date.parse(m.date)) < 60_000;
    const hold = !!e && !m.tbd && !agree ? { start: mlbStart, unconfirmed: true, mlbHold: true } : {};
    if (e) return { ...e, ...hold, venue: e.venue ?? m.venue, competitors: e.competitors.map((c) => ({ ...c, record: c.record ?? (c.side === "home" ? m.home.record : m.away.record) })), source: "MLB Stats API + ESPN", mlb: ref, ...tbd };
    return { key: `${lg.id}:mlb-${m.pk}`, espnId: `mlb-${m.pk}`, league: lg, title: lg.name, label: `${m.away.name} at ${m.home.name}`, start: new Date(m.date).toISOString(),
      competitors: [{ name: m.away.name, side: "away" as const, record: m.away.record }, { name: m.home.name, side: "home" as const, record: m.home.record }],
      venue: m.venue, source: "MLB Stats API", mlb: ref, unconfirmed: true, mlbOnly: true, ...tbd };
  });
}

/** ESPN's MLB scoreboard for the given days (YYYY-MM-DD), read day by day as ESPN rejects MLB date ranges. */
/** V16.8.2 revision: the longest one ESPN MLB scoreboard day may take; a day that has not answered by then is a dated gap. */
export const ESPN_DAY_TIMEOUT_MS = 8_000;
export async function espnMlbDays(days: string[], lg: League, signal?: AbortSignal, fx: Fetch = f0, dayMs = ESPN_DAY_TIMEOUT_MS): Promise<{ games: Game[]; gaps: DayGap[]; tentative: Set<string> }> {
  // Revision: each day is settled on its own. An HTTP error, a network error, a body that is not JSON or a payload the
  // parser cannot read makes that day a dated coverage gap; it never rejects the batch (and so never drops the
  // official MLB schedule). `tentative`: ESPN games whose own time is a placeholder (timeValid false).
  const tentative = new Set<string>();
  type DayRead = { day: string; games: Game[] } | { day: string; status: number | string };
  const each = await Promise.all(days.map(async (d): Promise<DayRead> => {
    const key = d.replaceAll("-", "");
    // V16.8.2 revision: each day has its own deadline. A day that stalls (request or body) is aborted and becomes a
    // "timeout" gap; the other days and the official schedule are kept.
    const ac = new AbortController();
    const stop = () => ac.abort();
    signal?.addEventListener("abort", stop);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<DayRead>((ok) => { timer = setTimeout(() => { ac.abort(); ok({ day: key, status: "timeout" }); }, dayMs); });
    return Promise.race([readDay(key, ac.signal), late]).finally(() => { clearTimeout(timer); signal?.removeEventListener("abort", stop); });
  }));
  async function readDay(key: string, daySignal: AbortSignal): Promise<DayRead> {
    try {
      const x = await fx(`${ESPN}/${lg.path}/scoreboard?dates=${key}&limit=300`, { signal: daySignal });
      if (!x.ok) return { day: key, status: x.status };
      let json: unknown;
      try { json = await x.json(); } catch { return { day: key, status: "invalid JSON" }; }
      const raw = json as { events?: { id?: unknown; timeValid?: boolean; competitions?: { id?: unknown; timeValid?: boolean }[] }[] };
      if (!raw || typeof raw !== "object" || (raw.events !== undefined && !Array.isArray(raw.events))) return { day: key, status: "unreadable" };
      const games = parse(raw as { events?: [] }, lg, new Date().toISOString());
      for (const ev of raw.events ?? []) for (const c of Array.isArray(ev?.competitions) ? ev.competitions : []) {
        if (c?.timeValid === false || ev.timeValid === false) tentative.add(`${lg.id}:${ev.id}:${c.id ?? ev.id}`);
      }
      return { day: key, games };
    } catch (e) {
      if ((e as Error)?.name === "AbortError" && signal?.aborted) throw e;
      return { day: key, status: String((e as Error)?.name === "TypeError" ? "network" : (e as Error)?.name ?? "network") };
    }
  }
  const gaps: DayGap[] = each.filter((x): x is { day: string; status: number | string } => "status" in x).map((x) => ({ league: lg.name, day: x.day, status: x.status }));
  const seen = new Set<string>();
  const games = each.flatMap((j) => ("games" in j ? j.games : [])).filter((g) => !seen.has(g.key) && seen.add(g.key));
  return { games, gaps, tentative };
}

let meta: MlbMeta | null = null;
export const mlbMeta = () => meta;
export const MLB_ENABLED = (() => { try { return String((import.meta as { env?: Record<string, string> }).env?.VITE_MLB_STATSAPI ?? "on").toLowerCase() !== "off"; } catch { return true; } })();

/**
 * The MLB league read: Stats API first, joined to ESPN for selectable games. Throws only when the Stats API fails
 * (the caller then uses the ESPN-only read, as before V16.8). ESPN days that fail are coverage gaps for joined
 * games: those games stay listed but unselectable until ESPN answers.
 */
export async function loadMlb(lg: League, signal?: AbortSignal, fx: Fetch = f0, now = new Date(), dayMs = ESPN_DAY_TIMEOUT_MS): Promise<{ games: Game[]; gaps: DayGap[] }> {
  return enrichMlb(await upcomingMlb(now, signal, fx), lg, signal, fx, dayMs);
}
/** Joins the official fixtures to ESPN's scoreboard days. Never rejects for an ESPN day (those are gaps). */
async function enrichMlb(up: Awaited<ReturnType<typeof upcomingMlb>>, lg: League, signal: AbortSignal | undefined, fx: Fetch, dayMs: number): Promise<{ games: Game[]; gaps: DayGap[] }> {
  const days = [...new Set(up.games.flatMap((g) => [g.officialDate, addDays(g.officialDate, 1)]))].sort();
  const espn = up.games.length ? await espnMlbDays(days, lg, signal, fx, dayMs) : { games: [], gaps: [], tentative: new Set<string>() };
  const joined = joinEspn(up.games, espn.games);
  const games = toGames(up.games, joined, lg, espn.tentative);
  // An ESPN day that failed only matters for games that could have been joined on it (their official date or the next).
  const gaps = espn.gaps.filter((x) => up.games.some((g) => !joined.has(g.pk) && [g.officialDate, addDays(g.officialDate, 1)].some((d) => d.replaceAll("-", "") === x.day)));
  meta = { source: "mlb-statsapi", from: up.from, to: up.to, offseason: up.offseason, listed: games.length, joined: joined.size, readAt: new Date().toISOString() };
  return { games, gaps };
}
/** Revision: the longest the shared calendar waits for the official MLB schedule before it uses the ESPN-only MLB read. */
export const MLB_TIMEOUT_MS = 10_000;
/**
 * V16.8.2 revision: MLB_TIMEOUT_MS bounds the official schedule read only (it aborts its own requests and rejects; the
 * caller then falls back to ESPN only). Once the schedule has arrived its fixtures are kept: the ESPN join is bounded
 * per day by ESPN_DAY_TIMEOUT_MS, and a stalled day is a retryable coverage gap with its fixtures View only.
 */
export async function loadMlbBounded(lg: League, signal?: AbortSignal, fx: Fetch = f0, now = new Date(), ms = MLB_TIMEOUT_MS, dayMs = ESPN_DAY_TIMEOUT_MS): Promise<{ games: Game[]; gaps: DayGap[] }> {
  const ac = new AbortController();
  const stop = () => ac.abort();
  signal?.addEventListener("abort", stop);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => { ac.abort(); rej(new Error(`MLB Stats API timed out after ${ms / 1000} s`)); }, ms); });
  const up = await Promise.race([upcomingMlb(now, ac.signal, fx), timeout]).finally(() => { clearTimeout(timer); signal?.removeEventListener("abort", stop); });
  return enrichMlb(up, lg, signal, fx, dayMs);
}
export const setMlbFallback = (error: string, listed: number) => { meta = { source: "espn-fallback", offseason: false, listed, joined: listed, readAt: new Date().toISOString(), error }; };

/* ---- scores and statistics (read on demand by the Baseball tab and the matchup panel) ---- */

/** Live games and the latest finals: today and yesterday, or (off-season) the last date with a final score. */
export async function mlbScores(now = new Date(), fx: Fetch = f0, signal?: AbortSignal): Promise<{ live: MlbGame[]; finals: MlbGame[]; finalsDate?: string }> {
  const today = day(now);
  let games = parseMlbSchedule(await getJson(scheduleUrl(addDays(today, -1), today, "team,linescore"), signal, fx));
  let live = games.filter((g) => g.state === "Live");
  let finals = games.filter((g) => g.state === "Final" && g.away.score !== undefined);
  if (finals.length || live.length) return { live, finals, finalsDate: finals.length ? finals[finals.length - 1].officialDate : undefined };
  const dates = (((await getJson(datesUrl(addDays(today, -MLB_LOOKAHEAD_DAYS), addDays(today, -2)), signal, fx)) as RawSchedule).dates ?? []).filter((d) => (d.totalGames ?? 0) > 0 && d.date);
  // Revision: walk back from the latest listed date until one has a completed game with both scores (a postponed or
  // cancelled fixture on the last date must not hide the last available final). At most 5 dates are read.
  for (const d of dates.map((x) => x.date!).reverse().slice(0, 5)) {
    games = parseMlbSchedule(await getJson(scheduleUrl(d, d, "team,linescore"), signal, fx));
    finals = games.filter((g) => g.state === "Final" && g.away.score !== undefined && g.home.score !== undefined);
    if (finals.length) return { live: [], finals, finalsDate: d };
  }
  return { live: [], finals: [] };
}

export type TeamStats = { season: string; hitting?: Record<string, string | number>; pitching?: Record<string, string | number>; leaders: { category: string; group: string; name: string; value: string }[] };
const cache = new Map<string, Promise<unknown>>();
const cached = <T,>(k: string, mk: () => Promise<T>): Promise<T> => {
  let p = cache.get(k) as Promise<T> | undefined;
  if (!p) { p = mk(); cache.set(k, p); p.catch(() => cache.delete(k)); }
  return p;
};
type RawStats = { stats?: { group?: { displayName?: string }; splits?: { stat?: Record<string, string | number> }[] }[] };
type RawLeaders = { teamLeaders?: { leaderCategory?: string; statGroup?: string; leaders?: { value?: string; person?: { fullName?: string } }[] }[] };

/** Season hitting and pitching totals and team leaders. Uses the game's season, or the previous one when it has no stats yet. */
export function teamStats(teamId: number, season: string, fx: Fetch = f0): Promise<TeamStats | null> {
  return cached(`team:${teamId}:${season}`, async () => {
    for (const s of [season, String(Number(season) - 1)]) {
      // A season that has not started answers 404: try the previous one.
      const j = (await getJson(`${MLB_API}/teams/${teamId}/stats?stats=season&group=hitting,pitching&season=${s}`, undefined, fx).catch((e) => { if (s === season) return {}; throw e; })) as RawStats;
      const grp = (n: string) => j.stats?.find((x) => x.group?.displayName === n)?.splits?.[0]?.stat;
      const hitting = grp("hitting"), pitching = grp("pitching");
      if (!hitting && !pitching) continue;
      const l = (await getJson(`${MLB_API}/teams/${teamId}/leaders?leaderCategories=homeRuns,battingAverage,runsBattedIn,earnedRunAverage,strikeouts&season=${s}&limit=1`, undefined, fx).catch(() => null)) as RawLeaders | null;
      const want: Record<string, string> = { homeRuns: "hitting", battingAverage: "hitting", runsBattedIn: "hitting", earnedRunAverage: "pitching", strikeouts: "pitching" };
      const leaders = (l?.teamLeaders ?? []).filter((x) => x.leaderCategory && want[x.leaderCategory] === x.statGroup && x.leaders?.[0]?.person?.fullName)
        .map((x) => ({ category: x.leaderCategory!, group: x.statGroup!, name: x.leaders![0].person!.fullName!, value: String(x.leaders![0].value ?? "") }));
      return { season: s, hitting, pitching, leaders };
    }
    return null;
  });
}
/** A probable pitcher's season line (W-L, ERA, WHIP, strikeouts, innings), this season or the previous one. */
export function pitcherStats(personId: number, season: string, fx: Fetch = f0): Promise<{ season: string; stat: Record<string, string | number> } | null> {
  return cached(`pitcher:${personId}:${season}`, async () => {
    for (const s of [season, String(Number(season) - 1)]) {
      const j = (await getJson(`${MLB_API}/people/${personId}/stats?stats=season&group=pitching&season=${s}`, undefined, fx).catch((e) => { if (s === season) return {}; throw e; })) as RawStats;
      const stat = j.stats?.[0]?.splits?.[0]?.stat;
      if (stat) return { season: s, stat };
    }
    return null;
  });
}
