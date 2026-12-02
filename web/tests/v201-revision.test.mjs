// V20.1 revision: the reviewer's findings on PDF delivery, fidelity, timestamps, attachments, recovery and confidence.
// Run from web/: node --test tests/v201-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v201-"));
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
  export * as P from "./src/swarm.ts";
  export * as V from "./src/verdict.ts";
  export { tr } from "./src/i18n.ts";
  export { downloadReportPdf, downloadTextPdf } from "./src/reportpdf.ts";
  export const dashHtml = (doc, o = {}) => renderToStaticMarkup(h(ReportDashboard, { doc, ...o }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { D, K, P, V, tr, downloadReportPdf, downloadTextPdf, dashHtml } = await import(pathToFileURL(f).href);

const NHL = readFileSync(join(here, "fixtures/real-nhl-4.report.md"), "utf8");
const opts = (doc, o = {}) => ({ fileName: "r.pdf", requestId: "0x" + "ab".repeat(32), title: "Report", verify: "verified", leagues: doc.events.map((e) => e.league), starts: doc.events.map((e) => e.start), ...o });
const drawn = () => draws.map((d) => d.s).join("\n");
const pdfBytes = async (file) => Buffer.from(await file.blob.arrayBuffer()).toString("latin1");
const src = (p) => readFileSync(join(here, "../src", p), "utf8");

// A small structured-looking event built through the Markdown parser, then given the reviewer's fields.
const HEAD = "| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Evidence | Confidence |\n|---|---|---|---|---|---|---|---|\n";
const evMd = (label, verdict, rows) => `# Swarm report\n\n## 1. ${label}\n\n- **Primary prediction:** market *Total games*, selection **Over 20.5**.\n- **Verdict:** ${verdict}\n- **Why:** Late return games drove the proposed adjustment.\n\n${HEAD}${rows.join("\n")}\n`;

test("7467f4: an Outcome column is never an observation time; only complete date, time and zone count", () => {
  const doc = D.buildDoc(NHL, []);
  const rossi = doc.events.flatMap((e) => e.prices).find((p) => p.market === "Marco Rossi goals 0.5" && p.outcome === "Under 0.5");
  assert.ok(rossi, "the FanDuel Under 0.5 row is parsed"); assert.equal(rossi.decimal, 1.18); assert.equal(rossi.at, undefined, "no invented observation time");
  for (const p of doc.events.flatMap((e) => e.prices)) if (p.at) assert.ok(D.isStamp(p.at), p.at);
  assert.equal(D.isStamp("Under 0.5"), false); assert.equal(D.isStamp("2026-11-28 18:00"), false); assert.equal(D.isStamp("2026-11-28 18:00 UTC"), true); assert.equal(D.isStamp("2026-11-28T18:00:00Z"), true);
  const s = K.reportPicks(doc), all = s.events.flatMap((x) => x.picks);
  for (const p of all) { assert.ok(!/2000-/.test(K.oddsText(tr, p)), K.oddsText(tr, p)); assert.equal(p.historical, undefined); }
  assert.ok(!/2000-04-30/.test(dashHtml(doc)), "web report shows no invented date");
});

test("7467f4: the PDF of the NHL fixture draws no invented quote date", async () => {
  const doc = D.buildDoc(NHL, []); draws.length = 0;
  await downloadReportPdf(doc, opts(doc));
  assert.ok(!/2000-04-30/.test(drawn()));
});

test("0818273: the PDF carries the follow-up answer, the separate winner forecast and the sport", async () => {
  const doc = D.buildDoc(evMd("Mina Tanaka vs Ava Santos", "lean", ["| Total games | Over 20.5 | 64% | | | | | medium |"]), []);
  const e = doc.events[0]; e.league = "WTA 125"; e.winner = { name: "Mina Tanaka", probability: 0.61, text: "Tanaka holds serve more often on clay." };
  const html = dashHtml(doc);
  assert.match(html, /Tennis · WTA 125/); assert.match(html, /Most probable winner/);
  draws.length = 0;
  await downloadReportPdf(doc, opts(doc, { followUp: "Late return games drove the proposed adjustment." }));
  const t = drawn();
  assert.ok(t.includes("Answer to the follow-up question")); assert.ok(t.includes("Late return games drove the proposed adjustment."));
  assert.ok(t.includes("Most probable winner: Mina Tanaka · 61.0%")); assert.ok(t.includes("Tanaka holds serve more often on clay."));
  assert.ok(/Tennis · WTA 125/.test(t), "sport and competition line");
});

test("390896: a verified text-only report gets a complete PDF with real table cells and selectable text", async () => {
  const md = "# Verified Swarm research\n\n## Scope\n\nThe matchup was cancelled after the venue closed.\n\n| Status | Detail |\n| --- | --- |\n| Venue | Closed |";
  draws.length = 0;
  const file = await downloadTextPdf(md, { fileName: "t.pdf", requestId: "0x" + "cd".repeat(32), title: "Swarm report", verify: "verified" });
  const t = draws.map((d) => d.s);
  for (const s of ["Verified Swarm research", "Scope", "The matchup was cancelled after the venue closed.", "Status", "Detail", "Venue", "Closed"]) assert.ok(t.includes(s), s);
  const venue = draws.find((d) => d.s === "Venue"), closed = draws.find((d) => d.s === "Closed");
  assert.equal(venue.y, closed.y); assert.ok(closed.x > venue.x, "cells are separate aligned columns");
  const pdf = await pdfBytes(file);
  assert.match(pdf, /BT 3 Tr/); assert.match(pdf, /\(The matchup was cancelled after the venue closed\.\) Tj/); assert.match(pdf, /\/BaseFont \/Helvetica/);
  const pages = src("pages.tsx");
  assert.match(pages, /usePdfExport\(visual \? onPdf : md \? onTextPdf : undefined\)/);
  assert.match(pages, /\{pdfx\.ready && <button className="btn ghost small" onClick=\{\(\) => printReport\(pdfName\)\}>/);
  assert.match(src("styles.css"), /:not\(\.rprint\)/);
});

test("8803e4: report-wide Markdown tables are drawn as tables (columns), not one prose line", async () => {
  const doc = D.buildDoc(NHL, []); draws.length = 0;
  await downloadReportPdf(doc, opts(doc));
  assert.ok(!draws.some((d) => / · .* · .* · /.test(d.s) && /^Goals · /.test(d.s)), "no middle-dot row");
});

test("b4b2ff: both Download PDF buttons run one export handler with shared progress, file, retry and URL release", () => {
  const pages = src("pages.tsx"), dash = src("reportdash.tsx");
  assert.ok(!/void onPdf\(\)/.test(pages), "the lower button no longer drops the file");
  assert.match(pages, /<ReportDashboard [^>]*pdfx=\{pdfx\}/); assert.match(pages, /<PdfButton x=\{pdfx\} at="foot"/); assert.match(pages, /<PdfStatus x=\{pdfx\} at="foot" \/>/);
  assert.match(dash, /<PdfButton x=\{px\} at="head" \/>/); assert.match(dash, /<PdfStatus x=\{px\} at="head"/);
  assert.match(dash, /URL\.revokeObjectURL\(file\.url\)/); assert.match(dash, /onClick=\{\(\) => x\.run\(at\)\}>\{t\("Retry"\)\}/);
  assert.equal((dash.match(/revokeObjectURL/g) ?? []).length, 1, "one place releases the object URL");
});

test("4542c4: optional attachments never hold a verified manifest report; they load afterwards in parallel", async () => {
  const report = Buffer.from("# Verified report\n\nText.");
  const sha = (b) => "0x" + createHash("sha256").update(b).digest("hex");
  const manifest = Buffer.from(JSON.stringify({ files: [{ name: "notes-a.md", url: "https://h.example/notes-a.md" }, { name: "report.md", url: "https://h.example/report.md", hash: sha(report) }, { name: "notes-b.md", url: "https://h.example/notes-b.md" }] }));
  const seen = [], real = globalThis.fetch;
  globalThis.fetch = (url, init) => { seen.push(String(url)); if (/manifest/.test(url)) return Promise.resolve(new Response(manifest)); if (/report\.md/.test(url)) return Promise.resolve(new Response(report));
    return new Promise((_, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted")))); };
  try {
    const t0 = Date.now();
    const r = await P.fetchReport("https://h.example/manifest.json", sha(manifest));
    assert.ok(Date.now() - t0 < 2000, "returned without waiting on optional files");
    assert.equal(r.textOk, true); assert.equal(r.text, report.toString()); assert.deepEqual(r.missing, []);
    assert.ok(!seen.some((u) => /notes-/.test(u)), "optional files are not on the critical path");
    assert.deepEqual(r.artifacts.filter((a) => a.optional).map((a) => [a.name, a.optional]), [["notes-a.md", "pending"], ["notes-b.md", "pending"]]);
    globalThis.fetch = (url) => (/notes-a/.test(url) ? Promise.resolve(new Response("a")) : Promise.resolve(new Response("x", { status: 404 })));
    const list = await P.loadOptional(r), merged = P.withArtifacts(r, list);
    assert.deepEqual(merged.artifacts.filter((a) => a.optional).map((a) => a.optional), ["loaded", "failed"]);
    assert.equal(merged.text, r.text, "the verified report is unchanged");
  } finally { globalThis.fetch = real; }
  assert.match(src("pages.tsx"), /optional attachment, loading…/);
});

test("c22...: the recovered report fetches under a deadline, checks HTTP status and offers Retry", () => {
  const rp = src("recoveredpage.tsx");
  assert.match(rp, /setTimeout\(\(\) => ctl\.abort\(new Error\(`timed out after/); assert.match(rp, /if \(!r\.ok\) throw new Error/);
  assert.match(rp, /fetchText\(`\$\{base\}manifest\.json`, ctl\.signal\)/); assert.match(rp, /fetchText\(`\$\{base\}\$\{entry\.file\}`, ctl\.signal\)/);
  assert.match(rp, /Recovered research unavailable[\s\S]{0,200}setTries\(\(n\) => n \+ 1\)\}>\{t\("Retry"\)\}/);
  assert.ok(!/await fetch\(`\$\{base\}/.test(rp), "no unbounded fetch remains");
});

test("c30533: insufficient evidence or weak selection evidence shows LOW confidence, with the Swarm's word attributed", () => {
  const doc = D.buildDoc(evMd("Team A vs Team B", "Insufficient evidence", ["| Winner | Team A | 73% | | | | weak | high |"]), []);
  const x = K.reportPicks(doc).events[0], b = x.picks[0];
  assert.equal(b.confidence, "LOW"); assert.equal(b.statedConfidence, "HIGH".toLowerCase() === b.statedConfidence?.toLowerCase() ? b.statedConfidence : "high");
  assert.match(K.confNote(tr, b), /Shown as LOW confidence because the evidence is limited \(the Swarm stated/);
  const v = V.verdictOf(tr, x);
  assert.ok(v.figures.includes("LOW confidence")); assert.ok(v.notes.some((n) => /evidence is limited/.test(n)));
  // A weak-evidence selection on an otherwise supported event is LOW too.
  const doc2 = D.buildDoc(evMd("Team C vs Team D", "BET", ["| Winner | Team C | 73% | | | | weak | high |"]), []);
  assert.equal(K.reportPicks(doc2).events[0].picks[0].confidence, "LOW");
});

test("09e956: a qualitative primary forecast is BEST PICK #1 at LOW confidence, online and in the PDF, with no figure", async () => {
  const md = "# Swarm report\n\n## 1. Mina Tanaka vs Ava Santos\n\n- **Primary prediction:** market *Match winner*, selection **Mina Tanaka**.\n- **Verdict:** lean\n- **Why:** Mina Tanaka took both recent matches on the same surface.\n- **Main risk:** Player fitness remains uncertain.\n";
  const doc = D.buildDoc(md, []);
  const e = doc.events[0]; assert.equal(e.primary?.probability, undefined);
  const x = K.reportPicks(doc).events[0];
  assert.equal(x.status, "ok"); assert.equal(x.picks[0].rank, 1); assert.equal(x.picks[0].confidence, "LOW"); assert.equal(x.picks[0].noP, true);
  const html = dashHtml(doc);
  assert.match(html, /BEST PICK #1/); assert.match(html, /Probability not stated/); assert.ok(!/Analysis unavailable/.test(html));
  draws.length = 0; await downloadReportPdf(doc, opts(doc));
  const t = drawn(); assert.ok(t.includes("BEST PICK #1")); assert.ok(t.includes("Probability not stated")); assert.ok(!t.includes("Analysis unavailable"));
  assert.ok(!t.includes("Winning probability by pick"), "no probability chart for a missing figure");
});

test("3979a1: Markets checked is a focusable, labelled scroll region", () => {
  const doc = D.buildDoc(evMd("Mina Tanaka vs Ava Santos", "lean", ["| Total games | Over 20.5 | 64% | | | | | medium |"]), []);
  doc.events[0].coverage = [{ market: "Extended alternative Asian handicap", status: "unavailable", reason: "Bookmaker did not provide the rule or settlement window for this fixture.", url: "https://site.api.espn.com/apis/site/v2/sports/tennis" }];
  const html = dashHtml(doc);
  assert.match(html, /<div class="table-scroll" role="region" aria-label="Markets checked · Mina Tanaka vs Ava Santos" tabindex="0"><table class="ptable">/);
});

test("e5af3d: low-confidence verdicts give no staking advice; preliminary reports say verification did not run", () => {
  const doc = D.buildDoc(evMd("Team A vs Team B", "Insufficient evidence", ["| Winner | Team A | 73% | | | | weak | high |"]), []);
  const x = K.reportPicks(doc).events[0];
  const v = V.verdictOf(tr, x), p = V.verdictOf(tr, x, { preliminary: true });
  assert.ok(v.notes.includes("Evidence is limited. Treat this as a low-confidence forecast.")); assert.ok(!v.notes.join(" ").includes("Keep stakes small"));
  assert.ok(p.notes.includes("Verification did not run.")); assert.ok(!v.notes.includes("Verification did not run."));
  assert.ok(!/Keep stakes small/.test(src("verdict.ts")));
});
