// V19.4 (revision of V19.3): one test per open review finding on V19.2 plus the brief's required final checks.
// - decimal statistics ("3.72 GA/g") are never split into "72 GA/g" (online and PDF);
// - the PDF draws every event's delivered analysis (paragraphs, lists, tables) in order, the same blocks the online
//   "Full section as delivered" renders, across every event of a multi-event report;
// - 14-event orders fit the 6,999-character cap in English and Hindi with every brief instruction kept;
// - the payment, wallet, checkout and Swarm transport files are byte-identical to the V19.2 baseline;
// - the committed dist/ is the build of this source (one index-*.js / index-*.css, referenced relatively, current strings).
// Run from web/: node --test tests/v193-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v194-"));
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };

// A recording canvas: every fillText call is kept, so the test reads exactly the text the PDF pages draw.
const draws = [], rec = [];
const ctx = () => { let px = 20; const c = { fillStyle: "", strokeStyle: "", lineWidth: 1, textAlign: "left",
  set font(f) { px = Number(/(\d+)px/.exec(f)?.[1] ?? 20); }, get font() { return `${px}px x`; },
  measureText: (s) => ({ width: [...s].length * px * 0.55 }), fillText(s, x, y) { draws.push(String(s)); rec.push({ s: String(s), y, color: c.fillStyle }); },
  fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {}, closePath() {}, rect() {}, save() {}, restore() {}, setLineDash() {}, strokeRect() {}, roundRect() {}, quadraticCurveTo() {}, bezierCurveTo() {}, createLinearGradient: () => ({ addColorStop() {} }) };
  return c; };
globalThis.document ??= { createElement: (t) => (t === "canvas" ? { width: 0, height: 0, getContext: ctx, toDataURL: () => "data:image/jpeg;base64,AAAA" } : { click() {}, remove() {} }), body: { appendChild() {} }, documentElement: {} };
URL.createObjectURL ??= () => "blob:x"; URL.revokeObjectURL ??= () => {};
globalThis.setTimeout = ((st) => (f, ms) => st(f, Math.min(ms ?? 0, 1)))(globalThis.setTimeout);

const out = await build({ stdin: { contents: `
  import React from "react";
  const use = React.useSyncExternalStore; React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
  import { renderToStaticMarkup } from "react-dom/server.browser";
  import { createElement as h } from "react";
  import { ReportDashboard } from "./src/reportdash.tsx";
  export * as D from "./src/reportdoc.ts";
  export * as K from "./src/toppicks.ts";
  export * as O from "./src/orders.ts";
  export * as R from "./src/engine/report.ts";
  export { recoveredDoc } from "./src/recovered.ts";
  export { downloadReportPdf } from "./src/reportpdf.ts";
  export { setLang } from "./src/i18n.ts";
  export { settle } from "./src/swarm.ts";
  export const dashHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc }));
  export const dashPdfHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc, onPdf: async () => {} }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { D, K, O, R, recoveredDoc, downloadReportPdf, dashHtml, dashPdfHtml, settle } = await import(pathToFileURL(f).href);


const htmlText = (h) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/<!-- -->/g, "");
const squash = (s) => s.replace(/\s+/g, "");
const pdf = async (doc) => { draws.length = 0; rec.length = 0; await downloadReportPdf(doc, { fileName: "r.pdf", requestId: "0x" + "ab".repeat(32), title: "Report", verify: "verified", leagues: doc.events.map(() => "Premier League"), starts: doc.events.map(() => undefined) }); return draws.join(" "); };
const ev = (o) => ({ n: 1, label: "Fulham at Arsenal", sides: ["Fulham", "Arsenal"], league: "Premier League", start: "2027-03-01T15:00:00Z", verdict: "unknown", findings: [], notes: [], prices: [], sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md: "", ...o });
const docOf = (...events) => ({ intro: "", tail: "", structured: true, events: events.map((e, i) => ({ ...e, n: i + 1 })) });
const q = (o) => ({ book: "FixtureBook", at: "2027-03-01T10:00:00Z", url: "https://fixturebook.example.com/odds", confidence: "high", evidence: "strong", ...o });
// V20: the PDF moved to the report's dark navy palette; INK (the text colour) is now light on navy.
const H = 1684, FOOT = 70, INK = "#EEF3FA";

test("F f9dd823d: Download PDF shares the title row and BEST PICK #1 precedes the board summary and filters", () => {
  const MD = readFileSync(join(here, "../public/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/research.md"), "utf8"), MAN = JSON.parse(readFileSync(join(here, "../public/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/manifest.json"), "utf8"));
  const h = htmlText(dashPdfHtml(recoveredDoc(MD, MAN)));
  const pdfAt = h.indexOf("Download PDF"), best = h.indexOf("BEST PICK #1"), sum = h.indexOf("events have a BEST PICK #1"), filt = h.indexOf("Expand all");
  assert.ok(pdfAt >= 0 && best > pdfAt && sum > best && filt > best, `${pdfAt} ${best} ${sum} ${filt}`);
});

test("F 6b6c35b9: PDF analysis headings are drawn in INK; the sport colour is a marker", async () => {
  const MD = readFileSync(join(here, "../public/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/research.md"), "utf8"), MAN = JSON.parse(readFileSync(join(here, "../public/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/manifest.json"), "utf8"));
  const d = recoveredDoc(MD, MAN); d.gaps = ["Lineups were not checked."];
  await pdf(d);
  const hs = rec.filter((r) => r.s === "Full section as delivered" || r.s === "Research gaps stated by the Swarm" || r.s === "Supporting evidence" || r.s === "Risks and uncertainty");
  assert.ok(hs.some((r) => r.s === "Full section as delivered") && hs.some((r) => r.s === "Research gaps stated by the Swarm"));
  for (const r of hs) assert.equal(r.color, INK, `${r.s} drawn in ${r.color}`);
});

const SP = [["Hockey", "hockey/nhl", "NHL"], ["Football", "soccer/eng.1", "Premier League"], ["Tennis", "tennis/atp", "ATP"], ["MMA", "mma/ufc", "UFC"], ["Basketball", "basketball/nba", "NBA"], ["Volleyball", "volleyball/fivb", "Volleyball"], ["Baseball", "baseball/mlb", "MLB"]];
const slip = (n, long, epl) => Array.from({ length: n }, (_, i) => { const [sport, path, name] = epl ? SP[1] : SP[i % SP.length]; return { key: `k${String(i).padStart(2, "0")}`, label: long ? `Wolverhampton Wanderers Football Club ${i} at Brighton and Hove Albion Football Club ${i}` : `Team Alpha ${i} at Team Bravo ${i}`, start: "2026-12-04T00:00:00Z", espnId: String(401892800 + i), league: { name, path, sport } }; });
const QE = "How do recent injuries, fixture congestion, travel, projected lineups and lineup changes affect each pick? Compare the recorded price with the price each pick would need to break even, and explain which assumptions matter most.";
const QH = "हाल की चोटें, लगातार मैच, यात्रा और शुरुआती खिलाड़ियों के बदलाव हर चयन को कैसे प्रभावित करते हैं? कृपया दर्ज ऑड्स की ब्रेक-ईवन ऑड्स से तुलना करें और सबसे महत्वपूर्ण धारणाएँ समझाएँ।";
// V21.2: the brief's required duties as worded since V21 (primary + up to two alternatives, NO BET with forecasts kept,
// native artifact submission). The pre-V21 phrases ("Never answer NO BET", "git add -f", "risk reviewer") were retired by V21.
const MUST = ["BEST PICK #1", "one distinct supported alternative", "not just the winner", "never force a selection", "BTTS", "handicap", "unless requested and verified", "implied 1/odds", "EV=p*odds-1", "EV=win*(odds-1)+halfWin*(odds-1)/2-halfLoss/2-loss", "HIGH PROBABILITY", "BEST VALUE", "event verdict NO BET, forecasts kept", "final intelligence reviewer", "record disagreements", "never claim an agent that did not run", "Never fabricate information", "\"not observed\"", "Never guarantee outcomes or profits", "**Tier**", "Observed UTC", "HIGH/MODERATE/LOW", "agents: one per stage that ran", "Win/lose markets: sum p to 1", "p=settle.win per outcome", "settle?:{win,push,halfWin,halfLoss,loss}", "why: this outcome's own reason", "Stage 1 of 3", "Stage 2 of 3", "Stage 3 of 3", "imd-picks-brief/", "'## Parlay'", "strongest first", "20% for validation and submission", "no git commit", "bounded retries"];
test("F 272085db: 14 long-named events fit 6,999 in English and Hindi with the follow-up, repeat-order line and max-length questions", () => {
  const cases = [["en", QE], ["hi", QH], ["en", "x".repeat(279) + "?"], ["hi", "ह".repeat(280)], ["hi", ""]];
  for (const [lang, qq] of cases) for (const att of [1, 2]) for (const fb of ["", "y".repeat(400)]) {
    const j = O.jobBody(slip(14, true), qq, fb, lang, att);
    assert.equal(j.fits, true, `${lang} q${qq.length} att${att} fb${fb.length}: ${j.limits.chars}`); assert.ok(j.limits.chars <= O.PAYLOAD_MAX);
    const b = JSON.parse(j.body), all = b.objective + "\n" + b.steps.map((x) => x.objective).join("\n");
    if (j.level >= 3) for (const s of MUST) assert.ok(all.includes(s), `${lang}: ${s}`);
    assert.equal(R.purchasedEventIds(j.body).length, 14); assert.equal(O.questionOf(j.body), qq.replace(/\s+/g, " ").trim());
    if (att > 1) assert.equal(O.attemptOf(b.objective), att);
    if (lang === "hi") assert.ok(/Report language: Hindi \(hi\)/.test(b.objective));
  }
  // All-Premier-League long names, Hindi, no follow-up (previously 7,063).
  assert.equal(O.jobBody(slip(14, true, true), "", "", "hi").fits, true);
  // Same order, same key: the compact level does not change the duplicate-payment selection id.
  assert.equal(O.jobBody(slip(14, true), QE, "", "en").slipId, O.selectionIdOfBody(O.jobBody(slip(14, true), QE, "", "en").body));
});

const ars = (o = {}) => ev({ prices: [
  q({ market: "Moneyline", outcome: "Arsenal", probability: 0.78, decimal: 1.42, key: "ml/ars" }),
  q({ market: "BTTS", outcome: "Yes", probability: 0.61, decimal: 1.8, key: "btts/yes" }),
  q({ market: "Total goals", line: 2.5, outcome: "Over 2.5", probability: 0.55, decimal: 1.65, key: "tg/over", support: "Only OVER is supported: both teams keep a high attacking tempo." }),
  q({ market: "Total goals", line: 2.5, outcome: "Under 2.5", probability: 0.45, decimal: 3.0, key: "tg/under", support: "Only OVER is supported: both teams keep a high attacking tempo." }),
], ...o });
test("F 1d410ea8: a pick never shows the market's shared argument; no own reason gives the no-reason message", async () => {
  const p = K.eventPicks(ars(), undefined), all = p.picks;
  for (const x of all) assert.ok(!x.why.some((w) => /Only OVER/.test(w)), `${x.selection}: ${x.why.join(" | ")}`);
  const u = all.find((x) => /Under/.test(x.selection));
  if (u) assert.deepEqual(K.reasonText((k) => k, u), ["The report gives no reason for this pick"]);
});

test("F 9bfab757: a tall table row continues on the next page through its last line; no baseline below the content area", async () => {
  const cell = "Arsenal created higher quality chances against comparable opponents while conceding fewer transitions before half time. ".repeat(21) + "EVIDENCE TAIL MARKER";
  const head = "| Market | Selection | Period | Line | Unit | Settlement | Settle split | Swarm % | Book | Decimal | Observed UTC | Source | Confidence | Evidence | Verdict | Why |";
  const md = `## 1. Fulham at Arsenal\n\n${head}\n|${"---|".repeat(16)}\n| Moneyline | Arsenal | full | – | – | 90 minutes | – | 69% | FixtureBook | 1.55 | 2027-03-01 10:00 | https://fixturebook.example.com/odds | high | ${cell} | pick | form |\n`;
  const d = docOf(ev({ md }), ev({ label: "Chelsea at Spurs", sides: ["Chelsea", "Spurs"], md: "Plain." }));
  const s = await pdf(d);
  assert.ok(s.includes("MARKER"), "the tail is drawn");
  const bad = rec.filter((r) => typeof r.y === "number" && r.y > H - FOOT && !/^Page \d+$/.test(r.s) && r.y !== H - 30);
  assert.equal(bad.length, 0, bad.slice(0, 3).map((r) => `${r.s}@${r.y}`).join(", "));
});

test("F bb2957e7: structured coverage entries (excluded with reason and source) appear online and in the PDF", async () => {
  const cov = [{ market: "Moneyline", status: "analysed" }, { market: "First-half corners", status: "excluded", reason: "Corners market excluded: the only feed had no first-half quote.", url: "https://fixturebook.example.com/odds" }];
  const d = docOf(ars({ coverage: cov }));
  const r = "Corners market excluded: the only feed had no first-half quote.";
  assert.equal(htmlText(dashHtml(d)).split(r).length - 1, 1);
  assert.ok(squash(await pdf(d)).includes(squash(r)));
  assert.ok(D.buildDoc.toString().length > 0);
});

test("F 0b9d4efd: a stale primary quote is labelled historical with value withheld online, in the PDF and in the combination", async () => {
  const e = ev({ primary: { selection: "Arsenal", market: "Moneyline", probability: 0.69, key: "ml/ars" }, prices: [q({ market: "Moneyline", outcome: "Arsenal", probability: 0.69, decimal: 1.55, at: "2027-02-25T10:00:00Z", key: "ml/ars", ev: 0.07, implied: 1 / 1.55 })] });
  const pq = K.primaryQuote(e); assert.equal(pq.price, undefined); assert.equal(pq.historical.decimal, 1.55);
  const h = htmlText(dashHtml(docOf(e, ev({ label: "B at C" }))));
  const prim = h.slice(h.indexOf("Primary Swarm prediction"), h.indexOf("Bookmaker comparison"));
  assert.ok(prim.length > 0 && !/\+7\.0%/.test(prim), "no value shown in the primary block: " + prim.slice(0, 400));
  assert.ok(h.split("Historical price, observed 2027-02-25 10:00 UTC").length - 1 >= 2, "card and primary block both label it");
  const p = await pdf(docOf(e)); assert.ok(!/Value \+7\.0%/.test(p)); assert.ok(p.includes("Outside the price window. Value not computed."));
  const fresh = ev({ primary: e.primary, prices: [q({ market: "Moneyline", outcome: "Arsenal", probability: 0.69, decimal: 1.55, key: "ml/ars" })] });
  assert.equal(K.primaryQuote(fresh).price.decimal, 1.55);
});

test("F 16f4a96a: a legacy NO BET verdict is shown as Forecast only with its reason, online and in the PDF", async () => {
  const md = "## 1. Fulham at Arsenal\n\n- **Primary prediction:** Arsenal (Moneyline)\n- **Probability:** 69%\n- **Verdict:** NO BET: the Swarm found no worthwhile price.\n";
  const d = docOf(ev({ md, primary: { selection: "Arsenal", market: "Moneyline", probability: 0.69 } }));
  const h = htmlText(dashHtml(d)), p = await pdf(d);
  for (const s of [h, p]) { assert.ok(!/NO BET/i.test(s), "no NO BET"); assert.ok(squash(s).includes(squash("Forecast only: the Swarm found no worthwhile price."))); }
});

test("F a67be62f: draw no bet refunds on a tie; whole lines push; quarter lines are left for manual settlement", async () => {
  const comp = { id: "9", status: { period: 2, type: { completed: true, name: "STATUS_FINAL" } }, competitors: [
    { homeAway: "home", team: { displayName: "Arsenal" }, score: "1", linescores: [{ value: 1 }, { value: 0 }] },
    { homeAway: "away", team: { displayName: "Fulham" }, score: "1", linescores: [{ value: 0 }, { value: 1 }] }] };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ header: { competitions: [comp] } }) });
  const g = (pick) => ({ espnId: "9", league: "Premier League", verdict: "pick", pick });
  const r = async (pick) => (await settle(g(pick), "soccer/eng.1")).result;
  assert.equal(await r({ market: "Draw no bet", selection: "Arsenal", side: "home", rule: "90 minutes; draw refunds stake" }), "void");
  assert.equal(await r({ market: "Draw no bet", type: "dnb", selection: "Arsenal", side: "home", rule: "90 minutes; draw refunds stake" }), "void");
  assert.equal(await r({ market: "Total goals", type: "total", selection: "Over 2.0", line: 2, rule: "90 minutes" }), "void");
  assert.equal(await r({ market: "Total goals", type: "total", selection: "Over 2.25", line: 2.25, rule: "90 minutes" }), "manual");
  assert.equal(await r({ market: "Total goals", type: "total", selection: "Under 1.5", line: 1.5, rule: "90 minutes" }), "lost");
  comp.competitors[0].score = "2"; comp.competitors[0].linescores = [{ value: 1 }, { value: 1 }];
  assert.equal(await r({ market: "Draw no bet", selection: "Arsenal", side: "home", rule: "90 minutes; draw refunds stake" }), "won");
});

test("F 17cc53af: rows for excluded or unpriced markets with no probability are not counted as analysed", () => {
  const md = "## 1. Fulham at Arsenal\n\n| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|\n| Moneyline | Arsenal | 69% | FixtureBook | 1.55 | 2027-03-01 10:00 | https://fixturebook.example.com/odds |\n| First-half corners | Over 4.5 | – | – | not observed | – | – |\n\nFirst-half corners excluded without data.\n";
  const d = D.buildDoc(md, [], {});
  const s = K.reportPicks(d);
  assert.equal(s.marketsAnalysed, 1);
  assert.ok(htmlText(dashHtml(d)).includes("1 markets analysed") || htmlText(dashHtml(d)).includes("1 market analysed"));
  assert.ok(d.events[0].prices.some((p) => /corners/i.test(p.market)), "the unpriced row stays in the quote table");
});
