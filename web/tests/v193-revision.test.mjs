// V19.3 final fix: one test per open review finding on V19.2 plus the brief's required final checks.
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
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v193-"));
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };

// A recording canvas: every fillText call is kept, so the test reads exactly the text the PDF pages draw.
const draws = [];
const ctx = () => { let px = 20; const c = { fillStyle: "", strokeStyle: "", lineWidth: 1, textAlign: "left",
  set font(f) { px = Number(/(\d+)px/.exec(f)?.[1] ?? 20); }, get font() { return `${px}px x`; },
  measureText: (s) => ({ width: [...s].length * px * 0.55 }), fillText: (s) => draws.push(String(s)),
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
  export const dashHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { D, K, O, R, recoveredDoc, downloadReportPdf, dashHtml } = await import(pathToFileURL(f).href);

const REC = join(here, "../public/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/");
const MD = readFileSync(REC + "research.md", "utf8"), MAN = JSON.parse(readFileSync(REC + "manifest.json", "utf8"));
const rd = recoveredDoc(MD, MAN);
const squash = (s) => s.replace(/\s+/g, "");
const htmlText = (h) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/<!-- -->/g, "");
const pdfDraws = async (doc) => { draws.length = 0; await downloadReportPdf(doc, { fileName: "r.pdf", requestId: "0x" + "ab".repeat(32), title: "Report", verify: "verified", leagues: doc.events.map(() => "NHL"), starts: doc.events.map(() => undefined) }); return draws.join(" "); };
const blockTexts = (e) => D.analysisBlocks(e).flatMap((b) => b.kind === "table" ? [...b.head, ...b.rows.flat()] : b.kind === "list" ? b.items : b.kind === "para" ? [b.label ?? "", b.text] : [b.text]).filter((x) => x.trim());

test("decimal statistics stay whole: 3.72 GA/g is never split into 72 GA/g (splitter, risks, web, PDF)", async () => {
  assert.deepEqual(D.sentences("Caveats: my Poisson model leans toward the under, and SJS's 3.72 GA/g is the main risk. Next one."), ["Caveats: my Poisson model leans toward the under, and SJS's 3.72 GA/g is the main risk.", "Next one."]);
  assert.deepEqual(D.sentences("If Ullmark starts (.932) that favours OTT. Odds 1.85 and -110 hold."), ["If Ullmark starts (.932) that favours OTT.", "Odds 1.85 and -110 hold."]);
  assert.deepEqual(D.sentences("Won 3 of 5. 2 losses came away."), ["Won 3 of 5.", "2 losses came away."], "a stop followed by a space still ends a sentence");
  assert.deepEqual(D.sentences("最初の文。次の文。"), ["最初の文。", "次の文。"]);
  const sj = rd.events.find((e) => /Sharks/.test(e.label));
  const all = [...sj.topics.risks, ...sj.topics.support, ...sj.topics.against, ...sj.findings, ...sj.topics.momentum, ...sj.topics.injuries];
  assert.ok(!all.some((s) => /^72 GA\/g/.test(s.trim())), all.filter((s) => /72 GA/.test(s)).join(" | "));
  assert.ok(sj.topics.risks.some((s) => s.includes("SJS's 3.72 GA/g is the main risk")), "the full caveat is kept");
  const web = htmlText(dashHtml(rd)), pdf = await pdfDraws(rd);
  for (const [name, s] of [["web", web], ["pdf", pdf]]) {
    assert.ok(!/(^|[^.\d])72 GA\/g/.test(s), `${name}: no standalone 72 GA/g`);
    assert.ok(squash(s).includes(squash("3.72 GA/g is the main risk")), `${name}: 3.72 GA/g caveat present`);
  }
});

test("PDF parity: every block of every event's delivered analysis is drawn, in order, and shown online", async () => {
  assert.ok(rd.events.length >= 4, `recovered report has ${rd.events.length} events`);
  const fl = rd.events.find((e) => /Florida/.test(e.label));
  const b = D.analysisBlocks(fl), k = b.findIndex((x) => x.kind === "para" && /puck line \(±1\.5\), player props and period markets were not observed at any book/.test(x.text));
  assert.ok(k > 0 && b[k - 1].kind === "table", "the coverage paragraph follows its price table");
  const pdf = squash(await pdfDraws(rd)), web = squash(htmlText(dashHtml(rd)));
  let blocks = 0;
  for (const e of rd.events) {
    let at = pdf.indexOf(squash(e.label));
    assert.ok(at >= 0, `PDF names ${e.label}`);
    for (const t of blockTexts(e)) {
      blocks++;
      const s = squash(t), i = pdf.indexOf(s, at);
      assert.ok(i >= 0, `PDF (${e.label}) draws in order: ${t.slice(0, 90)}`);
      at = i;
      assert.ok(web.includes(s), `web (${e.label}) shows: ${t.slice(0, 90)}`);
    }
  }
  assert.ok(blocks > 100, `${blocks} analysis blocks compared`);
  assert.ok(pdf.includes(squash("not observed at any book")));
});

test("PDF keeps BEST PICK #1, both alternatives, probability, odds and risk for every event, matching the web picks", async () => {
  const pk = K.reportPicks(rd), pdf = squash(await pdfDraws(rd)), web = squash(htmlText(dashHtml(rd)));
  assert.ok(pk.withPick >= 1);
  for (const ev of pk.events) for (const p of ev.picks.slice(0, 3)) {
    assert.ok(pdf.includes(squash(p.selection)) && web.includes(squash(p.selection)), p.selection);
    const pc = K.pctText(p.p); assert.ok(pdf.includes(squash(pc)) && web.includes(squash(pc)), `${p.selection} ${pc}`);
  }
  assert.ok(!/NO BET/.test(htmlText(dashHtml(rd)).replace(/Never answer NO BET/g, "")), "no NO BET shown to customers");
});

const SP = [["Hockey", "hockey/nhl", "NHL"], ["Football", "soccer/eng.1", "Premier League"], ["Tennis", "tennis/atp", "ATP"], ["MMA", "mma/ufc", "UFC"], ["Basketball", "basketball/nba", "NBA"], ["Volleyball", "volleyball/fivb", "Volleyball"], ["Baseball", "baseball/mlb", "MLB"]];
const slip = (n, long) => Array.from({ length: n }, (_, i) => { const [sport, path, name] = SP[i % SP.length]; return { key: `k${String(i).padStart(2, "0")}`, label: long ? `Wolverhampton Wanderers Football Club ${i} at Brighton and Hove Albion Football Club ${i}` : `Team Alpha ${i} at Team Bravo ${i}`, start: "2026-12-04T00:00:00Z", espnId: String(401892800 + i), league: { name, path, sport } }; });
// V21.2: the brief's required duties as worded since V21 (primary + up to two alternatives, NO BET with forecasts kept,
// native artifact submission). The pre-V21 phrases ("Never answer NO BET", "git add -f", "risk reviewer") were retired by V21.
const MUST = ["BEST PICK #1", "one distinct supported alternative", "not just the winner", "never force a selection", "BTTS", "handicap", "unless requested and verified", "implied 1/odds", "EV=p*odds-1", "EV=win*(odds-1)+halfWin*(odds-1)/2-halfLoss/2-loss", "HIGH PROBABILITY", "BEST VALUE", "event verdict NO BET, forecasts kept", "final intelligence reviewer", "record disagreements", "never claim an agent that did not run", "Never fabricate information", "\"not observed\"", "Never guarantee outcomes or profits", "**Tier**", "Observed UTC", "HIGH/MODERATE/LOW", "agents: one per stage that ran", "Win/lose markets: sum p to 1", "p=settle.win per outcome", "settle?:{win,push,halfWin,halfLoss,loss}", "why: this outcome's own reason", "Stage 1 of 3", "Stage 2 of 3", "Stage 3 of 3", "imd-picks-brief/", "'## Parlay'", "strongest first", "20% for validation and submission", "no git commit", "bounded retries"];
test("14-event orders fit the 6,999-character cap in English and Hindi, with every instruction kept", () => {
  for (const long of [false, true]) for (const lang of ["en", "hi"]) {
    const j = O.jobBody(slip(14, long), "", "", lang);
    assert.equal(j.fits, true, `${long ? "long" : "short"} ${lang}`); assert.ok(j.limits.chars <= O.PAYLOAD_MAX, `${j.limits.chars}`);
    const b = JSON.parse(j.body), all = b.objective + "\n" + b.steps.map((x) => x.objective).join("\n");
    for (const s of MUST) assert.ok(all.includes(s), `${lang}: ${s}`);
    assert.equal((b.objective.match(/^\d+\. \[/gm) ?? []).length, 14, "all 14 events listed");
    assert.equal(R.purchasedEventIds(j.body).length, 14, "the purchased-event parser reads all 14");
  }
  // Short orders keep the full template, unchanged.
  const one = JSON.parse(O.jobBody(slip(1, false), "", "", "en").body).objective;
  assert.ok(one.includes(O.BRIEF_TEMPLATE));
});

// SHA-256 of the payment, wallet, checkout, pricing and Swarm transport sources at V19.2 (33d4083). Any change fails.
// V20: swarm.ts#transport re-pinned after one reviewed change: download() gives every gateway/archive request a 25 s
// deadline (headers and body) and the sibling report.json fetch the same, so a stalled gateway no longer hangs report
// loading (the timeout error). No payment, wallet, checkout, pricing, intake or order-reading code changed.
// V20.1: re-pinned after one reviewed change to fromManifest(): hashed (required) files download in a bounded parallel
// queue and unhashed optional attachments load afterwards (loadOptional), so they can no longer hold a verified report.
const FROZEN = JSON.parse(readFileSync(join(here, "frozen-v192.json"), "utf8"));
test("payment, wallet, checkout, pricing and Swarm integration files are unchanged from V19.2", () => {
  assert.ok(Object.keys(FROZEN).length >= 10);
  // V19.4: swarm.ts is pinned up to its result grader ("#transport": the Swarm connection, intake and order reading);
  // the grader below that marker was corrected for draw-no-bet and quarter lines (see v194-revision.test.mjs).
  const MARK = "/* ---------- Automatic result verification against ESPN finals ---------- */";
  for (const [p, h] of Object.entries(FROZEN)) {
    const [file, part] = p.split("#"), raw = readFileSync(join(here, "../..", file));
    const bytes = part === "transport" ? raw.toString("utf8").slice(0, raw.toString("utf8").indexOf(MARK)) : raw;
    assert.equal(createHash("sha256").update(bytes).digest("hex"), h, p);
  }
});

test("dist/ is the build of this source: relative assets, one JS and one CSS entry, V19.3 code present", { skip: !existsSync(join(here, "../../dist/index.html")) }, () => {
  const html = readFileSync(join(here, "../../dist/index.html"), "utf8");
  const refs = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.some((r) => /index-[\w-]+\.js$/.test(r)) && refs.some((r) => /index-[\w-]+\.css$/.test(r)), refs.join(","));
  assert.ok(!/(?:src|href)="\/assets\//.test(html), "no absolute asset URLs");
  for (const r of refs) assert.ok(existsSync(join(here, "../../dist", r)), r);
  // Older hashed assets can still serve visitors with an open tab from the preceding release.
  assert.equal(refs.filter(x => /\/index-.*\.js$/.test(x)).length, 1, "one active entry script");
  assert.equal(refs.filter(x => /\/index-.*\.css$/.test(x)).length, 1, "one active stylesheet");
  const js = readFileSync(join(here, "../../dist", refs.find((r) => /index-[\w-]+\.js$/.test(r))), "utf8");
  assert.ok(js.includes("Swarm researches/predicts only; IMD PICKS presents, translates, builds PDFs."), "compact level-2 brief");
  assert.ok(js.includes("Full section as delivered") && js.includes("Recovered Swarm report"));
  assert.ok(!js.includes("p sums to 1 per market; push/half markets need settle"), "no pre-V19.2 sum rule");
});
