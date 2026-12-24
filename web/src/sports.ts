/**
 * Master Intelligence registry. The first 22 entries retain their historic order and IDs. One entry per sport carries what the site needs to show it
 * (name, colour, aliases, scoring unit) and what the Swarm brief needs to research it (protocol factors, markets,
 * settlement rules and a directory of permitted free sources). Nothing here predicts anything: the IMD Swarm does
 * all research and forecasting; this file only tells it what to check and tells the reader what a market means.
 *
 * Coverage is stated honestly per sport:
 *   - "schedule": the site lists bookable events from a free public ESPN scoreboard feed (see LEAGUES in games.tsx);
 *   - "research": a protocol exists for the Swarm, but no verified free schedule feed lists events for selection yet.
 * Pure module (no React, no network) so Node can test it directly.
 */

type AddedSportId =
  | "alpine-skiing" | "athletics" | "aussie-rules" | "bandy" | "beach-soccer" | "beach-volleyball" | "biathlon" | "bowls"
  | "cross-country" | "cycling" | "field-hockey" | "futsal" | "gaelic-football" | "gaelic-hurling" | "kabaddi" | "lacrosse"
  | "netball" | "rugby-sevens" | "ski-jumping" | "squash" | "wrestling" | "greyhound-racing" | "harness-racing" | "chess"
  | "sports-esports" | "simulated-sports" | "specials" | "other-sports"
  | "padel" | "pickleball" | "kickboxing" | "muay-thai" | "judo" | "swimming" | "curling" | "speed-skating";

export type SportId =
  | "football" | "basketball" | "tennis" | "cricket" | "american-football" | "baseball" | "hockey" | "mma" | "boxing" | "motorsports"
  | "esports" | "rugby" | "volleyball" | "golf" | "handball" | "horse-racing" | "table-tennis" | "badminton" | "darts" | "snooker" | "floorball" | "water-polo" | AddedSportId;

export type SourceKind = "schedule" | "results" | "stats" | "news" | "odds" | "official" | "weather";
export type Source = { name: string; url: string; kind: SourceKind; note?: string };
export type Coverage = "schedule" | "research";
export type Sport = {
  id: SportId;
  /** English display name; also the i18n lookup key. */
  name: string;
  color: string;
  /** Lower-case aliases used by search (accent-free). The first four are generic names of the sport and are indexed on every
   * event of that sport; the rest (competitions) only map free text to the sport. */
  aliases: string[];
  /** What a "point" is called in this sport, for winning-condition text. */
  unit: { one: string; many: string };
  /** Default settlement period for winner markets. */
  period: string;
  coverage: Coverage;
  /** Sport-specific research protocol: factors the Swarm must check before it forecasts. */
  factors: string[];
  /** Markets worth exploring when a reliable price exists. */
  markets: string[];
  /** Settlement rules the Swarm must quote and the reader is shown. */
  settlement: string[];
  /** Permitted free sources (public pages; no paid APIs, no bypassing restrictions). */
  sources: Source[];
};

const ESPN = (path: string): Source => ({ name: "ESPN scoreboard", url: `https://www.espn.com/${path}`, kind: "schedule" });
const ODDS_NOTE = "public odds pages only; record bookmaker, market, line, period and observation time; never bypass geo or login restrictions";
const BOOKS: Source[] = [
  { name: "Pinnacle", url: "https://www.pinnacle.com/", kind: "odds", note: ODDS_NOTE },
  { name: "bet365", url: "https://www.bet365.com/", kind: "odds", note: ODDS_NOTE },
  { name: "DraftKings", url: "https://sportsbook.draftkings.com/", kind: "odds", note: ODDS_NOTE },
  { name: "FanDuel", url: "https://sportsbook.fanduel.com/", kind: "odds", note: ODDS_NOTE },
  { name: "BetMGM", url: "https://sports.betmgm.com/", kind: "odds", note: ODDS_NOTE },
  { name: "Betway", url: "https://betway.com/", kind: "odds", note: ODDS_NOTE },
  { name: "Stake", url: "https://stake.com/sports", kind: "odds", note: ODDS_NOTE },
  { name: "BET99", url: "https://bet99.com/", kind: "odds", note: ODDS_NOTE },
];
/** Bookmakers the brief asks the Swarm to compare, in display order. Others are allowed when public and reliable. */
export const BOOKMAKERS = BOOKS.map((b) => b.name);
const WEATHER: Source = { name: "Open-Meteo", url: "https://open-meteo.com/", kind: "weather", note: "free, no key" };

/** Research protocols do not imply that a selectable schedule or reusable data licence exists. */
const QUOTED_RULES = "the verified event format and the exact quoted market's settlement rules";
const RULE_SOURCE: Source = { name: "Stake sportsbook rules", url: "https://stake.com/policies/sportsbook", kind: "official", note: "bookmaker settlement reference; not a schedule or performance-data feed" };
function researchSport(id: AddedSportId, name: string, aliases: string[], factors: string[], unit = "point", color = "#84CC16"): Sport {
  return { id, name, aliases, color, unit: { one: unit, many: unit === "position" ? "positions" : unit + "s" },
    period: QUOTED_RULES, coverage: "research", factors: [...factors, "independently verify the event, participants, format and current source timestamps"],
    markets: ["event winner when supported", "only quoted handicaps and totals with verified units", "outrights with a confirmed field"],
    settlement: ["Verify the precise scoring period, extra time or tiebreak treatment, withdrawals and cancellation rules before describing a winning condition", "Do not infer a completed result or a supported market from a category label"],
    sources: [RULE_SOURCE, ...BOOKS] };
}
const ADDITIONAL_SPORTS: readonly Sport[] = [
  researchSport("alpine-skiing", "Alpine skiing", ["alpine skiing", "downhill", "slalom", "giant slalom", "super g"], ["discipline and course-specific results", "confirmed field, start order and recent training", "snow, weather and equipment changes"], "position", "#38BDF8"),
  researchSport("athletics", "Athletics", ["athletics", "track and field", "diamond league", "marathon"], ["exact discipline, distance and field", "recent comparable performances and fitness", "qualifying rounds, venue and weather"], "position"),
  researchSport("aussie-rules", "Aussie rules", ["aussie rules", "australian rules", "australian football", "afl", "aflw"], ["selected squad and injuries", "opponent-adjusted scoring and venue", "travel, rest and competition format"]),
  researchSport("bandy", "Bandy", ["bandy"], ["confirmed teams and goalkeeper", "opponent-adjusted scoring and special situations", "surface, weather and match format"], "goal", "#38BDF8"),
  researchSport("beach-soccer", "Beach soccer", ["beach soccer", "beach football"], ["confirmed squads and competition format", "opponent-adjusted scoring and goalkeeper", "surface conditions, travel and rest"], "goal"),
  researchSport("beach-volleyball", "Beach volleyball", ["beach volleyball", "beach volley"], ["confirmed player pairing and recent changes", "surface-specific form and serve/receive", "wind, heat, fatigue and match format"], "set"),
  researchSport("biathlon", "Biathlon", ["biathlon"], ["race discipline and start list", "ski pace and shooting accuracy under comparable conditions", "range wind, course and recent workload"], "position", "#38BDF8"),
  researchSport("bowls", "Bowls", ["bowls", "lawn bowls", "indoor bowls"], ["singles or team format and scoring rules", "surface-specific form and strength of opposition", "confirmed entrants and recent workload"]),
  researchSport("cross-country", "Cross-country skiing", ["cross-country", "cross country", "cross country skiing", "cross-country skiing", "nordic skiing"], ["distance, technique and start format", "course-specific pace and confirmed field", "snow, weather and recent workload"], "position", "#38BDF8"),
  researchSport("cycling", "Cycling", ["cycling", "road cycling", "track cycling"], ["race or stage profile and confirmed riders", "team roles, recent form and accumulated fatigue", "weather, route changes and withdrawal status"], "position"),
  researchSport("field-hockey", "Field hockey", ["field hockey", "hockey on grass"], ["confirmed teams, goalkeeper and injuries", "penalty-corner conversion and opponent-adjusted scoring", "surface, travel and competition format"], "goal"),
  researchSport("futsal", "Futsal", ["futsal", "indoor football"], ["confirmed teams, goalkeeper and rotations", "opponent-adjusted scoring and accumulated fouls", "rest, venue and match format"], "goal"),
  researchSport("gaelic-football", "Gaelic football", ["gaelic football", "gaa football"], ["competition-specific scoring and match format", "confirmed squad and recent opponent strength", "venue, rest and weather"]),
  researchSport("gaelic-hurling", "Gaelic hurling", ["gaelic hurling", "hurling", "gaa hurling", "camogie"], ["competition-specific scoring and match format", "confirmed squad and recent opponent strength", "venue, rest and weather"]),
  researchSport("kabaddi", "Kabaddi", ["kabaddi", "pro kabaddi"], ["starting lineup and raider/defender availability", "raid and tackle efficiency against comparable opponents", "bonus, super-tackle and match-format rules"]),
  researchSport("lacrosse", "Lacrosse", ["lacrosse", "box lacrosse", "field lacrosse"], ["box or field format and confirmed squad", "goalkeeper, possession and opponent-adjusted scoring", "rest, travel and competition rules"], "goal"),
  researchSport("netball", "Netball", ["netball", "super netball"], ["confirmed players and positional rotations", "shooting efficiency, turnovers and opponent strength", "competition scoring rules, rest and travel"], "goal"),
  researchSport("rugby-sevens", "Rugby sevens", ["rugby sevens", "rugby union sevens", "rugby 7s", "rugby seven"], ["confirmed seven-player squad and bench", "tournament-round workload and recent opposition", "sevens-specific duration, scoring and extra-time rules"]),
  researchSport("ski-jumping", "Ski jumping", ["ski jumping"], ["hill, discipline and confirmed start list", "recent comparable jumps and qualification", "wind and gate compensation, weather and format"], "position", "#38BDF8"),
  researchSport("squash", "Squash", ["squash", "psa squash"], ["rankings and recent comparable opponents", "head-to-head, playing style and fitness", "court conditions, rest and match format"], "game"),
  researchSport("wrestling", "Wrestling", ["wrestling", "freestyle wrestling", "greco roman wrestling", "wwe"], ["distinguish competitive wrestling from scripted entertainment", "confirmed participants, weight class and event rules", "comparable public records; do not invent undisclosed outcomes"], "outcome"),
  researchSport("greyhound-racing", "Greyhound racing", ["greyhound racing", "greyhounds", "dog racing"], ["confirmed runners, traps and scratchings", "distance, going and comparable recent times", "race grade, field and bookmaker place terms"], "position", "#FBBF24"),
  researchSport("harness-racing", "Harness racing", ["harness racing", "harness", "trotting", "pacing"], ["confirmed runners, driver and scratchings", "gait, draw, distance, class and recent times", "track, going and bookmaker place terms"], "position", "#FBBF24"),
  researchSport("chess", "Chess", ["chess", "competitive chess"], ["time control, format and confirmed players", "ratings and recent comparable games", "draw, tiebreak and tournament advancement rules"], "game", "#22D3EE"),
  researchSport("sports-esports", "Sports esports", ["sports esports", "fifa", "ea sports fc", "efootball", "esoccer", "nba2k", "nba 2k", "ebasketball", "ecricket", "enhl", "madden", "etouchdown"], ["verify the human gamer handles, game title, version and tournament", "use gamer-specific records; real club or athlete form is not the contestant's record", "verify game clock, period length, disconnect rules and current patch"], "score unit", "#22D3EE"),
  researchSport("simulated-sports", "Simulated sports", ["simulated sports", "simulated reality", "simulated reality league", "srl", "fifa bots", "nba2k bots", "soccer srl", "tennis srl", "cricket srl"], ["verify the simulation provider, version and event identity separately from real teams", "require independently validated comparable simulation records before any probability or claimed predictive edge", "otherwise report insufficient evidence without numerical predictions; real-team statistics do not validate simulated outcomes"], "outcome", "#A78BFA"),
  researchSport("specials", "Specials", ["specials", "special markets", "politics", "entertainment", "awards"], ["verify the exact question, deadline and authoritative resolution source", "use directly relevant public evidence with timestamps and counterevidence", "state uncertainty and leave unverifiable outcomes without a numerical prediction"], "outcome", "#A78BFA"),
  researchSport("other-sports", "Other sports", ["other sports", "other sport"], ["identify the sport, competition, participants and governing rules", "find independently verifiable records for the exact event type", "report insufficient evidence if the requested outcome cannot be supported"], "outcome"),
  researchSport("padel", "Padel", ["padel", "premier padel", "fip tour", "padel tennis"], ["confirmed pairings and side assignments", "pair-specific serve and return form", "court speed, scoring rules and rest"], "game"),
  researchSport("pickleball", "Pickleball", ["pickleball", "ppa tour", "major league pickleball"], ["singles or confirmed doubles pairing", "rally or side-out scoring and win margin", "comparable opponents, recent workload and court conditions"], "game"),
  researchSport("kickboxing", "Kickboxing", ["kickboxing", "kick boxing", "glory kickboxing", "k-1 kickboxing"], ["promotion rules, weight and scheduled rounds", "kickboxing record and opponent quality", "range, leg kicks, knockdown history and layoffs"], "round"),
  researchSport("muay-thai", "Muay Thai", ["muay thai", "thai boxing", "boxe thailandaise", "boxe thai"], ["weight, rounds and promotion scoring", "clinch, elbow and kick effectiveness under these rules", "recent comparable opposition, cuts and rest"], "round"),
  researchSport("judo", "Judo", ["judo", "ijf world tour"], ["weight class, draw and stage", "grip, throw and groundwork matchups", "penalties, golden score record and rest"], "bout"),
  researchSport("swimming", "Swimming", ["swimming", "natation", "pool swimming", "open water swimming"], ["stroke, distance, pool length or open-water course", "confirmed start list and stage", "comparable splits, taper and heat-to-final recovery"], "position"),
  researchSport("curling", "Curling", ["curling", "mixed doubles curling", "world curling"], ["format, confirmed lineup and skip", "hammer allocation and scoring by end", "steal rates, ice conditions and fatigue"]),
  researchSport("speed-skating", "Speed skating", ["speed skating", "short track speed skating", "long track speed skating", "patinage de vitesse"], ["track format, distance and round", "start list, lane draw and recent splits", "ice conditions, recovery and disqualification risk"], "position"),
];
/** Title aliases extend the existing esports family without changing any historical registry entry or index. */
const ESPORT_TITLES = ["arena of valor", "call of duty", "cs2 duels", "counter-strike 2 duels", "dota 2 duels", "king of glory", "kings of glory", "honor of kings",
  "mobile legends", "mobile legends bang bang", "starcraft 2", "starcraft ii", "warcraft 3", "warcraft iii", "wild rift", "league of legends wild rift",
  "rainbow six", "rainbow six siege", "crossfire", "halo", "overwatch", "overwatch 2", "apex legends", "age of empires", "rocket league", "cs go wingman"];

export const SPORTS20: readonly Sport[] = Object.freeze([
  { id: "football", name: "Football", color: "#84CC16", aliases: ["soccer", "futbol", "futebol", "calcio", "football", "premier league", "laliga", "la liga", "champions league", "ucl", "mls", "bundesliga", "serie a", "ligue 1", "world cup", "europa league", "efl championship", "scottish premiership", "belgian pro league", "primeira liga"],
    unit: { one: "goal", many: "goals" }, period: "regulation time: 90 minutes plus stoppage", coverage: "schedule",
    factors: ["expected lineups and rotation before majors", "xG and xGA trends", "form over the last 5-10 matches weighted by opponent strength", "head-to-head with context", "home advantage and travel", "fixture congestion and fatigue", "missing stars and suspensions", "coaching changes and tactics", "motivation (title, relegation, qualification)", "weather and pitch"],
    markets: ["1X2", "double chance", "draw no bet", "Asian handicap", "total goals", "both teams to score", "team totals", "anytime/first scorer", "corners", "cards"],
    settlement: ["1X2, totals and handicaps settle on regulation time (90 minutes plus stoppage); extra time and penalties are excluded unless stated", "a draw loses a 1X2 team selection", "Asian quarter lines split the stake"],
    sources: [ESPN("soccer/"), { name: "FBref", url: "https://fbref.com/", kind: "stats" }, { name: "Understat", url: "https://understat.com/", kind: "stats" }, { name: "Club and league official sites", url: "https://www.premierleague.com/", kind: "official" }, WEATHER, ...BOOKS] },
  { id: "basketball", name: "Basketball", color: "#FB923C", aliases: ["basketball", "basket", "baloncesto", "pallacanestro", "nba", "wnba", "euroleague", "ncaab", "ncaaw", "college basketball", "ncaa men's basketball", "ncaa women's basketball", "fiba"],
    unit: { one: "point", many: "points" }, period: "full game including overtime", coverage: "schedule",
    factors: ["rest days and back-to-backs", "rotation minutes and load management", "pace and offensive/defensive rating", "injury reports and missing stars", "travel and altitude", "lineup chemistry and new recruits", "motivation (seeding, tanking, rivalry)", "coaching adjustments", "head-to-head with roster context"],
    markets: ["moneyline", "point spread", "total points", "team totals", "player points/rebounds/assists", "three-pointers made", "first-half lines"],
    settlement: ["moneyline, spreads and totals include overtime unless the market says regulation", "player props are void if the player does not play"],
    sources: [ESPN("nba/"), { name: "Basketball-Reference", url: "https://www.basketball-reference.com/", kind: "stats" }, { name: "NBA official injury report", url: "https://official.nba.com/nba-injury-report/", kind: "official" }, ...BOOKS] },
  { id: "tennis", name: "Tennis", color: "#E879F9", aliases: ["tenis", "tennis", "tênis", "теннис", "atp", "wta", "grand slam", "wimbledon", "roland garros", "us open", "australian open", "davis cup", "billie jean king cup"],
    unit: { one: "game", many: "games" }, period: "the full match as completed under tournament rules", coverage: "schedule",
    factors: ["surface-specific Elo and hold/break percentages", "serve and return statistics", "fatigue from earlier rounds and match duration", "retirement and injury history", "head-to-head on the same surface", "travel and time zone", "motivation (ranking points, defending titles)", "weather, indoor/outdoor and altitude"],
    markets: ["match winner", "set betting", "set handicap", "game handicap", "total games", "aces", "double faults"],
    settlement: ["winner markets: a retirement after the first ball usually settles for the advancing player at most books; check the book's rule", "totals and handicaps are void after a retirement at most books"],
    sources: [ESPN("tennis/"), { name: "Tennis Abstract", url: "https://www.tennisabstract.com/", kind: "stats" }, { name: "ATP Tour", url: "https://www.atptour.com/", kind: "official" }, { name: "WTA", url: "https://www.wtatennis.com/", kind: "official" }, ...BOOKS] },
  { id: "cricket", name: "Cricket", color: "#2DD4BF", aliases: ["ipl", "t20", "odi", "test", "bbl", "psl", "the hundred", "cricket", "क्रिकेट"],
    unit: { one: "run", many: "runs" }, period: "the match result under the format's rules (DLS where applied)", coverage: "schedule",
    factors: ["format (Test, ODI, T20) and its statistics", "pitch report and venue history", "toss and dew", "weather and rain (DLS)", "playing XI and injuries", "batting and bowling form", "player matchups (pace vs spin)", "powerplay and death-over performance", "travel and schedule"],
    markets: ["match winner", "draw (Tests)", "top batter", "top bowler", "total runs", "innings runs", "method of dismissal"],
    settlement: ["a tie or no result follows each book's dead-heat or void rule", "rain-reduced matches settle on the official DLS result"],
    sources: [ESPN("cricket/"), { name: "Cricsheet", url: "https://cricsheet.org/", kind: "stats" }, { name: "ESPNcricinfo", url: "https://www.espncricinfo.com/", kind: "stats" }, { name: "ICC", url: "https://www.icc-cricket.com/", kind: "official" }, WEATHER, ...BOOKS] },
  { id: "american-football", name: "American football", color: "#A78BFA", aliases: ["american football", "football americain", "gridiron", "futbol americano", "nfl", "ncaaf", "college football"],
    unit: { one: "point", many: "points" }, period: "full game including overtime", coverage: "schedule",
    factors: ["quarterback health and depth", "offensive and defensive line matchups", "EPA per play and success rate", "rest, short weeks and travel", "weather and wind", "injury reports", "coaching and play-calling tendencies", "motivation and playoff picture"],
    markets: ["moneyline", "point spread", "total points", "team totals", "passing/rushing/receiving yards", "anytime touchdown"],
    settlement: ["spreads and totals include overtime", "a tie on a moneyline without a draw option is void at most books"],
    sources: [ESPN("nfl/"), { name: "Pro-Football-Reference", url: "https://www.pro-football-reference.com/", kind: "stats" }, { name: "nflverse", url: "https://github.com/nflverse", kind: "stats" }, WEATHER, ...BOOKS] },
  { id: "baseball", name: "Baseball", color: "#F87171", aliases: ["mlb", "beisbol", "baseball", "npb", "kbo", "world baseball classic"],
    unit: { one: "run", many: "runs" }, period: "full game including extra innings", coverage: "schedule",
    factors: ["starting pitchers and their recent workload", "bullpen usage over the last three days", "lineups and platoon splits", "park factors", "weather and wind", "travel and day-after-night games", "injuries"],
    markets: ["moneyline", "run line", "total runs", "first five innings", "team totals", "pitcher strikeouts", "hits", "home runs"],
    settlement: ["listed-pitcher rules vary by book", "a game shortened before an official length is void"],
    sources: [ESPN("mlb/"), { name: "Baseball Savant", url: "https://baseballsavant.mlb.com/", kind: "stats" }, { name: "FanGraphs", url: "https://www.fangraphs.com/", kind: "stats" }, WEATHER, ...BOOKS] },
  { id: "hockey", name: "Hockey", color: "#38BDF8", aliases: ["nhl", "ice hockey", "hockey", "khl", "shl", "iihf"],
    unit: { one: "goal", many: "goals" }, period: "full game including overtime and shootout, unless the market says regulation", coverage: "schedule",
    factors: ["confirmed starting goalies", "special teams (PP/PK)", "expected goals at 5-on-5", "back-to-backs and travel", "injuries and line combinations", "form weighted by opponent strength", "motivation and standings"],
    markets: ["moneyline", "puck line", "total goals", "regulation 3-way", "team totals", "anytime goalscorer", "shots on goal", "goalie saves"],
    settlement: ["moneyline, puck line and totals include overtime and the shootout (a shootout win adds one goal to the winner) unless stated", "a regulation 3-way market settles after 60 minutes"],
    sources: [ESPN("nhl/"), { name: "Natural Stat Trick", url: "https://www.naturalstattrick.com/", kind: "stats" }, { name: "NHL.com", url: "https://www.nhl.com/", kind: "official" }, ...BOOKS] },
  { id: "mma", name: "MMA", color: "#FACC15", aliases: ["ufc", "mma", "pfl", "one championship", "bellator", "mixed martial arts"],
    unit: { one: "round", many: "rounds" }, period: "the official result of the bout", coverage: "schedule",
    factors: ["striking, wrestling and grappling", "cardio and durability", "reach and stance", "weight cut and short notice", "layoffs and age", "camp and coaching", "paths to victory for each fighter", "opponent strength of record"],
    markets: ["fight winner", "method of victory", "round betting", "total rounds", "goes the distance"],
    settlement: ["a draw or no contest voids winner markets at most books", "round totals settle on the official time"],
    sources: [ESPN("mma/"), { name: "UFCStats", url: "http://ufcstats.com/", kind: "stats" }, { name: "Tapology", url: "https://www.tapology.com/", kind: "results" }, ...BOOKS] },
  { id: "boxing", name: "Boxing", color: "#EF4444", aliases: ["boxing", "boxe", "boxeo", "pugilato", "bokser", "wbc", "wba", "ibf", "wbo"],
    unit: { one: "round", many: "rounds" }, period: "the official result of the bout", coverage: "schedule",
    factors: ["records weighted by opponent quality", "reach, stance and style matchup", "power and durability", "activity and layoffs", "weight and rehydration", "judging and venue tendencies"],
    markets: ["fight winner", "method of victory", "round betting", "total rounds", "draw"],
    settlement: ["a draw loses two-way winner bets unless the book voids them; check the rule", "a technical decision counts as a decision"],
    sources: [{ name: "OpenBoxing", url: "https://openboxing.org/api/", kind: "results" }, { name: "BoxRec", url: "https://boxrec.com/", kind: "results", note: "free account may be required; respect terms" }, ...BOOKS] },
  { id: "motorsports", name: "Motorsports", color: "#F43F5E", aliases: ["f1", "formula 1", "formula one", "motogp", "nascar", "indycar", "motorsport", "racing", "grand prix"],
    unit: { one: "position", many: "positions" }, period: "the official classified result (podium result for winner markets)", coverage: "schedule",
    factors: ["qualifying pace and grid position", "long-run race pace", "track type and overtaking difficulty", "tyre degradation and strategy", "reliability and grid penalties", "weather and safety-car probability"],
    markets: ["race winner", "podium", "head-to-head", "fastest lap", "winning margin", "points finish"],
    settlement: ["podium-ceremony result unless a book states otherwise; later disqualifications usually do not change settlement"],
    sources: [ESPN("f1/"), { name: "Formula1.com", url: "https://www.formula1.com/", kind: "official" }, WEATHER, ...BOOKS] },
  { id: "esports", name: "Esports", color: "#22D3EE", aliases: ["esports", "e-sports", "cs2", "counter-strike", "league of legends", "lol", "dota", "dota 2", "valorant"],
    unit: { one: "map", many: "maps" }, period: "the full series as played", coverage: "research",
    factors: ["patch and meta", "map pool and veto", "roster changes and stand-ins", "LAN vs online", "recent form against comparable opponents", "travel and bootcamp"],
    markets: ["match winner", "map handicap", "total maps", "map winner", "total rounds/kills"],
    settlement: ["a walkover or forfeit is void at most books", "map markets settle on the official server result"],
    sources: [{ name: "Liquipedia", url: "https://liquipedia.net/", kind: "results" }, { name: "HLTV", url: "https://www.hltv.org/", kind: "stats" }, ...BOOKS] },
  { id: "rugby", name: "Rugby", color: "#10B981", aliases: ["rugby", "rugby union", "rugby league", "six nations", "super rugby", "nrl", "top 14", "premiership rugby"],
    unit: { one: "point", many: "points" }, period: "80 minutes plus stoppage; extra time excluded unless stated", coverage: "schedule",
    factors: ["set piece (scrum and lineout)", "discipline and penalty counts", "kicking accuracy", "selected XV and bench", "travel and rest", "weather"],
    markets: ["match winner", "handicap", "total points", "winning margin", "anytime try scorer"],
    settlement: ["80-minute result unless the market states extra time"],
    sources: [ESPN("rugby/"), { name: "World Rugby", url: "https://www.world.rugby/", kind: "official" }, WEATHER, ...BOOKS] },
  { id: "volleyball", name: "Volleyball", color: "#FDE047", aliases: ["volleyball", "voleibol", "pallavolo", "volley", "vnl", "beach volleyball"],
    unit: { one: "set", many: "sets" }, period: "the full match", coverage: "schedule",
    factors: ["serve and reception efficiency", "attack and block percentages", "rotation depth", "travel and schedule", "home crowd"],
    markets: ["match winner", "set handicap", "total points", "correct score in sets"],
    settlement: ["a retired or abandoned match follows the book's rule"],
    sources: [ESPN("college-sports/volleyball/"), { name: "FIVB / Volleyball World", url: "https://en.volleyballworld.com/", kind: "official" }, ...BOOKS] },
  { id: "golf", name: "Golf", color: "#4ADE80", aliases: ["golf", "golf professionnel", "professional golf", "golf tournament", "pga", "pga tour", "lpga", "dp world tour", "european tour", "pga tour champions", "champions tour", "korn ferry tour", "liv", "masters", "ryder cup"],
    unit: { one: "stroke", many: "strokes" }, period: "72 holes (or the official completed length)", coverage: "schedule",
    factors: ["confirmed field and first tee time", "tour, competition format and length", "strokes gained by category", "course fit and history", "recent form", "weather and tee-time wave", "travel and fatigue"],
    markets: ["outright winner", "top 5/10/20", "head-to-head matchups", "make the cut", "first-round leader"],
    settlement: ["verify dead-heat and playoff rules", "check the quoted withdrawal, cut and shortened-event rules"],
    sources: [ESPN("golf/"), { name: "PGA Tour stats", url: "https://www.pgatour.com/stats", kind: "stats" }, WEATHER, ...BOOKS] },
  { id: "handball", name: "Handball", color: "#FB7185", aliases: ["handball", "balonmano", "pallamano", "ehf"],
    unit: { one: "goal", many: "goals" }, period: "60 minutes; extra time excluded unless stated", coverage: "research",
    factors: ["goalkeeper save percentage", "fast-break efficiency", "squad depth and rotation", "travel and congestion", "home court"],
    markets: ["1X2", "handicap", "total goals", "half-time result"],
    settlement: ["60-minute result for 1X2, handicaps and totals unless stated"],
    sources: [{ name: "EHF", url: "https://www.eurohandball.com/", kind: "official" }, { name: "IHF", url: "https://www.ihf.info/", kind: "official" }, ...BOOKS] },
  { id: "horse-racing", name: "Horse racing", color: "#D97706", aliases: ["horse racing", "racing", "turf", "carreras de caballos", "ippica", "kentucky derby", "royal ascot"],
    unit: { one: "length", many: "lengths" }, period: "the official result after any stewards' enquiry", coverage: "research",
    factors: ["going and draw", "form figures and class", "trainer and jockey form", "distance and course record", "weight carried", "pace setup"],
    markets: ["win", "each-way place", "forecast", "match bets"],
    settlement: ["Rule 4 deductions after withdrawals", "settled on the result at the weigh-in at most books"],
    sources: [{ name: "Racing Post (free pages)", url: "https://www.racingpost.com/", kind: "results" }, { name: "Equibase", url: "https://www.equibase.com/", kind: "results" }, ...BOOKS] },
  { id: "table-tennis", name: "Table tennis", color: "#F472B6", aliases: ["table tennis", "ping pong", "tenis de mesa", "tennistavolo", "ittf", "wtt"],
    unit: { one: "game", many: "games" }, period: "the full match", coverage: "research",
    factors: ["ranking and recent form", "style matchup (penhold, shakehand, chopper)", "head-to-head", "schedule density"],
    markets: ["match winner", "game handicap", "total points"],
    settlement: ["a retirement usually voids handicap and total markets"],
    sources: [{ name: "ITTF / WTT", url: "https://worldtabletennis.com/", kind: "official" }, ...BOOKS] },
  { id: "badminton", name: "Badminton", color: "#A3E635", aliases: ["badminton", "bwf"],
    unit: { one: "game", many: "games" }, period: "the full match", coverage: "research",
    factors: ["ranking and form", "head-to-head", "drift and hall conditions", "fatigue across rounds"],
    markets: ["match winner", "game handicap", "total points"],
    settlement: ["a retirement follows each book's rule"],
    sources: [{ name: "BWF", url: "https://bwfbadminton.com/", kind: "official" }, ...BOOKS] },
  { id: "darts", name: "Darts", color: "#C084FC", aliases: ["darts", "pdc", "dardos", "freccette"],
    unit: { one: "leg", many: "legs" }, period: "the full match", coverage: "research",
    factors: ["three-dart average", "checkout percentage", "180s per leg", "throwing first", "stage experience"],
    markets: ["match winner", "leg handicap", "total 180s", "highest checkout"],
    settlement: ["a walkover is void"],
    sources: [{ name: "PDC", url: "https://www.pdc.tv/", kind: "official" }, { name: "Darts Database", url: "https://www.dartsdatabase.co.uk/", kind: "stats" }, ...BOOKS] },
  { id: "snooker", name: "Snooker", color: "#16A34A", aliases: ["snooker", "world snooker", "wst"],
    unit: { one: "frame", many: "frames" }, period: "the full match", coverage: "research",
    factors: ["frame-win percentage", "long-pot and safety success", "century rate", "session length and fatigue", "head-to-head"],
    markets: ["match winner", "frame handicap", "total frames", "century in match"],
    settlement: ["a walkover is void"],
    sources: [{ name: "World Snooker Tour", url: "https://www.wst.tv/", kind: "official" }, { name: "CueTracker", url: "https://cuetracker.net/", kind: "stats" }, ...BOOKS] },
  { id: "floorball", name: "Floorball", color: "#55D9A3", aliases: ["floorball", "salibandy", "innebandy", "unihockey", "f-liiga"],
    unit: { one: "goal", many: "goals" }, period: "regulation unless the quoted market includes overtime", coverage: "schedule",
    factors: ["starting goalkeeper", "power play and penalty kill", "opponent-adjusted scoring", "line changes and rest"],
    markets: ["regulation winner", "goal handicap", "total goals"], settlement: ["Check whether the line includes overtime and shootouts"],
    sources: [{ name: "F-liiga", url: "https://fliiga.com/", kind: "official" }, { name: "SportsEvents24", url: "https://sportsevents24.com/", kind: "schedule" }, ...BOOKS] },
  { id: "water-polo", name: "Water polo", color: "#52CEDF", aliases: ["water polo", "water-polo", "pallanuoto", "waterpolo", "serie a2 north"],
    unit: { one: "goal", many: "goals" }, period: "four periods unless the quoted market includes shootouts", coverage: "schedule",
    factors: ["goalkeeper availability", "man-up conversion and exclusions", "opponent strength", "travel and rest"],
    markets: ["regulation winner", "goal handicap", "total goals"], settlement: ["Verify the four-period score separately from penalty shootouts"],
    sources: [{ name: "Federazione Italiana Nuoto", url: "https://www.federnuoto.it/", kind: "official" }, { name: "SportsEvents24", url: "https://sportsevents24.com/", kind: "schedule" }, ...BOOKS] },
  ...ADDITIONAL_SPORTS,
] as Sport[]);

/** Legacy V14/V15 sport labels (used in stored keys, i18n and the league table) mapped to the registry. */
export const LEGACY_SPORT: Record<string, SportId> = {
  NHL: "hockey", NBA: "basketball", NFL: "american-football", MLB: "baseball", UFC: "mma", Football: "football", Tennis: "tennis", Cricket: "cricket",
  Golf: "golf", Motorsports: "motorsports", Rugby: "rugby", Volleyball: "volleyball", Boxing: "boxing", Esports: "esports", Handball: "handball",
  "Horse racing": "horse-racing", "Table tennis": "table-tennis", Badminton: "badminton", Darts: "darts", Snooker: "snooker",
  NCAAF: "american-football", NCAAB: "basketball", MMA: "mma", Hockey: "hockey", Basketball: "basketball", Baseball: "baseball", "American football": "american-football",
};
export const sportById = (id: SportId) => SPORTS20.find((s) => s.id === id)!;
/** Registry entry for a legacy sport label, league name or free text (e.g. "NHL", "Premier League", "ATP"). */
export function sportFor(label?: string): Sport | undefined {
  if (!label) return undefined;
  const l = fold(label);
  if (/(?:^|[ -])(?:srl|bots?|simulated)(?:[ -]|$)/.test(l)) return sportById("simulated-sports");
  const direct = LEGACY_SPORT[label] ?? SPORTS20.find((s) => s.id === label || s.name.toLowerCase() === label.toLowerCase())?.id;
  if (direct) return sportById(direct);
  if (ESPORT_TITLES.includes(l)) return sportById("esports");
  // A specific discipline or simulation must win over a broad family (beach volleyball, FIFA Bots, SRL tennis).
  const exact = [...SPORTS20].reverse().find((s) => s.aliases.some(a => fold(a) === l));
  if (exact) return exact;
  return [...SPORTS20.flatMap(s => s.aliases.map(a => ({ s, a: fold(a) }))), ...ESPORT_TITLES.map(a => ({ s: sportById("esports"), a }))]
    .filter(({ a }) => a.length > 3 && l.includes(a))
    .sort((a, b) => b.a.length - a.a.length)[0]?.s;
}
/** Accent-insensitive, case-insensitive fold used everywhere in search. */
export const fold = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}+.\-]+/gu, " ").replace(/\s+/g, " ").trim();

/**
 * The research-protocol lines for the brief: only the sports in this selection, so the Intake body stays compact.
 * Each line names the factors, markets, settlement rules and permitted sources for that sport.
 */
/**
 * V16.4: the compact sport protocol, one clause per selected sport (written once per sport, never per event). Each names
 * the sport-specific evidence the requester listed; the shared protocol (orders.ts SHARED_PROTOCOL) covers the rest.
 */
/** KHL shares hockey rules, but NHL observations and calibration cannot supply its missing evidence. */
export const KHL_RESEARCH_BRIEF = "KHL: verify KHL/club goalies, form, PP/PK and OT/shootout rules. Never use NHL data/calibration as KHL evidence; missing KHL xG/GSAx stays a gap.";

export const SPORT_BRIEF: Record<SportId, string> = {
  ...Object.fromEntries(ADDITIONAL_SPORTS.map(s => [s.id, s.factors.slice(0, 3).join("; ")])) as Record<AddedSportId, string>,
  hockey: "confirmed goalies, GSAx, 5v5 xG, special teams (PP/PK), back-to-backs",
  football: "xG/xGA, pressing, set pieces, lineups and rotation, fixture congestion",
  basketball: "pace, offensive/defensive ratings, usage, rest and back-to-backs, rotation minutes",
  "american-football": "EPA/play, QB status, pressure rate, line matchups, weather",
  tennis: "surface Elo, serve/return and hold/break, fatigue, retirement risk",
  mma: "styles, striking, grappling/wrestling, reach, cardio, weight cut",
  boxing: "styles, striking volume and power, reach, cardio, weight/rehydration, opponent quality",
  baseball: "starting pitchers, FIP, bullpen workload, platoon splits, park and weather",
  cricket: "format, pitch, toss and dew, batting and bowling form, playing XI",
  volleyball: "attack and block efficiency, reception, serve, rotation depth",
  golf: "strokes gained by category, course fit, form, tee-time weather",
  motorsports: "qualifying and long-run pace, tyres and strategy, reliability, weather",
  esports: "patch/meta, map pool, roster changes, LAN vs online",
  rugby: "set piece, discipline, kicking, selected XV, weather",
  handball: "goalkeeper save %, fast breaks, squad depth",
  "horse-racing": "going, draw, form and class, trainer/jockey, weight",
  "table-tennis": "ranking, style matchup, H2H, schedule density",
  badminton: "ranking, H2H, drift and hall, fatigue",
  darts: "3-dart average, checkout %, 180s, throw",
  floorball: "goalkeeper, special teams, opponent-adjusted scoring, rest",
  "water-polo": "goalkeeper, exclusions, man-up conversion, strength of opposition",
  snooker: "frame-win %, long-pot and safety, centuries, session fatigue",
};
/** V16.4: the settlement rule in its shortest faithful form, for the most compact request level (6). */
export const SETTLE_SHORT: Record<SportId, string> = {
  ...Object.fromEntries(ADDITIONAL_SPORTS.map(s => [s.id, "verified event format and quoted market rules"])) as Record<AddedSportId, string>,
  football: "90 min + stoppage", basketball: "full game incl. OT", tennis: "match as completed", cricket: "format rules (DLS if applied)",
  "american-football": "full game incl. OT", baseball: "incl. extra innings", hockey: "incl. OT/shootout unless a regulation market",
  mma: "official bout result", boxing: "official bout result", motorsports: "official classified result", esports: "full series",
  rugby: "80 min + stoppage, no extra time unless stated", volleyball: "full match", golf: "72 holes or official length",
  handball: "60 min, no extra time unless stated", "horse-racing": "official result after enquiries", "table-tennis": "full match",
  floorball: "regulation unless OT specified", "water-polo": "four periods unless shootout specified",
  badminton: "full match", darts: "full match", snooker: "full match",
};
export function protocolLines(sportLabels: string[], level: 0 | 1 | 2 | 3 | 4 | 5 | 6 = 0): string[] {
  const seen = new Set<SportId>();
  const out: string[] = [];
  for (const lbl of sportLabels) {
    const s = sportFor(lbl);
    if (!s || seen.has(s.id)) continue;
    seen.add(s.id);
    const src = s.sources.filter((x) => x.kind !== "odds").map((x) => x.name).join(", ");
    // Levels trade detail for bytes so a 14-event mixed selection fits the Intake's 16,384-byte body (orders.ts picks
    // the most detailed level that fits): 0 full, 1 no source list, 2 fewer factors and one settlement rule, 3 markets + rule.
    if (level === 0) out.push(`${s.name} protocol: check ${s.factors.join("; ")}. Explore markets: ${s.markets.join(", ")}. Settlement: ${s.settlement.join("; ")}; winner markets settle on ${s.period}. Permitted free sources include ${src}.`);
    else if (level === 1) out.push(`${s.name}: check ${s.factors.join("; ")}. Markets: ${s.markets.join(", ")}. Settlement: ${s.settlement.join("; ")}; winners on ${s.period}.`);
    else if (level === 2) out.push(`${s.name}: check ${s.factors.slice(0, 5).join("; ")}. Markets: ${s.markets.join(", ")}. Settle: ${s.settlement[0]}; winners on ${s.period}.`);
    else if (level === 3) out.push(`${s.name}: markets ${s.markets.slice(0, 6).join(", ")}; winners settle on ${s.period}.`);
    // V16.4: compact levels use the sport's own brief (the requester's sport-specific checks) plus its settlement rule.
    else if (level === 4) out.push(`${s.name}: ${SPORT_BRIEF[s.id]}; winners settle on ${s.period}.`);
    else if (level === 5) out.push(`${s.name}: ${SPORT_BRIEF[s.id]}; settle on ${s.period}.`);
    // V16.4 revision: the most compact level writes "and" as "&" (same checks, fewer characters).
    else out.push(`${s.name}: ${SPORT_BRIEF[s.id].replace(/ and /g, " & ")}; settles ${SETTLE_SHORT[s.id]}.`);
  }
  return out;
}

/** Master-research acceptance rules quoted in every brief (V16). Thresholds are proposals until validated on settled data. */
export const MASTER_RULES = [
  "V16 evidence rules: verify each participant's identity (full name, team, competition) before using any statistic; record a URL and access timestamp for every fact; state counterevidence beside supporting evidence; label every data gap; never fabricate data, prices or accuracy.",
  "Odds: compare only identical market, line, period and settlement rule across books (Stake, BET99, bet365, Pinnacle, DraftKings, FanDuel, BetMGM, Betway and other public, reliable books); record bookmaker, decimal and American price and observation time; never bypass geo, login or paywall restrictions and never invent a price.",
  "For every event give: market, selection, line, unit and period exactly; a one-sentence winning condition; probability with interval; confidence with a reason; and a 2-3 sentence explanation of why this forecast (supporting facts, logic, main uncertainty). Distinguish the most probable outcome, the strongest supported forecast and the estimated value.",
  "Calibration: probabilities are uncalibrated estimates unless you cite a settled track record of comparable calls; say so. Do not use information published after this request. Thresholds you propose are proposals, not proven requirements.",
  "Esports and simulations: preserve gamer handles, game version, simulation provider and event type. Never substitute real-team records for gamer or simulation records. For bot or simulated outcomes, require independently validated comparable records before giving a probability or claiming a predictive edge; otherwise report insufficient evidence without numerical predictions. Special markets require their exact resolution rule and source.",
];

/** Sports the site can currently list for selection (schedule coverage), and those with protocol-only coverage. */
export const scheduled = () => SPORTS20.filter((s) => s.coverage === "schedule");
export const researchOnly = () => SPORTS20.filter((s) => s.coverage === "research");
