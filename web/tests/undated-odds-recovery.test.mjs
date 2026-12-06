import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const bundle = await build({
  stdin: { contents: 'export { buildDoc } from "./src/reportdoc"; export { reportPicks } from "./src/toppicks"; export { forecastCards } from "./src/forecastCards"; export { lineSettle, ruleScope } from "./src/swarm";', resolveDir: web },
  bundle: true, format: "esm", platform: "node", write: false,
});
const moduleFile = join(mkdtempSync(join(tmpdir(), "imd-quote-test-")), "reader.mjs");
writeFileSync(moduleFile, bundle.outputFiles[0].text);
const { buildDoc, reportPicks, forecastCards, lineSettle, ruleScope } = await import(pathToFileURL(moduleFile).href);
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
