import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const out = await build({
  stdin: { contents: 'export { buildDoc } from "./src/reportdoc"; export { reportPicks } from "./src/toppicks";', resolveDir: web },
  bundle: true, format: "esm", platform: "node", write: false,
});
const modulePath = join(mkdtempSync(join(tmpdir(), "imd-ufc-")), "report.mjs");
writeFileSync(modulePath, out.outputFiles[0].text);
const { buildDoc, reportPicks } = await import(pathToFileURL(modulePath).href);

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
