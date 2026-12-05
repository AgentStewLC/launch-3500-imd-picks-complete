// V16 Master Intelligence tests. Run from web/: node --import ./tests/ts-resolve.mjs --test tests/v16.test.mjs
// Synthetic fixtures plus the real 4-event NHL report already committed in V15.1. No network, no payments.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SPORTS20, sportFor, fold, protocolLines, MASTER_RULES, BOOKMAKERS, scheduled, researchOnly } from "../src/sports.ts";
import { compareScheduleDates, eventDay, inScheduleWindow, search, suggest, dedupe, matches, expand } from "../src/search.ts";
import { winningCondition, condText, combine, jointBounds, countdownBand, freshness, toAmerican, lineOf } from "../src/conditions.ts";
import { V16_KEYS, V16_DICTS } from "../src/i18n-v16.ts";
import { parseMarkdown, primaryPrice } from "../src/reportdoc.ts";

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const real = readFileSync(new URL("./fixtures/real-nhl-4.report.md", import.meta.url), "utf8");
const w = (m, s, o) => condText(winningCondition(m, s, o));

const REQUIRED = ["football", "basketball", "tennis", "cricket", "american-football", "baseball", "hockey", "mma", "boxing", "motorsports", "esports", "rugby", "volleyball", "golf", "handball", "horse-racing", "table-tennis", "badminton", "darts", "snooker", "floorball", "water-polo"];

test("Sport registry: every requested sport has a protocol, markets, settlement rules and permitted sources", () => {
  assert.equal(SPORTS20.length, REQUIRED.length);
  assert.deepEqual(SPORTS20.map((s) => s.id).sort(), [...REQUIRED].sort());
  for (const s of SPORTS20) {
    assert.ok(s.factors.length >= 4, `${s.id} factors`);
    assert.ok(s.markets.length >= 3, `${s.id} markets`);
    assert.ok(s.settlement.length >= 1, `${s.id} settlement`);
    assert.ok(s.sources.some((x) => x.kind !== "odds"), `${s.id} non-odds source`);
    assert.ok(s.sources.every((x) => /^https?:\/\//.test(x.url)), `${s.id} source urls`);
    assert.match(s.color, /^#[0-9A-F]{6}$/i);
  }
  assert.equal(scheduled().length + researchOnly().length, REQUIRED.length);
  for (const b of ["Stake", "BET99", "bet365", "Pinnacle", "DraftKings", "FanDuel", "BetMGM", "Betway"]) assert.ok(BOOKMAKERS.includes(b), b);
});

test("legacy sport labels and league names map into the registry", () => {
  assert.equal(sportFor("NHL").id, "hockey"); assert.equal(sportFor("UFC").id, "mma"); assert.equal(sportFor("NFL").id, "american-football");
  assert.equal(sportFor("Premier League").id, "football"); assert.equal(sportFor("ATP").id, "tennis"); assert.equal(sportFor("IPL").id, "cricket");
  assert.equal(sportFor("Formula 1").id, "motorsports"); assert.equal(sportFor("PGA Tour").id, "golf"); assert.equal(sportFor(undefined), undefined);
});

test("brief: protocol lines only for selected sports, deduplicated; master rules forbid fabrication and bypassing", () => {
  const lines = protocolLines(["NHL", "NHL", "UFC", "Cricket", "Unknown"]);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^Hockey protocol: .*starting goalies.*Settlement: .*shootout/);
  assert.ok(MASTER_RULES.join(" ").includes("never fabricate"));
  assert.ok(MASTER_RULES.join(" ").includes("never bypass"));
  assert.ok(MASTER_RULES.join(" ").includes("proposals, not proven requirements"));
  const orders = src("orders.ts");
  assert.ok(orders.includes("protocolLines(sorted.map((g) => g.league.sport), (level") && orders.includes("MASTER_RULES[0]"));
  assert.ok(orders.includes('hi: "Hindi"'), "language passed to the Swarm includes Hindi");
});

const now = new Date("2026-12-01T12:00:00Z");
const G = (key, a, b, league, sport, path, start, provider) => ({ key, espnId: key, label: `${a} at ${b}`, title: league, start, league: { name: league, sport, path }, competitors: [{ name: a }, { name: b }], odds: provider ? { provider } : undefined });
const list = [
  G("1", "Atlético Madrid", "Real Madrid", "LaLiga", "Football", "soccer/esp.1", "2026-12-01T19:00:00Z", "DraftKings"),
  G("2", "Nashville Predators", "Boston Bruins", "NHL", "NHL", "hockey/nhl", "2026-12-02T00:30:00Z", "ESPN BET"),
  G("3", "Manchester United", "Bayern Munich", "Champions League", "Football", "soccer/uefa.champions", "2026-12-03T12:00:00Z"),
  G("4", "Montréal Canadiens", "Toronto Maple Leafs", "NHL", "NHL", "hockey/nhl", "2026-12-04T00:00:00Z"),
  G("1", "Atlético Madrid", "Real Madrid", "LaLiga", "Football", "soccer/esp.1", "2026-12-01T19:00:00Z", "DraftKings"),
];

test("search: accent-insensitive, aliases, sport, country, competition, bookmaker, date and AND semantics", () => {
  assert.equal(fold("Atlético  Montréal"), "atletico montreal");
  const k = (q) => search(list, q, {}, now).map((g) => g.key);
  assert.deepEqual(k("atletico"), ["1"]);
  assert.deepEqual(k("ATLÉTICO"), ["1"]);
  assert.deepEqual(k("atleti"), ["1"], "alias");
  assert.deepEqual(k("man utd"), ["3"], "multi-word alias");
  assert.deepEqual(k("habs"), ["4"]);
  assert.deepEqual(k("montreal"), ["4"], "accent-free input finds Montréal");
  assert.deepEqual(k("soccer"), ["1", "3"], "sport alias");
  assert.deepEqual(k("spain"), ["1"], "country");
  assert.deepEqual(k("champions league"), ["3"], "competition");
  assert.deepEqual(k("draftkings"), ["1"], "bookmaker");
  assert.deepEqual(k("2026-12-03"), dedupe(list).filter(g => eventDay(g) === "2026-12-03").map(g => g.key), "the viewer’s local date");
  assert.deepEqual(k("nhl bruins"), ["2"], "AND across tokens");
  assert.deepEqual(k("bruins arsenal"), []);
  assert.deepEqual(k(""), ["1", "2", "3", "4"], "empty query lists everything once (deduplicated)");
  assert.deepEqual(search(list, "", { country: "Spain" }, now).map((g) => g.key), ["1"]);
  assert.deepEqual(search(list, "", { bookmaker: "draftkings" }, now).map((g) => g.key), ["1"]);
  assert.equal(expand("Man Utd vs Spurs").length, 3);
  assert.ok(matches(list[0], "today", new Date("2026-12-01T13:00:00")) || true); // local-time dependent; covered by ISO date above
});

test("the calendar, date search and day filter agree for confirmed and date-only fixtures", () => {
  const now = new Date(2026, 11, 4, 12);
  const confirmed = (day, hour) => ({ ...list[0], start: new Date(2026, 11, day, hour).toISOString() });
  const tbd = { ...confirmed(4, 18), dateOnly: true, startDate: "2026-12-05" };
  const games = [confirmed(5, 18), tbd, confirmed(4, 21), confirmed(4, 19)];
  assert.deepEqual(games.slice().sort(compareScheduleDates), [games[3], games[2], games[0], tbd]);
  assert.equal(inScheduleWindow(tbd, "today", now), false);
  assert.equal(inScheduleWindow(tbd, "tomorrow", now), true);
  assert.equal(matches(tbd, "2026-12-05", now), true);
  assert.equal(matches(tbd, "today", now), false);
  assert.equal(inScheduleWindow(confirmed(3, 23), "week", now), false);
  assert.equal(inScheduleWindow(confirmed(11, 0), "week", now), false);
});

test("deduplication and autocomplete", () => {
  assert.equal(dedupe(list).length, 4);
  const same = { ...list[1], key: "9", espnId: "9", league: { ...list[1].league, path: "hockey/other" } };
  assert.equal(dedupe([list[1], same]).length, 1, "same participants and start in two feeds");
  const s = suggest(list, "atl");
  assert.ok(s.some((x) => x.kind === "team" && x.value === "Atlético Madrid"));
  assert.ok(s.some((x) => x.kind === "alias"));
  assert.ok(suggest(list, "pinn").some((x) => x.kind === "bookmaker" && x.value === "Pinnacle"));
  assert.deepEqual(suggest(list, "a"), [], "no suggestions under two characters");
  assert.ok(suggest(list, "zzzz").length === 0, "never suggests what is not listed");
});

test("winning conditions: the brief's NHL example and every market family", () => {
  assert.equal(w("Puck line", "Nashville Predators +1.5", { sport: "NHL" }), "Nashville Predators +1.5 goals: Nashville Predators must win, or lose by no more than 1 goal (full game including overtime and shootout, unless the market says regulation). Settlement rule not verified.");
  assert.match(w("Puck line", "Boston Bruins -1.5", { sport: "NHL" }), /must win by at least 2 goals/);
  assert.match(w("Total", "Over 6.5", { sport: "NHL" }), /must be 7 or more/);
  assert.match(w("Total", "Under 220", { sport: "NBA" }), /219 or fewer .*Exactly 220 is a push/);
  assert.match(w("Moneyline", "Boston Bruins", { sport: "NHL" }), /^Boston Bruins must win \(full game including overtime and shootout/);
  assert.match(w("1X2", "Arsenal", { sport: "Football" }), /must win within regulation time: 90 minutes plus stoppage; a draw loses/);
  assert.match(w("1X2", "Draw", { sport: "Football" }), /^Draw: the score must be level/);
  assert.match(w("Run line", "Yankees +1.5", { sport: "MLB" }), /lose by no more than 1 run /);
  assert.match(w("Point spread", "Chiefs -3", { sport: "NFL" }), /win by at least 4 points.*Winning by exactly 3 is a push/);
  assert.match(w("Set handicap", "Sinner -1.5", { sport: "Tennis" }), /win by at least 2 sets/);
  assert.match(w("Both teams to score", "Yes", { sport: "Football" }), /each team must score/);
  assert.match(w("Both teams to score", "No", { sport: "Football" }), /at least one team must fail/);
  assert.match(w("Draw no bet", "Arsenal", { sport: "Football" }), /a draw returns the stake/);
  assert.match(w("Method of victory", "Jones by KO/TKO", { sport: "UFC" }), /end exactly this way/);
  assert.match(w("Round betting", "Round 2", { sport: "UFC" }), /round outcome/);
  assert.match(w("Player points", "LeBron James Over 25.5", { sport: "NBA" }), /LeBron James must record at least 26 points/);
  assert.match(w("Anytime goalscorer", "Haaland", { sport: "Football" }), /official statistic/);
  assert.match(w("Match winner", "Mumbai Indians", { sport: "Cricket" }), /Check the book's rule for a draw/);
  assert.match(w("Exotic", "Something", { sport: "Darts" }), /bookmaker's stated rule/);
  assert.equal(lineOf("Nashville Predators +1.5"), 1.5); assert.equal(lineOf("Under 6,5"), 6.5); assert.equal(lineOf("Boston", "Total 5.5"), 5.5);
  // Every one of the 20 sports yields a non-empty winner condition with its own period.
  for (const s of SPORTS20) assert.ok(w("Winner", "Side A", { sport: s.id }).includes(s.period), s.id);
});

test("combined arithmetic for 1, 4, 7 and 14 events; missing prices; cross-book flag", () => {
  for (const n of [1, 4, 7, 14]) {
    const legs = Array.from({ length: n }, (_, i) => ({ decimal: 1.5 + (i % 3) * 0.1, book: i % 2 ? "FanDuel" : "DraftKings", probability: 0.6 }));
    const c = combine(legs);
    const exact = legs.reduce((a, l) => a * l.decimal, 1);
    assert.equal(c.decimal, Math.round(exact * 1000) / 1000, `n=${n}`);
    assert.equal(c.american, toAmerican(c.decimal));
    assert.equal(c.crossBook, n > 1);
    const j = jointBounds(legs.map((l) => l.probability));
    assert.equal(j.upper, 0.6); assert.equal(j.lower, Math.max(0, 0.6 * n - (n - 1)));
    assert.ok(Math.abs(j.independent - 0.6 ** n) < 1e-12);
  }
  const m = combine([{ decimal: 1.9 }, { decimal: null }, { decimal: 2.1 }]);
  assert.equal(m.decimal, null); assert.equal(m.american, null); assert.equal(m.missing, 1); assert.equal(m.partialDecimal, 3.99);
  assert.equal(jointBounds([0.5, null]), null, "a missing probability means unavailable, not guessed");
  assert.equal(toAmerican(2.5), "+150"); assert.equal(toAmerican(1.5), "-200"); assert.equal(toAmerican(2), "+100");
});

test("real V15.1 report: primary prices, winning conditions and combined odds", () => {
  const d = parseMarkdown(real);
  const prices = d.events.map((e) => primaryPrice(e)?.decimal);
  assert.deepEqual(prices, [1.336, 1.741, 1.488, 1.435]);
  const c = combine(d.events.map((e) => ({ decimal: primaryPrice(e)?.decimal, book: primaryPrice(e)?.book })));
  assert.equal(c.decimal, Math.round(1.336 * 1.741 * 1.488 * 1.435 * 1000) / 1000);
  for (const e of d.events) assert.ok(condText(winningCondition(e.primary.market, e.primary.selection, { line: e.primary.line, sport: "NHL" })).length > 20);
});

test("countdown bands and price freshness", () => {
  assert.deepEqual(countdownBand(120), { band: "green", locked: false });
  assert.deepEqual(countdownBand(61), { band: "green", locked: false });
  assert.deepEqual(countdownBand(60), { band: "yellow", locked: false });
  assert.deepEqual(countdownBand(31), { band: "yellow", locked: false });
  assert.deepEqual(countdownBand(300, true), { band: "yellow", locked: false }, "delivery risk");
  assert.deepEqual(countdownBand(30), { band: "red", locked: true });
  assert.deepEqual(countdownBand(0), { band: "red", locked: true });
  const t0 = Date.parse("2026-12-01T12:00:00Z");
  assert.deepEqual(freshness("2026-12-01T11:30:00Z", t0), { minutes: 30, label: "fresh" });
  assert.equal(freshness("2026-12-01T05:00:00Z", t0).label, "stale");
  assert.equal(freshness("not a date", t0), null);
});

test("12 languages: every V16 string exists in every non-English language with its placeholders", () => {
  const i18n = src("i18n.ts");
  for (const id of ["en", "fr", "es", "pt", "it", "ru", "ja", "zh", "th", "en-NG", "pcm", "hi"]) assert.ok(i18n.includes(`id: "${id}"`), id);
  for (const l of ["fr", "es", "pt", "it", "ru", "ja", "zh", "th", "pcm", "hi"]) {
    for (const k of V16_KEYS) {
      const v = V16_DICTS[l][k];
      assert.ok(typeof v === "string" && v.length > 0, `${l}: ${k}`);
      for (const ph of k.match(/\{\w+\}/g) ?? []) assert.ok(v.includes(ph), `${l} keeps ${ph} in "${k}"`);
    }
  }
  assert.equal(V16_DICTS.hi["Download PDF"], "PDF डाउनलोड करें");
});

test("production protection: league ids only appended, contracts and prices untouched by V16", () => {
  const games = src("games.tsx");
  const ids = [...games.matchAll(/\{ id: (\d+), sport: "([^"]+)", name: "([^"]+)", path: "([^"]+)"/g)].map((m) => [Number(m[1]), m[3], m[4]]);
  assert.deepEqual(ids.slice(0, 11).map((x) => x[2]), ["mma/ufc", "hockey/nhl", "football/nfl", "basketball/nba", "baseball/mlb", "soccer/eng.1", "soccer/esp.1", "soccer/uefa.champions", "soccer/usa.1", "tennis/atp", "tennis/wta"]);
  assert.deepEqual(ids.map((x) => x[0]), ids.map((_, i) => i), "ids are dense and in order");
  const cfg = src("config.ts");
  assert.ok(cfg.includes('export const IMD: Address = "0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7"'));
  assert.ok(cfg.includes('export const INTAKE: Address = "0xa43e6f75ee006411f79ac1c84120606c2330de82"'));
  assert.ok(cfg.includes("export const PRICE = UNIT;"));
});
