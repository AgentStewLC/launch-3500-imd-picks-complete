// The expanded forecast summary must distinguish a recorded old/untimed quote from no quote.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "imd-summary-odds-"));
const out = await build({
  stdin: { contents: `
    import React from "react";
    const use = React.useSyncExternalStore;
    React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
    import { renderToStaticMarkup } from "react-dom/server.browser";
    import { PicksBoard } from "./src/toppicksboard";
    export { buildDoc } from "./src/reportdoc";
    export { reportPicks } from "./src/toppicks";
    export const html = s => renderToStaticMarkup(React.createElement(PicksBoard, { s }));
  `, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error",
  define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" },
});
const file = join(dir, "report.mjs");
writeFileSync(file, out.outputFiles[0].text);
const m = await import(pathToFileURL(file).href);

function read(at, priced = true) {
  const md = `# Report

## 1. Fulham vs Arsenal

- **Primary prediction:** market *Moneyline*, selection **Arsenal**.
- **Probability:** Arsenal 69%

| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source |
|---|---|---|---|---|---|---|
| Moneyline | Arsenal | 69% | ${priced ? "FixtureBook" : ""} | ${priced ? "1.55" : ""} | ${at} | ${priced ? "https://fixturebook.example.com/odds" : ""} |
`;
  const doc = m.buildDoc(md, []);
  doc.events[0].start = "2027-03-01T15:00:00Z";
  const summary = m.reportPicks(doc);
  const html = m.html(summary).match(/<section class="xsum"[\s\S]*?<\/section>/)?.[0];
  assert.ok(html, "the expanded forecast summary is present");
  return { html, pick: summary.events[0].picks[0] };
}

test("forecast summary preserves a historical price and its observation time without value", () => {
  const { html, pick } = read("2027-02-25T10:00:00Z");
  assert.equal(pick.ev, undefined);
  assert.match(html, /1\.55 \(-182\) · FixtureBook · Historical price, observed 2027-02-25 10:00 UTC/);
  assert.doesNotMatch(html, /Odds not recorded| · EV /);
});

test("forecast summary identifies an untimed recorded price without inventing time or value", () => {
  const { html, pick } = read("");
  assert.equal(pick.ev, undefined);
  assert.match(html, /1\.55 \(-182\) · FixtureBook · Recorded odds; observation time not stated/);
  assert.doesNotMatch(html, /Odds not recorded|Historical price| · EV /);
});

test("forecast summary says no odds were recorded only when the report has no price", () => {
  const { html, pick } = read("", false);
  assert.equal(pick.ev, undefined);
  assert.match(html, /Odds not recorded/);
  assert.doesNotMatch(html, /FixtureBook|1\.55|Historical price|Recorded odds;| · EV /);
});
