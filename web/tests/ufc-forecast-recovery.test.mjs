import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const out = await build({
  stdin: { contents: 'export { buildDoc } from "./src/reportdoc"; export { reportPicks } from "./src/toppicks"; export { forecastCards } from "./src/forecastCards";', resolveDir: web },
  bundle: true, format: "esm", platform: "node", write: false,
});
const modulePath = join(mkdtempSync(join(tmpdir(), "imd-ufc-")), "report.mjs");
writeFileSync(modulePath, out.outputFiles[0].text);
const { buildDoc, reportPicks, forecastCards } = await import(pathToFileURL(modulePath).href);

const header = "| Market | Selection | Period | Line | Swarm % | Book | Decimal | Observed UTC | Source | Confidence | Verdict | Why |\n|---|---|---|---|---|---|---|---|---|---|---|---|";
const rows = [
  "| Total fight rounds | Over 2.5 | Full bout | 2.5 | 58% [46%, 68%] | BetUS | 1.769231 | 2026-12-04T00:59:13Z | [quote](https://www.betus.com.pa/) | MODERATE | NO BET | Duration evidence; EV withheld. |",
  "| Two-way fight winner | JunYong Park | Full bout | — | 42% [32%, 51%] | BetUS | 2.46 | 2026-12-04T00:59:13Z | [quote](https://www.betus.com.pa/) | LOW | NO BET | Grappling supports the alternative. |",
  "| Two-way fight winner | Marco Tulio | Full bout | — | 57% | BetUS | 1.6 | 2026-12-04T00:59:13Z | [quote](https://www.betus.com.pa/) | LOW | NO BET | Compared market only. |",
];
const primary = "**Primary prediction** — **BEST PICK #1:** Total fight rounds; Over 2.5; line 2.5; full bout. Forecast only.";
const alternative = "**Alternative #1** — JunYong Park, Two-way fight winner, full bout; p=0.42 [0.32, 0.51], BetUS 2.460000, confidence LOW, tier NO BET.";
const markdown = (tableRows, prediction = primary) => [
  "# IMD PICKS", "## 1. JunYong Park vs Marco Tulio", prediction,
  "**Probability** — 0.58, interval [0.46, 0.68].", header, ...tableRows, "", alternative,
].join("\n");

test("declared UFC forecasts survive the verified Markdown fallback in report order", () => {
  const doc = buildDoc(markdown(rows), []);
  const event = reportPicks(doc).events[0];
  assert.deepEqual(event.picks.map(({ selection, p }) => [selection, p]), [["Over 2.5", 0.58], ["JunYong Park", 0.42]]);
  assert.equal(event.picks[0].odds.decimal, 1.769231);
  assert.equal(event.picks[0].ev, undefined);
});

test("an unmatched declared selection cannot be replaced by a different table outcome", () => {
  const doc = buildDoc(markdown(rows, primary.replace("Over 2.5", "Under 2.5")), []);
  assert.equal(reportPicks(doc).events[0].picks.length, 0);
  assert.match(doc.problems.join(" "), /could not be matched/);
});

test("a narrative Swarm forecast renders when the odds table has no Swarm probabilities", () => {
  const doc = buildDoc([
    "# IMD PICKS", "## 1. Brighton & Hove Albion at Nottingham Forest",
    "- **Primary prediction:** BEST PICK #1. Market: Goal handicap (home +0.5). Selection: Nottingham Forest +0.5. Line: 0.5. Period: full time (90 min + stoppage).",
    "- **Tier:** NO BET",
    "- **Probability:** 0.593 (judgmental interval 0.55–0.63)",
    "- **Confidence:** MODERATE. Event risk: HIGH.",
    "- **Why:** Forest win or draw agrees with the market model. A better price is needed.",
    "- **Verdict:** NO BET",
    "Alternatives (forecasts only, all NO BET): (1) Under 2.5: p 0.51, 1.952 DraftKings.",
    header,
    "| Goal handicap (home +0.5) | Nottingham Forest +0.5 | FT | 0.5 | - | DraftKings | 1.571 | 2026-12-04T20:47:00Z | - | - | - | - |",
    "| Total goals 2.5 | Under 2.5 | FT | 2.5 | 51.0 | DraftKings | 1.952 | 2026-12-04T20:47:00Z | - | - | - | Tight projected scoring. |",
  ].join("\n"), []);
  const event = reportPicks(doc).events[0];
  assert.equal(event.status, "ok");
  assert.deepEqual(event.picks.map(({ selection, p }) => [selection, p]), [["Nottingham Forest +0.5", 0.593], ["Under 2.5", 0.51]]);
  assert.deepEqual(event.picks[0].range, [0.55, 0.63]);
  assert.equal(event.picks[0].odds.decimal, 1.571);
  assert.equal(event.picks[0].tierStated, "NO BET");
  assert.match(event.picks[0].why[0], /better price/);
  assert.equal(event.picks[1].why[0], "Tight projected scoring.");
});

const frenchMatch = (pick, alternative, probability, priceRows = []) => [
  "# IMD PICKS", "## 1. North at South", "- **Primary prediction :** BEST PICK #1 — " + pick,
  "- **Tier :** NO BET", "- **Probability :** " + probability,
  "- **Confidence :** MODERATE", "- **Why :** Les deux modèles favorisent cette issue.",
  "- **Alternative :** " + alternative, ...(priceRows.length ? [header, ...priceRows] : []),
].join("\n");

test("French chances and alternative totals stay attached to their named selections on the cards", () => {
  const doc = buildDoc(frenchMatch(
    "marché Double chance, sélection South or North, ligne —, période temps réglementaire (90 min + arrêts). Cote Book A 1.300 (observée).",
    "Under 2.5 (Book B 1.909) — p 0.56 [0.50–0.62] ; EV = +6.9 %.",
    "0.71 (intervalle 0.65–0.77) ; seuil de rentabilité 1/cote = 0.7692 ; EV = -7.7 %.",
    [
      "| Double chance | South or North | 90' + arrêts | — | 71% | Book A | 1.3 | 2026-12-01T10:00:00Z | https://example.com/1 | MODERATE | NO BET | Forecast only. |",
      "| Total goals 2.5 | Under 2.5 | FT | 2.5 | 56% | Book B | 1.909 | 2026-12-01T10:00:00Z | https://example.com/2 | MODERATE | NO BET | Total expected goals. |",
    ]), []);
  const summary = reportPicks(doc);
  const [card] = forecastCards(k => k, summary).legs;
  assert.equal(card.primary.choice, "South or North");
  assert.equal(card.primary.market, "Double chance");
  assert.match(card.primary.why, /deux modèles/);
  assert.equal(card.primary.status, "Forecast only");
  assert.equal(card.alternative.choice, "Under 2.5");
  assert.equal(card.alternative.probability, 0.56);
  assert.deepEqual(summary.events[0].picks.map(p => [p.range, p.odds?.book]), [[[0.65, 0.77], "Book A"], [[0.5, 0.62], "Book B"]]);
});

test("the selected handicap retains its sign and decimal commas, even without a price table", () => {
  const doc = buildDoc(frenchMatch(
    "marché Handicap (spread) AWAY -1,5, sélection South +1,5, ligne -1,5, période temps réglementaire.",
    "Under 3.5 (Book A 1,710) — p 0,60 [0,54–0,66] ; EV = +2,6 %.",
    "0,65 (intervalle 0,58–0,72) ; seuil de rentabilité 1/cote = 0,6427 ; EV = +1,1 %."),
    []);
  const [primary, alternative] = reportPicks(doc).events[0].picks;
  assert.equal(primary.selection, "South +1,5");
  assert.equal(primary.line, 1.5);
  assert.deepEqual([primary.p, primary.range], [0.65, [0.58, 0.72]]);
  assert.deepEqual([alternative.selection, alternative.p, alternative.range], ["Under 3.5", 0.6, [0.54, 0.66]]);
  assert.ok(!alternative.odds);
  assert.equal(forecastCards(k => k, reportPicks(doc)).legs[0].primary.choice, "South +1,5");
});

test("a probability and break-even formula alone never create a pick", () => {
  const doc = buildDoc("# IMD PICKS\n## 1. North at South\n- **Probability:** 0.65 (intervalle 0.58–0.72) ; seuil de rentabilité 1/cote = 0.6427 ; EV = +1.1 %.", []);
  assert.equal(doc.events[0].primary, undefined);
  assert.match(doc.problems.join(" "), /no primary prediction/);
  const named = buildDoc("# IMD PICKS\n## 1. 1860 North at South\n- **Probability:** 1860 North 0.65 (intervalle 0.58–0.72)", []);
  assert.equal(named.events[0].primary.selection, "1860 North");
});
