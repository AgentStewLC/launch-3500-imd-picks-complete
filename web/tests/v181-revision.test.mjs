// V18 best-bet upgrade: the Swarm brief asks for the best bet across every market (not the winner), and the site
// recomputes implied probability and EV from the Swarm's figures, classes each event HIGH PROBABILITY / BEST VALUE /
// NO BET and ranks them. Run from web/: node --test tests/v18-bestbet.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v181-"));
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
const out = await build({ stdin: { contents: `
  import React from "react";
  const use = React.useSyncExternalStore; React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
  import { renderToStaticMarkup } from "react-dom/server.browser";
  import { createElement as h } from "react";
  import { BestBetBoard } from "./src/bestbetboard.tsx";
  import { ReportDashboard } from "./src/reportdash.tsx";
  export * as B from "./src/bestbet.ts";
  export * as D from "./src/reportdoc.ts";
  export * as O from "./src/orders.ts";
  export * as R from "./src/engine/report.ts";
  export { setLang } from "./src/i18n.ts";
  import { board } from "./src/bestbet.ts";
  export const boardHtml = (doc) => renderToStaticMarkup(h(BestBetBoard, { s: board(doc), onGo: () => {} }));
  export const dashHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { B, D, O, R, boardHtml, dashHtml } = await import(pathToFileURL(f).href);

// V18.1 revision: each reviewer finding reproduced as written, then the fixed behaviour asserted. Run from web/.
const AT = "2026-12-02T09:00:00Z";
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);
const px = (market, outcome, p, decimal, extra = {}) => ({ market, outcome, probability: p, decimal, book: "Pinnacle", at: AT, url: "https://www.pinnacle.com/en/odds", prop: false, ...extra });
const ev = (label, prices, o = {}) => ({ audit: { strict: true, gaps: [] }, n: 1, label, sides: label.split(" at "), league: "Premier League", start: o.start ?? "2026-12-03T15:00:00Z", verdict: o.verdict ?? "pick", findings: [], notes: [], prices, sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md: "", primary: o.primary });
const mk = (id, kind, label, outs, o = {}) => R.derive({ id, kind, label, line: o.line, period: o.period, settlement: "regular time", outcomes: outs, mostLikely: "", bestValue: null, confidence: o.confidence ?? "high", evidenceQuality: o.evidence ?? "strong", verdict: o.verdict ?? "pick", supporting: [o.support ?? "s"], opposing: ["o"], risks: [] });
const q = (decimal, url = "https://www.pinnacle.com/en/soccer/fulham-arsenal") => ({ decimal, book: "Pinnacle", observedAt: AT, url });
const report = (markets, primary, extra = {}) => ({ schema: "imd-picks.report/5", reportId: "r", modelVersion: "m", createdAt: AT, deliveredAt: AT, event: { id: "soccer:espn:740001", sport: "soccer", name: "Fulham at Arsenal", start: "2026-12-03T15:00:00Z", participants: [{ id: "t1", name: "Fulham" }, { id: "t2", name: "Arsenal" }] }, markets, primary, sources: [{ url: "https://example.com/statistics", fetchedAt: AT, kind: "stats" }], agents: [{ role: "reviewer", model: "m", participated: true }], timing: "pre-event", disclaimer: "d", ...extra });
const cover = (...ids) => ({ coverage: [...ids.map((m) => ({ market: m, status: "analysed" })), { market: "Both teams to score", status: "unavailable", reason: "no price", url: "https://www.pinnacle.com/en/soccer/btts" }, { market: "Asian handicap", status: "excluded", reason: "thin data", url: "https://example.com/statistics" }] });

test("1f03: the highest-scoring qualifying market leads; the Swarm primary stays as an attributed forecast", () => {
  const e = ev("Arsenal at Fulham", [px("Match winner", "Arsenal", 0.66, 1.54), px("Total goals", "Over 1.5", 0.81, 1.42)], { primary: { selection: "Arsenal", market: "Match winner", confidence: "high", evidence: "strong" } });
  const j = B.judgeEvent(e);
  assert.equal(j.best.selection, "Over 1.5"); near(j.best.ev, 0.1502, 1e-9); assert.equal(j.source, "swarm-market");
  assert.equal(j.swarmPrimary.selection, "Arsenal"); near(j.swarmPrimary.ev, 0.0164, 1e-9);
  assert.match(B.board({ events: [e] }).all[0].reason, /Stronger than the Swarm's primary/);
});

test("31996: only the newest price per bookmaker counts, inside the freshness window", () => {
  const e = ev("A at B", [px("Total goals", "Over 1.5", 0.81, 1.42, { at: "2025-12-02T09:00:00Z" }), px("Total goals", "Over 1.5", 0.81, 1.15, { at: "2026-12-02T10:00:00Z" })], { start: "2026-12-04T15:00:00Z", primary: { selection: "Over 1.5", market: "Total goals", confidence: "high" } });
  const j = B.judgeEvent(e);
  assert.equal(j.tier, "no-bet"); near(j.closest.ev, 0.81 * 1.15 - 1); assert.equal(j.quotes.stale, 1);
  // Same book, both in the window: the newer replaces the more generous older one.
  const k = B.judgeEvent(ev("A at B", [px("Total goals", "Over 1.5", 0.81, 1.42, { at: "2026-12-02T08:00:00Z" }), px("Total goals", "Over 1.5", 0.81, 1.15, { at: "2026-12-02T10:00:00Z" })], { start: "2026-12-04T15:00:00Z" }));
  assert.equal(k.tier, "no-bet"); assert.equal(k.quotes.superseded, 1);
  // A price observed after the start or after the report cutoff is not current.
  assert.equal(B.judgeEvent(ev("A at B", [px("Total goals", "Over 1.5", 0.81, 1.42, { at: "2026-12-03T16:00:00Z" })])).quotes.late, 1);
  assert.equal(B.judgeEvent(ev("A at B", [px("Total goals", "Over 1.5", 0.81, 1.42, { at: "2026-12-02T12:00:00Z" })]), { cutoff: "2026-12-02T10:00:00Z" }).tier, "no-bet");
});

test("c4b0: each market keeps its own confidence, evidence and verdict; a no-pick market is never recommended", () => {
  const r = report([
    mk("ml", "1x2", "Match result", [{ id: "h", label: "Arsenal", p: 0.66, interval: [0.6, 0.72], price: q(1.52) }, { id: "d", label: "Draw", p: 0.2, interval: [0.15, 0.25] }, { id: "a", label: "Fulham", p: 0.14, interval: [0.1, 0.18] }]),
    mk("tot", "total", "Total goals 1.5", [{ id: "o", label: "Over 1.5", p: 0.81, interval: [0.75, 0.87], price: q(1.42) }, { id: "u", label: "Under 1.5", p: 0.19, interval: [0.13, 0.25] }], { confidence: "low", evidence: "weak", verdict: "no-pick" }),
  ], { marketId: "ml", outcomeId: "h", why: "w" }, cover("ml", "tot"));
  assert.deepEqual(R.validate(r), []);
  const doc = D.buildDoc(undefined, [], { v3: { schema: r.schema, reports: [r] }, deliveredAtMs: Date.parse(AT) });
  const b = B.board(doc).all[0];
  assert.equal(b.tier, "no-bet"); assert.equal(b.best, undefined);
  const over = b.candidates.find((c) => c.selection === "Over 1.5");
  assert.equal(over.confidence, "low"); assert.equal(over.risk, "high"); assert.ok(over.blocked);
  assert.ok(boardHtml(doc).includes("Over 1.5"), "the alternative forecast stays visible");
});

test("a740: draw no bet EV sums settlement returns; missing settlement withholds the bet", () => {
  const dnb = { id: "dnb", kind: "draw no bet", label: "Draw no bet", settlement: "draw refunds", outcomes: [{ id: "h", label: "Arsenal", p: 0.5, interval: [0.44, 0.56], settle: { win: 0.5, push: 0.25, loss: 0.25 }, price: q(1.8) }, { id: "a", label: "Fulham", p: 0.25, interval: [0.2, 0.3], settle: { win: 0.25, push: 0.25, loss: 0.5 }, price: q(2.9) }], mostLikely: "", bestValue: null, confidence: "high", evidenceQuality: "strong", verdict: "pick", supporting: ["s"], opposing: ["o"], risks: [] };
  const d = R.derive(dnb);
  near(d.outcomes[0].ev, 0.5 * 0.8 + 0.25 * 0 - 0.25); near(d.outcomes[0].ev, 0.15);
  const r = report([d], { marketId: "dnb", outcomeId: "h", why: "w" }, cover("dnb"));
  assert.deepEqual(R.validate(r), []);
  assert.ok(R.validate(report([{ ...d, outcomes: d.outcomes.map((o, i) => (i ? o : { ...o, ev: 0.5 * 1.8 - 1 })) }], r.primary, cover("dnb"))).some((x) => /EV wrong/.test(x)), "the binary figure is wrong for a push market");
  const doc = D.buildDoc(undefined, [], { v3: { schema: r.schema, reports: [r] }, deliveredAtMs: Date.parse(AT) });
  const b = B.board(doc).all[0];
  assert.equal(b.best.selection, "Arsenal"); near(b.best.ev, 0.15); assert.equal(b.best.push, 0.25);
  // Same market without settle probabilities: EV withheld, no bet.
  const bare = R.derive({ ...dnb, outcomes: [{ id: "h", label: "Arsenal", p: 0.5, interval: [0.44, 0.56], price: q(1.8) }, { id: "a", label: "Fulham", p: 0.5, interval: [0.44, 0.56], price: q(1.9) }] });
  assert.equal(bare.outcomes[0].ev, undefined);
  assert.ok(R.validate(report([bare], { marketId: "dnb", outcomeId: "h", why: "w" }, cover("dnb"))).some((x) => /a pick needs a priced outcome with positive EV/.test(x)), "no pick without settlement EV");
  const r2 = report([{ ...bare, verdict: "probability-only" }], { marketId: "dnb", outcomeId: "h", why: "w" }, cover("dnb"));
  assert.deepEqual(R.validate(r2), []);
  const b2 = B.board(D.buildDoc(undefined, [], { v3: { schema: r2.schema, reports: [r2] }, deliveredAtMs: Date.parse(AT) })).all[0];
  assert.equal(b2.tier, "no-bet"); assert.equal(b2.quotes.unsettled, 2);
});

test("c185: every purchased fixture is accounted for; missing ones are NO BET with a partial-report warning", () => {
  const known = Array.from({ length: 14 }, (_, i) => ({ label: `Home ${i} at Away ${i}`, espnId: String(740001 + i), league: "Premier League", path: "soccer/eng.1", start: "2026-12-03T15:00:00Z" }));
  const r = report([mk("ml", "1x2", "Match result", [{ id: "h", label: "Arsenal", p: 0.66, interval: [0.6, 0.72], price: q(1.75) }, { id: "d", label: "Draw", p: 0.2, interval: [0.15, 0.25] }, { id: "a", label: "Fulham", p: 0.14, interval: [0.1, 0.18] }])], { marketId: "ml", outcomeId: "h", why: "w" }, cover("ml"));
  const doc = D.buildDoc(undefined, [], { v3: { schema: r.schema, reports: [r] }, known, deliveredAtMs: Date.parse(AT) });
  assert.equal(doc.events.length, 14); assert.equal(doc.purchased, 14); assert.equal(doc.delivered, 1);
  assert.match(doc.problems.join(" "), /Analysis delivered for 1 of 14 purchased events\. Still missing: /); assert.ok(!/NO BET/.test(doc.problems.join(" ")));
  const s = B.board(doc);
  assert.equal(s.all.length, 14); assert.equal(s.all.filter((b) => /No verified analysis was delivered/.test(b.reason)).length, 13);
  assert.ok(boardHtml(doc).includes("Partial report: 1 of 14"));
});

test("4fda + 89a5: Markdown period and line columns keep scoped markets apart; a line is never read as the probability", () => {
  const md = `# R\n\n## 1. Bruins at Rangers\n\n- **Primary prediction:** market *Total goals*, selection **Over 0.5**, line 0.5, period 1st period.\n- **Probability:** Over 0.5 0.70 (interval 0.62 to 0.78).\n- **Confidence:** high.\n- **Verdict:** BET\n- **Markets checked:** Total goals (analysed); Moneyline (unavailable: not offered, https://sportsbook.draftkings.com/nhl); Puck line (excluded: thin data, https://example.com/stats)\n\n| Market | Selection | Period | Line | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|---|---|\n| Total goals | Over 0.5 | 1st period | 0.5 | 70% | DraftKings | 1.30 | 2026-12-02T08:00Z | https://sportsbook.draftkings.com/a |\n| Total goals | Over 0.5 | Full game | 0.5 | 95% | DraftKings | 1.25 | 2026-12-02T08:00Z | https://sportsbook.draftkings.com/b |\n`;
  const doc = D.buildDoc(md, []);
  const e = doc.events[0];
  assert.equal(e.primary.probability, 0.7); assert.deepEqual(e.primary.range, [0.62, 0.78]);
  assert.deepEqual(e.prices.map((p) => [p.period, p.line]), [["1st period", 0.5], ["Full game", 0.5]]);
  const j = B.judgeEvent(e, { cutoff: "2026-12-02T09:00:00Z" });
  assert.equal(j.candidates.length, 2);
  assert.equal(j.best.period, "Full game"); near(j.best.ev, 0.1875); assert.equal(j.swarmPrimary.period, "1st period");
  assert.equal(B.pickLabel({ selection: "Over 1.5", market: "Total goals", line: 1.5, period: "1st period" }), "Over 1.5 · Total goals · 1st period");
});

test("0495: header, match card and ranking agree on the final decision", () => {
  const md = `# R\n\n## 1. Bruins at Rangers\n\n- **Primary prediction:** market *Total goals*, selection **Over 4.5**, line 4.5, period full game.\n- **Probability:** Over 4.5 0.60 (interval 0.55 to 0.65).\n- **Confidence:** medium.\n- **Verdict:** BET\n\n| Market | Selection | Swarm % | Book | Decimal | Observed UTC |\n|---|---|---|---|---|---|\n| Total goals | Over 4.5 | 60% | DraftKings | 1.50 | 2026-12-02T08:00:00Z |\n`;
  const html = dashHtml(D.buildDoc(md, []));
  // V19: no wagering verdict and never NO BET; the header counts BEST PICK #1 confidence and the card shows the pick.
  assert.ok(!html.includes("No wager") && !html.includes("NO BET") && !html.includes("Wagering verdict"));
  assert.ok(html.includes("BEST PICK #1") && html.includes("Over 4.5") && /MODERATE confidence/.test(html), "the BEST PICK #1 badge carries the confidence (V19.1: header tally folded into the filter chips)");
});

test("c6b0: a structured report without market coverage or quote URLs gets no ranked recommendation", () => {
  const ml = mk("ml", "1x2", "Match result", [{ id: "h", label: "Arsenal", p: 0.66, interval: [0.6, 0.72], price: { decimal: 1.75, book: "Pinnacle", observedAt: AT } }, { id: "d", label: "Draw", p: 0.2, interval: [0.15, 0.25] }, { id: "a", label: "Fulham", p: 0.14, interval: [0.1, 0.18] }]);
  const r = report([ml], { marketId: "ml", outcomeId: "h", why: "w" });
  assert.deepEqual(R.validate(r), []); assert.ok(R.auditGaps(r).length);
  const b = B.board(D.buildDoc(undefined, [], { v3: { schema: r.schema, reports: [r] }, deliveredAtMs: Date.parse(AT) })).all[0];
  assert.equal(b.tier, "no-bet"); assert.match(b.reason, /Market coverage is incomplete/);
  // Coverage recorded but the quote has no URL: still no recommendation.
  const r2 = report([ml], r.primary, cover("ml"));
  const b2 = B.board(D.buildDoc(undefined, [], { v3: { schema: r.schema, reports: [r2] }, deliveredAtMs: Date.parse(AT) })).all[0];
  assert.equal(b2.tier, "no-bet"); assert.match(b2.reasonVars.w, /no quote source URL/); assert.equal(b2.quotes.unsourced, 1);
  // Both present: recommended, with the source link.
  const r3 = report([mk("ml", "1x2", "Match result", ml.outcomes.map((o) => (o.price ? { ...o, price: q(1.75) } : o)))], r.primary, cover("ml"));
  const b3 = B.board(D.buildDoc(undefined, [], { v3: { schema: r.schema, reports: [r3] }, deliveredAtMs: Date.parse(AT) })).all[0];
  assert.equal(b3.tier, "high-probability"); assert.ok(b3.best.url);
});

test("6ac9: checkout submits two specialist stages and a reviewer stage for 1 and 14 events, within limits", () => {
  const g = (i, sport, path, name) => ({ key: `k${String(i).padStart(2, "0")}`, label: `Team A${i} at Team B${i}`, start: "2026-12-04T00:00:00Z", espnId: String(401892800 + i), league: { name, path, sport } });
  for (const n of [1, 14]) {
    const j = O.jobBody(Array.from({ length: n }, (_, i) => g(i, i % 2 ? "Hockey" : "Football", i % 2 ? "hockey/nhl" : "soccer/eng.1", i % 2 ? "NHL" : "Premier League")));
    const b = JSON.parse(j.body);
    assert.equal(j.fits, true); assert.equal(b.steps.length, 3); assert.equal(O.validatePayload(j.body, n), null);
    assert.match(b.steps[0].objective, /stats specialist/); assert.match(b.steps[1].objective, /markets specialist/); assert.match(b.steps[2].objective, /risk reviewer/);
  }
});
