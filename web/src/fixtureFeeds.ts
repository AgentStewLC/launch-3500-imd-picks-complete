import type { Game, League } from "./feed";
import type { ProvCompetition } from "./results";
import { readSchedule } from "./scheduleRead.ts";

/** ESPN's tournament links use the event ID, which can differ from the competition ID. */
export function golfSource(game: Game): string | undefined {
  if (!game.league.path.startsWith("golf/")) return;
  const id = /^\d+:(\d+):[^:]+$/.exec(game.key)?.[1];
  return id ? "https://www.espn.com/golf/leaderboard?tournamentId=" + id : undefined;
}

export const fixtureLeagues: League[] = [
  { id: 23, sport: "Floorball", name: "F-liiga Men", path: "se24/20371", teams: true, optional: true },
  { id: 24, sport: "Floorball", name: "F-liiga Women", path: "se24/20372", teams: true, optional: true },
  { id: 25, sport: "Water polo", name: "Serie A2 North", path: "se24/190921", teams: true, optional: true },
];

type Row = { id: number; tournamentId: number; teamHome?: string; teamAway?: string; startsAt?: string; localStartsAt?: string;
  timeZone?: string; timeZoneConfidence?: string; location?: string; sportId?: number; category?: string; result?: string };
type FixturePage = { data: Row[]; partial: boolean; checkedAt: string };

export async function fixturePage(lg: League, day?: string, signal?: AbortSignal): Promise<FixturePage> {
  if (!fixtureLeagues.some(l => l.path === lg.path)) throw Error("Unknown competition");
  const url = "/api/fixtures/" + lg.path.slice(5) + (day ? "/" + day : "");
  return readSchedule(async (readSignal) => {
    const res = await fetch(url, { signal: readSignal, cache: "no-store" });
    if (!res.ok) throw Error("Fixture feed HTTP " + res.status);
    const page = await res.json() as FixturePage;
    const age = Date.now() - Date.parse(page.checkedAt);
    if (!Array.isArray(page.data) || !Number.isFinite(age) || age < -60000 || age > (day ? 15 * 60000 : 25 * 3600000)) throw Error("Fixture feed expired");
    return page;
  }, signal);
}

function teams(row: Row) {
  const home = row.teamHome?.trim(), away = row.teamAway?.trim();
  if (!home || !away || home === away || [home, away].some(n => /^(?:tbd|tba|unknown|winner of|loser of)\b/i.test(n))) return null;
  return { home, away };
}

export function fixtureGames(rows: Row[], league: League, now = Date.now()): Game[] {
  const games: Game[] = [];
  for (const row of rows) {
    const sides = teams(row);
    if (!sides || row.tournamentId !== Number(league.path.slice(5)) || !Number.isSafeInteger(row.id) || row.id <= 0 ||
      row.sportId !== (league.sport === "Floorball" ? 7 : 14) || row.category !== "upcoming" || row.result?.trim()) continue;
    const start = Date.parse(row.startsAt || "");
    const zone = league.sport === "Floorball" ? "Europe/Helsinki" : "Europe/Rome";
    if (!Number.isFinite(start) || start <= now || row.timeZone !== zone || /fallback|unknown|low/i.test(row.timeZoneConfidence || "") || !row.localStartsAt) continue;
    const local = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(start).replace(" ", "T");
    if (local !== row.localStartsAt.slice(0, 16)) continue;
    games.push({ key: league.path + ":" + row.id, espnId: String(row.id), league, title: league.name,
      label: sides.away + " at " + sides.home, start: new Date(start).toISOString(),
      competitors: [{ name: sides.away, side: "away" }, { name: sides.home, side: "home" }], venue: row.location || undefined,
      country: league.sport === "Floorball" ? "Finland" : "Italy", source: "SportsEvents24" });
  }
  return games;
}

export async function readFixtureResult(league: League, id: string, start?: string): Promise<ProvCompetition | "unsupported" | null> {
  const ms = Date.parse(start || "");
  if (!Number.isFinite(ms)) return "unsupported";
  if (ms > Date.now()) return null;
  if (Date.now() - ms > 7 * 86400000) return "unsupported";
  const page = await fixturePage(league, new Date(ms).toISOString().slice(0, 10));
  const row = page.data.find(r => String(r.id) === id && r.tournamentId === Number(league.path.slice(5)));
  const sides = row && teams(row);
  if (!row || !sides || row.category !== "result") return null;
  // The provider also groups elapsed games under "result"; a bare or partial score cannot establish a final.
  const raw = (row.result || "").trim();
  const final = /^(?:FT|Final)\s*[:·-]?\s*(\d+)\s*[-:]\s*(\d+)$|^(\d+)\s*[-:]\s*(\d+)\s*\(?(?:FT|Final)\)?$/i.exec(raw);
  if (!final) return raw || Date.now() - ms > 12 * 3600000 ? "unsupported" : null;
  const h = Number(final[1] ?? final[3]), a = Number(final[2] ?? final[4]);
  return { id, status: { type: { completed: true, name: "STATUS_FINAL", detail: "Final" } }, competitors: [
    { homeAway: "home", team: { displayName: sides.home }, score: String(h), winner: h > a },
    { homeAway: "away", team: { displayName: sides.away }, score: String(a), winner: a > h },
  ] };
}

/** A saved selection may no longer be on the calendar's short first page. Check its exact competition and day. */
export async function recheckFixtures<T extends { events: Game[]; unavailable: string[] }>(selected: Game[], schedule: T): Promise<T> {
  const groups = new Map<string, Game[]>();
  for (const game of selected) {
    if (!fixtureLeagues.some(league => league.path === game.league.path)) continue;
    const key = game.league.path + "/" + game.start.slice(0, 10);
    groups.set(key, [...(groups.get(key) ?? []), game]);
  }
  if (!groups.size) return schedule;
  const keys = new Set([...groups.values()].flat().map(game => game.key));
  const checked = await Promise.all([...groups.values()].map(async games => {
    const league = games[0].league;
    try {
      const page = await fixturePage(league, games[0].start.slice(0, 10));
      const rows = fixtureGames(page.data, league);
      const incomplete = page.partial && games.some(g => !page.data.some(row => String(row.id) === g.espnId));
      return { league: league.name, rows: rows.filter(g => keys.has(g.key)), incomplete };
    } catch { return { league: league.name, rows: [], incomplete: true }; }
  }));
  const refreshed = new Set(checked.map(slice => slice.league));
  return { ...schedule, events: [...schedule.events.filter(g => !keys.has(g.key)), ...checked.flatMap(slice => slice.rows)],
    unavailable: [...schedule.unavailable.filter(league => !refreshed.has(league)), ...checked.filter(slice => slice.incomplete).map(slice => slice.league)] };
}
