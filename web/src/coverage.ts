/**
 * V16.2: per-sport schedule and odds coverage, stated honestly. Pure data (no network) so Node tests it directly and
 * docs/FREE_API_SETUP.md is written from the same facts.
 *
 * Three kinds of feed:
 *   - "espn":   ESPN's public scoreboard JSON, read by the browser without a key (unofficial, undocumented; ESPN's
 *               terms grant no commercial licence, so the site links ESPN as the source and stores nothing of it).
 *   - "worker": a free keyed or rate-limited API the settlement Worker syncs on its cron into the shared D1 cache
 *               (GET /schedule). The key lives only in a Cloudflare secret; the browser never sees it.
 *   - "none":   no permitted free feed was found; the sport stays research-only (the Swarm can still research a
 *               named event, but the site never invents a fixture to select).
 *
 * `observed` is what this round actually measured from this machine (date, count), never an estimate.
 */
import { SPORTS20, type SportId } from "./sports";

export type FeedKind = "calendar" | "espn" | "worker" | "none";
export type Provider = {
  id: "sportsevents24" | "espn" | "thesportsdb" | "pandascore" | "openf1" | "theoddsapi";
  name: string;
  signup: string | null;
  /** Free quota as published by the provider when this was written (re-check at signup). */
  quota: string;
  /** Cloudflare Worker secret that activates it; null when no key is needed. */
  secret: string | null;
  /** Commercial-use position, as far as the provider's public terms say. */
  rights: string;
};

export const PROVIDERS: Record<Provider["id"], Provider> = {
  sportsevents24: { id: "sportsevents24", name: "SportsEvents24", signup: null, secret: null, quota: "Open beta: 500 returned records per month and 100 requests per day per IP", rights: "Public fixture API. Coverage depends on the provider’s published calendar and remaining free allowance." },
  espn: { id: "espn", name: "ESPN public scoreboard", signup: null, quota: "no published quota; unofficial endpoint", secret: null,
    rights: "Unofficial and undocumented. ESPN's terms grant no commercial data licence: the site reads it live in the visitor's browser, credits ESPN and stores nothing. Replace before relying on it commercially." },
  thesportsdb: { id: "thesportsdb", name: "TheSportsDB", signup: "https://www.thesportsdb.com/pricing", quota: "free test key \"123\": 30 requests per minute and short result lists (about 3 events per sport per day were returned)", secret: "THESPORTSDB_KEY",
    rights: "Free key is for testing and small projects; TheSportsDB asks commercial sites to use a supporter key. Confirm before launch on imdpicks.com." },
  pandascore: { id: "pandascore", name: "PandaScore (fixtures plan)", signup: "https://app.pandascore.co/signup", quota: "free fixtures plan: 1,000 requests per hour", secret: "PANDASCORE_TOKEN",
    rights: "Free plan covers fixtures and results for CS2, LoL, Dota 2, Valorant; read PandaScore's terms for commercial display." },
  openf1: { id: "openf1", name: "OpenF1", signup: null, quota: "free, no key; historical and session data", secret: null,
    rights: "Open data, non-commercial community project; not affiliated with Formula 1. Used only as a fallback list of sessions." },
  theoddsapi: { id: "theoddsapi", name: "The Odds API", signup: "https://the-odds-api.com/#get-access", quota: "free plan: 500 credits per month (one region × one market = 1 credit per sport request)", secret: "ODDS_API_KEY",
    rights: "Free plan allowed for personal and commercial projects per its pricing page. Covers Pinnacle, DraftKings, FanDuel, BetMGM, Betway and others by region; bet365, Stake and BET99 are not offered by this API." },
};

export type SportCoverage = { sport: SportId; feed: FeedKind; provider: Provider["id"] | null; note: string; observed?: string };

const EXISTING_COVERAGE: readonly SportCoverage[] = [
  { sport: "football", feed: "espn", provider: "espn", note: "Premier League, EFL Championship, Scottish Premiership, Belgian Pro League, Primeira Liga, LaLiga, Bundesliga, Serie A, Ligue 1, MLS, Champions League, Europa League and World Cup fixtures when published" },
  { sport: "basketball", feed: "espn", provider: "espn", note: "NBA and selected NCAA men’s and women’s games" },
  { sport: "tennis", feed: "espn", provider: "espn", note: "ATP and WTA tournaments (matches appear when draws are published)" },
  { sport: "cricket", feed: "espn", provider: "espn", note: "Big Bash League and IPL fixtures in the next 14 days, from the published playing calendar." },
  { sport: "american-football", feed: "espn", provider: "espn", note: "NFL and selected NCAA college football games" },
  { sport: "baseball", feed: "espn", provider: "espn", note: "MLB from the MLB Stats API (statsapi.mlb.com; in the off-season it lists the next scheduled games), joined to ESPN for research, odds and form. ESPN-only when the Stats API cannot be read" },
  { sport: "hockey", feed: "espn", provider: "espn", note: "NHL from ESPN; KHL through TheSportsDB's limited daily calendar over the next 14 days, with a fresh exact-event check before payment." },
  { sport: "mma", feed: "espn", provider: "espn", note: "UFC cards, bout by bout" },
  { sport: "boxing", feed: "worker", provider: "thesportsdb", note: "World title bouts from OpenBoxing and fixtures from TheSportsDB. A published card opening can set the research deadline. Other date-only bouts open when a time is confirmed." },
  { sport: "motorsports", feed: "espn", provider: "espn", note: "Formula 1 race weekends (multi-participant field events)" },
  { sport: "esports", feed: "worker", provider: "pandascore", note: "CS2, LoL, Dota 2, Valorant matches once PANDASCORE_TOKEN is set", observed: "not measured: needs the free token" },
  { sport: "rugby", feed: "espn", provider: "espn", note: "Six Nations (seasonal; empty outside the tournament window)" },
  { sport: "volleyball", feed: "espn", provider: "espn", note: "NCAA women's volleyball" },
  { sport: "golf", feed: "espn", provider: "espn", note: "PGA Tour, LPGA, DP World Tour, PGA Tour Champions and Korn Ferry Tour over the next 60 days. Selection requires a published field and confirmed start." },
  { sport: "handball", feed: "worker", provider: "thesportsdb", note: "EHF European League, Handball-Bundesliga and others", observed: "3 events per queried day on 1, 3 and 6 Dec 2026 (free key caps the list)" },
  { sport: "horse-racing", feed: "none", provider: null, note: "Add a race using the official racecard and the scheduled start." },
  { sport: "table-tennis", feed: "worker", provider: "thesportsdb", note: "TheSportsDB table tennis events through the Worker", observed: "0 events returned for 1, 3 and 6 Dec 2026" },
  { sport: "badminton", feed: "worker", provider: "thesportsdb", note: "BWF World Tour events", observed: "1 event (BWF Guwahati Masters) on 1 Dec 2026; 0 on 3 and 6 Dec" },
  { sport: "darts", feed: "worker", provider: "thesportsdb", note: "PDC and WDF events", observed: "0 events returned for 1, 3 and 6 Dec 2026 (the PDC World Championship starts mid-December)" },
  { sport: "floorball", feed: "calendar", provider: "sportsevents24", note: "Selected Finnish F-liiga men’s and women’s fixtures." },
  { sport: "water-polo", feed: "calendar", provider: "sportsevents24", note: "Selected Italian Serie A2 North fixtures." },
  { sport: "snooker", feed: "worker", provider: "thesportsdb", note: "World Snooker Tour and Q Tour", observed: "1–3 events per queried day on 1, 3 and 6 Dec 2026 (UK Championship, Q Tour)" },
];

/** A research category adds no provider, credentials or automatic calendar coverage. */
export const COVERAGE: readonly SportCoverage[] = Object.freeze([
  ...EXISTING_COVERAGE,
  ...SPORTS20.filter(s => !EXISTING_COVERAGE.some(c => c.sport === s.id)).map((s): SportCoverage => ({
    sport: s.id, feed: "none", provider: null,
    note: s.id === "simulated-sports"
      ? "No verified simulation feed or calibrated performance record. Named-event research must report insufficient evidence without numerical predictions unless independently validated records exist."
      : s.id === "specials"
        ? "No automatic special-markets feed. Named-event research requires the exact question, deadline and authoritative resolution source."
        : "Add the event name, start time and a public source for independent verification.",
  })),
]);

export const coverageOf = (id: SportId) => COVERAGE.find((c) => c.sport === id);

/** The state one sport's schedule is in, as the Sports page and the Worker report it. Never conflated. */
export type FeedState = "events" | "empty" | "partial" | "failed" | "not-activated" | "unsupported";
export function feedState(c: SportCoverage, r: { configured: boolean; ok?: boolean; partial?: boolean; count?: number }): FeedState {
  if (c.feed === "none") return "unsupported";
  if (c.feed === "worker" && !r.configured) return "not-activated";
  if (r.ok === false) return "failed";
  // V16.2.1: some UTC days answered and others failed: the listed events are real, the coverage is incomplete.
  if (r.partial) return "partial";
  return (r.count ?? 0) > 0 ? "events" : "empty";
}
export const FEED_STATE_TEXT: Record<FeedState, string> = {
  events: "Events available",
  empty: "Feed answered: no events in the next 14 days",
  partial: "Partial: some days failed to load, retrying automatically",
  failed: "Feed failed: retrying automatically",
  "not-activated": "Free feed not activated yet",
  unsupported: "Add your event for analysis",
};
