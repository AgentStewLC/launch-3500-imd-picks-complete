import type { DayGap, Game, League } from "./feed";
import { readSchedule } from "./scheduleRead.ts";

/** The provider namespace is retained in saved selections and paid research identities. */
export const KHL_LEAGUE: League = { id: 36, sport: "KHL", name: "KHL", path: "tsdb/khl", teams: true, optional: true };
export const isKhlPath = (path?: string) => path === KHL_LEAGUE.path;
export const KHL_DAYS = 14;
export type KhlRow = {
  id: string; league: "KHL"; home: string; away: string; startUtc: string;
  status: "scheduled" | "live" | "finished" | "cancelled" | "postponed" | "unknown";
  source: "TheSportsDB"; sourceUrl: string;
  country?: string; venue?: string; homeLogo?: string; awayLogo?: string;
};
type KhlPage = { data: KhlRow[]; partial: boolean; checkedAt: string; source: "TheSportsDB" };
const DAY = 86400000;
const idValid = (id: unknown): id is string => typeof id === "string" && /^[1-9]\d{0,14}$/.test(id);
const teamValid = (name: unknown): name is string => typeof name === "string" && !!name.trim()
  && name.length <= 200 && !/[\u0000-\u001f\u007f|]/.test(name) && !/^(?:tbd|tba|unknown|winner of|loser of)\b/i.test(name.trim());
const isoTime = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().replace(".000Z", "Z") === value.replace(".000Z", "Z");
function rowValid(row: KhlRow): boolean {
  return !!row && idValid(row.id) && row.league === "KHL" && row.source === "TheSportsDB"
    && teamValid(row.home) && teamValid(row.away) && row.home.trim().toLowerCase() !== row.away.trim().toLowerCase()
    && isoTime(row.startUtc) && ["scheduled", "live", "finished", "cancelled", "postponed", "unknown"].includes(row.status)
    && row.sourceUrl === "https://www.thesportsdb.com/event/" + row.id;
}

/** Calendar reads may use the short shared cache; each checkout uses an uncached exact lookup. */
async function page(path: string, exact: boolean, signal?: AbortSignal, now = () => Date.now()): Promise<KhlPage> {
  return readSchedule(async readSignal => {
    const res = await fetch("/api/khl/" + path, { signal: readSignal, cache: "no-store" });
    if (!res.ok) throw Error("KHL schedule HTTP " + res.status);
    const value = await res.json() as KhlPage;
    const age = now() - Date.parse(value.checkedAt);
    if (!Array.isArray(value.data) || typeof value.partial !== "boolean" || value.source !== "TheSportsDB"
        || !Number.isFinite(age) || age < -60000 || age > (exact ? 60000 : 6 * 60000)
        || !value.data.every(rowValid) || new Set(value.data.map(row => row.id)).size !== value.data.length)
      throw Error("Invalid or expired KHL schedule");
    return value;
  }, signal);
}

/** Only explicitly scheduled, timed, future fixtures can be added to a research selection. */
export function khlGames(rows: KhlRow[], now = Date.now()): Game[] {
  const identified = rows.filter(row => row && idValid(row.id));
  const duplicates = new Set(identified.filter((row, index) => identified.findIndex(other => other.id === row.id) !== index).map(row => row.id));
  return rows.filter(row => rowValid(row) && !duplicates.has(row.id) && row.status === "scheduled" && Date.parse(row.startUtc) > now).map(row => ({
    key: KHL_LEAGUE.path + ":" + row.id, espnId: row.id, league: KHL_LEAGUE,
    title: "KHL", label: row.away + " at " + row.home, start: row.startUtc,
    competitors: [{ name: row.away, side: "away", logo: row.awayLogo }, { name: row.home, side: "home", logo: row.homeLogo }],
    country: row.country, venue: row.venue, source: row.source, sourceUrl: row.sourceUrl,
  }));
}

export async function loadKhlSchedule(signal: AbortSignal, now = Date.now()): Promise<{ games: Game[]; gaps: DayGap[]; limited: string[] }> {
  const days = Array.from({ length: KHL_DAYS }, (_, index) => new Date(now + index * DAY).toISOString().slice(0, 10));
  const reads = await Promise.all(days.map(async day => {
    try {
      const value = await page(day, false, signal);
      if (value.data.some(row => row.startUtc.slice(0, 10) !== day)) throw Error("KHL fixture date mismatch");
      return { day, value };
    } catch (error) {
      if (signal.aborted) throw error;
      return { day, error: (error as Error)?.name || "network" };
    }
  }));
  if (reads.every(read => !read.value)) throw Error("KHL schedule unavailable");
  return {
    games: khlGames(reads.flatMap(read => read.value?.data ?? []), now),
    gaps: reads.filter(read => !read.value).map(read => ({ league: "KHL", day: read.day.replaceAll("-", ""), status: read.error || "network" })),
    limited: reads.some(read => read.value?.partial) ? ["KHL"] : [],
  };
}

/** A clipped browse calendar cannot establish removal: verify each selected provider ID freshly. */
export async function recheckKhl(selected: Game[], now = () => Date.now()): Promise<{ events: Game[]; failed: string[] }> {
  const reads = new Map<string, Promise<KhlPage>>();
  const results = await Promise.all(selected.map(async saved => {
    if (!isKhlPath(saved.league.path) || saved.league.id !== KHL_LEAGUE.id || saved.league.name !== "KHL"
        || saved.league.sport !== "KHL" || !idValid(saved.espnId) || saved.key !== KHL_LEAGUE.path + ":" + saved.espnId)
      return { failed: true };
    try {
      let read = reads.get(saved.espnId);
      if (!read) { read = page("event/" + saved.espnId, true, undefined, now); reads.set(saved.espnId, read); }
      const value = await read;
      if (value.partial || value.data.length !== 1 || value.data[0].id !== saved.espnId || value.data[0].status === "unknown") return { failed: true };
      return { games: khlGames(value.data, now()) };
    } catch { return { failed: true }; }
  }));
  return { events: results.flatMap(result => result.games ?? []), failed: results.some(result => result.failed) ? ["KHL"] : [] };
}
