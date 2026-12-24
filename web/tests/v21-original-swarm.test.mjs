// V21 regression: the Swarm's ORIGINAL forecasts of job 0189caff-f743-4159-a176-3dbe5b2ff83d (artifact sha256
// 5cdb006c…/cdaaa8d0…, fixtures copied unchanged from api.imd.fun/artifacts) are shown exactly: same primary, odds,
// EV, confidence, alternatives and event order; no site reranking. Run from web/: node --test tests/v21-original-swarm.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v21-"));
const out = await build({ stdin: { contents: `export { buildDoc } from "./src/reportdoc"; export { bundlesFromText, validate } from "./src/engine/report"; export { reportPicks, signed } from "./src/toppicks"; export { jobBody } from "./src/orders";`, resolveDir: join(here, ".."), loader: "ts" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", loader: { ".woff2": "empty", ".webp": "empty", ".jpg": "empty", ".css": "empty" } });
const f = join(dir, "b.mjs"); writeFileSync(f, out.outputFiles[0].text); const m = await import(pathToFileURL(f).href);
const json = readFileSync(join(here, "fixtures/job-0189caff/report.json"), "utf8"), md = readFileSync(join(here, "fixtures/job-0189caff/report.md"), "utf8");
const sha = (s) => createHash("sha256").update(s).digest("hex");
const doc = m.buildDoc(md, [], { v3: m.bundlesFromText(json)[0], deliveredAtMs: Date.parse("2026-12-02T22:40:00Z") });
const s = m.reportPicks(doc);
const byId = (id) => s.events.find((x) => x.e.eventId === id);

test("fixtures are the delivered artifacts, byte for byte", () => {
  assert.equal(sha(readFileSync(join(here, "fixtures/job-0189caff/report.json"))), "5cdb006ce3e0d28e3bade7bf45e7a683f548a0a4ca53d904b2880a068bcf31b8");
  assert.equal(sha(readFileSync(join(here, "fixtures/job-0189caff/report.md"))), "cdaaa8d0a3adf695f53b2b49e9b8e073fcbef4f7b835639fc0dfa95266182b48");
});
test("every structured report validates (uppercase confidence, negative-EV pick)", () => {
  for (const r of m.bundlesFromText(json)[0].reports) assert.deepEqual(m.validate(r).filter((x) => !/deliveredAt/.test(x)), []);
  assert.equal(doc.problems, undefined);
});
test("St. Louis moneyline 60%, 1.740741, EV +4.44%, with the Swarm's two alternatives in order", () => {
  const x = byId("nhl:espn:401892841"), [p, a2, a3] = x.picks;
  assert.equal(p.selection, "St. Louis Blues"); assert.equal(p.market, "Two-way moneyline"); assert.equal(p.p, 0.6);
  assert.equal(p.odds.decimal.toFixed(6), "1.740741"); assert.equal(p.odds.book, "DraftKings"); assert.equal(p.odds.at, "2026-12-02T22:26:41Z");
  assert.equal((p.ev * 100).toFixed(2), "4.44"); assert.equal(p.confidence, "MODERATE"); assert.equal(p.tierStated, "best-value");
  assert.equal(a2.key, "dnb/home"); assert.equal(a2.p, 0.49); assert.equal((a2.ev * 100).toFixed(2), "3.67");
  assert.equal(a3.key, "regulation/home"); assert.equal(a3.odds.decimal, 2.15);
  assert.ok(!x.picks.some((q) => /both teams/i.test(q.market)), "no BTTS substitution");
});
test("Tampa/Montreal under 6.5 66%, 1.55, EV +2.30%, no invented alternatives", () => {
  const x = byId("nhl:espn:401892840"), p = x.picks[0];
  assert.equal(p.key, "total-6.5/under"); assert.equal(p.selection, "Under 6.5"); assert.equal(p.p, 0.66); assert.equal(p.odds.decimal, 1.55);
  assert.equal((p.ev * 100).toFixed(2), "2.30"); assert.equal(p.confidence, "LOW"); assert.equal(x.picks.length, 1);
});
test("Utah +1.5 76%, 1.289017, EV -2.03% shown as delivered with a negative-value caution", () => {
  const x = byId("nhl:espn:401892842"), p = x.picks[0];
  assert.equal(p.key, "alternate-puck-line/home-plus"); assert.equal(p.p, 0.76); assert.equal(p.odds.decimal.toFixed(6), "1.289017");
  assert.equal((p.ev * 100).toFixed(2), "-2.03"); assert.equal(m.signed(p.ev), "−2.0%"); assert.ok(p.cautions.some((c) => /negative expected value/.test(c.k)));
  assert.equal(x.e.canon.eventVerdict, "BET");
});
test("events keep the Swarm's own ranking (summary.rankedEventIds)", () => {
  assert.deepEqual(s.events.map((x) => x.e.eventId), ["nhl:espn:401892841", "nhl:espn:401892840", "nhl:espn:401892842"]);
});
test("research fields beyond the core schema are recovered as labelled notes", () => {
  const e = byId("nhl:espn:401892841").e;
  for (const l of ["Statistics and form", "Goaltending", "Injuries and availability", "Counter-evidence", "Price movement", "Reviewer challenges"]) assert.ok(e.notes.some((n) => n.label === l), l);
  assert.ok(doc.swarm.parlay && doc.swarm.parlay.observedPrice === null);
});
test("brief v8: no git commits, forecast rule, alternatives in schema, within limits for 1-14 events", () => {
  const mk = (i) => ({ key: `hockey/nhl:${i}`, label: `Team A${i} at Team B${i}`, start: "2026-12-10T00:30:00Z", espnId: String(400000 + i), league: { name: "NHL", path: "hockey/nhl", sport: "hockey" } });
  for (const n of [1, 4, 9, 14]) {
    const r = m.jobBody(Array.from({ length: n }, (_, i) => mk(i)));
    assert.ok(r.fits, `fits ${n}`); assert.ok(r.limits.chars <= 6999);
    assert.ok(!/git add|commit,/.test(r.body), "no git commit duty"); assert.match(r.body, /native artifact/); assert.match(r.body, /alternatives/); assert.doesNotMatch(r.body, /NO BET/i); assert.match(r.body, /FORECAST ONLY/); assert.match(r.body, /try 2 books/); assert.match(r.body, /retry (each )?missing primary quote/i); assert.match(r.body, /(preserve|keep) pick/i);
  }
});

test("explicitly withheld EV keeps the structured forecast and quoted odds", () => {
  const bundle = m.bundlesFromText(json)[0];
  const report = bundle.reports.find((entry) => entry.event.id === "nhl:espn:401892840");
  const market = report.markets.find((entry) => entry.id === report.primary.marketId);
  for (const outcome of market.outcomes) {
    delete outcome.settle;
    outcome.ev = null;
    outcome.evUnavailableReason = "The quoted midpoint settlement is unresolved.";
  }
  assert.deepEqual(m.validate(report).filter((error) => !/deliveredAt/.test(error)), []);
  const updated = m.buildDoc(md, [], { v3: bundle, deliveredAtMs: Date.parse("2026-12-02T22:40:00Z") });
  assert.equal(updated.problems, undefined);
  const event = m.reportPicks(updated).events.find((entry) => entry.e.eventId === report.event.id);
  assert.equal(event.picks[0].p, 0.66);
  assert.equal(event.picks[0].odds.decimal, 1.55);
  assert.equal(event.picks[0].ev, undefined);
  assert.ok(event.e.prices.filter((price) => price.key?.startsWith(market.id + "/")).every((price) => price.ev === undefined && price.settleMissing));

  const outcome = market.outcomes[0];
  delete outcome.evUnavailableReason;
  assert.ok(m.validate(report).includes(market.id + "/" + outcome.id + ": EV wrong"));
  outcome.evUnavailableReason = "The quoted midpoint settlement is unresolved.";
  outcome.ev = 0.99;
  assert.ok(m.validate(report).includes(market.id + "/" + outcome.id + ": EV wrong"));
});

test("structured evidence claims are projected as text for report cards and PDF", () => {
  const bundle = m.bundlesFromText(json)[0];
  const report = bundle.reports.find((entry) => entry.event.id === "nhl:espn:401892840");
  const market = report.markets.find((entry) => entry.id === report.primary.marketId);
  market.supporting = [{ claim: "Observed support", url: "https://example.com/" }, "Legacy support"];
  market.opposing = [{ claim: "Reviewer counter-evidence", urls: ["https://example.com/"] }];
  market.risks = [{ claim: "Named risk" }];
  const updated = m.buildDoc(undefined, [], { v3: bundle, deliveredAtMs: Date.parse("2026-12-02T22:40:00Z") });
  assert.equal(updated.problems, undefined);
  const event = m.reportPicks(updated).events.find((entry) => entry.e.eventId === report.event.id);
  assert.deepEqual(event.e.topics.support, ["Observed support", "Legacy support"]);
  assert.deepEqual(event.e.topics.against, ["Reviewer counter-evidence"]);
  assert.deepEqual(event.e.topics.risks, ["Named risk"]);
  assert.equal(event.picks[0].selection, "Under 6.5");
});

test("four-decimal report arithmetic and unpriced nulls keep declared forecasts visible", () => {
  const bundle = m.bundlesFromText(json)[0];
  const r = bundle.reports.find(r => r.event.id === "nhl:espn:401892841");
  const market = r.markets.find(market => market.id === r.primary.marketId);
  const priced = market.outcomes.find(o => o.id === r.primary.outcomeId);
  priced.breakEven = Number((1 / priced.price.decimal).toFixed(4));
  priced.ev = Number((priced.p * priced.price.decimal - 1).toFixed(4));
  const unpriced = market.outcomes.find(o => o.id !== priced.id);
  Object.assign(unpriced, { price: null, prices: [], ev: null, noVig: null, edge: null });
  for (const o of market.outcomes) delete o.noVig;
  const doc = m.buildDoc(undefined, [], { v3: bundle, deliveredAtMs: Date.parse("2026-12-02T22:40:00Z") });
  assert.equal(doc.problems, undefined);
  assert.deepEqual(m.reportPicks(doc).events.find(e => e.e.eventId === r.event.id).picks.map(p => p.rank), [1, 2, 3]);
  priced.breakEven += 0.0001;
  priced.ev -= 0.0001;
  unpriced.ev = 0;
  const errors = m.validate(r);
  for (const message of ["break-even wrong", "EV wrong", "EV/no-vig without a price"]) {
    assert.ok(errors.some(e => e.includes(message)), message);
  }
});

test("display recovers declared NHL forecasts when only price arithmetic fails", () => {
  const bundle = m.bundlesFromText(json)[0];
  const deliveredAtMs = Date.parse("2026-12-02T22:40:00Z");
  const headings = bundle.reports.map((r, i) => `## ${i + 1}. ${r.event.name} — ${r.event.start}\n\nResearch notes.\n`).join("\n");
  for (const r of bundle.reports) {
    for (const market of r.markets) for (const o of market.outcomes) {
      if (!o.price) continue;
      o.breakEven = 99;
      if (typeof o.ev === "number") o.ev = 9;
    }
  }
  const original = JSON.stringify(bundle);
  const before = m.buildDoc(headings);
  assert.equal(before.problems.filter(p => p.includes("no primary prediction")).length, bundle.reports.length);
  const updated = m.buildDoc(headings, [], { v3: bundle, deliveredAtMs });
  assert.deepEqual(updated.problems, undefined);
  for (const e of updated.events) {
    const r = bundle.reports.find(r => r.event.id === e.eventId);
    const market = r.markets.find(x => x.id === r.primary.marketId);
    const o = market.outcomes.find(x => x.id === r.primary.outcomeId);
    const primary = e.canon.picks[0];
    assert.equal(primary.selection, o.label);
    assert.equal(primary.p, o.p);
    assert.equal(primary.implied, 1 / o.price.decimal);
    assert.equal(primary.evStated, false);
    assert.ok(Math.abs(primary.ev - (o.p * o.price.decimal - 1)) < 0.000001);
    assert.ok(e.notes.some(n => n.label === "Price calculations"));
    assert.ok(m.validate(r).some(err => err.endsWith(": break-even wrong")));
  }
  assert.equal(JSON.stringify(bundle), original);
  const bad = bundle.reports[0];
  bad.markets[0].outcomes[0].p = 2;
  const invalid = m.buildDoc(undefined, [], { v3: bundle, deliveredAtMs });
  assert.ok(invalid.problems.some(p => p.includes("failed validation")));
  assert.equal(invalid.events.find(e => e.label === bad.event.name).primary, undefined);
  const wrongPurchase = m.buildDoc(undefined, [], { v3: bundle, deliveredAtMs, known: [{ label: "Other game", espnId: "unrelated", path: "hockey/nhl" }] });
  assert.ok(wrongPurchase.problems.some(p => p.includes("failed validation")));
  assert.ok(wrongPurchase.events.every(e => !e.primary));
});

test("a repeated primary is not presented as another alternative and original data stays unchanged", () => {
  const bundle = m.bundlesFromText(json)[0];
  const report = bundle.reports.find(r => r.event.id === "nhl:espn:401892841");
  const second = report.alternatives[0];
  report.alternatives = [{ ...report.primary, rank: 1 }, { ...second, rank: 2 }];
  const original = JSON.stringify(bundle);
  const d = m.buildDoc(md, [], { v3: bundle, deliveredAtMs: Date.parse("2026-12-02T22:40:00Z") });
  const e = d.events.find(x => x.eventId === report.event.id);
  assert.deepEqual(e.canon.picks.map(p => [p.rank,p.key]), [[1,report.primary.marketId + "/" + report.primary.outcomeId], [3,second.marketId + "/" + second.outcomeId]]);
  assert.ok(e.notes.some(n => n.label === "Alternative forecast"));
  assert.equal(JSON.stringify(bundle), original);
});
