import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

async function load(entry) {
  const output = await build({ entryPoints: [fileURLToPath(new URL(entry, import.meta.url))], bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64"));
}
const [catalog, sports, coverage, art] = await Promise.all([
  load("../src/sportsCatalog.ts"), load("../src/sports.ts"), load("../src/coverage.ts"), load("../src/sportArt.ts"),
]);
const { SPORTS_CATALOG, findCategory, gameInCategory, categoryForStakeUrl } = catalog;
const game = (sport, name = sport, path = "provider/unknown") => ({ league: { sport, name, path } });
const matches = (category, event) => gameInCategory(findCategory(category), event);

test("retired KHL is absent from browsing while existing research identities remain readable", () => {
  assert.equal(catalog.BROWSE_CATALOG.some(category => category.id === "khl"), false);
  assert.equal(catalog.BROWSE_CATALOG.length, SPORTS_CATALOG.length - 1);
  for (const label of ["KHL", "khl", "КХЛ", "Kontinental Hockey League"]) {
    assert.equal(catalog.findBrowseCategory(label), undefined);
    assert.equal(findCategory(label)?.id, "khl", "historical requests retain their original identity");
    assert.equal(catalog.browseSportsHash("#/sports/" + encodeURIComponent(label)), "#/sports");
  }
  assert.equal(catalog.findBrowseCategory("NHL")?.id, "nhl");
  assert.equal(catalog.browseSportsHash("#/sports/NHL"), "#/sports/NHL");
  assert.equal(categoryForStakeUrl("https://stake.com/sports/ice-hockey/russia/khl/fixture-123")?.id, "khl");
  assert.equal(catalog.browseSportsHash("#/research/0x123"), "#/research/0x123");
  assert.equal(catalog.browseSportsHash("#/sports/%"), "#/sports/%");
});

test("original protocol indices are preserved and added categories have honest research-only coverage", () => {
  assert.deepEqual(sports.SPORTS20.slice(0, 22).map(s => s.id), ["football", "basketball", "tennis", "cricket", "american-football", "baseball", "hockey", "mma", "boxing", "motorsports", "esports", "rugby", "volleyball", "golf", "handball", "horse-racing", "table-tennis", "badminton", "darts", "snooker", "floorball", "water-polo"]);
  assert.equal(coverage.COVERAGE.length, sports.SPORTS20.length);
  assert.equal(new Set(coverage.COVERAGE.map(c => c.sport)).size, sports.SPORTS20.length);
  for (const sport of sports.SPORTS20.slice(22)) {
    assert.equal(sport.coverage, "research", sport.id);
    const row = coverage.coverageOf(sport.id);
    assert.equal(row.feed, "none", sport.id);
    assert.equal(row.provider, null, sport.id);
    assert.equal(coverage.feedState(row, { configured: true, ok: true, count: 99 }), "unsupported");
  }
});

test("catalog IDs, public source links and research protocol mappings are complete", () => {
  assert.equal(new Set(SPORTS_CATALOG.map(c => c.id)).size, SPORTS_CATALOG.length);
  assert.ok(SPORTS_CATALOG.length >= 80);
  for (const category of SPORTS_CATALOG) {
    assert.equal(findCategory(category.id), category);
    assert.equal(findCategory(category.name), category);
    assert.equal(sports.sportFor(category.name)?.id, category.sportId, category.name);
    assert.ok(["Sports", "Esports", "Racing", "Specials"].includes(category.group));
    assert.ok(["sport", "esport", "simulation", "special"].includes(category.kind));
    if (category.stakeUrl) {
      const url = new URL(category.stakeUrl);
      assert.equal(url.origin, "https://stake.com");
      assert.ok(url.pathname.startsWith("/sports/"));
      assert.equal(url.search, "");
    }
    for (let level = 0; level <= 6; level++) {
      const lines = sports.protocolLines([category.sportId], level);
      assert.equal(lines.length, 1, category.id);
      assert.ok(!lines[0].includes("undefined"), category.id);
    }
  }
});

test("exact aliases preserve old navigation and do not infer categories from unrelated text", () => {
  for (const [alias, id] of [["NHL", "nhl"], ["UFC", "mma"], ["NBA", "basketball"], ["NFL", "american-football"], ["MLB", "baseball"], ["fútbol", "football"], ["table-tennis", "table-tennis"], ["FIFA Bots", "fifa-bots"], ["NBA 2K", "nba2k"], ["КХЛ", "khl"]]) {
    assert.equal(findCategory(alias)?.id, id, alias);
  }
  assert.equal(findCategory("New York Rangers vs Boston Bruins"), undefined);
  assert.equal(findCategory("not a known category"), undefined);
  assert.equal(findCategory(undefined), undefined);
});

test("expanded leagues use their actual sport and independently researched disciplines remain separate", () => {
  for (const tour of ["PGA Tour", "LPGA", "DP World Tour", "PGA Tour Champions", "Korn Ferry Tour"]) {
    assert.equal(findCategory(tour).id, "golf");
    assert.equal(sports.sportFor(tour).id, "golf");
  }
  const college = game("American football", "NCAA College Football", "football/college-football");
  assert.equal(matches("american-football", college), true);
  assert.equal(matches("football", college), false);
  assert.equal(matches("basketball", game("Basketball", "NCAA Women's Basketball", "basketball/womens-college-basketball")), true);
  assert.equal(matches("football", game("Football", "EFL Championship", "soccer/eng.2")), true);
  for (const [alias, id] of [["Premier Padel", "padel"], ["PPA Tour", "pickleball"], ["GLORY Kickboxing", "kickboxing"],
    ["boxe thaï", "muay-thai"], ["IJF World Tour", "judo"], ["natation", "swimming"], ["mixed doubles curling", "curling"], ["patinage de vitesse", "speed-skating"]]) {
    assert.equal(findCategory(alias).id, id);
    assert.equal(sports.sportFor(alias).id, id);
    assert.equal(coverage.coverageOf(id).feed, "none");
  }
});

test("NHL and KHL stay separate while Ice hockey includes both", () => {
  const nhl = game("NHL", "NHL", "hockey/nhl");
  const khl = game("Ice hockey", "KHL", "se24/141694");
  for (const event of [nhl, khl]) assert.equal(matches("ice-hockey", event), true);
  assert.equal(matches("nhl", nhl), true);
  assert.equal(matches("nhl", khl), false);
  assert.equal(matches("khl", khl), true);
  assert.equal(matches("khl", nhl), false);
  assert.equal(matches("khl", game("Hockey", "KHL regular season", "provider/hockey")), true);
  assert.equal(matches("nhl", game("NHL", "SHL", "provider/hockey")), false, "generic legacy label does not prove a league");
  const conflict = game("Hockey", "NHL", "hockey/khl");
  assert.equal(matches("nhl", conflict), false);
  assert.equal(matches("khl", conflict), false);
  assert.equal(matches("ice-hockey", game("Field hockey", "International", "provider/field-hockey")), false);
});

test("Formula 1, motorcycle and stock-car filters preserve their actual discipline", () => {
  const f1 = game("Motorsports", "Formula 1", "racing/f1");
  const nascar = game("Motorsports", "Cup Series", "racing/nascar-premier");
  const moto = game("Motorsports", "MotoGP", "racing/motogp");
  for (const event of [f1, nascar, moto]) assert.equal(matches("motorsports", event), true);
  assert.equal(matches("formula-1", f1), true);
  assert.equal(matches("formula-1", nascar), false);
  assert.equal(matches("stock-car-racing", nascar), true);
  assert.equal(matches("motorcycle-racing", moto), true);
  assert.equal(matches("horse-racing", f1), false);
  assert.equal(matches("motorsports", game("Horse racing")), false);
  assert.equal(matches("mma", game("UFC", "UFC", "mma/ufc")), true);
});

test("human game titles, explicit bots and SRL cannot leak into physical-sport filters", () => {
  const fifa = game("FIFA", "Valhalla Cup", "provider/fifa");
  const fifaBots = game("FIFA Bots", "Absolute Legends", "provider/efootball-bots");
  const nba2k = game("NBA", "NBA", "provider/nba2k");
  const nhlGame = game("NHL", "NHL", "provider/enhl");
  const srl = game("Tennis", "SRL Winter Invitational", "tennis/simulated-reality");
  assert.equal(matches("fifa", fifa), true);
  assert.equal(matches("fifa", fifaBots), false);
  assert.equal(matches("fifa-bots", fifaBots), true);
  assert.equal(matches("football", fifa), false);
  assert.equal(matches("football", fifaBots), false);
  assert.equal(matches("nba2k", nba2k), true);
  assert.equal(matches("basketball", nba2k), false);
  assert.equal(matches("enhl", nhlGame), true);
  assert.equal(matches("nhl", nhlGame), false);
  assert.equal(matches("ice-hockey", nhlGame), false);
  assert.equal(matches("tennis", srl), false);
  assert.equal(matches("tennis-srl", srl), true);
  assert.equal(matches("simulated-reality", srl), true);
  assert.equal(matches("esports", fifa), true);
  assert.equal(matches("esports", fifaBots), false);
  assert.equal(matches("cs2", game("Esports", "Unidentified tournament", "panda/esports")), false);
});

test("PandaScore title prefixes use the most specific complete title with simulation priority", () => {
  assert.equal(matches("cs2", game("Esports", "Counter-Strike 2 ESL Pro League", "panda/esports")), true);
  assert.equal(matches("league-of-legends", game("Esports", "League of Legends LCK", "panda/esports")), true);
  assert.equal(matches("dota-2", game("Esports", "Dota 2 BLAST Slam", "panda/esports")), true);
  assert.equal(matches("cs2-duels", game("Esports", "CS2 Duels Open", "panda/esports")), true);
  assert.equal(matches("cs2", game("Esports", "CS2 Duels Open", "panda/esports")), false);
  assert.equal(matches("fifa-bots", game("Esports", "FIFA Bots Absolute Legends", "provider/esports")), true);
  assert.equal(matches("fifa", game("Esports", "FIFA Bots Absolute Legends", "provider/esports")), false);
  assert.equal(matches("cs2", game("Esports", "International Counter-Strike 2 exhibition", "panda/esports")), false);
  assert.equal(matches("halo", game("Esports", "Halogen tournament", "panda/esports")), false);
  assert.equal(matches("cs2", game("Esports", "Counter-Strike 2 Bots Cup", "panda/esports")), false);
});

test("Stake URL categories preserve narrow leagues, game titles and generated-event paths", () => {
  const cases = [
    ["https://stake.com/sports/tennis/simulated-reality/srl-winter-invitational/event?iid=sport%3A1", "tennis-srl"],
    ["https://stake.com/sports/ice-hockey/russia/khl/1790000000000-teams", "khl"],
    ["https://stake.com/fr/sports/ice-hockey/usa/nhl/event", "nhl"],
    ["https://stake.com/sports/efootball-bots/international/absolute-legends/event", "fifa-bots"],
    ["https://stake.com/sports/nba2k-bots/international/event", "nba2k-bots"],
    ["https://stake.com/sports/soccer/simulated-reality/summer/event", "soccer-srl"],
    ["https://stake.com/sports/cricket/simulated-reality-league/event", "cricket-srl"],
    ["https://stake.com/sports/esports/valorant", "valorant"],
    ["https://stake.com/sports/upcoming/valorant", "valorant"],
    ["https://www.stake.com/pt-br/sports/racing/greyhounds/all/calendar/today", "greyhound-racing"],
    ["https://stake.com/sports/counter-strike/international/esl/event", "cs2"],
    ["https://stake.com/sports/specials/international/awards/event", "specials"],
  ];
  for (const [url, id] of cases) assert.equal(categoryForStakeUrl(url)?.id, id, url);
  for (const url of ["https://stake.com.evil.test/sports/tennis", "https://evil.test@stake.com/sports/tennis", "http://stake.com/sports/tennis", "https://stake.com:444/sports/tennis", "https://stake.com/casino/tennis", "https://stake.com/sports/home?iid=sport:1", "https://stake.com/sports/tennis%2Fsimulated-reality", "not a URL"]) {
    assert.equal(categoryForStakeUrl(url), undefined, url);
  }
});

test("simulation guardrails survive brief compaction and all catalog photos exist", () => {
  assert.equal(sports.sportFor("SRL Winter Invitational Tennis").id, "simulated-sports");
  assert.equal(sports.sportFor("NBA2K Bots").id, "simulated-sports");
  assert.equal(sports.sportFor("Beach volleyball").id, "beach-volleyball");
  assert.equal(sports.sportFor("Gaelic football championship").id, "gaelic-football");
  assert.equal(sports.sportFor("NBA Basketball").id, "basketball", "legacy free-text registry search is preserved");
  assert.match(sports.MASTER_RULES.join(" "), /independently validated comparable records/);
  assert.match(sports.MASTER_RULES.join(" "), /insufficient evidence without numerical predictions/);
  assert.match(sports.protocolLines(["simulated-sports"], 6).join(" "), /independently validated/);
  for (const category of SPORTS_CATALOG) {
    const image = art.SPORT_PHOTOS[category.name];
    assert.ok(image, category.name);
    assert.ok(existsSync(fileURLToPath(new URL("../public/img/" + image + ".webp", import.meta.url))), category.name);
    assert.ok(art.SPORT_BANNER_FOCUS[category.name], category.name);
  }
  assert.equal(art.SPORT_PHOTOS.KHL, art.SPORT_PHOTOS.NHL);
  assert.equal(art.SPORT_PHOTOS["Ice hockey"], art.SPORT_PHOTOS.NHL);
  assert.equal(art.SPORT_PHOTOS["Greyhound racing"], "hero");
});
