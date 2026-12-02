// V17: the two-stage brief these tests pin is now legacyJobBody (kept for the old-versus-new comparison); the sent
// single-stage brief is covered by tests/v17.test.mjs.
// V16.4 regressions: the deterministic research-request generator (6,999-character hard cap on the serialized payload,
// 6,500 target), shared + selected-sport protocols once each, the refused 14-event body of block 26530964, repeats.
// Run from web/: node --test tests/v164.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v164-"));
const load = async (rel) => { const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" }); const f = join(dir, rel.replace(/\W+/g, "_") + ".mjs"); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href); };
const O = await load("../src/orders.ts");
const { eventsOf } = await load("../src/swarm.ts");
const { purchasedEventIds } = await load("../src/engine/report.ts");

// Mixed slip: the six sports the brief names for testing plus the core ones.
const L = [["MLB", "baseball/mlb", "MLB"], ["IPL", "bbs/cricket", "Cricket"], ["WBO Heavyweight title", "openboxing/boxing", "Boxing"], ["CEV Champions League", "bbs/volleyball", "Volleyball"],
  ["PGA Tour", "golf/pga", "Golf"], ["Formula 1", "racing/f1", "Motorsports"], ["NHL", "hockey/nhl", "NHL"], ["Premier League", "soccer/eng.1", "Football"], ["NBA", "basketball/nba", "NBA"], ["NFL", "football/nfl", "NFL"],
  ["ATP", "tennis/atp", "Tennis"], ["UFC", "mma/ufc", "MMA"]];
const NAMES = [["Toronto Blue Jays", "New York Yankees"], ["Mumbai Indians", "Chennai Super Kings"], ["Oleksandr Usyk", "Daniel Dubois"], ["Sir Sicoma Monini Perugia", "Itas Trentino"], ["Scottie Scheffler", "Rory McIlroy"], ["Max Verstappen", "Lando Norris"], ["Vancouver Canucks", "Boston Bruins"], ["Manchester City", "Liverpool"], ["Boston Celtics", "Los Angeles Lakers"], ["Kansas City Chiefs", "Buffalo Bills"], ["Carlos Alcaraz", "Jannik Sinner"], ["Israel Adesanya", "Sharabutdin Magomedov"]];
const mk = (i) => { const [name, path, sport] = L[i % L.length]; const [a, b] = NAMES[i % NAMES.length]; return { key: `${path}:${401000000 + i}`, label: `${a} vs ${b}`, league: { name, path, sport }, start: new Date(Date.parse("2026-12-05T18:00:00Z") + i * 36e5).toISOString(), espnId: String(401000000 + i), competitors: [], odds: i % 3 ? undefined : { provider: "DraftKings", home: -150, away: 130, details: "X -1.5", overUnder: 5.5 } }; };
const FEEDBACK = "value picks 3 won, 2 lost, 25 void or no pick; most-probable-winner calls 12/20; Brier 0.186. Over-confident on road favourites.";

test("V16.4: 1/4/7/10/14 mixed events (Baseball, Cricket, Boxing, Volleyball, Golf, Motorsports, ...) fit the 6,999 hard cap on the serialized payload, in every language", () => {
  for (const lang of ["en", "fr", "hi", "ja"]) for (const n of [1, 4, 7, 10, 14]) {
    const games = Array.from({ length: n }, (_, i) => mk(i));
    const j = O.legacyJobBody(games, "", FEEDBACK, lang);
    assert.ok(j.fits, `${lang}/${n} fits (${JSON.stringify(j.limits)})`);
    assert.ok([...j.body].length <= 6999, `${lang}/${n}: serialized ${[...j.body].length}`);
    assert.equal(j.limits.chars, [...j.body].length, "the cap is measured on the exact serialized payload");
    if (lang === "en" && n < 14) assert.ok(j.limits.chars <= O.TOTAL_TARGET, `${n} meets the 6,500 target: ${j.limits.chars}`);
    assert.equal(O.validatePayload(j.body, n), null, `${lang}/${n} passes the pre-payment validation`);
    const ev = eventsOf(j.body); assert.equal(ev.length, n, "every event in the objective");
    assert.deepEqual(purchasedEventIds(j.body).sort(), games.map((g) => g.espnId).sort(), "the settlement parser still reads every event id");
    for (const g of games) assert.ok(j.body.includes(g.label) && j.body.includes(g.league.name), `teams/athletes + league of ${g.label}`);
    const objective = JSON.parse(j.body).objective;
    // Shared protocol once; each selected sport's protocol once.
    assert.equal((objective.match(/Shared protocol/g) ?? []).length, 1, "shared protocol exactly once");
    for (const s of new Set(games.map((g) => g.league.sport))) {
      const name = { MLB: "Baseball", NHL: "Hockey", NBA: "Basketball", NFL: "American football" }[s] ?? s;
      assert.equal((objective.match(new RegExp(`(?:^|\\n)${name}(?: protocol)?:`, "g")) ?? []).length, 1, `${name} protocol once (${lang}/${n})`);
    }
    if (lang !== "en") assert.match(objective, new RegExp(`\\(${lang}\\)|Language ${lang} `), "report language carried");
    assert.match(objective, /Brier 0\.186/, "verified historical feedback retained");
    for (const w of ["H2H", "injuries", "lineups", "counter-evidence", "Alternatives", "rumours", "weakest", "highest win probability", "15%", "settle", "insufficient evidence".slice(0, 21)]) assert.ok(j.body.includes(w), `${lang}/${n} keeps "${w}"`);
  }
});

test("V16.4: sport-specific research the brief names is in the request", () => {
  const want = { NHL: ["GSAx", "xG", "special teams", "goalies"], Football: ["pressing", "set pieces", "xG"], NBA: ["pace", "usage"], NFL: ["EPA", "QB", "pressure"], Tennis: ["surface", "Elo", "serve/return"],
    MMA: ["grappling", "reach", "cardio", "weight"], Boxing: ["striking", "reach", "cardio"], MLB: ["pitchers", "FIP", "bullpen", "splits"], Cricket: ["format", "pitch", "toss", "batting", "bowling"],
    Volleyball: ["attack", "reception"], Golf: ["strokes gained"], Motorsports: ["pace", "tyres", "reliability"] };
  const j = O.legacyJobBody(Array.from({ length: 12 }, (_, i) => mk(i)), "", FEEDBACK, "en");
  for (const [s, words] of Object.entries(want)) for (const w of words) assert.ok(j.body.includes(w), `${s}: ${w}`);
});

test("V16.4: the 14-event body refused at block 26530964 (11,115 bytes) is blocked; the same selection now builds under 6,999", () => {
  const old = readFileSync(join(here, "fixtures/refused-block-26530964.body.txt"), "utf8");
  assert.equal(Buffer.byteLength(old), 11115);
  assert.notEqual(O.validatePayload(old), null, "the oversized legacy body would be refused before payment");
  const ev = eventsOf(old); assert.equal(ev.length, 14);
  const games = ev.map((e, i) => ({ key: `${e.path}:${e.espnId}`, label: e.label, league: { name: e.league, path: e.path, sport: "MMA" }, start: e.start, espnId: e.espnId, competitors: [] }));
  const j = O.legacyJobBody(games, "", FEEDBACK, "en");
  assert.ok(j.fits && j.limits.chars <= 6999, JSON.stringify(j.limits));
  assert.equal(O.validatePayload(j.body, 14), null);
});

test("V16.4: an oversized payload is blocked with the measured size; malformed payloads never pass", () => {
  const j = O.legacyJobBody([mk(0)], "", "", "en");
  const big = JSON.parse(j.body); big.objective += "\n" + "x".repeat(7000);
  assert.match(O.validatePayload(JSON.stringify(big)), /limit is 6999/);
  assert.notEqual(O.validatePayload("not json"), null);
  assert.notEqual(O.validatePayload(JSON.stringify({ objective: "x", shape: "chain", steps: [] })), null);
  assert.notEqual(O.validatePayload(j.body, 2), null, "event count must equal the selection");
  // A pathological slip (14 events, 12 sports, very long names, Hindi) is blocked rather than sent over the cap.
  const long = Array.from({ length: 14 }, (_, i) => ({ ...mk(i), label: `${"Very Long Team Name ".repeat(4)}${i} vs ${"Another Long Team Name ".repeat(4)}${i}` }));
  const jl = O.legacyJobBody(long, "", FEEDBACK, "hi");
  assert.equal(jl.fits, false); assert.ok(jl.limits.chars > 6999);
});

test("V16.4: identical selections in other wallets and intentional fresh research by the same wallet; duplicate clicks share one id", () => {
  const g = [mk(1), mk(2), mk(5)];
  assert.equal(O.legacyJobBody(g).slipId, O.legacyJobBody(g).slipId);
  assert.notEqual(O.legacyJobBody(g, "", "", "en", 2).slipId, O.legacyJobBody(g).slipId);
  assert.equal(O.selectionIdOfBody(O.legacyJobBody(g, "", "", "en", 2).body), O.legacyJobBody(g, "", "", "en", 2).slipId);
  assert.match(JSON.parse(O.legacyJobBody(g, "", "", "en", 2).body).objective, /Fresh research request #2/);
});
