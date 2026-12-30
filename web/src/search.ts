/**
 * V16 event search: accent-insensitive, alias-aware, de-duplicated, with autocomplete suggestions.
 * Searches country, sport, competition, team, player/fighter, date and bookmaker. Pure module (Node-testable).
 * The schedule itself still comes only from the free ESPN feeds in games.tsx; search never invents events.
 */
import { BOOKMAKERS, fold, sportFor } from "./sports";

/** The fields search reads from a schedule entry (a structural subset of games.tsx `Game`). */
export type Searchable = { country?: string;
  key: string; label: string; title: string; start: string; espnId?: string;
  league: { name: string; sport: string; path: string };
  competitors: { name: string }[]; odds?: { provider?: string }; venue?: string;
  /** V16.8 revision: a date-only fixture is dated by its published calendar date, not its placeholder instant. */
  dateOnly?: boolean; startDate?: string; mlb?: unknown;
};

/** Common nicknames and abbreviations → the official name fragment ESPN uses (all folded). */
export const ALIASES: Record<string, string[]> = {
  "man utd": ["manchester united"], "man united": ["manchester united"], "man city": ["manchester city"], spurs: ["tottenham", "san antonio spurs"],
  psg: ["paris saint-germain", "paris saint germain"], barca: ["barcelona"], "real": ["real madrid"], atleti: ["atletico madrid", "atletico de madrid"], bayern: ["bayern munich", "bayern munchen"],
  inter: ["internazionale", "inter milan"], juve: ["juventus"], gunners: ["arsenal"], reds: ["liverpool"], "wolves": ["wolverhampton"],
  habs: ["montreal canadiens"], leafs: ["toronto maple leafs"], preds: ["nashville predators"], bruins: ["boston bruins"], "nyr": ["new york rangers"], "vgk": ["vegas golden knights"],
  niners: ["san francisco 49ers"], "49ers": ["san francisco 49ers"], pats: ["new england patriots"], bucs: ["tampa bay buccaneers"], "g-men": ["new york giants"],
  lakers: ["los angeles lakers"], celtics: ["boston celtics"], dubs: ["golden state warriors"], sixers: ["philadelphia 76ers"], knicks: ["new york knicks"],
  bosox: ["boston red sox"], yanks: ["new york yankees"], dodgers: ["los angeles dodgers"],
  djoker: ["novak djokovic"], rafa: ["rafael nadal"], alcaraz: ["carlos alcaraz"], sinner: ["jannik sinner"],
  usa: ["united states", "usa"], uk: ["england", "scotland", "wales", "great britain"], holland: ["netherlands"],
};

/** Competition (ESPN path) → countries, so "Spain" finds LaLiga and "USA" finds MLS/NBA. */
const COUNTRY: [RegExp, string[]][] = [
  [/eng\.|premier/, ["england", "uk", "united kingdom"]], [/esp\./, ["spain", "espana"]], [/ger\./, ["germany", "deutschland"]], [/ita\./, ["italy", "italia"]],
  [/fra\./, ["france"]], [/usa\.|nba|nfl|nhl|mlb|ncaa|college|wnba/, ["usa", "united states", "canada"]], [/uefa/, ["europe"]], [/fifa|world/, ["international", "world"]],
  [/rugby/, ["international"]], [/racing\/f1|golf/, ["international", "world"]],
];
export const countriesOf = (path: string) => COUNTRY.filter(([re]) => re.test(path)).flatMap(([, c]) => c);
/**
 * V16.3 revision: the countries an event is findable by. The explicit country a provider gives (printed on the card and
 * used by the Country filter) comes first; the competition-path countries are the fallback for feeds without one.
 */
export const countriesOfGame = (g: { league: { path: string }; country?: string }) => [...new Set([...(g.country ? [fold(g.country)] : []), ...countriesOf(g.league.path)])];

/** Everything a game can be found by, folded. */
export function haystack(g: Searchable): string {
  const sport = sportFor(g.league.sport);
  const college = g.league.path === "football/college-football" ? "NCAAF"
    : g.league.path === "basketball/mens-college-basketball" ? "NCAAB NCAAM college basketball"
    : g.league.path === "basketball/womens-college-basketball" ? "NCAAB NCAAW college basketball" : "";
  return fold([g.label, g.title, g.league.name, g.league.sport, college, sport?.name ?? "", ...(sport?.aliases.slice(0, 4) ?? []), ...g.competitors.map((c) => c.name),
    g.odds?.provider ?? "", g.venue ?? "", ...countriesOfGame(g), g.start.slice(0, 10)].join(" | "));
}

/** Expands each folded query token into its alternatives (itself plus alias targets). */
export function expand(q: string): string[][] {
  const f = fold(q);
  if (!f) return [];
  // Localized relative-date phrases are joined before tokenizing ("aujourd'hui" folds to "aujourd hui"), so they reach
  // dateToken() as one token and select the same local day as "today".
  let rest = f.replace(/(^| )aujourd ?hui( |$)/g, "$1aujourdhui$2").replace(/(^| )pasado manana( |$)/g, "$1pasadomanana$2");
  // Multi-word aliases first ("man utd"), then single tokens.
  const groups: string[][] = [];
  for (const k of Object.keys(ALIASES).sort((a, b) => b.length - a.length)) {
    if (!k.includes(" ")) continue;
    const re = new RegExp(`(^| )${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`);
    if (re.test(rest)) { groups.push([k, ...ALIASES[k]]); rest = rest.replace(re, " ").trim(); }
  }
  for (const tok of rest.split(" ").filter(Boolean)) groups.push([tok, ...(ALIASES[tok] ?? [])]);
  return groups;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The day an event is listed under: the viewer's local start day, or a date-only fixture's published date. */
type ScheduleDate = Pick<Searchable, "start" | "dateOnly" | "startDate">;
export const eventDay = (g: ScheduleDate) => (g.dateOnly && g.startDate && /^\d{4}-\d{2}-\d{2}$/.test(g.startDate) ? g.startDate : dayKey(new Date(g.start)));
/** Calendar arithmetic follows local midnights across daylight-saving transitions. */
function localDayOffset(now: Date, offset: number) {
  const d = new Date(now);
  d.setDate(d.getDate() + offset);
  return dayKey(d);
}
export function inScheduleWindow(g: ScheduleDate, filter: string, now = new Date()) {
  if (filter === "any") return true;
  const day = eventDay(g), today = dayKey(now);
  if (filter === "today") return day === today;
  if (filter === "tomorrow") return day === localDayOffset(now, 1);
  return day >= today && day < localDayOffset(now, filter === "week" ? 7 : 14);
}
/** List each calendar day once, with confirmed times before date-only events. */
export function compareScheduleDates(a: ScheduleDate, b: ScheduleDate) {
  return eventDay(a).localeCompare(eventDay(b)) || Number(!!a.dateOnly) - Number(!!b.dateOnly)
    || Date.parse(a.start) - Date.parse(b.start);
}
/** "today", "tomorrow", "aujourd'hui", a yyyy-mm-dd date: matched against the event's local start day. */
function dateToken(tok: string, now: Date): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(tok)) return tok;
  if (["today", "hoy", "hoje", "oggi", "aujourdhui", "aujourd hui", "сегодня", "oggi", "วันนี้", "今日", "今天", "आज"].includes(tok)) return dayKey(now);
  if (["tomorrow", "manana", "amanha", "domani", "demain", "завтра", "明日", "明天", "कल"].includes(tok)) return localDayOffset(now, 1);
  return null;
}

/** True when every query group matches (AND across groups, OR within a group's aliases). */
export function matches(g: Searchable, q: string, now = new Date()): boolean {
  const groups = expand(q);
  if (!groups.length) return true;
  const h = haystack(g);
  const local = eventDay(g);
  return groups.every((alts) => alts.some((a) => { const d = dateToken(a, now); return d ? d === local : h.includes(a); }));
}

/** Removes the same event listed twice (same ESPN id and path, or same competition, participants and start). */
export function dedupe<T extends Searchable>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((g) => {
    const a = `${g.league.path}:${g.espnId ?? g.key}`;
    const b = `${g.league.sport}|${g.league.name}|${[...g.competitors.map((c) => fold(c.name))].sort().join("|")}@${new Date(g.start).toISOString().slice(0, 16)}`;
    // Separate tournaments often share a date placeholder while their fields are still empty.
    if (seen.has(a) || (g.competitors.length && seen.has(b))) return false;
    seen.add(a);
    if (g.competitors.length) seen.add(b);
    return true;
  });
}

export type Filters = { sport?: string; league?: string; country?: string; bookmaker?: string; day?: string };
export function search<T extends Searchable>(list: T[], q: string, f: Filters = {}, now = new Date()): T[] {
  const country = f.country ? fold(f.country) : "";
  const book = f.bookmaker ? fold(f.bookmaker) : "";
  return dedupe(list).filter((g) => (!f.sport || f.sport === "All" || g.league.sport === f.sport)
    && (!f.league || f.league === "all" || g.league.name === f.league)
    && (!country || countriesOfGame(g).includes(country))
    && (!book || fold(g.odds?.provider ?? "").includes(book))
    && (!f.day || eventDay(g) === f.day)
    && matches(g, q, now));
}

export type Suggestion = { kind: "team" | "competition" | "sport" | "country" | "bookmaker" | "alias"; label: string; value: string };
/** Up to `max` autocomplete suggestions for a partial query, drawn only from events actually listed (plus known bookmakers). */
export function suggest(list: Searchable[], q: string, max = 8): Suggestion[] {
  const f = fold(q);
  if (f.length < 2) return [];
  const out = new Map<string, Suggestion>();
  const add = (s: Suggestion) => { const k = `${s.kind}:${fold(s.label)}`; if (!out.has(k)) out.set(k, s); };
  const starts = (x: string) => fold(x).split(" ").some((w, i, ws) => ws.slice(i).join(" ").startsWith(f)) || fold(x).startsWith(f);
  for (const [k, v] of Object.entries(ALIASES)) if (k.startsWith(f)) for (const name of v) if (list.some((g) => g.competitors.some((c) => fold(c.name).includes(name)))) add({ kind: "alias", label: `${k} → ${name}`, value: name });
  for (const g of list) {
    for (const c of g.competitors) if (starts(c.name)) add({ kind: "team", label: c.name, value: c.name });
    if (starts(g.league.name)) add({ kind: "competition", label: g.league.name, value: g.league.name });
    const s = sportFor(g.league.sport);
    if (s && (starts(s.name) || s.aliases.some((a) => a.startsWith(f)))) add({ kind: "sport", label: s.name, value: s.name });
    for (const c of countriesOfGame(g)) if (c.startsWith(f)) add({ kind: "country", label: g.country && fold(g.country) === c ? g.country : c[0].toUpperCase() + c.slice(1), value: c });
  }
  for (const b of BOOKMAKERS) if (fold(b).startsWith(f)) add({ kind: "bookmaker", label: b, value: b });
  const rank = { team: 0, alias: 1, competition: 2, sport: 3, country: 4, bookmaker: 5 } as const;
  return [...out.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || a.label.localeCompare(b.label)).slice(0, max);
}
