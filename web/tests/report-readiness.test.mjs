// A hash-matched delivery is not necessarily a readable report. Cover the customer
// view and both PDF routes without creating paid jobs or changing original files.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const draws = [];
const context = () => {
  let size = 20;
  return { fillStyle: "", strokeStyle: "", lineWidth: 1, textAlign: "left",
    set font(value) { size = Number(/(\d+)px/.exec(value)?.[1] ?? 20); }, get font() { return `${size}px sans-serif`; },
    measureText: text => ({ width: [...text].length * size * .55 }), fillText(text) { draws.push(String(text)); },
    fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {}, closePath() {}, rect() {},
    save() {}, restore() {}, setLineDash() {}, strokeRect() {}, roundRect() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    createLinearGradient: () => ({ addColorStop() {} }) };
};
const storage = new Map();
globalThis.localStorage ??= { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
globalThis.document ??= { documentElement: {}, addEventListener() {},
  createElement: tag => tag === "canvas" ? { width: 0, height: 0, getContext: context, toDataURL: () => "data:image/jpeg;base64,AAAA" } : { click() {}, remove() {} }, body: { appendChild() {} } };
const built = await build({ stdin: { contents: `
  import React from "react";
  const use = React.useSyncExternalStore;
  React.useSyncExternalStore = (subscribe, read, server) => use(subscribe, read, server ?? read);
  import { renderToStaticMarkup } from "react-dom/server.browser";
  import { ReportDashboard } from "./src/reportdash";
  import { ForecastCards } from "./src/forecastCardsView";
  export { buildDoc } from "./src/reportdoc";
  export { reportPicks } from "./src/toppicks";
  export { reportReadiness, originalResearchText, REPORT_READINESS_KEYS } from "./src/reportReadiness";
  export { reportExportSections } from "./src/dashboardPdf";
  export { downloadReportPdf, downloadTextPdf } from "./src/reportpdf";
  export { REPORT_READINESS_UI_KEYS } from "./src/i18n-report-readiness";
  export { hasEntry, setLang, tr } from "./src/i18n";
  export const html = (doc, originalText) => renderToStaticMarkup(React.createElement(ReportDashboard, { doc, originalText }));
  export const cardsHtml = picks => renderToStaticMarkup(React.createElement(ForecastCards, { picks }));
`, resolveDir: web, loader: "tsx" }, bundle: true, platform: "node", format: "esm", write: false, logLevel: "error",
  define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty", ".webp": "empty", ".jpg": "empty" } });
const path = join(mkdtempSync(join(tmpdir(), "imd-report-readiness-")), "report.mjs");
writeFileSync(path, built.outputFiles[0].text);
const m = await import(pathToFileURL(path).href);
const text = readFileSync(join(web, "tests/fixtures/job-09f1c2d9/report.md"), "utf8");
const json = JSON.parse(readFileSync(join(web, "tests/fixtures/job-09f1c2d9/report.json"), "utf8"));
const source = () => m.buildDoc(text, [], { v3: structuredClone(json), deliveredAtMs: Date.parse("2026-12-05T22:05:00Z") });
const broken = () => {
  const doc = source();
  for (const e of doc.events) { e.primary = undefined; e.prices = []; e.canon = { picks: [], gap: "Fixture forecast could not be recovered." }; }
  doc.problems = ["Fixture reading failure: the source could not be matched."];
  return doc;
};
const original = "# Original research\n\nORIGINAL_RESEARCH_SURVIVES — exact supplied source.\n\nNo replacement prediction was created.";
const pdfOptions = doc => ({ fileName: "readiness.pdf", requestId: "test", title: "Report", verify: "File integrity checked",
  leagues: doc.events.map(e => e.league), starts: doc.events.map(e => e.start), originalText: original });

test("readiness distinguishes valid research from missing or unreadable forecasts without changing inputs", () => {
  const doc = source(), summary = m.reportPicks(doc), snapshot = JSON.stringify(summary);
  const ready = m.reportReadiness(summary);
  assert.equal(ready.state, "ready");
  assert.deepEqual([ready.total, ready.readable, ready.forecasts, ready.ranked.length], [6, 6, 6, 6]);
  assert.equal(JSON.stringify(summary), snapshot);
  const unusable = m.reportReadiness(m.reportPicks(broken()));
  assert.deepEqual([unusable.state, unusable.readable, unusable.affected.length, unusable.showRanking, unusable.showCombined], ["unavailable", 0, 6, false, false]);
  assert.equal(m.originalResearchText(doc, original), original);
});

test("all unreadable events produce one visible issue and open original research, not empty cards or ranking", () => {
  const doc = broken(), rendered = m.html(doc, original);
  assert.equal((rendered.match(/class="report-readiness"/g) ?? []).length, 1);
  assert.match(rendered, /Report needs attention/);
  assert.match(rendered, /Research is readable for 0 of 6 events\./);
  assert.match(rendered, /class="report-source" open=""/);
  assert.match(rendered, /ORIGINAL_RESEARCH_SURVIVES/);
  assert.doesNotMatch(rendered, /class="forecast-card"|class="win-ranking"|class="forecast-total"|class="forecast-details"/);
  assert.equal(m.cardsHtml(m.reportPicks(doc)), "");
});

test("partial reports keep every valid choice and list only the affected event in the attention notice", () => {
  const doc = source();
  const failed = doc.events[1];
  failed.primary = undefined; failed.prices = []; failed.canon = { picks: [], gap: "Fixture mismatch." };
  doc.problems = ["Fixture mismatch."];
  const picks = m.reportPicks(doc), readiness = m.reportReadiness(picks), rendered = m.html(doc, original), cards = m.cardsHtml(picks);
  assert.equal(readiness.state, "partial");
  assert.equal(readiness.readable, 5);
  assert.deepEqual(readiness.affected.map(row => row.e.label), [failed.label]);
  assert.match(rendered, /Partial report/);
  assert.match(rendered, /Research is readable for 5 of 6 events\./);
  assert.match(rendered, /class="report-source"><summary>/);
  assert.equal((cards.match(/class="forecast-card"/g) ?? []).length, 5);
  assert.equal((cards.match(/class="win-row"/g) ?? []).length, 5);
  assert.doesNotMatch(cards, /Original forecast could not be recovered|Unranked/);
  for (const row of readiness.available) assert.ok(cards.includes(row.picks[0].selection.replaceAll("&", "&amp;")));
});

test("an explicit insufficient-evidence decision is readable research, never a parser failure", () => {
  const doc = source();
  for (const e of doc.events) {
    e.primary = undefined; e.prices = [];
    e.canon = { picks: [], insufficient: true, decisionWhy: "The available evidence did not support a forecast.", eventVerdict: "NO BET" };
  }
  const summary = m.reportPicks(doc), readiness = m.reportReadiness(summary), rendered = m.html(doc);
  assert.deepEqual([readiness.state, readiness.readable, readiness.forecasts], ["ready", 6, 0]);
  assert.match(rendered, /The available evidence did not support a forecast/);
  assert.doesNotMatch(rendered, /Report needs attention|class="win-ranking"|class="forecast-total"/);
  assert.equal((m.cardsHtml(summary).match(/class="forecast-card"/g) ?? []).length, 6);
});

test("qualitative forecasts remain readable without an invented numeric ranking", () => {
  const doc = source();
  for (const e of doc.events) { e.canon = undefined; e.prices = []; e.primary.probability = undefined; e.explanation = "The source supports this qualitative selection."; }
  const summary = m.reportPicks(doc), readiness = m.reportReadiness(summary), rendered = m.cardsHtml(summary);
  assert.deepEqual([readiness.state, readiness.readable, readiness.ranked.length], ["ready", 6, 0]);
  assert.match(rendered, /Probability not stated/);
  assert.doesNotMatch(rendered, /class="win-ranking"/);
  assert.equal((rendered.match(/class="forecast-card"/g) ?? []).length, 6);
});

test("compact and full canvas PDFs expose unreadable research and retain the original text", async () => {
  for (const compact of [true, false]) {
    draws.length = 0;
    const doc = broken(), file = await m.downloadReportPdf(doc, { ...pdfOptions(doc), compact });
    const output = draws.join(" ");
    assert.match(output, /Report needs attention/);
    assert.match(output, /Research is readable for 0 of 6 events/);
    assert.match(output, /ORIGINAL_RESEARCH_SURVIVES/);
    assert.doesNotMatch(output, /Picks by win probability|Approximate combined odds|Original forecast could not be recovered|BEST PICK #1/);
    assert.ok(file.bytes > 0 && file.pages > 0);
    URL.revokeObjectURL(file.url);
  }
});

test("full research PDF omits empty rankings and the empty forecast table", async () => {
  draws.length = 0;
  const file = await m.downloadTextPdf(original, { fileName: "original.pdf", requestId: "test", title: "Report", verify: "File integrity checked", summary: m.reportPicks(broken()) });
  const output = draws.join(" ");
  assert.match(output, /Report needs attention/);
  assert.match(output, /ORIGINAL_RESEARCH_SURVIVES/);
  assert.doesNotMatch(output, /Picks by win probability|Your forecasts at a glance|Original forecast could not be recovered/);
  URL.revokeObjectURL(file.url);
});

test("the actual DOM PDF export accepts and includes an attention section without requiring a forecast card", () => {
  const header = { textContent: "Report" }, recovery = { textContent: original };
  const root = entries => ({ querySelector: selector => entries[selector] ?? null });
  assert.deepEqual(m.reportExportSections(root({ ".rhead": header, ".report-readiness": recovery })), [header, recovery]);
  const cards = { querySelector: selector => selector === ".forecast-card" ? {} : null };
  assert.deepEqual(m.reportExportSections(root({ ".rhead": header, ".report-readiness": recovery, ".forecast-cards": cards })), [header, recovery, cards]);
  assert.deepEqual(m.reportExportSections(root({ ".rhead": header, ".forecast-cards": cards })), [header, cards]);
  assert.throws(() => m.reportExportSections(root({ ".rhead": header })), /not ready to export/);
});

test("readiness and file-integrity messages are translated in every supported non-English language", () => {
  assert.deepEqual(m.REPORT_READINESS_UI_KEYS.slice(0, 8), [...m.REPORT_READINESS_KEYS]);
  for (const lang of ["fr", "es", "pt", "it", "ru", "ja", "zh", "th", "pcm", "hi"]) {
    m.setLang(lang);
    for (const key of m.REPORT_READINESS_UI_KEYS) {
      assert.equal(m.hasEntry(lang, key), true, `${lang}: ${key}`);
      assert.doesNotMatch(m.tr(key, { n: 3, m: 6 }), /\{[nm]\}/);
    }
  }
  m.setLang("en");
});

test("readable forecasts with source differences retain neutral details after the cards and in both PDFs", async () => {
  const doc = source();
  doc.problems = ["Source discrepancy must remain visible."];
  const ready = m.reportReadiness(m.reportPicks(doc));
  assert.equal(ready.state,"ready");
  const rendered = m.html(doc, original);
  assert.doesNotMatch(rendered,/The report could not be read completely|Partial report|Report needs attention/);
  assert.match(rendered,/Research is readable for 6 of 6 events/);
  assert.match(rendered,/Report reading details/);
  assert.ok(rendered.indexOf('class="forecast-cards"') < rendered.indexOf("Source discrepancy must remain visible."));
  const header = {}, cards = {querySelector: () => ({})}, notes = {};
  const root = {querySelector: selector => ({".rhead":header,".forecast-cards":cards,".report-consistency":notes}[selector] ?? null)};
  assert.deepEqual(m.reportExportSections(root),[header,cards,notes]);
  for (const compact of [true,false]) {
    draws.length=0;
    const file = await m.downloadReportPdf(doc,{...pdfOptions(doc),compact});
    const output=draws.join(" ");
    assert.match(output,/Report reading details/);
    assert.match(output,/Source discrepancy must remain visible/);
    assert.doesNotMatch(output,/The report could not be read completely|Partial report|Report needs attention/);
    assert.ok(output.indexOf("Picks by win probability") < output.indexOf("Source discrepancy must remain visible"));
    URL.revokeObjectURL(file.url);
  }
});
