// V17: the two-stage brief these tests pin is now legacyJobBody (kept for the old-versus-new comparison); the sent
// single-stage brief is covered by tests/v17.test.mjs.
// V16.3 regressions: request length (1/4/7/10/14 mixed), repeat purchases, runtime switch file, Worker events selectable,
// priority feed parsers (boxing never wrestling), outage vs empty. Run: node --test --experimental-strip-types tests/v163.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v163-"));
const load = async (rel) => { const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" }); const f = join(dir, rel.replace(/\W+/g, "_") + ".mjs"); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href); };
const { legacyJobBody: jobBody, selectionIdOfBody, TOTAL_TARGET, TOTAL_MAX, admissionDecision } = await load("../src/orders.ts");
const { parseRuntime } = await load("../src/config.ts");
const P = await import("../worker/src/providers.ts");
const L = [["UFC", "mma/ufc", "MMA"], ["NBA", "basketball/nba", "NBA"], ["Premier League", "soccer/eng.1", "Football"], ["ATP", "tennis/atp", "Tennis"], ["NHL", "hockey/nhl", "NHL"], ["IPL", "bbs/cricket", "Cricket"], ["NPB", "oddsapi/baseball", "MLB"], ["WBO Heavyweight title", "openboxing/boxing", "Boxing"]];
const mk = (i) => { const [name, path, sport] = L[i % L.length]; return { key: `${path}:${9000 + i}`, label: `Team Alpha ${i} vs Team Bravo ${i}`, league: { name, path, sport }, start: new Date(Date.parse("2026-12-05T18:00:00Z") + i * 36e5).toISOString(), espnId: String(9000 + i), competitors: [], odds: { provider: "DraftKings", home: -150, away: 130, details: "X -1.5", overUnder: 5.5 } }; };
test("V16.3: 1/4/7/10/14 mixed events stay within the 6,500 target and never above 7,000 (objective + both stages)", () => {
  for (const n of [1, 4, 7, 10, 14]) {
    const j = jobBody(Array.from({ length: n }, (_, i) => mk(i)), "", "Settled 12: 7 correct. Over-confident on favourites.", "fr");
    assert.ok(j.fits, `${n} fits`); assert.ok(j.limits.total <= TOTAL_TARGET, `${n}: ${j.limits.total}`); assert.ok(j.limits.total <= TOTAL_MAX);
    const b = JSON.parse(j.body); assert.equal(b.objective.length + b.steps[0].objective.length + b.steps[1].objective.length, j.limits.total, "measured on the serialized request");
    assert.equal((b.objective.match(/\n\d+\. \[/g) ?? []).length, n, "every event is in the objective");
    assert.match(b.objective, /French/); for (const w of ["injuries", "lineups", "form", "counter-evidence", "Alternatives", "tactics", "fatigue", "motivation"]) assert.ok(j.body.toLowerCase().includes(w.toLowerCase()), w);
  }
});
test("V16.3: idempotency per attempt; an intentional fresh request by the same wallet is a new order id; other wallets may buy the same selection", () => {
  const g = [mk(0), mk(5), mk(7)];
  const a1 = jobBody(g), a1b = jobBody(g), a2 = jobBody(g, "", "", "en", 2), a3 = jobBody(g, "", "", "en", 3);
  assert.equal(a1.slipId, a1b.slipId, "same attempt = same id (duplicate click or reload cannot pay twice)");
  assert.notEqual(a1.slipId, a2.slipId); assert.notEqual(a2.slipId, a3.slipId);
  assert.equal(selectionIdOfBody(a2.body), a2.slipId, "the on-chain duplicate scan recomputes the attempt id from the body");
  assert.equal(selectionIdOfBody(a1.body), a1.slipId);
  assert.match(JSON.parse(a2.body).objective, /Fresh research request #2/);
});
test("V16.3: admission approval needs the affirmative live plan; malformed answers stay closed", () => {
  assert.deepEqual(admissionDecision({ action: "job.open", kind: "report", plan: [{ title: "R", skill: "research-report", stage: 0 }], blockers: [] }), { ok: true, plan: 1 });
  for (const bad of [null, [], {}, { ok: false }, { error: "x" }, { action: "job.open", kind: "report", plan: [], blockers: [] }, { action: "job.open", plan: [{}], blockers: [] }, "<html>"]) assert.equal(admissionDecision(bad), null);
  assert.equal(admissionDecision({ action: "job.open", kind: "report", plan: [{ title: "R", skill: "s", stage: 0 }], blockers: [{ code: "objective_too_large" }] }).ok, false);
});
test("V16.3: runtime switch file fails closed", () => {
  assert.deepEqual(parseRuntime({ workerUrl: "", paidResearchOpen: false }), { workerUrl: null, paidResearchOpen: false });
  assert.deepEqual(parseRuntime({ workerUrl: "https://imd-picks-settlement.example.workers.dev/", paidResearchOpen: true }), { workerUrl: "https://imd-picks-settlement.example.workers.dev", paidResearchOpen: true });
  assert.equal(parseRuntime({ workerUrl: "", paidResearchOpen: true }).paidResearchOpen, false, "no Worker = closed");
  for (const bad of [null, [], { workerUrl: "http://x.dev" }, { workerUrl: "javascript:alert(1)" }, { paidResearchOpen: "true" }]) assert.equal(parseRuntime(bad), null);
});
test("V16.3: boxing feeds never take wrestling; Odds API and OpenBoxing parse to stable ids; date-only bouts are flagged", () => {
  const at = "2026-12-01T00:00:00Z";
  const o = P.parseOddsEvents([{ id: "abc", sport_key: "boxing_boxing", sport_title: "Boxing", commence_time: "2026-12-06T22:00:00Z", home_team: "Fighter A", away_team: "Fighter B", bookmakers: [{ title: "Pinnacle", last_update: "2026-12-01T10:00:00Z", markets: [{ key: "h2h", outcomes: [{ name: "Fighter A", price: 1.5 }, { name: "Fighter B", price: 2.7 }] }] }] }, { id: "w", sport_key: "wrestling_wwe", commence_time: "2026-12-06T22:00:00Z", home_team: "X", away_team: "Y" }], at);
  assert.equal(o.length, 1); assert.equal(o[0].id, "boxing:oddsapi:abc"); assert.deepEqual([o[0].odds.home, o[0].odds.away], [-200, 170]);
  const b = P.parseOpenBoxing([{ boutId: 7292, date: "2027-01-30", status: "SCHEDULED", boxers: { boxerA: { name: { first: "Daniel", last: "Dubois" } }, boxerB: { name: { first: "Joseph", last: "Parker" } } }, weight: { class: "Heavyweight" }, titles: [{ org: { name: { abbreviation: "WBO" } } }] }, { boutId: 1, date: "2020-01-01", status: "FINISHED" }], at);
  assert.equal(b.length, 1); assert.equal(b[0].dateOnly, true); assert.equal(b[0].league, "WBO Heavyweight title");
  // V16.5: Big Balls Data and SportStatsAPI were removed from the sync (docs/api-backup/); only The Odds API and OpenBoxing remain keyed/keyless priority feeds.
  assert.equal(P.parseBbs, undefined); assert.equal(P.parseSportStats, undefined);
  assert.deepEqual(Object.keys(P.providerState({})).sort(), ["oddsapi", "openboxing"]);
  assert.equal(P.jobsFor({ BBS_API_KEY: "k", SPORTSTATS_KEY: "k", SPORTSTATS_COMMERCIAL_OK: "true" }, 2, "2026-12-01", "2026-12-14", [], () => false).length, 0, "removed feeds never run");
  const bb = [{ id: "cricket:bbs:9", sport: "cricket", league: "IPL", name: "MI vs CSK", startUtc: "2026-12-07T14:00:00.000Z", participants: ["MI", "CSK"], source: "Big Balls Data", sourceUrl: "https://bigballsdata.com/", fetchedAt: at }];
  assert.equal(P.crossDedup([...bb, { ...bb[0], id: "cricket:oddsapi:z", source: "The Odds API" }]).length, 1);
});
