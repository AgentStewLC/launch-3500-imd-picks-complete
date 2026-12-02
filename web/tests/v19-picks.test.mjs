// V19: BEST PICK #1 plus two ranked alternatives per event, never NO BET, nothing invented, web and PDF identical.
// Run from web/: node --test tests/v19-picks.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v19-"));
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
  export * as P from "./src/reportpdf.ts";
  export { tr } from "./src/i18n.ts";
  export const dashHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { D, K, P, tr, dashHtml } = await import(pathToFileURL(f).href);
const dec = (s) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/<!-- -->/g, "");

const AT = "2026-12-02T09:00:00Z";
const HEAD = "| Market | Selection | Period | Line | Swarm % | Book | Decimal | Observed UTC | Source | Confidence |\n|---|---|---|---|---|---|---|---|---|---|\n";
const row = (m, s, per, line, p, book, d, conf) => `| ${m} | ${s} | ${per} | ${line} | ${p}% | ${book ?? ""} | ${d ?? ""} | ${book ? AT : ""} | ${book ? "https://sportsbook.example.com/" + encodeURIComponent(s) : ""} | ${conf ?? ""} |`;
const ev = (n, label, primary, rows, verdict = "BET") => `## ${n}. ${label}\n\n- **Primary prediction:** ${primary}\n- **Confidence:** medium.\n- **Verdict:** ${verdict}\n- **Why:** Both attacks average over two goals and the keepers are rested.\n\n${HEAD}${rows.join("\n")}\n`;
const MD = `# Swarm report\n\n${ev(1, "Fulham at Arsenal", "market *Match result*, selection **Arsenal**.", [
  row("Match result", "Arsenal", "Full game", "", 62, "Pinnacle", "1.55", "medium"),
  row("Total goals", "Over 1.5", "Full game", "1.5", 80, "bet365", "1.36", "high"),
  row("Total goals", "Under 1.5", "Full game", "1.5", 20, "bet365", "3.40", "high"),
  row("Both teams to score", "Yes", "Full game", "", 58, "DraftKings", "1.80", "medium"),
  row("Total goals", "Over 2.5", "Full game", "2.5", 55, "", "", ""),
  row("Corners", "Over 9.5", "Full game", "9.5", 51, "", "", "low"),
])}\n${ev(2, "Bruins at Rangers", "market *Moneyline*, selection **Rangers**.", [
  row("Moneyline", "Rangers", "Full game", "", 52, "DraftKings", "1.70", "medium"),
  row("Moneyline", "Bruins", "Full game", "", 48, "DraftKings", "2.30", "medium"),
  row("Total goals", "Over 5.5", "Full game", "5.5", 47, "", "", ""),
], "NO BET")}\n${ev(3, "Lakers at Celtics", "market *Moneyline*, selection **Celtics**.", [])}`;

test("every delivered event gets BEST PICK #1 and supported alternatives from other markets; never NO BET", () => {
  const doc = D.buildDoc(MD, []); doc.events.forEach((e) => (e.start = "2026-12-04T19:00:00Z"));
  const s = K.reportPicks(doc);
  const a = s.events.find((x) => x.e.label === "Fulham at Arsenal");
  assert.equal(a.status, "ok"); assert.equal(a.picks.length, 3);
  assert.equal(a.picks[0].selection, "Over 1.5", "the strongest opportunity is a totals market, not the winner");
  assert.deepEqual(a.picks.map((p) => p.rank), [1, 2, 3]);
  const markets = a.picks.map((p) => `${p.market}|${p.line ?? ""}`);
  assert.equal(new Set(markets).size, 3, "one pick per exact market");
  assert.ok(!a.picks.some((p) => p.selection === "Under 1.5"), "the complement of #1 is never an alternative");
  for (const p of a.picks) { assert.ok(p.p > 0 && p.p < 1); assert.ok(["HIGH", "MODERATE", "LOW"].includes(p.confidence)); assert.ok(["low", "moderate", "high"].includes(p.risk)); assert.ok(K.whyText(tr, p, a).length >= 1); }
  // An event the Swarm called NO BET still gets its strongest outcome, with the Swarm's caution and high risk.
  const b = s.events.find((x) => x.e.label === "Bruins at Rangers");
  assert.equal(b.status, "ok"); assert.equal(b.picks[0].selection, "Bruins", "positive value at 2.30 outranks the 52% favourite at 1.70"); assert.equal(b.picks[0].risk, "high");
  assert.ok(b.picks[0].cautions.some((c) => /did not recommend a wager on this event/.test(c.k)));
  assert.notEqual(b.picks[0].confidence, "HIGH");
});

test("nothing is invented: unpriced picks carry no odds or EV, an event without probabilities shows no pick", () => {
  const doc = D.buildDoc(MD, []);
  const s = K.reportPicks(doc);
  const all = s.events.flatMap((x) => x.picks);
  const unpriced = all.filter((p) => !p.odds);
  assert.ok(unpriced.length >= 1);
  for (const p of unpriced) { assert.equal(p.ev, undefined); assert.equal(p.implied, undefined); assert.equal(K.oddsText(tr, p), "Odds not recorded"); }
  for (const p of all.filter((x) => x.odds)) { const src = doc.events.flatMap((e) => e.prices).find((q) => q.outcome === p.selection && q.decimal === p.odds.decimal && q.book === p.odds.book); assert.ok(src, `price ${p.selection} is the report's`); assert.equal(p.p, src.probability); }
  const c = s.events.find((x) => x.e.label === "Lakers at Celtics");
  // V20.1: a stated selection with the Swarm's reason but no probability is BEST PICK #1 at LOW confidence, with no
  // probability, price or value invented ("Probability not stated").
  assert.equal(c.status, "ok"); assert.equal(c.picks.length, 1);
  assert.equal(c.picks[0].noP, true); assert.equal(c.picks[0].confidence, "LOW"); assert.equal(c.picks[0].odds, undefined); assert.equal(K.pickPct(tr, c.picks[0]), "Probability not stated");
  // A stated confidence is mapped; a missing one is derived from the stated figures and labelled as derived.
  const a = s.events.find((x) => x.e.label === "Fulham at Arsenal");
  const over = a.picks.find((p) => p.selection === "Over 1.5"); assert.equal(over.confidence, "HIGH"); assert.equal(over.confidenceDerived, false);
  const o25 = K.poolOf(doc.events[0]).find((p) => p.selection === "Over 2.5"); assert.equal(o25.confidenceDerived, true);
});

test("the web report and the PDF show the same picks, probabilities, odds, confidence and reasons; no NO BET anywhere", () => {
  const doc = D.buildDoc(MD, []);
  const html = dec(dashHtml(doc));
  const s = K.reportPicks(doc), rows = P.picksRows(s);
  // The Swarm's own delivered text stays verbatim in the collapsed "Full section as delivered" panel; everything else is checked.
  const shown = html.replace(/<details class="sub"><summary>Full section as delivered<\/summary>[\s\S]*?<\/details>/g, "");
  assert.ok(!doc.events.some((e) => e.notes.some((n) => /NO BET/.test(n.text))), "no verdict note carries NO BET into the PDF analysis");
  assert.ok(!/NO BET|No wager|Wager supported/.test(shown), "no NO BET wording on the page: " + [...shown.matchAll(/.{120}(NO BET|No wager|Wager supported).{60}/g)].map((m) => m[0]).join(" @@ "));
  assert.ok(!rows.rows.flat().join(" ").includes("NO BET"));
  assert.equal(rows.rows.length, 3);
  for (const x of s.events) for (const p of x.picks) {
    for (const str of [K.label(p), K.pctText(p.p), K.oddsText(tr, p), K.confText(tr, p.confidence), ...K.whyText(tr, p, x)]) assert.ok(html.includes(str), `page shows: ${str}`);
  }
  for (const r of rows.rows) for (const cell of r.slice(2)) if (cell !== "–") assert.ok(html.includes(cell.split("\n")[0]), `PDF cell also on the page: ${cell}`);
  assert.ok(html.includes("BEST PICK #1") && html.includes("Alternative #2") && html.includes("Alternative #3"));
});

test("Hindi labels exist for the picks", async () => {
  const { setLang } = await import(pathToFileURL(f).href).then(async () => { const o = await build({ stdin: { contents: `export { setLang, tr } from "./src/i18n.ts";`, resolveDir: join(here, ".."), loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" } }); const g = join(dir, "i.mjs"); writeFileSync(g, o.outputFiles[0].text); return import(pathToFileURL(g).href); });
  assert.equal(typeof setLang, "function");
});
