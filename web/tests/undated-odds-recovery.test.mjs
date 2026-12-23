import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const bundle = await build({
  stdin: { contents: 'export { buildDoc, parseMarkdown, v3Checks } from "./src/reportdoc"; export { validateBundle } from "./src/engine/report"; export { reportPicks } from "./src/toppicks"; export { forecastCards } from "./src/forecastCards"; export { lineSettle, ruleScope, settle, competitionOf } from "./src/swarm";', resolveDir: web },
  bundle: true, format: "esm", platform: "node", write: false,
});
const moduleFile = join(mkdtempSync(join(tmpdir(), "imd-quote-test-")), "reader.mjs");
writeFileSync(moduleFile, bundle.outputFiles[0].text);
const { buildDoc, parseMarkdown, v3Checks, validateBundle, reportPicks, forecastCards, lineSettle, ruleScope, settle, competitionOf } = await import(pathToFileURL(moduleFile).href);
const saved = readFileSync(new URL("./fixtures/job-0189caff/report.json", import.meta.url), "utf8");
const oddsUrl = "https://example.org/game/odds";
const stLouis = b => b.reports.find(r => r.event.id === "nhl:espn:401892841");
function fixture() {
  const b = JSON.parse(saved), r = stLouis(b);
  const m = r.markets.find(m => m.id === r.primary.marketId);
  r.sources.push({ url: oddsUrl, fetchedAt: null, kind: "odds" });
  for (const o of m.outcomes) { o.price.observedAt = null; o.price.url = oddsUrl; }
  return b;
}
const read = (b, opts = {}) => buildDoc("", [], { v3: b, deliveredAtMs: Date.parse("2026-12-02T22:40:00Z"), ...opts });
const deliveryTime = Date.parse("2026-12-02T22:40:00Z");
const declared = r => {
  const market = r.markets.find(m => m.id === r.primary.marketId);
  return { market, outcome: market.outcomes.find(o => o.id === r.primary.outcomeId) };
};
const oneReport = () => ({ schema: "imd-picks.report/5", reports: [stLouis(JSON.parse(saved))] });
const absentQuote = o => Object.assign(o, { price: { decimal: null, book: "Not observed", observedAt: null, url: null }, breakEven: null, ev: null, noVig: null, edge: null });

// This is a synthetic shape reproduction based on an existing valid local fixture,
// not the unavailable raw JSON of customer report 390da368. The uploaded PDF records
// fourteen Markdown primary warnings plus fourteen structured price-validation failures.
function fourteenEvents() {
  const template = stLouis(JSON.parse(saved));
  const reports = Array.from({ length: 14 }, (_, i) => {
    const r = structuredClone(template);
    r.reportId = `synthetic-price-recovery-${i}`;
    r.event.id = `nhl:espn:${990001 + i}`;
    r.event.name = `Synthetic Away ${i + 1} at Synthetic Home ${i + 1}`;
    r.overallRisk = "HIGH";
    const other = r.markets.find(m => m.id !== r.primary.marketId);
    absentQuote(other.outcomes[0]);
    if (i >= 10) absentQuote(declared(r).outcome);
    return r;
  });
  const b = { schema: "imd-picks.report/5", reports };
  const md = reports.map((r,i) => `## ${i + 1}. ${r.event.name}\n\nOriginal research notes.\n`).join("\n");
  const known = reports.map(r => ({ label: r.event.name, espnId: r.event.id.split(":").at(-1), path: "hockey/nhl", start: r.event.start }));
  return { b, md, known };
}

test("14-event price-shape reproduction resolves 28 warnings without inventing four missing quotes", t => {
  const { b, md, known } = fourteenEvents(), original = JSON.stringify(b);
  const strictBefore = validateBundle(b, deliveryTime).errors;
  const markdownWarnings = parseMarkdown(md, known).problems ?? [];
  const rejectedEvents = v3Checks(b, { deliveredAtMs: deliveryTime, known }).filter(e => e.length);
  assert.equal(markdownWarnings.length, 14);
  assert.equal(rejectedEvents.length, 14);
  assert.equal(markdownWarnings.length + rejectedEvents.length, 28);
  const doc = buildDoc(md, [], { v3: b, known, deliveredAtMs: deliveryTime });
  t.diagnostic(`Before display recovery: 14 Markdown warnings + 14 rejected structured events; current display problems: ${doc.problems?.length ?? 0}`);
  assert.equal(doc.problems, undefined);
  assert.deepEqual([doc.purchased, doc.delivered, doc.events.length], [14,14,14]);
  const summary = reportPicks(doc);
  assert.equal(summary.events.length, 14);
  assert.equal(summary.events.filter(e => e.picks[0]?.odds).length, 10);
  for (const event of summary.events) {
    const r = b.reports.find(r => r.event.id === event.e.eventId), { outcome } = declared(r);
    assert.equal(event.e.canon.source, "json");
    assert.equal(event.e.canon.overallRisk, "HIGH");
    assert.equal(event.picks[0].key, `${r.primary.marketId}/${r.primary.outcomeId}`);
    assert.equal(event.picks[0].selection, outcome.label);
    assert.equal(event.picks[0].p, outcome.p);
    assert.equal(event.picks[0].riskStated, "HIGH");
    assert.equal(event.picks[0].risk, "high");
    assert.ok(event.e.notes.some(n => n.label === "Unavailable price observations"));
    const expected = [r.primary, ...(r.alternatives ?? []).slice(0,2)].map(d => `${d.marketId}/${d.outcomeId}`);
    assert.deepEqual(event.e.canon.picks.map(p => p.key), expected);
    if (outcome.price.decimal === null) {
      assert.equal(event.picks[0].odds, undefined);
      assert.equal(event.picks[0].ev, undefined);
      assert.equal(event.picks[0].implied, undefined);
      assert.equal(event.e.canon.picks[0].quoteUnavailable, true);
      assert.equal(event.e.canon.picks[0].undatedQuote, undefined);
    } else assert.equal(event.picks[0].odds.decimal, outcome.price.decimal);
  }
  assert.equal(JSON.stringify(b), original);
  assert.deepEqual(validateBundle(b, deliveryTime).errors, strictBefore, "delivery validation remains strict and original bytes are unchanged");
});

test("invalid quote fields are quarantined without coercion while exact declared probabilities survive", () => {
  const bad = [q => ({ ...q, decimal: null }), q => ({ ...q, decimal: undefined }), q => ({ ...q, decimal: 0 }),
    q => ({ ...q, decimal: -1.9 }), q => ({ ...q, decimal: "1.91" }), q => ({ ...q, decimal: Infinity }),
    q => ({ ...q, book: "" }), q => ({ ...q, book: null }), q => ({ ...q, book: 17 }),
    q => ({ ...q, observedAt: null }), q => ({ ...q, observedAt: "unknown" }), q => ({ ...q, url: "javascript:invalid()" })];
  for (const change of bad) {
    const b = oneReport(), r = b.reports[0], { outcome } = declared(r);
    outcome.price = change(outcome.price);
    const original = JSON.stringify(b), doc = read(b), pick = reportPicks(doc).events[0].picks[0];
    assert.equal(doc.problems, undefined, change.toString());
    assert.equal(pick.selection, outcome.label);assert.equal(pick.p, outcome.p);
    assert.equal(pick.odds, undefined);assert.equal(pick.ev, undefined);assert.equal(pick.implied, undefined);
    assert.equal(doc.events[0].canon.picks[0].quoteUnavailable, true);
    assert.equal(JSON.stringify(b), original);
  }
});

test("a malformed supplemental quote cannot suppress a valid canonical quote or another valid observation", () => {
  const b = oneReport(), { outcome } = declared(b.reports[0]);
  const canonical = structuredClone(outcome.price);
  const secondary = { ...canonical, book: "Independent fixture book", decimal: 1.95 };
  outcome.prices = [{ ...canonical, decimal: "2.25", observedAt: null }, secondary];
  const original = JSON.stringify(b), doc = read(b), pick = reportPicks(doc).events[0].picks[0];
  assert.equal(doc.problems, undefined);
  assert.equal(pick.odds.decimal, canonical.decimal);assert.equal(pick.odds.book, canonical.book);
  assert.equal(pick.quoteUnavailable, undefined);assert.equal(pick.undatedQuote, undefined);
  assert.ok(doc.events[0].prices.some(p => p.book === secondary.book && p.decimal === secondary.decimal));
  assert.ok(!doc.events[0].prices.some(p => p.decimal === 2.25), "numeric quote strings are never coerced");
  assert.equal(JSON.stringify(b), original);
});

test("a valid secondary quote stays recorded without silently replacing a quarantined canonical price", () => {
  const b = oneReport(), { outcome } = declared(b.reports[0]);
  const secondary = { ...outcome.price, book: "Independent fixture book", decimal: 1.95 };
  outcome.prices = [secondary];outcome.price.decimal = null;
  const doc = read(b), pick = reportPicks(doc).events[0].picks[0];
  assert.equal(doc.problems, undefined);
  assert.equal(pick.odds, undefined);assert.equal(pick.ev, undefined);
  assert.equal(doc.events[0].canon.picks[0].quoteUnavailable, true);
  assert.ok(doc.events[0].prices.some(p => p.book === secondary.book && p.decimal === secondary.decimal));
});

test("a genuine structured failure cannot promote a Markdown table row into the Swarm's primary", () => {
  const b = oneReport(), r = b.reports[0];absentQuote(declared(r).outcome);
  const md = `## 1. ${r.event.name}\n\nResearch notes.\n\n| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source | Confidence | Evidence | Verdict | Why |\n|---|---|---|---|---|---|---|---|---|---|---|\n| Moneyline | Table Favourite | 99% | Fixture book | 1.50 | 2026-12-02T22:20:00Z | https://example.org/odds | HIGH | strong | pick | Table evidence only. |\n| Moneyline | Table Underdog | 1% | Fixture book | 20 | 2026-12-02T22:20:00Z | https://example.org/odds | LOW | weak | no-pick | Counter-evidence. |\n`;
  assert.equal(parseMarkdown(md).events[0].prices.length,2);
  for (const corrupt of [
    r => { r.markets[0].outcomes[0].p = 1.5; },
    r => { r.markets[0].outcomes[0].interval = [.9,1]; },
    r => { r.primary.outcomeId = "not-a-delivered-outcome"; },
    r => { r.sources.push({ url:"https://example.org/injury",fetchedAt:null,kind:"injury" }); },
    r => { r.sources[0].url = "javascript:invalid()"; },
    r => { r.schema = "imd-picks.report/99"; },
    r => { r.event.start = "2026-12-02T20:00:00Z"; },
    r => { const { market } = declared(r);market.verdict = "invalid-verdict";market.outcomes.forEach(absentQuote); },
    r => { const { market } = declared(r);market.verdict = "pick";market.evidenceQuality = "weak";market.outcomes.forEach(o => { absentQuote(o);o.price.book = 17; }); },
  ]) {
    const changed=structuredClone(b);corrupt(changed.reports[0]);
    const doc=buildDoc(md,[],{v3:changed,deliveredAtMs:deliveryTime});
    assert.ok(doc.problems.some(p => /failed validation/.test(p)),corrupt.toString());
    assert.equal(doc.events[0].primary,undefined);
    assert.equal(doc.events[0].canon.picks.length,0);
    assert.ok(doc.events[0].canon.gap);
    assert.equal(reportPicks(doc).events[0].picks.length,0);
    assert.match(doc.events[0].md,/Table Favourite/);
  }
  const wrong=buildDoc(md,[],{v3:b,deliveredAtMs:deliveryTime,known:[{label:r.event.name,espnId:"unrelated",path:"hockey/nhl",start:r.event.start}]});
  assert.ok(wrong.problems.some(p=>/not one of the purchased events/.test(p)));
  assert.ok(reportPicks(wrong).events.every(e=>e.picks.length===0));
});

test("missing quote times preserve the original main and alternate forecast on the web and export cards", () => {
  const b = fixture(), original = JSON.stringify(b);
  const doc = read(b), picks = reportPicks(doc), cards = forecastCards(s => s, picks);
  const [main, alt] = picks.events[0].picks;
  assert.equal(doc.problems, undefined);
  assert.equal(main.selection, "St. Louis Blues");
  assert.equal(main.p, 0.6);
  assert.equal(main.odds, undefined);
  assert.equal(main.ev, undefined);
  assert.equal(main.implied, undefined);
  assert.equal(alt.key, "dnb/home");
  assert.ok(alt.odds.decimal > 1);
  assert.equal(cards.legs[0].primary.choice, main.selection);
  assert.match(cards.legs[0].primary.price, /time could not be verified/);
  assert.equal(cards.legs[0].primary.status, "Forecast only");
  assert.equal(cards.total, "Incomplete");
  assert.equal(JSON.stringify(b), original);
});

test("a bad second quote leaves an independently timed primary quote intact", () => {
  const b = JSON.parse(saved), m = stLouis(b).markets[0];
  m.outcomes[0].prices = [{ ...m.outcomes[0].price, observedAt: "unknown" }];
  const pick = reportPicks(read(b)).events[0].picks[0];
  assert.equal(pick.odds.book, "DraftKings");
  assert.equal(pick.ev.toFixed(3), "0.044");
});

test("unrelated validation errors, missing evidence, and wrong bookings still block projection", () => {
  for (const breakReport of [
    r => { r.markets[0].outcomes[0].p = 1.5; },
    r => { r.primary.outcomeId = "unknown"; },
    r => { r.schema = "imd-picks.report/99"; },
    r => { r.sources = r.sources.filter(s => s.url === oddsUrl); },
    r => { r.sources.push({url:"https://example.org/injury", kind:"injury", fetchedAt:null}); },
  ]) {
    const b = fixture(); breakReport(stLouis(b));
    assert.ok(read(b).problems?.length);
    assert.ok(!read(b).events.find(e => e.espnId === "401892841")?.primary);
  }
  const b = fixture();
  const doc = read(b, { known: [{label:"Other game", espnId:"123", path:"hockey/nhl"}] });
  assert.match(doc.problems.join(" "), /not one of the purchased events/);
});

test("grade the same NHL puck line under either team name, with conflicts and missing scores sent to review", () => {
  const cs = [{homeAway:"away",team:{displayName:"Nashville Predators"},score:"2"}, {homeAway:"home",team:{displayName:"St. Louis Blues"},score:"3"}];
  for (const selection of ["NSH +1.5","Nashville +1.5"]) assert.equal(lineSettle("puck line",selection,1.5,cs,true), "won");
  assert.equal(lineSettle("puck line","NSH -1.5",-1.5,cs,true),"lost");
  assert.equal(lineSettle("puck line","NSH +1.5",1.5,cs,true,"home"),null);
  assert.equal(lineSettle("puck line","NS +1.5",1.5,cs,true),null);
  assert.equal(lineSettle("total","Under 5.5",5.5,[{...cs[0],score:""},cs[1]],true),null);
  assert.equal(lineSettle("total","Nashville Under 5.5",5.5,cs,true),null);
  const ny = ["New York Rangers","New York Islanders"].map(displayName => ({team:{displayName}, score:"2"}));
  assert.equal(lineSettle("spread","New York +1.5",1.5,ny,true),null);
  assert.equal(ruleScope("full-game-including-ot-shootout"),"final");
});

test("a blocked summary falls back to the exact fixture on the league scoreboard and shares the daily lookup", async (t) => {
  const id = "7001", other = "7002", start = "2026-12-02T19:00:00Z";
  const cs = [{homeAway:"away", team:{displayName:"Nashville Predators"},score:"2"}, {homeAway:"home",team:{displayName:"St. Louis Blues"},score:"3"}];
  const sameNamesWrongResult = {...cs[0],score:"0"};
  const competition = (id, sides) => ({id, competitors:sides, status:{type:{completed:true,state:"post",name:"STATUS_FINAL"}}});
  const lookups = [];
  t.mock.method(globalThis, "fetch", async url => {
    lookups.push(String(url));
    if (String(url).includes("/summary?")) throw new TypeError("unavailable");
    const results = [competition("999",[sameNamesWrongResult,cs[1]]), competition(id,cs), competition(other,cs)];
    return Response.json({events:[{competitions:results}]});
  });
  for (const espnId of [id,other]) {
    const grade = await settle({espnId, pick:{market:"Puck line",type:"spread",selection:"NSH +1.5",line:1.5}}, "hockey/nhl", start);
    assert.equal(grade.result,"won");
  }
  assert.equal(lookups.filter(u => u.includes("workers.dev/scoreboard?")).length,1);
  assert.equal(await competitionOf("hockey/nhl","7003",true,start),null);
});
