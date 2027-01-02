// Replays the exact six-match Swarm delivery that produced the customer's PDF.
// These fixtures are public, hash-addressed artifacts; tests never launch a job.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const draws = [];
const canvasContext = () => {
  let size = 20;
  return { fillStyle: "", strokeStyle: "", lineWidth: 1, textAlign: "left",
    set font(value) { size = Number(/(\d+)px/.exec(value)?.[1] ?? 20); }, get font() { return `${size}px sans-serif`; },
    measureText: text => ({ width: [...text].length * size * 0.55 }), fillText(text) { draws.push(String(text)); },
    fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {}, closePath() {}, rect() {}, save() {}, restore() {}, setLineDash() {}, strokeRect() {}, roundRect() {}, quadraticCurveTo() {}, bezierCurveTo() {}, createLinearGradient: () => ({ addColorStop() {} }) };
};
const storage = new Map();
globalThis.localStorage ??= { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
globalThis.document ??= { documentElement: {}, addEventListener() {}, createElement: tag => tag === "canvas" ? { width: 0, height: 0, getContext: canvasContext, toDataURL: () => "data:image/jpeg;base64,AAAA" } : { click() {}, remove() {} }, body: { appendChild() {} } };
const built = await build({ stdin: { contents: `export { buildDoc, pushCapable, v3Checks } from "./src/reportdoc"; export { reportPicks } from "./src/toppicks"; export { forecastCards } from "./src/forecastCards"; export { winRanking } from "./src/forecastRanking"; export { canonicalGame } from "./src/swarm"; export { customerText } from "./src/reportdoc"; export { verdictOf } from "./src/verdict"; export { picksRows, downloadReportPdf, downloadTextPdf } from "./src/reportpdf"; export { setLang, hasEntry, tr } from "./src/i18n";`, resolveDir: web, loader: "ts" }, bundle: true, platform: "node", format: "esm", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, loader: { ".woff2": "empty", ".css": "empty" } });
const path = join(mkdtempSync(join(tmpdir(), "imd-dec8-fidelity-")), "report.mjs");
writeFileSync(path, built.outputFiles[0].text);
const { buildDoc, pushCapable, v3Checks, reportPicks, forecastCards, winRanking, customerText, canonicalGame, verdictOf, picksRows, downloadReportPdf, downloadTextPdf, setLang, hasEntry, tr } = await import(pathToFileURL(path).href);
const jsonText = readFileSync(join(web, "tests/fixtures/job-09f1c2d9/report.json"), "utf8");
const md = readFileSync(join(web, "tests/fixtures/job-09f1c2d9/report.md"), "utf8");
const source = JSON.parse(jsonText), deliveredAtMs = Date.parse("2026-12-05T22:05:00Z");
const paths = ["soccer/ger.1", "soccer/ger.1", "soccer/ita.1", "soccer/ita.1", "soccer/eng.1", "soccer/esp.1"];
const known = source.reports.map((r, i) => ({ label: r.event.name, espnId: r.event.id.split(":").at(-1), path: paths[i], start: r.event.start }));
const translate = (key, values = {}) => key.replace(/\{([^}]+)\}/g, (_, name) => String(values[name] ?? `{${name}}`));
const expected = [
  ["Draw or VfB Stuttgart", 0.689, 1.286, "LOW", "Under 3.5", 0.528, 1.87],
  ["Borussia Dortmund", 0.571, 1.615, "MODERATE", "Over 2.5", 0.522, 1.588],
  ["Under 3.5", 0.593, 1.571, "MODERATE", "AC Milan -1.5", 0.552, 1.625],
  ["Juventus", 0.635, 1.417, "MODERATE", "Udinese +1.5", 0.603, 1.606],
  ["Tottenham Hotspur or Arsenal", 0.712, 1.3, "MODERATE", "Under 2.5", 0.564, 1.909],
  ["Athletic Club +1.5", 0.651, 1.556, "LOW", "Under 3.5", 0.603, 1.714],
];

test("December 5 fixtures match both original artifact hashes", () => {
  const hash = text => createHash("sha256").update(text).digest("hex");
  assert.equal(hash(jsonText), "2b6b93c65061736512cf24873991e2286fa460d09b14f6301555ba8cabc822b8");
  assert.equal(hash(md), "bb1eed5d601ffbe3e5aab4e7be9a23ff55faea4b38ea039c23abd17531cb7c04");
});

for (const structured of [true, false]) test(`${structured ? "Structured plus Markdown" : "Markdown alone"}: all six original forecasts, alternatives and quotes remain attached`, () => {
  const bundle = JSON.parse(jsonText), original = JSON.stringify(bundle);
  const doc = buildDoc(md, [], { v3: structured ? bundle : undefined, known, deliveredAtMs });
  assert.equal(doc.problems, undefined);
  assert.deepEqual([doc.purchased, doc.delivered, doc.events.length], [6, 6, 6]);
  const summary = reportPicks(doc), cards = forecastCards(translate, summary, doc.cutoff);
  assert.deepEqual(summary.conf, { HIGH: 0, MODERATE: 4, LOW: 2 });
  assert.deepEqual(summary.events.map(e => e.e.espnId), known.map(k => k.espnId));
  summary.events.forEach((event, i) => {
    const [selection, p, decimal, confidence, alternative, altP, altDecimal] = expected[i];
    assert.equal(event.status, "ok");
    assert.equal(event.picks.length, 2);
    const [main, alt] = event.picks;
    assert.deepEqual([main.rank, main.selection, main.p, main.odds.decimal, main.confidence], [1, selection, p, decimal, confidence]);
    assert.deepEqual([alt.rank, alt.selection, alt.p, alt.odds.decimal], [2, alternative, altP, altDecimal]);
    assert.ok(Math.abs(main.p - 1 / main.odds.decimal) > 0.001, "model estimate is never replaced with bookmaker break-even");
    assert.ok(main.why.length && alt.why.length);
    assert.equal(main.confidenceDerived, false);
    assert.deepEqual([cards.legs[i].primary.choice, cards.legs[i].primary.probability, cards.legs[i].alternative.choice], [selection, p, alternative]);
    assert.equal(cards.legs[i].primary.status, "Forecast only");
    assert.ok(cards.legs[i].quote, "the canonical quote stays eligible for combined-price arithmetic");
    assert.equal(cards.legs[i].binary, true);
    assert.equal(cards.legs[i].primary.confidenceConflict, [0, 5].includes(i));
    if ([0, 5].includes(i)) assert.match(cards.legs[i].primary.confidenceNote, /Forecast confidence: LOW; market table confidence:/);
    if (structured) {
      assert.equal(event.e.canon.source, "json");
      assert.equal(event.e.sport, "soccer");
      assert.equal(main.ev, main.p * main.odds.decimal - 1);
      assert.equal(event.e.canon.picks[0].evStated, false);
      assert.ok(event.e.notes.some(n => n.label === "Price calculations"));
      assert.ok(event.e.notes.some(n => n.label === "Internal research references"));
      assert.ok(event.e.sources.every(s => /^https?:/.test(s.url)));
    }
  });
  assert.equal(cards.total, "9.35 (+835)");
  assert.equal(cards.breakEven, "10.7%");
  assert.equal(cards.note, "Theoretical combined odds (not executable)");
  assert.equal(JSON.stringify(bundle), original, "display recovery does not modify original research");
});

test("strict delivery validation still exposes source-reference and rounded-EV defects", () => {
  const errors = v3Checks(source, { known, deliveredAtMs });
  assert.equal(errors.length, 6);
  assert.ok(errors.every(e => e.includes("every source needs an http(s) URL") && e.some(s => s.endsWith(": EV wrong"))));
});

test("only internal stage documents are moved out of web citations; malformed external sources still fail", () => {
  const bundle = JSON.parse(jsonText);
  bundle.reports[0].sources[0].url = "javascript:invalid()";
  const doc = buildDoc(undefined, [], { v3: bundle, known, deliveredAtMs });
  assert.match(doc.problems.join(" "), /failed validation.*http\(s\) URL/);
  assert.equal(doc.events[0].primary, undefined);
  assert.deepEqual(doc.events[0].canon.picks, []);
  assert.ok(doc.events[0].canon.gap);
});

test("a malformed source entry is a validation failure instead of crashing the report reader", () => {
  const bundle = JSON.parse(jsonText);
  bundle.reports[0].sources.push(null);
  const doc = buildDoc(undefined, [], { v3: bundle, known, deliveredAtMs });
  assert.ok(doc.problems.some(p => p.includes("failed validation")));
  assert.equal(doc.events[0].primary, undefined);
  assert.deepEqual(doc.events[0].canon.picks, []);
  assert.ok(doc.events[0].canon.gap);
});

test("source metadata recovery never accepts invalid model probabilities", () => {
  const bundle = JSON.parse(jsonText);
  bundle.reports[0].markets.find(m => m.id === bundle.reports[0].primary.marketId).outcomes.find(o => o.id === bundle.reports[0].primary.outcomeId).p = 1.1;
  const doc = buildDoc(undefined, [], { v3: bundle, known, deliveredAtMs });
  assert.ok(doc.problems.some(p => p.includes("failed validation")));
  assert.deepEqual(doc.events[0].canon.picks, []);
  assert.ok(doc.events[0].canon.gap);
});

test("generic sports namespace cannot match the same ESPN number in a different sport", () => {
  const bundle = JSON.parse(jsonText);
  bundle.reports[0].event.sport = "basketball";
  assert.ok(v3Checks(bundle, { known, deliveredAtMs })[0].some(p => p.includes("not one of the purchased events")));
  const doc = buildDoc(undefined, [], { v3: bundle, known, deliveredAtMs });
  assert.ok(doc.problems.some(p => p.includes("failed validation")));
  assert.deepEqual(doc.events[0].canon.picks, []);
  assert.ok(doc.events[0].canon.gap);
});

test("display recovery keeps duplicate-event and unrelated-purchase guards", () => {
  const duplicate = JSON.parse(jsonText);
  duplicate.reports.push(structuredClone(duplicate.reports[0]));
  const doc = buildDoc(md, [], { v3: duplicate, known, deliveredAtMs });
  assert.equal(doc.events.length, 6);
  assert.equal(doc.events.filter(e => e.espnId === known[0].espnId).length, 1);
  assert.ok(doc.problems.some(p => p.includes("more than once; only the first is shown")));
  const unrelated = JSON.parse(jsonText);
  unrelated.reports[0].event.id = "sports:espn:999999999";
  assert.ok(v3Checks(unrelated, { known, deliveredAtMs })[0].some(p => p.includes("not one of the purchased events")));
  const wrong = buildDoc(undefined, [], { v3: unrelated, known, deliveredAtMs });
  assert.deepEqual(wrong.events[0].canon.picks, []);
  assert.ok(wrong.events[0].canon.gap);
  assert.equal(wrong.events[0].primary, undefined);
});

test("Markdown confidence is not copied from a different probability or period", () => {
  for (const text of [md.replace("0.689 (intervalle", "0.690 (intervalle"), md.replace("période temps réglementaire (90 min + arrêts)", "période first half")]) {
    const doc = buildDoc(text, [], { v3: JSON.parse(jsonText), known, deliveredAtMs });
    const main = reportPicks(doc).events.find(e => e.e.espnId === known[0].espnId).picks[0];
    assert.equal(main.confidence, "MODERATE");
    assert.equal(main.confidenceConflict, undefined);
  }
});

test("an explicit structured forecast confidence takes precedence over market and companion confidence", () => {
  const bundle = JSON.parse(jsonText);
  bundle.reports[0].primary.confidence = "LOW";
  const text = md.replace("- **Confidence** : LOW", "- **Confidence** : HIGH");
  const main = reportPicks(buildDoc(text, [], { v3: bundle, known, deliveredAtMs })).events[0].picks[0];
  assert.equal(main.confidence, "LOW");
  assert.deepEqual(main.confidenceConflict, { forecast: "LOW", market: "MODERATE" });
  bundle.reports[0].primary.confidence = "unknown";
  const fallback = reportPicks(buildDoc(undefined, [], { v3: bundle, known, deliveredAtMs })).events[0].picks[0];
  assert.equal(fallback.confidence, "MODERATE");
  assert.equal(fallback.confidenceDerived, false);
});

test("negated push wording does not withhold binary EV; actual push or half settlements still do", () => {
  for (const rule of ["sans push", "full win/loss, no push; extra time excluded", "without push"]) assert.equal(pushCapable({ market: "Match result (1X2)", rule }), false);
  for (const row of [{ market: "Goal total", line: 3, rule: "no push" }, { market: "Asian handicap", line: 0.25, rule: "no push" }, { market: "Match winner", rule: "Void: stakes returned if tied" }]) assert.equal(pushCapable(row), true);
  assert.equal(pushCapable({ market: "Asian handicap", line: 0.5, rule: "no push" }), false);
});

test("a quote from another handicap line, period or ambiguous row is never attached", () => {
  const variants = [
    md.replace("| Handicap (spread) Real Madrid -1.5 | Athletic Club +1.5 | 90' + arrêts | -1.5", "| Handicap (spread) Real Madrid -2.5 | Athletic Club +1.5 | 90' + arrêts | -2.5"),
    md.replace("| Handicap (spread) Real Madrid -1.5 | Athletic Club +1.5 | 90' + arrêts", "| Handicap (spread) Real Madrid -1.5 | Athletic Club +1.5 | first half"),
    md.replace(/^(\| Handicap \(spread\) Real Madrid -1\.5 \| Athletic Club \+1\.5 .+)$/m, "$1\n$1"),
    ...["First half", "Second half", "1H", "Q1", "Asian", "Extra time"].map(qualifier => md.replace("| Handicap (spread) Real Madrid -1.5 | Athletic Club +1.5 | 90' + arrêts | -1.5", `| Handicap (spread) ${qualifier} Real Madrid -1.5 | Athletic Club +1.5 | — | -1.5`)),
  ];
  for (const text of variants) {
    const main = reportPicks(buildDoc(text, [], { known, deliveredAtMs })).events[5].picks[0];
    assert.equal(main.selection, "Athletic Club +1.5");
    assert.equal(main.p, 0.651);
    assert.equal(main.odds, undefined);
  }
});

test("highest primary probability comes first without reordering the original report, alternatives or combined odds", () => {
  const doc = buildDoc(md, [], { v3: JSON.parse(jsonText), known, deliveredAtMs });
  const summary = reportPicks(doc), incoming = JSON.stringify(summary);
  const ranked = winRanking(summary);
  assert.deepEqual(ranked.map(x => x.index), [4, 0, 5, 3, 2, 1]);
  assert.deepEqual(ranked.map(x => x.probability), [0.712, 0.689, 0.651, 0.635, 0.593, 0.571]);
  assert.deepEqual(ranked.map(x => x.rank), [1, 2, 3, 4, 5, 6]);
  assert.equal(JSON.stringify(summary), incoming);
  assert.equal(forecastCards(translate, summary, doc.cutoff).total, "9.35 (+835)");
});

test("ties retain their source order, zero is valid, missing and unverified picks remain unranked", () => {
  const doc = buildDoc(md, [], { v3: JSON.parse(jsonText), known, deliveredAtMs });
  const item = reportPicks(doc).events[0];
  const row = (p, attrs = {}) => ({ ...item, picks: [
    { ...item.picks[1], rank: 2, p: .99 }, { ...item.picks[0], p, odds: undefined, ...attrs },
  ] });
  const events = [row(.45), row(.77), row(0, { noP: true }), row(.77), row(0), row(NaN),
    { ...row(.95), status: "nobet" }, { ...row(.98), e: { ...item.e, sourceKind:"research", requestReview:{verification:"unverified"} } },
    { ...row(.84), e: { ...item.e, sourceKind:"research", requestReview:{verification:"verified",coverage:"analysed"} } },
    row(1.01), row(-.1), { ...row(.89), status:"undelivered" }];
  const result = winRanking({events});
  assert.deepEqual(result.map(x => x.index), [8,1,3,0,4,2,5,6,7,9,10,11]);
  assert.deepEqual(result.slice(0,5).map(x => x.rank), [1,2,2,4,5]);
  assert.equal(result[4].probability, 0);
  assert.ok(result.slice(5).every(x => x.rank === undefined && x.probability === undefined));
});

test("compact PDF exports all six primary forecasts and alternatives once, including the two confidence disclosures", async () => {
  setLang("en");
  draws.length = 0;
  const doc = buildDoc(md, [], { v3: JSON.parse(jsonText), known, deliveredAtMs });
  const file = await downloadReportPdf(doc, { fileName: "six-match-regression.pdf", requestId: "09f1c2d9-9770-4a38-99ec-3d366a7f4c81", title: "IMD PICKS", verify: "Verified original artifacts", leagues: doc.events.map(e => e.league), starts: doc.events.map(e => e.start), compact: true });
  assert.doesNotMatch(draws.join(" "), /\bNO BET\b/i);
  assert.ok(draws.includes("Picks by win probability"));
  const order = ["71.2%", "68.9%", "65.1%", "63.5%", "59.3%", "57.1%"].map(item => draws.indexOf(item));
  assert.ok(order.every((at, i) => at >= 0 && (!i || at > order[i-1])));
  assert.ok(file.pages <= 6, `six-event compact PDF has ${file.pages} pages`);
  assert.equal(draws.filter(s => s === "BEST PICK #1").length, 6);
  assert.equal(draws.filter(s => s.startsWith("Alternative #1")).length, 6);
  assert.equal(draws.filter(s => s.startsWith("Forecast confidence: LOW;")).length, 2);
  for (const [selection, p] of expected) {
    assert.ok(draws.includes(selection), `${selection} is drawn in the PDF`);
    assert.ok(draws.some(s => s.includes(`${Math.round(p * 1000) / 10}%`)), `${p} is drawn as model probability`);
  }
  const pdf = Buffer.from(await file.blob.arrayBuffer()).toString("latin1");
  assert.match(pdf, /^%PDF-/);
  URL.revokeObjectURL(file.url);
});

test("the full French export includes the ranking and recovered preliminary research omits it", async () => {
  const summary = reportPicks(buildDoc(md, [], { v3: JSON.parse(jsonText), known, deliveredAtMs }));
  setLang("fr");
  try {
    for (const preliminary of [false, true]) {
      draws.length = 0;
      const pdf = await downloadTextPdf("# Rapport", { fileName: "fixture.pdf", requestId: "test", title: "Test", verify: "Test", summary, preliminary });
      assert.equal(draws.includes("Pronostics par probabilité de gain"), !preliminary);
      if (!preliminary) assert.ok(draws.indexOf("71.2%") >= 0 && draws.indexOf("71.2%") < draws.indexOf("68.9%"));
      URL.revokeObjectURL(pdf.url);
    }
  } finally { setLang("en"); }
});

test("confidence discrepancy note is available in every supported non-English language", () => {
  const key = "Forecast confidence: {forecast}; market table confidence: {market}.";
  for (const lang of ["fr", "es", "pt", "it", "ru", "ja", "zh", "th", "pcm", "hi"]) {
    setLang(lang);
    assert.equal(hasEntry(lang, key), true, lang);
    const note = tr(key, { forecast: "LOW", market: "MODERATE" });
    assert.ok(note.includes("LOW") && note.includes("MODERATE"));
    assert.doesNotMatch(note, /\{forecast\}|\{market\}/);
  }
  setLang("en");
});

test("New and historical verdicts retain the forecast without promoting a wager", () => {
  setLang("en");
  for (const [verdict, tier] of [["FORECAST ONLY", "forecast-only"], ["NO BET", "no-bet"]]) {
    const v3 = JSON.parse(jsonText);
    for (const r of v3.reports) {
      r.eventVerdict = verdict;
      r.primary.tier = tier;
      const game = canonicalGame(r);
      assert.equal(game.verdict, "no-pick");
      assert.ok(game.pick.selection);
    }
    const summary = reportPicks(buildDoc(md.replaceAll("NO BET", verdict), [], { v3, known, deliveredAtMs }));
    const rows = picksRows(summary).rows;
    assert.equal(rows.length, 6);
    for (const [i, ev] of summary.events.entries()) {
      assert.equal(ev.picks[0].selection, expected[i][0]);
      assert.equal(ev.picks[0].p, expected[i][1]);
      assert.equal(rows[i].at(-1), "Forecast only");
      assert.doesNotMatch(JSON.stringify(verdictOf(translate, ev)), /NO BET/i);
    }
  }
  assert.equal(customerText("Draw No Bet | NO BET: price"), "Draw No Bet | Forecast only: price");
  setLang("fr");
  assert.equal(tr("Forecast only"), "Pronostic seulement");
  setLang("en");
});

test("14 selections: partial odds count only the ten original verified primary quotes", () => {
  const doc = buildDoc(md, [], { v3: JSON.parse(jsonText), known, deliveredAtMs });
  const summary = reportPicks(doc), original = summary.events[0];
  const events = Array.from({ length: 14 }, (_, i) => ({
    ...original,
    e: { ...original.e, n: i + 1, label: "Event " + (i + 1) },
    picks: original.picks.map(p => p.rank === 1 && i >= 10 ? { ...p, odds: undefined } : p),
  }));
  const cards = forecastCards(translate, { ...summary, events }, doc.cutoff);
  assert.equal(cards.total, "Incomplete");
  assert.equal(cards.combined.priced, 10);
  assert.equal(cards.combined.missing, 4);
  assert.equal(cards.combined.decimal, null);
  assert.equal(cards.breakEven, undefined);
  assert.deepEqual(cards.missingEvents, ["Event 11", "Event 12", "Event 13", "Event 14"]);
  assert.match(cards.partial, /10\/14.*not executable/);
  assert.ok(cards.legs.every(l => l.primary && l.alternative), "predictions and alternatives survive missing prices");
  const expected = original.picks[0].odds.decimal ** 10;
  assert.ok(Math.abs(cards.combined.partialDecimal - expected) < .001);
  const zero = forecastCards(translate, { ...summary, events: events.slice(10) }, doc.cutoff);
  assert.equal(zero.partial, undefined);
  assert.equal(zero.combined.priced, 0);
});

test("a 14-event paid bundle with an explicit draw refund retains every declared primary and alternative", () => {
  const generated = Array.from({length:14}, (_, i) => {
    const r = structuredClone(source.reports[i % source.reports.length]);
    const path = paths[i % paths.length];
    r.event.id = path + ":espn:" + (999000+i);
    r.event.sport = path;
    r.markets.push({
      id:"regulation-dnb", kind:"draw-no-bet", label:"Regulation winner, draw refunded",
      period:"regulation", settlement:"Regulation tie returns the stake", unit:"team",
      outcomes:[
        {id:"away",label:"Away",p:.43,interval:[.35,.50],settle:{win:.43,push:.24,loss:.33}},
        {id:"push",label:"Draw, stake refunded",p:.24,interval:[.20,.30]},
        {id:"home",label:"Home",p:.33,interval:[.25,.40],settle:{win:.33,push:.24,loss:.43}},
      ],
      mostLikely:"away",bestValue:null,confidence:"low",evidenceQuality:"moderate",
      verdict:"probability-only",supporting:[],opposing:["Synthetic settlement fixture"],risks:[],
    });
    return r;
  });
  const bundle = {...source,reports:generated};
  const order = generated.map(r => ({path:r.event.sport,espnId:r.event.id.split(":").at(-1),label:r.event.name,start:r.event.start}));
  const original = JSON.stringify(bundle);
  const doc = buildDoc(undefined, [], {v3:bundle,known:order,deliveredAtMs});
  const cards = forecastCards(translate, reportPicks(doc), doc.cutoff);
  assert.equal(cards.legs.length,14);
  assert.equal(doc.events.filter(e => e.canon?.picks.length === 2).length,14);
  cards.legs.forEach((card,i)=>{
    const r=generated[i], p=r.primary, a=r.alternatives[0];
    const find=d=>r.markets.find(m=>m.id===d.marketId).outcomes.find(o=>o.id===d.outcomeId);
    assert.equal(card.primary.probability,find(p).p);
    assert.equal(card.alternative.probability,find(a).p);
  });
  assert.equal(JSON.stringify(bundle),original);
});

test("explicit OT/SO scope is reconciled only with one exact matching Markdown winner row", () => {
  // Existing public fixture, not the customer's private report.
  const bundle = JSON.parse(readFileSync(join(web, "tests/fixtures/job-0189caff/report.json"), "utf8"));
  const r = structuredClone(bundle.reports[1]), m = r.markets.find(x => x.id === r.primary.marketId);
  const o = m.outcomes.find(x => x.id === r.primary.outcomeId);
  m.label = "Winner including overtime and shootout";
  m.period = "full game incl. OT/SO";
  const order = [{path:"hockey/nhl",espnId:r.event.id.split(":").at(-1),label:r.event.name,start:r.event.start}];
  const pct = (o.p * 100).toFixed(1) + "%";
  const row = `| ${m.label} | ${m.period} | ${o.label} | ${pct} | 50%-80% |`;
  const mdHead = `### 1. ${r.event.name}\n\n**Primary prediction** — ${o.label} (incl. OT/SO), ${pct}. Matching companion explanation.\n\n`;
  const table = "|Market|Settles on|Outcome|p|Range|\n|---|---|---|---|---|\n" + row;
  const supplied = {...bundle,reports:[r]};
  const before = JSON.stringify(supplied);
  const run = text => buildDoc(text, [], {v3:supplied,known:order});
  const ok = run(mdHead + table);
  assert.ok(!ok.problems?.some(p => p.includes("different market, line or period")), ok.problems?.join("; "));
  assert.equal(ok.events[0].canon.picks[0].p,o.p);
  assert.equal(ok.events[0].canon.picks[0].key,r.primary.marketId+"/"+r.primary.outcomeId);
  assert.match(ok.events[0].explanation,/Matching companion explanation/);
  for (const bad of [
    mdHead,
    mdHead + table.replace(m.period,"regulation 60 minutes"),
    mdHead + table.replace(pct,"99.9%"),
    mdHead + table + "\n" + row,
    mdHead.replace("incl. OT/SO","regulation") + table,
    mdHead.replace(pct,"99.9%") + table,
    mdHead + table.replace(m.label,"Total including overtime and shootout"),
  ]) {
    const doc = run(bad);
    assert.ok(doc.problems?.some(p=>p.includes("different market, line or period")), "inconsistent companion must retain a warning");
    assert.equal(doc.events[0].canon.picks[0].p,o.p);
    assert.doesNotMatch(doc.events[0].explanation,/Matching companion explanation/);
  }
  assert.equal(JSON.stringify(supplied),before);
});
