// Synthetic KHL request fixtures only. No job, payment, schedule or odds request is made.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const store = new Map();
globalThis.localStorage ??= { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
globalThis.document ??= { documentElement: {} };
const dir = mkdtempSync(join(tmpdir(), "imd-khl-research-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const output = await build({ stdin: { contents: `
  export * as O from "./src/orders";
  export { KHL_RESEARCH_BRIEF } from "./src/sports";
  export { sportKey } from "./src/forecastReview";
  export { purchasedEvents, prefixFits, validateBundle } from "./src/engine/report";
  export { buildDoc } from "./src/reportdoc";
  export { makeResearchCoupon } from "./src/researchRequest";
  export { featuredFight } from "./src/boxingCards";
`, resolveDir: fileURLToPath(new URL("../", import.meta.url)), loader: "ts" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error",
  define: { "import.meta.env": "{}" }, jsx: "automatic",
  loader: { ".woff2": "empty", ".webp": "empty", ".jpg": "empty", ".css": "empty" } });
const file = join(dir, "khl.mjs");
writeFileSync(file, output.outputFiles[0].text);
const { O, KHL_RESEARCH_BRIEF, sportKey, purchasedEvents, prefixFits, validateBundle, buildDoc, makeResearchCoupon, featuredFight } = await import(pathToFileURL(file));

const start = "2030-02-02T16:30:00.000Z", at = "2030-02-01T12:00:00.000Z";
const league = { id: 36, sport: "KHL", name: "KHL", path: "tsdb/khl", teams: true, optional: true };
const game = (i = 0, lg = league) => ({
  key: `${lg.path}:${3000000 + i}`, espnId: String(3000000 + i), league: lg,
  label: `Synthetic Visiting Club ${i + 1} at Synthetic Home Club ${i + 1}`, title: lg.name, start,
  competitors: [{ name: `Synthetic Visiting Club ${i + 1}`, side: "away" }, { name: `Synthetic Home Club ${i + 1}`, side: "home" }],
  source: lg.path === "tsdb/khl" ? "TheSportsDB" : "ESPN",
});

test("scheduled KHL briefs retain league-specific evidence and provider identity at every size and language", () => {
  const levels = new Set();
  for (const n of [1, 4, 5, 9, 10, 14]) for (const lang of Object.keys(O.REPORT_LANGS)) {
    const games = Array.from({ length: n }, (_, i) => game(i));
    const question = n === 14 ? "a".repeat(280) : "";
    const job = O.jobBody(games, question, "hockey 80 70/60", lang, 2);
    assert.equal(job.fits, true, `${n}/${lang}: ${O.validatePayload(job.body, n)}`);
    assert.ok(O.charCount(job.body) <= 6999, `${n}/${lang}`);
    assert.equal(O.validatePayload(job.body, n), null);
    const body = JSON.parse(job.body);
    assert.ok(body.steps[0].objective.includes(KHL_RESEARCH_BRIEF), `${n}/${lang} mandatory evidence guard`);
    assert.match(body.objective, /tsdb\/khl <id> -> tsdb:espn:<id>; event\.sport=KHL/);
    assert.ok(!job.body.includes("hockey 80 70/60"), "unseparated hockey calibration is omitted for KHL");
    assert.ok(!body.objective.includes("NHL moneyline"), "market guidance covers this league");
    assert.equal(O.questionOf(job.body), question);
    assert.deepEqual(purchasedEvents(job.body).map(e => [e.path, e.id, e.league]), games.map(g => [g.league.path, g.espnId, g.league.name]));
    assert.equal(O.selectionIdOfBody(job.body), job.slipId);
    levels.add(job.level);
  }
  assert.ok(levels.size >= 2, "exercise both roomier and compact serialized requests");
});

test("a mixed NHL/KHL order preserves independent provider IDs and existing NHL-only behavior", () => {
  const nhl = game(0, { id: 1, sport: "NHL", name: "NHL", path: "hockey/nhl", teams: true });
  const khl = game(0);
  assert.equal(sportKey(khl.league.path, khl.league.sport), "hockey");
  const job = O.jobBody([nhl, khl]);
  assert.equal(job.fits, true);
  assert.deepEqual(purchasedEvents(job.body).map(e => [e.path, e.id, e.league]), [["hockey/nhl", "3000000", "NHL"], ["tsdb/khl", "3000000", "KHL"]]);
  assert.equal(O.selectionIdOfBody(job.body), job.slipId);
  assert.equal(O.jobBody([khl, nhl]).slipId, job.slipId);
  assert.notEqual(O.jobBody([nhl]).slipId, O.jobBody([khl]).slipId);
  const original = O.jobBody([nhl], "", "hockey 80 70/60");
  assert.ok(original.body.includes("hockey 80 70/60"));
  assert.ok(original.body.includes("NHL moneyline"));
  assert.ok(!original.body.includes(KHL_RESEARCH_BRIEF));
});

test("fourteen-event KHL and custom-boxing requests preserve provider identity and the full question in every language", t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-24T12:00:00Z"));
  const boxing = makeResearchCoupon([featuredFight]).games[0];
  const nhl = game(15, { id: 1, sport: "NHL", name: "NHL", path: "hockey/nhl", teams: true });
  const games = [boxing, nhl, ...Array.from({ length: 12 }, (_, i) => game(i))];
  for (const lang of Object.keys(O.REPORT_LANGS)) for (const question of ["a".repeat(280), "ह".repeat(280)]) {
    const job = O.jobBody(games, question, "hockey 80 70/60", lang, 2);
    assert.equal(job.fits, true, `${lang}: ${O.validatePayload(job.body, 14)}`);
    assert.equal(O.validatePayload(job.body, 14), null);
    assert.ok(O.charCount(job.body) <= 6999);
    const body = JSON.parse(job.body);
    assert.match(body.objective, /tsdb\/khl 7 → tsdb:espn:7 \(KHL\/TheSportsDB\)/);
    assert.ok(body.steps[0].objective.includes(KHL_RESEARCH_BRIEF));
    assert.ok(!job.body.includes("hockey 80 70/60"));
    assert.equal(O.questionOf(job.body), question);
    assert.equal(O.selectionIdOfBody(job.body), job.slipId);
    const purchased = purchasedEvents(job.body);
    assert.equal(purchased.length, 14);
    assert.equal(purchased.filter(e => e.path === "tsdb/khl").length, 12);
    assert.equal(purchased.filter(e => e.path === "hockey/nhl").length, 1);
    const research = purchased.filter(e => e.provider === "research");
    assert.equal(research.length, 1);
    assert.equal(research[0].path, "research/boxing");
    assert.deepEqual(research[0].research, boxing.research);
  }
});

function report(g) {
  const url = "https://example.org/khl-synthetic-evidence";
  const sides = g.competitors;
  return { schema: "imd-picks.report/5", reportId: "synthetic-khl", modelVersion: "offline-test", createdAt: at,
    event: { id: `tsdb:espn:${g.espnId}`, sport: "KHL", name: g.label, start: g.start, participants: sides.map((s, i) => ({ id: String(i), name: s.name })) },
    markets: [{ id: "winner", kind: "winner", label: "Match winner", period: "Full game", settlement: "Including overtime and shootout",
      outcomes: sides.map((s, i) => ({ id: String(i), label: s.name, p: i === 0 ? .6 : .4, interval: i === 0 ? [.5, .7] : [.3, .5], why: "Synthetic outcome reason" })),
      mostLikely: "0", bestValue: null, confidence: "low", evidenceQuality: "limited", verdict: "probability-only",
      supporting: ["Synthetic observation"], opposing: ["Synthetic counter-evidence"], risks: ["No observed bookmaker prices"] }],
    primary: { marketId: "winner", outcomeId: "0", why: "Synthetic primary reason", tier: "forecast-only" },
    alternatives: [{ rank: 2, marketId: "winner", outcomeId: "1", why: "Synthetic alternative reason", tier: "forecast-only" }],
    coverage: [{ market: "Match winner", status: "analysed", reason: "Synthetic fixture" }],
    eventVerdict: "FORECAST ONLY", overallRisk: "HIGH", sources: [{ url, fetchedAt: at, kind: "stats" }],
    agents: [{ role: "reviewer", model: "offline-test", participated: true }], timing: "pre-event", disclaimer: "Synthetic regression fixture." };
}

test("the instructed KHL report identity passes the existing strict reader without namespace relaxation", () => {
  const g = game(), job = O.jobBody([g]), known = O.eventsOfBody(job.body);
  const r = report(g), bundle = { schema: r.schema, reports: [r] };
  const deliveredAtMs = Date.parse(at) + 1000;
  assert.equal(prefixFits(r.event.id, league.path, r.event.sport), true);
  assert.equal(prefixFits(`hockey:espn:${g.espnId}`, league.path, "hockey"), false);
  assert.equal(prefixFits(`tsdb:espn:${g.espnId}`, "hockey/nhl", "KHL"), false);
  const checked = validateBundle(bundle, deliveredAtMs, { requireComplete: true, maxEvents: 1,
    purchased: [g.espnId], purchasedPaths: [league.path] });
  assert.deepEqual(checked.errors, []);
  const doc = buildDoc(undefined, [], { v3: bundle, known, deliveredAtMs });
  assert.equal(doc.problems, undefined);
  assert.equal(doc.events.length, 1);
  assert.equal(doc.events[0].eventId, r.event.id);
  assert.deepEqual(doc.events[0].canon.picks.map(p => [p.selection, p.p]), g.competitors.map((s, i) => [s.name, i === 0 ? .6 : .4]));
});
