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
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v18-"));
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

const AT = "2026-12-02T09:00:00Z";
const price = (market, outcome, p, decimal, extra = {}) => ({ market, outcome, probability: p, decimal, book: "Pinnacle", at: AT, url: "https://www.pinnacle.com/en/odds", prop: false, ...extra });
const ev = (n, label, prices, o = {}) => ({ audit: { strict: true, gaps: [] }, n, label, sides: label.split(" vs "), league: o.league ?? "Premier League", verdict: o.verdict ?? "pick", findings: [], notes: o.notes ?? [], prices, sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md: "", primary: o.primary, explanation: o.explanation, tier: o.tier });
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);

test("implied probability, EV and edge are recomputed from the Swarm's p and the observed decimal price", () => {
  const [c] = B.candidatesOf(ev(1, "A vs B", [price("Total goals Over 1.5", "Over 1.5", 0.8, 1.4, { ev: 0.5 /* stated wrong on purpose */ })]));
  near(c.implied, 1 / 1.4); near(c.ev, 0.8 * 1.4 - 1); near(c.edge, 0.8 - 1 / 1.4);
  assert.equal(c.tier, "high-probability");
});

test("a likely winner at a short price is not a bet; the over 1.5 goals with positive EV is chosen instead", () => {
  const e = ev(1, "Arsenal vs Fulham", [
    price("Match winner", "Arsenal", 0.7, 1.33), price("Match winner", "Draw", 0.18, 5.5), price("Match winner", "Fulham", 0.12, 9.0),
    price("Total goals Over/Under 1.5", "Over 1.5", 0.82, 1.3), price("Total goals Over/Under 1.5", "Under 1.5", 0.18, 3.6),
  ], { primary: { selection: "Arsenal", market: "Match winner", probability: 0.7, confidence: "high" } });
  const j = B.judgeEvent(e);
  const arsenal = j.candidates.find((c) => c.selection === "Arsenal");
  assert.ok(arsenal.ev < 0, "70% at 1.33 is negative EV");
  assert.equal(j.best.selection, "Over 1.5");
  assert.equal(j.tier, "high-probability");
  assert.equal(j.source, "swarm-market");
  assert.equal(j.best.winnerMarket, false);
  assert.equal(j.markets.length, 2);
});

test("the Swarm's primary is the recommendation when it is also the strongest qualifying market", () => {
  const e = ev(1, "Lakers vs Suns", [price("Point spread", "Lakers -3.5", 0.6, 1.95), price("Total points", "Over 224.5", 0.68, 1.6)],
    { primary: { selection: "Lakers -3.5", market: "Point spread", probability: 0.6, confidence: "medium", range: [0.54, 0.66] } });
  const j = B.judgeEvent(e);
  assert.equal(j.best.selection, "Lakers -3.5"); assert.equal(j.source, "swarm-primary"); assert.equal(j.tier, "best-value");
});

test("NO BET: Swarm verdict, insufficient evidence, lean, no prices, negative EV, high risk, thin edge", () => {
  const good = [price("Sets handicap", "Sinner -1.5", 0.66, 1.62)];
  const P = { selection: "Sinner -1.5", market: "Sets handicap", confidence: "high" };
  for (const v of ["no-pick", "insufficient", "lean"]) { const j = B.judgeEvent(ev(1, "Sinner vs Ruud", good, { verdict: v, primary: P })); assert.equal(j.tier, "no-bet", v); assert.equal(j.best, undefined); assert.ok(j.closest); }
  assert.equal(B.judgeEvent(ev(1, "X vs Y", good, { tier: "no-bet", primary: P })).tier, "no-bet");
  assert.match(B.judgeEvent(ev(1, "X vs Y", [{ market: "Winner", outcome: "X", probability: 0.6, prop: false }])).reason, /No market in the report has both/);
  assert.match(B.judgeEvent(ev(1, "X vs Y", [price("Winner", "X", 0.5, 1.8)], { primary: P })).reason, /zero or negative/);
  assert.match(B.judgeEvent(ev(1, "X vs Y", [price("Winner", "X", 0.66, 1.62)], { primary: { selection: "X", market: "Winner", confidence: "low" } })).reason, /high risk/);
  const thin = B.judgeEvent(ev(1, "X vs Y", [price("Winner", "X", 0.55, 1.85)], { primary: { ...P, confidence: "high" } }));
  assert.equal(thin.tier, "no-bet"); assert.match(thin.reason, /clears the thresholds/);
  // A price without bookmaker or observation time cannot be recommended.
  assert.equal(B.candidatesOf(ev(1, "X vs Y", [price("Winner", "X", 0.7, 1.7, { at: undefined })])).length, 0);
  assert.equal(B.candidatesOf(ev(1, "X vs Y", [price("Winner", "X", 0.7, 1.7, { book: undefined })])).length, 0);
});

test("risk classes follow probability, interval width, confidence and evidence", () => {
  assert.equal(B.riskOf(0.7, [0.65, 0.75], "high").risk, "low");
  assert.equal(B.riskOf(0.55, [0.5, 0.6], "high").risk, "moderate");
  assert.equal(B.riskOf(0.7, [0.5, 0.85], "high").risk, "high");
  assert.equal(B.riskOf(0.7, undefined, "low").risk, "high");
  assert.equal(B.riskOf(0.7, undefined, "high", "weak").risk, "high");
  assert.equal(B.riskOf(0.35, undefined, "high").risk, "high");
});

test("14-event report: every event judged once, bets ranked strongest first, NO BET last, winners not preferred", () => {
  const sports = ["NHL", "NBA", "UFC", "ATP", "Premier League", "NFL", "MLB"];
  const events = Array.from({ length: 14 }, (_, i) => {
    const p = 0.45 + (i % 7) * 0.05, d = (1 / p) * (1 + (i % 3 === 0 ? -0.05 : 0.04 + (i % 4) * 0.02));
    const mk = i % 2 ? "Total Over 5.5" : "Moneyline";
    return ev(i + 1, `Home ${i} vs Away ${i}`, [price(mk, i % 2 ? "Over 5.5" : `Home ${i}`, p, Number(d.toFixed(2)))], { league: sports[i % 7], primary: { selection: i % 2 ? "Over 5.5" : `Home ${i}`, market: mk, confidence: "medium", range: [p - 0.05, p + 0.05] }, verdict: i === 13 ? "no-pick" : "pick" });
  });
  const s = B.board({ events });
  assert.equal(s.all.length, 14);
  assert.equal(new Set(s.all.map((b) => b.e.n)).size, 14);
  assert.equal(s.high + s.value + s.none, 14);
  assert.deepEqual(s.bets.map((b) => b.rank), s.bets.map((_, i) => i + 1));
  for (let i = 1; i < s.bets.length; i++) assert.ok(s.bets[i - 1].best.strength >= s.bets[i].best.strength);
  assert.ok(s.all.slice(s.bets.length).every((b) => b.tier === "no-bet"));
  assert.ok(s.all.find((b) => b.e.n === 14).tier === "no-bet");
  assert.ok(s.bets.length > 0 && s.none > 0);
  const html = boardHtml({ events });
  for (const k of ["Best bets ranked", "HIGH PROBABILITY", "BEST VALUE", "NO BET", "Expected value", "Implied", "Observed", "Pinnacle", "Important warnings", "Why this is the best opportunity"]) assert.ok(html.includes(k), k);
  assert.ok(!/guaranteed win|sure thing|risk-free/i.test(html));
});

test("structured report.json (schema 5) flows into candidates, with the Swarm-stated tier read from primary.tier", () => {
  const mkt = (id, kind, label, outs, verdict = "pick") => {
    const evs = outs.map((o) => (o.price ? o.p * o.price.decimal - 1 : -Infinity));
    const best = Math.max(...evs);
    return { id, kind, label, settlement: "90 minutes plus stoppage time", outcomes: outs, mostLikely: [...outs].sort((a, b) => b.p - a.p)[0].id, bestValue: best > 0 ? outs[evs.indexOf(best)].id : null, confidence: "medium", evidenceQuality: "moderate", verdict, supporting: ["s"], opposing: ["o"], risks: ["r"] };
  };
  const pr = (decimal) => ({ decimal, book: "bet365", observedAt: AT, url: "https://www.bet365.com/fulham-arsenal" });
  const rep = {
    coverage: [{ market: "ml", status: "analysed" }, { market: "o15", status: "analysed" }, { market: "Both teams to score", status: "unavailable", reason: "no observed price", url: "https://www.pinnacle.com/en/soccer/btts" }],
    schema: "imd-picks.report/5", reportId: "r1", modelVersion: "m", createdAt: AT, deliveredAt: AT,
    event: { id: "soccer:espn:740001", sport: "soccer", name: "Fulham at Arsenal", start: "2026-12-05T15:00:00Z", participants: [{ id: "soccer:espn:t1", name: "Fulham" }, { id: "soccer:espn:t2", name: "Arsenal" }] },
    markets: [
      mkt("ml", "1x2", "Match result", [{ id: "home", label: "Arsenal", p: 0.68, interval: [0.62, 0.74], price: pr(1.36) }, { id: "draw", label: "Draw", p: 0.2, interval: [0.15, 0.25], price: pr(5.2) }, { id: "away", label: "Fulham", p: 0.12, interval: [0.08, 0.16], price: pr(8.5) }], "probability-only"),
      mkt("o15", "total", "Total goals 1.5", [{ id: "over", label: "Over 1.5", p: 0.81, interval: [0.76, 0.86], price: pr(1.33) }, { id: "under", label: "Under 1.5", p: 0.19, interval: [0.14, 0.24], price: pr(3.4) }]),
    ].map((m) => R.derive(m)),
    primary: { marketId: "o15", outcomeId: "over", tier: "high-probability", why: "Both sides average over 2.8 goals." },
    sources: [{ url: "https://example.org/stats", fetchedAt: AT, kind: "stats" }], agents: [{ role: "statistics", model: "m", participated: true }], timing: "pre-event", disclaimer: "Research, not advice.",
  };
  const doc = D.buildDoc(undefined, [], { v3: { schema: "imd-picks.report/5", reports: [rep] }, deliveredAtMs: Date.parse(AT) });
  assert.deepEqual(doc.problems ?? [], []);
  const e = doc.events[0];
  assert.equal(e.tier, "high-probability");
  const j = B.judgeEvent(e, { cutoff: doc.cutoff });
  assert.equal(j.best.selection, "Over 1.5"); assert.equal(j.source, "swarm-primary"); assert.equal(j.tier, "high-probability");
  assert.equal(j.conflict, undefined);
  assert.equal(j.markets.length, 2); assert.equal(j.candidates.length, 5);
  near(j.best.ev, 0.81 * 1.33 - 1);
  const html = dashHtml(doc);
  assert.ok(html.includes("Swarm picks") && html.includes("BEST PICK #1") && html.includes("Over 1.5") && html.includes("bet365"));
});

test("Markdown-only report: the Tier line and the market table with an Observed column are read", () => {
  const md = `# Report\n\n## 1. Bruins at Rangers\n\n- **Primary prediction:** market *Total goals*, selection **Over 4.5**, line 4.5, period full game incl. OT.\n- **Tier:** BEST VALUE\n- **Probability:** Over 4.5 0.62 (interval 0.55 to 0.69).\n- **Confidence:** medium.\n- **Verdict:** BET\n- **Markets checked:** Total goals (analysed); Moneyline (analysed); Puck line (unavailable: not offered, https://sportsbook.draftkings.com/nhl)\n\n| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source | Implied | EV |\n|---|---|---|---|---|---|---|---|---|\n| Total goals | Over 4.5 | 62% | DraftKings | 1.80 | 2026-12-02T08:00Z | https://sportsbook.draftkings.com/a | 55.6% | +11.6% |\n| Moneyline | Rangers | 58% | DraftKings | 1.66 | 2026-12-02T08:00Z | https://sportsbook.draftkings.com/b | 60.2% | -3.7% |\n`;
  const doc = D.buildDoc(md, []);
  const e = doc.events[0];
  assert.equal(e.tier, "best-value");
  assert.equal(e.prices.length, 2); assert.equal(e.prices[0].at, "2026-12-02T08:00Z");
  const j = B.judgeEvent(e);
  assert.equal(j.best.selection, "Over 4.5"); assert.equal(j.tier, "best-value");
  near(j.best.ev, 0.62 * 1.8 - 1);
});

test("brief 7.3.0 (V19) asks for BEST PICK #1 across all markets, tiers, EV and honest agent reporting, within limits", () => {
  const SP = [["Hockey", "hockey/nhl", "NHL"], ["Football", "soccer/eng.1", "Premier League"], ["Tennis", "tennis/atp", "ATP"], ["MMA", "mma/ufc", "UFC"], ["Basketball", "basketball/nba", "NBA"], ["Volleyball", "volleyball/fivb", "Volleyball"], ["Baseball", "baseball/mlb", "MLB"]];
  const slip = (n, long = false) => Array.from({ length: n }, (_, i) => { const [sport, path, name] = SP[i % SP.length]; return { key: `k${String(i).padStart(2, "0")}`, label: long ? `Wolverhampton Wanderers Football Club ${i} at Brighton and Hove Albion Football Club ${i}` : `Team Alpha ${i} at Team Bravo ${i}`, start: "2026-12-04T00:00:00Z", espnId: String(401892800 + i), league: { name, path, sport } }; });
  for (const n of [1, 14]) for (const lang of ["en", "hi"]) {
    const j = O.jobBody(slip(n), "", "", lang);
    assert.equal(j.fits, true); assert.ok(j.limits.chars <= O.PAYLOAD_MAX);
    const b = JSON.parse(j.body); const all = b.objective + "\n" + b.steps.map((x) => x.objective).join("\n");
    for (const s of ["BEST PICK #1", "Alternative #2 and #3", "not just the winner", "never default to the winner", "double chance", "draw no bet", "handicap", "BTTS", "sets/games", "rounds/duration", "player props", "implied 1/odds", "EV=p*odds-1", "HIGH PROBABILITY", "BEST VALUE", "NO BET", "risk reviewer", "never claim an agent that did not run", "Never fabricate information", "Never guarantee outcomes or profits", "**Tier**", "Observed UTC", "tier:\"high-probability\"|\"best-value\"|\"best-available\"", "Never answer NO BET", "confidence HIGH/MODERATE/LOW", "imd-picks-brief/7.3.0"])
      assert.ok(all.includes(s), `${n}/${lang}: ${s}`);
    assert.ok(!all.includes("one seat"));
  }
  const long = O.jobBody(slip(14, true), "", "", "hi");
  assert.equal(long.fits, true, "very long names still fit (level 2)"); assert.equal(long.level, 2);
});

test("dist/ is built from the V18 source", { skip: !existsSync(join(here, "../../dist/assets")) }, () => {
  const js = readdirSync(join(here, "../../dist/assets")).filter((x) => x.endsWith(".js")).map((x) => readFileSync(join(here, "../../dist/assets", x), "utf8")).join("\n");
  assert.deepEqual([...new Set(js.match(/imd-picks-brief\/[0-9.]+/g))], ["imd-picks-brief/7.3.0"]);
  for (const s of ["Swarm picks", "BEST PICK #1", "HIGH confidence", "Why the Swarm selected this pick"]) assert.ok(js.includes(s), s);
});
