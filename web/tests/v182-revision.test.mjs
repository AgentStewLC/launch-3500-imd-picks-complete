// V18.2 revision: each reviewer finding on V18.1 reproduced as written, then the fixed behaviour asserted.
// Run from web/: node --test tests/v182-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v182-"));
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
  export * as P from "./src/reportpdf.ts";
  export * as K from "./src/toppicks.ts";
  export { setLang } from "./src/i18n.ts";
  import { board } from "./src/bestbet.ts";
  export const boardHtml = (doc) => renderToStaticMarkup(h(BestBetBoard, { s: board(doc), onGo: () => {} }));
  export const dashHtml = (doc) => renderToStaticMarkup(h(ReportDashboard, { doc }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic", loader: { ".woff2": "empty", ".css": "empty" } });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const { B, D, O, R, P, K, boardHtml, dashHtml } = await import(pathToFileURL(f).href);


const AT = "2026-12-02T09:00:00Z", START = "2026-12-04T15:00:00Z", DELIV = Date.parse("2026-12-02T10:00:00Z");
const URL1 = "https://www.pinnacle.com/en/soccer/fulham-arsenal";
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);
const mk = (id, kind, label, outs, o = {}) => R.derive({ id, kind, label, line: o.line, period: o.period, settlement: "regular time", outcomes: outs, mostLikely: "", bestValue: null, confidence: o.confidence ?? "high", evidenceQuality: o.evidence ?? "strong", verdict: o.verdict ?? "pick", supporting: ["s"], opposing: ["o"], risks: [] });
const report = (markets, primary, extra = {}) => ({ schema: "imd-picks.report/5", reportId: "r", modelVersion: "m", createdAt: AT, deliveredAt: AT, event: { id: "soccer:espn:740001", sport: "soccer", name: "Fulham at Arsenal", start: START, participants: [{ id: "t1", name: "Fulham" }, { id: "t2", name: "Arsenal" }] }, markets, primary, sources: [{ url: "https://example.com/statistics", fetchedAt: AT, kind: "stats" }], agents: [{ role: "reviewer", model: "m", participated: true }], timing: "pre-event", disclaimer: "d", ...extra });
// Passing coverage: the analysed markets plus two other families, each linked to its evidence.
const cover = (...ids) => ({ coverage: [...ids.map((m) => ({ market: m, status: "analysed" })), { market: "Both teams to score", status: "unavailable", reason: "no book offered it", url: "https://www.pinnacle.com/en/soccer/fulham-arsenal/btts" }, { market: "Asian handicap", status: "excluded", reason: "thin data", url: "https://example.com/statistics" }] });
const docOf = (r) => D.buildDoc(undefined, [], { v3: { schema: r.schema, reports: [r] }, deliveredAtMs: DELIV });
const ml = (price, prices) => mk("ml", "1x2", "Match result", [{ id: "h", label: "Arsenal", p: 0.66, interval: [0.6, 0.72], price, ...(prices ? { prices } : {}) }, { id: "d", label: "Draw", p: 0.2, interval: [0.15, 0.25] }, { id: "a", label: "Fulham", p: 0.14, interval: [0.1, 0.18] }]);
const MC = "- **Markets checked:** Total goals (analysed); Match result (analysed); Both teams to score (unavailable: no book offered it, https://www.pinnacle.com/btts); Asian handicap (excluded: thin data, https://example.com/stats)\n";
const mdEvent = (primary, table, o = {}) => `# R\n\n## 1. ${o.label ?? "Fulham at Arsenal"}\n\n- **Primary prediction:** ${primary}\n- **Confidence:** high.\n- **Evidence quality:** strong.\n- **Verdict:** ${o.verdict ?? "BET"}\n${o.mc ?? MC}\n${table}\n`;

test("b2d3: an unsourced higher price never displaces a sourced one; nothing after the confirmed delivery counts", () => {
  const r = report([ml({ decimal: 1.9, book: "DraftKings", observedAt: AT }, [{ decimal: 1.75, book: "Pinnacle", observedAt: AT, url: URL1 }])], { marketId: "ml", outcomeId: "h", why: "w" }, cover("ml"));
  assert.deepEqual(R.validate(r), []);
  const b = B.board(docOf(r)).all[0];
  assert.equal(b.best?.book, "Pinnacle"); assert.equal(b.best.decimal, 1.75); near(b.best.ev, 0.155); assert.equal(b.quotes.unsourced, 1);
  const late = report([ml({ decimal: 1.75, book: "Pinnacle", observedAt: "2026-12-02T10:04:00Z", url: URL1 })], { marketId: "ml", outcomeId: "h", why: "w" }, { ...cover("ml"), deliveredAt: "2026-12-02T10:04:00Z" });
  const b2 = B.judgeEvent(docOf(late).events[0], { cutoff: "2026-12-02T10:00:00Z" });
  assert.equal(b2.tier, "no-bet"); assert.equal(b2.quotes.late, 1);
  // Exactly at the cutoff still counts.
  const ok = B.judgeEvent(docOf(r).events[0], { cutoff: AT });
  assert.equal(ok.best?.book, "Pinnacle");
});

test("9f8f: Markdown draw no bet withholds EV without a settlement split; with one the settlement formula is used", () => {
  const head = "| Market | Selection | Period | Line | Settlement | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|---|---|---|\n";
  const md = mdEvent("market *Draw no bet*, selection **Arsenal**, period full game.", head + `| Draw no bet | Arsenal | Full game | — | Draw refunds stake | 55% | Pinnacle | 2.00 | 2026-12-02T09:00:00Z | ${URL1} |`);
  const doc = D.buildDoc(md, [], { deliveredAtMs: DELIV });
  doc.events[0].start = START;
  const b = B.board(doc).all[0];
  assert.equal(b.tier, "no-bet"); assert.equal(b.best, undefined); assert.equal(b.quotes.unsettled, 1);
  assert.equal(doc.events[0].prices[0].ev, undefined, "the binary +10% is not shown");
  // With the split: EV = 0.55 × 1 + 0.25 × 0 − 0.20 = +35%.
  const md2 = mdEvent("market *Draw no bet*, selection **Arsenal**, period full game.", head.replace("| Source |", "| Source | Settle split |").replace("|---|\n", "|---|---|\n") + `| Draw no bet | Arsenal | Full game | — | Draw refunds stake | 55% | Pinnacle | 2.00 | 2026-12-02T09:00:00Z | ${URL1} | win 55% push 25% loss 20% |`);
  const d2 = D.buildDoc(md2, [], { deliveredAtMs: DELIV }); d2.events[0].start = START;
  const b2 = B.board(d2).all[0];
  near(b2.candidates[0].ev, 0.35); assert.equal(b2.quotes.unsettled, 0);
  // The brief states the settlement formula.
  assert.match(O.BRIEF_TEMPLATE, /EV=win\*\(odds-1\)\+halfWin\*\(odds-1\)\/2-halfLoss\/2-loss/);
});

test("3bcd: two purchased meetings of the same teams are two purchases", () => {
  const known = Array.from({ length: 14 }, (_, i) => ({ label: i < 2 ? "Fulham at Arsenal" : `Home ${i} at Away ${i}`, espnId: String(740001 + i), league: "Premier League", path: "soccer/eng.1", start: i === 1 ? "2026-12-06T15:00:00Z" : START }));
  const r = report([ml({ decimal: 1.75, book: "Pinnacle", observedAt: AT, url: URL1 })], { marketId: "ml", outcomeId: "h", why: "w" }, cover("ml"));
  const doc = D.buildDoc(undefined, [], { v3: { schema: r.schema, reports: [r] }, known, deliveredAtMs: DELIV });
  assert.equal(doc.purchased, 14); assert.equal(doc.events.length, 14); assert.equal(doc.delivered, 1);
  assert.match(doc.problems.join(" "), /Analysis delivered for 1 of 14 purchased events\. Still missing: /); assert.ok(!/NO BET/.test(doc.problems.join(" ")));
  const second = doc.events.find((e) => e.espnId === "740002");
  assert.ok(second?.missing); assert.equal(B.judgeEvent(second).tier, "no-bet");
});

test("e002: regulation-only and overtime-inclusive quotes are distinct outcomes", () => {
  const head = "| Market | Selection | Period | Line | Settlement | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|---|---|---|\n";
  const md = mdEvent("market *Total goals*, selection **Over 1.5**, line 1.5, period full game.", head
    + `| Total goals | Over 1.5 | Full game | 1.5 | Includes overtime | 80% | Pinnacle | 1.50 | 2026-12-02T09:00Z | ${URL1} |\n| Total goals | Over 1.5 | Full game | 1.5 | Regulation only | 75% | Pinnacle | 1.25 | 2026-12-02T09:30Z | ${URL1} |`, { label: "Bruins at Rangers" });
  const doc = D.buildDoc(md, [], { deliveredAtMs: DELIV }); doc.events[0].start = START;
  assert.deepEqual(doc.events[0].prices.map((p) => p.rule), ["Includes overtime", "Regulation only"]);
  const b = B.board(doc).all[0];
  assert.equal(b.quotes.superseded, 0); assert.equal(b.candidates.length, 2);
  assert.equal(b.best?.rule, "Includes overtime"); near(b.best.ev, 0.2);
  assert.match(B.pickLabel(b.best), /Includes overtime/);
  assert.ok(boardHtml(doc).includes("Includes overtime"));
});

test("36a9: repeated or excluded coverage entries do not pass the audit; Markdown needs sources and markets checked", () => {
  const r = report([ml({ decimal: 1.75, book: "Pinnacle", observedAt: AT, url: URL1 })], { marketId: "ml", outcomeId: "h", why: "w" }, { coverage: [0, 1, 2].map(() => ({ market: "ml", status: "excluded", reason: "Market not checked" })) });
  assert.deepEqual(R.validate(r), []);
  assert.ok(R.auditGaps(r).length >= 2);
  const b = B.board(docOf(r)).all[0];
  assert.equal(b.tier, "no-bet"); assert.match(b.reason, /Market coverage is incomplete/);
  // The same report with passing coverage is recommended.
  assert.equal(B.board(docOf({ ...r, ...cover("ml") })).all[0].tier, "high-probability");
  const head = "| Market | Selection | Period | Line | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|---|---|\n";
  const md = mdEvent("market *Match result*, selection **Arsenal**, period full game.", head + "| Match result | Arsenal | Full game | — | 66% | Pinnacle | 1.75 | 2026-12-02T09:00:00Z |  |", { mc: "" });
  const d = D.buildDoc(md, [], { deliveredAtMs: DELIV }); d.events[0].start = START;
  const m = B.board(d).all[0];
  assert.equal(m.tier, "no-bet"); assert.equal(m.best, undefined);
  // Sourced quote but still no "Markets checked": no bet. Both present: recommended.
  const md2 = mdEvent("market *Match result*, selection **Arsenal**, period full game.", head + `| Match result | Arsenal | Full game | — | 66% | Pinnacle | 1.75 | 2026-12-02T09:00:00Z | ${URL1} |`, { mc: "" });
  const d2 = D.buildDoc(md2, [], { deliveredAtMs: DELIV }); d2.events[0].start = START;
  assert.match(B.board(d2).all[0].reason, /Market coverage is incomplete/);
  const d3 = D.buildDoc(md2.replace("- **Verdict:** BET\n", "- **Verdict:** BET\n" + MC), [], { deliveredAtMs: DELIV }); d3.events[0].start = START;
  assert.equal(B.board(d3).all[0].tier, "high-probability");
});

test("d5a7: a market's own decline applies to that market only; an explicit event NO BET vetoes all", () => {
  const tot = mk("tot", "total", "Total goals 1.5", [{ id: "o", label: "Over 1.5", p: 0.81, interval: [0.75, 0.87], price: { decimal: 1.42, book: "Pinnacle", observedAt: AT, url: URL1 } }, { id: "u", label: "Under 1.5", p: 0.19, interval: [0.13, 0.25] }]);
  const m1 = { ...ml({ decimal: 1.52, book: "Pinnacle", observedAt: AT, url: URL1 }), verdict: "probability-only" };
  const r = report([m1, tot], { marketId: "ml", outcomeId: "h", tier: "high-probability", why: "w" }, cover("ml", "tot"));
  assert.deepEqual(R.validate(r), []);
  const b = B.board(docOf(r)).all[0];
  assert.equal(b.best?.selection, "Over 1.5"); near(b.best.ev, 0.81 * 1.42 - 1);
  const veto = report([m1, tot], { marketId: "ml", outcomeId: "h", tier: "no-bet", why: "w" }, cover("ml", "tot"));
  assert.match(B.board(docOf(veto)).all[0].reason, /verdict is NO BET/);
  const head = "| Market | Selection | Period | Line | Swarm % | Book | Decimal | Observed UTC | Source | Confidence | Evidence | Verdict |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n";
  const md = mdEvent("market *Total goals*, selection **Over 4.5**, line 4.5, period full game.", head
    + `| Total goals | Over 4.5 | Full game | 4.5 | 66% | DraftKings | 1.52 | 2026-12-02T09:00:00Z | ${URL1} | high | strong | pick |\n| Total goals | Over 1.5 | Full game | 1.5 | 81% | DraftKings | 1.42 | 2026-12-02T09:00:00Z | ${URL1} | high | strong | NO BET |`);
  const d = D.buildDoc(md, [], { deliveredAtMs: DELIV }); d.events[0].start = START;
  assert.equal(d.events[0].prices[1].mverdict, "no-pick"); assert.equal(d.events[0].prices[1].evidence, "strong");
  const mb = B.board(d).all[0];
  assert.equal(mb.tier, "no-bet"); assert.equal(mb.best, undefined);
});

test("00cb (V19): the PDF overview row and pick card carry the quote's odds source as a link", () => {
  const head = "| Market | Selection | Period | Line | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|---|---|\n";
  const md = mdEvent("market *Total goals*, selection **Over 1.5**, line 1.5, period 1st period.", head + "| Total goals | Over 1.5 | 1st period | 1.5 | 81% | DraftKings | 1.42 | 2026-12-02T09:00:00Z | https://sportsbook.draftkings.com/a |", { label: "Bruins at Rangers" });
  const doc = D.buildDoc(md, [], { deliveredAtMs: DELIV }); doc.events[0].start = START;
  const s = B.board(doc);
  near(s.bets[0].best.ev, 0.1502, 1e-9);
  const pk = K.reportPicks(doc), rows = P.picksRows(pk), url = pk.events[0].picks[0].odds.url;
  assert.equal(url, "https://sportsbook.draftkings.com/a");
  assert.match(rows.rows[0][4], /1\.42 \(-238\) · DraftKings/);
  assert.ok(dashHtml(doc).includes("https://sportsbook.draftkings.com/a"));
  const pdf = new TextDecoder().decode(P.pdfFrom([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], [{ page: 0, x: 64, y: 100, w: 300, h: 40, url }], "t"));
  assert.match(pdf, /\/URI \(https:\/\/sportsbook\.draftkings\.com\/a\)/);
});

test("ea2a (V19): a negative-value outcome is still BEST PICK #1, with the negative value stated, never NO BET", () => {
  const head = "| Market | Selection | Swarm % | Book | Decimal | Observed UTC | Source |\n|---|---|---|---|---|---|---|\n";
  const md = mdEvent("market *Total goals*, selection **Over 4.5**, line 4.5, period full game.", head + "| Total goals | Over 4.5 | 60% | DraftKings | 1.50 | 2026-12-02T09:00:00Z | https://sportsbook.draftkings.com/a |", { label: "Bruins at Rangers" });
  const html = dashHtml(D.buildDoc(md, [], { deliveredAtMs: DELIV }));
  assert.ok(html.includes("BEST PICK #1") && !html.includes("NO BET") && !html.includes("No wager"));
  assert.ok(html.includes("negative expected value (-10.0%)"));
});
