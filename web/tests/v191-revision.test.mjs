// V19.1 revision: one test per reviewer finding (odds columns, exact market identity, prompt formats, partial delivery,
// recorded odds without EV, the Swarm's own reasons, stated confidence, shared report-wide analysis, PDF error text).
// Run from web/: node --test tests/v191-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v191-"));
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
  export { jobBody } from "./src/orders.ts";
  export { tr } from "./src/i18n.ts";
  export const dashHtml = (doc, p = {}) => renderToStaticMarkup(h(ReportDashboard, { doc, ...p }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { D, K, jobBody, tr, dashHtml } = await import(pathToFileURL(f).href);
const dec = (s) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/<!-- -->/g, "");
const AT = "2027-02-28T10:00:00Z", START = "2027-03-01T15:00:00Z", URL = "https://fixturebook.example.com/odds";
const picks = (md, known) => { const doc = D.buildDoc(md, [], known ? { known } : {}); doc.events.forEach((e) => (e.start ??= START)); return { doc, s: K.reportPicks(doc) }; };
const all = (ev) => ev.picks;

test("013405: an American column is never read as a decimal price; Decimal Odds wins; American alone converts; ambiguous is withheld", () => {
  const md = (head, cells) => `# R\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Total goals*, selection **Over 1.5**, line 1.5.\n- **Probability:** Over 1.5 78%\n\n| Market | Selection | Line | Swarm % | Book | ${head} | Observed UTC | Source |\n|---|---|---|---|---|---|---|---|\n| Total goals | Over 1.5 | 1.5 | 78% | FixtureBook | ${cells} | ${AT} | ${URL} |\n`;
  const best = (m) => picks(m).s.events[0].picks[0];
  const a = best(md("American Odds | Decimal Odds", "+120 | 2.20").replace("| Source |\n|---|", "| Source |\n|---|---|").replace(/\|---\|---\|---\|---\|---\|---\|---\|---\|---\|/, "|---|---|---|---|---|---|---|---|---|"));
  assert.equal(a.odds.decimal, 2.2); assert.ok(Math.abs(a.implied - 1 / 2.2) < 1e-9); assert.ok(Math.abs(a.ev - 0.716) < 1e-9);
  assert.match(K.oddsText(tr, a), /^2\.20 \(\+120\)/); assert.match(K.valueText(tr, a), /Implied 45\.5% · Value \+71\.6%/);
  assert.equal(best(md("American Odds", "+120")).odds.decimal, 2.2, "a sole American quote converts");
  assert.equal(best(md("American Odds", "-150")).odds.decimal, 1.6667);
  assert.equal(best(md("Odds", "+120")).odds, undefined, "a signed figure in a generic odds column is ambiguous and withheld");
});

const TOT = (rows) => `# R\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**.\n- **Probability:** Arsenal ${rows.ml}%\n\n| Market | Selection | Period | Line | Unit | Settlement | Swarm % | Book | Decimal | Observed UTC | Source | Confidence | Verdict |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n| Moneyline | Arsenal | Full game | | | | ${rows.ml}% | FixtureBook | ${rows.mlD} | ${AT} | ${URL} | medium | pick |\n| Total | Over 2.5 | Full game | 2.5 | goals | Count goals | ${rows.g[0]}% | FixtureBook | ${rows.g[1]} | ${AT} | ${URL} | medium | ${rows.g[2]} |\n| Total | Over 2.5 | Full game | 2.5 | yellow cards | Count yellow cards | ${rows.c[0]}% | FixtureBook | ${rows.c[1]} | ${AT} | ${URL} | medium | ${rows.c[2]} |\n`;
test("753666: two Totals at the same line with different units are different markets (lookup, dedup and alternatives)", () => {
  const one = picks(TOT({ ml: 69, mlD: "1.55", g: [68, "1.70", "pick"], c: [82, "1.50", "no-pick"] })).s.events[0];
  const goals = all(one).find((p) => p.unit === "goals"), cards = all(one).find((p) => p.unit === "yellow cards");
  assert.ok(goals, "the qualifying goals market is kept"); assert.equal(one.picks[0].unit, "goals", "goals (score 0.914) is BEST PICK #1 over Arsenal");
  assert.ok(!cards, "the declined cards market is never offered as an alternative");
  const two = picks(TOT({ ml: 80, mlD: "1.50", g: [68, "1.70", "pick"], c: [62, "1.75", "pick"] })).s.events[0];
  assert.deepEqual(two.picks.map((p) => p.unit ?? "ml").sort(), ["goals", "ml", "yellow cards"], "both totals qualify as alternatives");
  // Structured rows: identity is the market and outcome ids.
  const e = { n: 1, label: "Fulham vs Arsenal", sides: [], verdict: "unknown", findings: [], notes: [], sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md: "", start: START,
    prices: [["goals", 0.68, 1.7, "pick"], ["cards", 0.62, 1.75, "pick"]].map(([id, p, d, v]) => ({ market: "Total", line: 2.5, period: "Full game", outcome: "Over 2.5", key: `${id}/over`, probability: p, book: "FixtureBook", decimal: d, at: AT, url: URL, mverdict: v, prop: false })) };
  assert.equal(K.eventPicks(e).picks.length, 2);
});

test("b91bf1: a bare Probability binds to the declared selection; the prompt's own table format parses; JSON outline names breakEven and ev", () => {
  const { s } = picks(`# R\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Total goals*, selection **Over 1.5**.\n- **Probability:** 0.78 (0.71–0.85)\n`);
  assert.equal(s.withPick, 1); assert.equal(s.events[0].picks[0].p, 0.78); assert.deepEqual(s.events[0].picks[0].range, [0.71, 0.85]);
  const stage = JSON.parse(jobBody([{ key: "k", label: "Fulham at Arsenal", start: START, espnId: "740001", league: { name: "Premier League", path: "soccer/eng.1", sport: "soccer" } }]).body).steps[2].objective;
  assert.match(stage, /price:\{decimal,book,observedAt,url\},breakEven,ev\}/); assert.match(stage, /breakEven=1\/decimal, ev per EV rule/);
  const cols = /table (Market \|[^,]+), \*\*Sources/.exec(stage)[1].split(" | ");
  const cell = { Market: "Total goals", Selection: "Over 1.5", Period: "Full game", Line: "1.5", Unit: "goals", Settlement: "Count goals", "Settle split": "—", "Swarm %": "78%", Book: "FixtureBook", Decimal: "1.50", "Observed UTC": AT, Source: URL, Confidence: "high", Evidence: "strong", Verdict: "pick", Why: "Both sides average 3.1 goals in their last 10 meetings." };
  const md = `# R\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Total goals*, selection **Over 1.5**, line 1.5, period full game.\n- **Tier:** HIGH PROBABILITY\n- **Probability:** 0.78 (0.71–0.85)\n- **Confidence:** high\n- **Verdict:** BET\n\n| ${cols.join(" | ")} |\n|${cols.map(() => "---").join("|")}|\n| ${cols.map((c) => cell[c]).join(" | ")} |\n`;
  const p = picks(md).s.events[0].picks[0];
  assert.equal(p.odds.decimal, 1.5); assert.equal(p.p, 0.78); assert.ok(p.why.includes(cell.Why), "the Why column is this outcome's own reason");
});

test("c97...: a partial delivery is a delivery status in both formats, never NO BET", () => {
  const md = `# R\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**.\n- **Probability:** Arsenal 69%\n`;
  const { doc, s } = picks(md, [{ label: "Fulham vs Arsenal" }, { label: "Lakers vs Celtics" }]);
  assert.match(doc.problems.join(" "), /Analysis delivered for 1 of 2 purchased events\. Still missing: Lakers vs Celtics\./);
  const html = dec(dashHtml(doc));
  // V19.5: the count stays in the header; the missing events are listed in its collapsed disclosure.
  assert.ok(html.includes("Analysis delivered for 1 of 2 purchased events.") && /Still missing:.*Lakers vs Celtics/.test(html)); assert.ok(!/NO BET/.test(html)); assert.ok(html.includes("Analysis unavailable"));
  assert.ok(readFileSync(join(here, "../src/reportpdf.ts"), "utf8").includes('b ? pickText(b) : tr("Analysis unavailable")'));
  assert.equal(s.undelivered, 1);
});

test("b5ad95: a push market without its split keeps its recorded odds, with value withheld and out of value ranking", () => {
  const md = `# R\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**.\n\n| Market | Selection | Line | Settlement | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|---|---|\n| Moneyline | Arsenal | | | 69% | FixtureBook | 1.55 | ${AT} | ${URL} |\n| Total goals | Over 2 | 2 | Push on exactly 2 goals | 72% | FixtureBook | 1.70 | ${AT} | ${URL} |\n`;
  const ev = picks(md).s.events[0]; const o = ev.picks.find((p) => p.selection === "Over 2");
  assert.equal(o.odds.decimal, 1.7); assert.equal(o.odds.book, "FixtureBook"); assert.equal(o.ev, undefined); assert.equal(o.qualifying, false);
  assert.equal(K.valueText(tr, o), "Value unavailable: push probability was not reported"); assert.match(K.oddsText(tr, o), /^1\.70 \(-143\) · FixtureBook/);
});

test("2cbea6: the Swarm's own reasons are separate from the ranking calculation; a market-bound reason reaches its alternative", () => {
  const md = `# R\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**.\n- **Why:** Arsenal have won 8 of their last 10 home games.\n- **Alternative #2:** Both teams to score because both have scored in 9 of 10 games.\n\n| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|\n| Moneyline | Arsenal | 69% | FixtureBook | 1.55 | ${AT} | ${URL} |\n| Both teams to score | Yes | 64% | FixtureBook | 1.80 | ${AT} | ${URL} |\n| Corners | Over 9.5 | 55% | FixtureBook | 1.95 | ${AT} | ${URL} |\n`;
  const ev = picks(md).s.events[0];
  const btts = ev.picks.find((p) => p.market === "Both teams to score"), corners = ev.picks.find((p) => p.market === "Corners");
  assert.ok(btts.why.some((w) => /scored in 9 of 10/.test(w)));
  assert.deepEqual(K.reasonText(tr, corners), ["The report gives no reason for this pick"]);
  assert.ok(!K.calcText(tr, btts, ev).some((w) => /scored in 9 of 10/.test(w)));
  const html = dec(dashHtml(picks(md).doc));
  assert.ok(html.includes("Ranking calculation") && html.includes("The report gives no reason for this pick"));
});

test("d77b09: the stated HIGH confidence stays HIGH under an event NO BET; risk is high and the caution is forecast-only", () => {
  const md = `# R\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Total goals*, selection **Over 1.5**, line 1.5.\n- **Verdict:** NO BET\n\n| Market | Selection | Line | Swarm % | Book | Decimal | Observed UTC | Source | Confidence |\n|---|---|---|---|---|---|---|---|---|\n| Total goals | Over 1.5 | 1.5 | 79% | FixtureBook | 1.50 | ${AT} | ${URL} | HIGH |\n`;
  const p = picks(md).s.events[0].picks[0];
  assert.equal(p.confidence, "HIGH"); assert.equal(p.confidenceDerived, false); assert.equal(p.risk, "high");
  assert.ok(p.cautions.some((c) => /did not recommend a wager on this event/.test(c.k))); assert.ok(!p.cautions.some((c) => /saw no value/.test(c.k)));
});

test("e94e5b / 18062: the PDF draws the same report-wide analysis; the recovered report's PDF error points to the retry", () => {
  const doc = D.buildDoc(`# R\n\nIntro text.\n\n## 1. Fulham vs Arsenal\n\n- **Primary prediction:** market *Moneyline*, selection **Arsenal**.\n- **Probability:** Arsenal 69%\n\n## My probability method\n\nThe Poisson model understates late empty-net goals and overdispersion.\n`, []);
  assert.match(D.methodText(doc), /My probability method[\s\S]*overdispersion/);
  const pdf = readFileSync(join(here, "../src/reportpdf.ts"), "utf8"), dash = readFileSync(join(here, "../src/reportdash.tsx"), "utf8");
  assert.ok(pdf.includes("markdownBlocks(pg, method)") && dash.includes("<Markdown text={methodText(doc)} />"));
  assert.ok(dash.includes('t("The PDF could not be prepared. Try Download PDF again.")'));
});
