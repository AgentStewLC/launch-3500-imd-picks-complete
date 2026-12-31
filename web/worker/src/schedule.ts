/**
 * V16.2 schedule sync (Cloudflare Workers free tier + D1). On the existing one-minute cron the Worker refreshes a
 * small, bounded slice of the free feeds the browser cannot read itself (keyed or rate-limited), stores them in one
 * shared cache with stable ids, UTC times, league and participants, and serves them read-only at GET /schedule.
 *
 * - TheSportsDB (THESPORTSDB_KEY, default free test key "123", 30 requests/minute): boxing, darts, snooker, handball,
 *   badminton, table tennis, volleyball (V16.5); one (sport, day) pair per request, 7–14 days ahead, at most SLICE requests per pass.
 * - PandaScore (PANDASCORE_TOKEN, free fixtures plan): esports, only when the token is set.
 * Every sport keeps its own status row: "ok" (count may be 0 = empty schedule), "partial" (some UTC days failing),
 * "failed" (with the HTTP status), or "not-configured". Nothing is ever invented: a successful day replaces that day's
 * rows (removed fixtures disappear); a failed day keeps the last good rows and the sport says partial/failed.
 */
export type SchedEnv = ProvEnv & { THESPORTSDB_KEY?: string; PANDASCORE_TOKEN?: string; SCHEDULE_DAYS?: string; SCHEDULE_SLICE?: string };
export type D1Like = { prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown>; all<T = unknown>(): Promise<{ results: T[] }>; first<T = unknown>(): Promise<T | null> }; run?(): Promise<unknown> }; exec?(sql: string): Promise<unknown> };

/** V16.5: volleyball added (TheSportsDB lists professional leagues, e.g. Bundesliga, CEV, SuperLega) so volleyball stays selectable outside the NCAA season ESPN covers. */
export const TSDB_SPORTS: Record<string, string> = { boxing: "Fighting", darts: "Darts", snooker: "Snooker", handball: "Handball", badminton: "Badminton", "table-tennis": "Table Tennis", volleyball: "Volleyball" };
export type Ev = { id: string; sport: string; league: string; name: string; startUtc: string; participants: string[]; source: string; sourceUrl: string; venue?: string; image?: string; fetchedAt: string;
  /** V16.3: optional provider extras. dateOnly = no published start time (shown "time TBC"). */
  dateOnly?: boolean; startDate?: string; country?: string; logos?: string[]; home?: string; odds?: { provider: string; home?: number; away?: number; draw?: number; observedAt: string } };

export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS sched_events (id TEXT PRIMARY KEY, sport TEXT NOT NULL, start_utc TEXT NOT NULL, doc TEXT NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS sched_events_sport ON sched_events (sport, start_utc)",
  "CREATE TABLE IF NOT EXISTS sched_status (sport TEXT PRIMARY KEY, state TEXT NOT NULL, detail TEXT, count INTEGER, checked_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sched_cursor (k TEXT PRIMARY KEY, v INTEGER NOT NULL)",
  // V16.2.1: one row per provider/sport/UTC-day slice: its last answer and the ids that answer listed.
  "CREATE TABLE IF NOT EXISTS sched_slices (sport TEXT NOT NULL, day TEXT NOT NULL, state TEXT NOT NULL, detail TEXT, ids TEXT NOT NULL DEFAULT '[]', checked_at INTEGER NOT NULL, PRIMARY KEY (sport, day))",
  // V16.3 revision: small text values (the discovered The Odds API league keys and when they were discovered).
  "CREATE TABLE IF NOT EXISTS sched_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)",
];
/** Requests reserved in a pass for the priority feeds that run in that minute's slot (before TheSportsDB is planned). */
export function priorityReserve(env: ProvEnv & { PANDASCORE_TOKEN?: string }, minute: number): number {
  const slot = minute % 10;
  let n = 0;
  if (slot === 0) n += 1; // OpenBoxing
  if (env.ODDS_API_KEY && (slot === 3 || slot === 8)) n += 1 + ODDS_FIXTURES_PER_PASS; // discovery (when due) + fixtures
  if (env.PANDASCORE_TOKEN && minute % 15 === 0) n += 1;
  return n;
}
/** The Odds API fixture (or price) requests per odds pass; the rest of the eligible keys wait for the rotating cursor. */
export const ODDS_FIXTURES_PER_PASS = 2;
/** Re-discover the active league keys at most this often (the /v4/sports list costs no credits but a subrequest). */
export const ODDS_DISCOVERY_MS = 6 * 3600_000;
/** The next `n` keys from a rotating cursor over the eligible keys. */
export function rotate(keys: string[], cursor: number, n: number): { pick: string[]; next: number } {
  if (!keys.length || n <= 0) return { pick: [], next: 0 };
  const c = ((cursor % keys.length) + keys.length) % keys.length;
  const pick = Array.from({ length: Math.min(n, keys.length) }, (_, k) => keys[(c + k) % keys.length]);
  return { pick, next: (c + pick.length) % keys.length };
}

import { crossDedup, jobsFor, providerState, sportOfOddsKey, type ProvEnv } from "./providers.ts";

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

type TsdbEvent = { idEvent?: string; strEvent?: string; strLeague?: string; strHomeTeam?: string | null; strAwayTeam?: string | null; strTimestamp?: string | null; dateEvent?: string; strTime?: string | null; strVenue?: string | null; strThumb?: string | null; strSport?: string; strStatus?: string | null; strPostponed?: string | null };
/** Parses one TheSportsDB eventsday answer. Events without a parseable UTC time are skipped, never guessed. */
/**
 * V16.2.1: TheSportsDB has no boxing-only day feed; its "Fighting" sport mixes boxing with wrestling (WWE, NJPW), MMA
 * and kickboxing. A Fighting event counts as boxing only when its league names boxing; everything else is dropped.
 */
export const BOXING_LEAGUE = /\bboxing\b/i;
export const accepts = (sport: string, e: { strLeague?: string; strSport?: string }) => sport !== "boxing" || BOXING_LEAGUE.test(e.strLeague ?? "");
/**
 * V16.4 revision: provider statuses that make a fixture unselectable. A cancelled, postponed, abandoned, suspended or
 * already finished/started row is never written, so the slice reconciliation deletes any earlier cached copy and the
 * next pre-payment recheck no longer finds it. `strPostponed: "yes"` alone is enough.
 */
export const TSDB_DEAD = /cancel|postpon|abandon|suspend|interrupt|walkover|award|forfeit|void|^(ft|aet|aot|pen|aw|awd|wo|canc|pst|abd|susp|int|ns-canc)$|finish|ended|match finished|after (extra|over)|^(1h|2h|ht|et|bt|p|live|q[1-4]|ot)$|in progress|not played/i;
export const tsdbLive = (e: { strStatus?: string | null; strPostponed?: string | null }) =>
  !/^(yes|y|true|1)$/i.test((e.strPostponed ?? "").trim()) && !TSDB_DEAD.test((e.strStatus ?? "").trim());
export function parseTsdb(sport: string, j: { events?: TsdbEvent[] | null }, fetchedAt: string): Ev[] {
  return (j.events ?? []).filter((e) => accepts(sport, e) && tsdbLive(e)).flatMap((e) => {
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

/** Records one slice's answer. On success the ids it no longer lists are deleted; on failure its last good ids stay. */
async function slice(db: D1Like, sport: string, d: string, state: "ok" | "failed", detail: string, ids: string[] | null, now: number) {
  const prev = await db.prepare("SELECT ids FROM sched_slices WHERE sport = ?1 AND day = ?2").bind(sport, d).first<{ ids: string }>();
  const before: string[] = prev ? (JSON.parse(prev.ids || "[]") as string[]) : [];
  if (ids) {
    const others = new Set(((await db.prepare("SELECT ids FROM sched_slices WHERE sport = ?1 AND day <> ?2").bind(sport, d).all<{ ids: string }>()).results).flatMap((x) => JSON.parse(x.ids || "[]") as string[]));
    for (const id of before) if (!ids.includes(id) && !others.has(id)) await db.prepare("DELETE FROM sched_events WHERE id = ?1").bind(id).run();
  }
  await db.prepare("INSERT INTO sched_slices (sport, day, state, detail, ids, checked_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(sport, day) DO UPDATE SET state = ?3, detail = ?4, ids = ?5, checked_at = ?6")
    .bind(sport, d, state, detail, JSON.stringify(ids ?? before), now).run();
}

/** PandaScore page size and the slice key its window snapshot is reconciled under. */
export const PANDA_PAGE = 100;
const PANDA_SLICE = "pandascore-window";
const count2 = async (db: D1Like, at: string) => (await db.prepare("SELECT COUNT(*) AS n FROM sched_events WHERE sport = 'esports' AND start_utc > ?1").bind(at).first<{ n: number }>())?.n ?? 0;

/** One bounded sync pass. Returns the number of subrequests used. */
export async function syncSchedules(db: D1Like, env: SchedEnv, fetcher: typeof fetch = fetch, now = new Date(), budget = 8): Promise<{ used: number; stored: number; errors: string[] }> {
  await ensure(db);
  const days = Math.min(14, Math.max(7, Number(env.SCHEDULE_DAYS) || 14));
  const cur = (await db.prepare("SELECT v FROM sched_cursor WHERE k = 'tsdb'").bind().first<{ v: number }>())?.v ?? 0;
  // V16.3 revision: the priority feeds' requests are reserved first, so TheSportsDB can never starve them.
  // Stop the whole TSDB burst on 429. Persist cooldown across cron invocations.
  const resume = (await db.prepare("SELECT v FROM sched_cursor WHERE k = 'tsdb_resume'").bind().first<{v:number}>())?.v ?? 0;
  const limit = Math.max(0, Math.min(budget - priorityReserve(env, now.getUTCMinutes()), Number(env.SCHEDULE_SLICE) || 6));
  const { pairs } = plan(now, days, cur, now.getTime() < resume ? 0 : resume && now.getTime() - resume < 300000 ? Math.min(1, limit) : limit);
  let next = cur;
  const key = env.THESPORTSDB_KEY || "123";
  let used = 0, stored = 0; const errors: string[] = []; const at = now.toISOString(); const ms = now.getTime();
  const touched = new Set<string>();
  for (const [sport, d] of pairs) {
    used++; touched.add(sport);
    next = (next+1) % (days*Object.keys(TSDB_SPORTS).length);
    try {
      const r = await fetcher(`https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(key)}/eventsday.php?d=${d}&s=${encodeURIComponent(TSDB_SPORTS[sport])}`, { signal: AbortSignal.timeout(8000) });
      if (r.status === 429) {
        const retry=r.headers.get("Retry-After") || "";
        const until=/^\d+$/.test(retry) ? ms + Number(retry)*1000 : Date.parse(retry);
        const wake=Math.max(ms+60000, Number.isSafeInteger(until)?until:ms+90000);
        await db.prepare("INSERT INTO sched_cursor (k, v) VALUES ('tsdb_resume', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(wake).run();
        errors.push(`${sport} ${d} HTTP 429`);
        await slice(db,sport,d,"failed","HTTP 429",null,ms);
        break;
      }
      if (!r.ok) { errors.push(`${sport} ${d} HTTP ${r.status}`); await slice(db, sport, d, "failed", `HTTP ${r.status}`, null, ms); continue; }
      const evs = dedup(parseTsdb(sport, await r.json(), at).filter((e) => Date.parse(e.startUtc) > ms));
      await put(db, evs, ms); stored += evs.length;
      // Reconcile: ids this slice listed before and no longer lists are removed (withdrawn, cancelled, moved away),
      // unless another slice still lists them.
      await slice(db, sport, d, "ok", "TheSportsDB", evs.map((e) => e.id), ms);
    } catch (e) { errors.push(`${sport} ${d} ${(e as Error).name}`); await slice(db, sport, d, "failed", (e as Error).name, null, ms); }
  }
  // Each touched sport's status from all its slices in the window: ok, partial (some slices failing) or failed.
  const from = day(now), to = day(new Date(ms + (days - 1) * 864e5));
  for (const sport of touched) {
    const sl = (await db.prepare("SELECT day, state, detail FROM sched_slices WHERE sport = ?1 AND day >= ?2 AND day <= ?3").bind(sport, from, to).all<{ day: string; state: string; detail: string }>()).results;
    const bad = sl.filter((x) => x.state !== "ok"), good = sl.filter((x) => x.state === "ok");
    const c = await db.prepare("SELECT COUNT(*) AS n FROM sched_events WHERE sport = ?1 AND start_utc > ?2").bind(sport, at).first<{ n: number }>();
    const state = !bad.length ? "ok" : good.length ? "partial" : "failed";
    const detail = !bad.length ? "TheSportsDB" : `TheSportsDB: ${bad.map((x) => `${x.day} ${x.detail}`).slice(0, 4).join("; ")}${bad.length > 4 ? ` (+${bad.length - 4})` : ""}`;
    await status(db, sport, state, detail, state === "failed" && !(c?.n) ? null : c?.n ?? 0, ms);
  }
  await db.prepare("INSERT INTO sched_cursor (k, v) VALUES ('tsdb', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(next).run();
  if (!env.PANDASCORE_TOKEN) await status(db, "esports", "not-configured", "PANDASCORE_TOKEN not set", null, ms);
  else if (used < budget && now.getUTCMinutes() % 15 === 0) {
    used++;
    try {
      const r = await fetcher(`https://api.pandascore.co/matches/upcoming?per_page=${PANDA_PAGE}&range[begin_at]=${at},${new Date(ms + days * 864e5).toISOString()}`, { headers: { authorization: `Bearer ${env.PANDASCORE_TOKEN}` }, signal: AbortSignal.timeout(8000) });
      // V16.2.2: PandaScore answers one snapshot of the whole window. A complete answer (an array shorter than one page)
      // is reconciled like a TheSportsDB day: ids it no longer lists are deleted. A full page may be truncated, so its
      // rows are added but nothing is deleted and the sport says partial. A failure keeps the last verified rows.
      if (!r.ok) { const n = await count2(db, at); await status(db, "esports", n ? "partial" : "failed", `PandaScore HTTP ${r.status}${n ? "; showing the last verified snapshot" : ""}`, n || null, ms); }
      else {
        const raw = await r.json();
        if (!Array.isArray(raw)) throw new TypeError("unexpected answer");
        const evs = dedup(parsePanda(raw, at).filter((e) => Date.parse(e.startUtc) > ms));
        await put(db, evs, ms); stored += evs.length;
        const complete = raw.length < PANDA_PAGE;
        if (complete) await slice(db, "esports", PANDA_SLICE, "ok", "PandaScore", evs.map((e) => e.id), ms);
        else {
          const prev = await db.prepare("SELECT ids FROM sched_slices WHERE sport = 'esports' AND day = ?1").bind(PANDA_SLICE).first<{ ids: string }>();
          const keep = [...new Set([...(prev ? (JSON.parse(prev.ids || "[]") as string[]) : []), ...evs.map((e) => e.id)])];
          await slice(db, "esports", PANDA_SLICE, "ok", "PandaScore (first page only)", keep, ms);
        }
        await status(db, "esports", complete ? "ok" : "partial", complete ? "PandaScore" : `PandaScore: first ${PANDA_PAGE} matches only; later matches may be missing`, await count2(db, at), ms);
      }
    } catch (e) { const n = await count2(db, at); await status(db, "esports", n ? "partial" : "failed", `PandaScore ${(e as Error).name}${n ? "; showing the last verified snapshot" : ""}`, n || null, ms); }
  }
  // V16.3: priority feeds (baseball, cricket, boxing). Rotated by minute, bounded by the same subrequest budget.
  const prov = providerState(env); const touched3 = new Set<string>();
  let oddsKeys: string[] = [];
  const slot = now.getUTCMinutes() % 10;
  const getN = async (k: string) => (await db.prepare("SELECT v FROM sched_cursor WHERE k = ?1").bind(k).first<{ v: number }>())?.v ?? null;
  const setN = (k: string, v: number) => db.prepare("INSERT INTO sched_cursor (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2").bind(k, v).run();
  const getS = async (k: string) => (await db.prepare("SELECT v FROM sched_kv WHERE k = ?1").bind(k).first<{ v: string }>())?.v ?? null;
  const setS = (k: string, v: string) => db.prepare("INSERT INTO sched_kv (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2").bind(k, v).run();
  if (env.ODDS_API_KEY && (slot === 3 || slot === 8) && used < budget) {
    // V16.3 revision: discovery is cached (ODDS_DISCOVERY_MS) and at least one request always remains for fixtures; the
    // eligible keys are walked with a persisted rotating cursor so every league is reached over successive passes.
    let known: string[] = [];
    try { known = JSON.parse((await getS("oddsapi-keys")) ?? "[]") as string[]; } catch { known = []; }
    const discoveredAt = await getN("oddsapi-discovered");
    if (!known.length || discoveredAt === null || ms - discoveredAt > ODDS_DISCOVERY_MS) {
      if (budget - used >= 2) {
        used++;
        try {
          const r = await fetcher(`https://api.the-odds-api.com/v4/sports?apiKey=${encodeURIComponent(env.ODDS_API_KEY)}`, { signal: AbortSignal.timeout(8000) });
          if (r.ok) {
            const raw = await r.json();
            if (!Array.isArray(raw)) throw new TypeError("unreadable");
            known = (raw as { key?: string; active?: boolean }[]).filter((x) => x.active !== false && !!x.key && !!sportOfOddsKey(x.key)).map((x) => x.key!).sort();
            await setS("oddsapi-keys", JSON.stringify(known)); await setN("oddsapi-discovered", ms);
          } else errors.push(`oddsapi sports HTTP ${r.status}`);
        } catch (e) { errors.push(`oddsapi sports ${(e as Error).name}`); }
      }
    }
    const { pick, next } = rotate(known, (await getN("oddsapi-cursor")) ?? 0, Math.min(ODDS_FIXTURES_PER_PASS, budget - used));
    oddsKeys = pick;
    if (pick.length) await setN("oddsapi-cursor", next);
  }
  const remaining = await getN("oddsapi-remaining");
  const reserve = Number(env.ODDS_RESERVE) || 60, every = (Number(env.ODDS_REFRESH_H) || 12) * 3600e3;
  const pricedAt: Record<string, number | null> = {};
  for (const k of oddsKeys) pricedAt[k] = await getN(`oddsapi-priced:${k}`);
  const wantPrices = (k: string) => (remaining === null || remaining > reserve) && (pricedAt[k] === null || ms - (pricedAt[k] as number) > every);
  for (const job of jobsFor(env, now.getUTCMinutes(), day(now), day(new Date(ms + (days - 1) * 864e5)), oddsKeys, wantPrices)) {
    if (used >= budget) break;
    used++; touched3.add(job.sport);
    try {
      const r = await fetcher(job.url, { headers: job.headers, signal: AbortSignal.timeout(8000) });
      const rem = r.headers?.get?.("x-requests-remaining"); if (job.provider === "oddsapi" && rem && /^\d+$/.test(rem)) await setN("oddsapi-remaining", Number(rem));
      if (!r.ok) { errors.push(`${job.provider} ${job.sport} HTTP ${r.status}`); await slice(db, job.sport, job.slice, "failed", `${job.provider} HTTP ${r.status}`, null, ms); continue; }
      const evs = job.parse(await r.json(), at).filter((e) => Date.parse(e.startUtc) > ms - (e.dateOnly ? 864e5 : 0) && Date.parse(e.startUtc) < ms + days * 864e5);
      await put(db, evs, ms); stored += evs.length;
      // V16.3 revision: remember each Odds API event's sport key so its result can be read after it leaves the window.
      for (const e of evs as (Ev & { sportKey?: string })[]) if (e.sportKey) await setS(`oddsapi-key:${e.id.split(":").slice(2).join(":")}`, e.sportKey);
      await slice(db, job.sport, job.slice, "ok", job.provider, evs.map((e) => e.id), ms);
      if (job.provider === "oddsapi" && job.url.includes("/odds?")) await setN(`oddsapi-priced:${job.slice.slice(8)}`, ms);
    } catch (e) { errors.push(`${job.provider} ${job.sport} ${(e as Error).name}`); await slice(db, job.sport, job.slice, "failed", `${job.provider} ${(e as Error).message === "unreadable" ? "unreadable answer" : (e as Error).name}`, null, ms); }
  }
  for (const sport of touched3) {
    const sl = (await db.prepare("SELECT day, state, detail FROM sched_slices WHERE sport = ?1 AND (day >= ?2 OR day NOT LIKE '2%')").bind(sport, day(now)).all<{ day: string; state: string; detail: string }>()).results;
    const bad = sl.filter((x) => x.state !== "ok"), good = sl.filter((x) => x.state === "ok");
    const c = await db.prepare("SELECT COUNT(*) AS n FROM sched_events WHERE sport = ?1 AND start_utc > ?2").bind(sport, new Date(ms - 864e5).toISOString()).first<{ n: number }>();
    const state = !bad.length ? "ok" : good.length ? "partial" : "failed";
    const off = Object.entries(prov).filter(([, v]) => v !== "configured").map(([k, v]) => `${k} ${v.split(":")[0]}`).join(", ");
    const detail = [...new Set(good.map((x) => x.detail))].join(", ") + (bad.length ? ` | failing: ${bad.map((x) => x.detail).slice(0, 3).join("; ")}` : "") + (off ? ` | ${off}` : "");
    await status(db, sport, state, detail.slice(0, 400), state === "failed" && !(c?.n) ? null : c?.n ?? 0, ms);
  }
  await db.prepare("DELETE FROM sched_events WHERE start_utc < ?1").bind(new Date(ms - 864e5).toISOString()).run();
  await db.prepare("DELETE FROM sched_slices WHERE day < ?1").bind(day(new Date(ms - 864e5))).run();
  return { used, stored, errors };
}

/** GET /schedule[?sport=]: upcoming cached events plus every sport's status row. */
export async function readSchedule(db: D1Like, sport: string | null, now = new Date()) {
  await ensure(db);
  const at = now.toISOString();
  const rows = sport
    ? await db.prepare("SELECT doc, updated_at FROM sched_events WHERE sport = ?1 AND start_utc > ?2 ORDER BY start_utc LIMIT 300").bind(sport, new Date(now.getTime() - 864e5).toISOString()).all<{ doc: string; updated_at: number }>()
    : await db.prepare("SELECT doc, updated_at FROM sched_events WHERE start_utc > ?1 ORDER BY start_utc LIMIT 600").bind(new Date(now.getTime() - 864e5).toISOString()).all<{ doc: string; updated_at: number }>();
  // V16.3 revision: per-event verification. `verifiedAt` is the last successful provider answer that listed the event
  // (rows are written only by successful slices); `state` is the current state of every slice listing it ("ok" only
  // when all of them answered successfully last time). The site charges only for "ok" events refreshed recently.
  const sl = (await db.prepare("SELECT sport, day, state, ids, checked_at FROM sched_slices").bind().all<{ sport: string; day: string; state: string; ids: string; checked_at: number }>()).results;
  const sliceOf = new Map<string, { state: string; checkedAt: number }[]>();
  for (const x of sl) for (const id of JSON.parse(x.ids || "[]") as string[]) { const a = sliceOf.get(id) ?? []; a.push({ state: x.state, checkedAt: x.checked_at }); sliceOf.set(id, a); }
  const verifyOf = (id: string, updated: number) => { const a = sliceOf.get(id) ?? []; return { state: a.length && a.every((x) => x.state === "ok") ? "ok" : a.length ? "failed" : "unknown", verifiedAt: updated, checkedAt: a.length ? Math.max(...a.map((x) => x.checkedAt)) : null }; };
  const st = await db.prepare("SELECT sport, state, detail, count, checked_at FROM sched_status").bind().all<{ sport: string; state: string; detail: string; count: number | null; checked_at: number }>();
  // V16.3: one fixture listed by two providers is shown once (The Odds API > TheSportsDB > OpenBoxing; V16.5 removed Big Balls Data and SportStatsAPI).
  const evs = crossDedup(rows.results.map((r) => ({ ...(JSON.parse(r.doc) as Ev), verify: verifyOf((JSON.parse(r.doc) as Ev).id, r.updated_at) })).filter((e) => e.dateOnly || e.startUtc > at));
  return { events: evs, status: st.results, slices: sl.map((x) => ({ sport: x.sport, slice: x.day, state: x.state, checkedAt: x.checked_at })), at, generatedAt: now.getTime() };
}
