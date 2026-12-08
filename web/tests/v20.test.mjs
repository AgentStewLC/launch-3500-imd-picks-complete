// V20: report design, PDF generation and the timeout / PDF-download failures (see artifacts/validation.md).
// Run from web/: node --test tests/v20.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v20-"));
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };

// A recording canvas: every fillText call is kept, so the test reads exactly the text the PDF pages draw.
const draws = [], rec = [];
const ctx = () => { let px = 20; const c = { fillStyle: "", strokeStyle: "", lineWidth: 1, textAlign: "left",
  set font(f) { px = Number(/(\d+)px/.exec(f)?.[1] ?? 20); }, get font() { return `${px}px x`; },
  measureText: (s) => ({ width: [...s].length * px * 0.55 }), fillText(s, x, y) { draws.push(String(s)); rec.push({ s: String(s), y, color: c.fillStyle }); },
  fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {}, closePath() {}, rect() {}, save() {}, restore() {}, setLineDash() {}, strokeRect() {}, roundRect() {}, quadraticCurveTo() {}, bezierCurveTo() {}, createLinearGradient: () => ({ addColorStop() {} }) };
  return c; };
let canvases = 0;
globalThis.document ??= { fonts: { load: () => new Promise(() => {}), ready: Promise.resolve() }, createElement: (t) => (t === "canvas" ? (canvases++,  { width: 0, height: 0, getContext: ctx, toDataURL: () => "data:image/jpeg;base64,AAAA" }) : { click() {}, remove() {} }), body: { appendChild() {} }, documentElement: {} };
URL.createObjectURL ??= () => "blob:x"; URL.revokeObjectURL ??= () => {};
globalThis.setTimeout = ((st) => (f, ms) => st(f, Math.min(ms ?? 0, 1)))(globalThis.setTimeout);

const out = await build({ stdin: { contents: `
  import React from "react";
  const use = React.useSyncExternalStore; React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
  import { renderToStaticMarkup } from "react-dom/server.browser";
  import { createElement as h } from "react";
  import { ReportDashboard } from "./src/reportdash.tsx";
  export { forecastCards } from "./src/forecastCards";
  export * as D from "./src/reportdoc.ts";
  export * as K from "./src/toppicks.ts";
  export * as O from "./src/orders.ts";
  export * as R from "./src/engine/report.ts";
  export { recoveredDoc } from "./src/recovered.ts";
  export * as P from "./src/swarm.ts";
  export { cricketDates, parse as parseFixtures } from "./src/feed.ts";
  export { primaryCounts, feedbackLine } from "./src/pages.tsx";
  export { downloadReportPdf, downloadTextPdf } from "./src/reportpdf.ts";
  export * as V from "./src/verdict.ts";
  export { setLang } from "./src/i18n.ts";
  export { settle } from "./src/swarm.ts";
  export const dashHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc }));
  export const dashPdfHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc, onPdf: async () => {} }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
globalThis.document.addEventListener ??= () => {};
const { K, P, V, D, O, R, forecastCards, recoveredDoc, downloadReportPdf, downloadTextPdf, dashHtml, cricketDates, parseFixtures, primaryCounts, feedbackLine } = await import(pathToFileURL(f).href);

const htmlText = (h) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/<!-- -->/g, "");
const squash = (s) => s.replace(/\s+/g, "");
const MD = readFileSync(join(here, "../public/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/research.md"), "utf8"), MAN = JSON.parse(readFileSync(join(here, "../public/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/manifest.json"), "utf8"));
const opts = (doc) => ({ fileName: "r.pdf", requestId: "0x" + "ab".repeat(32), title: "Report", verify: "verified", leagues: doc.events.map((e) => e.league), starts: doc.events.map((e) => e.start) });
const pdf = async (doc) => { draws.length = 0; rec.length = 0; const file = await downloadReportPdf(doc, opts(doc)); return { file, text: draws.join(" ") }; };

test("nested v5 events keep the original forecast and still enforce schema, probability and timing", () => {
  const at = "2026-01-02T12:00:00Z", before = Date.parse(at), start = "2026-01-02T18:00:00Z";
  const event = {
    schema: "imd-picks.event/5", reportId: "test", modelVersion: "fixture", createdAt: at, timing: "pre-event",
    event: { id: "nhl:espn:100", sport: "NHL", name: "North at South", start, participants: [{ id: "n", name: "North" }, { id: "s", name: "South" }] },
    markets: [{ id: "ml", kind: "moneyline", label: "Game moneyline", period: "full game", settlement: "Includes overtime",
      outcomes: [{ id: "n", label: "North", p: .54, interval: [.48, .60], why: "North has the rest advantage. The goalie is uncertain." },
        { id: "s", label: "South", p: .46, interval: [.40, .52] }],
      mostLikely: "n", bestValue: null, confidence: "low", evidenceQuality: "low", verdict: "probability-only",
      supporting: ["Rest"], opposing: ["Lineup uncertainty"], risks: [] }],
    primary: { marketId: "ml", outcomeId: "n", tier: "no-bet", why: "The quoted price falls below the threshold." },
    alternatives: [], eventVerdict: "NO BET", sources: [{ url: "https://example.org/game", fetchedAt: at, kind: "schedule" }],
    agents: [{ role: "reviewer", participated: true, summary: "Reviewed the game" }], disclaimer: "Test research.",
  };
  const bundle = { schema: R.REPORT_SCHEMA, reports: [event] };
  const md = ["## Event 1: North at South", "**Primary prediction**: BEST PICK #1: Game moneyline, North, line: moneyline, period: full game.",
    "**Probability**: 0.54 (interval 0.48-0.60); opposing outcome 0.46.", "**Why**: North has the rest advantage.", "**Verdict**: NO BET."].join("\n");
  for (const [text, v3] of [[md, bundle], [undefined, bundle], [md, undefined]]) {
    const doc = D.buildDoc(text, [], { v3, deliveredAtMs: before });
    assert.deepEqual(doc.problems ?? [], []);
    const [card] = forecastCards(k => k, K.reportPicks(doc)).legs;
    assert.equal(card.event, "North at South");
    assert.equal(card.primary.choice, "North");
    assert.equal(card.primary.probability, .54);
    assert.match(card.primary.why, /rest advantage/);
    assert.equal(card.alternative, undefined);
  }
  assert.deepEqual(R.validateBundle(bundle, before).errors, []);
  assert.equal(event.schema, "imd-picks.event/5");
  assert.ok(R.validateBundle(bundle, Date.parse(start)).errors.length);
  assert.ok(R.validateBundle({ ...bundle, schema: R.REPORT_SCHEMA_V4 }, before).errors.length);
  const bad = structuredClone(bundle);
  bad.reports[0].markets[0].outcomes[0].p = 2;
  assert.ok(R.validateBundle(bad, before).errors.length);
  bad.reports[0] = { ...event, schema: "imd-picks.event/6" };
  assert.ok(R.validateBundle(bad, before).errors.length);
});

test("compact cards and PDF keep the original primary, one alternative, and two evidence sentences", async () => {
  const md = readFileSync(join(here, "fixtures/job-0189caff/report.md"), "utf8");
  const doc = D.buildDoc(md, [], {});
  const risk = "The starting goalie has not been confirmed.";
  doc.events.find(e => /St. Louis/.test(e.label)).topics.risks = [risk];
  const summary = K.reportPicks(doc);
  const event = summary.events.find(e => /St. Louis/.test(e.e.label));
  assert.equal(event.picks.length, 3);
  const card = forecastCards(k => k, summary, doc.cutoff).legs.find(l => l.id === event.e.n);
  assert.equal(card.primary.choice, "St. Louis Blues");
  assert.equal(card.primary.percent, "60.0%");
  assert.equal(card.riskNote, risk);
  assert.equal(card.alternative.label, K.label(event.picks[1]));
  const html = dashHtml(doc).split('<details class="forecast-details">')[0];
  assert.ok(html.includes('class="forecast-card"') && html.includes(card.primary.choice));
  assert.equal((html.match(/class="forecast-choice"/g) ?? []).length, summary.withPick);
  assert.ok(!html.includes("Alternative #3"));
  assert.ok(html.includes(risk));
  draws.length = 0;
  const file = await downloadReportPdf(doc, { ...opts(doc), compact: true });
  const rendered = squash(draws.join(" "));
  for (const e of forecastCards(k => k, summary).legs) {
    assert.ok(rendered.includes(squash(e.event)));
    if (e.primary) assert.ok(rendered.includes(squash(e.primary.why)));
    if (e.alternative) assert.ok(rendered.includes(squash(e.alternative.label)));
  }
  assert.ok(rendered.includes(squash(risk)));
  assert.ok(file.pages >= 1 && !rendered.includes("Alternative#3"));
  URL.revokeObjectURL(file.url);
  const [best, second, third] = event.picks;
  const modified = { ...event, picks: [{ ...best, why: ["Recent form improved. The sample is small. Third detail."], noP: true, odds: undefined }, second, third] };
  const quick = forecastCards(k => k, { ...summary, events: [modified, { ...event, status: "nobet", picks: [second], noBet: { verdict: "NO BET", reason: "Insufficient evidence" } }] });
  assert.equal(quick.legs[0].primary.why, "Recent form improved. The sample is small.");
  assert.equal(quick.legs[0].primary.probability, undefined);
  assert.equal(quick.legs[1].primary, undefined);
  assert.equal(quick.legs[1].alternative.label, K.label(second));
  assert.equal(quick.breakEven, undefined);
  assert.equal(quick.total, "Incomplete");
});

test("new research orders compare sport evidence with a margin-free market within existing job budgets", () => {
  for (const count of [1, 4, 5, 9, 10, 14]) {
    const games = Array.from({length: count}, (_, i) => ({key: String(i), label: "Away " + i + " at Home " + i, league: { name: "NHL", path: "hockey/nhl", sport: "NHL" }, start: "2026-12-20T22:00:00Z", espnId: String(1000 + i)}));
    const job = O.jobBody(games);
    assert.ok(job.fits && job.limits.chars <= 6999);
    const { objective, steps } = JSON.parse(job.body);
    assert.equal(steps.length, 3);
    assert.match(objective, /one distinct supported alternative/);
    assert.match(objective, /two short sentences/);
    assert.match(steps[0].objective, /shrink small samples toward baseline/i);
    assert.match(steps[2].objective, /margin-free probabilities/);
  }
});

test("recovered cards show the four winners the research names and only explicitly supported alternatives", () => {
  const doc = recoveredDoc(MD, MAN);
  const { legs, total } = forecastCards(k => k, K.reportPicks(doc), doc.cutoff);
  assert.deepEqual(legs.map(l => [l.primary.choice, l.primary.probability]), [
    ["Florida Panthers", .56], ["Ottawa Senators", .52], ["Colorado Avalanche", .57], ["New York Rangers", .60]
  ]);
  assert.deepEqual(legs.map(l => l.alternative?.choice), [undefined, "Over 5.5", "Under 6.5", "Under 6.5"]);
  assert.ok(legs[0].primary.why.includes("Main risk"));
  assert.ok(legs.every(l => l.primary.why.includes("goal differential")));
  assert.notEqual(total, "Incomplete");
});
test("full research PDF retains the last section of a report over 200,000 characters", async () => {
  const paragraph = "The original research gives the supporting statistics and sources for this prediction.\n\n";
  const longWord = "x".repeat(3500);
  const report = paragraph.repeat(2400) + longWord + "\n\n## Final source notes";
  assert.ok(report.length > 200_000);
  draws.length = 0;
  const result = await downloadTextPdf(report, { fileName: "full.pdf", requestId: "test", title: "Research", verify: "Verified" });
  assert.ok(result.pages > 1 && result.bytes > 0);
  assert.ok(draws.includes("Final source notes"));
  assert.equal(draws.filter(s => /^x+$/.test(s)).join(""), longWord);
  const view = readFileSync(join(here, "../src/pages.tsx"), "utf8");
  assert.doesNotMatch(view, /downloadTextPdf\([^,]*\.slice\(/);
  URL.revokeObjectURL(result.url);
});

test("timeout fix: a gateway that stalls forever is abandoned and the next gateway serves the report", async () => {
  const body = new TextEncoder().encode("# report");
  const seen = [];
  const real = globalThis.fetch;
  globalThis.fetch = (url, init) => { seen.push(String(url)); if (seen.length === 1) return new Promise((_, rej) => init?.signal?.addEventListener("abort", () => rej(init.signal.reason ?? new Error("aborted")))); return Promise.resolve(new Response(body)); };
  try {
    const r = await P.download("ipfs://bafyexample/result.md");
    assert.equal(new TextDecoder().decode(r.bytes), "# report");
    assert.equal(seen.length, 2, "moved to the second gateway");
    assert.ok(P.FETCH_TIMEOUT_MS > 0 && P.FETCH_TIMEOUT_MS <= 30_000);
  } finally { globalThis.fetch = real; }
});

test("timeout fix: when every source stalls the error names the timeout instead of hanging", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (_u, init) => new Promise((_, rej) => init?.signal?.addEventListener("abort", () => rej(init.signal.reason ?? new Error("aborted"))));
  try { await assert.rejects(P.download("ipfs://bafyexample/x"), /timed out|abort/i); } finally { globalThis.fetch = real; }
});

test("PDF: a real recovered Swarm report exports every pick, the statistical analysis and the final verdict, even when fonts never load", async () => {
  const doc = recoveredDoc(MD, MAN);
  const { file, text } = await pdf(doc);
  assert.ok(file.pages >= 2 && file.bytes > 0 && file.name === "r.pdf" && file.url.startsWith("blob:"), JSON.stringify({ ...file, blob: undefined }));
  const s = squash(text), k = K.reportPicks(doc);
  for (const ev of k.events) for (const p of ev.picks) { assert.ok(s.includes(squash(p.selection)), p.selection); assert.ok(s.includes(squash(K.pctText(p.p))), K.pctText(p.p)); }
  assert.ok(text.includes("Statistical analysis"));
  assert.equal((text.match(/Final verdict/g) ?? []).length, k.events.filter((e) => e.picks.length).length, "one verdict per event with a pick");
  assert.ok(!/NO BET/.test(text));
});

test("PDF and web show the identical final verdict text for every event", async () => {
  const doc = recoveredDoc(MD, MAN);
  const { text } = await pdf(doc);
  const web = squash(htmlText(dashHtml(doc)));
  const k = K.reportPicks(doc), tr = (x, v) => x.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? ""));
  for (const ev of k.events) { const v = V.verdictOf(tr, ev); if (!v) continue; for (const line of [v.pick, v.figures, ...v.risks]) { assert.ok(squash(text).includes(squash(line)), `pdf: ${line}`); assert.ok(web.includes(squash(line)), `web: ${line}`); } }
});

test("PDF: long event names and titles wrap in full, never cut with an ellipsis", async () => {
  const long = "Wolverhampton Wanderers Football Club Under 21 Development Squad at Brighton and Hove Albion Football Club Under 21 Development Squad";
  const doc = recoveredDoc(MD, MAN); doc.events[0] = { ...doc.events[0], label: long }; doc.title = "A very long report title ".repeat(8).trim();
  const { text } = await pdf(doc);
  assert.ok(squash(text).includes(squash(long)), "full event label drawn");
  assert.ok(squash(text).includes(squash(doc.title)), "full title drawn on the cover");
  assert.ok(!rec.some((r) => r.s.endsWith("…") && long.startsWith(r.s.slice(0, 20))), "no clipped event label");
});

test("PDF: one canvas is reused across exports and released after each file (iOS canvas memory)", async () => {
  const doc = recoveredDoc(MD, MAN);
  const before = canvases; await pdf(doc); await pdf(doc); await pdf(doc);
  assert.ok(canvases - before <= 1, `${canvases - before} canvases for 3 exports`);
});

test("cricket uses published days plus saved fixtures and never sells a placeholder time", () => {
  const days = ["20261205", "20261206", "20261212", "20261215"];
  assert.deepEqual(cricketDates(days, ["2026-12-12T00:00:00Z", "2026-12-29T00:00:00Z"], ["20261215"]), [days[0], days[2], days[3]]);
  assert.deepEqual(cricketDates(days, undefined, []), days);
  const teams = ["Heat", "Sixers"].map(displayName => ({ team: { displayName } }));
  const parse = timeValid => parseFixtures({ events: [{ id: "10", competitions: [{ id: "10", date: "2026-12-15T08:15Z", timeValid, competitors: teams }] }] }, { id: 21, sport: "Cricket", name: "Big Bash League", path: "cricket/8044", teams: true })[0];
  assert.match(parse(true).label, / vs /);
  assert.equal(parse(true).unconfirmed, undefined);
  for (const time of [false, undefined]) assert.ok(parse(time).unconfirmed && parse(time).dateOnly);
});

test("finished cricket reads explicit winners including string flags and treats uncertain outcomes separately", () => {
  const pick = { market: "Match winner", selection: "Heat" };
  const comp = { status: { type: { state: "post" } }, competitors: [{ team: { displayName: "Sixers" }, winner: "false" }, { team: { displayName: "Heat" }, winner: "true" }] };
  assert.equal(P.cricketWinner(comp, pick).result, "won");
  assert.equal(P.cricketWinner(comp, { ...pick, selection: "Sixers" }).result, "lost");
  assert.equal(P.cricketWinner({ ...comp, status: { type: { state: "in" } } }, pick).result, "pending");
  assert.equal(P.cricketWinner({ ...comp, competitors: comp.competitors.map(t => ({ ...t, winner: false })) }, pick).result, "manual");
  assert.equal(P.cricketWinner({ ...comp, status: { ...comp.status, summary: "No result" } }, pick).result, "void");
  assert.equal(P.cricketWinner(comp, { ...pick, market: "First innings winner" }).result, "manual");
});

test("main-pick record separates pending, manual and void and sends comparable pre-start outcomes for calibration", () => {
  const rows = ["won", "lost", "pending", "manual", "void", "won"].map((result, i) => ({
    before: i !== 5, primary: { probability: .6, result }, alternative: { result: "won" }, result, winner: null, g: { verdict: "no-pick" }
  }));
  assert.deepEqual(primaryCounts(rows), { total: 5, won: 1, lost: 1, pending: 1, manual: 1, voids: 1, settled: 2, launch: true });
  assert.match(feedbackLine(rows), /Main picks n=2, hit 50\.0%, forecast 60\.0%/);
});
