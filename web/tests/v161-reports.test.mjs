// V16.1 acceptance: the real failed tennis report (job c1696dd8, Markdown only, numbered "###" events, decimal
// probabilities) and malformed/partial reports. Run from web/: node --import ./tests/ts-resolve.mjs --test tests/v161-reports.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseMarkdown, buildDoc, primaryPrice, alternatives, probOf, eventLabel } from "../src/reportdoc.ts";
const bytes = readFileSync(new URL("./fixtures/real-tennis-4.report.md", import.meta.url));
const tennis = bytes.toString("utf8");
const manifest = JSON.parse(readFileSync(new URL("./fixtures/real-tennis-4.result.json", import.meta.url), "utf8"));
const nhl = readFileSync(new URL("./fixtures/real-nhl-4.report.md", import.meta.url), "utf8");

test("tennis fixture is the exact delivered artifact: sha256 equals the manifest's declared hash; no report.json delivered", () => {
  assert.equal(createHash("sha256").update(bytes).digest("hex"), manifest.files[0].hash);
  assert.equal(bytes.length, manifest.files[0].bytes);
  assert.deepEqual(manifest.files.map((f) => f.path), ["artifacts/report.md"]);
});

test("real tennis report: four cards with Pigato 66%, Pridankina 61%, Zhang 70%, Lim 57%", () => {
  const d = parseMarkdown(tennis);
  assert.equal(d.events.length, 4);
  const want = [["Lisa Pigato", 0.66, [0.56, 0.76], "medium", "186853"], ["Elena Pridankina", 0.61, [0.5, 0.72], "low", "186854"], ["Zhang Shuai", 0.7, [0.6, 0.8], "medium", "186867"], ["Jenny Lim", 0.57, [0.42, 0.72], "low", "186869"]];
  d.events.forEach((e, i) => {
    const [sel, p, range, conf, id] = want[i];
    assert.equal(e.primary.selection, sel);
    assert.equal(e.primary.probability, p);
    assert.deepEqual(e.primary.range, range);
    assert.equal(e.primary.confidence, conf);
    assert.equal(e.primary.market, "Match winner");
    assert.equal(e.primary.period, "full match");
    assert.equal(e.primary.line, undefined);
    assert.match(e.primary.settlement, /^It wins if /);
    assert.equal(e.espnId, id);
    assert.equal(e.eventId, `tennis:espn:${id}`);
    assert.equal(e.sport, "tennis");
    assert.equal(e.sides.length, 2);
    assert.equal(e.verdict, "no-pick");
    assert.match(e.verdictText, /probability-only/);
    assert.ok(e.explanation && e.explanation.length > 80, "why is shown");
    assert.ok(e.topics.support.length >= 2 && e.topics.against.length >= 2 && e.topics.risks.length >= 2);
    // Odds are unavailable: no price is ever attached.
    assert.equal(primaryPrice(e), undefined);
    assert.ok(e.prices.length === 4 && e.prices.every((x) => x.decimal === undefined && x.unavailable === "not observed"));
    // Alternatives: the other side and both total-sets outcomes.
    const alts = alternatives(e).map((x) => `${x.market}|${x.line ?? ""}|${x.outcome}`);
    assert.equal(alts.length, 3, alts.join(","));
    assert.ok(e.sources.some((s) => s.scope === "event"), "player match history linked to the event");
  });
  assert.equal(d.events[0].start, "2026-11-30T13:30:00.000Z");
  assert.equal(d.events[1].label, "Valentina Ryser vs Elena Pridankina");
  assert.equal(d.events[0].primary.evidence, "moderate");
  assert.equal(d.events[3].primary.evidence, "weak");
  assert.equal(d.uncalibrated, true);
  assert.ok(d.gaps.length >= 2 && d.gaps.some((g) => /odds collection/i.test(g)), JSON.stringify(d.gaps));
  assert.ok(d.sources.length >= 2 && d.sources.every((s) => s.scope === "report" && s.at), JSON.stringify(d.sources));
  assert.match(d.combined, /I do not give one/);
  assert.equal(d.prepared, "2026-11-30T01:25:00Z");
  assert.equal(d.problems, undefined);
});

test("primary probability is never moved from another side", () => {
  const md = "# T\n\n### 1. A One vs B Two: ESPN event tennis:espn:1, start 2026-12-01T10:00:00Z\n\n- **Primary prediction:** market *Match winner*, selection **A One**, line none, period full match.\n- **Probability:** B Two 0.55 (interval 0.4 to 0.7).\n- **Confidence:** low.\n";
  const d = parseMarkdown(md), e = d.events[0];
  assert.equal(e.primary.selection, "A One");
  assert.equal(e.primary.probability, undefined);
  assert.ok(d.problems.some((p) => /no readable probability/.test(p)));
});

test("malformed and partial reports: nothing is invented, problems are listed", () => {
  const cut = tennis.slice(0, tennis.indexOf("### 3."));
  const d = parseMarkdown(cut, [{ label: "Lisa Pigato vs Anna-Lena Friedsam" }, { label: "Valentina Ryser vs Elena Pridankina" }, { label: "Zhang Shuai vs Darya Astakhova" }, { label: "Jenny Lim vs Sarah Iliev" }]);
  assert.equal(d.events.length, 2);
  assert.ok(d.problems.some((p) => /lists 4 events; the report covers 2/.test(p)));
  const junk = parseMarkdown("random text\n\n| broken | table\n|---|\n");
  assert.equal(junk.events.length, 0);
  assert.equal(junk.problems.length, 1);
  assert.equal(parseMarkdown("").events.length, 0);
});

test("probability formats: decimal, percent, comma decimal, brackets", () => {
  assert.deepEqual(probOf("0.66 [0.56, 0.76]"), { p: 0.66, range: [0.56, 0.76] });
  assert.deepEqual(probOf("66% (56%–76%)"), { p: 0.66, range: [0.56, 0.76] });
  assert.deepEqual(probOf("74,7 %"), { p: 0.747, range: undefined });
  assert.equal(probOf("66"), undefined);
  assert.equal(eventLabel("### 2. Valentina Ryser vs Elena Pridankina: ESPN event tennis:espn:186854, start 2026-11-30T09:00:00.000Z"), "Valentina Ryser vs Elena Pridankina");
});

test("previous NHL report still parses the same (regression)", () => {
  const d = parseMarkdown(nhl);
  assert.equal(d.events.length, 4);
  assert.deepEqual(d.events[0].primary, { selection: "Boston Bruins", market: "Moneyline", probability: 0.747, range: [0.654, 0.827], confidence: "medium" });
  assert.equal(primaryPrice(d.events[0]).decimal, 1.336);
});

test("Markdown-only buildDoc keeps the tennis cards", () => {
  const d = buildDoc(tennis, []);
  assert.equal(d.events.length, 4);
  assert.equal(d.structured, false);
});

import { deadlineState, leadFor, deliverByFor } from "../src/engine/deadline.ts";
import { countdownBand } from "../src/conditions.ts";
test("V16.1 timing boundaries: green >60, yellow 31-60 or delivery risk, red locked <=30 before the START", () => {
  const NOW = Date.parse("2026-12-01T12:00:00Z"), at = (m) => new Date(NOW + m * 60_000).toISOString();
  const st = (m, n = 1) => deadlineState(at(m), n, null, NOW);
  assert.equal(st(61).band, "green"); assert.equal(st(61).locked, false);
  assert.equal(st(60).band, "yellow"); assert.equal(st(31).band, "yellow"); assert.equal(st(31).locked, false);
  assert.equal(st(30).band, "red"); assert.equal(st(30).locked, true); assert.equal(st(0).locked, true);
  // 14 events: the 45-min delivery estimate + 2-min margin would finish after a start 47 minutes away -> blocked.
  assert.equal(st(47, 14).locked, true); assert.equal(st(48, 14).locked, false);
  assert.equal(st(70, 14).deliveryRisk, true); assert.equal(st(70, 14).band, "yellow", "delivery risk turns it yellow above 60 min");
  assert.equal(st(120, 14).deliveryRisk, false);
  // Every unlocked state is payable: the escrow's per-size minimum delivery window fits (no BadDeadline).
  for (const n of [1, 5, 14]) { const m = leadFor(n, null, NOW).leadMin + 1; assert.notEqual(deliverByFor([{ start: at(m) }], NOW), null, `n=${n} at ${m} min`); }
  assert.deepEqual(countdownBand(61), { band: "green", locked: false });
  assert.deepEqual(countdownBand(30), { band: "red", locked: true });
});
test("V16.1 Track Record dates: block times are ms and are never multiplied again (no year 58877)", async () => {
  const ms = 1_796_000_000_000; // a late-2026 block time in ms, as swarm.ts blockTime returns
  const msOf = (t) => (t > 0 && t < 1e11 ? t * 1000 : t); // same rule as pages.tsx msOf
  assert.equal(new Date(msOf(ms)).getUTCFullYear(), 2026);
  assert.equal(new Date(msOf(ms / 1000)).getUTCFullYear(), 2026);
  assert.ok(new Date(ms * 1000).getUTCFullYear() > 50000, "the V16 bug reproduced: ms x 1000 lands in year 58000+");
  const src = (await import("node:fs")).readFileSync(new URL("../src/pages.tsx", import.meta.url), "utf8");
  assert.ok(!/dateFmt\(p\.at \* 1000\)/.test(src) && /dateFmt\(msOf\(p\.at\)\)/.test(src));
  assert.match(src, /export const msOf = \(t: number\) => \(t > 0 && t < 1e11 \? t \* 1000 : t\)/);
});
test("V16.1 brief: report.md stands alone and carries the JSON as a fenced block (the delivery has no report.json)", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/orders.ts", import.meta.url), "utf8");
  assert.match(src, /delivery carries report\.md only/);
  assert.match(src, /ONE fenced ```json block/);
  assert.match(src, /## Research log/);
  assert.match(src, /never describe simulated roles as independent agents/);
});
