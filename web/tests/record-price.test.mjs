// Price identity and ROI regressions against the production helpers and delivered report fixtures. No network or payments.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "imd-record-price-"));
after(() => rmSync(dir, { recursive: true, force: true }));
globalThis.fetch = async () => { throw new Error("Price regression tests must not access the network"); };
const storage = new Map();
globalThis.localStorage ??= { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) };
globalThis.document ??= { documentElement: {} };
const built = await build({
  stdin: { contents: `export { decimalOdds, priceOf, roiOf, legacyRecordGames } from "./src/recordPrice";
    export { canonicalGame, reportOfJson, normGame, fromSummaryTable, enrichFromSections } from "./src/swarm";
    export { legacyFromV2 } from "./src/predict";
    export { parseMarkdown } from "./src/reportdoc";`, resolveDir: join(here, ".."), loader: "ts" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" },
  loader: { ".woff2": "empty", ".css": "empty" },
});
const file = join(dir, "record-price.mjs");
writeFileSync(file, built.outputFiles[0].text);
const { decimalOdds, priceOf, roiOf, legacyRecordGames, canonicalGame, reportOfJson, normGame, fromSummaryTable, enrichFromSections, legacyFromV2, parseMarkdown } = await import(pathToFileURL(file).href);

const at = "2026-12-02T22:26:41Z";
const url = "https://book.example/quotes/total-6.5";
const target = { marketId: "total-6.5", outcomeId: "over", market: "Game total", selection: "Over", type: "total", line: 6.5, unit: "goals", period: "Full game", rule: "Overtime included" };
const quote = (extra = {}) => ({ ...target, odds: 2.25, sportsbook: "Book A", observedAt: at, quoteUrl: url, ...extra });
const game = (markets, pick = target) => ({ pick: { ...pick }, markets });

test("recorded decimal and American odds are numeric quotes, with no partial-text parsing", () => {
  for (const [raw, want] of [[2.1, 2.1], [" 2.10 ", 2.1], ["+150", 2.5], [-125, 1.8]]) assert.equal(decimalOdds(raw), want);
  for (const raw of [undefined, null, "", "unknown", "2.25 stale", "2/1", "1.9%", {}, true, 0, 1, Infinity, NaN]) assert.equal(decimalOdds(raw), undefined, String(raw));
});

test("an explicit odds format preserves decimal prices at 100 or more and American conversions", () => {
  for (const [raw, format, want] of [[2.1, "decimal", 2.1], [100, "decimal", 100], [150.5, "decimal", 150.5], [100, "american", 2], [150, "american", 2.5], [-125, "american", 1.8]]) {
    assert.equal(decimalOdds(raw, format), want);
    assert.equal(priceOf(game([], { ...target, odds: raw, oddsFormat: format })), want, "attached price");
    assert.equal(priceOf(game([quote({ odds: raw, oddsFormat: format })])), want, "exact fallback price");
  }
  assert.equal(decimalOdds(150), 2.5, "untyped legacy scalars retain their existing convention");
  assert.equal(decimalOdds(-125, "decimal"), undefined);
  for (const invalid of [2.1, 99, -99, 0, NaN, Infinity, -Infinity]) {
    assert.equal(decimalOdds(invalid, "american"), undefined);
    assert.equal(priceOf(game([quote()], { ...target, odds: invalid, oddsFormat: "american" })), undefined, "an invalid original quote cannot borrow a fallback");
  }
  assert.equal(decimalOdds(150, "fractional"), undefined);
  assert.equal(priceOf(game([quote({ odds: 2, oddsFormat: "decimal" }), quote({ odds: 100, oddsFormat: "american" })])), 2, "equivalent formats are the same price");
});

test("an exact target uses its price regardless of the order of sibling lines", () => {
  const wrong = quote({ line: 5.5, marketId: "total-5.5", odds: 1.8 });
  for (const markets of [[wrong, quote()], [quote(), wrong]]) assert.equal(priceOf(game(markets)), 2.25);
  assert.equal(priceOf(game([wrong])), undefined, "Over 6.5 cannot borrow the Over 5.5 price");
  assert.equal(priceOf(game([quote({ market: " GAME   TOTAL ", selection: " over ", line: "6.50" })])), 2.25);
});

test("line, period, rule, unit, type, IDs and participant identity cannot be substituted or silently omitted", () => {
  const mismatches = { line: 5.5, period: "First period", rule: "Regulation only", unit: "points", type: "team-total", marketId: "other-total", outcomeId: "other-over", market: "Team total", selection: "Under" };
  for (const [key, value] of Object.entries(mismatches)) {
    assert.equal(priceOf(game([quote({ [key]: value })])), undefined, `${key} mismatch`);
    assert.equal(priceOf(game([quote({ [key]: undefined })])), undefined, `${key} missing on quote`);
  }
  const team = { market: "Moneyline", selection: "United", participantId: "team-1", side: "home" };
  const own = { ...team, odds: 1.9 };
  assert.equal(priceOf(game([own], team)), 1.9);
  assert.equal(priceOf(game([{ ...own, participantId: "team-2" }], team)), undefined);
  assert.equal(priceOf(game([{ ...own, side: "away" }], team)), undefined);
  assert.equal(priceOf(game([{ ...own, side: undefined }], team)), undefined);
  assert.equal(priceOf(game([{ market: "Match winner", selection: "United", odds: 1.9 }], { market: "Moneyline", selection: "United" })), undefined, "display market families are not quote identities");
});

test("legacy line labels are usable only when they state an unambiguous threshold", () => {
  const plain = { market: "Game total", selection: "Over" };
  assert.equal(priceOf(game([{ ...plain, odds: 2 }], plain)), undefined, "neither side states a line");
  assert.equal(priceOf(game([{ ...plain, odds: 2 }], { ...plain, line: 6.5 })), undefined, "quote's line unknown");
  for (const pick of [{ market: "Total 6.5", selection: "Over" }, { market: "Game total", selection: "Over 6.5" }, { market: "Puck line", selection: "Montreal Canadiens +1.5" }]) {
    assert.equal(priceOf(game([{ ...pick, odds: 2 }], pick)), 2, JSON.stringify(pick));
  }
  const conflicting = { market: "Total 5.5", selection: "Over 6.5" };
  assert.equal(priceOf(game([{ ...conflicting, odds: 2 }], conflicting)), undefined);
  const badLine = { market: "Game total", selection: "Over 6.5", line: 5.5 };
  assert.equal(priceOf(game([{ ...badLine, odds: 2 }], badLine)), undefined, "explicit line conflicts with the selection");
});

test("same-target quotes with inconsistent prices or provenance stay unpriced", () => {
  const alternatives = [
    quote({ odds: 2.4 }), quote({ sportsbook: "Book B" }), quote({ observedAt: "2026-12-02T22:30:00Z" }),
    quote({ quoteUrl: "https://book.example/another-snapshot" }), quote({ observedAt: undefined }),
  ];
  for (const alternative of alternatives) {
    assert.equal(priceOf(game([quote(), alternative])), undefined);
    assert.equal(priceOf(game([alternative, quote()])), undefined, "quote ordering cannot select a price");
  }
  assert.equal(priceOf(game([quote(), quote()])), 2.25, "identical observations may be duplicated");
  assert.equal(priceOf(game([quote({ odds: 2 }), quote({ odds: "+100" })])), 2, "equivalent recorded price formats");
});

test("stated book, observation time and source select only their original quote", () => {
  const pick = { ...target, sportsbook: "Book A", observedAt: at, quoteUrl: url };
  assert.equal(priceOf(game([quote({ sportsbook: "Book B", odds: 2.4 }), quote()], pick)), 2.25);
  for (const field of ["sportsbook", "observedAt", "quoteUrl"]) assert.equal(priceOf(game([quote({ [field]: undefined })], pick)), undefined, `${field} must not be invented`);
  assert.equal(priceOf(game([quote({ observedAt: "2026-12-02T22:30:00Z" })], pick)), undefined);
});

test("the original attached quote is authoritative and invalid attached odds never borrow another price", () => {
  const original = game([quote({ odds: 3 }), quote({ odds: 4 })], { ...target, odds: 1.8, sportsbook: "Original book", observedAt: "2026-12-01T12:00:00Z" });
  const before = structuredClone(original);
  assert.equal(priceOf(original), 1.8);
  assert.deepEqual(original, before, "reading prices never rewrites the original forecast");
  for (const odds of ["2.25 stale", 0, 1, Infinity]) assert.equal(priceOf(game([quote()], { ...target, odds })), undefined);
});

test("missing quotes stay unknown instead of deriving prices from model or bookmaker probabilities", () => {
  assert.equal(priceOf({}), undefined);
  assert.equal(priceOf({ pick: target }), undefined);
  assert.equal(priceOf(game([{ ...target, probability: .6, bookmakerProbability: .5 }])), undefined);
  assert.equal(priceOf(game([{ market: "", selection: "", odds: 2 }], { market: "", selection: "" })), undefined);
});

test("ROI stakes and profits exclude wrong-line and ambiguous quotes", () => {
  const rows = [
    { result: "won", odds: priceOf(game([quote({ line: 5.5, odds: 1.8 })])) },
    { result: "won", odds: priceOf(game([quote({ odds: 2.5 })])) },
    { result: "lost", odds: priceOf(game([], { ...target, odds: 1.8 })) },
    { result: "won", odds: priceOf(game([quote(), quote({ odds: 3 })])) },
  ];
  assert.deepEqual(roiOf(rows), { priced: 2, settled: 4, net: .5, stake: 2, roi: .25, series: [1.5, .5] });
  assert.deepEqual(roiOf([{ result: "won" }]), { priced: 0, settled: 1, net: 0, stake: 0, roi: null, series: [] });
});

const v2 = () => ({ schema: "imd-picks.prediction/2.0.0", generatedAt: "2026-12-03T00:00:00Z", events: [{
  label: "A at B", espnId: "100", verdict: "pick", participants: [],
  markets: [
    { id: "first-period-total", type: "total", label: "Game total", line: 6.5, period: "First period", unit: "goals", settlement: { rule: "Regulation only" }, recommended: null,
      outcomes: [{ id: "over", label: "Over", odds: { decimal: 1.8, american: null, sportsbook: "Book B", observedAt: at } }] },
    { id: "full-game-total", type: "total", label: "Game total", line: 6.5, period: "Full game", unit: "goals", settlement: { rule: "Overtime included" }, recommended: "over",
      outcomes: [{ id: "over", label: "Over", probability: .55, odds: { decimal: 2.25, american: null, sportsbook: "Book A", observedAt: at, url } }] },
  ],
}] });

test("schema-2 projection preserves the original recommended outcome and its full quote identity", () => {
  const raw = v2(), before = structuredClone(raw);
  const g = legacyFromV2(raw).games[0];
  assert.equal(g.probability, .55);
  assert.deepEqual(g.pick, { marketId: "full-game-total", outcomeId: "over", market: "Game total", type: "total", selection: "Over", side: null,
    line: 6.5, participantId: undefined, unit: "goals", period: "Full game", rule: "Overtime included", odds: 2.25, oddsFormat: "decimal", sportsbook: "Book A", observedAt: at, quoteUrl: url });
  assert.equal(priceOf(normGame(g)), 2.25);
  assert.equal(priceOf({ ...g, pick: { ...g.pick, odds: undefined } }), 2.25, "fallback still has every target dimension");
  assert.equal(g.markets[0].period, "First period");
  assert.equal(g.markets[1].rule, "Overtime included");
  assert.deepEqual(raw, before);
});

test("schema-2 American-only prices survive, while absent odds and observation metadata remain absent", () => {
  const raw = v2(), outcome = raw.events[0].markets[1].outcomes[0];
  outcome.odds = { decimal: null, american: -125, sportsbook: null, observedAt: null };
  let g = legacyFromV2(raw).games[0];
  assert.equal(g.pick.odds, -125);
  assert.equal(g.pick.oddsFormat, "american");
  assert.equal(priceOf(g), 1.8);
  assert.equal(g.pick.sportsbook, undefined);
  assert.equal(g.pick.observedAt, undefined, "generatedAt is not a quote time");
  assert.equal(g.pick.quoteUrl, undefined);
  outcome.odds.american = null;
  outcome.breakEven = .5;
  g = legacyFromV2(raw).games[0];
  assert.equal(priceOf(g), undefined);
  assert.equal(g.pick.oddsFormat, undefined);
});

test("schema-2 explicit decimal prices at 100 or more keep their format through normalization and fallback", () => {
  for (const odds of [100, 150.5]) {
    const raw = v2();
    raw.events[0].markets[1].outcomes[0].odds.decimal = odds;
    const g = normGame(legacyFromV2(raw).games[0]);
    assert.equal(g.pick.oddsFormat, "decimal");
    assert.equal(g.markets[1].oddsFormat, "decimal");
    assert.equal(priceOf(g), odds);
    assert.equal(priceOf({ ...g, pick: { ...g.pick, odds: undefined } }), odds);
  }
});

test("delivered canonical reports keep the original choice, odds and quote provenance", () => {
  for (const [fixture, expected] of [
    ["job-0189caff", [["401892840", "total-6.5", "under", "Under 6.5", 1.55, "Loto-Québec Mise-o-jeu retail"], ["401892841", "moneyline", "home", "St. Louis Blues", 1.7407407407407407, "DraftKings"], ["401892842", "alternate-puck-line", "home-plus", "Utah Mammoth +1.5", 1.2890173410404624, "Pinnacle"]]],
    ["job-09f1c2d9", [["401884710", "dc-bet365", "draw-away", "Draw or VfB Stuttgart", 1.286, "bet365"], ["401874995", "total-3.5-DraftKings", "under", "Under 3.5", 1.571, "DraftKings"]]],
  ]) {
    const raw = JSON.parse(readFileSync(join(here, "fixtures", fixture, "report.json"), "utf8")), before = structuredClone(raw);
    const report = reportOfJson(raw);
    for (const [id, marketId, outcomeId, selection, odds, sportsbook] of expected) {
      const g = report.games.find(g => g.espnId === id);
      assert.ok(g, `${fixture}/${id}`);
      assert.equal(g.pick.marketId, marketId); assert.equal(g.pick.outcomeId, outcomeId); assert.equal(g.pick.selection, selection);
      assert.equal(priceOf(normGame(g)), odds); assert.equal(g.pick.odds, odds); assert.equal(g.pick.sportsbook, sportsbook);
      assert.equal(g.pick.oddsFormat, "decimal");
      const r = raw.reports.find(r => r.event.id.endsWith(id)), m = r.markets.find(m => m.id === marketId), o = m.outcomes.find(o => o.id === outcomeId);
      assert.equal(g.pick.observedAt, o.price.observedAt); assert.equal(g.pick.quoteUrl, o.price.url);
      assert.equal(g.pick.period, m.period); assert.equal(g.pick.rule, m.settlement);
    }
    assert.deepEqual(raw, before, "projection never mutates the delivered report");
  }
});

test("canonical and older v3 best-value projections retain explicit decimal prices at 100 or more", () => {
  for (const odds of [100, 150.5]) {
    const raw = JSON.parse(readFileSync(join(here, "fixtures/job-0189caff/report.json"), "utf8"));
    const r = raw.reports[0], m = r.markets.find(m => m.id === r.primary.marketId), o = m.outcomes.find(o => o.id === r.primary.outcomeId);
    o.price.decimal = odds;
    const canonical = canonicalGame(r);
    assert.equal(canonical.pick.oddsFormat, "decimal");
    assert.equal(priceOf(canonical), odds);
    raw.schema = r.schema = "imd-picks.report/3";
    raw.reports = [r];
    delete r.primary;
    for (const market of r.markets) market.verdict = "no-pick";
    m.verdict = "pick";
    m.bestValue = o.id;
    const legacy = reportOfJson(raw).games[0];
    assert.equal(legacy.pick.selection, "Under 6.5");
    assert.equal(legacy.pick.oddsFormat, "decimal");
    assert.equal(priceOf(legacy), odds);
  }
});

test("decimal summary tables and section enrichment keep high prices without assigning a format to missing quotes", () => {
  const report = fromSummaryTable(`| Bout | Win estimates | Side / pick | EV | Verdict |
|---|---|---|---|---|
| A vs B | 60% / 40% | A 125.0 | +1% | Bet |`);
  const g = report.games[0];
  assert.equal(g.markets[0].oddsFormat, "decimal");
  assert.equal(g.markets[1].oddsFormat, undefined);
  assert.equal(priceOf(g), 125);
  const section = "## 1. A vs B\n\n| A | 60% | 1.67 | 125.0 · Book A |\n";
  const unpriced = { label: "A vs B", pick: { market: "moneyline", selection: "A" }, markets: [{ market: "moneyline", selection: "A" }] };
  const recovered = enrichFromSections(section, [unpriced])[0];
  assert.equal(recovered.markets[0].oddsFormat, "decimal");
  assert.equal(priceOf(recovered), 125);
  const american = enrichFromSections(section, [{ ...unpriced, markets: [{ ...unpriced.markets[0], odds: 125, oddsFormat: "american" }] }])[0];
  assert.equal(american.markets[0].oddsFormat, "american");
  assert.equal(american.markets[0].sportsbook, undefined, "a different decimal quote cannot relabel an American quote");
  assert.equal(priceOf(american), 2.25);
});

test("a canonical primary without its own price does not adopt an alternative's quote", () => {
  const raw = JSON.parse(readFileSync(join(here, "fixtures/job-0189caff/report.json"), "utf8"));
  const r = raw.reports[0], m = r.markets.find(m => m.id === r.primary.marketId), o = m.outcomes.find(o => o.id === r.primary.outcomeId);
  delete o.price;
  const g = canonicalGame(r);
  assert.equal(g.pick.selection, "Under 6.5");
  assert.equal(g.probability, .66);
  assert.equal(priceOf(g), undefined);
  assert.equal(g.pick.observedAt, undefined);
});

test("the real legacy NHL report retains exact lean prices and leaves no-pick forecasts as abstentions", () => {
  const doc = parseMarkdown(readFileSync(join(here, "fixtures/real-nhl-4.report.md"), "utf8")), before = structuredClone(doc);
  const games = legacyRecordGames(doc).map(normGame);
  assert.deepEqual(games.map(g => g.verdict), ["no-pick", "no-pick", "lean", "lean"]);
  assert.deepEqual(games.map(priceOf), [undefined, undefined, 1.488, 1.435]);
  assert.equal(games[2].pick.selection, "Carolina Hurricanes");
  assert.equal(games[3].pick.selection, "Montreal Canadiens +1.5");
  assert.equal(games[3].markets.find(q => q.selection === "Montreal Canadiens +1.5").sportsbook, "DraftKings");
  assert.equal(games[3].markets.find(q => q.selection === "Montreal Canadiens +1.5").oddsFormat, "decimal");
  assert.deepEqual(doc, before);
});

test("legacy Markdown decimal price rows retain prices at 100 or more", () => {
  const doc = parseMarkdown(readFileSync(join(here, "fixtures/real-nhl-4.report.md"), "utf8"));
  doc.events[3].prices.find(q => q.outcome === "Montreal Canadiens +1.5").decimal = 125;
  const g = legacyRecordGames(doc)[3];
  assert.equal(priceOf(g), 125);
  assert.equal(g.pick.selection, "Montreal Canadiens +1.5");
});
