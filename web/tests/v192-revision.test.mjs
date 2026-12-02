// V19.2 revision: one test per reviewer finding on V19.1 (per-outcome Why in structured reports, push-market sum rule
// in the brief, recovered first screen, historical price snapshot, research tables in the PDF, event caution wording,
// exact-market counter). Run from web/: node --test tests/v192-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v192-"));
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
const out = await build({ stdin: { contents: `
  import React from "react";
  const use = React.useSyncExternalStore; React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
  import { renderToStaticMarkup } from "react-dom/server.browser";
  import { createElement as h } from "react";
  import { ReportDashboard } from "./src/reportdash.tsx";
  export * as D from "./src/reportdoc.ts";
  export * as K from "./src/toppicks.ts";
  export * as R from "./src/engine/report.ts";
  export { recoveredDoc } from "./src/recovered.ts";
  export { jobBody } from "./src/orders.ts";
  export { tr } from "./src/i18n.ts";
  export const dashHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { D, K, R, recoveredDoc, jobBody, tr, dashHtml } = await import(pathToFileURL(f).href);
const dec = (s) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/<!-- -->/g, "");
const AT = "2027-02-28T10:00:00Z", START = "2027-03-01T15:00:00Z", DELIV = Date.parse(AT) + 60e3, URL = "https://fixturebook.example.com/odds";
const price = (decimal) => ({ decimal, book: "FixtureBook", observedAt: AT, url: URL });
const market = (id, kind, label, outcomes, o = {}) => R.derive({ id, kind, label, line: o.line, unit: o.unit, period: o.period ?? "Full game", settlement: o.settlement ?? "Count result", outcomes, mostLikely: "", bestValue: null, confidence: "medium", evidenceQuality: "moderate", verdict: o.verdict ?? "pick", supporting: o.supporting ?? [], opposing: ["o"], risks: [] });
const report = (markets, primary, cov) => ({ schema: "imd-picks.report/5", reportId: "r", modelVersion: "m", createdAt: AT, deliveredAt: AT, event: { id: "soccer:espn:740001", sport: "soccer", name: "Fulham at Arsenal", start: START, participants: [{ id: "t1", name: "Fulham" }, { id: "t2", name: "Arsenal" }] }, markets, primary, coverage: cov.map((m) => ({ market: m, status: "analysed" })), sources: [{ url: "https://example.com/statistics", fetchedAt: AT, kind: "stats" }], agents: [{ role: "reviewer", model: "m", participated: true }], timing: "pre-event", disclaimer: "d" });
const ML = () => market("ml", "1x2", "Moneyline", [{ id: "a", label: "Arsenal", p: 0.8, interval: [0.74, 0.86], price: price(1.5) }, { id: "d", label: "Draw", p: 0.12, interval: [0.08, 0.16] }, { id: "f", label: "Fulham", p: 0.08, interval: [0.05, 0.11] }], { settlement: "Regular time result" });
const BTTS = (why) => market("btts", "btts", "Both teams to score", [{ id: "y", label: "Yes", p: 0.64, interval: [0.57, 0.71], price: price(1.8), ...(why ? { why } : {}) }, { id: "n", label: "No", p: 0.36, interval: [0.29, 0.43] }]);
const MDWHY = "Both teams have scored in 9 of 10 games.";
const md = `# R\n\n## 1. Fulham at Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**, period full game.\n- **Probability:** 0.80 (0.74–0.86)\n\n| Market | Selection | Period | Line | Unit | Settlement | Swarm % | Book | Decimal | Observed UTC | Source | Why |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n| Moneyline | Arsenal | Full game | | | Regular time result | 80% | FixtureBook | 1.50 | ${AT} | ${URL} | Arsenal win 70% at home. |\n| Both teams to score | Yes | Full game | | | Count result | 64% | FixtureBook | 1.80 | ${AT} | ${URL} | ${MDWHY} |\n`;
const docOf = (r, m) => D.buildDoc(m, [], { v3: { schema: r.schema, reports: [r] }, deliveredAtMs: DELIV });
const pickOf = (doc, sel) => K.reportPicks({ ...doc, cutoff: AT }).events[0].picks.find((p) => p.selection === sel);

test("cd6c08: the Markdown Why survives the structured projection; a structured outcome why wins; nested reasons reach the recovered Under 6.5", () => {
  const r = report([ML(), BTTS()], { marketId: "ml", outcomeId: "a", why: "Arsenal are strong at home." }, ["Moneyline", "Both teams to score"]);
  assert.deepEqual(R.validate(r), []);
  const doc = docOf(r, md);
  const yes = pickOf(doc, "Yes");
  assert.ok(yes, "Yes is a pick"); assert.equal(yes.p, 0.64); assert.equal(yes.odds.decimal, 1.8);
  assert.ok(yes.why.includes(MDWHY), "the matched Markdown Why is the pick's reason");
  const html = dec(dashHtml(doc));
  assert.ok(html.includes(MDWHY));
  // A structured per-outcome why takes precedence.
  const own = pickOf(docOf(report([ML(), BTTS("JSON: both defences concede often.")], { marketId: "ml", outcomeId: "a", why: "w" }, ["Moneyline", "Both teams to score"]), md), "Yes");
  assert.equal(own.why[0], "JSON: both defences concede often."); assert.ok(!own.why.includes(MDWHY));
  // An ambiguous Markdown row (two Totals over 2.5 in different units, the row names no unit) is not attached to either.
  const tot = (id, unit, p) => market(id, "total", "Total", [{ id: "o", label: "Over 2.5", p, interval: [p - 0.05, p + 0.05], price: price(1.75) }, { id: "u", label: "Under 2.5", p: 1 - p, interval: [1 - p - 0.05, 1 - p + 0.05] }], { line: 2.5, unit, settlement: `Count ${unit}` });
  const md2 = md.replace(/\| Both teams to score[^\n]*\n/, `| Total | Over 2.5 | Full game | 2.5 | | | 66% | FixtureBook | 1.75 | ${AT} | ${URL} | Ambiguous reason. |\n`);
  const d2 = docOf(report([ML(), tot("goals", "goals", 0.68), tot("cards", "yellow cards", 0.62)], { marketId: "ml", outcomeId: "a", why: "w" }, ["Moneyline", "Total goals", "Total cards"]), md2);
  assert.ok(K.reportPicks({ ...d2, cutoff: AT }).events[0].picks.every((p) => !p.why.includes("Ambiguous reason.")));
  // Recovered research: the reasons nested under "Best value candidate: Under 6.5" belong to that pick.
  const dist = join(here, "../../dist/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/");
  const rd = recoveredDoc(readFileSync(dist + "research.md", "utf8"), JSON.parse(readFileSync(dist + "manifest.json", "utf8")));
  const sj = K.reportPicks(rd).events.find((x) => /Sharks/.test(x.e.label));
  const u = sj.picks.find((p) => p.selection === "Under 6.5");
  assert.ok(u.why.some((w) => /Poisson model leans toward the under/.test(w)), u.why.join(" | "));
  assert.ok(u.why.some((w) => /PK \(86\.4%\) and goaltending/.test(w)));
  assert.ok(!sj.picks.find((p) => p.selection === "Under 5.5").why.some((w) => /Poisson model leans/.test(w)), "Under 5.5 does not borrow them");
});

test("b2db01: the brief states the settled-market sum rule with a valid draw-no-bet example that validates", () => {
  const stage = JSON.parse(jobBody([{ key: "k", label: "Fulham at Arsenal", start: START, espnId: "740001", league: { name: "Premier League", path: "soccer/eng.1", sport: "soccer" } }]).body).steps[2].objective;
  assert.ok(!/p sums to 1 per market; push\/half markets need settle \(win=p\)/.test(stage), "the conflicting rule is gone");
  assert.match(stage, /Win\/lose markets: sum p to 1/); assert.match(stage, /p=settle\.win per outcome; win\+halfWin over outcomes plus the shared push once =1; each settle sums to 1/);
  assert.match(stage, /DNB A p \.58 settle\{win \.58,push \.2,loss \.22\}, B p \.22 settle\{win \.22,push \.2,loss \.58\}/);
  assert.match(stage, /outcomes:\[\{id,label,p,interval,why,/);
  const dnb = (fp, fs) => market("dnb", "dnb", "Draw no bet", [{ id: "a", label: "Arsenal", p: 0.58, interval: [0.52, 0.64], settle: { win: 0.58, push: 0.2, loss: 0.22 }, price: price(1.5) }, { id: "f", label: "Fulham", p: fp, interval: [fp - 0.05, fp + 0.05], settle: fs, price: price(2.8) }], { settlement: "Draw refunds stake" });
  const ok = report([dnb(0.22, { win: 0.22, push: 0.2, loss: 0.58 })], { marketId: "dnb", outcomeId: "a", why: "w" }, ["Draw no bet"]);
  assert.deepEqual(R.validate(ok), [], "the instructed example validates");
  const old = report([dnb(0.42, { win: 0.42, push: 0.2, loss: 0.38 })], { marketId: "dnb", outcomeId: "a", why: "w" }, ["Draw no bet"]);
  assert.ok(R.validate(old).some((e) => /dnb: probabilities sum to 1\.2000/.test(e)), "the previous instruction produced an invalid market");
  assert.ok(K.reportPicks({ ...docOf(ok), cutoff: AT }).withPick === 1);
});

test("0c01b0: the recovered page opens with a short title and status; phone filters use short labels", () => {
  const src = readFileSync(join(here, "../src/recoveredpage.tsx"), "utf8");
  assert.match(src, /t\("Recovered Swarm report"\)/); assert.match(src, /Preliminary research recovered\. Verification did not run\. No wager recommended\./);
  assert.match(src, /<dt>\{t\("Original title"\)\}<\/dt>/);
  const css = readFileSync(join(here, "../src/styles.css"), "utf8");
  assert.match(css, /@media \(max-width:639px\)\{\.bb-filter \.chip-long\{display:none\}\.bb-filter \.chip-short\{display:inline\}\}/);
  const html = dec(dashHtml(recoveredDoc(readFileSync(join(here, "../../dist/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/research.md"), "utf8"), JSON.parse(readFileSync(join(here, "../../dist/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/manifest.json"), "utf8")))));
  assert.match(html, /role="group" aria-label="Filter other picks by confidence"/); // V19.5 wording
  assert.match(html, /<span class="chip-short">Moderate<\/span>/);
});

test("db1bdad: a recorded quote outside the price window is shown as a labelled historical snapshot, never valued or ranked as value", () => {
  const m = `# R\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**.\n- **Probability:** Arsenal 69%\n\n| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|\n| Moneyline | Arsenal | 69% | FixtureBook | 1.55 | 2027-02-25T10:00:00Z | ${URL} |\n`;
  const doc = D.buildDoc(m, []); doc.events[0].start = START;
  const p = K.reportPicks(doc).events[0].picks[0];
  assert.equal(p.odds, undefined); assert.equal(p.ev, undefined); assert.equal(p.implied, undefined);
  assert.deepEqual(p.historical, { decimal: 1.55, book: "FixtureBook", at: "2027-02-25T10:00:00Z", url: URL });
  assert.equal(K.oddsText(tr, p), "1.55 (-182) · FixtureBook · Historical price, observed 2027-02-25 10:00 UTC");
  assert.equal(K.valueText(tr, p), "Outside the price window. Value not computed.");
  assert.ok(!p.cautions.some((c) => /Odds not recorded/.test(c.k))); assert.equal(p.qualifying, false);
  const html = dec(dashHtml(doc));
  assert.ok(html.includes("Historical price, observed 2027-02-25 10:00 UTC")); assert.ok(!html.includes("Odds not recorded"));
  // A current quote still wins and is valued.
  const cur = D.buildDoc(m.replace("2027-02-25T10:00:00Z", AT), []); cur.events[0].start = START;
  const c = K.reportPicks(cur).events[0].picks[0]; assert.equal(c.odds.decimal, 1.55); assert.equal(c.historical, undefined); assert.ok(c.ev !== undefined);
});

test("f8ce70: the event's research tables are projected once; the PDF draws them in Complete Swarm analysis", () => {
  const dist = join(here, "../../dist/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/");
  const rd = recoveredDoc(readFileSync(dist + "research.md", "utf8"), JSON.parse(readFileSync(dist + "manifest.json", "utf8")));
  const sj = rd.events.find((e) => /Sharks/.test(e.label));
  const tabs = D.researchTables(sj);
  const mf = tabs.find((t) => /Master factors/.test(t.title));
  assert.ok(mf); assert.deepEqual(mf.head, ["factor", "status", "finding", "reason"]);
  assert.ok(mf.rows.some((r) => r[0] === "recent form" && r[2] === "NYR −0.11 GD/g; SJS −1.03 GD/g"));
  assert.ok(mf.rows.some((r) => r[0] === "motivation" && /9th in the East/.test(r[2])));
  const pdf = readFileSync(join(here, "../src/reportpdf.ts"), "utf8");
  // V19.3: the PDF draws the whole section as ordered blocks (tables included); the tables are the same projection.
  assert.match(pdf, /const blocks = analysisBlocks\(e\);/); assert.match(pdf, /else if \(b\.rows\.length\) mdTable\(pg, b\.head, b\.rows, color\)/); assert.match(pdf, /pg\.table\(pad\(head\), rows\.map\(pad\), widths, color\)/);
  const bt = D.analysisBlocks(sj).filter((b) => b.kind === "table");
  assert.deepEqual(bt.map((b) => [b.title, b.head, b.rows]), tabs.map((t) => [t.title, t.head, t.rows]));
});

test("b90db2: the forecast-only event caution makes no superlative claim; ranks stay distinct", () => {
  const dist = join(here, "../../dist/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/");
  const rd = recoveredDoc(readFileSync(dist + "research.md", "utf8"), JSON.parse(readFileSync(dist + "manifest.json", "utf8")));
  const s = K.reportPicks(rd);
  const all = s.events.flatMap((x) => x.picks.flatMap((p) => K.calcText(tr, p, x)));
  assert.ok(!all.some((l) => /strongest estimated outcome/.test(l)));
  const sj = s.events.find((x) => /Sharks/.test(x.e.label));
  assert.deepEqual(sj.picks.map((p) => p.rank), [1, 2, 3]);
  for (const p of sj.picks) assert.ok(K.calcText(tr, p, sj).includes("The Swarm did not recommend a wager on this event. These selections are forecasts."));
});

test("31c575: markets are counted by exact identity (two Totals with distinct ids are two markets)", () => {
  const tot = (id, unit, p, d) => market(id, "total", "Total", [{ id: "o", label: "Over 2.5", p, interval: [p - 0.05, p + 0.05], price: price(d) }, { id: "u", label: "Under 2.5", p: 1 - p, interval: [1 - p - 0.05, 1 - p + 0.05] }], { line: 2.5, unit, settlement: `Count ${unit}` });
  const r = report([ML(), tot("goals", "goals", 0.68, 1.7), tot("cards", "yellow cards", 0.62, 1.75)], { marketId: "ml", outcomeId: "a", why: "w" }, ["Moneyline", "Total goals", "Total yellow cards"]);
  assert.deepEqual(R.validate(r), []);
  const doc = docOf(r);
  const s = K.reportPicks({ ...doc, cutoff: AT }), ev = s.events[0];
  assert.equal(ev.picks.length, 3); assert.equal(ev.markets, 3); assert.equal(s.marketsAnalysed, 3);
  assert.ok(K.calcText(tr, ev.picks[0], ev).some((l) => /across 3 markets/.test(l)));
  assert.ok(dec(dashHtml(doc)).includes("3 markets analysed"));
});
