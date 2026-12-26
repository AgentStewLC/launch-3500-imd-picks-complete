// Replay delivered research locally. These checks never launch a job or fetch new odds.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const stored = readFileSync(join(web, "tests/fixtures/job-0189caff/report.json"), "utf8");
const markdown = readFileSync(join(web, "tests/fixtures/job-0189caff/report.md"), "utf8");
const cutoff = "2026-12-02T22:40:00Z";
const storage = new Map();
globalThis.localStorage ??= { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
globalThis.document ??= { documentElement: {}, addEventListener() {} };
const built = await build({ stdin: { contents: `
  import React from "react";
  const use = React.useSyncExternalStore;
  React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
  import { renderToStaticMarkup } from "react-dom/server.browser";
  import { PicksBoard } from "./src/toppicksboard";
  import { ReportDashboard } from "./src/reportdash";
  export { buildDoc, primaryPrice } from "./src/reportdoc";
  export { reportPicks, primaryQuote, displayPrices, valueText, oddsText, calcText, forecastStatus, CANON_RULE } from "./src/toppicks";
  export { currentQuotes, candidatesOf } from "./src/bestbet";
  export { validate, settleEv, validSettlement, outcomeEv } from "./src/engine/report";
  export { forecastCards } from "./src/forecastCards";
  export { picksRows, priceRows } from "./src/reportpdf";
  export { hasEntry, setLang, tr } from "./src/i18n";
  export const html = summary => renderToStaticMarkup(React.createElement(PicksBoard, { s: summary }));
  export const detailsHtml = doc => renderToStaticMarkup(React.createElement(ReportDashboard, { doc }));
`, resolveDir: web, loader: "tsx" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "error",
  define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const file = join(mkdtempSync(join(tmpdir(), "imd-quote-value-")), "report.mjs");
writeFileSync(file, built.outputFiles[0].text);
const m = await import(pathToFileURL(file).href);
const t = (key, values = {}) => key.replace(/\{([^}]+)\}/g, (_, name) => String(values[name] ?? `{${name}}`));
const read = (bundle, md = markdown) => m.buildDoc(md, [], { v3: bundle, deliveredAtMs: Date.parse(cutoff) });
const primaryOf = (bundle, id = "nhl:espn:401892841") => {
  const report = bundle.reports.find(r => r.event.id === id);
  const market = report.markets.find(q => q.id === report.primary.marketId);
  return { report, market, outcome: market.outcomes.find(o => o.id === report.primary.outcomeId) };
};
const picked = (doc, id = "nhl:espn:401892841") => m.reportPicks(doc).events.find(e => e.e.eventId === id);
const gameTables = html => [...html.matchAll(/<div class="table-scroll" role="region" aria-label="Game markets · [^"]*"[^>]*><table\b[\s\S]*?<\/table>/g)].map(x => x[0]);

test("combined forecast odds require a web source even when an unsourced observation remains readable", () => {
  for (const url of [undefined, "", "reports/internal-odds.md", "javascript:unverified", "https://example.com/verified-odds"]) {
    const doc = read(JSON.parse(stored));
    const event = doc.events.find(e => e.eventId === "nhl:espn:401892841");
    doc.events = [event];
    const primary = event.canon.picks.find(p => p.rank === 1);
    primary.url = url;
    for (const row of event.prices.filter(p => p.key === primary.key)) row.url = url;
    const summary = m.reportPicks(doc);
    assert.equal(summary.events[0].picks[0].odds.decimal, primary.decimal, "the recorded price is still readable");
    const cards = m.forecastCards(t, summary, doc.cutoff);
    const sourced = url === "https://example.com/verified-odds";
    assert.equal(cards.combined.priced, sourced ? 1 : 0);
    assert.equal(cards.combined.missing, sourced ? 0 : 1);
    assert.equal(Boolean(cards.legs[0].quote), sourced);
  }
});

test("unverifiable quote labels are translated without claiming the only problem is its time", () => {
  const key = "Odds unavailable because the recorded quote could not be verified";
  for (const lang of ["fr", "es", "pt", "it", "ru", "ja", "zh", "th", "pcm", "hi"]) {
    m.setLang(lang);
    assert.ok(m.hasEntry(lang, key));
    assert.notEqual(m.tr(key), key);
  }
  m.setLang("en");
});

test("the delivered NHL forecasts keep their exact picks, order, confidence and valid prices when replayed years later", t => {
  t.mock.method(Date, "now", () => Date.parse("2036-12-02T22:40:00Z"));
  const bundle = JSON.parse(stored), original = JSON.stringify(bundle);
  const doc = read(bundle), summary = m.reportPicks(doc);
  assert.equal(doc.problems, undefined);
  assert.deepEqual(summary.events.map(e => e.e.eventId), bundle.summary.rankedEventIds);
  for (const event of summary.events) {
    const { report } = primaryOf(bundle, event.e.eventId);
    const declarations = [report.primary, ...report.alternatives];
    event.picks.forEach((pick, index) => {
      const declaration = declarations[index], market = report.markets.find(x => x.id === declaration.marketId);
      const outcome = market.outcomes.find(x => x.id === declaration.outcomeId);
      assert.equal(pick.key, `${market.id}/${outcome.id}`);
      assert.equal(pick.p, outcome.p);
      assert.equal(pick.odds.decimal, outcome.price.decimal);
      assert.equal(pick.ev, outcome.ev);
      assert.equal(pick.rank, index + 1);
    });
  }
  assert.deepEqual(summary.conf, { HIGH: 0, MODERATE: 1, LOW: 2 });
  const event = picked(doc);
  const pdfRow = m.priceRows(event.e, false, doc.cutoff).find(row => /Two-way moneyline/.test(row[0]) && row[1] === "St. Louis Blues");
  assert.equal(pdfRow[7], "+4.4%");
  assert.match(m.detailsHtml(doc), /<td class="num good-t">\+4\.4%<\/td>/);
  assert.equal(JSON.stringify(bundle), original);
});

test("a canonical quote older than the report's 72-hour window stays recorded without a current value claim", () => {
  const bundle = JSON.parse(stored), { outcome } = primaryOf(bundle);
  outcome.price.observedAt = "2026-11-26T10:00:00Z";
  const doc = read(bundle), event = picked(doc), pick = event.picks[0];
  assert.equal(doc.problems, undefined);
  assert.deepEqual([pick.key, pick.p, pick.rank, pick.confidence], ["moneyline/home", 0.6, 1, "MODERATE"]);
  assert.equal(pick.odds, undefined);
  assert.equal(pick.historical.decimal, outcome.price.decimal);
  assert.equal(pick.historical.at, outcome.price.observedAt);
  assert.equal(pick.ev, undefined);
  assert.equal(pick.implied, undefined);
  assert.equal(pick.qualifying, false);
  assert.match(m.valueText(t, pick), /Outside the price window/);
  assert.match(m.oddsText(t, pick), /Historical price, observed 2026-11-26/);
  assert.equal(m.forecastStatus(t, event, pick), "Forecast only");
  const summary = m.reportPicks(doc), html = m.html(summary);
  assert.match(html, /Historical price, observed 2026-11-26/);
  const pdfRows = m.picksRows(summary).rows;
  assert.match(pdfRows[0][4], /Historical price, observed 2026-11-26/);
  assert.equal(pdfRows[0][5], "–");
  assert.equal(m.forecastCards(t, summary, doc.cutoff).legs[0].quote, undefined);
  const raw = event.e.prices.find(row => row.key === pick.key), rawBefore = JSON.stringify(raw);
  assert.ok(raw.ev > 0, "the delivered source row is preserved for the original report");
  const detail = m.detailsHtml(doc);
  const table = gameTables(detail).find(x => /Game markets · Pittsburgh/.test(x));
  assert.ok(table, "the full report detail table is rendered");
  const row = [...table.matchAll(/<tr>[\s\S]*?<\/tr>/g)].map(x => x[0]).find(x => /Two-way moneyline/.test(x) && /St\. Louis Blues/.test(x));
  assert.match(row, /2026-11-26T10:00:00Z/);
  assert.match(row, /Outside the price window\. Value not computed\./);
  assert.doesNotMatch(row, /\+4\.4%|class="num good-t"/);
  const pdfDetail = m.priceRows(event.e, false, doc.cutoff).find(row => /Two-way moneyline/.test(row[0]) && row[1] === "St. Louis Blues");
  assert.equal(pdfDetail[4], outcome.price.decimal.toFixed(2), "PDF formatting is two decimals only");
  assert.equal(raw.decimal, outcome.price.decimal, "raw quote retains full precision");
  assert.equal(pdfDetail[7], "Outside the price window. Value not computed.");
  assert.equal(JSON.stringify(raw), rawBefore);
});

test("Markdown-only timing comes from the recorded research cutoff and singular Start field", () => {
  const event = text => m.reportPicks(m.buildDoc(text, [])).events.find(e => /St\. Louis/.test(e.e.label));
  const doc = m.buildDoc(markdown, []), original = event(markdown);
  assert.equal(doc.cutoff, "2026-12-02T22:26:41Z");
  assert.equal(original.e.start, "2026-12-03T01:00:00Z");
  assert.equal(original.picks[0].odds.decimal, 1.740741);
  assert.ok(original.picks[0].ev > 0);
  const late = event(markdown.replaceAll("2026-12-02T22:26:41Z", "2026-12-02T22:27:00Z")).picks[0];
  assert.equal(late.historical.at, "2026-12-02T22:27:00Z");
  assert.equal(late.ev, undefined);
  const noTimes = event(markdown.replace(/^Start[^\n]*$/gm, "").replace(/Research cutoff:\s*\*\*[^*]+\*\*\./, "")).picks[0];
  assert.equal(noTimes.odds.decimal, 1.740741);
  assert.equal(noTimes.ev, undefined);
});

test("a canonical quote after cutoff or at event start is recorded without look-ahead value", () => {
  for (const observation of ["2026-12-02T22:41:00Z", "2026-12-03T01:00:00Z"]) {
    const bundle = JSON.parse(stored), { outcome } = primaryOf(bundle);
    outcome.price.observedAt = observation;
    const doc = read(bundle), pick = picked(doc).picks[0];
    assert.equal(doc.problems, undefined);
    assert.equal(pick.odds, undefined);
    assert.equal(pick.historical.at, observation);
    assert.equal(pick.ev, undefined);
    assert.equal(pick.qualifying, false);
  }
});

test("a newer observation at the same book does not silently replace the Swarm's canonical price", () => {
  const bundle = JSON.parse(stored), { outcome } = primaryOf(bundle);
  outcome.prices = [{ ...outcome.price, decimal: 1.6, observedAt: "2026-12-02T22:35:00Z" }];
  const doc = read(bundle, ""), event = picked(doc), pick = event.picks[0];
  assert.equal(pick.odds, undefined);
  assert.equal(pick.historical.decimal, outcome.price.decimal);
  assert.equal(pick.ev, undefined);
  assert.equal(pick.qualifying, false);
  assert.equal(m.currentQuotes(event.e, { cutoff }).prices.find(q => q.key === pick.key).decimal, 1.6);
});

test("legacy binary EV on a push market is withheld without dropping its declared primary", () => {
  const bundle = JSON.parse(stored), { market, outcome } = primaryOf(bundle);
  market.kind = "draw-no-bet";
  market.label = "Draw no bet";
  market.settlement = "Regulation time; a draw refunds the stake";
  for (const row of market.outcomes) delete row.settle;
  // Older deliveries were allowed to carry this binary figure for readability.
  assert.deepEqual(m.validate(primaryOf(bundle).report).filter(e => !/deliveredAt/.test(e)), []);
  assert.ok(outcome.ev > 0);
  const doc = read(bundle, ""), event = picked(doc), pick = event.picks[0];
  assert.equal(doc.problems, undefined);
  assert.equal(pick.selection, "St. Louis Blues");
  assert.equal(pick.p, 0.6);
  assert.equal(pick.odds.decimal, outcome.price.decimal);
  assert.equal(pick.ev, undefined);
  assert.equal(pick.qualifying, false);
  assert.match(m.valueText(t, pick), /push probability was not reported/);
  assert.equal(event.e.canon.picks[0].ev, undefined);
  assert.ok(!m.calcText(t, pick, event).some(s => /expected value/.test(s)));
});

test("a complete push settlement split keeps its valid settlement-aware EV", () => {
  const bundle = JSON.parse(stored), { market } = primaryOf(bundle);
  market.kind = "draw-no-bet";
  market.label = "Draw no bet";
  market.settlement = "Regulation time; a draw refunds the stake";
  const home = market.outcomes.find(o => o.id === "home"), away = market.outcomes.find(o => o.id !== "home");
  Object.assign(home, { p: 0.6, interval: [0.5, 0.7], settle: { win: 0.6, push: 0.1, loss: 0.3 } });
  Object.assign(away, { p: 0.3, interval: [0.2, 0.4], settle: { win: 0.3, push: 0.1, loss: 0.6 } });
  for (const o of market.outcomes) o.ev = m.settleEv(o.settle, o.price.decimal);
  const doc = read(bundle, ""), pick = picked(doc).picks[0];
  assert.equal(doc.problems, undefined);
  assert.equal(pick.ev, home.ev);
  assert.ok(Math.abs(pick.ev - (pick.p * pick.odds.decimal - 1)) > 0.09);
  assert.equal(pick.valueNote, undefined);
});

test("an unsourced canonical price remains readable but cannot assert verified value", () => {
  const bundle = JSON.parse(stored), { outcome } = primaryOf(bundle);
  delete outcome.price.url;
  const doc = read(bundle), pick = picked(doc).picks[0];
  assert.equal(pick.odds.decimal, outcome.price.decimal);
  assert.equal(pick.ev, undefined);
  assert.equal(pick.qualifying, false);
  assert.ok(pick.cautions.some(c => c.k === "The recorded price has no source link."));
});

test("the primary-detail quote cannot borrow a higher price with an omitted line or settlement", () => {
  const { e } = picked(read(JSON.parse(stored)));
  const primary = { selection: "Under 6.5", market: "Game total", line: 6.5, period: "Full game", unit: "goals", settlement: "Overtime included", probability: 0.6 };
  const exact = { market: primary.market, outcome: primary.selection, line: primary.line, period: primary.period, unit: primary.unit, rule: primary.settlement,
    probability: 0.6, decimal: 1.8, book: "Book", at: "2026-12-02T22:20:00Z", url: "https://example.com/odds", prop: false, ev: 0.08 };
  for (const mismatch of [{ line: undefined }, { rule: undefined }, { period: "First period" }, { unit: "cards" }, { outcome: "Over 6.5" }]) {
    const event = { ...e, primary, canon: undefined, prices: [exact, { ...exact, ...mismatch, decimal: 2.8, at: "2026-12-02T22:30:00Z" }] };
    assert.equal(m.primaryPrice(event).decimal, 1.8);
    assert.equal(m.primaryQuote(event, cutoff).price.decimal, 1.8);
  }
  for (const missing of ["unit", "settlement"]) {
    const event = { ...e, primary: { ...primary, [missing]: undefined }, canon: undefined, prices: [exact] };
    assert.equal(m.primaryPrice(event), undefined, missing);
    assert.equal(m.primaryQuote(event, cutoff).price, undefined, missing);
  }
});

function markdownSettlement(split, p = 0.6, market = "Draw no bet", line = "") {
  const md = `## 1. Alpha vs Beta — 2026-12-03T01:00:00Z\n\n**Primary prediction** — **BEST PICK #1: ${market}, Alpha**\n\n| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source | Line | Settlement split | Verdict | Why |\n|---|---|---|---|---|---|---|---|---|---|---|\n| ${market} | Alpha | ${p * 100}% | Book | 2 | 2026-12-02T22:20:00Z | https://example.com/odds | ${line} | ${split} | BEST PICK #1 | EV +70%. Recorded reasoning. |\n`;
  return m.buildDoc(md, [], { deliveredAtMs: Date.parse(cutoff) });
}

test("malformed Markdown settlement parts cannot produce EV on cards, fallback candidates or detail tables", () => {
  for (const [split, p] of [
    ["win 80% push 10% loss 10%", 0.6],
    ["win 100.5% push 0% loss 0%", 1],
    ["win 60% push -10% loss 40%", 0.6],
    ["win +60% push −10% loss +50%", 0.6],
    ["win 60% push 10% loss 10%", 0.6],
    ["win 60% push 40%", 0.6],
    ["push 40% loss 60%", 0.6],
    ["win 60% push NaN loss 40%", 0.6],
    ["win 60% push Infinity loss 40%", 0.6],
    ["win 60e309 push 0 loss 40", 0.6],
    ["win 50% win 10% loss 40%", 0.6],
    ["W 0.8 / P 0.1 / L 0.1", 0.6],
    ["W 0.6 / P -0.1 / L 0.5", 0.6],
    ["W 0.6 / win 0.1 / L 0.3", 0.6],
  ]) {
    const doc = markdownSettlement(split, p), event = m.reportPicks(doc).events[0], pick = event.picks[0];
    assert.equal(pick.selection, "Alpha", split);
    assert.equal(pick.p, p, split);
    assert.equal(pick.odds.decimal, 2, split);
    assert.equal(pick.ev, undefined, split);
    assert.equal(pick.qualifying, false, split);
    assert.equal(m.candidatesOf(event.e, { cutoff }).length, 0, split);
    assert.doesNotMatch(m.valueText(t, pick), /Value \+/, split);
    const html = m.detailsHtml(doc);
    const table = gameTables(html).find(x => /Game markets · Alpha/.test(x));
    assert.ok(table, split);
    assert.doesNotMatch(table, /class="num good-t"|<td[^>]*>\+70/, split);
    assert.match(m.priceRows(event.e, false, doc.cutoff)[0][7], /Value not computed|Value unavailable/, split);
  }
});

test("valid full and half settlements keep their own EV and accept only finite complete probability parts", () => {
  for (const [split, p, market, line, ev] of [
    ["win +60% push +10% loss +30%", 0.6, "Draw no bet", "", 0.3],
    ["win 40% half-win 20% push 10% half-loss 10% loss 20%", 0.4, "Asian handicap", -0.25, 0.25],
    ["win .6 loss .4", 0.6, "Draw no bet", "", 0.2],
    ["W 0.6 / L 0.4", 0.6, "Two-way moneyline", "", 0.2],
    ["W 40% / HW 20% / P 10% / HL 10% / L 20%", 0.4, "Asian handicap", -0.25, 0.25],
  ]) {
    const doc = markdownSettlement(split, p, market, line), event = m.reportPicks(doc).events[0], pick = event.picks[0];
    assert.ok(Math.abs(pick.ev - ev) < 1e-12, split);
    assert.equal(pick.qualifying, true, split);
    assert.ok(Math.abs(m.candidatesOf(event.e, { cutoff })[0].ev - ev) < 1e-12, split);
    assert.match(m.priceRows(event.e, false, doc.cutoff)[0][7], /^\+/, split);
  }
  for (const split of [{ win: 0.6, loss: 0.4, push: null }, { win: 0.6, loss: NaN }, { win: 0.6, push: 0.4 }, { win: 0.6, loss: 0.4, halfLoss: -0.1 }]) {
    assert.equal(m.validSettlement(split, 0.6), false);
    assert.equal(m.outcomeEv({ kind: "draw-no-bet" }, { p: 0.6, settle: split }, 2), undefined);
  }
});

test("an unsourced fallback quote stays recorded in its original order without displayed value or combined odds", () => {
  const doc = read(JSON.parse(stored)), event = picked(doc), original = event.e.canon.picks[0];
  const row = event.e.prices.find(p => p.key === original.key);
  const e = { ...event.e, canon: undefined, prices: [{ ...row, url: undefined }] };
  const legacy = { ...doc, events: [e] }, pick = m.reportPicks(legacy).events[0].picks[0];
  assert.equal(pick.selection, original.selection);
  assert.equal(pick.p, original.p);
  assert.equal(pick.odds.decimal, original.decimal);
  assert.equal(pick.ev, undefined);
  assert.equal(pick.qualifying, false);
  assert.equal(m.valueText(t, pick), "Value not computed");
  assert.equal(m.primaryQuote(e, cutoff).price, undefined);
  assert.equal(m.priceRows(e, false, cutoff)[0][7], "Value not computed");
});

function quoteRecovery(mismatch = {}) {
  const bundle = JSON.parse(stored), { report, market, outcome } = primaryOf(bundle, "nhl:espn:401892840");
  bundle.reports = [report];
  bundle.summary.rankedEventIds = [report.event.id];
  market.period = "Full game";
  market.unit = "goals";
  const quote = { market: market.label, outcome: outcome.label, line: market.line, period: market.period, unit: market.unit, rule: market.settlement,
    decimal: outcome.price.decimal, book: outcome.price.book, at: outcome.price.observedAt, url: outcome.price.url, ...mismatch };
  delete outcome.price;
  delete outcome.prices;
  delete outcome.ev;
  delete outcome.breakEven;
  for (const o of market.outcomes) { delete o.noVig; delete o.edge; }
  const md = `# Report\n\n## 1. ${report.event.name} — ${report.event.start}\n\n**Primary prediction** — **BEST PICK #1: ${quote.market}, ${quote.outcome}**\n\n| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source | Line | Period | Rule | Unit | Verdict | Why |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n| ${quote.market} | ${quote.outcome} | ${outcome.p * 100}% | ${quote.book} | ${quote.decimal} | ${quote.at} | ${quote.url} | ${quote.line ?? ""} | ${quote.period ?? ""} | ${quote.rule ?? ""} | ${quote.unit ?? ""} | BEST PICK #1 | Exact outcome rationale. |\n`;
  return { doc: read(bundle, md), report, quote };
}

test("verified Markdown can recover a canonical quote only for the exact side, line, period, unit and settlement", () => {
  const valid = quoteRecovery();
  assert.equal(valid.doc.problems, undefined);
  assert.equal(picked(valid.doc, valid.report.event.id).picks[0].odds.decimal, valid.quote.decimal);
  const alias = quoteRecovery({ rule: "W/L" });
  assert.equal(picked(alias.doc, alias.report.event.id).picks[0].odds.decimal, alias.quote.decimal);
  for (const mismatch of [{ outcome: "Over 6.5" }, { line: 5.5 }, { period: "First period" }, { period: undefined }, { unit: "cards" }, { unit: undefined }, { rule: "Regulation only" }, { rule: undefined }, { rule: "W/L; regulation only" }, { rule: "W/L; void on a tie" }, { rule: "W/P/L" }, { rule: "W/L", period: "Regulation (60 minutes)" }]) {
    const { doc, report } = quoteRecovery(mismatch), pick = picked(doc, report.event.id).picks[0];
    assert.equal(pick.selection, "Under 6.5");
    assert.equal(pick.odds, undefined, JSON.stringify(mismatch));
    assert.equal(pick.ev, undefined, JSON.stringify(mismatch));
  }
});

test("the canonical method disclosure is localized in every supported non-English language", () => {
  try {
    for (const lang of ["fr", "es", "pt", "it", "ru", "ja", "zh", "th", "hi", "pcm"]) {
      assert.ok(m.hasEntry(lang, m.CANON_RULE), lang);
      m.setLang(lang);
      assert.notEqual(m.tr(m.CANON_RULE), m.CANON_RULE, lang);
      assert.deepEqual(m.tr(m.CANON_RULE).match(/\{[^}]+\}/g), m.CANON_RULE.match(/\{[^}]+\}/g), lang);
    }
  } finally { m.setLang("en"); }
});
