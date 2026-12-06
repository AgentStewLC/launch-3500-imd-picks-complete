// V21.1 revision regressions for job 0189caff (fixtures unchanged): Markdown-only recovery of the original forecasts,
// JSON gaps filled only from a uniquely matching verified Markdown quote, an explicit insufficient-evidence decision
// shown as NO BET (never a promoted pool market), the Market filter's structured groups and two-decimal original EV.
// Run from web/: node --test tests/v211-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v211-"));
const out = await build({ stdin: { contents: `export { buildDoc, parseMarkdown } from "./src/reportdoc"; export { bundlesFromText, validateBundle } from "./src/engine/report"; export { reportPicks, marketGroup, evText, valueText } from "./src/toppicks";`, resolveDir: join(here, ".."), loader: "ts" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", loader: { ".woff2": "empty", ".webp": "empty", ".jpg": "empty", ".css": "empty" } });
const f = join(dir, "b.mjs"); writeFileSync(f, out.outputFiles[0].text); const m = await import(pathToFileURL(f).href);
const json = readFileSync(join(here, "fixtures/job-0189caff/report.json"), "utf8"), md = readFileSync(join(here, "fixtures/job-0189caff/report.md"), "utf8");
const at = Date.parse("2026-12-02T22:40:00Z");
const byLabel = (s, re) => s.events.find((x) => re.test(x.e.label));
const t = (k, v) => (v ? k.replace(/\{(\w+)\}/g, (_, n) => String(v[n])) : k);

test("Markdown only: the declared primaries are read exactly, no BTTS or Under 7.5 substitution", () => {
  const doc = m.buildDoc(md, [], {});
  const s = m.reportPicks(doc);
  assert.ok(!(doc.problems ?? []).some((p) => /no primary prediction/.test(p)), JSON.stringify(doc.problems));
  const stl = byLabel(s, /St\. Louis/), tbm = byLabel(s, /Montreal/), uta = byLabel(s, /Utah/);
  assert.equal(stl.picks[0].market, "Two-way moneyline"); assert.equal(stl.picks[0].selection, "St. Louis Blues"); assert.equal(stl.picks[0].p, 0.6);
  assert.equal(stl.picks[0].odds.decimal, 1.740741); assert.equal(stl.picks[0].odds.book, "DraftKings"); assert.equal(m.evText(stl.picks[0]), "+4.44%");
  assert.equal(stl.picks[0].confidence, "MODERATE");
  assert.deepEqual(stl.picks.map((p) => p.rank), [1, 2, 3]);
  assert.equal(stl.picks[1].selection, "St. Louis Blues DNB"); assert.equal(stl.picks[1].odds.decimal, 1.666667);
  assert.equal(stl.picks[2].market, "Three-way regulation winner"); assert.equal(stl.picks[2].odds.decimal, 2.15);
  assert.equal(tbm.picks[0].selection, "Under 6.5"); assert.equal(tbm.picks[0].p, 0.66); assert.equal(tbm.picks[0].odds.decimal, 1.55); assert.equal(m.evText(tbm.picks[0]), "+2.30%");
  assert.equal(tbm.picks.length, 1);
  assert.equal(uta.picks[0].selection, "Utah Mammoth +1.5"); assert.equal(uta.picks[0].p, 0.76); assert.equal(m.evText(uta.picks[0]), "−2.03%");
  for (const x of s.events) { assert.equal(x.e.canon.eventVerdict, "BET"); assert.ok(!x.picks.some((p) => /both teams/i.test(p.market) || /7\.5/.test(p.selection))); }
});

test("Markdown only: an unreadable declared primary is a recovery gap, never a pool pick", () => {
  const broken = md.replace("**BEST PICK #1: Two-way moneyline, St. Louis Blues;", "**BEST PICK #1: Two-way moneyline, St Louis Bluez;").replace(/\| BEST PICK #1 \| EV \+4\.44%/, "| — | EV +4.44%");
  const s = m.reportPicks(m.buildDoc(broken, [], {}));
  const stl = byLabel(s, /St\. Louis/);
  assert.equal(stl.picks.length, 0); assert.equal(stl.status, "undelivered"); assert.ok(stl.gap);
});

test("the six NHL declarations with comma-separated line and period match the displayed picks", () => {
  const examples = [
    ["San Jose Sharks at Pittsburgh Penguins", "Total goals", "Over 5.5", "5.5"],
    ["Nashville Predators at St. Louis Blues", "Puck line", "NSH +1.5", "1.5"],
    ["Ottawa Senators at Montreal Canadiens", "Puck line", "OTT +1.5", "1.5"],
    ["Edmonton Oilers at Chicago Blackhawks", "Moneyline", "EDM ML", "none"],
    ["Winnipeg Jets at Anaheim Ducks", "Total goals", "Over 5.5", "5.5"],
    ["Buffalo Sabres at Seattle Kraken", "Puck line", "SEA +1.5", "1.5"],
  ];
  const header = "| Market | Selection | Period | Line | Unit | Settlement | Settle split | Swarm % | Book | Decimal | Observed UTC | Source | Confidence | Evidence | Verdict | Why |";
  const sections = examples.map(([game, market, selection, line], i) => [
    `### ${i + 1}. ${game}`, "",
    `**Primary prediction** — **BEST PICK #1: ${market}, ${selection}, line ${line}, full game incl. OT/SO**`, "",
    header, "|" + Array(16).fill("---").join("|") + "|",
    `| ${market} | ${selection} | full-game-including-ot-shootout | ${line} | goals | W/L | | 60% | | | | | LOW | | BEST PICK #1 | Fixture reasoning | `,
  ].join("\n")).join("\n\n");
  const doc = m.buildDoc(sections, []);
  assert.deepEqual(doc.events.map(event => event.canon.picks[0]?.selection), examples.map(example => example[2]));
  assert.deepEqual(doc.problems ?? [], []);
  for (const [from, to] of [
    ["line 5.5, full game", "line 4.5, full game"],
    ["Over 5.5, line", "Under 5.5, line"],
    ["NSH +1.5, line", "NSH -1.5, line"],
    ["incl. OT/SO**", "regulation only**"],
  ]) {
    const conflict = m.buildDoc(sections.replace(from, to), []);
    assert.equal(conflict.events.filter(event => event.canon.gap).length, 1);
    assert.equal(conflict.problems.length, 1);
  }
});

test("a verified primary resolves only the reading gap for the same event and bet", () => {
  const narrative = md.replace(/^\|.*$/gm, "").replaceAll("; line ", ", line ").replaceAll("; Full game incl. OT/shootout.", ", full game incl. OT/SO.");
  const v3 = m.bundlesFromText(json)[0];
  const read = (text, bundle = v3) => m.buildDoc(text, [], { v3: bundle, deliveredAtMs: at });
  assert.equal(m.parseMarkdown(narrative).events.filter(e => e.canon?.gap).length, 3);
  const spelledOut = md.replaceAll("Full game incl. OT/shootout", "full-game-including-ot-shootout");
  assert.deepEqual(read(spelledOut).problems ?? [], []);
  const complete = read(narrative);
  assert.deepEqual(complete.problems ?? [], []);
  assert.deepEqual(complete.events.map(e => e.canon.picks), read(md).events.map(e => e.canon.picks));
  const conflict = read(narrative.replace("Game total, Under 6.5", "Game total, Over 6.5"));
  assert.equal(conflict.problems.length, 1);
  assert.match(conflict.problems[0], /verified selection.*Under 6\.5/);
  const wrongPeriod = read(narrative.replace("Under 6.5, line 6.5, full game incl. OT/SO", "Under 6.5, line 6.5, regulation only"));
  assert.equal(wrongPeriod.problems.length, 1);
  const invalid = structuredClone(v3);
  invalid.reports[0].schema = "unsupported";
  assert.ok(read(narrative, invalid).problems.some(p => /failed validation/.test(p)));
});

test("JSON with a missing St. Louis price recovers the same DraftKings quote from the verified Markdown", () => {
  const j = JSON.parse(json);
  const r = j.reports.find((x) => /401892841/.test(x.event.id));
  const o = r.markets.find((mk) => mk.id === "moneyline").outcomes.find((x) => x.id === "home");
  delete o.price; delete o.breakEven; delete o.ev; delete o.prices;
  const v3 = m.bundlesFromText(JSON.stringify(j))[0];
  const s = m.reportPicks(m.buildDoc(md, [], { v3, deliveredAtMs: at }));
  const p = byLabel(s, /St\. Louis/).picks[0];
  assert.equal(p.odds.decimal, 1.740741); assert.equal(p.odds.book, "DraftKings"); assert.equal(p.odds.at, "2026-12-02T22:26:41Z");
  assert.equal(m.evText(p), "+4.44%");
  assert.ok(p.cautions.some((c) => /Recovered from the verified Markdown/.test(c.k)));
});

test("explicit insufficient-evidence decision: NO BET with the stated reason, no promoted market", () => {
  const j = JSON.parse(json);
  j.reports[0].primary = { decision: "insufficient-evidence", why: "Sources unavailable for a primary" };
  j.reports[0].eventVerdict = "NO BET";
  const v3 = m.bundlesFromText(JSON.stringify(j))[0];
  assert.deepEqual(m.validateBundle(v3, at).errors, []);
  const s = m.reportPicks(m.buildDoc(md, [], { v3, deliveredAtMs: at }));
  const x = s.events.find((e) => e.e.eventId === j.reports[0].event.id);
  assert.equal(x.status, "nobet"); assert.equal(x.noBet.verdict, "NO BET"); assert.equal(x.noBet.reason, "Sources unavailable for a primary");
  assert.equal(x.picks.length, 0);
  assert.ok(!s.events.some((e) => e.picks.some((p) => /both teams/i.test(p.market))));
});

test("Market filter groups: an NHL game total is Game totals, never sets/games", () => {
  const v3 = m.bundlesFromText(json)[0];
  const s = m.reportPicks(m.buildDoc(md, [], { v3, deliveredAtMs: at }));
  assert.deepEqual(s.events.map((x) => m.marketGroup(x.picks[0])).sort(), ["handicap", "totals", "winner"]);
  assert.equal(m.marketGroup({ market: "Game total", kind: undefined, prop: false }), "totals");
  assert.equal(m.marketGroup({ market: "Montreal Canadiens team total", prop: false }), "team-totals");
  // original precision everywhere the EV is printed
  const p = byLabel(s, /St\. Louis/).picks[0];
  assert.match(m.valueText(t, p), /\+4\.44%/);
});
