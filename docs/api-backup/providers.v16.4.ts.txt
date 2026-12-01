/**
 * V16.3 priority feeds for baseball, cricket and boxing, server-side only (keys never reach the browser).
 *
 * - The Odds API (ODDS_API_KEY): GET /v4/sports (free, no quota) lists active keys; GET /v4/sports/{key}/events (free)
 *   lists fixtures for baseball_* (MLB, NPB, KBO, MiLB, winter leagues when in season), cricket_* and boxing_boxing.
 *   Prices (/odds, h2h, region eu) cost 1 credit each; they are refreshed at most every ODDS_REFRESH_H hours per key and
 *   only while x-requests-remaining stays above ODDS_RESERVE (free plan: 500 credits/month).
 * - Big Balls Data (BBS_API_KEY, header X-Api-Key): /v1/matches?sport=cricket|baseball, primary for cricket. Free plan
 *   1,000 requests/day, 100/min.
 * - SportStatsAPI (SPORTSTATS_KEY, Bearer): /api/v1/{sport}/matches. Its free plan is NON-COMMERCIAL ONLY, so it runs
 *   only when the owner sets SPORTSTATS_COMMERCIAL_OK = "true" after buying a plan or getting written permission.
 * - OpenBoxing (no key): /api/bouts/scheduled/index.json, scheduled world title bouts. Date only: such bouts are shown
 *   with "time TBC" and their start is taken as 00:00 UTC of that date, which only makes deadlines earlier, never later.
 *
 * Each provider+sport answer is a snapshot of the whole window, reconciled like a TheSportsDB day: ids a complete answer
 * no longer lists are deleted; a failed answer keeps the last verified rows. Boxing never takes wrestling: only
 * boxing_boxing, OpenBoxing title bouts or a league naming boxing are accepted. Nothing is invented: an answer whose shape
 * is not understood is recorded as "unreadable" and stores nothing.
 */
import { dedup, norm, stableId, type Ev } from "./schedule.ts";

export type ProvEnv = { ODDS_API_KEY?: string; BBS_API_KEY?: string; SPORTSTATS_KEY?: string; SPORTSTATS_COMMERCIAL_OK?: string; ODDS_REFRESH_H?: string; ODDS_RESERVE?: string };
export type Px = { provider: string; home?: number; away?: number; draw?: number; observedAt: string };
export type Job = { provider: string; sport: "baseball" | "cricket" | "boxing"; url: string; headers?: Record<string, string>; parse: (j: unknown, at: string) => Ev[]; slice: string };

const iso = (s: unknown) => { if (typeof s !== "string" || !s) return null; const t = Date.parse(s); return Number.isNaN(t) ? null : new Date(t).toISOString(); };
const str = (x: unknown) => (typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : "");
const nameOf = (x: unknown) => (typeof x === "string" ? x.trim() : x && typeof x === "object" ? str((x as { name?: unknown }).name) : "");
/** Decimal to American, as the site's odds model stores prices. */
export const american = (d: number) => (d >= 2 ? Math.round((d - 1) * 100) : Math.round(-100 / (d - 1)));
export const sportOfOddsKey = (k: string): Job["sport"] | null => (k === "boxing_boxing" ? "boxing" : k.startsWith("baseball_") ? "baseball" : k.startsWith("cricket_") ? "cricket" : null);

type OddsEvent = { id?: string; sport_key?: string; sport_title?: string; commence_time?: string; home_team?: string; away_team?: string; bookmakers?: { title?: string; last_update?: string; markets?: { key?: string; outcomes?: { name?: string; price?: number }[] }[] }[] };
export function parseOddsEvents(j: unknown, at: string): Ev[] {
  if (!Array.isArray(j)) throw new TypeError("unreadable");
  return dedup((j as OddsEvent[]).flatMap((e) => {
    const sport = sportOfOddsKey(str(e.sport_key)); const start = iso(e.commence_time);
    const participants = [str(e.away_team), str(e.home_team)].filter(Boolean);
    if (!sport || !start || participants.length < 2 || !e.id) return [];
    const ev: Ev & { odds?: Px; home?: string; sportKey?: string } = { id: stableId(sport, "oddsapi", e.id, start, participants), sport, league: str(e.sport_title) || str(e.sport_key), name: `${participants[0]} vs ${participants[1]}`, startUtc: start, participants, source: "The Odds API", sourceUrl: "https://the-odds-api.com/", fetchedAt: at, home: str(e.home_team), sportKey: str(e.sport_key) } as Ev & { odds?: Px; home?: string };
    const bk = (e.bookmakers ?? []).find((b) => b.markets?.some((m) => m.key === "h2h"));
    const m = bk?.markets?.find((x) => x.key === "h2h");
    const p = (n: string) => { const o = m?.outcomes?.find((x) => x.name === n); return o && typeof o.price === "number" && o.price > 1 ? american(o.price) : undefined; };
    if (bk && m) { const home = p(str(e.home_team)), away = p(str(e.away_team)), draw = p("Draw"); if (home !== undefined && away !== undefined) ev.odds = { provider: str(bk.title) || "bookmaker", home, away, draw, observedAt: iso(bk.last_update) ?? at }; }
    return [ev];
  }));
}

/** Big Balls Data's shared envelope (id, league, home/away {name, logo_url}, kickoff_utc, status). */
export function parseBbs(sport: Job["sport"]) {
  return (j: unknown, at: string): Ev[] => {
    const rows = Array.isArray(j) ? j : j && typeof j === "object" ? ((j as { data?: unknown; matches?: unknown; results?: unknown }).data ?? (j as { matches?: unknown }).matches ?? (j as { results?: unknown }).results) : null;
    if (!Array.isArray(rows)) throw new TypeError("unreadable");
    return dedup(rows.flatMap((r: Record<string, unknown>) => {
      const start = iso(r.kickoff_utc ?? r.start_utc ?? r.scheduled_utc ?? r.start_time);
      const st = str(r.status).toLowerCase();
      const parts = [nameOf(r.away), nameOf(r.home)].filter(Boolean);
      if (!start || parts.length < 2 || /final|finished|complete|cancel|abandon|postpon/.test(st)) return [];
      const home = r.home as { logo_url?: string } | undefined, away = r.away as { logo_url?: string } | undefined;
      return [{ id: stableId(sport, "bbs", str(r.id) || undefined, start, parts), sport, league: nameOf(r.league) || str(r.competition) || sport, name: `${parts[0]} vs ${parts[1]}`, startUtc: start, participants: parts, logos: [away?.logo_url ?? "", home?.logo_url ?? ""], country: str(r.country) || undefined, source: "Big Balls Data", sourceUrl: "https://bigballsdata.com/", fetchedAt: at } as Ev];
    }));
  };
}

/** SportStatsAPI list rows (league_name, start_date, start_time, home_team.name, away_team.name, status). */
export function parseSportStats(sport: Job["sport"]) {
  return (j: unknown, at: string): Ev[] => {
    const rows = Array.isArray(j) ? j : j && typeof j === "object" ? ((j as { data?: unknown; matches?: unknown }).data ?? (j as { matches?: unknown }).matches) : null;
    if (!Array.isArray(rows)) throw new TypeError("unreadable");
    return dedup(rows.flatMap((r: Record<string, unknown>) => {
      const d = str(r.start_date), tm = str(r.start_time);
      const start = /^\d{4}-\d{2}-\d{2}$/.test(d) && /^\d{2}:\d{2}/.test(tm) ? iso(`${d}T${tm.slice(0, 5)}:00Z`) : iso(r.start_utc);
      const parts = [nameOf(r.away_team), nameOf(r.home_team)].filter(Boolean);
      if (!start || parts.length < 2 || /finish|final|ended|cancel|abandon|postpon/i.test(str(r.status))) return [];
      return [{ id: stableId(sport, "sportstats", str(r.id) || undefined, start, parts), sport, league: str(r.league_name) || str(r.league_code) || sport, name: `${parts[0]} vs ${parts[1]}`, startUtc: start, participants: parts, source: "SportStatsAPI", sourceUrl: "https://sportstatsapi.com/", fetchedAt: at } as Ev];
    }));
  };
}

type Bout = { boutId?: number; date?: string; status?: string; boxers?: { boxerA?: { name?: unknown }; boxerB?: { name?: unknown } }; weight?: { class?: string }; titles?: { org?: { name?: { abbreviation?: string } } }[]; location?: { venue?: string | null; locality?: string | null; country?: string | null } };
const boxer = (n: unknown) => (typeof n === "string" ? n : n && typeof n === "object" ? `${str((n as { first?: unknown }).first)} ${str((n as { last?: unknown }).last)}`.trim() : "");
export function parseOpenBoxing(j: unknown, at: string): Ev[] {
  if (!Array.isArray(j)) throw new TypeError("unreadable");
  return (j as Bout[]).flatMap((b) => {
    if (b.status !== "SCHEDULED" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date ?? "")) return [];
    const parts = [boxer(b.boxers?.boxerA?.name), boxer(b.boxers?.boxerB?.name)].filter(Boolean);
    if (parts.length < 2) return [];
    const start = `${b.date}T00:00:00.000Z`;
    const orgs = [...new Set((b.titles ?? []).map((t) => t.org?.name?.abbreviation).filter(Boolean))].join("/");
    return [{ id: stableId("boxing", "openboxing", b.boutId !== undefined ? String(b.boutId) : undefined, start, parts), sport: "boxing", league: `${orgs ? `${orgs} ` : ""}${b.weight?.class ?? ""} title`.trim(), name: `${parts[0]} vs ${parts[1]}`, startUtc: start, startDate: b.date, participants: parts, dateOnly: true, venue: [b.location?.venue, b.location?.locality].filter(Boolean).join(", ") || undefined, country: b.location?.country ?? undefined, source: "OpenBoxing", sourceUrl: "https://openboxing.org/", fetchedAt: at } as Ev];
  });
}

/** Which providers are configured; the rest are reported as not-configured (or not-permitted), never as empty. */
export function providerState(env: ProvEnv) {
  return {
    oddsapi: env.ODDS_API_KEY ? "configured" : "not-configured: ODDS_API_KEY not set",
    bbs: env.BBS_API_KEY ? "configured" : "not-configured: BBS_API_KEY not set",
    sportstats: !env.SPORTSTATS_KEY ? "not-configured: SPORTSTATS_KEY not set" : env.SPORTSTATS_COMMERCIAL_OK === "true" ? "configured" : "not-permitted: free plan is non-commercial; set SPORTSTATS_COMMERCIAL_OK=true only with a commercial plan or written permission",
    openboxing: "configured",
  } as const;
}

/**
 * The jobs one pass may run, rotated by minute so each provider stays far below its rate limit: minute % 10 picks the
 * slot. The Odds API sport list is fetched first (free) and its active baseball/cricket/boxing keys become jobs.
 */
export function jobsFor(env: ProvEnv, minute: number, from: string, to: string, oddsKeys: string[], wantPrices: (k: string) => boolean): Job[] {
  const slot = minute % 10; const out: Job[] = [];
  if (slot === 0) out.push({ provider: "openboxing", sport: "boxing", url: "https://openboxing.org/api/bouts/scheduled/index.json", parse: parseOpenBoxing, slice: "openboxing-window" });
  if (env.BBS_API_KEY && (slot === 2 || slot === 7)) for (const s of ["cricket", "baseball"] as const) out.push({ provider: "bbs", sport: s, url: `https://api.bigballsdata.com/v1/matches?sport=${s}&from=${from}&to=${to}&limit=200`, headers: { "x-api-key": env.BBS_API_KEY }, parse: parseBbs(s), slice: `bbs-${s}-window` });
  if (env.SPORTSTATS_KEY && env.SPORTSTATS_COMMERCIAL_OK === "true" && slot === 5) for (const s of ["cricket", "baseball"] as const) out.push({ provider: "sportstats", sport: s, url: `https://api.sportstatsapi.com/api/v1/${s}/matches?from=${from}&to=${to}`, headers: { authorization: `Bearer ${env.SPORTSTATS_KEY}` }, parse: parseSportStats(s), slice: `sportstats-${s}-window` });
  if (env.ODDS_API_KEY && (slot === 3 || slot === 8)) for (const k of oddsKeys) {
    const sport = sportOfOddsKey(k)!; const priced = wantPrices(k);
    const q = `apiKey=${encodeURIComponent(env.ODDS_API_KEY)}&dateFormat=iso&commenceTimeFrom=${from}T00:00:00Z&commenceTimeTo=${to}T23:59:59Z`;
    out.push({ provider: "oddsapi", sport, url: priced ? `https://api.the-odds-api.com/v4/sports/${k}/odds?${q}&regions=eu&markets=h2h&oddsFormat=decimal` : `https://api.the-odds-api.com/v4/sports/${k}/events?${q}`, parse: parseOddsEvents, slice: `oddsapi-${k}` });
  }
  return out;
}

/** Same fixture from two providers (same sport, start within 3 h for date-only rows or 30 min, same participants). */
/**
 * V16.3 revision: GET /results/oddsapi/<eventId>. The event's sport key was recorded at sync time (sched_kv
 * "oddsapi-key:<id>"); scores come from /v4/sports/{key}/scores?daysFrom=3&eventIds=<id> (2 credits) and a completed
 * answer is cached for good, so each event costs at most a few credits. Refused while the remaining quota is at or
 * below ODDS_RESERVE. 501 when no key is configured (the site then grades the market manually).
 */
export async function oddsResult(db: { prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown>; first<T = unknown>(): Promise<T | null> } } }, env: ProvEnv, id: string, fetcher: typeof fetch = (i, init) => fetch(i, init)): Promise<[unknown, number]> {
  if (!env.ODDS_API_KEY) return [{ error: "not-configured" }, 501];
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) return [{ error: "bad id" }, 400];
  await db.prepare("CREATE TABLE IF NOT EXISTS sched_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)").bind().run();
  const kv = async (k: string) => (await db.prepare("SELECT v FROM sched_kv WHERE k = ?1").bind(k).first<{ v: string }>())?.v ?? null;
  const cached = await kv(`oddsapi-result:${id}`);
  if (cached) return [JSON.parse(cached), 200];
  const key = await kv(`oddsapi-key:${id}`);
  if (!key) return [{ error: "unknown event" }, 404];
  const rem = (await db.prepare("SELECT v FROM sched_cursor WHERE k = 'oddsapi-remaining'").bind().first<{ v: number }>().catch(() => null))?.v;
  if (typeof rem === "number" && rem <= (Number(env.ODDS_RESERVE) || 60)) return [{ error: "quota-reserve" }, 503];
  const r = await fetcher(`https://api.the-odds-api.com/v4/sports/${encodeURIComponent(key)}/scores?apiKey=${encodeURIComponent(env.ODDS_API_KEY)}&daysFrom=3&dateFormat=iso&eventIds=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) return [{ error: `upstream HTTP ${r.status}` }, 502];
  const j = await r.json().catch(() => null);
  const e = Array.isArray(j) ? (j as { id?: string; completed?: boolean; home_team?: string; away_team?: string; scores?: unknown; commence_time?: string }[]).find((x) => x.id === id) : null;
  if (!e) return [{ error: "not in scores window" }, 404];
  const out = { id, completed: e.completed === true, home_team: e.home_team, away_team: e.away_team, scores: Array.isArray(e.scores) ? e.scores : null, commence_time: e.commence_time, source: "The Odds API scores" };
  if (out.completed) await db.prepare("INSERT INTO sched_kv (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2").bind(`oddsapi-result:${id}`, JSON.stringify(out)).run();
  return [out, 200];
}

export function crossDedup(evs: (Ev & { dateOnly?: boolean })[]): Ev[] {
  const rank: Record<string, number> = { "Big Balls Data": 0, "The Odds API": 1, SportStatsAPI: 2, TheSportsDB: 3, OpenBoxing: 4 };
  const sorted = [...evs].sort((a, b) => (rank[a.source] ?? 9) - (rank[b.source] ?? 9));
  const out: Ev[] = [];
  for (const e of sorted) {
    const k = e.participants.map(norm).sort().join("|");
    const tol = e.dateOnly || (out.find((o) => (o as { dateOnly?: boolean }).dateOnly)) ? 36 * 3600e3 : 30 * 60e3;
    if (!out.some((o) => o.sport === e.sport && o.participants.map(norm).sort().join("|") === k && Math.abs(Date.parse(o.startUtc) - Date.parse(e.startUtc)) <= tol)) out.push(e);
  }
  return out.sort((a, b) => (a.startUtc < b.startUtc ? -1 : 1));
}
