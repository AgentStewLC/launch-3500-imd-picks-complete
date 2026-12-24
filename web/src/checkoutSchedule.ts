import { espnScoreboardUrl, parse, ymd, type Game, type League } from "./feed";
import { MLB_ENABLED, joinEspn, parseMlbSchedule, scheduleUrl, toGames } from "./mlb";
import { readSchedule } from "./scheduleRead.ts";

const BACKUP = new Set(["hockey/nhl", "football/nfl", "basketball/nba"]);
const EASTERN = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const ATTEMPT_MS = 2500;
const PROXY_MS = 6500; // The same-origin handler bounds its own upstream read at six seconds.
type Scoreboard = Parameters<typeof parse>[0];

function daysFor(start: string, path: string) {
  const date = new Date(start);
  const utc = ymd(date);
  const parts = EASTERN.formatToParts(date);
  const eastern = ["year", "month", "day"].map(k => parts.find(p => p.type === k)!.value).join("");
  // An evening US fixture often starts on tomorrow's UTC date. Other feeds use UTC first.
  const us = /^(hockey|basketball|football|baseball)\//.test(path);
  return [...new Set(us ? [eastern, utc] : [utc, eastern])];
}

/** Each attempt bounds the response body too. Never share a browse request or a previous checkout read. */
async function readFresh<T>(url: string, parseBody: (json: unknown) => T, fallback = url): Promise<T> {
  const attempt = (target: string) => readSchedule(async signal => {
    const response = await fetch(target, { signal, cache: "no-store" });
    if (!response.ok) throw new Error("Schedule HTTP " + response.status);
    return parseBody(await response.json());
  }, undefined, target === url ? ATTEMPT_MS : PROXY_MS);
  try { return await attempt(url); }
  catch { return attempt(fallback); }
}

function scoreboard(data: unknown, league: League) {
  const json = data as Scoreboard;
  if (!Array.isArray(json?.events)) throw new Error("Invalid scoreboard");
  const games = parse(json, league, new Date().toISOString());
  const closed = new Set<string>(), uncertain = new Set<string>();
  for (const e of json.events) {
    for (const c of [...(e.competitions ?? []), ...(e.groupings ?? []).flatMap(group => group.competitions ?? [])]) {
      const key = `${league.id}:${e.id}:${c.id ?? e.id}`;
      const status = (c.status?.type ?? e.status?.type) as { state?: string; name?: string; completed?: boolean } | undefined;
      if (status?.completed || status?.state === "in" || status?.state === "post" || /cancel|postpon/i.test(status?.name ?? "")) closed.add(key);
      else if (c.timeValid === false || (e as { timeValid?: boolean }).timeValid === false) uncertain.add(key);
    }
  }
  return { games, closed, uncertain };
}

/** Fetch at most once per selected provider/day, with a new set of reads for each payment action. */
export async function checkoutScoreboards(selected: Game[], leagues: League[]) {
  const reads = new Map<string, Promise<ReturnType<typeof scoreboard> | null>>();
  const dayBoard = (league: League, day: string) => {
    const key = league.path + "/" + day;
    let reading = reads.get(key);
    if (!reading) {
      const backup = BACKUP.has(league.path) ? "/api/schedule/" + key : undefined;
      reading = readFresh(espnScoreboardUrl(league.path, day), json => scoreboard(json, league), backup).catch(() => null);
      reads.set(key, reading);
    }
    return reading;
  };
  const verify = async (saved: Game): Promise<Game | "closed" | null> => {
    const league = leagues.find(l => l.path === saved.league.path && l.id === saved.league.id);
    if (!league || !Number.isFinite(Date.parse(saved.start))) return null;
    const [day, alternate] = daysFor(saved.start, league.path);
    const find = (board: Awaited<ReturnType<typeof dayBoard>>) => {
      if (!board) return;
      if (board.closed.has(saved.key)) return "closed";
      if (board.uncertain.has(saved.key)) return null;
      const rows = board.games.filter(g => g.key === saved.key);
      if (rows.length > 1 || rows[0]?.unconfirmed || (rows.length && rows[0].espnId !== saved.espnId)) return null;
      return rows[0];
    };
    const first = await dayBoard(league, day);
    const hit = find(first);
    if (hit !== undefined) return hit;
    // Missing from one day does not prove cancellation. Check the other calendar day, or adjacent
    // dates for a reschedule. A complete outage after retry is not evidence of a date change.
    if (!first) return null;
    const days = alternate ? [alternate] : [-1, 1].map(delta => ymd(new Date(Date.parse(saved.start) + delta * 864e5)));
    const more = await Promise.all(days.map(async d => find(await dayBoard(league, d))));
    const matches = more.filter(x => x !== undefined);
    return matches.length === 1 ? matches[0] : null;
  };
  const results = await Promise.all(selected.map(verify));
  const failed = selected.filter((_, i) => !results[i]).map(g => g.league.name);
  const events = results.filter((g): g is Game => !!g && g !== "closed");
  // Preserve the official MLB/ESPN time and team join without fetching the whole MLB calendar.
  const mlb = events.filter(g => MLB_ENABLED && g.league.path === "baseball/mlb");
  if (mlb.length) {
    const dates = new Set(mlb.flatMap(g => daysFor(g.start, g.league.path)));
    const data = await Promise.all([...dates].map(day => {
      const date = day.slice(0, 4) + "-" + day.slice(4, 6) + "-" + day.slice(6);
      return readFresh(scheduleUrl(date, date), json => {
        if (!Array.isArray((json as { dates?: unknown })?.dates)) throw new Error("Invalid MLB schedule");
        return parseMlbSchedule(json).filter(m => m.state === "Preview");
      }).catch(() => null);
    }));
    const official = data.flatMap(rows => rows ?? []);
    // Include both games of a doubleheader in the join even when the slip only contains the second.
    const boards = await Promise.all([...reads].filter(([key]) => key.startsWith("baseball/mlb/")).map(([, read]) => read));
    const all = new Map(boards.flatMap(board => board?.games ?? []).map(g => [g.key, g]));
    const joined = toGames(official, joinEspn(official, [...all.values()]), mlb[0].league);
    for (const game of mlb) {
      const row = joined.find(x => x.key === game.key);
      const saved = selected.find(g => g.key === game.key)!;
      if (row && !row.unconfirmed && (!saved.mlb || saved.mlb.pk === row.mlb?.pk)) events[events.indexOf(game)] = row;
      else if (saved.mlb || !data.every(rows => !rows)) failed.push(saved.league.name);
    }
  }
  return { events, failed };
}
