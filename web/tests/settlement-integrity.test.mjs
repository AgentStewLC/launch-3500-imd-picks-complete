// Offline grading and calibration regressions. No live results, jobs, wallets or transactions.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const output = await build({ stdin: { contents: `
  export { settle } from "./src/swarm";
  export { buildDoc } from "./src/reportdoc";
  export { reportPicks, isBinaryPick } from "./src/toppicks";
  export { forecastCards } from "./src/forecastCards";
  export { primarySample } from "./src/forecastReview";
  export { validate, settleEv } from "./src/engine/report";
`, resolveDir: web, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "error" });
const file = join(mkdtempSync(join(tmpdir(), "imd-settlement-integrity-")), "reader.mjs");
writeFileSync(file, output.outputFiles[0].text);
const m = await import(pathToFileURL(file).href);
const fixture = readFileSync(join(web, "tests/fixtures/job-0189caff/report.json"), "utf8");
const cutoff = "2026-12-02T22:40:00Z";
let fixtureId = 970000;
const sides = (a = 20, b = 20) => [
  { homeAway: "home", team: { displayName: "Alpha" }, score: String(a), winner: a > b, linescores: [{ value: a }, { value: 0 }, { value: 0 }, { value: 0 }] },
  { homeAway: "away", team: { displayName: "Beta" }, score: String(b), winner: b > a, linescores: [{ value: b }, { value: 0 }, { value: 0 }, { value: 0 }] },
];
const final = (competitors = sides()) => ({ status: { period: 4, type: { completed: true, name: "STATUS_FINAL" } }, competitors });
const mockResults = (t, competition) => t.mock.method(globalThis, "fetch", async url => {
  assert.match(String(url), /\/summary\?event=/, "only the local result stub is used");
  return Response.json({ header: { competitions: [{ ...competition, id: new URL(url).searchParams.get("event") }] } });
});
const grade = (rule, selection = "Alpha", extra = {}, path = "football/nfl") => m.settle({
  espnId: String(fixtureId++), verdict: "pick", pick: { market: "Moneyline", type: "moneyline", selection, rule, ...extra },
}, path, "2026-12-02T20:00:00Z");

test("an explicit draw refund grades a tied team moneyline void at final and regulation time", async t => {
  mockResults(t, final());
  for (const rule of [
    "Official final result. A draw voids a two-way moneyline.",
    "Winner of the event as ESPN records it at the final. A draw or no contest voids a two-way moneyline.",
    "Regulation time; a draw refunds the stake",
    "Official final result. Stakes are refunded on a tie.",
    "Official final result. A draw is a push.",
  ]) {
    for (const selection of ["Alpha", "Beta"]) assert.equal((await grade(rule, selection)).result, "void", rule);
  }
});

test("ordinary three-way draws and decisive moneylines retain their original grades", async t => {
  const fetch = mockResults(t, final());
  for (const rule of ["Official final result", "Regulation time"]) {
    for (const selection of ["Alpha", "Beta"]) assert.equal((await grade(rule, selection, { type: "1x2", market: "Three-way result" })).result, "lost");
    assert.equal((await grade(rule, "Draw", { type: "1x2", market: "Three-way result" })).result, "won");
  }
  fetch.mock.mockImplementation(async url => Response.json({ header: { competitions: [{ ...final(sides(21, 20)), id: new URL(url).searchParams.get("event") }] } }));
  for (const rule of ["Official final result. A draw voids a two-way moneyline.", "Regulation time; a draw refunds the stake"]) {
    assert.equal((await grade(rule, "Alpha")).result, "won");
    assert.equal((await grade(rule, "Beta")).result, "lost");
  }
});

test("ambiguous or conflicting draw-refund rules require manual review", async t => {
  mockResults(t, final());
  for (const rule of [
    "Official final result. A draw may void the bet.",
    "Official final result. A draw refunds the stake depending on house rules.",
    "Official final result. A draw refunds the stake. Refunds apply only if the bookmaker approves.",
    "Official final result. A draw voids the bet. Refunds do not apply at this bookmaker.",
    "Official final result. A draw voids the bet. A draw also loses.",
    "Official final result. A draw does not void the bet.",
    "Official final result. A draw loses but a refund can apply.",
  ]) assert.equal((await grade(rule)).result, "manual", rule);
  const rule = "Official final result. A draw voids a two-way moneyline.";
  assert.equal((await grade(rule, "Alpha", { type: "1x2", market: "Three-way result" })).result, "manual");
  assert.equal((await grade(rule, "Draw")).result, "manual");
  assert.equal((await grade(rule, "Unknown team")).result, "manual");
});

test("a regulation draw refund uses the regulation score rather than the overtime winner", async t => {
  const competition = final([
    { homeAway: "home", team: { displayName: "Alpha" }, score: "3", winner: true, linescores: [{ value: 1 }, { value: 1 }, { value: 0 }, { value: 1 }] },
    { homeAway: "away", team: { displayName: "Beta" }, score: "2", winner: false, linescores: [{ value: 1 }, { value: 1 }, { value: 0 }, { value: 0 }] },
  ]);
  competition.status.type.detail = "Final/OT";
  mockResults(t, competition);
  assert.equal((await grade("Regulation time; a draw refunds the stake", "Alpha", {}, "hockey/nhl")).result, "void");
  assert.equal((await grade("Official final result. A draw voids a two-way moneyline.", "Alpha", {}, "hockey/nhl")).result, "won");
});

function reportWithSettlement(settlements, quote = "current", rule = "Official final result") {
  const bundle = JSON.parse(fixture), report = bundle.reports.find(r => r.event.id === "nhl:espn:401892841");
  bundle.reports = [report];
  bundle.summary.rankedEventIds = [report.event.id];
  const market = report.markets.find(x => x.id === report.primary.marketId);
  market.settlement = rule;
  market.outcomes.forEach(outcome => {
    const split = settlements[outcome.id === report.primary.outcomeId ? 0 : 1];
    if (split) Object.assign(outcome, { p: split.win, interval: [Math.max(0, split.win - .1), Math.min(1, split.win + .1)], settle: split, ev: m.settleEv(split, outcome.price.decimal) });
    else delete outcome.settle;
    if (quote === "stale") outcome.price.observedAt = "2026-11-20T12:00:00Z";
    if (quote === "unsourced") delete outcome.price.url;
    if (quote === "missing") for (const field of ["price", "prices", "ev", "breakEven", "noVig", "edge"]) delete outcome[field];
  });
  if (quote === "missing") market.verdict = "probability-only";
  assert.deepEqual(m.validate(report).filter(e => !e.includes("deliveredAt")), []);
  const before = JSON.stringify(bundle);
  const doc = m.buildDoc("", [], { v3: bundle, deliveredAtMs: Date.parse(cutoff) });
  assert.equal(doc.problems, undefined);
  assert.equal(JSON.stringify(bundle), before, "the original delivered artifact is unchanged");
  const summary = m.reportPicks(doc), event = summary.events[0], pick = event.picks[0];
  return { doc, summary, event, pick };
}

const calibration = ({ event, pick }) => m.primarySample([{ sport: "NHL", path: "hockey/nhl", at: 1, before: true,
  g: { espnId: event.e.espnId }, primary: { result: "won", probability: pick.p, market: pick.market, binary: m.isBinaryPick(event.e, pick) } }]);

test("push and half settlements stay excluded from binary calibration regardless of price availability", () => {
  for (const splits of [
    [{ win: .6, push: .1, loss: .3 }, { win: .3, push: .1, loss: .6 }],
    [{ win: .6, halfWin: .1, loss: .3 }, { win: .3, halfLoss: .1, loss: .6 }],
    [{ win: .6, halfLoss: .1, loss: .3 }, { win: .3, halfWin: .1, loss: .6 }],
  ]) for (const quote of ["current", "stale", "unsourced", "missing"]) {
    const sample = reportWithSettlement(splits, quote);
    assert.equal(m.isBinaryPick(sample.event.e, sample.pick), false, quote);
    assert.deepEqual(sample.event.e.canon.picks[0].settle, splits[0]);
    assert.equal(calibration(sample).length, 0, quote);
    const cards = m.forecastCards(s => s, sample.summary, sample.doc.cutoff);
    assert.equal(cards.legs[0].binary, false, quote);
    assert.equal(cards.breakEven, undefined, quote);
  }
});

test("pure win/loss forecasts remain eligible independently of quote freshness or source", () => {
  for (const quote of ["current", "stale", "unsourced", "missing"]) {
    const sample = reportWithSettlement([{ win: .6, loss: .4 }, { win: .4, loss: .6 }], quote, "Official final result; no push");
    assert.equal(m.isBinaryPick(sample.event.e, sample.pick), true, quote);
    assert.equal(calibration(sample).length, 1, quote);
    assert.equal(m.forecastCards(s => s, sample.summary, sample.doc.cutoff).legs[0].binary, true, quote);
  }
});

test("a refund rule without a split is not binary, and another outcome's split is never borrowed", () => {
  const refund = reportWithSettlement([undefined, undefined], "current", "Official final result. A draw refunds the stake.");
  assert.equal(m.isBinaryPick(refund.event.e, refund.pick), false);
  assert.equal(calibration(refund).length, 0);
  const pure = reportWithSettlement([{ win: .6, loss: .4 }, { win: .4, loss: .6 }]);
  pure.event.e.prices.push({ ...pure.event.e.prices[0], key: "different/outcome", settle: { win: .6, push: .1, loss: .3 } });
  assert.equal(m.isBinaryPick(pure.event.e, pure.pick), true);
  const malformed = { ...pure.event.e, canon: { ...pure.event.e.canon, picks: pure.event.e.canon.picks.map((p, i) => i === 0 ? { ...p, settle: { win: .9, loss: .1 } } : p) } };
  assert.equal(m.isBinaryPick(malformed, pure.pick), false, "inconsistent original settlement is not a binary observation");
});

test("prior-contributor files are notes, never web citations; a bad derived comparison cannot hide a forecast", () => {
  const v3 = JSON.parse(fixture);
  const r = v3.reports[0];
  v3.reports = [r];
  const original = m.buildDoc(undefined, [], {v3}).events[0].primary;
  assert.ok(original);
  const fetchedAt = r.sources[0].fetchedAt;
  r.sources.push({url:"specialist-stats.md",kind:"model:prior-contributor",fetchedAt},
    {url:"specialist-markets.md",kind:"market-notes:prior-contributor",fetchedAt});
  const priced = r.markets.flatMap(x=>x.outcomes).find(o=>o.price);
  priced.noVig = 0.00001;
  const snapshot = JSON.stringify(v3);
  assert.deepEqual(m.buildDoc(undefined, [], {v3}).events[0].primary,original);
  assert.equal(JSON.stringify(v3),snapshot);
  r.sources.at(-1).url = "../specialist-markets.md";
  assert.equal(m.buildDoc(undefined, [], {v3}).events[0].primary,undefined);
});

test("forecast-only Markdown requires an unambiguous matching table percentage",()=>{
 const md = [
  '## 1. Alpha at Beta',
  'NHL | start 2027-01-01T19:00:00.000Z | ID `hockey:espn:401893042` | verdict **forecast-only** | overall risk **medium**',
  '**BEST PICK #1:** Beta +1.5 (Puck line 1.5), p 72.6%, tier forecast-only. Close game expected.',
  '**Alternative:** Over 6 (Total goals 6), p 47.5%, tier forecast-only. Scoring upside.',
  '| Market | Outcome | p | Interval |\n|---|---|---|---|\n| Puck line 1.5 | Beta +1.5 | 72.6% | 67.9% to 84.3% |\n| Total goals 6 | Over 6 | 47.5% | 35% to 55% |'
 ].join('\n\n')
 const picks=m.buildDoc(md).events[0].canon.picks
 assert.deepEqual(picks.map(x=>x.selection),['Beta +1.5','Over 6'])
 assert.equal(picks[0].decimal,undefined)
 assert.equal(picks[0].p,0.726)
 assert.ok(!m.buildDoc(md.replace('| 72.6%','| 70.2%')).events[0].canon?.picks.length)
})


test("fourteen forecast-only events survive harmless Markdown formatting without inferred prices",()=>{
 const input=Array.from({length:14},(_,i)=>{
  const n=i+1, a="Alpha "+n, b="Beta "+n, id=401893042+i
  return [
   "## "+n+". "+a+" at "+b,
   "NHL | start 2027-01-01T19:00:00.000Z | ID \x60hockey:espn:"+id+"\x60 | verdict **forecast-only** | overall risk **medium**",
   "- **BEST PICK #1**: "+b+" +1.5 (Puck line 1.5), p = 72.60%, tier forecast-only. Close game expected.",
   "- **Alternative:** Over 6 (Total goals 6), p 47.50 %, tier forecast-only. Scoring upside.",
   "| Market | Outcome | p | Interval |\n|---|---|---|---|\n| Puck line 1.5 | "+b+" +1.5 | 72.6% | 67.9% – 84.3% |\n| Total goals 6 | Over 6 | 47.5% | 35% to 55% |"
  ].join("\n\n")
 }).join("\n\n").replace(/\n/g,"\r\n")
 const events=m.buildDoc(input).events
 assert.equal(events.length,14)
 for(const [i,event] of events.entries()){
  assert.equal(event.canon.picks[0].selection,"Beta "+(i+1)+" +1.5")
  assert.equal(event.canon.picks[0].p,0.726)
  assert.equal(event.canon.picks[1].selection,"Over 6")
  assert.ok(event.canon.picks.every(p=>p.decimal===undefined&&!p.evStated))
 }
})

test("forecast-only recovery rejects inconsistent, duplicated and fenced primary declarations",()=>{
 const prefix="## 1. Alpha at Beta\nNHL | start 2027-01-01T19:00:00.000Z | ID \x60hockey:espn:401893042\x60 | verdict **forecast-only** | overall risk **medium**\n"
 const primary="**BEST PICK #1:** Beta +1.5 (Puck line 1.5), p 72.60%, tier forecast-only. Close game expected."
 const row="| Puck line 1.5 | Beta +1.5 | 72.6% | 67.9% to 84.3% |"
 const table="\n| Market | Outcome | p | Interval |\n|---|---|---|---|\n"
 const md=(decl,rows)=>prefix+"\n"+decl+"\n"+table+rows
 const hasPrimary=input=>!!m.buildDoc(input).events[0].canon?.picks?.length
 assert.ok(hasPrimary(md(primary,row)))
 assert.ok(!hasPrimary(md(primary.replace("72.60%","72.61%"),row)))
 assert.ok(!hasPrimary(md(primary,row+"\n"+row)))
 assert.ok(!hasPrimary(md(primary+"\n"+primary,row)))
 assert.ok(!hasPrimary(md("\x60\x60\x60text\n"+primary+"\n\x60\x60\x60",row)))
 assert.ok(!hasPrimary(md(primary,row.replace("84.3%","70%"))))
 assert.ok(!hasPrimary(md(primary,row.replace("Beta +1.5","Alpha -1.5"))))
})
