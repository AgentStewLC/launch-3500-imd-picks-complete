// V15.1 report reader. Run from web/: node --test tests/reportdoc.test.mjs (Node 22.6+ strips the TypeScript types).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseMarkdown, buildDoc, primaryPrice, alternatives, american, verdictOf } from "../src/reportdoc.ts";
const real = readFileSync(new URL("./fixtures/real-nhl-4.report.md", import.meta.url), "utf8");
const fx = readFileSync(new URL("./fixtures/report-14.fixture.md", import.meta.url), "utf8");

test("real report fixture is the delivered artifact (hash from the on-chain manifest)", () => {
  assert.equal(createHash("sha256").update(readFileSync(new URL("./fixtures/real-nhl-4.report.md", import.meta.url))).digest("hex"), "ce596c4e5d8c86d95b5e0141489c9a5470b86726bfb78c37baeca0ade159943d");
});
test("real Markdown-only report: four events with primary forecast, verdict and price copied verbatim", () => {
  const d = parseMarkdown(real);
  assert.equal(d.title, "IMD PICKS · Four NHL games");
  assert.equal(d.events.length, 4);
  const [a, b, c, e] = d.events;
  assert.deepEqual(a.primary, { selection: "Boston Bruins", market: "Moneyline", probability: 0.747, range: [0.654, 0.827], confidence: "medium" });
  assert.equal(a.verdict, "no-pick"); assert.equal(b.verdict, "no-pick"); assert.equal(c.verdict, "lean"); assert.equal(e.verdict, "lean");
  assert.equal(b.primary.selection, "Under 6.5"); assert.equal(e.primary.selection, "Montreal Canadiens +1.5");
  assert.equal(a.espnId, "401892824"); assert.equal(a.start, "2026-11-29T22:00:00Z");
  const p = primaryPrice(a); assert.equal(p.book, "DraftKings"); assert.equal(p.decimal, 1.336); assert.equal(p.ev, -0.002);
  assert.equal(a.prices.filter((x) => x.prop).length, 104);
  assert.ok(a.sources.length > 10 && a.sources.every((s) => /^https:\/\//.test(s.url)));
  assert.equal(a.findings.length, 3);
  assert.ok(a.topics.injuries.some((s) => /Pastrnak is out/.test(s)));
  assert.match(d.tail, /^### NHL schedule/);
  assert.match(d.disclaimer, /No outcome or return is guaranteed/);
});
test("every extracted sentence and number exists in the source text", () => {
  const plain = real.replace(/\*\*/g, "");
  for (const e of parseMarkdown(real).events) {
    for (const s of [...e.findings, ...e.topics.injuries, ...e.topics.momentum, ...e.topics.risks]) assert.ok(plain.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").includes(s.slice(0, 60)), s.slice(0, 60));
    for (const x of e.prices) assert.ok(real.includes(x.outcome));
  }
});
test("14-event fixture: all events, every verdict kind, insufficient evidence has no invented forecast", () => {
  const d = parseMarkdown(fx);
  assert.equal(d.events.length, 14);
  assert.deepEqual([...new Set(d.events.map((e) => e.verdict))].sort(), ["insufficient", "lean", "no-pick", "pick"]);
  const ins = d.events[12]; assert.equal(ins.verdict, "insufficient"); assert.equal(ins.primary, undefined); assert.equal(ins.prices.length, 0);
  assert.equal(d.events[4].league, "UFC"); assert.equal(d.events[9].league, "IPL");
  assert.ok(alternatives(d.events[0]).every((p) => p.outcome !== d.events[0].primary.selection || p.prop));
});
test("structured games without Markdown still render; nothing missing is filled in", () => {
  const d = buildDoc(undefined, [{ label: "A vs B", league: "UFC", verdict: "no-pick", likelyWinner: "A", winnerProbability: 0.6 }, { label: "C at D", pick: { market: "moneyline", selection: "D" }, probability: 0.58, verdict: "pick" }]);
  assert.equal(d.events.length, 2);
  assert.equal(d.events[0].verdict, "no-pick"); assert.equal(d.events[0].primary.selection, "A"); assert.equal(d.events[0].primary.probability, 0.6);
  assert.equal(d.events[1].verdict, "pick"); assert.equal(d.events[1].prices.length, 0); assert.equal(primaryPrice(d.events[1]), undefined);
});
test("helpers", () => {
  assert.equal(american(1.336), "-298"); assert.equal(american(2.5), "+150"); assert.equal(american(undefined), undefined);
  assert.equal(verdictOf("No pick"), "no-pick"); assert.equal(verdictOf("Lean only"), "lean"); assert.equal(verdictOf("Bet"), "pick"); assert.equal(verdictOf("Insufficient evidence"), "insufficient");
});
