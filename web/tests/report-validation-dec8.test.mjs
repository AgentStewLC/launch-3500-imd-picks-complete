import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const built = await build({ stdin: { contents: `export { REPORT_SCHEMA_V3, canPush, completenessErrors, derive, marketTotal, noVig, outcomeEv, prefixFits, validate } from "./src/engine/report";`, resolveDir: web, loader: "ts" }, bundle: true, platform: "node", format: "esm", write: false, logLevel: "error" });
const entry = join(mkdtempSync(join(tmpdir(), "imd-dec8-validation-")), "report.mjs");
writeFileSync(entry, built.outputFiles[0].text);
const {
  REPORT_SCHEMA_V3, canPush, completenessErrors, derive, marketTotal, noVig, outcomeEv, prefixFits, validate,
} = await import(pathToFileURL(entry).href);

const stamp = "2026-12-05T21:53:00Z";
const price = (decimal, extra = {}) => ({ decimal, book: "Example bookmaker", observedAt: stamp, ...extra });
const market = (extra = {}) => ({
  id: "dc", kind: "double-chance", label: "Double chance", period: "regulation",
  settlement: "full win/loss, no push", confidence: "medium", evidenceQuality: "moderate", verdict: "no-pick",
  supporting: ["Reported model"], opposing: ["Model uncertainty"], risks: [], mostLikely: "home-draw", bestValue: null,
  outcomes: [
    { id: "home-draw", label: "Home or Draw", p: 0.75, interval: [0.65, 0.85], price: price(1.25) },
    { id: "draw-away", label: "Draw or Away", p: 0.6, interval: [0.5, 0.7], price: price(1.6) },
    { id: "home-away", label: "Home or Away", p: 0.65, interval: [0.55, 0.75], price: price(1.5) },
  ], ...extra,
});
const report = (m) => ({
  schema: REPORT_SCHEMA_V3, reportId: "regression", modelVersion: "test", createdAt: stamp, deliveredAt: stamp,
  event: { id: "sports:espn:401884710", sport: "soccer", name: "Away at Home", start: "2026-12-06T16:30:00Z", participants: [{ id: "home", name: "Home" }, { id: "away", name: "Away" }] },
  markets: [m], sources: [{ url: "https://example.com/odds", fetchedAt: stamp, kind: "odds" }],
  agents: [{ role: "analyst", model: "test", participated: true }], timing: "pre-event", disclaimer: "Forecast only",
});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);

test("the three distinct overlapping double-chance outcomes total two, including a period market", () => {
  for (const extra of [{}, { label: "First half double chance", period: "first half" }]) {
    const m = derive(market(extra));
    close(marketTotal(m), 2);
    assert.deepEqual(validate(report(m)), []);
    assert.deepEqual(m.outcomes.map(o => o.p), [0.75, 0.6, 0.65], "model probabilities are not normalized or replaced by implied odds");
  }
});

test("double-chance aliases identify the full pair set without accepting duplicate or missing pairs", () => {
  const aliased = market();
  for (let i = 0; i < 3; i++) Object.assign(aliased.outcomes[i], { id: ["1X", "X2", "12"][i], label: "selection" });
  assert.deepEqual(validate(report(derive(aliased))), []);

  for (const duplicate of ["1X", "unidentified"]) {
    const bad = structuredClone(aliased);
    bad.outcomes[2].id = duplicate;
    const errors = validate(report(derive(bad)));
    assert.ok(errors.some(e => /distinct 1X, X2 and 12/.test(e)));
    assert.ok(derive(bad).outcomes.every(o => o.noVig === undefined), "no derived market probability for an unidentified pair set");
  }
  const badTotal = market();
  badTotal.outcomes.forEach(o => { o.p /= 2; o.interval = [0, 1]; });
  assert.ok(validate(report(derive(badTotal))).some(e => /probabilities sum to 1\.0000/.test(e)));
});

test("a separate binary double-chance yes/no market still totals one", () => {
  const m = derive(market({ outcomes: [
    { id: "yes", label: "Home or Draw", p: 0.75, interval: [0.65, 0.85], price: price(1.25) },
    { id: "no", label: "Away", p: 0.25, interval: [0.15, 0.35], price: price(3.5) },
  ] }));
  assert.deepEqual(validate(report(m)), []);
  close(marketTotal(m), 1);
  close(m.outcomes.reduce((sum, o) => sum + o.noVig, 0), 1);
});

test("overlapping no-vig is normalized to two; disjoint normalization is rejected", () => {
  const m = derive(market());
  const inverse = m.outcomes.map(o => 1 / o.price.decimal);
  const total = inverse.reduce((sum, value) => sum + value, 0);
  m.outcomes.forEach((o, i) => {
    close(o.noVig, 2 * inverse[i] / total);
    close(o.edge, o.p - o.noVig);
    close(o.ev, o.p * o.price.decimal - 1);
  });
  close(m.outcomes.reduce((sum, o) => sum + o.noVig, 0), 2);
  const wrong = structuredClone(m);
  wrong.outcomes.forEach(o => { o.noVig /= 2; });
  assert.equal(validate(report(wrong)).filter(e => /no-vig/.test(e)).length, 3);
});

test("no-vig is withheld for incompatible quotes or an impossible overlapping probability", () => {
  assert.equal(noVig([price(2), price(2, { book: "Another book" })]), null);
  assert.equal(noVig([price(2), price(2, { observedAt: "2026-12-05T22:00:00Z" })]), null);
  assert.equal(noVig([price(Infinity), price(2)]), null);
  assert.equal(noVig([price(1.01), price(10), price(10)], 2), null);
  const exclusive = noVig([price(1.8), price(2.1)]);
  close(exclusive[0] + exclusive[1], 1);
});

test("explicit binary settlement is valid for overlapping pairs, while pushes are rejected", () => {
  const m = market();
  m.outcomes.forEach(o => { o.settle = { win: o.p, loss: 1 - o.p }; });
  assert.deepEqual(validate(report(derive(m))), []);
  m.outcomes[0].settle = { win: 0.75, push: 0.1, loss: 0.15 };
  assert.ok(validate(report(derive(m))).some(e => /without pushes/.test(e)));
});

test("legacy generic ESPN namespace requires explicit matching sport and exact purchased fixture", () => {
  assert.equal(prefixFits("sports:espn:401884710", "soccer/ger.1", "soccer"), true);
  assert.equal(prefixFits("sports:espn:401884710", "soccer/ger.1", "football"), true);
  assert.equal(prefixFits("sports:espn:401884710", "soccer/ger.1"), false);
  assert.equal(prefixFits("sports:espn:401884710", "soccer/ger.1", "hockey"), false);
  assert.equal(prefixFits("sports:espn:401884710", "hockey/nhl", "soccer"), false);
  assert.equal(prefixFits("soccer:espn:401884710", "soccer/ger.1"), true);
  assert.equal(prefixFits("nhl:espn:1", "hockey/nhl"), true);
  assert.equal(prefixFits("hockey:espn:1", "tennis/wta"), false);

  const purchased = ["401884710"], paths = ["soccer/ger.1"], r = report(derive(market()));
  assert.deepEqual(completenessErrors([r], purchased, 1, paths), []);
  assert.ok(completenessErrors([{ event: { ...r.event, sport: "hockey" } }], purchased, 1, paths).some(e => /not one of the purchased/.test(e)));
  assert.ok(completenessErrors([{ event: { ...r.event, id: "sports:espn:401884711" } }], purchased, 1, paths).some(e => /not one of the purchased/.test(e)));
  assert.ok(completenessErrors([r, r], purchased, 1, paths).some(e => /2 reports for one purchased event/.test(e)));
  assert.ok(completenessErrors([], purchased, 1, paths).some(e => /no report/.test(e)));
});

test("Asian half lines use binary EV while integer/quarter lines require settlement probabilities", () => {
  for (const line of [-1.5, -0.5, 0.5, 2.5, "3.5"]) {
    const m = { kind: "asian-handicap", label: "Asian handicap", line };
    assert.equal(canPush(m), false);
    close(outcomeEv(m, { p: 0.65 }, 1.6), 0.04);
  }
  for (const line of [-1, -0.25, 0, 0.75, 3]) {
    const m = { kind: "asian-handicap", line };
    assert.equal(canPush(m), true);
    assert.equal(outcomeEv(m, { p: 0.65 }, 1.6), undefined);
  }
  assert.equal(canPush({ kind: "asian-handicap" }), true, "an unstated Asian line remains uncertain");
  assert.equal(canPush({ kind: "draw-no-bet" }), true);
  close(outcomeEv({ kind: "total", line: 3 }, { p: 0.48, settle: { win: 0.48, push: 0.2, loss: 0.32 } }, 1.9), 0.112);
});

test("malformed probabilities, intervals and duplicate IDs return validation errors instead of crashing", () => {
  const m = derive(market());
  m.outcomes[0].p = "0.75";
  delete m.outcomes[0].interval;
  m.outcomes[1].id = m.outcomes[0].id;
  const errors = validate(report(m));
  assert.ok(errors.some(e => /p out of range/.test(e)));
  assert.ok(errors.some(e => /interval must contain p/.test(e)));
  assert.ok(errors.some(e => /outcome ids must be present and distinct/.test(e)));
  m.outcomes[0] = null;
  assert.ok(validate(report(m)).some(e => /every outcome must be an object/.test(e)));
});

test("draw-no-bet refund row is counted exactly once, even with unscoped push id", () => {
  const dnb = market({
    id: "regulation-dnb", kind: "draw-no-bet", label: "Regulation winner, draw refunded",
    settlement: "Regulation tie returns the stake",
    mostLikely: "away",
    outcomes: [
      { id: "away", label: "Away", p: .43, interval: [.35, .5], settle: {win:.43, push:.24, loss:.33} },
      { id: "push", label: "Draw, stake refunded", p: .24, interval: [.2,.3] },
      { id: "home", label: "Home", p: .33, interval: [.25,.4], settle: {win:.33, push:.24, loss:.43} },
    ],
  });
  close(marketTotal(dnb), 1);
  assert.deepEqual(validate(report(dnb)), []);
  const legacy = structuredClone(dnb);
  Object.assign(legacy.outcomes[1], {id:"regulation-dnb:push", label:"Push (stake refunded)"});
  assert.deepEqual(validate(report(legacy)), []);
  for (const mutate of [
    m => { m.outcomes[1].label = "Draw wins"; },
    m => { m.outcomes[1].price = price(3); },
    m => { m.outcomes[1].p = .25; },
    m => { m.outcomes[2].settle = {win:.33,push:.23,loss:.44}; },
    m => { m.kind = "moneyline"; m.label = "Winner"; },
    m => { m.outcomes[0].settle = {win:.43,push:.24,halfWin:.02,loss:.31}; },
  ]) {
    const bad = structuredClone(dnb); mutate(bad);
    assert.ok(validate(report(bad)).some(e => /probabilities sum to/.test(e)), "ambiguous refund must not bypass validation");
  }
});
