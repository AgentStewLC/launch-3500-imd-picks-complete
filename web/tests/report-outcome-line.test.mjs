// Synthetic two-way handicap fixtures only. No private report files or live reads.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const folder = mkdtempSync(join(tmpdir(), "imd-outcome-line-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const built = await build({ stdin: { contents: `
  export { signedHandicapOutcomeLine, participantDisplayName, handicapDisplayMarket } from "./src/reportOutcomeLine";
  export { buildDoc, marketLabel, specOf, decText } from "./src/reportdoc";
  export { reportPicks, distinctReasons } from "./src/toppicks";
  export { forecastCards } from "./src/forecastCards";
  export { winningCondition } from "./src/conditions";
  export { lineSettle, canonicalGame } from "./src/swarm";
  export { derive, validateBundle } from "./src/engine/report";
`, resolveDir: fileURLToPath(new URL("../", import.meta.url)), loader: "ts" }, bundle: true,
  format: "esm", platform: "node", write: false, logLevel: "error" });
const file = join(folder, "reader.mjs");
writeFileSync(file, built.outputFiles[0].text);
const { signedHandicapOutcomeLine, participantDisplayName, handicapDisplayMarket, buildDoc, marketLabel, specOf, decText, distinctReasons, reportPicks, forecastCards, winningCondition, lineSettle, canonicalGame, derive, validateBundle } = await import(pathToFileURL(file));

const schema = "imd-picks.report/5", at = "2026-12-24T10:00:00Z", start = "2026-12-25T17:00:00Z";
const deliveredAtMs = Date.parse("2026-12-24T10:02:00Z");
const names = ["North City Owls", "South Harbor Lions"];
const signed = n => `${n > 0 ? "+" : ""}${n}`;
const translate = (key, vars = {}) => key.replace(/\{([^}]+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));

function fixture(line = -4.5, asAlternative = false) {
  const url = "https://example.org/synthetic-odds";
  const market = (id, kind, label, selections, value) => derive({
    id, kind, label, ...(value !== undefined ? { line: value } : {}), unit: "points", period: "Full game including overtime",
    settlement: "Official final score including overtime; cover the stated handicap for spreads.",
    outcomes: selections.map((name, i) => ({ id: i === 0 ? "first" : "second", label: name,
      p: i === 0 ? .55 : .45, interval: i === 0 ? [.45, .65] : [.35, .55],
      price: { decimal: i === 0 ? 1.8 : 2.0, book: "Synthetic book", observedAt: at, url } })),
    mostLikely: "first", bestValue: null, confidence: "low", evidenceQuality: "moderate", verdict: "probability-only",
    supporting: ["Synthetic supporting evidence"], opposing: ["Synthetic counter-evidence"], risks: ["Synthetic uncertainty"],
  });
  const report = {
    schema, reportId: "synthetic-outcome-line", modelVersion: "offline-test", createdAt: at,
    event: { id: "basketball:espn:990000045", sport: "basketball", name: names.join(" at "), start,
      participants: names.map((name, i) => ({ id: `team-${i}`, name })) },
    markets: [market("winner", "moneyline", "Moneyline", names),
      market("spread", "spread", "Point spread", names.map((name, i) => `${name} ${signed(i === 0 ? line : -line)}`), line),
      market("total", "total", "Game total", ["Over 200.5", "Under 200.5"], 200.5)],
    primary: { marketId: asAlternative ? "winner" : "spread", outcomeId: asAlternative ? "first" : "second", why: "Synthetic original primary" },
    alternatives: [{ rank: 1, marketId: "spread", outcomeId: asAlternative ? "second" : "first", why: "Synthetic original alternative" }],
    coverage: ["Moneyline", "Point spread", "Game total"].map(market => ({ market, status: "analysed", reason: "Synthetic fixture" })),
    sources: [{ url, fetchedAt: at, kind: "odds" }], agents: [{ role: "reviewer", model: "offline-test", participated: true }],
    timing: "pre-event", disclaimer: "Synthetic test only; no guarantee.",
  };
  const bundle = { schema, reports: [report] };
  const known = [{ label: report.event.name, espnId: "990000045", path: "basketball/nba", start }];
  const markdown = `## 1. ${report.event.name}: event ${report.event.id}, start ${start}\n\nSynthetic report text.\n`;
  return { report, bundle, known, markdown, spread: report.markets[1] };
}
const read = x => buildDoc(x.markdown, [], { v3: x.bundle, known: x.known, deliveredAtMs });
const projected = x => x.spread.outcomes.map(o => signedHandicapOutcomeLine(x.report.event, x.spread, o));

test("explicit opposite handicap labels supply each participant's sign independent of ordering", () => {
  for (const line of [-4.5, 3.5]) {
    const x = fixture(line), original = JSON.stringify(x.bundle);
    assert.deepEqual(projected(x), [line, -line]);
    x.report.event.participants.reverse();
    x.spread.outcomes.reverse();
    assert.deepEqual(projected(x), [-line, line]);
    x.report.event.participants.reverse();x.spread.outcomes.reverse();
    assert.equal(JSON.stringify(x.bundle), original);
  }
  const x = fixture(-4.5);
  x.spread.outcomes[0].label = "NORTH CITY OWLS \u22124.5";
  x.spread.outcomes[1].label = "South  Harbor Lions +4.5";
  assert.deepEqual(projected(x), [-4.5, 4.5]);
});

test("primary, alternative, detailed rows and card explanations keep the explicit signed handicap", () => {
  for (const line of [-4.5, 3.5]) for (const asAlternative of [false, true]) {
    const x = fixture(line, asAlternative), original = JSON.stringify(x.bundle);
    const strictBefore = validateBundle(x.bundle, deliveredAtMs);
    assert.deepEqual(strictBefore.errors, []);
    const doc = read(x), event = doc.events[0];
    assert.equal(doc.problems, undefined);
    const rows = event.prices.filter(p => p.market === "Point spread");
    assert.deepEqual(rows.map(p => p.line), [line, -line]);
    for (let i = 0; i < rows.length; i++) {
      const outcome = x.spread.outcomes[i], row = rows[i];
      assert.equal(row.outcome, outcome.label);assert.equal(row.probability, outcome.p);
      assert.deepEqual(row.range, outcome.interval);assert.equal(row.decimal, outcome.price.decimal);
      assert.equal(row.book, outcome.price.book);assert.equal(row.at, outcome.price.observedAt);assert.equal(row.url, outcome.price.url);
      assert.equal(row.ev, outcome.ev);assert.equal(row.confidence, x.spread.confidence);
      assert.equal(specOf(row).line, signed(i === 0 ? line : -line));
      assert.equal(marketLabel(row), "Point spread", "the market never appends the opposite line to a signed selection");
    }
    const rank = asAlternative ? 2 : 1;
    const canon = event.canon.picks.find(p => p.rank === rank);
    assert.equal(canon.selection, x.spread.outcomes[1].label);assert.equal(canon.line, -line);
    assert.equal(canon.p, x.spread.outcomes[1].p);assert.equal(canon.decimal, x.spread.outcomes[1].price.decimal);
    assert.equal(canon.url, x.spread.outcomes[1].price.url);assert.equal(canon.confidence, "low");
    if (!asAlternative) assert.equal(event.primary.line, -line);
    const legacy = canonicalGame(x.report);
    assert.equal(legacy.pick.line, event.primary.line, "legacy game and validated report project the same primary line");
    assert.equal(legacy.pick.selection, event.primary.selection);
    assert.equal(legacy.probability, event.primary.probability);
    const summary = reportPicks(doc), pick = summary.events[0].picks.find(p => p.rank === rank);
    assert.equal(pick.line, -line);
    const card = forecastCards(translate, summary).legs[0][asAlternative ? "alternative" : "primary"];
    assert.equal(card.choice, x.spread.outcomes[1].label);assert.equal(card.status, "Forecast only");
    const condition = winningCondition(pick.market, pick.selection, { line: pick.line, kind: pick.kind, sport: "basketball", settlement: pick.rule });
    assert.equal(condition.kind, -line > 0 ? "spread-plus" : "spread-minus");
    if (-line > 0) assert.equal(condition.vars.margin, 4);else assert.equal(condition.vars.need, 4);
    assert.deepEqual(validateBundle(x.bundle, deliveredAtMs), strictBefore);
    assert.equal(JSON.stringify(x.bundle), original, "projection never rewrites the original market, probability or quote");
  }
});

test("ambiguous labels, partial participants, unknown sides and inconsistent magnitudes never choose a sign", () => {
  const mutations = [
    x => { x.spread.outcomes[1].label = `${names[1]} -4.5`; },
    x => { x.spread.outcomes[1].label = `${names[1]} +3.5`; },
    x => { x.spread.outcomes[1].label = `${names[0]} +4.5`; },
    x => { x.spread.outcomes[1].label = "Lions +4.5"; },
    x => { x.spread.outcomes[1].label = "South Valley Lions +4.5"; },
    x => { x.spread.outcomes[1].label = "Home +4.5"; },
    x => { x.spread.outcomes[1].label = `${names[1]} 4.5`; },
    x => { x.spread.outcomes[1].label = `${names[1]} +4.5 (home)`; },
    x => { x.spread.outcomes[1].id = x.spread.outcomes[0].id; },
    x => { x.spread.outcomes.pop(); },
    x => { x.spread.outcomes.push({ ...x.spread.outcomes[0], id: "draw", label: "Draw" }); },
    x => { x.report.event.participants[1].name = names[0]; },
    x => { x.report.event.participants.pop(); },
    x => { x.report.event.participants = [{ id: "a", name: "Home" }, { id: "b", name: "Away" }];
      x.spread.outcomes[0].label = "Home -4.5";x.spread.outcomes[1].label = "Away +4.5"; },
  ];
  for (const mutate of mutations) {
    const x = fixture();mutate(x);
    assert.ok(projected(x).every(line => line === undefined), mutate.toString());
  }
  const x = fixture();
  assert.equal(signedHandicapOutcomeLine(x.report.event, x.spread, { id: "missing", label: x.spread.outcomes[1].label }), undefined);
});

test("non-handicap markets and missing or invalid shared lines retain their existing projection", () => {
  for (const kind of ["total", "team-total", "moneyline", "winner", "player", "other"]) {
    const x = fixture();x.spread.kind = kind;
    assert.deepEqual(projected(x), [undefined, undefined], kind);
  }
  for (const line of [undefined, null, "-4.5", 0, NaN, Infinity, -3.5]) {
    const x = fixture();x.spread.line = line;
    assert.deepEqual(projected(x), [undefined, undefined], String(line));
  }
  const x = fixture(), doc = read(x);
  assert.ok(doc.events[0].prices.filter(p => p.market === "Moneyline").every(p => p.line === undefined));
  assert.ok(doc.events[0].prices.filter(p => p.market === "Game total").every(p => p.line === 200.5));
  const ambiguous = fixture();ambiguous.spread.outcomes[1].label = "Lions +4.5";
  assert.deepEqual(read(ambiguous).events[0].prices.filter(p => p.market === "Point spread").map(p => p.line), [-4.5, -4.5], "ambiguous reports retain the previous shared line, without guessing");
});

test("existing settlement consumes the projected sign while quarter and partial-game safeguards stay manual", () => {
  const competitors = (first, second) => names.map((displayName, i) => ({
    homeAway: i === 0 ? "away" : "home", team: { displayName }, score: String(i === 0 ? first : second),
  }));
  const plus = read(fixture(-4.5)).events[0].canon.picks[0];
  assert.equal(lineSettle("spread", plus.selection, plus.line, competitors(103, 100), true), "won", "+4.5 covers a three-point loss");
  assert.equal(lineSettle("spread", plus.selection, plus.line, competitors(105, 100), true), "lost");
  const minus = read(fixture(3.5)).events[0].canon.picks[0];
  assert.equal(lineSettle("spread", minus.selection, minus.line, competitors(100, 103), true), "lost", "-3.5 does not cover a three-point win");
  assert.equal(lineSettle("spread", minus.selection, minus.line, competitors(100, 104), true), "won");
  assert.equal(lineSettle("first half spread", plus.selection, plus.line, competitors(103, 100), true), null);
  const quarter = fixture(-4.25), quarterLine = signedHandicapOutcomeLine(quarter.report.event, quarter.spread, quarter.spread.outcomes[1]);
  assert.equal(quarterLine, 4.25);
  assert.equal(lineSettle("spread", quarter.spread.outcomes[1].label, quarterLine, competitors(104, 100), true), null);
});

test("verified structured probability resolves only the matched Markdown missing-probability warning", () => {
  const x = fixture();
  const selection = x.spread.outcomes[1].label;
  const md = `# Synthetic report\n\n| Event | Primary prediction |\n| --- | --- |\n| ${x.report.event.name} | ${selection} (Point spread) |\n\n## 1. ${x.report.event.name}\n\nSynthetic report text.\n`;
  const without = buildDoc(md, [], {known: x.known, deliveredAtMs});
  assert.ok(without.problems?.some(p => p.includes("no readable probability")));
  const before = JSON.stringify(x.bundle);
  const withJson = buildDoc(md, [], {v3: x.bundle, known: x.known, deliveredAtMs});
  assert.ok(!withJson.problems?.some(p => p.includes("no readable probability")));
  assert.equal(withJson.events[0].primary.probability, .45);
  assert.equal(JSON.stringify(x.bundle), before);
  const invalid = structuredClone(x.bundle);
  invalid.reports[0].primary.outcomeId = "not-delivered";
  const rejected = buildDoc(md, [], {v3: invalid, known: x.known, deliveredAtMs});
  assert.ok(rejected.problems?.length);
});

test("multisport abbreviated two-way handicaps preserve the explicitly selected side and quote", () => {
  for (const [sport, eventNames, aliases, market] of [
    ["hockey", ["North City Owls", "South Harbor Lions"], ["NCO", "SHL"], "Puck line"],
    ["football", ["East City Bears", "West Coast Tigers"], ["ECB", "WCT"], "Spread"],
    ["basketball", ["River City Bears", "Lake City Tigers"], ["RCB", "LCT"], "Point spread"],
  ]) {
    const x = fixture();
    x.report.event.sport = sport;
    x.report.event.participants.forEach((p,i) => {p.name=eventNames[i]});
    x.report.event.name=eventNames.join(" at ");
    x.spread.label=market+" "+aliases[0]+" -4.5";
    x.spread.outcomes.forEach((o,i)=>{o.label=aliases[i]+(i===0?" -4.5":" +4.5")});
    assert.deepEqual(projected(x),[-4.5,4.5]);
    assert.equal(participantDisplayName(eventNames,aliases[1]),eventNames[1]);
    assert.equal(handicapDisplayMarket(x.spread.label,x.spread.outcomes[1].label),market);
    assert.equal(marketLabel({market:x.spread.label,outcome:x.spread.outcomes[1].label,line:4.5}),market);
    assert.equal(x.spread.outcomes[1].p,.45);
  }
  assert.equal(participantDisplayName(["North City Owls","North Coast Owls"],"NCO"),undefined);
  assert.equal(participantDisplayName(["North City Owls","South Harbor Lions"],"Lions"),undefined);
  assert.equal(handicapDisplayMarket("Puck line NOR -1.5","SOU +2.5"),"Puck line NOR -1.5");
});

test("display precision and clause deduplication retain the original values and unique reasons", () => {
  const q=1.23456789;
  assert.equal(decText(q),"1.23");
  assert.equal(decText(2),"2.00");
  assert.equal(q,1.23456789);
  assert.deepEqual(distinctReasons("A strong defence supports the selected side. Injuries remain a concern.", "A strong defence supports the selected side · Other evidence is limited."),[
    "A strong defence supports the selected side.","Injuries remain a concern.","Other evidence is limited."
  ]);
});
