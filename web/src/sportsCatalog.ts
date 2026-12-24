/** Public category directory, not a promise of live-feed or market coverage. Sources: docs/STAKE_SPORTS_COVERAGE.md. */
import { fold, sportFor, type SportId } from "./sports";

export type SportsCategory = {
  id: string;
  name: string;
  group: "Sports" | "Esports" | "Racing" | "Specials";
  sportId: SportId;
  aliases: string[];
  stakeUrl?: string;
  kind?: "sport" | "esport" | "simulation" | "special";
  scheduleLabels?: string[];
  /** A league filter is narrower than its underlying sport protocol. */
  league?: string;
};

const entry = (id: string, name: string, group: SportsCategory["group"], sportId: SportId, path?: string, aliases: string[] = [], extra: Partial<SportsCategory> = {}): SportsCategory => ({
  id, name, group, sportId, aliases, kind: group === "Esports" ? "esport" : group === "Specials" ? "special" : "sport",
  ...(path ? { stakeUrl: "https://stake.com/sports/" + path } : {}), ...extra,
});

/** Canonical IDs are stable; legacy display labels are aliases. Empty schedules remain empty. */
export const SPORTS_CATALOG: readonly SportsCategory[] = Object.freeze([
  entry("football", "Football", "Sports", "football", "soccer", ["soccer", "futbol", "futebol", "EFL Championship", "English League Championship", "Scottish Premiership", "Belgian Pro League", "Primeira Liga", "Portuguese Primeira Liga"]),
  entry("basketball", "Basketball", "Sports", "basketball", "basketball", ["NBA", "WNBA", "NCAAB", "basket", "college basketball", "NCAA basketball", "NCAA Men's Basketball", "NCAA Women's Basketball", "NCAAW", "basket-ball"]),
  entry("tennis", "Tennis", "Sports", "tennis", "tennis", ["ATP", "WTA", "tenis"]),
  entry("cricket", "Cricket", "Sports", "cricket", "cricket", ["IPL", "T20", "ODI"]),
  entry("american-football", "American football", "Sports", "american-football", "american-football", ["NFL", "NCAAF", "gridiron", "football américain", "college football", "NCAA football", "NCAA College Football"]),
  entry("baseball", "Baseball", "Sports", "baseball", "baseball", ["MLB", "NPB", "KBO"]),
  entry("ice-hockey", "Ice hockey", "Sports", "hockey", "ice-hockey", ["hockey"]),
  entry("nhl", "NHL", "Sports", "hockey", "ice-hockey/usa/nhl", ["National Hockey League", "NHL preseason"], { league: "NHL", scheduleLabels: ["NHL"] }),
  entry("khl", "KHL", "Sports", "hockey", "ice-hockey/russia/khl", ["Kontinental Hockey League", "Континентальная хоккейная лига", "КХЛ"], { league: "KHL", scheduleLabels: ["KHL"] }),
  entry("mma", "MMA", "Sports", "mma", "mma", ["UFC", "mixed martial arts", "PFL", "ONE Championship"]),
  entry("boxing", "Boxing", "Sports", "boxing", "boxing", ["boxe", "boxeo"]),
  entry("motorsports", "Motorsports", "Sports", "motorsports", undefined, ["motor sports", "motorsport"]),
  entry("formula-1", "Formula 1", "Sports", "motorsports", "formula-1", ["F1", "formula one", "formula1"]),
  entry("motorcycle-racing", "Motorcycle racing", "Sports", "motorsports", "motorcycle-racing", ["MotoGP", "moto-gp", "motorbike racing"]),
  entry("stock-car-racing", "Stock car racing", "Sports", "motorsports", "stock-car-racing", ["NASCAR", "stock cars", "NASCAR Cup Series", "nascar-premier"]),
  entry("rugby", "Rugby", "Sports", "rugby", "rugby", ["rugby union", "rugby league", "NRL"]),
  entry("rugby-sevens", "Rugby sevens", "Sports", "rugby-sevens", "rugby/rugby-union-sevens/world-rugby-sevens-world-series", ["rugby union sevens", "rugby 7s"]),
  entry("volleyball", "Volleyball", "Sports", "volleyball", "volleyball", ["indoor volleyball", "volley"]),
  entry("golf", "Golf", "Sports", "golf", "golf", ["PGA", "PGA Tour", "LPGA", "LPGA Tour", "DP World Tour", "European Tour", "PGA Tour Champions", "Champions Tour", "Korn Ferry Tour", "LIV Golf", "Ryder Cup", "The Masters", "golf professionnel"]),
  entry("handball", "Handball", "Sports", "handball", "handball", ["EHF", "balonmano"]),
  entry("table-tennis", "Table tennis", "Sports", "table-tennis", "table-tennis", ["ping pong", "tabletennis", "WTT"]),
  entry("badminton", "Badminton", "Sports", "badminton", "badminton", ["BWF"]),
  entry("darts", "Darts", "Sports", "darts", "darts", ["PDC"]),
  entry("snooker", "Snooker", "Sports", "snooker", "snooker", ["WST"]),
  entry("floorball", "Floorball", "Sports", "floorball", "floorball", ["salibandy", "innebandy", "F-liiga"]),
  entry("water-polo", "Water polo", "Sports", "water-polo", "waterpolo", ["waterpolo", "pallanuoto"]),
  entry("alpine-skiing", "Alpine skiing", "Sports", "alpine-skiing", "alpine-skiing", ["slalom", "downhill", "super G"]),
  entry("athletics", "Athletics", "Sports", "athletics", "athletics/international", ["track and field", "marathon", "Diamond League"]),
  entry("aussie-rules", "Aussie rules", "Sports", "aussie-rules", "aussie-rules", ["Australian rules", "Australian football", "AFL", "AFLW"]),
  entry("bandy", "Bandy", "Sports", "bandy", "bandy"),
  entry("beach-soccer", "Beach soccer", "Sports", "beach-soccer", "beach-soccer", ["beach football"]),
  entry("beach-volleyball", "Beach volleyball", "Sports", "beach-volleyball", "beach-volley", ["beach volley"]),
  entry("biathlon", "Biathlon", "Sports", "biathlon", "biathlon"),
  entry("bowls", "Bowls", "Sports", "bowls", "bowls", ["lawn bowls", "indoor bowls"]),
  entry("cross-country", "Cross-country skiing", "Sports", "cross-country", "cross-country", ["cross-country", "cross country", "cross country skiing", "Nordic skiing"]),
  entry("cycling", "Cycling", "Sports", "cycling", "cycling", ["road cycling", "track cycling"]),
  entry("field-hockey", "Field hockey", "Sports", "field-hockey", "field-hockey", ["hockey on grass"]),
  entry("futsal", "Futsal", "Sports", "futsal", "futsal", ["indoor football"]),
  entry("gaelic-football", "Gaelic football", "Sports", "gaelic-football", "gaelic-football", ["GAA football"]),
  entry("gaelic-hurling", "Gaelic hurling", "Sports", "gaelic-hurling", "gaelic-hurling", ["hurling", "camogie"]),
  entry("kabaddi", "Kabaddi", "Sports", "kabaddi", "kabaddi", ["Pro Kabaddi"]),
  entry("lacrosse", "Lacrosse", "Sports", "lacrosse", "lacrosse", ["box lacrosse", "field lacrosse"]),
  entry("netball", "Netball", "Sports", "netball", "netball", ["Super Netball"]),
  entry("ski-jumping", "Ski jumping", "Sports", "ski-jumping", "ski-jumping"),
  entry("squash", "Squash", "Sports", "squash", "squash", ["PSA squash"]),
  entry("wrestling", "Wrestling", "Sports", "wrestling", "wrestling/all", ["freestyle wrestling", "Greco Roman wrestling", "WWE"]),
  entry("padel", "Padel", "Sports", "padel", undefined, ["Premier Padel", "FIP Tour", "padel tennis"]),
  entry("pickleball", "Pickleball", "Sports", "pickleball", undefined, ["PPA Tour", "Major League Pickleball"]),
  entry("kickboxing", "Kickboxing", "Sports", "kickboxing", undefined, ["kick boxing", "GLORY Kickboxing", "K-1 kickboxing"]),
  entry("muay-thai", "Muay Thai", "Sports", "muay-thai", undefined, ["Thai boxing", "boxe thaïlandaise", "boxe thaï"]),
  entry("judo", "Judo", "Sports", "judo", undefined, ["IJF World Tour"]),
  entry("swimming", "Swimming", "Sports", "swimming", undefined, ["natation", "pool swimming", "open water swimming"]),
  entry("curling", "Curling", "Sports", "curling", undefined, ["mixed doubles curling", "World Curling"]),
  entry("speed-skating", "Speed skating", "Sports", "speed-skating", undefined, ["short track speed skating", "long track speed skating", "patinage de vitesse"]),
  entry("horse-racing", "Horse racing", "Racing", "horse-racing", "racing/horse-racing", ["horse-racing", "thoroughbred racing"]),
  entry("greyhound-racing", "Greyhound racing", "Racing", "greyhound-racing", "racing/greyhounds", ["greyhounds", "dog racing"]),
  entry("harness-racing", "Harness racing", "Racing", "harness-racing", "racing/harness", ["harness", "trotting", "pacing"]),
  entry("esports", "Esports", "Esports", "esports", "esports", ["e-sports", "all esports"]),
  entry("cs2", "Counter-Strike 2", "Esports", "esports", "counter-strike", ["CS2", "Counter Strike 2", "Counter-Strike", "CSGO", "CS:GO"]),
  entry("cs2-duels", "CS2 Duels", "Esports", "esports", "counter-strike-2-duels", ["Counter-Strike 2 Duels", "Counter Strike 2 Duels"]),
  entry("dota-2", "Dota 2", "Esports", "esports", "dota-2", ["Dota", "Dota2"]),
  entry("dota-2-duels", "Dota 2 Duels", "Esports", "esports", "dota-2-duels", ["Dota Duels"]),
  entry("league-of-legends", "League of Legends", "Esports", "esports", "league-of-legends", ["LoL"]),
  entry("valorant", "Valorant", "Esports", "esports", "valorant/all", ["VCT"]),
  entry("arena-of-valor", "Arena of Valor", "Esports", "esports", "arena-of-valor", ["AoV"]),
  entry("call-of-duty", "Call of Duty", "Esports", "esports", "call-of-duty", ["CoD"]),
  entry("king-of-glory", "King of Glory", "Esports", "esports", "kings-of-glory", ["Kings of Glory", "Honor of Kings", "HoK"]),
  entry("mobile-legends", "Mobile Legends", "Esports", "esports", "mobile-legends", ["Mobile Legends Bang Bang", "Mobile Legends: Bang Bang", "MLBB"]),
  entry("starcraft-2", "StarCraft 2", "Esports", "esports", "starcraft-2", ["StarCraft II", "SC2"]),
  entry("warcraft-3", "Warcraft 3", "Esports", "esports", "warcraft-3", ["Warcraft III", "WC3"]),
  entry("wild-rift", "Wild Rift", "Esports", "esports", "wild-rift", ["LoL Wild Rift", "League of Legends Wild Rift"]),
  entry("rainbow-six", "Rainbow Six Siege", "Esports", "esports", "rainbow-six", ["Rainbow Six", "Rainbow 6", "R6", "R6 Siege"]),
  entry("crossfire", "CrossFire", "Esports", "esports", "crossfire"),
  entry("halo", "Halo", "Esports", "esports", "halo"),
  entry("overwatch", "Overwatch 2", "Esports", "esports", "overwatch", ["Overwatch", "OW2"]),
  entry("apex-legends", "Apex Legends", "Esports", "esports", "apex-legends-sr", ["Apex"]),
  entry("age-of-empires", "Age of Empires", "Esports", "esports", "age-of-empires", ["AoE", "Age of Empires II", "Age of Empires IV"]),
  entry("rocket-league", "Rocket League", "Esports", "esports", "rocket-league", ["RLCS"]),
  entry("csgo-wingman", "CS:GO Wingman", "Esports", "esports", undefined, ["Counter-Strike Global Offensive Wingman", "Counter-Strike: Global Offensive - Wingman"]),
  entry("chess", "Chess", "Esports", "chess", "chess", ["competitive chess"]),
  entry("fifa", "FIFA / EA Sports FC", "Esports", "sports-esports", "fifa", ["FIFA", "EA Sports FC", "eFootball", "eSoccer", "EA FC", "FC 26"]),
  entry("nba2k", "NBA2K", "Esports", "sports-esports", "nba2k", ["NBA 2K", "eBasketball"]),
  entry("ecricket", "eCricket", "Esports", "sports-esports", "ecricket", ["e-Cricket"]),
  entry("enhl", "eNHL", "Esports", "sports-esports", "enhl", ["e-Hockey", "eIce hockey"]),
  entry("madden", "Madden", "Esports", "sports-esports", "etouchdown", ["eTouchdown", "e-American football"]),
  entry("fifa-bots", "FIFA Bots", "Esports", "simulated-sports", "efootball-bots/live-upcoming", ["eFootball Bots", "EA Sports FC Bots"], { kind: "simulation" }),
  entry("nba2k-bots", "NBA2K Bots", "Esports", "simulated-sports", "nba2k-bots", ["NBA 2K Bots", "eBasketball Bots"], { kind: "simulation" }),
  entry("simulated-reality", "Simulated reality", "Esports", "simulated-sports", undefined, ["SRL", "Simulated Reality League", "simulated sports"], { kind: "simulation" }),
  entry("soccer-srl", "Soccer SRL", "Esports", "simulated-sports", undefined, ["Football SRL", "SRL soccer", "SRL football", "Simulated reality soccer"], { kind: "simulation" }),
  entry("tennis-srl", "Tennis SRL", "Esports", "simulated-sports", "tennis/simulated-reality/live-upcoming", ["SRL tennis", "Simulated reality tennis"], { kind: "simulation" }),
  entry("cricket-srl", "Cricket SRL", "Esports", "simulated-sports", undefined, ["SRL cricket", "Simulated reality cricket"], { kind: "simulation" }),
  entry("specials", "Specials", "Specials", "specials", "specials", ["special markets", "politics", "entertainment", "awards", "sports specials"]),
  entry("other-sports", "Other sports", "Sports", "other-sports", undefined, ["other sport"]),
]);

const keyOf = (value: string) => fold(value).replace(/[.\-+]+/g, " ").replace(/\s+/g, " ").trim();
const keysOf = (category: SportsCategory) => [category.id, category.name, ...category.aliases].map(keyOf);
const BY_LABEL = new Map<string, SportsCategory>();
for (const category of SPORTS_CATALOG) for (const key of keysOf(category)) if (!BY_LABEL.has(key)) BY_LABEL.set(key, category);
/** Exact normalized labels only: an unrelated team name must not select a sport by substring. */
export function findCategory(value?: string | null): SportsCategory | undefined {
  if (!value) return undefined;
  return BY_LABEL.get(keyOf(value));
}

// Retired browse categories retain their canonical identities for previously saved and paid research.
// KHL has no reliable live calendar on the current free feed, so it is no longer offered in discovery.
const RETIRED_CATEGORIES = new Set(["khl"]);
export const BROWSE_CATALOG = Object.freeze(SPORTS_CATALOG.filter(category => !RETIRED_CATEGORIES.has(category.id)));
export function isRetiredCategory(value?: string | null): boolean {
  const category = findCategory(value);
  return !!category && RETIRED_CATEGORIES.has(category.id);
}
export function findBrowseCategory(value?: string | null): SportsCategory | undefined {
  const category = findCategory(value);
  return category && !RETIRED_CATEGORIES.has(category.id) ? category : undefined;
}
/** Old category links return to sports discovery without changing stored research identities. */
export function browseSportsHash(hash: string): string {
  const match = /^#\/sports\/([^/]+)$/.exec(hash);
  try { return match && isRetiredCategory(decodeURIComponent(match[1])) ? "#/sports" : hash; }
  catch { return hash; }
}

const TITLE_PREFIXES = SPORTS_CATALOG.filter(c => c.group === "Esports" && c.id !== "esports")
  .flatMap(category => keysOf(category).filter(key => key.length >= 3).map(key => ({ key, category })))
  .sort((a, b) => b.key.length - a.key.length);
/** PandaScore prefixes its league name with the game title. Match a full, leading title, never an interior substring. */
function esportsTitle(value: string): SportsCategory | undefined {
  const label = keyOf(value);
  return TITLE_PREFIXES.find(({ key }) => label === key || label.startsWith(key + " "))?.category;
}

const STAKE_PATHS = SPORTS_CATALOG.filter(c => c.stakeUrl).map(category => ({
  category,
  parts: new URL(category.stakeUrl!).pathname.replace(/^\/sports\//, "").replace(/\/(?:all|live-upcoming)\/?$/, "").split("/").filter(Boolean),
})).sort((a, b) => b.parts.length - a.parts.length);
/** Pure URL classification. A source URL is not evidence that a fixture, time, price or participant is verified. */
export function categoryForStakeUrl(value: string): SportsCategory | undefined {
  let url: URL;
  try { url = new URL(value); } catch { return undefined; }
  if (url.protocol !== "https:" || !["stake.com", "www.stake.com"].includes(url.hostname) || url.username || url.password || url.port) return undefined;
  let parts: string[];
  try { parts = url.pathname.split("/").filter(Boolean).map(part => decodeURIComponent(part).toLowerCase()); }
  catch { return undefined; }
  if (parts.some(part => /[\\/]/.test(part))) return undefined;
  if (/^[a-z]{2}(?:-[a-z]{2,4})?$/.test(parts[0] || "") && parts[1] === "sports") parts.shift();
  if (parts.shift() !== "sports") return undefined;
  if (["live", "upcoming"].includes(parts[0])) parts.shift();
  const direct = STAKE_PATHS.find(candidate => candidate.parts.every((part, index) => parts[index] === part))?.category;
  const named = parts.map(findCategory);
  const explicitSimulation = [direct, ...named].find(c => c?.kind === "simulation" && c.id !== "simulated-reality");
  if (explicitSimulation) return explicitSimulation;
  const simulation = parts.some(part => /(?:^| )(?:srl|simulated|bots?)(?: |$)/.test(keyOf(part)));
  if (simulation) {
    const base = direct?.sportId ?? named.find(Boolean)?.sportId;
    return findCategory(base === "football" ? "soccer-srl" : base === "tennis" ? "tennis-srl" : base === "cricket" ? "cricket-srl" : "simulated-reality");
  }
  if (parts[0] === "esports") {
    const title = findCategory(parts[1]);
    if (title?.group === "Esports") return title;
  }
  return direct;
}

type CatalogGame = { league: { sport: string; name: string; path: string } };
const UMBRELLAS = new Set(["ice-hockey", "motorsports", "rugby", "esports", "simulated-reality", "other-sports"]);
function categoryOfGame(game: CatalogGame): SportsCategory | undefined {
  const { sport, name, path } = game.league;
  const parts = path.split(/[/:]/).filter(Boolean);
  const candidates = [findCategory(name), esportsTitle(name), ...parts.slice().reverse().map(findCategory), findCategory(sport)]
    .filter((c): c is SportsCategory => !!c);
  const simulation = candidates.find(c => c.kind === "simulation");
  if (simulation && simulation.id !== "simulated-reality") return simulation;
  // SRL can appear inside a tournament title while the upstream sport still says Tennis/Football/Cricket.
  const tags = keyOf([sport, name, ...parts].join(" "));
  if (/(?:^| )(?:srl|simulated|bots?)(?: |$)/.test(tags)) {
    const base = sportFor(sport)?.id;
    const id = /(?:^| )(?:srl|simulated)(?: |$)/.test(tags)
      ? base === "football" ? "soccer-srl" : base === "tennis" ? "tennis-srl" : base === "cricket" ? "cricket-srl" : "simulated-reality"
      : "simulated-reality";
    return findCategory(id);
  }
  const esport = candidates.find(c => c.kind === "esport" && c.id !== "esports");
  if (esport) return esport;
  // Conflicting narrow league identities must not silently become either NHL or KHL.
  if (new Set(candidates.filter(c => c.league).map(c => c.id)).size > 1) return undefined;
  return candidates.find(c => !UMBRELLAS.has(c.id)) ?? candidates[0];
}

/** Applies the category to actual provider labels; catalog presence never manufactures an event or feed. */
export function gameInCategory(category: SportsCategory, game: CatalogGame): boolean {
  const actual = categoryOfGame(game);
  if (actual?.kind === "simulation" && category.kind !== "simulation") return false;
  if (actual?.kind === "esport" && category.kind === "sport") return false;
  if (category.league) {
    // Legacy sport="NHL" is a display label; a different hockey league needs its own explicit identity.
    const labels = [game.league.name, ...game.league.path.split(/[/:]/)].map(keyOf);
    const matches = SPORTS_CATALOG.filter(c => c.league && labels.some(label => keysOf(c).some(key => (" " + label + " ").includes(" " + key + " "))));
    return matches.length === 1 && matches[0].id === category.id;
  }
  if (actual) {
    if (actual.id === category.id) return true;
    if (category.id === "ice-hockey") return actual.kind === "sport" && actual.sportId === "hockey";
    if (category.id === "motorsports") return actual.kind === "sport" && actual.sportId === "motorsports";
    if (category.id === "rugby") return actual.kind === "sport" && ["rugby", "rugby-sevens"].includes(actual.sportId);
    if (category.id === "esports") return actual.kind === "esport";
    if (category.id === "simulated-reality") return actual.kind === "simulation";
    return false;
  }
  const sport = sportFor(game.league.sport);
  if (category.id === "other-sports") return !sport || sport.id === "other-sports";
  // A generic family label cannot identify one particular esports title, racing discipline or simulation.
  if (category.group === "Esports" || category.sportId === "motorsports") return category.id === "esports" && !!sport && ["esports", "sports-esports", "chess"].includes(sport.id);
  return sport?.id === category.sportId;
}
