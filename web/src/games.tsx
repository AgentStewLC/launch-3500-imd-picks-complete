import { InlineScore } from "./inlineScore";
import { hasLiveScores, scoreWindow } from "./scoreboard";
import { useEffect, useRef, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ARCHIVE_URL, MAX_GAMES } from "./config";
import { usePaidGate } from "./gate";
import { MIN_SAMPLES, TIERS, countdownParts, deadlineState, leadFor, recheck, type LatencyStats } from "./engine/deadline";
import { LOCALES, getLang, useT } from "./i18n";
import { formScore, lineLabels, summaryOf, type Summary } from "./insight";
import { QUESTION_MAX, setQuestion, toggleFavorite, useFavorites, useQuestion } from "./prefs";
import { TierTable, priceText } from "./tiers";
import { compareScheduleDates, dedupe, eventDay, inScheduleWindow, matches, search, suggest } from "./search";
import { loadWorker, type WorkerRead } from "./coveragepanel";
import { golfSource, fixtureLeagues, fixturePage, fixtureGames, recheckFixtures } from "./fixtureFeeds";
import { browseScoreboard } from "./browseScoreboard";
import { recoverSchedule, RETAIN_SCHEDULE_MS } from "./scheduleRecovery";
import { checkoutScoreboards } from "./checkoutSchedule";
import { featuredFight, fightListing, officialBoxingCard, sameFight } from "./boxingCards";
import type { AddEventSeed } from "./researchForm";
import { isResearchGame, makeResearchCoupon } from "./researchRequest";
import { canonicalFightCoupon, duplicatePick, isCanonicalFight, recheckSelection, selectionErrors } from "./featuredSelection";
import type { Coupon } from "./stakeSlip";
import { SPORTS20 } from "./sports";
import { SportFinder } from "./sportFinder";
import { findBrowseCategory as findCategory, gameInCategory, browseSportsHash } from "./sportsCatalog";
import { publicSportTabs } from "./sportNavigation";
import { SportGlyph } from "./sports-experience";
import { countdownBand } from "./conditions";
import { MLB_ENABLED, loadMlbBounded, mlbDateOnlyOpen, setMlbFallback } from "./mlb";
import { MlbBoard, MlbStats } from "./mlbpanel";

/** `field`: many entrants (golf, racing), labelled by the event name. `optional`: added in V16 and not verified this round; a failed feed is listed as unavailable coverage, not as an error. */
export type { League } from "./feed";
import type { League } from "./feed";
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
  // V16: appended only (ids are part of stored selection keys and of legacy job bodies; never renumber).
  { id: 11, sport: "Football", name: "Bundesliga", path: "soccer/ger.1", teams: true, optional: true },
  { id: 12, sport: "Football", name: "Serie A", path: "soccer/ita.1", teams: true, optional: true },
  { id: 13, sport: "Football", name: "Ligue 1", path: "soccer/fra.1", teams: true, optional: true },
  { id: 14, sport: "Football", name: "Europa League", path: "soccer/uefa.europa", teams: true, optional: true },
  { id: 15, sport: "Football", name: "FIFA World Cup", path: "soccer/fifa.world", teams: true, optional: true },
  { id: 16, sport: "Golf", name: "PGA Tour", path: "golf/pga", teams: false, field: true, optional: true },
  { id: 17, sport: "Golf", name: "LPGA", path: "golf/lpga", teams: false, field: true, optional: true },
  { id: 18, sport: "Motorsports", name: "Formula 1", path: "racing/f1", teams: false, field: true, optional: true },
  { id: 19, sport: "Rugby", name: "Six Nations", path: "rugby/180659", teams: true, optional: true },
  { id: 20, sport: "Volleyball", name: "NCAA Women's Volleyball", path: "volleyball/womens-college-volleyball", teams: true, optional: true },
  // V16.1: ESPN's free cricket scoreboard (series ids). It rejects date ranges with 404, so loadLeague reads it day by day.
  { id: 21, sport: "Cricket", name: "Big Bash League", path: "cricket/8044", teams: true, optional: true },
  { id: 22, sport: "Cricket", name: "Indian Premier League", path: "cricket/8048", teams: true, optional: true },
  ...fixtureLeagues,
  { id: 26, sport: "Golf", name: "DP World Tour", path: "golf/eur", teams: false, field: true, optional: true },
  { id: 27, sport: "Golf", name: "PGA Tour Champions", path: "golf/champions-tour", teams: false, field: true, optional: true },
  { id: 28, sport: "Golf", name: "Korn Ferry Tour", path: "golf/ntw", teams: false, field: true, optional: true },
  { id: 29, sport: "Football", name: "EFL Championship", path: "soccer/eng.2", teams: true, optional: true, requireTime: true },
  { id: 30, sport: "Football", name: "Scottish Premiership", path: "soccer/sco.1", teams: true, optional: true, requireTime: true },
  { id: 31, sport: "Football", name: "Belgian Pro League", path: "soccer/bel.1", teams: true, optional: true, requireTime: true },
  { id: 32, sport: "Football", name: "Portuguese Primeira Liga", path: "soccer/por.1", teams: true, optional: true, requireTime: true },
  { id: 33, sport: "Basketball", name: "NCAA Men's Basketball", path: "basketball/mens-college-basketball", teams: true, optional: true, requireTime: true },
  { id: 34, sport: "Basketball", name: "NCAA Women's Basketball", path: "basketball/womens-college-basketball", teams: true, optional: true, requireTime: true },
  { id: 35, sport: "American football", name: "NCAA College Football", path: "football/college-football", teams: true, optional: true, requireTime: true },
];
export const SPORTS = ["UFC", "NHL", "NFL", "NBA", "MLB", "Tennis", "Football", "Cricket", "Boxing", "Golf", "Motorsports", "Rugby", "Volleyball", "Floorball", "Water polo", "Darts", "Snooker", "Handball", "Badminton", "Table tennis", "Basketball", "American football"];
export const leagueByName = (n: string) => LEAGUES.find((l) => l.name === n || l.name.toLowerCase() === n.toLowerCase());
/**
 * Measured Swarm delivery latency, read from the indexer's /latency endpoint when an archive is configured
 * (VITE_IMD_ARCHIVE_URL). Without measurements the deadline module uses its conservative unvalidated defaults.
 */
let latency: LatencyStats | null = null;
const latSubs = new Set<() => void>();
/**
 * V8.1: the feed is re-read every minute and again at the payment action. `measuredAt` is the indexer's own last good
 * pass, so a stalled indexer reads as stale and the deadline module reverts to the unvalidated window by itself.
 */
export async function refreshLatency(): Promise<LatencyStats | null> {
  if (!ARCHIVE_URL || typeof fetch === "undefined") return latency;
  try {
    const r = await fetch(`${ARCHIVE_URL}/latency`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    const j = r.ok ? await r.json() : null;
    if (j && Array.isArray(j.samples)) {
      latency = { samples: j.samples, failures: Array.isArray(j.failures) ? j.failures : [], queue: Number(j.queue) || 0, measuredAt: typeof j.measuredAt === "number" ? j.measuredAt : undefined, source: ARCHIVE_URL! };
      slip = slip.slice(); latSubs.forEach((f) => f());
    }
  } catch { /* keep the last feed; leadFor treats it as stale once it is old */ }
  return latency;
}
export function startLatency() { if (ARCHIVE_URL && typeof window !== "undefined") { void refreshLatency(); setInterval(() => void refreshLatency(), 60_000); } }
export const getLatency = () => latency;
export const useLatency = () => useSyncExternalStore((f) => (latSubs.add(f), () => latSubs.delete(f)), () => latency);
/** Minutes before start that research closes for an order of n events (dynamic, see engine/deadline.ts). */
export const leadMin = (n: number) => leadFor(Math.max(1, n), latency).leadMin;
const leadMs = (n: number) => leadMin(n) * 60_000;

export type { Competitor, Odds, Game, Quote, DayGap } from "./feed";
import { parse, ymd, cricketDates, type Competitor, type Odds, type Game, type DayGap } from "./feed";
export { parse } from "./feed";

/** American odds to the bookmaker's implied probability (vig included). */
export const implied = (a: number) => (a > 0 ? 100 / (a + 100) : -a / (-a + 100));
/** Implied probabilities with the bookmaker margin removed proportionally. Returns null when the book line is incomplete. */
export function noVig(o?: Pick<Odds, "home" | "away" | "draw">) {
  if (!o || o.home === undefined || o.away === undefined) return null;
  const raw = { home: implied(o.home), away: implied(o.away), draw: o.draw !== undefined ? implied(o.draw) : 0 };
  const sum = raw.home + raw.away + raw.draw;
  return { home: raw.home / sum, away: raw.away / sum, draw: raw.draw ? raw.draw / sum : undefined, margin: sum - 1 };
}
export const pct = (p?: number | null, d = 0) => (p === undefined || p === null || Number.isNaN(p) ? "n/a" : `${(p * 100).toFixed(d)}%`);
export const american = (a?: number) => (a === undefined ? "n/a" : a > 0 ? `+${a}` : `${a}`);

async function loadLeague(lg: League, signal: AbortSignal): Promise<{ games: Game[]; gaps: DayGap[] }> {
  if (lg.path.startsWith("se24/")) return { games: fixtureGames((await fixturePage(lg, undefined, signal)).data, lg), gaps: [] };
  const golf = lg.path.startsWith("golf/");
  const days = golf ? 60 : lg.sport === "Cricket" ? 14 : lg.teams ? 7 : 30;
  const now = new Date();
  // Team endpoints reject ranges. Tournament endpoints support one range instead of 30 duplicate daily reads.
  const dayKeys = Array.from({ length: days }, (_, i) => ymd(new Date(now.getTime() + i * 864e5)));
  const readDay = async (day: string) => {
    try {
      const { json, at } = await browseScoreboard(lg.path, day, signal);
      return { day, json, at };
    } catch (e) {
      const error = e as Error & { status?: number };
      return { day, status: error?.status ?? (error?.message === "Invalid scoreboard" ? "invalid scoreboard" : String(error?.name ?? "network")) };
    }
  };
  const first = lg.sport === "Cricket" ? await readDay(dayKeys[0]) : undefined;
  const saved = first ? slip.filter(g => g.league.path === lg.path && Number.isFinite(Date.parse(g.start))).map(g => ymd(new Date(g.start))) : [];
  const wanted = !lg.teams && lg.sport !== "Cricket" ? [dayKeys[0] + "-" + dayKeys[days - 1]]
    : first ? cricketDates(dayKeys, first.json?.leagues?.[0]?.calendar, saved) : dayKeys;
  const each = await Promise.all(wanted.map(async (day, index) => {
    // Queue the nearest day of every league before filling the queue with later dates.
    if (index) await Promise.resolve();
    return first && first.day === day ? first : readDay(day);
  }));
  const gaps: DayGap[] = each.filter((x): x is { day: string; status: number | string } => "status" in x).map((x) => ({ league: lg.name, day: x.day, status: x.status }));
  if (gaps.length === each.length) throw new Error(`${lg.name} ${gaps.map((g) => g.status).join("/")}`);
  const seen = new Set<string>();
  const games = each.flatMap((j) => (j.json ? parse(j.json, lg, j.at) : [])).filter((g) => !seen.has(g.key) && seen.add(g.key));
  return { games, gaps };
}

type LeagueRead = PromiseSettledResult<{ games: Game[]; gaps: DayGap[] }>;
function summarize(res: LeagueRead[], pending: string[] = []) {
  const events = res.flatMap((r) => (r.status === "fulfilled" ? r.value.games : []))
    // V16.8.2 revision: a date-only MLB fixture is kept through its published date (its start instant is a placeholder).
    .filter((g) => new Date(g.start).getTime() > Date.now() || mlbDateOnlyOpen(g, new Date(Date.now())))
    .sort((a, b) => +new Date(a.start) - +new Date(b.start));
  const failed = LEAGUES.filter((l, i) => res[i].status === "rejected" && !l.optional).map((l) => l.name);
  const unavailable = LEAGUES.filter((l, i) => res[i].status === "rejected" && l.optional).map((l) => l.name);
  const gaps = res.flatMap((r) => (r.status === "fulfilled" ? r.value.gaps : []));
  return { events: dedupe(events), failed, unavailable, gaps, at: Date.now(), pending };
}
/** A slow source cannot keep queued browsing requests or the Retry action alive indefinitely. */
export const SCHEDULE_LOAD_TIMEOUT_MS = 25_000;
/** Publish completed leagues as they arrive. MLB keeps its independent official-source adapter. */
export async function loadGames(signal: AbortSignal, onPartial?: (partial: ReturnType<typeof summarize>) => void) {
  signal.throwIfAborted();
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException("Schedule refresh timed out", "TimeoutError")), SCHEDULE_LOAD_TIMEOUT_MS);
  const pending: (LeagueRead | undefined)[] = Array.from({ length: LEAGUES.length }, () => undefined);
  const publish = () => {
    const waiting = LEAGUES.filter((_, i) => !pending[i]).map(l => l.name);
    if (waiting.length && onPartial) onPartial(summarize(pending.map(r => r ?? { status: "fulfilled", value: { games: [], gaps: [] } }), waiting));
  };
  try {
    const reads = LEAGUES.map((l, i) => (l.sport === "MLB" && MLB_ENABLED
      ? loadMlbBounded(l, controller.signal).catch((e) => loadLeague(l, controller.signal).then((r) => (setMlbFallback(String((e as Error)?.message ?? e), r.games.length), r)))
      : loadLeague(l, controller.signal)).then(value => { pending[i] = { status: "fulfilled", value }; publish(); }, reason => { pending[i] = { status: "rejected", reason }; publish(); }));
    await Promise.all(reads);
    signal.throwIfAborted();
    return summarize(pending as LeagueRead[]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

/**
 * One shared schedule, so Home and Sports do not fetch twice. A successful load is reused for SCHEDULE_TTL, a load
 * with any failed league for RELOAD_AFTER_FAILURE. Every view using it re-checks on a timer and when the tab regains
 * focus; a stale schedule is refreshed in the background while the last one stays on screen.
 */
type Schedule = Awaited<ReturnType<typeof loadGames>> & { partialSports?: string[]; retainedAt?: Record<string, number> };
/**
 * V16.3 (Agent #969 finding): Worker-fed events were listed in a side panel without Compare/Add. They are now merged
 * into the one schedule as ordinary Games, so cards, search, counts, the selection and the pre-payment recheck treat
 * every valid provider alike. The job line keeps its format ("espn <provider>/<sport> <provider id>") so every parser
 * reads it. A Worker outage marks the Worker leagues failed (selected Worker events are then unverifiable, never paid).
 */
const W_SPORT: Record<string, string> = { baseball: "MLB", cricket: "Cricket", boxing: "Boxing", darts: "Darts", snooker: "Snooker", handball: "Handball", badminton: "Badminton", "table-tennis": "Table tennis", esports: "Esports", volleyball: "Volleyball" };
const PROV: Record<string, string> = { TheSportsDB: "tsdb", OpenBoxing: "openboxing", "Big Balls Data": "bbs", "The Odds API": "oddsapi", SportStatsAPI: "sportstats", PandaScore: "panda" };
export function workerGames(w: WorkerRead | null): Game[] {
  const evs = w?.data?.events ?? [];
  return evs.flatMap((e, i) => {
    const sport = W_SPORT[e.sport]; const prov = PROV[e.source];
    if (!sport || !prov || !e.participants?.length || Number.isNaN(Date.parse(e.startUtc))) return [];
    const pid = (e.id.split(":").slice(2).join(":") || e.id).replace(/\s+/g, "-");
    const x = e as typeof e & { dateOnly?: boolean; startDate?: string; verify?: { state?: string; verifiedAt?: number }; country?: string; logos?: string[]; home?: string; odds?: { provider: string; home?: number; away?: number; draw?: number; observedAt: string } };
    const card = x.dateOnly ? officialBoxingCard(x.id, x.participants, x.startDate || x.startUtc.slice(0, 10)) : undefined;
    const dateOnly = !!x.dateOnly && !card;
    const two = x.participants.length === 2;
    const competitors = x.participants.map((n, k) => ({ name: n, logo: x.logos?.[k] || undefined, side: two ? (x.home ? (n === x.home ? "home" as const : "away" as const) : k === 0 ? "away" as const : "home" as const) : undefined }));
    const league = { id: 90_000 + (SPORTS20.findIndex((s) => s.id === e.sport) + 1) * 1000 + (i % 1000), sport, name: x.league || sport, path: `${prov}/${e.sport}`, teams: two };
    const odds = x.odds && x.odds.home !== undefined && x.odds.away !== undefined ? { provider: x.odds.provider, home: x.odds.home, away: x.odds.away, draw: x.odds.draw, readAt: x.odds.observedAt } : undefined;
    return [{ key: `${league.path}:${pid}`, league, label: two ? `${x.participants[0]} vs ${x.participants[1]}` : x.name, title: x.name, start: card?.start || new Date(x.startUtc).toISOString(), competitors, venue: x.venue, odds, espnId: pid, country: x.country, dateOnly, cardSource: card?.source, source: x.source,
      // V16.3 revision: a date-only bout keeps its source calendar date and stays browseable, but it is not selectable
      // (no research deadline or paid request) until the source publishes a verified start time.
      ...(dateOnly ? { startDate: /^\d{4}-\d{2}-\d{2}$/.test(x.startDate ?? "") ? x.startDate : x.startUtc.slice(0, 10), unconfirmed: true } : {}) } as Game];
  });
}
/** How recent a Worker fixture's last successful provider refresh must be for it to be charged for. */
export const WORKER_VERIFY_MAX_MS = 3 * 3600_000;
export const isWorkerPath = (path: string) => /^(tsdb|openboxing|bbs|oddsapi|sportstats|panda)\//.test(path);
/**
 * V16.3 revision: the Worker reports, per event, the state of the provider slice(s) that list it and the time of the
 * last successful refresh that listed it. Only events with state "ok" and a refresh younger than WORKER_VERIFY_MAX_MS are
 * verified for payment; a failed or partial slice, an unreadable Worker or an older Worker without these fields leaves
 * them unverifiable (selection kept, retry offered, nothing charged).
 */
export function workerVerifiedKeys(w: WorkerRead | null, now = Date.now()): Set<string> {
  const out = new Set<string>();
  if (!w || w.failed || !w.data) return out;
  const games = workerGames(w);
  const evs = w.data.events as { id: string; source: string; verify?: unknown }[];
  evs.forEach((e) => {
    const v = (e as { verify?: { state?: unknown; verifiedAt?: unknown } }).verify;
    if (!v || v.state !== "ok" || typeof v.verifiedAt !== "number" || !Number.isFinite(v.verifiedAt) || now - v.verifiedAt > WORKER_VERIFY_MAX_MS || v.verifiedAt - now > 60_000) return;
    const pid = (e.id.split(":").slice(2).join(":") || e.id).replace(/\s+/g, "-");
    games.filter((x) => x.espnId === pid && x.source === e.source).forEach((x) => out.add(x.key));
  });
  return out;
}
// A cached response from a failed request carries the original snapshot time, never the retry time.
export function browseWorkerGames(w: WorkerRead | null, now = Date.now()) {
  if (!w?.failed) {
    const verified=workerVerifiedKeys(w,now);
    return workerGames(w).map(g=>verified.has(g.key) || (g.odds && Date.parse(g.odds.readAt!) <= now && now-Date.parse(g.odds.readAt!)<RETAIN_SCHEDULE_MS)?g:{...g,odds:undefined});
  }
  const age = now - (w.snapAt ?? NaN);
  if (!Number.isFinite(age) || age < 0 || age > RETAIN_SCHEDULE_MS) return [];
  return workerGames(w).filter(g => Date.parse(g.start) > now).map(g => ({ ...g, odds: undefined }));
}

export function workerCoverageGaps(w: WorkerRead | null) {
  const missing = new Set<string>();
  for (const row of w?.data?.status ?? []) {
    if (row?.state === "partial" || row?.state === "failed" || (w?.failed && row?.state !== "not-configured")) {
      if (row && W_SPORT[row.sport]) missing.add(W_SPORT[row.sport]);
    }
  }
  if (w?.failed && !missing.size) Object.values(W_SPORT).forEach(name => missing.add(name));
  return [...missing];
}

async function loadAll(sig: AbortSignal, onPartial?: (x: Awaited<ReturnType<typeof withWorker>>) => void, previous?: Schedule | null) {
  let worker: WorkerRead | null = null;
  let workerReady = false;
  const wp = loadWorker(true).catch(() => null).then(value => { workerReady = true; return (worker = value); });
  let done = false;
  const d = await loadGames(sig, onPartial && (p => {
    if (done) return;
    const partial = withWorker(p, worker);
    // A fast ESPN result must not erase another provider's cards while that provider is still loading.
    if (!workerReady || !partial.workerOk) partial.pending = [...new Set([...partial.pending, ...(previous?.events ?? []).filter(game => isWorkerPath(game.league.path)).map(game => game.league.name)])];
    onPartial(partial);
  }));
  done = true;
  const result = withWorker(d, await wp);
  if (!result.workerOk) result.failed = [...new Set([...result.failed, ...(previous?.events ?? []).filter(g => isWorkerPath(g.league.path)).map(g => g.league.name)])];
  return result;
}
function withWorker(d: Awaited<ReturnType<typeof loadGames>>, w: WorkerRead | null) {
  const extra = browseWorkerGames(w);
  const partialSports = workerCoverageGaps(w);
  const seen = new Set(d.events.map((g) => `${g.league.sport}|${g.competitors.map((c) => c.name.toLowerCase()).sort().join("|")}|${g.start.slice(0, 10)}`));
  const add = extra.filter((g) => !seen.has(`${g.league.sport}|${g.competitors.map((c) => c.name.toLowerCase()).sort().join("|")}|${g.start.slice(0, 10)}`));
  const workerOk = !!w && !w.failed && !!w.data;
  const wFailed = !workerOk ? [...new Set(slip.filter((g) => isWorkerPath(g.league.path)).map((g) => g.league.name))] : [];
  return { ...d, events: [...d.events, ...add].sort((a, b) => (a.start < b.start ? -1 : 1)), failed: [...d.failed, ...wFailed], partialSports, workerOk, workerVerified: workerVerifiedKeys(w) };
}
export const SCHEDULE_TTL = 120_000;
const RELOAD_AFTER_FAILURE = 60_000;
let state: { data: Schedule | null; err: string | null } = { data: null, err: null };
let inflight: Promise<void> | null = null;
const sched = new Set<() => void>();
const emit = (s: typeof state) => { state = s; sched.forEach((f) => f()); };
// Only public fixtures are retained. Never persist a price or payment verification.
const snapshotKey = "imd.public.schedule.v1";
function restoreSchedule(): Schedule | null {
  try {
    const saved = JSON.parse(localStorage.getItem(snapshotKey) || "null");
    const now = Date.now();
    if (!saved || !Array.isArray(saved.events) || !Number.isFinite(saved.at) || saved.at > now || now - saved.at > RETAIN_SCHEDULE_MS) return null;
    const events: Game[] = saved.events.filter((g: Game) => typeof g?.key === "string" && typeof g.league?.path === "string"
      && typeof g.league.name === "string" && typeof g.league.sport === "string" && typeof g.label === "string"
      && Array.isArray(g.competitors) && g.competitors.every(c => typeof c?.name === "string")
      && !g.research && Date.parse(g.start) > now && Number.isFinite(saved.retainedAt?.[g.key])
      && saved.retainedAt[g.key] <= now && now - saved.retainedAt[g.key] <= RETAIN_SCHEDULE_MS).map((g:Game) => ({...g, odds: undefined}));
    if (!events.length) return null;
    return { events, at:saved.at, retainedAt:saved.retainedAt, pending:[...new Set(events.map(g => g.league.name))],
      failed:[], unavailable:[], gaps:[], partialSports:[] };
  } catch { return null; }
}
function rememberSchedule(d:Schedule){
  try {
    const events=d.events.filter(g=>!g.research && Date.parse(g.start)>Date.now()).map(g=>({...g,odds:undefined}));
    const retainedAt=Object.fromEntries(events.map(g=>[g.key,d.retainedAt?.[g.key] ?? d.at]));
    localStorage.setItem(snapshotKey,JSON.stringify({events,at:d.at,retainedAt}));
  } catch { /* Browsing works without available storage. */ }
}
const stale = (d: Schedule | null) => !d || Date.now() - d.at >= (d.partialSports?.length || d.failed.length || d.unavailable.length || d.gaps.length ? RELOAD_AFTER_FAILURE : SCHEDULE_TTL);
/** Starts a load when the schedule is stale (or always, when forced). Concurrent callers share one load. */
export function refreshSchedule(force = false) {
  if (inflight || (!force && !stale(state.data))) return inflight ?? Promise.resolve();
  if (!state.data && state.err) emit({ data: null, err: null });
  const previous = state.data ?? restoreSchedule();
  if (!state.data && previous) emit({data:previous,err:null});
  inflight = loadAll(new AbortController().signal, p => emit({ data: recoverSchedule(previous, p), err: null }), previous)
    .then(x => {
      const data = recoverSchedule(previous, x);
      rememberSchedule(data);
      emit({data,err:null});
    }, (e) => emit({ data: state.data, err: state.data ? null : String(e?.message ?? e) }))
    .finally(() => { inflight = null; });
  return inflight;
}
export function retrySchedule() { refreshSchedule(true); }
export function useSchedule() {
  const s = useSyncExternalStore((f) => (sched.add(f), () => sched.delete(f)), () => state);
  useEffect(() => {
    refreshSchedule();
    const check = () => { if (document.visibilityState !== "hidden") refreshSchedule(); };
    const i = setInterval(check, 30_000);
    addEventListener("focus", check); document.addEventListener("visibilitychange", check);
    return () => { clearInterval(i); removeEventListener("focus", check); document.removeEventListener("visibilitychange", check); };
  }, []);
  return { data: s.data, err: s.err, retry: retrySchedule };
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
/** A batch of extra picks is all-or-nothing. Never replace the existing selection on validation failure. */
export function appendResearchPicks(games: Game[]): string | null {
  if (!games.length || !games.every(isResearchGame)) return "Choose an event.";
  const next = [...slip, ...games];
  const [error] = selectionErrors(next, Date.now(), latency);
  if (error) return error;
  setSlip(next);
  return null;
}
/** The events of a selection still open for research at the selection's own size: rechecked on every render and before paying. */
export const liveSlip = (s: Game[]) => recheck(s, latency).eligible;
export const excludedOf = (s: Game[]) => recheck(s, latency).excluded.map((x) => x.event);
/** Too late to add: the event's research deadline for a selection one larger than the current one has passed. */
export const tooSoon = (g: Game, n = slip.some((x) => x.key === g.key) ? slip.length : slip.length + 1) => deadlineState(g.start, n, latency).locked;
/** Selected events whose remaining slack is within one estimated delivery: they need the customer's acknowledgement. */
export const riskyOf = (s: Game[]) => s.filter((g) => deadlineState(g.start, s.length, latency).deliveryRisk);
export function toggle(g: Game): "added" | "removed" | "full" | "too-soon" | "unconfirmed" | "duplicate" {
  if (slip.some((x) => x.key === g.key)) { setSlip(slip.filter((x) => x.key !== g.key)); return "removed"; }
  if (slip.some(other => duplicatePick(g, other))) return "duplicate";
  if (slip.length >= MAX_GAMES) return "full";
  if (tooSoon(g)) return "too-soon";
  if (g.unconfirmed) return "unconfirmed";
  setSlip([...slip, g]);
  return "added";
}
/** The payment check is independent of the browsing calendar, including any refresh already underway. */
export async function recheckForPayment(s: Game[], now = () => Date.now(), updateSavedSlip = true) {
  const scheduled = s.filter(g => !isResearchGame(g));
  const workers = scheduled.filter(g => isWorkerPath(g.league.path));
  const fixtures = scheduled.filter(g => fixtureLeagues.some(l => l.path === g.league.path));
  const scoreboards = scheduled.filter(g => !workers.includes(g) && !fixtures.includes(g));
  const [espn, exact, worker] = await Promise.all([
    checkoutScoreboards(scoreboards, LEAGUES),
    recheckFixtures(fixtures, { events: [] as Game[], unavailable: [] as string[] }),
    workers.length ? loadWorker(true).catch(() => null) : null,
    refreshLatency(),
  ]);
  // The worker may retain old data on failure. Only a successful fresh read can confirm removal.
  const workerOk = worker && !worker.failed && worker.data;
  const workerRows = workerOk ? workerGames(worker) : [];
  const checkedAt = now();
  const verified = workerVerifiedKeys(worker, checkedAt);
  const unverified = workers.filter(g => !workerOk || (workerRows.some(x => x.key === g.key) && !verified.has(g.key)));
  const events = [...espn.events, ...exact.events, ...workerRows];
  const pending = scheduled.filter(g => events.find(x => x.key === g.key)?.unconfirmed);
  const feed = { events, failed: [...new Set([...espn.failed, ...exact.unavailable, ...unverified.concat(pending).map(g => g.league.name)])] };
  const r = recheckSelection(s, feed, latency, checkedAt);
  // The fresh read (with its observation time) replaces the saved copy; only a material change asks to confirm again.
  if (updateSavedSlip && r.status === "ok" && (r.changed || r.eligible.length)) setSlip(r.eligible);
  return r;
}
export const removeKey = (k: string) => setSlip(slip.filter((x) => x.key !== k));

export type Saved = { id: string; name: string; savedAt: number; games: Game[] };
let saved: Saved[] = read<Saved[]>(SAVED, []);
const ss = new Set<() => void>();
const setSaved = (s: Saved[]) => { saved = s; localStorage.setItem(SAVED, JSON.stringify(s)); ss.forEach((f) => f()); };
export const useSaved = () => useSyncExternalStore((f) => (ss.add(f), () => ss.delete(f)), () => saved);
export const saveSelection = (name: string) => slip.length && setSaved([{ id: String(Date.now()), name: name || `Selection of ${slip.length}`, savedAt: Date.now(), games: slip }, ...saved].slice(0, 30));
export const deleteSaved = (id: string) => setSaved(saved.filter((s) => s.id !== id));
export const loadSaved = (s: Saved) => {
  const eligible = new Set(liveSlip(s.games));
  const now = Date.now();
  setSlip(s.games.filter(g => eligible.has(g) || (hasLiveScores(g.league?.path) && /^\d+$/.test(g.espnId)
    && scoreWindow(g.league.path, Date.parse(g.start), now).active)).slice(0, MAX_GAMES));
};

/** The locale of the language chosen on the site (EN or FR), in the browser's own time zone. */
export const locale = () => getLang() === "en" ? (typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("en") ? navigator.language : "en-US") : LOCALES[getLang()];
export const dayFmt = (s: string) => new Date(s).toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric" });
/** A source calendar date (YYYY-MM-DD) shown exactly as published, never shifted by the viewer's time zone. */
export const sourceDayFmt = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
export const cardDay = (g: Pick<Game, "start" | "dateOnly" | "startDate">) => (g.dateOnly && g.startDate ? sourceDayFmt(g.startDate) : dayFmt(g.start));
export const timeFmt = (s: string) => new Date(s).toLocaleString(locale(), { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const stampFmt = (v: string | number) => new Date(v).toLocaleString(locale());
export const dateFmt = (v: string | number) => new Date(v).toLocaleDateString(locale());

const DAYS = [{ id: "any", label: "Any day" }, { id: "today", label: "Today" }, { id: "tomorrow", label: "Tomorrow" }, { id: "week", label: "Next 7 days" }, { id: "fortnight", label: "Next 14 days" }];
const PAGE_SIZE = 160;
/** When research closes for an event in the current selection size (dynamic deadline, not a fixed cutoff). */
export const closesAt = (g: { start: string }, n = Math.max(1, slip.length)) => new Date(new Date(g.start).getTime() - leadMs(n)).toISOString();
/** A live countdown to a deadline, re-rendered every 15 seconds. */
export function Countdown({ to, start, risk = false }: { to: string; start?: string; risk?: boolean }) {
  const t = useT();
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 15_000); return () => clearInterval(i); }, []);
  const ms = new Date(to).getTime() - Date.now();
  if (ms <= 0) return <span className="countdown closed">{t("Closed")}</span>;
  const p = countdownParts(ms);
  // Units localized with Intl (e.g. "1 h 05 min", "1 Std., 5 Min.", "1時間5分"); numbers stay numbers.
  const u = (v: number, unit: "day" | "hour" | "minute") => new Intl.NumberFormat(locale(), { style: "unit", unit, unitDisplay: "short" }).format(v);
  const txt = p.d > 0 ? `${u(p.d, "day")} ${u(p.h, "hour")}` : p.h > 0 ? `${u(p.h, "hour")} ${u(p.m, "minute")}` : u(Math.max(1, p.m), "minute");
  // V16.1: the colour follows the minutes left before the START; the text counts down to the research lock.
  const band = countdownBand(start ? (new Date(start).getTime() - Date.now()) / 60_000 : ms / 60_000, risk);
  const LOCKED = "Locked: the event starts in 60 minutes or less, or the estimated delivery would finish after the start.";
  if (band.locked) return <span className="countdown num cd-red" title={t(LOCKED)}>{t("Research locked")}<span className="sr"> · {t(LOCKED)}</span></span>;
  return <span className={`countdown num cd-${band.band}`}>{t("Closes in {x}", { x: txt })}{risk && <span className="sr"> · {t("Delivery risk")}</span>}</span>;
}
/** One line saying how the deadlines are set: measured, or conservative defaults until measured. */
export function DeadlineBasis() {
  const t = useT();
  const lat = useLatency();
  const l = leadFor(1, lat);
  const n = lat?.samples.length ?? 0;
  // V21.1: the brief's delivery targets for the three price tiers; a tier is called "measured" only when the latency
  // feed holds enough qualifying deliveries for it (leadFor basis other than the unvalidated fallback). The cutoff
  // buckets the deadline engine actually uses (1–3, 4–7, 8–14 events) are disclosed in the tooltip, unchanged.
  const measured = TIERS.map((tr, i) => ({ lo: i === 0 ? 1 : TIERS[i - 1].maxEvents + 1, hi: tr.maxEvents, l: leadFor(tr.maxEvents, lat) })).filter((x) => x.l.basis !== "unvalidated-fallback" && x.l.samples >= MIN_SAMPLES);
  return <p className="fine dbasis">{t("Report delivery target: within one hour. Queue and verification times can vary.")}{measured.map((x) => <span key={x.hi}> {t("Measured delivery: about {m} min for {r} events, from {n} recent deliveries.", { m: x.l.estimatedDeliveryMin, r: `${x.lo}–${x.hi}`, n: x.l.samples })}</span>)} <span className="tip"><button type="button" className="tip-btn" aria-label={t("Research cutoff details")}>i</button><span className="tip-box" role="tooltip">{t("Research locks 60 minutes before the start, or earlier when the estimated delivery would finish after it: 1–3 events {a} min, 4–7 events {b} min, 8–14 events {c} min before the start. Rechecked before you pay.", { a: leadFor(1, lat).leadMin, b: leadFor(TIERS[1].maxEvents, lat).leadMin, c: leadFor(14, lat).leadMin })} {l.basis === "unvalidated-fallback" && n < 20 ? t("Delivery estimates use the current targets until enough Swarm deliveries are measured.") : t("Deadlines are set from {n} measured Swarm deliveries.", { n })}</span></span></p>;
}
const sideProb = (g: Game, c: Competitor) => { const nv = noVig(g.odds); return nv && c.side ? (c.side === "home" ? nv.home : nv.away) : undefined; };

export function Logo({ c, size = 28 }: { c: Competitor; size?: number }) {
  const [failedSrc, setFailedSrc] = useState<string | undefined>();
  useEffect(() => { setFailedSrc(undefined); }, [c.logo]);
  return c.logo && c.logo !== failedSrc ? <img key={c.logo} src={c.logo} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedSrc(c.logo)} /> : <span className="mono-badge" aria-hidden="true">{c.name.slice(0, 1)}</span>;
}
const Star = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
);
export function FavButton({ name }: { name: string }) {
  const t = useT();
  const on = useFavorites().includes(name);
  return <button className={`icon-btn${on ? " on" : ""}`} aria-pressed={on} aria-label={t(on ? "Remove {x} from favorites" : "Add {x} to favorites", { x: name })} onClick={() => toggleFavorite(name)}><Star on={on} /></button>;
}

/** Side-by-side matchup: records, the bookmaker's no-vig split, the line, venue, local time and the research deadline. */
export function Matchup({ g }: { g: Game }) {
  const t = useT();
  if (isCanonicalFight(g)) return <div className="matchup">
    <p>{t("Main card")} · <time dateTime={g.start}>{timeFmt(g.start)}</time></p>
    <p className="fine"><a href={featuredFight.sourceUrl} target="_blank" rel="noreferrer">{t("Official card schedule")}</a> · {t("Individual bout time to be confirmed")}</p>
    <p className="fine">{t("Research closes")} · {timeFmt(closesAt(g))}</p>
  </div>;
  if (g.research) return <div className="matchup">
    <p>{g.research.categoryName} · <time dateTime={g.start}>{timeFmt(g.start)}</time></p>
    <p>{g.research.selection ? [g.research.market, g.research.selection, g.research.line, g.research.unit, g.research.period].filter(x => x !== undefined).join(" · ") : t("Swarm chooses the market")}</p>
    <p className="fine">{t("Research closes")} · {timeFmt(closesAt(g))}</p>
    <p className="fine">{t("Added manually")} · {t("The Swarm will check the source before forecasting.")}</p>
  </div>;
  const nv = noVig(g.odds);
  const [a, b] = g.competitors;
  const labels = lineLabels(g);
  return (
    <div className="matchup">
      <div className="mu-sides">{g.competitors.map((c) => (
        <div key={c.name} className="mu-side"><Logo c={c} size={44} /><span className="strong mu-name">{c.name}</span><span className="fine">{c.record ? `${t("Record")} ${c.record}` : " "}</span><FavButton name={c.name} /></div>
      ))}</div>
      {nv && a && b && (
        <div className="mu-bar" role="img" aria-label={`${t("Bookmaker no-vig")}: ${a.name} ${pct(sideProb(g, a), 1)}, ${b.name} ${pct(sideProb(g, b), 1)}${nv.draw !== undefined ? `, ${t("Draw")} ${pct(nv.draw, 1)}` : ""}`}>
          <span className="mu-a" style={{ flexGrow: sideProb(g, a) ?? 0 }}>{pct(sideProb(g, a))}</span>
          {nv.draw !== undefined && <span className="mu-d" style={{ flexGrow: nv.draw }}>{pct(nv.draw)}</span>}
          <span className="mu-b" style={{ flexGrow: sideProb(g, b) ?? 0 }}>{pct(sideProb(g, b))}</span>
        </div>
      )}
      <dl className="facts mu-facts">
        <div><dt>{t("Bookmaker no-vig")}</dt><dd>{g.odds?.basis ? `${g.odds.basis.provider} · ${t(g.odds.basis.snapshot === "close" ? "Closing snapshot" : g.odds.basis.snapshot === "open" ? "Opening snapshot" : "Current snapshot")}` : g.odds ? t("Withheld: no single bookmaker snapshot prices every outcome") : t("No bookmaker line yet")}</dd></div>
        {g.odds?.details && labels.spread && <div><dt>{t(labels.spread)}</dt><dd className="num">{g.odds.details}</dd></div>}
        {g.odds?.overUnder !== undefined && <div><dt>{t(labels.total)}</dt><dd className="num">{g.odds.overUnder}</dd></div>}
        {nv && <div><dt>{t("Bookmaker margin")}</dt><dd className="num">{pct(nv.margin, 1)}</dd></div>}
        {g.venue && <div><dt>{t("Venue")}</dt><dd>{g.venue}</dd></div>}
        {g.dateOnly ? <>
          <div><dt>{t("Date")}</dt><dd><time dateTime={g.startDate ?? g.start.slice(0, 10)}>{cardDay(g)}</time> · {t("Time to be confirmed")}</dd></div>
          <div><dt>{t("Research closes")}</dt><dd>{t("Set once the start time is confirmed")}</dd></div>
        </> : <>
          <div><dt>{t(g.cardSource ? "Card starts" : "Local time")}</dt><dd><time dateTime={g.start}>{timeFmt(g.start)}</time></dd></div>
          <div><dt>{t("Research closes")}</dt><dd><time dateTime={closesAt(g)}>{timeFmt(closesAt(g))}</time> <Countdown to={closesAt(g)} start={g.start} /></dd></div>
        </>}
      </dl>
      {g.cardSource && <p className="fine"><a href={g.cardSource} target="_blank" rel="noreferrer">{t("Official card schedule")}</a> · {t("Individual bout time to be confirmed")}</p>}
      {g.league.path.startsWith("se24/") && <p className="fine">{t("Schedule")} · <a href="https://sportsevents24.com/" target="_blank" rel="noreferrer">SportsEvents24</a></p>}
      {!!g.odds?.quotes?.length && <BookmakerQuotes g={g} />}
      {g.mlb && MLB_ENABLED && <MlbStats g={g} />}
      {!g.mlbOnly && !g.league.path.startsWith("se24/") && !isWorkerPath(g.league.path) && <Center g={g} />}
    </div>
  );
}
const dec = (a: number) => (a > 0 ? 1 + a / 100 : 1 + 100 / -a);
/** V16.1.2: every bookmaker snapshot as published, both sides raw (American, decimal, implied). Nothing is blended across snapshots. */
function BookmakerQuotes({ g }: { g: Game }) {
  const t = useT();
  const o = g.odds!;
  const [a, b] = g.competitors;
  const cell = (v?: number) => v === undefined ? <span className="fine">{t("Not published")}</span> : <>{american(v)} <span className="fine">· {dec(v).toFixed(2)} · {pct(implied(v), 1)}</span></>;
  return (
    <div className="bookmaker-quotes">
      <p className="fine">{t("Moneyline as each bookmaker published it. Period and settlement rules: not stated by the feed.")} {o.readAt ? t("ESPN scoreboard read {d}; the bookmaker's own quote time is not published.", { d: stampFmt(o.readAt) }) : ""}</p>
      {o.quotes!.map((q, i) => {
        const nv = q.complete ? noVig(q) : null;
        const snapshot = t(q.snapshot === "close" ? "Closing snapshot" : q.snapshot === "open" ? "Opening snapshot" : "Current snapshot");
        return (
          <section className="bookmaker-quote" key={i}>
            <h4 className="center-h">{q.provider} <span className="fine">{snapshot}</span></h4>
            <dl className="facts">
              <div><dt>{a?.name ?? t("Away")}</dt><dd className="num">{cell(a?.side === "home" ? q.home : q.away)}</dd></div>
              {o.draws && <div><dt>{t("Draw")}</dt><dd className="num">{cell(q.draw)}</dd></div>}
              <div><dt>{b?.name ?? t("Home")}</dt><dd className="num">{cell(b?.side === "away" ? q.away : q.home)}</dd></div>
              <div><dt>{t("Bookmaker margin")}</dt><dd className="num">{nv ? pct(nv.margin, 1) : <span className="fine">{t("Incomplete snapshot")}</span>}</dd></div>
            </dl>
          </section>
        );
      })}
    </div>
  );
}
/** Recent form, momentum, head-to-head and the injury report, from ESPN's game summary. Nothing is filled in when ESPN has nothing. */
function Center({ g }: { g: Game }) {
  const t = useT();
  const [s, setS] = useState<{ data?: Summary | null; err?: string; n: number }>({ n: 0 });
  useEffect(() => {
    let live = true;
    summaryOf(g).then((data) => live && setS((x) => ({ data, n: x.n })), (e) => live && setS((x) => ({ err: String((e as Error)?.message ?? e), n: x.n })));
    return () => { live = false; };
  }, [g.key, s.n]); // eslint-disable-line
  if (!g.league.teams) return <p className="fine mu-note">{t("ESPN publishes no form, head-to-head or injury summary for individual {s} bouts and matches. The Swarm researches them from other sources and cites them in the report.", { s: g.league.sport })}</p>;
  if (s.err) return <p className="fine mu-note" role="alert">{t("Form and injuries could not be loaded from ESPN.")} <button className="linkish" onClick={() => setS((x) => ({ n: x.n + 1 }))}>{t("Retry")}</button></p>;
  if (s.data === undefined) return <p className="fine mu-note" role="status">{t("Loading form, head-to-head and injuries…")}</p>;
  const d = s.data;
  if (!d) return null;
  return (
    <div className="center">
      <div className="center-grid">
        {g.competitors.map((c) => {
          const f = d.form.find((x) => x.team === c.name);
          const m = formScore(f);
          const inj = d.injuries.filter((i) => i.team === c.name);
          return (
            <section key={c.name} className="center-col" aria-label={t("Recent form: {x}", { x: c.name })}>
              <h4 className="center-h">{c.name}</h4>
              {f ? <>
                <ol className="form-row" aria-label={t("Last {n} results", { n: f.games.length })}>{f.games.map((x, i) => (
                  <li key={i} className={`form-pip r-${x.result || "u"}`} title={`${x.atVs} ${x.opponent} ${x.score}`}><span aria-hidden="true">{x.result || "?"}</span><span className="sr">{`${x.result} ${x.atVs} ${x.opponent} ${x.score}`}</span></li>))}
                </ol>
                {m !== null && <p className="fine">{t("Momentum {x} of the last {n}", { x: pct(m), n: f.games.length })}</p>}
              </> : <p className="fine">{t("No recent form published.")}</p>}
              {inj.length ? (
                <details className="inj"><summary>{t("{n} on the injury report", { n: inj.length })}</summary><ul className="dots">{inj.slice(0, 12).map((i, k) => <li key={k}>{i.name}{i.position ? ` (${i.position})` : ""} · <span className="strong">{i.status}</span>{i.detail ? <span className="fine"> · {i.detail}</span> : null}</li>)}</ul></details>
              ) : <p className="fine">{t("No injuries listed by ESPN.")}</p>}
            </section>
          );
        })}
      </div>
      {d.h2h ? <div className="center-h2h"><p className="strong">{t("Head-to-head")}{d.h2h.summary ? ` · ${d.h2h.summary}` : ""}</p>{!!d.h2h.games.length && <ul className="dots">{d.h2h.games.map((x, i) => <li key={i}><span className="fine">{dateFmt(x.date)}</span> {x.line}</li>)}</ul>}</div>
        : <p className="fine">{t("No head-to-head published by ESPN.")}</p>}
      <p className="fine">{t("Expected lineups are not in ESPN's public feed; the Swarm checks confirmed lineups and news before it concludes. Source: ESPN, read {d}.", { d: stampFmt(d.fetchedAt) })}</p>
    </div>
  );
}

/** One event: the card body toggles the selection; Compare opens the matchup underneath. */
export function GameCard({ g, on, onPick, onAddEvent, manual }: { onAddEvent?: (seed: AddEventSeed) => void; manual?: Game; g: Game; on: boolean; onPick: (g: Game) => void }) {
  const t = useT();
  const favs = useFavorites();
  const [open, setOpen] = useState(false);
  const nv = noVig(g.odds);
  const soon = tooSoon(g) || !!g.unconfirmed;
  const id = `mu-${g.key.replace(/[^a-z0-9]/gi, "")}`;
  if (onAddEvent && g.unconfirmed && g.league.sport === "Golf") {
    const source = golfSource(g);
    return <div className={"game golf-option" + (manual ? " on" : "")}>
      <button type="button" className="game-hit" aria-pressed={!!manual} onClick={() => manual ? onPick(manual)
        : onAddEvent({categoryId:"golf", competition:g.league.name, event:g.label, day:g.startDate ?? g.start.slice(0,10), sourceUrl:source})}>
        <span className="game-meta"><span className="league">{g.league.name}</span> · {cardDay(g)}</span>
        <strong className="tournament-label">{g.label}</strong>
        <span className="game-foot"><span className="fine">{manual ? timeFmt(manual.start) : t("Confirm the first tee time to request an analysis.")}</span>
          <span className="add">{manual ? t("Remove") : t("Add tee time")}</span></span>
      </button>
      {source && <a className="game-more" rel="noreferrer" target="_blank" href={source}>{t("Tournament details")} ↗</a>}
    </div>;
  }
  return (
    <div className={`game${on ? " on" : ""}${soon && !on ? (g.mlb ? " off view" : " off") : ""}`}>
      <button className="game-hit" data-game-key={g.key} aria-pressed={on} onClick={() => onPick(g)} disabled={soon && !on}>
        <span className="game-meta"><span className="league">{g.league.name}{g.mlb?.series && g.mlb.type !== "R" ? ` · ${g.mlb.series}` : ""}</span><time dateTime={g.dateOnly && g.startDate ? g.startDate : g.start}>{g.dateOnly ? `${cardDay(g)} · ${t("Time to be confirmed")}` : (g.cardSource ? t("Card starts") + " · " : "") + timeFmt(g.start)}</time>{g.country ? <span className="fine"> · {g.country}</span> : null}</span>
        {!g.competitors.length && <strong className="tournament-label">{g.label}</strong>}
        <span className="teams">{g.competitors.map((c) => (
          <span key={c.name} className="team"><Logo c={c} /><span className="tname" title={c.name}>{c.name}{favs.includes(c.name) && <span className="fav-dot"><Star on /><span className="sr">{t("Favorite team")}</span></span>}</span>
            <span className="tside num">{c.record ? c.record : ""}{nv && c.side ? <span className="prob"> {pct(c.side === "home" ? nv.home : nv.away)}</span> : null}</span></span>
        ))}</span>
        <span className="game-foot">
          <span className="fine">{g.unconfirmed ? t(g.mlbOnly ? "Listed by the MLB Stats API. Research opens when ESPN lists this game." : g.mlbHold ? "ESPN's start time does not match the MLB Stats API yet. Research opens when both sources agree." : g.dateOnly ? "Start time not published yet. Selection opens when the source confirms it." : "Field and tee times not published yet. Selection opens when ESPN publishes them.") : soon ? t("Starts too soon to research") : g.odds ? `${g.odds.provider}${g.odds.details ? ` · ${t(lineLabels(g).spread ?? "")} ${g.odds.details}` : ""}${nv?.draw ? ` · ${t("Draw")} ${pct(nv.draw)}` : ""}` : t("No bookmaker line yet")}</span>
          <span className="add">{on ? t("Remove") : g.unconfirmed ? t(g.mlbOnly || g.mlbHold ? "View only" : g.dateOnly ? "Time unconfirmed" : "Field unconfirmed") : soon ? t("Closed") : t("Add")}</span>
        </span>
      </button>
      {on && <InlineScore path={g.league.path} id={g.espnId} start={g.start} />}
      <button className="game-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{open ? t("Hide") : t("Compare")}</button>
      {open && <div id={id}><Matchup g={g} /></div>}
    </div>
  );
}

function FightResearch({ review, onPick }: { review: (coupon: Coupon) => void; onPick: (g: Game) => void }) {
  const t = useT();
  useLatency();
  const [, update] = useState(0);
  const picks = useSlip();
  const game = canonicalFightCoupon.games[0];
  const selected = picks.some(g => g.key === game.key);
  const full = !selected && picks.length >= MAX_GAMES;
  const deadline = closesAt(featuredFight, Math.min(MAX_GAMES, selected ? picks.length : picks.length + 1));
  const closed = Date.now() >= Date.parse(deadline);
  useEffect(() => {
    if (closed) return;
    const timer = setTimeout(() => update(n => n + 1), Math.max(0, Date.parse(deadline) - Date.now()));
    return () => clearTimeout(timer);
  }, [deadline, closed]);
  const open = () => {
    const coupon = makeResearchCoupon([featuredFight], Date.now(), getLatency());
    if (coupon) review(coupon);
    else update(n => n + 1);
  };
  return <article className="fight-research" aria-labelledby="fight-title">
    <div>
      <span className="league">{t("Boxing")} · {t("Cruiserweight · 8 rounds · Dubai")}</span>
      <h3 id="fight-title">{featuredFight.event}</h3>
      <p>{t("Main card")} · <time dateTime={featuredFight.start}>{timeFmt(featuredFight.start)}</time></p>
      <p className="fine">{t("Individual bout time to be confirmed")} · <a target="_blank" rel="noreferrer" href={featuredFight.sourceUrl}>{t("Official card schedule")}</a></p>
    </div>
    <div className="fight-action">
      <button type="button" className={selected ? "btn ghost" : "btn primary"} aria-pressed={selected}
        disabled={!selected && (closed || full)} onClick={() => onPick(game)}>
        {t(selected ? "Remove from my picks" : closed ? "Research locked" : full ? "Selection full" : "Add to my picks")}
      </button>
      {selected ? <a className="linkish" href="#/picks">{t("My Picks")} · {picks.length}/{MAX_GAMES}</a>
        : !closed && <button type="button" className="linkish" onClick={open}>{t("Research this fight only")} · {priceText(1)} IMD</button>}
      <span className="fine">{t("Research closes")} · <time dateTime={deadline}>{timeFmt(deadline)}</time></span>
    </div>
  </article>;
}

export function GamesList({ limit, compact, renderBanner, onResearch, onAddEvent }: { onAddEvent?: (seed: AddEventSeed) => void; onResearch?: (coupon: Coupon) => void; limit?: number; compact?: boolean; renderBanner?: (sport: string) => ReactNode }) {
  const t = useT();
  const { data, err, retry } = useSchedule();
  const all = data?.events ?? null;
  const favs = useFavorites();
  // Existing league routes remain exact; the directory also opens categories without a scheduled feed.
  const fromHash = () => {
    const hash = browseSportsHash(typeof location !== "undefined" ? location.hash : "");
    if (hash === "#/sports") return "All";
    const m = /^#\/sports\/([^/]+)$/.exec(hash);
    try { return m ? decodeURIComponent(m[1]) : null; } catch { return "All"; }
  };
  const [sport, setSport] = useState(() => fromHash() ?? "All");
  useEffect(() => { const f = () => { const h = fromHash(); if (h) { setSport(h); setLeague("all"); setCountry("all"); setDay("any"); setQ(""); setHint(null); } }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const [country, setCountry] = useState("all");
  const [league, setLeague] = useState("all");
  const [day, setDay] = useState("any");
  const [q, setQ] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const category = findCategory(sport);
  const matchesSport = (g: Pick<Game, "league">, label = sport) => {
    if (label === "All" || label === "Favorites") return true;
    if (["NFL", "NBA", "MLB", "UFC"].includes(label)) return g.league.sport === label;
    const selected = findCategory(label);
    return selected ? gameInCategory(selected, g) : g.league.sport === label;
  };
  const requestHref = "#/request" + (category ? "?category=" + encodeURIComponent(category.id) : "");
  const s = useSlip();
  const previousPicks = useRef(s);
  useEffect(() => {
    const before = previousPicks.current;
    previousPicks.current = s;
    if (before.length === s.length + 1) {
      const removed = before.find(g => !s.some(item => item.key === g.key));
      if (removed) setHint(t("Removed {x}.", { x: removed.label }));
    }
  }, [s, t]);
  const picked = useMemo(() => new Set(s.map((g) => g.key)), [s]);
  // V16.3: filters adapt to the actual inventory: leagues and countries come from the loaded events of this sport.
  const inSport = (all ?? []).filter((g) => matchesSport(g));
  // Offer the promoter's listing independently of the schedule feed. A timed feed row takes precedence.
  const [upcoming, setUpcoming] = useState(() => Date.now() < Date.parse(featuredFight.start));
  useEffect(() => {
    if (!upcoming || compact) return;
    const timer = setTimeout(() => setUpcoming(false), Math.max(0, Date.parse(featuredFight.start) - Date.now()));
    return () => clearTimeout(timer);
  }, [upcoming, compact]);
  const fallback = !!onResearch && !compact && upcoming && (sport === "All" || category?.id === "boxing")
    && !inSport.some(g => !g.unconfirmed && sameFight(g));
  const inventory = fallback ? [...inSport.filter(g => !sameFight(g)), fightListing] : inSport;
  const leagues = [...new Set(inventory.map(g => g.league.name))].sort((a, b) => a.localeCompare(b));
  const countries = [...new Set(inventory.map((g) => g.country).filter((x): x is string => !!x))].sort();
  const showFight = fallback && (league === "all" || league === fightListing.league.name)
    && (country === "all" || country === fightListing.country) && inScheduleWindow(fightListing, day) && matches(fightListing, q);
  const filtered = league !== "all" || country !== "all" || day !== "any" || q !== "";
  const reset = () => { setLeague("all"); setCountry("all"); setDay("any"); setQ(""); };
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [sport, league, country, day, q]);
  const matchingGames = useMemo(() => {
    const base = (all ?? []).filter((g) => matchesSport(g) && (!fallback || !sameFight(g)) && (sport !== "Favorites" || g.competitors.some((c) => favs.includes(c.name)))
      && (league === "all" || g.league.name === league) && (country === "all" || g.country === country) && inScheduleWindow(g, day));
    return search(base, q).sort(compareScheduleDates);
  }, [all, sport, league, country, q, day, favs, fallback]);
  const shown = matchingGames.slice(0, limit ?? visibleCount);
  const sugg = useMemo(() => suggest(fallback ? [...(all ?? []), fightListing] : all ?? [], q), [all, q, fallback]);
  // Quick filters stay usable even during schedule gaps. Other categories are searchable in the directory.
  const sportKeys = useMemo(() => publicSportTabs(SPORTS, (all ?? []).map(g => g.league.sport), sport), [all, sport]);
  const counts = useMemo(() => Object.fromEntries(sportKeys.map((x) => [x, (all ?? []).filter((g) => matchesSport(g, x) && !g.unconfirmed && !tooSoon(g)).length])), [all, sportKeys]);
  // A failed, loading or empty feed must never remove the controls used to browse its sport.
  const tabs = sportKeys;
  const favCount = (all ?? []).filter((g) => g.competitors.some((c) => favs.includes(c.name))).length;
  // A league that did not answer is unknown, not empty: no zero count and no "no events" sentence is shown for it.
  // V16.1.2: an optional league whose every request failed is unreadable too (not "no events"); a sport or league view
  // that depends on one shows "Schedule unavailable" with its retry control.
  const failedNames = data?.failed ?? [];
  const downNames = [...failedNames, ...(data?.unavailable ?? [])];
  const sportDown = (x: string) => LEAGUES.some((l) => matchesSport({ league: l }, x) && downNames.includes(l.name));
  const viewDownNames = sport === "All" || sport === "Favorites" ? failedNames : league === "all" ? downNames.filter((n) => LEAGUES.some((l) => l.name === n && matchesSport({ league: l }))) : downNames.filter((n) => n === league);
  const viewDown = viewDownNames.length > 0;
  const incomplete = (data?.partialSports ?? []).filter(name => sport === "All" || sport === "Favorites" ||
    name === sport || findCategory(name)?.id === category?.id && !!category ||
    inSport.some(g => g.league.sport === name));
  const shortWindow = day === "fortnight" && LEAGUES.some(l => l.teams && l.sport !== "Cricket" &&
    !l.path.startsWith("se24/") && matchesSport({ league: l }) && (league === "all" || league === l.name));
  const viewPending = (data?.pending ?? []).some(name => sport === "All" || sport === "Favorites" || LEAGUES.some(l => l.name === name && matchesSport({ league: l }) && (league === "all" || league === name)));
  const showingRetained = shown.some(game => data?.retainedAt?.[game.key] !== undefined);
  const viewGaps = (data?.gaps ?? []).filter((x) => (sport === "All" || sport === "Favorites" ? false : league === "all" ? LEAGUES.some((l) => l.name === x.league && matchesSport({ league: l })) : x.league === league));
  const gapDay = (d: string) => dateFmt(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T12:00:00Z`);
  const unavailable = <span className="count num" title={t("Schedule unavailable")}>–<span className="sr">{t("Schedule unavailable")}</span></span>;
  const chooseSport = (next: string) => {
    setSport(next); reset(); setHint(null);
    const path = "#/sports" + (next === "All" ? "" : "/" + encodeURIComponent(next));
    if (location.hash !== path) location.hash = path;
  };
  const onPick = (g: Game) => {
    const r = toggle(g);
    setHint(r === "duplicate" ? t("This event is already in your selection.") : r === "full" ? t("You can select at most {n} events. Remove one to add this.", { n: MAX_GAMES }) : r === "too-soon" ? t("This event is past its research deadline for a selection of this size.") : r === "unconfirmed" ? t(g.mlbOnly ? "Listed by the MLB Stats API. Research opens when ESPN lists this game." : g.mlbHold ? "ESPN's start time does not match the MLB Stats API yet. Research opens when both sources agree." : g.dateOnly ? "Start time not published yet. Selection opens when the source confirms it." : "Field and tee times not published yet. Selection opens when ESPN publishes them.") : r === "added" ? t("Added {x}.", { x: g.label }) : t("Removed {x}.", { x: g.label }));
  };
  return (
    <>
    {/* The banner uses the same state as the event filter, including in-page chip selections. */}
    {renderBanner?.(sport)}
    <section aria-labelledby="games-h" className="games">
      <h2 id="games-h" className={compact ? "" : "sr"}>{t("Upcoming events")}</h2>
      {!compact && (
        <div className="filters">
          {onAddEvent && <SportFinder query={q} change={setQ} sport={sport} league={league} choose={chooseSport} suggestions={sugg} add={onAddEvent} />}
          <div className="chips" role="group" aria-label={t("Filter by sport")}>
            {[...new Set(["All", ...(sport === "All" ? [] : [sport]), ...(favs.length ? ["Favorites"] : []), ...tabs])].map((x) => (
              <button key={x} className="chip" aria-pressed={sport === x} onClick={() => chooseSport(x)}>
                {x !== "All" && x !== "Favorites" && <SportGlyph sport={x} />}
                {t(x === "MLB" ? "Baseball" : x)}
                {all && x !== "All" && ((x === "Favorites" ? favCount : counts[x]) > 0
                  ? <span className="count num">{x === "Favorites" ? favCount : counts[x]}</span>
                  : sportDown(x) ? unavailable : null)}
              </button>
            ))}
          </div>
          <div className="filter-row">
            {sport !== "Favorites" && leagues.length > 1 && <label className="field-inline"><span>{t("League")}</span>
              <select value={league} onChange={(e) => setLeague(e.target.value)}><option value="all">{t("All leagues")}</option>{leagues.map((l) => <option key={l} value={l}>{l}</option>)}</select></label>}
            {countries.length > 1 && <label className="field-inline"><span>{t("Country")}</span>
              <select value={country} onChange={(e) => setCountry(e.target.value)}><option value="all">{t("All countries")}</option>{countries.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>}
            <label className="field-inline"><span>{t("Date")}</span>
              <select value={day} onChange={(e) => setDay(e.target.value)}>{DAYS.map((d) => <option key={d.id} value={d.id}>{t(d.label)}</option>)}</select></label>
          </div>
        </div>
      )}
      {showFight && onResearch && <FightResearch review={onResearch} onPick={onPick} />}
      <p className="hint" role="status">{hint ?? t("Select 1–14 events across your favorite sports.")}</p>
      {!compact && filtered && <p className="reset-row"><button className="btn small ghost" onClick={reset}>{t("Reset filters")}</button> <span className="fine">{t("{n} events shown", { n: shown.length + Number(showFight) })}</span></p>}
      {!compact && <DeadlineBasis />}
      {!compact && sport === "MLB" && data && MLB_ENABLED && <MlbBoard listed={inSport.length} pending={data.pending.includes("MLB")} />}
      {(err || (data && viewDown)) && (
        <div className="load-fail" role="alert"><p className="err-text">{err || data!.failed.length === LEAGUES.filter((l) => !l.optional).length ? t("ESPN schedules could not be loaded.") : <>{t("Schedule unavailable")}: {viewDownNames.join(", ")}</>}</p>
          <button className="btn small ghost" onClick={retry}>{t("Retry schedules")}</button></div>
      )}
      {data && !viewDown && viewGaps.length > 0 && (
        <div className="note warn" role="status"><p>{t("Coverage gap: these days could not be read, so events on them may be missing.")} {[...new Set(viewGaps.map((x) => x.league))].map((l) => `${l}: ${viewGaps.filter((x) => x.league === l).map((x) => gapDay(x.day)).join(", ")}`).join("; ")}</p>
          <button className="btn small ghost" onClick={retry}>{t("Retry schedules")}</button></div>
      )}
      {incomplete.length > 0 && <div className="note warn" role="status">
        <p>{t("Partial schedule. Some events may be missing.")} {incomplete.map(name => t(name)).join(", ")}</p>
        {!viewDown && !viewGaps.length && <button className="btn small ghost" onClick={retry}>{t("Retry schedules")}</button>}
      </div>}
      {!compact && onAddEvent && (viewDown || incomplete.length > 0 || viewGaps.length > 0) && <button type="button" className="btn ghost small" onClick={() => onAddEvent({categoryId: category?.id, event: q.trim().slice(0,180)})}>{t("Add an event")}</button>}
      {shortWindow && <p className="fine" role="status">{t("Some leagues only provide the first 7 days in this view.")}</p>}
      {showingRetained && <p className="note warn" role="status">{t("Showing recently loaded fixtures while their schedule is unavailable. Old odds are hidden. Events are checked again before payment.")}</p>}
      {viewPending && <p className="fine" role="status">{t("Loading more schedules…")}</p>}
      {!all && !err && <ul className="grid" aria-hidden="true">{[0, 1, 2, 3].map((i) => <li key={i} className="game skeleton" />)}</ul>}
      {all && sport === "Favorites" && favs.length === 0 && <p className="muted pad">{t("No favorites yet. Tap the star beside a team or athlete in a matchup.")}</p>}
      {all && !showFight && shown.length === 0 && !viewDown && !viewPending && !incomplete.length && !viewGaps.length && !(sport === "Favorites" && favs.length === 0) && <div className="muted pad"><p>{category && !filtered ? t("No verified fixtures are listed here for {s} right now.", { s: category.name }) : t(q ? "No upcoming {s}events match that search." : "No upcoming {s}events in this window.", { s: sport === "All" ? "" : `${t(sport)} ` })}</p>{!compact && (onAddEvent ? <button className="btn ghost" onClick={() => onAddEvent({categoryId: (findCategory(q) ?? category)?.id, event: !findCategory(q) && !q.includes("://") ? q.trim().slice(0,180) : ""})}>{t("Add an event")}</button> : <a className="btn ghost" href={requestHref}>{t("Bring an event for research")}</a>)}</div>}
      <ul className="grid">
        {shown.flatMap((g, i) => {
          const dayKey = eventDay(g);
          const head = !compact && (!i || eventDay(shown[i - 1]) !== dayKey) ? <li key={`d-${dayKey}`} className="day"><h3>{cardDay(g)}</h3></li> : null;
          return [head, <li key={g.key}><GameCard g={g} on={picked.has(g.key)} onPick={onPick} onAddEvent={onAddEvent}
            manual={g.unconfirmed && g.league.sport === "Golf" ? s.find(row => row.research?.categoryId === "golf" && row.label === g.label && row.league.name === g.league.name && row.research.sourceUrl === golfSource(g)) : undefined} /></li>];
        })}
      </ul>
      {limit === undefined && shown.length < matchingGames.length && <button type="button" className="btn ghost" onClick={() => setVisibleCount(n => n + PAGE_SIZE)}>{t("Show more events")} ({shown.length}/{matchingGames.length})</button>}
    </section>
    </>
  );
}

/** The selection panel: what is selected, how many remain, the follow-up question and the one action. */
export function RemovePick({ g }: { g: Game }) {
  const t = useT();
  return <button type="button" className="remove-pick" aria-label={t("Remove {x}", { x: g.label })} onClick={event => {
    const button = event.currentTarget;
    const peers = Array.from(button.closest("ul")?.querySelectorAll<HTMLButtonElement>(".remove-pick") ?? []);
    const index = peers.indexOf(button);
    const next = index >= 0 ? peers[index + 1] ?? peers[index - 1] : undefined;
    removeKey(g.key);
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body && document.activeElement !== button) return;
      const card = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-game-key]")).find(b => b.dataset.gameKey === g.key && !b.disabled && b.getClientRects().length);
      const target = next?.isConnected ? next : card ?? document.querySelector<HTMLElement>("main");
      if (target?.tagName === "MAIN" && !target.hasAttribute("tabindex")) target.tabIndex = -1;
      target?.focus();
    });
  }}>
    <span aria-hidden="true">−</span> {t("Remove")}
  </button>;
}

export function Slip({ onCheckout }: { onCheckout: () => void }) {
  const gate = usePaidGate();
  const t = useT();
  const s = useSlip();
  const ok = liveSlip(s);
  const gone = excludedOf(s);
  const question = useQuestion();
  const [name, setName] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  // Delivery-risk acknowledgement: shown only while a risky event is selected; it resets when the risky set changes.
  const risky = riskyOf(ok);
  const riskKey = risky.map((g) => g.key).join("|");
  const [ack, setAck] = useState("");
  const acked = !risky.length || ack === riskKey;
  return (
    <div className="slip">
      <div className="slip-head"><h2>{t("Your selection")}</h2><span className="slip-count num">{t("{n} of {m}", { n: s.length, m: MAX_GAMES })}</span></div>
      <div className="meter" aria-hidden="true"><span style={{ width: `${(s.length / MAX_GAMES) * 100}%` }} /></div>
      {s.length === 0 ? <p className="muted">{t("Add 1 to {n} upcoming events from any sports. The Swarm chooses the markets and may recommend no pick.", { n: MAX_GAMES })}</p> : (
        <>
          <ul className="slip-list">{s.map((g) => (
            <li key={g.key} className={`slip-game${ok.includes(g) ? "" : " stale"}`}>
              <div className="slip-info"><span className="league">{g.league.name}</span><span className="block">{g.label}</span><span className="fine">{ok.includes(g) ? <>{timeFmt(g.start)} · <Countdown to={closesAt(g, ok.length)} start={g.start} risk={risky.includes(g)} /></> : Date.parse(g.start) <= Date.now() ? t("Closed") : t("Starts too soon, will be left out")}</span><InlineScore path={g.league.path} id={g.espnId} start={g.start} /></div>
              <RemovePick g={g} />
            </li>))}
          </ul>
          <div className="slip-tools"><span className="fine">{t("Saved automatically in this browser.")}</span><button className="linkish plain fine" onClick={clearSlip}>{t("Clear all")}</button></div>
          <label className="q-field"><span className="fine strong">{t("Follow-up question for the Swarm (optional)")}</span>
            <textarea rows={2} maxLength={QUESTION_MAX} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t("e.g. How much does the back-to-back schedule matter?")} /></label>
          {question.trim() && <p className="fine">{t("Included in the next analysis of this selection at the same tier price. Asking about a selection already researched starts a new analysis, priced by its number of events.")}</p>}
        </>
      )}
      <div className="price"><span>{t("One analysis")}</span><span className="total num">{priceText(ok.length)} IMD</span></div>
      <TierTable n={ok.length} compact />
      <p className="fine">{t("plus Ethereum gas")}</p>
      {gone.length > 0 && <p className="note err" role="status">{t("{n} events passed their research deadline and will be left out: {x}", { n: gone.length, x: gone.map((g) => g.label).join(", ") })}</p>}
      {ok.length > 0 && <p className="fine">{t("Estimated delivery about {m} min after payment", { m: leadFor(ok.length, getLatency()).estimatedDeliveryMin })}</p>}
      {risky.length > 0 && <div className="note warn" role="status"><p>{t("Delivery risk: the report may arrive close to the start of {x}.", { x: risky.map((g) => g.label).join(", ") })}</p>
        <label className="check"><input type="checkbox" checked={ack === riskKey} onChange={(e) => setAck(e.target.checked ? riskKey : "")} /> {t("I understand the report could arrive late for these events.")}</label></div>}
      <button className="btn primary block" disabled={ok.length === 0 || !acked} onClick={onCheckout}>{ok.length ? (!gate ? t("Preview checkout") : ok.length === 1 ? t("Research 1 event for {p} IMD", { p: priceText(1) }) : t("Research {n} events for {p} IMD", { n: ok.length, p: priceText(ok.length) })) : t("Add an event to continue")}</button>
      {s.length > 0 && (
        <form className="save-row" onSubmit={(e) => { e.preventDefault(); saveSelection(name.trim()); setName(""); setSavedMsg(t("Saved to My Research.")); }}>
          <label className="sr" htmlFor="save-name">{t("Name this selection")}</label>
          <input id="save-name" placeholder={t("Name this selection")} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <button className="btn ghost small" type="submit">{t("Save")}</button>
          <span className="fine" role="status">{savedMsg}</span>
        </form>
      )}
    </div>
  );
}
