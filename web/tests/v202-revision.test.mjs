// V20.2 revision: recorded odds without an observation time on ranked picks, and a Unicode PDF text layer.
// Run from web/: node --test tests/v202-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v202-"));
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };

// A recording canvas: every fillText call is kept, so the test reads exactly the text the PDF pages draw.
const draws = [];
const ctx = () => { let px = 20; const c = { fillStyle: "", strokeStyle: "", lineWidth: 1, textAlign: "left",
  set font(f) { px = Number(/(\d+)px/.exec(f)?.[1] ?? 20); }, get font() { return `${px}px x`; },
  measureText: (s) => ({ width: [...s].length * px * 0.55 }), fillText(s, x, y) { draws.push({ s: String(s), x, y }); },
  fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {}, closePath() {}, rect() {}, save() {}, restore() {}, setLineDash() {}, strokeRect() {}, roundRect() {}, quadraticCurveTo() {}, bezierCurveTo() {}, createLinearGradient: () => ({ addColorStop() {} }) };
  return c; };
globalThis.document ??= { fonts: { load: () => Promise.resolve([]), ready: Promise.resolve() }, createElement: (t) => (t === "canvas" ? { width: 0, height: 0, getContext: ctx, toDataURL: () => "data:image/jpeg;base64,AAAA" } : { click() {}, remove() {} }), body: { appendChild() {} }, documentElement: {} };
URL.createObjectURL ??= () => "blob:x"; URL.revokeObjectURL ??= () => {};

const out = await build({ stdin: { contents: `
  import React from "react";
  const use = React.useSyncExternalStore; React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
  import { renderToStaticMarkup } from "react-dom/server.browser";
  import { createElement as h } from "react";
  import { ReportDashboard } from "./src/reportdash.tsx";
  export * as D from "./src/reportdoc.ts";
  export * as K from "./src/toppicks.ts";
  export { verdictOf } from "./src/verdict.ts";
  export { tr, setLang } from "./src/i18n.ts";
  export { downloadReportPdf } from "./src/reportpdf.ts";
  export const dashHtml = (doc, o = {}) => renderToStaticMarkup(h(ReportDashboard, { doc, ...o }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { D, K, tr, setLang, downloadReportPdf, dashHtml } = await import(pathToFileURL(f).href);

const NHL = readFileSync(join(here, "fixtures/real-nhl-4.report.md"), "utf8");
const opts = (doc, o = {}) => ({ fileName: "r.pdf", requestId: "0x" + "ab".repeat(32), title: "Report", verify: "verified", leagues: doc.events.map((e) => e.league), starts: doc.events.map((e) => e.start), ...o });
const drawn = () => draws.map((d) => d.s).join("\n");
const pdfBytes = async (file) => Buffer.from(await file.blob.arrayBuffer()).toString("latin1");
const utf16 = (s) => [...s].map((c) => c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")).join("");
const HEAD = "| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Evidence | Confidence |\n|---|---|---|---|---|---|---|---|\n";

test("9ca6e9: an untimed recorded quote is kept on the ranked pick, without a timestamp, value or qualification", () => {
  const doc = D.buildDoc(NHL, []);
  const ev = K.reportPicks(doc).events.find((x) => x.e.label === "Vancouver Canucks at Boston Bruins");
  const b = ev.picks[0];
  assert.equal(b.rank, 1); assert.match(K.label(b), /Marco Rossi goals 0\.5/); assert.equal(b.selection, "Under 0.5");
  assert.equal(b.odds, undefined, "no current (timestamped) quote"); assert.equal(b.historical, undefined);
  assert.deepEqual({ d: b.untimed.decimal, b: b.untimed.book }, { d: 1.18, b: "FanDuel" });
  assert.equal(b.ev, undefined); assert.equal(b.implied, undefined); assert.equal(b.qualifying, false);
  const odds = K.oddsText(tr, b);
  assert.match(odds, /^1\.18 \(-556\) · FanDuel · Recorded odds; observation time not stated$/);
  assert.equal(K.valueText(tr, b), "Observation time not stated. Value not computed.");
  assert.ok(!b.cautions.some((c) => /Odds not recorded/.test(c.k)));
  assert.ok(b.cautions.some((c) => c.k === "The recorded price states no observation time, so value is not computed."));
  const html = dashHtml(doc);
  assert.ok(html.includes("1.18 (-556) · FanDuel · Recorded odds; observation time not stated"), "ranked web card");
  assert.ok(!/2000-|1970-/.test(odds));
});

test("9ca6e9: the PDF ranked card, table and final verdict carry the same recorded odds", async () => {
  setLang("en");
  const doc = D.buildDoc(NHL, []); draws.length = 0;
  await downloadReportPdf(doc, opts(doc));
  const t = drawn();
  assert.ok(t.includes("1.18 (-556) · FanDuel · Recorded odds; observation time not stated"));
  assert.ok(t.includes("Observation time not stated. Value not computed."));
});

test("813f96: non-Latin text runs are written as Unicode with a ToUnicode CMap, never as question marks", async () => {
  setLang("ja");
  try {
    const md = `# Swarm report\n\n## 1. 大坂なおみ vs 内島萌夏\n\n- **Primary prediction:** market *Match winner*, selection **大坂なおみ**.\n- **Verdict:** lean\n- **Why:** 同じサーフェスで直近の２試合に勝利。\n\n${HEAD}| Match winner | 大坂なおみ | 64% | | | | | medium |\n`;
    const doc = D.buildDoc(md, []); draws.length = 0;
    const file = await downloadReportPdf(doc, opts(doc));
    assert.ok(drawn().includes("大坂なおみ"));
    const pdf = await pdfBytes(file);
    assert.match(pdf, /\/Subtype \/Type0 \/BaseFont \/IMDText \/Encoding \/Identity-H/); assert.match(pdf, /\/ToUnicode \d+ 0 R/);
    assert.match(pdf, /<0000> <FFFF>/); assert.match(pdf, /<3000> <30FF> <3000>/); assert.match(pdf, /<5900> <59FF> <5900>/);
    assert.ok(pdf.includes(utf16("大坂なおみ")), "participant name in the text layer");
    assert.ok(new RegExp(`/F2 [\\d.]+ Tf [\\d.]+ Tz 1 0 0 1 [\\d.]+ [\\d.]+ Tm <[0-9A-F]*${utf16("大坂なおみ")}`).test(pdf));
    assert.ok(!/\(\?{3,}/.test(pdf), "no question-mark runs");
  } finally { setLang("en"); }
});
