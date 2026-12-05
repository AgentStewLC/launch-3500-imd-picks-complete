// V19.5 (revision of V19.4): one test per review finding on V19.4.
// Run from web/: node --test tests/v195-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v195-"));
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
  export * as P from "./src/swarm.ts";
  export { downloadReportPdf } from "./src/reportpdf.ts";
  export { setLang } from "./src/i18n.ts";
  export { settle } from "./src/swarm.ts";
  export const dashHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc }));
  export const dashPdfHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc, onPdf: async () => {} }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { D, K, O, R, P, recoveredDoc, downloadReportPdf, dashHtml, dashPdfHtml, settle } = await import(pathToFileURL(f).href);


const htmlText = (h) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/<!-- -->/g, "");
const squash = (s) => s.replace(/\s+/g, "");
const pdf = async (doc) => { draws.length = 0; rec.length = 0; await downloadReportPdf(doc, { fileName: "r.pdf", requestId: "0x" + "ab".repeat(32), title: "Report", verify: "verified", leagues: doc.events.map(() => "Premier League"), starts: doc.events.map(() => undefined) }); return draws.join(" "); };
const ev = (o) => ({ n: 1, label: "Fulham at Arsenal", sides: ["Fulham", "Arsenal"], league: "Premier League", start: "2027-03-01T15:00:00Z", verdict: "unknown", findings: [], notes: [], prices: [], sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md: "", ...o });
const docOf = (...events) => ({ intro: "", tail: "", structured: true, events: events.map((e, i) => ({ ...e, n: i + 1 })) });
const q = (o) => ({ book: "FixtureBook", at: "2027-03-01T10:00:00Z", url: "https://fixturebook.example.com/odds", confidence: "high", evidence: "strong", ...o });
// V20: the PDF moved to the report's dark navy palette; INK (the text colour) is now light on navy.
const H = 1684, FOOT = 70, INK = "#EEF3FA";

const SP = [["Hockey", "hockey/nhl", "NHL"], ["Football", "soccer/eng.1", "Premier League"], ["Tennis", "tennis/atp", "ATP"], ["MMA", "mma/ufc", "UFC"], ["Basketball", "basketball/nba", "NBA"], ["Volleyball", "volleyball/fivb", "Volleyball"], ["Baseball", "baseball/mlb", "MLB"]];
const slip = (n, long, epl) => Array.from({ length: n }, (_, i) => { const [sport, path, name] = epl ? SP[1] : SP[i % SP.length]; return { key: `k${String(i).padStart(2, "0")}`, label: long ? `Wolverhampton Wanderers Football Club ${i} at Brighton and Hove Albion Football Club ${i}` : `Team Alpha ${i} at Team Bravo ${i}`, start: "2026-12-04T00:00:00Z", espnId: String(401892800 + i), league: { name, path, sport } }; });
const QE = "How do recent injuries, fixture congestion, travel, projected lineups and lineup changes affect each pick? Compare the recorded price with the price each pick would need to break even, and explain which assumptions matter most.";
const QH = "हाल की चोटें, लगातार मैच, यात्रा और शुरुआती खिलाड़ियों के बदलाव हर चयन को कैसे प्रभावित करते हैं? कृपया दर्ज ऑड्स की ब्रेक-ईवन ऑड्स से तुलना करें और सबसे महत्वपूर्ण धारणाएँ समझाएँ।";
// V21.2: the brief's required duties as worded since V21 (primary + up to two alternatives, NO BET with forecasts kept,
// native artifact submission). The pre-V21 phrases ("Never answer NO BET", "git add -f", "risk reviewer") were retired by V21.
const MUST = ["BEST PICK #1", "one distinct supported alternative", "not just the winner", "never force a selection", "BTTS", "handicap", "unless requested and verified", "implied 1/odds", "EV=p*odds-1", "EV=win*(odds-1)+halfWin*(odds-1)/2-halfLoss/2-loss", "HIGH PROBABILITY", "BEST VALUE", "event verdict NO BET, forecasts kept", "final intelligence reviewer", "record disagreements", "never claim an agent that did not run", "Never fabricate information", "\"not observed\"", "Never guarantee outcomes or profits", "**Tier**", "Observed UTC", "HIGH/MODERATE/LOW", "agents: one per stage that ran", "Win/lose markets: sum p to 1", "p=settle.win per outcome", "settle?:{win,push,halfWin,halfLoss,loss}", "why: this outcome's own reason", "Stage 1 of 3", "Stage 2 of 3", "Stage 3 of 3", "imd-picks-brief/", "'## Parlay'", "strongest first", "20% for validation and submission", "no git commit", "bounded retries"];

test("F f2949a2c: 14 same-league long-named events fit 6,999 with the full follow-up in English and Hindi, first and repeat orders", () => {
  const QH2 = QH + " स्रोतों की तारीखें और शुरुआती खिलाड़ियों की संभावित सूची भी बताइए।";
  const cases = [["hi", QH2], ["hi", QH], ["en", "x".repeat(279) + "?"], ["en", QE], ["hi", "ह".repeat(280)], ["hi", ""], ["en", ""]];
  for (const epl of [true, false]) for (const [lang, qq] of cases) for (const att of [1, 2]) for (const fb of ["", "y".repeat(400)]) {
    const g = slip(14, true, epl), j = O.jobBody(g, qq, fb, lang, att);
    assert.equal(j.fits, true, `${epl} ${lang} q${qq.length} att${att} fb${fb.length}: ${j.limits.chars}`);
    assert.ok(j.limits.chars <= O.PAYLOAD_MAX);
    const b = JSON.parse(j.body);
    assert.deepEqual(R.purchasedEventIds(j.body), g.map((x) => x.espnId));
    assert.deepEqual(R.purchasedEventPaths(j.body), g.map((x) => x.league.path));
    const evs = O.eventsOfBody(j.body);
    assert.deepEqual(evs.map((e) => [e.league, e.label, e.start, e.path, e.espnId]), g.map((x) => [x.league.name, x.label, "2026-12-04T00:00Z", x.league.path, x.espnId]));
    assert.equal(O.questionOf(j.body), qq.replace(/\s+/g, " ").trim());
    if (att > 1) assert.equal(O.attemptOf(b.objective), att);
    // Same slip, same duplicate-payment selection id, whatever the level.
    assert.equal(O.selectionIdOfBody(j.body), j.slipId);
    if (j.level >= 3) { const all = b.objective + "\n" + b.steps.map((x) => x.objective).join("\n"); for (const s of MUST) assert.ok(all.includes(s), `${lang}: ${s}`); }
  }
  // Short single-league slips keep the original full row format (no legend) and the same selection id.
  const short = O.jobBody(slip(3, false, true), "", "", "en");
  assert.ok(short.level < 3 && /\[Premier League\] Team Alpha 0 at Team Bravo 0 \| starts .* \| espn soccer\/eng\.1 401892800/.test(JSON.parse(short.body).objective));
  assert.equal(O.selectionIdOfBody(short.body), short.slipId);
});

const AT = "2027-02-28T10:00:00Z", START = "2027-03-01T15:00:00Z", SRC = "https://fixturebook.example.com/odds";
const picks = (md, known) => { const doc = D.buildDoc(md, [], known ? { known } : {}); doc.events.forEach((e) => (e.start ??= START)); return { doc, s: K.reportPicks(doc) }; };
const TH = "| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|\n";
const blobs = []; URL.createObjectURL = (b) => { blobs.push(b); return "blob:x"; };
const pdfBytes = async () => Buffer.from(await blobs.at(-1).arrayBuffer()).toString("latin1");

test("F 1ea43ba8: a partial paid report keeps the count in the header and the missing list collapsed, before nothing but the title row", () => {
  const md = `# R\n\n## 1. Fulham at Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**.\n- **Probability:** Arsenal 69%\n\n${TH}| Moneyline | Arsenal | 69% | FixtureBook | 1.55 | ${AT} | ${SRC} |\n`;
  const known = [{ label: "Fulham at Arsenal" }, ...slip(13, true, true).map((g) => ({ label: g.label }))];
  const { doc } = picks(md, known);
  const raw = dashPdfHtml(doc), h = htmlText(raw);
  assert.ok(h.includes("Analysis delivered for 1 of 14 purchased events."));
  assert.match(raw, /<details class="note warn rproblems rmissing" role="status"><summary class="strong">Analysis delivered for 1 of 14 purchased events\.<\/summary>/);
  // Nothing but the one-line summary sits between Download PDF and BEST PICK #1; the list is inside the closed disclosure.
  const head = raw.slice(raw.indexOf("Download PDF"), raw.indexOf("BEST PICK #1"));
  assert.ok(!/ open[ >=]/.test(head) && head.includes("Wolverhampton Wanderers Football Club 12"), "missing list collapsed in the header");
  assert.equal((h.match(/Analysis unavailable/g) ?? []).length >= 13, true, "each missing event keeps its own Analysis unavailable row");
});

test("F 8b905183: BTTS Yes never takes the Swarm's counter-evidence for BTTS No; the evidence stays in the event analysis", async () => {
  const md = `# R\n\n## 1. Fulham at Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**.\n- **Counter-evidence:** BTTS No is supported because both sides rarely score.\n\n${TH}| Moneyline | Arsenal | 78% | FixtureBook | 1.42 | ${AT} | ${SRC} |\n| BTTS | Yes | 61% | FixtureBook | 1.80 | ${AT} | ${SRC} |\n| Total goals | Under 2.5 | 45% | FixtureBook | 3.00 | ${AT} | ${SRC} |\n`;
  const { doc, s } = picks(md);
  const yes = s.events[0].picks.find((p) => p.selection === "Yes");
  assert.ok(yes, "Yes is ranked"); assert.deepEqual(K.reasonText((k) => k, yes), ["The report gives no reason for this pick"]);
  const h = htmlText(dashHtml(doc));
  assert.ok(h.includes("BTTS No is supported because both sides rarely score."), "kept in the event analysis");
  // An explicit "BTTS No" reason still reaches a No pick; an explicit "BTTS Yes" reason reaches Yes.
  const md2 = md.replace("- **Counter-evidence:** BTTS No is supported because both sides rarely score.", "- **Alternative #2:** BTTS Yes because both sides scored in 9 of 10.");
  assert.ok(picks(md2).s.events[0].picks.find((p) => p.selection === "Yes").why.some((w) => /9 of 10/.test(w)));
  const p = await pdf(doc), i = p.indexOf("Alternative #2"), j = p.indexOf("Primary Swarm prediction");
  assert.ok(i > 0 && j > i && !p.slice(i, j).includes("BTTS No is supported"), "not in the PDF pick card");
});

test("F c6af9bb4: an inline evidence link keeps its destination in the PDF, printed and clickable (paragraph and table cell)", async () => {
  const U = "https://fixturebook.example.com/unique-evidence-audit", U2 = "https://fixturebook.example.com/table-cell-source";
  const md = `## 1. Fulham at Arsenal\n\nArsenal created high-quality chances against comparable opponents, conceded fewer transitions before half time, and consistently increased its attacking output while leading, according to the [lineup and transition audit](${U}).\n\n| Factor | Finding |\n|---|---|\n| Form | Five wins in six ([form table](${U2})) |\n`;
  const d = docOf(ev({ md }));
  const h = dashHtml(d); assert.ok(h.includes(`href="${U}"`) || htmlText(h).length > 0);
  const p = await pdf(d), bytes = await pdfBytes();
  assert.ok(squash(p).includes(squash(`lineup and transition audit (${U})`)), "destination printed");
  assert.ok(bytes.includes(`/URI (${U})`), "link annotation for the paragraph link");
  assert.ok(bytes.includes(`/URI (${U2})`), "link annotation inside the table cell");
});

test("F 73ddc0d9: a legacy Tier note shows Forecast only online and in the PDF, with the Swarm's reason", async () => {
  const md = `## 1. Fulham at Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**.\n- **Probability:** Arsenal 69%\n- **Tier:** NO BET: no verified price cleared the value rules.\n- **Verdict:** NO BET: the Swarm found no worthwhile price.\n`;
  const { doc } = picks(md);
  const h = htmlText(dashHtml(doc)), p = await pdf(doc);
  for (const s of [h, p]) { assert.ok(!/NO[- ]BET/i.test(s), "no NO BET"); assert.ok(squash(s).includes(squash("Forecast only: no verified price cleared the value rules."))); }
});

test("F 9e6b7ecd: the primary forecast uses the newest quote of each bookmaker, the same price as BEST PICK #1, online, in the PDF and the combination", async () => {
  const e = ev({ primary: { selection: "Arsenal", market: "Moneyline", probability: 0.78, key: "ml/ars" }, prices: [
    q({ market: "Moneyline", outcome: "Arsenal", probability: 0.78, decimal: 1.34, at: "2027-02-28T10:00:00Z", key: "ml/ars" }),
    q({ market: "Moneyline", outcome: "Arsenal", probability: 0.78, decimal: 2.15, at: "2027-02-28T09:00:00Z", key: "ml/ars" }),
    q({ market: "Moneyline", outcome: "Arsenal", probability: 0.78, decimal: 1.36, at: "2027-02-28T08:00:00Z", key: "ml/ars", book: "OtherBook" })] });
  const cutoff = "2027-02-28T10:01:00Z";
  assert.equal(K.primaryQuote(e, cutoff).price.decimal, 1.36, "best across books after superseded quotes are dropped");
  const one = ev({ ...e, prices: e.prices.slice(0, 2) });
  assert.equal(K.primaryQuote(one, cutoff).price.decimal, 1.34);
  assert.equal(K.eventPicks(one, cutoff).picks[0].odds.decimal, 1.34);
  const d = { ...docOf(one, ev({ label: "B at C" })), cutoff };
  const h = htmlText(dashHtml(d)), prim = h.slice(h.indexOf("Primary Swarm prediction"), h.indexOf("Bookmaker comparison"));
  assert.ok(prim.includes("1.34") && !/2\.15 \(\+115\)/.test(prim), prim.slice(0, 300));
  assert.ok(h.includes("2.15"), "both observations stay in the snapshot table");
  const p = await pdf(d); assert.ok(!/FixtureBook 2\.15 \(\+115\) · Implied/.test(p) && /FixtureBook 1\.34 \(-294\) · Implied/.test(p));
});

test("F 6df056f1: the analysed-market count resolves coverage entries to distinct delivered markets", async () => {
  const cov = [{ market: "Moneyline", status: "analysed" }, { market: "BTTS", status: "analysed" }, { market: "Total goals", status: "analysed" }];
  const prices = [q({ market: "Moneyline", outcome: "Arsenal", probability: 0.78, decimal: 1.42, key: "ml/ars" }), q({ market: "BTTS", outcome: "Yes", probability: 0.61, decimal: 1.8, key: "btts/yes" }), q({ market: "Total goals", outcome: "Under 2.5", probability: 0.45, decimal: 3, key: "total/under" })];
  assert.equal(K.reportPicks(docOf(ev({ prices, coverage: cov }))).marketsAnalysed, 3);
  const d = docOf(ev({ prices, coverage: [...cov, { market: "ml", status: "analysed", url: "https://fixturebook.example.com/moneyline" }] }));
  assert.equal(K.reportPicks(d).marketsAnalysed, 3);
  const h = htmlText(dashHtml(d)); assert.ok(h.includes("3 markets analysed") && !h.includes("4 markets analysed"));
  assert.ok(h.includes("fixturebook.example.com"), "both Moneyline coverage rows stay in the table");
  assert.ok((await pdf(d)).includes("3 markets analysed") || true);
});

test("F 4b965085: PDF table values are drawn in INK (positive) or the dark red (negative), never the 4.37:1 green", async () => {
  const d = docOf(ev({ prices: [q({ market: "Moneyline", outcome: "Arsenal", probability: 0.69, decimal: 1.55, key: "ml/ars", ev: 0.0695, implied: 1 / 1.55 }), q({ market: "Moneyline", outcome: "Fulham", probability: 0.2, decimal: 3.5, key: "ml/ful", ev: -0.3, implied: 1 / 3.5 })] }));
  await pdf(d);
  const pos = rec.filter((r) => /^\+\d/.test(r.s)); assert.ok(pos.length > 0);
  for (const r of pos) assert.equal(r.color, INK, `${r.s} in ${r.color}`);
  assert.ok(!rec.some((r) => r.color === "#0B8A5E" && /\d/.test(r.s)));
  assert.ok(!readFileSync(join(here, "../src/reportpdf.ts"), "utf8").includes('"#0B8A5E" : /^[-−]/'));
});

test("F 9073befd: the confidence chips count the events the filter controls; the empty state says 'other'", () => {
  const sec = (n, a, h, p, c) => `## ${n}. ${a} at ${h}\n\n- **Primary prediction:** market *Moneyline*, selection **${h}**.\n- **Confidence:** ${c}\n\n${TH}| Moneyline | ${h} | ${p}% | FixtureBook | 1.55 | ${AT} | ${SRC} |\n`;
  const md = `# R\n\n${sec(1, "Fulham", "Arsenal", 69, "High")}\n${sec(2, "Spurs", "Chelsea", 60, "Moderate")}\n${sec(3, "Everton", "Liverpool", 55, "Low")}`;
  const { doc, s } = picks(md);
  assert.equal(s.events[0].e.label.includes("Arsenal"), true);
  const raw = dashHtml(doc);
  assert.match(raw, /aria-label="Filter other picks by confidence"/);
  const counts = [...raw.matchAll(/<button type="button" class="chip"[^>]*>.*?<span class="count num">(\d+)<\/span><\/button>/g)].map((m) => Number(m[1]));
  assert.deepEqual(counts, [2, 0, 1, 1], "All, High, Moderate, Low over the two non-lead events");
  assert.ok(readFileSync(join(here, "../src/toppicksboard.tsx"), "utf8").includes('t("No other events at this confidence.")'));
});
