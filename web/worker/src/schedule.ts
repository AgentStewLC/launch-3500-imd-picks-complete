/**
 * V16.2 schedule sync (Cloudflare Workers free tier + D1). On the existing one-minute cron the Worker refreshes a
 * small, bounded slice of the free feeds the browser cannot read itself (keyed or rate-limited), stores them in one
 * shared cache with stable ids, UTC times, league and participants, and serves them read-only at GET /schedule.
 *
 * - TheSportsDB (THESPORTSDB_KEY, default free test key "123", 30 requests/minute): boxing, darts, snooker, handball,
 *   badminton, table tennis; one (sport, day) pair per request, 7–14 days ahead, at most SLICE requests per pass.
 * - PandaScore (PANDASCORE_TOKEN, free fixtures plan): esports, only when the token is set.
 * Every sport keeps its own status row: "ok" (count may be 0 = empty schedule), "failed" (with the HTTP status), or
 * "not-configured". Nothing is ever invented: a failed day keeps the last good rows and says it failed.
 */
export type SchedEnv = { THESPORTSDB_KEY?: string; PANDASCORE_TOKEN?: string; SCHEDULE_DAYS?: string; SCHEDULE_SLICE?: string };
export type D1Like = { prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown>; all<T = unknown>(): Promise<{ results: T[] }>; first<T = unknown>(): Promise<T | null> }; run?(): Promise<unknown> }; exec?(sql: string): Promise<unknown> };

export const TSDB_SPORTS: Record<string, string> = { boxing: "Fighting", darts: "Darts", snooker: "Snooker", handball: "Handball", badminton: "Badminton", "table-tennis": "Table Tennis" };
export type Ev = { id: string; sport: string; league: string; name: string; startUtc: string; participants: string[]; source: string; sourceUrl: string; venue?: string; image?: string; fetchedAt: string };

export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS sched_events (id TEXT PRIMARY KEY, sport TEXT NOT NULL, start_utc TEXT NOT NULL, doc TEXT NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS sched_events_sport ON sched_events (sport, start_utc)",
  "CREATE TABLE IF NOT EXISTS sched_status (sport TEXT PRIMARY KEY, state TEXT NOT NULL, detail TEXT, count INTEGER, checked_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sched_cursor (k TEXT PRIMARY KEY, v INTEGER NOT NULL)",
];

const day = (d: Date) => d.toISOString().slice(0, 10);
/** Normalises a participant name for de-duplication across feeds (accents, case, punctuation). */
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** A stable id that does not change between syncs: provider id first; otherwise sport + UTC start + sorted participants. */
export function stableId(sport: string, provider: string, providerId: string | undefined, startUtc: string, participants: string[]): string {
  if (providerId) return `${sport}:${provider}:${providerId}`;
  return `${sport}:${provider}:${startUtc.slice(0, 16)}:${participants.map(norm).sort().join("|")}`;
}
/** Removes duplicates of the same fixture (same sport, start within 30 minutes, same participant set). */
export function dedup(evs: Ev[]): Ev[] {
  const out: Ev[] = [];
  for (const e of evs) {
    const k = e.participants.map(norm).sort().join("|");
    const dup = out.find((o) => o.sport === e.sport && Math.abs(Date.parse(o.startUtc) - Date.parse(e.startUtc)) <= 30 * 60_000 && o.participants.map(norm).sort().join("|") === k && k !== "");
    if (!dup && !out.some((o) => o.id === e.id)) out.push(e);
  }
  return out;
}

type TsdbEvent = { idEvent?: string; strEvent?: string; strLeague?: string; strHomeTeam?: string | null; strAwayTeam?: string | null; strTimestamp?: string | null; dateEvent?: string; strTime?: string | null; strVenue?: string | null; strThumb?: string | null; strSport?: string };
/** Parses one TheSportsDB eventsday answer. Events without a parseable UTC time are skipped, never guessed. */
export function parseTsdb(sport: string, j: { events?: TsdbEvent[] | null }, fetchedAt: string): Ev[] {
  return (j.events ?? []).flatMap((e) => {
    const iso = e.strTimestamp ? `${e.strTimestamp.replace(" ", "T").replace(/(\+00:00|Z)?$/, "")}Z` : e.dateEvent && e.strTime ? `${e.dateEvent}T${e.strTime.slice(0, 8)}Z` : null;
    if (!iso || Number.isNaN(Date.parse(iso)) || !e.strEvent) return [];
    const startUtc = new Date(iso).toISOString();
    const participants = [e.strHomeTeam, e.strAwayTeam].filter((x): x is string => !!x && x.trim() !== "");
    return [{ id: stableId(sport, "tsdb", e.idEvent, startUtc, participants), sport, league: e.strLeague ?? "", name: e.strEvent, startUtc, participants,
      source: "TheSportsDB", sourceUrl: e.idEvent ? `https://www.thesportsdb.com/event/${e.idEvent}` : "https://www.thesportsdb.com/", venue: e.strVenue ?? undefined, image: e.strThumb ?? undefined, fetchedAt }];
  });
}
type PandaMatch = { id?: number; name?: string; begin_at?: string | null; scheduled_at?: string | null; league?: { name?: string }; videogame?: { name?: string }; opponents?: { opponent?: { name?: string; image_url?: string | null } }[] };
export function parsePanda(j: PandaMatch[], fetchedAt: string): Ev[] {
  return j.flatMap((m) => {
    const at = m.scheduled_at ?? m.begin_at;
    if (!at || !m.name || Number.isNaN(Date.parse(at))) return [];
    const participants = (m.opponents ?? []).map((o) => o.opponent?.name ?? "").filter(Boolean);
    const startUtc = new Date(at).toISOString();
    return [{ id: stableId("esports", "panda", m.id !== undefined ? String(m.id) : undefined, startUtc, participants), sport: "esports", league: `${m.videogame?.name ?? ""} ${m.league?.name ?? ""}`.trim(), name: m.name, startUtc, participants,
      source: "PandaScore", sourceUrl: "https://pandascore.co/", fetchedAt }];
  });
}

/** The (sport, day) pairs a pass should fetch, rotating through the window with a cursor so 30 req/min is never hit. */
export function plan(now: Date, days: number, cursor: number, slice: number): { pairs: [string, string][]; next: number } {
  const all: [string, string][] = [];
  for (let i = 0; i < days; i++) for (const s of Object.keys(TSDB_SPORTS)) all.push([s, day(new Date(now.getTime() + i * 864e5))]);
  const pairs = Array.from({ length: Math.min(slice, all.length) }, (_, k) => all[(cursor + k) % all.length]);
  return { pairs, next: (cursor + pairs.length) % all.length };
}

async function ensure(db: D1Like) { for (const s of SCHEMA) await db.prepare(s).bind().run(); }
async function put(db: D1Like, evs: Ev[], now: number) {
  for (const e of evs) await db.prepare("INSERT INTO sched_events (id, sport, start_utc, doc, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO UPDATE SET start_utc = ?3, doc = ?4, updated_at = ?5").bind(e.id, e.sport, e.startUtc, JSON.stringify(e), now).run();
}
async function status(db: D1Like, sport: string, state: string, detail: string, count: number | null, now: number) {
  await db.prepare("INSERT INTO sched_status (sport, state, detail, count, checked_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(sport) DO UPDATE SET state = ?2, detail = ?3, count = ?4, checked_at = ?5").bind(sport, state, detail, count, now).run();
}

/** One bounded sync pass. Returns the number of subrequests used. */
export async function syncSchedules(db: D1Like, env: SchedEnv, fetcher: typeof fetch = fetch, now = new Date(), budget = 8): Promise<{ used: number; stored: number; errors: string[] }> {
  await ensure(db);
  const days = Math.min(14, Math.max(7, Number(env.SCHEDULE_DAYS) || 14));
  const cur = (await db.prepare("SELECT v FROM sched_cursor WHERE k = 'tsdb'").bind().first<{ v: number }>())?.v ?? 0;
  const { pairs, next } = plan(now, days, cur, Math.min(budget, Number(env.SCHEDULE_SLICE) || 6));
  const key = env.THESPORTSDB_KEY || "123";
  let used = 0, stored = 0; const errors: string[] = []; const at = now.toISOString(); const ms = now.getTime();
  const counts = new Map<string, number>();
  for (const [sport, d] of pairs) {
    used++;
    try {
      const r = await fetcher(`https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(key)}/eventsday.php?d=${d}&s=${encodeURIComponent(TSDB_SPORTS[sport])}`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) { errors.push(`${sport} ${d} HTTP ${r.status}`); await status(db, sport, "failed", `HTTP ${r.status} on ${d}`, null, ms); continue; }
      const evs = dedup(parseTsdb(sport, await r.json(), at).filter((e) => Date.parse(e.startUtc) > ms));
      await put(db, evs, ms); stored += evs.length;
      counts.set(sport, (counts.get(sport) ?? 0) + evs.length);
    } catch (e) { errors.push(`${sport} ${d} ${(e as Error).name}`); await status(db, sport, "failed", `${(e as Error).name} on ${d}`, null, ms); }
  }
  for (const [sport] of counts) {
    const c = await db.prepare("SELECT COUNT(*) AS n FROM sched_events WHERE sport = ?1 AND start_utc > ?2").bind(sport, at).first<{ n: number }>();
    await status(db, sport, "ok", "TheSportsDB", c?.n ?? 0, ms);
  }
  await db.prepare("INSERT INTO sched_cursor (k, v) VALUES ('tsdb', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(next).run();
  if (!env.PANDASCORE_TOKEN) await status(db, "esports", "not-configured", "PANDASCORE_TOKEN not set", null, ms);
  else if (used < budget && now.getUTCMinutes() % 15 === 0) {
    used++;
    try {
      const r = await fetcher(`https://api.pandascore.co/matches/upcoming?per_page=100&range[begin_at]=${at},${new Date(ms + days * 864e5).toISOString()}`, { headers: { authorization: `Bearer ${env.PANDASCORE_TOKEN}` }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) await status(db, "esports", "failed", `HTTP ${r.status}`, null, ms);
      else { const evs = dedup(parsePanda(await r.json(), at)); await put(db, evs, ms); stored += evs.length; await status(db, "esports", "ok", "PandaScore", evs.length, ms); }
    } catch (e) { await status(db, "esports", "failed", (e as Error).name, null, ms); }
  }
  await db.prepare("DELETE FROM sched_events WHERE start_utc < ?1").bind(new Date(ms - 864e5).toISOString()).run();
  return { used, stored, errors };
}

/** GET /schedule[?sport=]: upcoming cached events plus every sport's status row. */
export async function readSchedule(db: D1Like, sport: string | null, now = new Date()) {
  await ensure(db);
  const at = now.toISOString();
  const rows = sport
    ? await db.prepare("SELECT doc FROM sched_events WHERE sport = ?1 AND start_utc > ?2 ORDER BY start_utc LIMIT 300").bind(sport, at).all<{ doc: string }>()
    : await db.prepare("SELECT doc FROM sched_events WHERE start_utc > ?1 ORDER BY start_utc LIMIT 600").bind(at).all<{ doc: string }>();
  const st = await db.prepare("SELECT sport, state, detail, count, checked_at FROM sched_status").bind().all<{ sport: string; state: string; detail: string; count: number | null; checked_at: number }>();
  return { events: rows.results.map((r) => JSON.parse(r.doc) as Ev), status: st.results, at };
}
