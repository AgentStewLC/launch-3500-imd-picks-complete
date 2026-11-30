// V15.1 revision: one test per reviewer finding on the report reader. Run from web/: node --test tests/revision-v15-1.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMarkdown, buildDoc, primaryPrice, alternatives, verdictOf, decText, sameEvent } from "../src/reportdoc.ts";
const real = readFileSync(new URL("./fixtures/real-nhl-4.report.md", import.meta.url), "utf8");

test("primary price only from the same market, line and selection (33ee699c)", () => {
  const e = { n: 1, label: "Vancouver Canucks at Boston Bruins", sides: [], verdict: "no-pick", findings: [], notes: [], sources: [], md: "", topics: { injuries: [], momentum: [], risks: [], support: [], against: [] },
    primary: { selection: "Boston Bruins", market: "Moneyline", probability: 0.59 },
    prices: [{ market: "To win in regulation", outcome: "Boston Bruins", probability: 0.45, book: "DraftKings", decimal: 2.5, prop: false }] };
  assert.equal(primaryPrice(e), undefined);
  e.prices.push({ market: "Total 6.5", outcome: "Under 6.5", probability: 0.5, book: "DraftKings", decimal: 1.9, prop: false });
  e.primary = { selection: "Under 6.5", market: "Total 5.5" }; assert.equal(primaryPrice(e), undefined);
  e.primary = { selection: "Under 6.5", market: "Total 6.5" }; assert.equal(primaryPrice(e).decimal, 1.9);
  e.prices.push({ market: "Moneyline", outcome: "Boston Bruins", probability: 0.59, book: "DraftKings", decimal: 1.7, prop: false });
  e.primary = { selection: "Boston Bruins", market: "Moneyline" }; assert.equal(primaryPrice(e).decimal, 1.7);
  assert.ok(alternatives(e).some((p) => p.market === "To win in regulation"));
  const d = parseMarkdown(real);
  assert.deepEqual(d.events.map((x) => primaryPrice(x)?.decimal), [1.336, 1.741, 1.488, 1.435]);
  assert.equal(primaryPrice(d.events[3]).market, "Puck line");
});
test("negated verdicts are never a pick (6c936f5e)", () => {
  for (const v of ["Not recommended", "Not recommended.", "No pick", "No bet", "Do not bet", "Pass", "Probability only", "Pas de pari", "Sin apuesta"]) assert.equal(verdictOf(v), "no-pick", v);
  for (const v of ["Recommended", "Pick", "Bet", "Wager supported"]) assert.equal(verdictOf(v), "pick", v);
  assert.equal(verdictOf("Lean only"), "lean");
  for (const v of ["Highly recommend checking", "Maybe", "Recommendation pending"]) assert.equal(verdictOf(v), "unknown", v);
  const d = parseMarkdown("# R\n\n## 1. Vancouver Canucks at Boston Bruins\n\n**Primary forecast** — Boston Bruins (Moneyline), **74.7%**, medium confidence. **Not recommended.** Prices are close to fair.\n");
  assert.equal(d.events[0].verdict, "no-pick"); assert.equal(d.events[0].explanation, "Prices are close to fair.");
});
test("unnumbered and single-event historical Markdown become cards; fenced JSON is not prose (23b162e9)", () => {
  const md = "# IMD PICKS · Boston vs Vancouver\n\n## Vancouver Canucks at Boston Bruins\n\n**Primary forecast** — Boston Bruins (Moneyline), **74.7%**, medium confidence. **No pick.** Prices are close to fair.\n\n```json\n{\"researchNotes\":\"match context\"}\n```\n";
  const d = parseMarkdown(md);
  assert.equal(d.events.length, 1); assert.equal(d.events[0].primary.probability, 0.747); assert.equal(d.events[0].verdict, "no-pick");
  assert.ok(!JSON.stringify(d.events[0].notes).includes("researchNotes")); assert.ok(!JSON.stringify(d.events[0].findings).includes("researchNotes"));
  const known = [{ label: "Vancouver Canucks at Boston Bruins", espnId: "401892824", league: "NHL" }];
  const k = parseMarkdown("# Old report\n\n## Canucks vs Bruins\n\nBoston look stronger.\n\n## Method\n\nModel notes.", known);
  assert.equal(k.events.length, 1); assert.equal(k.events[0].espnId, "401892824"); assert.equal(k.events[0].league, "NHL");
  const one = parseMarkdown("# IMD PICKS · Boston vs Vancouver\n\n**Primary forecast** — Boston Bruins (Moneyline), **74.7%**, medium confidence. **No pick.** Close to fair.\n", known);
  assert.equal(one.events.length, 1); assert.equal(one.events[0].label, "Vancouver Canucks at Boston Bruins");
  assert.equal(parseMarkdown("# Notes\n\n## Method\n\nText only.").events.length, 0);
});
test("French verified Markdown: localized forecast heading, verbatim explanation, matched to the structured event (9e9f9c4e)", () => {
  const md = "# Rapport\n\n## 1. [NHL] Montréal Canadiens vs Ottawa Senators\n\n**Prévision principale** — Canadiens de Montréal (Vainqueur), **60 %**, confiance moyenne. **Pas de pari.** Les gardiens restent incertains.\n";
  const d = buildDoc(md, [{ label: "Ottawa Senators at Montreal Canadiens", espnId: "1", pick: { market: "Moneyline", selection: "Montreal Canadiens" }, probability: 0.6 }]);
  const e = d.events[0];
  assert.deepEqual(e.primary, { selection: "Canadiens de Montréal", market: "Vainqueur", probability: 0.6, range: undefined, confidence: "medium" });
  assert.equal(e.verdict, "no-pick"); assert.equal(e.explanation, "Les gardiens restent incertains."); assert.equal(e.league, "NHL");
  assert.ok(sameEvent("Montréal Canadiens vs Ottawa Senators", "Ottawa Senators at Montreal Canadiens"));
});
test("schema 3 is projected directly: designated outcome, interval, confidence, price, lean verdict, sources (11c1ab92)", () => {
  const v3 = { schema: "imd-picks.report/3", reports: [{ schema: "imd-picks.report/3", reportId: "r", modelVersion: "m", createdAt: "2026-11-29T10:00:00Z",
    event: { id: "espn:401", sport: "NHL", name: "Vancouver Canucks at Boston Bruins", start: "2026-11-29T22:00:00Z", participants: [{ id: "a", name: "Vancouver Canucks" }, { id: "h", name: "Boston Bruins" }] },
    markets: [{ id: "ml", kind: "moneyline", label: "Moneyline", settlement: "incl. OT", mostLikely: "bos", bestValue: "bos", confidence: "medium", evidenceQuality: "moderate", verdict: "lean",
      supporting: ["Boston controls territory."], opposing: ["Vancouver goalie is hot."], risks: ["Lineup unconfirmed."],
      outcomes: [{ id: "bos", label: "Boston Bruins", p: 0.63, interval: [0.53, 0.73], price: { decimal: 1.8, book: "DraftKings", observedAt: "2026-11-29T09:00:00Z" }, breakEven: 0.5556, ev: 0.134 },
        { id: "van", label: "Vancouver Canucks", p: 0.37, interval: [0.27, 0.47] }] }],
    sources: [{ url: "https://example.org/nhl", fetchedAt: "2026-11-29T09:01:00Z", kind: "odds" }], agents: [{ role: "research", model: "m", participated: true }], timing: "pre-event", disclaimer: "x" }] };
  // V16.1.1: validated before projection (its outcomes are re-derived the way validate() recomputes them).
  v3.reports[0].markets[0].outcomes[0] = { ...v3.reports[0].markets[0].outcomes[0], breakEven: 1 / 1.8, ev: 0.63 * 1.8 - 1 };
  const e = buildDoc(undefined, [], { v3 }).events[0];
  assert.deepEqual(e.primary, { selection: "Boston Bruins", market: "Moneyline", line: undefined, unit: undefined, period: undefined, settlement: "incl. OT", key: "ml/bos", probability: 0.63, range: [0.53, 0.73], confidence: "medium", kind: "moneyline", evidence: "moderate" });
  assert.equal(e.verdict, "lean");
  const p = primaryPrice(e); assert.equal(p.decimal, 1.8); assert.equal(p.book, "DraftKings"); assert.equal(p.at, "2026-11-29T09:00:00Z");
  assert.equal(e.sources[0].url, "https://example.org/nhl"); assert.equal(e.sources[0].at, "2026-11-29T09:01:00Z");
  assert.deepEqual(e.topics.support, ["Boston controls territory."]); assert.ok(e.topics.risks.includes("Lineup unconfirmed."));
  assert.equal(e.espnId, "401"); assert.deepEqual(e.sides, ["Vancouver Canucks", "Boston Bruins"]);
});
test("decimal odds keep the delivered precision (20e79ebe)", () => {
  assert.equal(decText(1.336), "1.336"); assert.equal(decText(2.5), "2.50"); assert.equal(decText(2.14), "2.14");
});
