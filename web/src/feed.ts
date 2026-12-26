export const SPORTS_SCOREBOARD_URL = "https://imd-picks-sports.shytoshisotama.workers.dev/scoreboard";
/** Direct source for independent checkout reads, live scores, MLB joins and the browsing fallback. */
export const espnScoreboardUrl = (path: string, day: string) =>
  `https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard?${new URLSearchParams({ dates: day, limit: "500" })}`;
/**
 * V16.1.2: the ESPN scoreboard adapter, kept free of React so Node tests can run it.
 * - Odds are grouped per bookmaker and per snapshot (close / open / current). A no-vig split and margin are only
 *   derived from one snapshot of one bookmaker that prices every outcome; mixed sides are shown raw and unsplit.
 * - Field events (golf, racing) without a published field are kept with `unconfirmed` and cannot be purchased.
 * - A day-by-day league keeps the status of every day it read: failed days are coverage gaps, never empty days.
 */
import { cleanLabel } from "./engine/labels";

export type League = { id: number; sport: string; name: string; path: string; teams: boolean; field?: boolean; optional?: boolean; requireTime?: boolean };
export type Competitor = { name: string; logo?: string; record?: string; side?: "home" | "away" };
/** One bookmaker snapshot as the feed published it. American prices; absent sides stay absent. */
export type Quote = { provider: string; snapshot: "close" | "open" | "current"; home?: number; away?: number; draw?: number; complete: boolean };
/** `home`/`away`/`draw` are copied from `basis` only: one coherent, complete snapshot (or none). */
export type Odds = { provider: string; details?: string; overUnder?: number; home?: number; away?: number; draw?: number;
  quotes?: Quote[]; basis?: { provider: string; snapshot: Quote["snapshot"] }; readAt?: string; draws?: boolean };
/** Customer-supplied research subject. These details are not a verified fixture or bookmaker feed. */
export type ResearchRequestData = {
  categoryId: string; categoryName: string; categoryKind: "sport" | "esport" | "simulation" | "special";
  sourceUrl: string; market: string; period: string; selection: string;
  line?: number; unit?: string; settlement?: string; decimalOdds?: number; observedAt?: string;
};
export type Game = { key: string; league: League; label: string; title: string; start: string; competitors: Competitor[]; venue?: string; odds?: Odds; espnId: string;
  /** Only the explicit unlisted-event research checkout may accept this attributed customer input. */
  research?: ResearchRequestData;
  /** Field event whose entrants or tee times ESPN has not published yet: listed, never purchasable. */
  unconfirmed?: boolean;
  /** V16.3: Worker-fed rows (TheSportsDB, OpenBoxing, Big Balls Data, The Odds API, SportStatsAPI). */
  country?: string; dateOnly?: boolean; cardSource?: string; source?: string;
  /** V16.3 revision: the source calendar date of a date-only fixture (YYYY-MM-DD), shown unchanged. */
  startDate?: string;
  /** V16.8: the MLB Stats API game behind an MLB row (statistics panel). `mlbOnly`: not on ESPN yet, listed but not selectable. */
  mlb?: import("./mlb").MlbRef; mlbOnly?: boolean;
  /** V16.8 revision: joined to ESPN, but ESPN's time is a placeholder or differs from MLB's confirmed start: View only. */
  mlbHold?: boolean };
export type DayGap = { league: string; day: string; status: number | string };

const num = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/^EVEN$/i, "100")); return Number.isFinite(n) && n !== 0 ? n : undefined; };
type Side = { close?: { odds?: string | number }; open?: { odds?: string | number }; current?: { odds?: string | number } };
type RawOdds = { provider?: { displayName?: string; name?: string }; details?: string; overUnder?: number; drawOdds?: { moneyLine?: number };
  homeTeamOdds?: { moneyLine?: number }; awayTeamOdds?: { moneyLine?: number };
  moneyline?: { home?: Side; away?: Side; draw?: Side } };
type RawComp = { timeValid?: boolean; neutralSite?: boolean; type?: { abbreviation?: string; text?: string }; id?: string; date?: string; startDate?: string; venue?: { fullName?: string; address?: { city?: string; state?: string; country?: string } }; odds?: (RawOdds | null)[] | null; status?: { type?: { state?: string } };
  competitors?: { homeAway?: string; records?: { summary?: string }[]; team?: { displayName?: string; logo?: string }; athlete?: { displayName?: string; fullName?: string; flag?: { href?: string } } }[] };
type Raw = { id?: string; name?: string; date?: string; competitions?: RawComp[]; groupings?: { competitions?: RawComp[] }[]; status?: { type?: { state?: string } } };

/** Every snapshot of one provider. "current" is the flat homeTeamOdds/awayTeamOdds pair ESPN prints beside the line. */
export function quotesOf(r: RawOdds, draws: boolean): Quote[] {
  const provider = r.provider?.displayName ?? r.provider?.name ?? "Bookmaker";
  const out: Quote[] = [];
  const mk = (snapshot: Quote["snapshot"], home?: number, away?: number, draw?: number) => {
    if (home === undefined && away === undefined && draw === undefined) return;
    out.push({ provider, snapshot, home, away, draw, complete: home !== undefined && away !== undefined && (!draws || draw !== undefined) });
  };
  const m = r.moneyline;
  mk("close", num(m?.home?.close?.odds), num(m?.away?.close?.odds), num(m?.draw?.close?.odds));
  mk("open", num(m?.home?.open?.odds), num(m?.away?.open?.odds), num(m?.draw?.open?.odds));
  mk("current", num(r.homeTeamOdds?.moneyLine), num(r.awayTeamOdds?.moneyLine), num(r.drawOdds?.moneyLine));
  return out;
}

export function parseOdds(list: (RawOdds | null | undefined)[] | null | undefined, draws: boolean, readAt?: string): Odds | undefined {
  // ESPN publishes future fixtures with odds: [null] before a bookmaker opens a market.
  // Missing odds must never invalidate the fixture or invent a price.
  if (!Array.isArray(list)) return undefined;
  const rows = list.filter((row): row is RawOdds => !!row && typeof row === "object" && !Array.isArray(row));
  if (!rows.length) return undefined;
  const quotes = rows.flatMap((r) => quotesOf(r, draws));
  const first = rows[0];
  const basis = quotes.find((q) => q.complete);
  const o: Odds = { provider: basis?.provider ?? first.provider?.displayName ?? first.provider?.name ?? "Bookmaker", details: first.details, overUnder: first.overUnder,
    home: basis?.home, away: basis?.away, draw: basis?.draw, quotes, basis: basis ? { provider: basis.provider, snapshot: basis.snapshot } : undefined, readAt, draws };
  return o.details || quotes.length ? o : undefined;
}

export function parse(json: { events?: Raw[] }, lg: League, readAt?: string): Game[] {
  const out: Game[] = [];
  for (const ev of json.events ?? []) {
    const listed = [...(ev.competitions ?? []), ...(ev.groupings ?? []).flatMap((g) => g.competitions ?? [])];
    // A field event announced before ESPN attaches a competition still has its own id and date.
    const comps0: RawComp[] = listed.length ? listed : lg.field && ev.id && ev.date ? [{ id: ev.id, date: ev.date }] : [];
    for (const c of comps0) {
      const state = c.status?.type?.state ?? ev.status?.type?.state ?? "pre";
      if (state !== "pre") continue;
      let comps = (c.competitors ?? []).map((x) => ({
        name: x.team?.displayName ?? x.athlete?.displayName ?? x.athlete?.fullName ?? "TBD", logo: x.team?.logo ?? x.athlete?.flag?.href,
        record: x.records?.[0]?.summary, side: x.homeAway === "home" ? "home" as const : x.homeAway === "away" ? "away" as const : undefined,
      }));
      let unconfirmed = false;
      if (lg.field) {
        comps = comps.filter((x) => x.name !== "TBD").slice(0, 12);
        if (comps.length < 2) { comps = []; unconfirmed = true; }
      } else if (comps.length < 2 || comps.some((x) => x.name === "TBD")) continue;
      const start = c.date ?? c.startDate ?? ev.date;
      if (!start || !ev.id || !Number.isFinite(Date.parse(start))) continue;
      const cricket = lg.sport === "Cricket";
      const golf = lg.path.startsWith("golf/");
      // Golf commonly reports midnight Eastern as a placeholder. A field alone does not confirm a tee time.
      const needsTime = golf || lg.requireTime;
      if (needsTime && (!/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(start)
          || new Date(start.slice(0, 10)).toISOString().slice(0, 10) !== start.slice(0, 10))) continue;
      const dateOnly = cricket ? c.timeValid !== true
        : needsTime && (c.timeValid !== true || !/T\d\d:\d\d.*(?:Z|[+-]\d\d:\d\d)$/.test(start));
      if (lg.teams) comps = [...comps].sort((a) => (a.side === "away" ? -1 : 1));
      out.push({
        key: `${lg.id}:${ev.id}:${c.id ?? ev.id}`, espnId: String(c.id ?? ev.id), league: lg, title: lg.teams ? lg.name : String(ev.name ?? lg.name),
        label: lg.field ? cleanLabel(`${ev.name ?? lg.name}${c.type?.text ? ` · ${c.type.text}` : ""}`) : cleanLabel(lg.teams && !cricket ? `${comps[0].name} at ${comps[1].name}` : `${comps[0].name} vs ${comps[1].name}`),
        start: String(start), competitors: comps, venue: c.venue?.fullName, ...(countryOf(c.venue, lg.path) ? { country: countryOf(c.venue, lg.path) } : {}), odds: parseOdds(c.odds, lg.path.startsWith("soccer/"), readAt),
        ...(unconfirmed || dateOnly ? { unconfirmed: true } : {}),
        ...(dateOnly ? { dateOnly: true, startDate: String(start).slice(0, 10) } : {}),
      });
    }
  }
  return out;
}

/**
 * V16.4 revision: the country of an ESPN fixture, for the Country filter and search. Order of trust:
 * 1. the venue's explicit `address.country` (UFC, NBA, NHL, soccer venues),
 * 2. a venue name written "City, Country" (ESPN tennis tournaments) whose last part is a known country name,
 * 3. the competition's own country for single-country domestic leagues (eng.1 → England, esp.1 → Spain …).
 * Anything else stays empty: no guessing from team names. Country names are normalised to one spelling.
 */
const COUNTRY_ALIASES: Record<string, string> = { "usa": "USA", "us": "USA", "united states": "USA", "united states of america": "USA", "u.s.a.": "USA",
  "uk": "United Kingdom", "great britain": "United Kingdom", "united kingdom": "United Kingdom", "england": "England", "scotland": "Scotland", "wales": "Wales",
  "uae": "United Arab Emirates", "united arab emirates": "United Arab Emirates", "ksa": "Saudi Arabia", "saudi arabia": "Saudi Arabia", "korea": "South Korea", "south korea": "South Korea", "republic of korea": "South Korea" };
export const KNOWN_COUNTRIES = ["Argentina", "Australia", "Austria", "Belgium", "Brazil", "Bulgaria", "Canada", "Chile", "China", "Colombia", "Croatia", "Czech Republic", "Czechia", "Denmark",
  "Egypt", "England", "Finland", "France", "Germany", "Greece", "Hong Kong", "Hungary", "India", "Indonesia", "Ireland", "Israel", "Italy", "Japan", "Kazakhstan", "Mexico", "Monaco", "Morocco",
  "Netherlands", "New Zealand", "Norway", "Peru", "Poland", "Portugal", "Qatar", "Romania", "Saudi Arabia", "Scotland", "Serbia", "Singapore", "Slovakia", "Slovenia", "South Africa", "South Korea",
  "Spain", "Sweden", "Switzerland", "Thailand", "Tunisia", "Turkey", "Türkiye", "USA", "Ukraine", "United Arab Emirates", "United Kingdom", "Uruguay", "Wales"];
const KNOWN = new Map(KNOWN_COUNTRIES.map((c) => [c.toLowerCase(), c]));
export const normCountry = (raw?: string): string | undefined => {
  const k = (raw ?? "").trim().toLowerCase();
  if (!k) return undefined;
  return COUNTRY_ALIASES[k] ?? KNOWN.get(k) ?? raw!.trim();
};
const DOMESTIC: [RegExp, string][] = [[/^soccer\/eng\./, "England"], [/^soccer\/esp\./, "Spain"], [/^soccer\/ger\./, "Germany"], [/^soccer\/ita\./, "Italy"], [/^soccer\/fra\./, "France"],
  [/^soccer\/ned\./, "Netherlands"], [/^soccer\/por\./, "Portugal"], [/^soccer\/sco\./, "Scotland"], [/^soccer\/bel\./, "Belgium"], [/^soccer\/mex\./, "Mexico"], [/^soccer\/bra\./, "Brazil"], [/^soccer\/arg\./, "Argentina"]];
export function countryOf(venue: RawComp["venue"] | undefined, path: string): string | undefined {
  const explicit = normCountry(venue?.address?.country);
  if (explicit) return explicit;
  const tail = venue?.fullName?.split(",").map((x) => x.trim()).filter(Boolean);
  if (tail && tail.length >= 2) { const c = tail[tail.length - 1].toLowerCase(); const hit = COUNTRY_ALIASES[c] ?? KNOWN.get(c); if (hit) return hit; }
  return DOMESTIC.find(([re]) => re.test(path))?.[1];
}

/** UTC day key, as ESPN's `dates=` parameter reads it. */
export const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
/** A cricket scoreboard lists its playing dates. Query only those within the next fortnight,
 * plus saved fixtures (which may have moved). Missing calendars fall back to daily reads. */
export function cricketDates(days: string[], calendar: unknown, saved: string[]) {
  const dates = Array.isArray(calendar) ? calendar.filter((v): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)).map(v => v.slice(0, 10).replaceAll("-", "")) : [];
  const wanted = new Set([...dates, ...saved, days[0]]);
  return dates.length ? days.filter(day => wanted.has(day)) : days;
}

/** Selected events whose league could not be read for the event's own UTC day (or at all). */
export function feedGapsFor<T extends { start: string; league: { name: string } }>(sel: T[], gaps: DayGap[], down: string[]) {
  return [...new Set(sel.filter((g) => down.includes(g.league.name) || gaps.some((x) => x.league === g.league.name && x.day === ymd(new Date(g.start)))).map((g) => g.league.name))];
}
