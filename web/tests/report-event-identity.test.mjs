// Synthetic serialization regressions for the path-prefixed identities recorded
// in the December 24 customer PDF. These are not the customer's private artifacts.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const folder = mkdtempSync(join(tmpdir(), "imd-event-identity-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const built = await build({ stdin: { contents: `
  export { buildDoc, parseMarkdown, v3Checks } from "./src/reportdoc";
  export { reportPicks } from "./src/toppicks";
  export { validateBundle } from "./src/engine/report";
`, resolveDir: fileURLToPath(new URL("../", import.meta.url)), loader: "ts" }, bundle: true,
  format: "esm", platform: "node", write: false, logLevel: "error" });
const file = join(folder, "reader.mjs");
writeFileSync(file, built.outputFiles[0].text);
const { buildDoc, parseMarkdown, v3Checks, validateBundle, reportPicks } = await import(pathToFileURL(file));

const schema = "imd-picks.report/5", start = "2026-12-25T19:00:00Z", at = "2026-12-24T10:00:00Z";
const deliveredAtMs = Date.parse("2026-12-24T11:00:00Z");
const paths = ["hockey/nhl", "football/nfl", "football/nfl", "football/nfl", "football/nfl", "football/nfl", "basketball/nba", "basketball/nba", "research/boxing"];
function fixture(path = paths[0], i = 0) {
  const research = path.startsWith("research/"), provider = research ? "research" : "espn";
  const id = research ? `r-${"a".repeat(64)}` : String(990000001 + i);
  const label = `Synthetic Away ${i + 1} at Synthetic Home ${i + 1}`;
  const url = `https://example.org/synthetic/${i}`;
  const data = research ? { categoryId: "boxing", categoryName: "Boxing", categoryKind: "sport", sourceUrl: url,
    market: "Match winner", period: "Full event", selection: "Synthetic Away" } : undefined;
  const known = { label, espnId: id, eventId: `${research ? "boxing" : path.split("/")[0]}:${provider}:${id}`, path, start, research: data };
  const report = { schema, reportId: `synthetic-${i}`, modelVersion: "offline-test", createdAt: at,
    event: { id: `${path}:${provider}:${id}`, sport: research ? "boxing" : path.split("/")[0], name: label, start,
      participants: [{ id: "a", name: "Synthetic Away" }, { id: "b", name: "Synthetic Home" }] },
    markets: [{ id: "winner", kind: "winner", label: "Match winner", period: "Full event", settlement: "Full win or loss; no push",
      outcomes: [{ id: "a", label: "Synthetic Away", p: .6, interval: [.5, .7], price: { decimal: 1.8, book: "Synthetic fixture book", observedAt: at, url }, breakEven: 1 / 1.8, ev: .6 * 1.8 - 1 },
        { id: "b", label: "Synthetic Home", p: .4, interval: [.3, .5], price: { decimal: 2.25, book: "Synthetic fixture book", observedAt: at, url }, breakEven: 1 / 2.25, ev: .4 * 2.25 - 1 }],
      mostLikely: "a", bestValue: null, confidence: "medium", evidenceQuality: "moderate", verdict: "probability-only",
      supporting: ["Synthetic supporting observation"], opposing: ["Synthetic counter-evidence"], risks: ["No independently observed odds"] }],
    primary: { marketId: "winner", outcomeId: "a", why: "Synthetic declared primary reason" }, overallRisk: "HIGH",
    alternatives: [{ rank: 2, marketId: "winner", outcomeId: "b", why: "Synthetic declared alternative reason" }],
    coverage: [{ market: "Match winner", status: "analysed", reason: "Synthetic fixture" }],
    sources: [{ url, fetchedAt: at, kind: "schedule" }], agents: [{ role: "reviewer", model: "offline-test", participated: true }],
    timing: "pre-event", disclaimer: "Synthetic regression fixture; no guarantee.",
    ...(research ? { requestReview: { sourceUrl: url, verification: "verified", verifiedStart: start, verificationUrl: url,
      market: data.market, period: data.period, selection: data.selection, coverage: "analysed", reason: "Synthetic verified fixture", marketId: "winner", outcomeId: "a" } } : {}) };
  const markdown = `## ${i + 1}. ${label}: event ${report.event.id}, start ${start}\n\nSynthetic original research notes.\n`;
  return { report, known, markdown };
}
const bundle = reports => ({ schema, reports });
const options = known => ({ known, deliveredAtMs });

test("nine full-path identities recover exactly nine original picks without changing strict delivery or raw artifacts", () => {
  const all = paths.map(fixture), reports = all.map(x => x.report), known = all.map(x => x.known);
  const b = { ...bundle(reports), summary: { rankedEventIds: reports.map(r => r.event.id).reverse() } };
  const md = all.map(x => x.markdown).join("\n"), original = JSON.stringify(b);
  const strictOptions = { requireComplete: true, purchased: known.map(x => x.espnId), purchasedPaths: paths, maxEvents: 9,
    researchRequests: known.filter(k => k.research).map(k => ({ ...k, id: k.espnId, provider: "research", league: "Boxing" })) };
  const strictBefore = validateBundle(b, deliveredAtMs, strictOptions).errors;
  assert.equal(v3Checks(b, options(known)).filter(errors => errors.length).length, 9);
  assert.equal(parseMarkdown(md, known).problems.length, 9);
  const doc = buildDoc(md, [], { v3: b, ...options(known) });
  assert.equal(doc.problems, undefined);
  assert.deepEqual([doc.events.length, doc.delivered, doc.purchased], [9, 9, 9]);
  for (const [i, event] of doc.events.entries()) {
    assert.equal(event.eventId, known[i].eventId);
    assert.equal(event.canon.source, "json");
    assert.equal(event.canon.picks[0].selection, "Synthetic Away");
    assert.equal(event.canon.picks[0].p, .6);
    assert.equal(event.canon.overallRisk, "HIGH");
    assert.equal(event.canon.picks[0].decimal, 1.8);
    assert.equal(event.canon.picks[0].book, "Synthetic fixture book");
    assert.equal(event.canon.picks[0].at, at);
    assert.equal(event.canon.picks[0].confidence, "medium");
    assert.deepEqual(event.canon.picks.map(p => [p.rank, p.key, p.p]), [[1, "winner/a", .6], [2, "winner/b", .4]]);
    assert.ok(event.notes.some(n => n.label === "Event identity format"));
    assert.match(event.md, /Synthetic original research notes/);
  }
  assert.deepEqual(reportPicks(doc).events.map(e => e.e.eventId), known.map(k => k.eventId).reverse(), "the original event ranking survives namespace recovery");
  assert.equal(JSON.stringify(b), original);
  assert.deepEqual(validateBundle(b, deliveredAtMs, strictOptions).errors, strictBefore);
});

test("path normalization requires the exact unique purchased path, id, matchup, start and scheduled sport", () => {
  for (const change of [
    x => { x.known.path = "hockey/other"; }, x => { x.known.espnId = "990000002"; },
    x => { x.known.label = "Different Away at Different Home"; }, x => { x.known.start = "2026-12-26T19:00:00Z"; },
    x => { delete x.known.start; }, x => { x.report.event.sport = "basketball"; },
    x => { x.report.event.id = "research/boxing:espn:990000001"; },
  ]) {
    const x = fixture();change(x);
    const doc = buildDoc(undefined, [], { v3: bundle([x.report]), ...options([x.known]) });
    assert.ok(doc.problems?.some(p => p.includes("failed validation")), change.toString());
    assert.ok(reportPicks(doc).events.every(e => e.picks.length === 0), change.toString());
  }
  const x = fixture();
  for (const known of [[], [x.known, { ...x.known }]]) {
    const doc = buildDoc(undefined, [], { v3: bundle([x.report]), ...options(known) });
    // Without a purchased identity, a path-prefixed report must not reach canonical projection.
    assert.ok(reportPicks(doc).events.every(e => e.picks.length === 0));
  }
});

test("identity recovery cannot hide malformed forecasts, sources, or customer verification", () => {
  for (const corrupt of [
    r => { r.markets[0].outcomes[0].p = 1.2; }, r => { r.markets[0].outcomes[0].interval = [.8, .9]; },
    r => { r.primary.outcomeId = "missing"; }, r => { r.sources[0].url = "javascript:invalid()"; },
    r => { delete r.requestReview; }, r => { r.requestReview.sourceUrl = "https://example.org/unrelated"; },
  ]) {
    const x = fixture("research/boxing");corrupt(x.report);
    const b = bundle([x.report]), original = JSON.stringify(b);
    const doc = buildDoc(x.markdown, [], { v3: b, ...options([x.known]) });
    assert.equal(doc.events.length, 1, corrupt.toString());
    assert.equal(doc.events[0].eventId, x.known.eventId);
    assert.ok(doc.problems.some(p => p.includes("failed validation")));
    assert.equal(reportPicks(doc).events[0].picks.length, 0);
    assert.equal(JSON.stringify(b), original);
  }
});

test("missing paid customer claims still block a recovered boxing identity", () => {
  const x = fixture("research/boxing");delete x.known.research;
  const doc = buildDoc(x.markdown, [], { v3: bundle([x.report]), ...options([x.known]) });
  assert.equal(doc.events.length, 1);
  assert.ok(doc.problems.some(p => /original request data is unavailable/.test(p)));
  assert.equal(reportPicks(doc).events[0].picks.length, 0);
});

test("a path-prefixed customer report cannot change or omit the purchased sport", () => {
  for (const sport of ["mma", "tennis", "", undefined]) {
    const x = fixture("research/boxing");x.report.event.sport = sport;
    const doc = buildDoc(x.markdown, [], { v3: bundle([x.report]), ...options([x.known]) });
    assert.ok(doc.problems.some(p => /failed validation/.test(p)));
    assert.ok(reportPicks(doc).events.every(e => e.picks.length === 0));
  }
});

test("mixed identified and id-less Markdown sections join their unique events once", () => {
  const a = fixture(paths[0], 0), b = fixture(paths[1], 1);
  a.report.event.id = a.known.eventId;b.report.event.id = b.known.eventId;
  const md = `## 1. ${a.known.label}: event ${a.known.eventId}, start ${start}\n\nFirst prose.\n\n## 2. ${b.known.label}\n\nSecond prose.\n`;
  const doc = buildDoc(md, [], { v3: bundle([a.report, b.report]), ...options([a.known, b.known]) });
  assert.equal(doc.problems, undefined);
  assert.equal(doc.events.length, 2);
  assert.match(doc.events[1].md, /Second prose/);
});

test("sport and league aliases require the same purchased provider identity before prose joins", () => {
  const x = fixture();x.report.event.id = x.known.eventId;
  const md = x.markdown.replace(`${paths[0]}:espn:`, "nhl:espn:");
  const doc = buildDoc(md, [], { v3: bundle([x.report]), ...options([x.known]) });
  assert.equal(doc.problems, undefined);assert.equal(doc.events.length, 1);
  const unrelated = md.replace("nhl:espn:", "nba:espn:");
  const bad = buildDoc(unrelated, [], { v3: bundle([x.report]), ...options([x.known]) });
  assert.ok(bad.problems.some(p => /no Markdown section matches/.test(p)));
  assert.equal(bad.events[0].md, "");
});

test("new mixed-ID fallback cannot associate different full team names sharing a nickname", () => {
  const a = fixture(paths[0], 0), b = fixture(paths[1], 1);
  a.report.event.id = a.known.eventId;b.report.event.id = b.known.eventId;
  b.report.event.name = b.known.label = "North United at South City";
  const md = `## 1. ${a.known.label}: event ${a.known.eventId}, start ${start}\n\nFirst prose.\n\n## 2. West United at East City\n\nUnrelated prose.\n`;
  const doc = buildDoc(md, [], { v3: bundle([a.report, b.report]), ...options([a.known, b.known]) });
  assert.equal(doc.events[1].md, "");
  assert.ok(doc.problems.some(p => /no Markdown section matches/.test(p)));
});

test("a recovered alias and canonical duplicate cannot produce two cards or replace the first report", () => {
  const x = fixture(), second = structuredClone(x.report);second.event.id = x.known.eventId;
  second.markets[0].outcomes[0].p = .7;second.markets[0].outcomes[1].p = .3;
  const doc = buildDoc(x.markdown, [], { v3: bundle([x.report, second]), ...options([x.known]) });
  assert.equal(doc.events.length, 1);assert.equal(doc.events[0].canon.picks[0].p, .6);
  assert.ok(doc.problems.some(p => /more than once; only the first is shown/.test(p)));
});

test("a rejected structured event retains its stable identity instead of creating a missing duplicate", () => {
  const x = fixture();x.report.event.id = x.known.eventId;x.report.markets[0].outcomes[0].p = 2;
  const doc = buildDoc(undefined, [], { v3: bundle([x.report]), ...options([x.known]) });
  assert.equal(doc.events.length, 1);assert.equal(doc.events[0].eventId, x.known.eventId);
  assert.equal(doc.events[0].missing, undefined);assert.equal(reportPicks(doc).events[0].picks.length, 0);
});

function contextualResearch(insufficient = true, context = "Synthetic Arena") {
  const x = fixture("research/boxing");
  x.report.event.participants = [{ id: "a", name: "Synthetic Away 1" }, { id: "b", name: "Synthetic Home 1" }];
  x.markdown = `## 9. [Boxing] ${x.report.event.name} | ${context}\n\nOriginal contextual research section.\n`;
  if (insufficient) {
    const reason = "Synthetic research cannot support a reliable forecast for this event.";
    x.report.primary = { decision: "insufficient-evidence", why: reason };
    x.report.markets = [];x.report.alternatives = [];
    x.report.coverage = [{ market: "Match winner", status: "unavailable", reason }];
    x.report.requestReview = { ...x.report.requestReview, coverage: "unavailable", reason };
    delete x.report.requestReview.marketId;delete x.report.requestReview.outcomeId;
  }
  return x;
}

test("an id-less research heading with context joins its exact purchase in mixed and all-idless reports", () => {
  for (const insufficient of [false, true]) for (const mixed of [false, true]) {
    const x = contextualResearch(insufficient), other = fixture("hockey/nhl", 1);
    const b = bundle(mixed ? [other.report, x.report] : [x.report]), original = JSON.stringify(b);
    const known = mixed ? [other.known, x.known] : [x.known], paid = JSON.stringify(known);
    const md = mixed ? other.markdown + x.markdown : x.markdown;
    const strictBefore = v3Checks(b, options(known));
    const doc = buildDoc(md, [], { v3: b, ...options(known) });
    assert.equal(doc.problems, undefined);
    assert.deepEqual([doc.events.length, doc.purchased, doc.delivered], [b.reports.length, b.reports.length, b.reports.length]);
    const event = doc.events.find(e => e.eventId === x.known.eventId);
    assert.match(event.md, /Original contextual research section/);
    assert.equal(event.label, `${x.report.event.name} | Synthetic Arena`, "the delivered Markdown context remains visible");
    if (insufficient) {
      assert.equal(event.canon.insufficient, true);
      assert.equal(event.canon.decisionWhy, x.report.primary.why);
      assert.deepEqual(event.canon.picks, []);
      assert.equal(reportPicks(doc).events.find(e => e.e === event).status, "nobet");
    } else {
      assert.deepEqual(event.canon.picks.map(p => [p.key, p.p, p.decimal]), [["winner/a", .6, 1.8], ["winner/b", .4, 2.25]]);
    }
    assert.equal(JSON.stringify(b), original);assert.equal(JSON.stringify(known), paid);
    assert.deepEqual(v3Checks(b, options(known)), strictBefore);
  }
});

test("research Markdown context requires complete distinct participants and one unambiguous annotation", () => {
  for (const change of [
    x => { x.report.event.participants[0].name = "Different Away 1"; },
    x => { x.report.event.participants[0].name = "Away 1"; },
    x => { x.report.event.participants[1].name = x.report.event.participants[0].name; },
    x => { x.report.event.participants.pop(); },
    x => { x.report.event.participants.push({ id: "c", name: "Third Participant" }); },
    x => { x.report.event.participants[0].name = ""; },
    x => { x.markdown = x.markdown.replace("Synthetic Away 1", "Different Away 1"); },
    ...["", "Arena | Second annotation", "Other Away vs Other Home", "Other Away at Other Home", "https://example.org/venue",
      "Arena; another fixture", "Arena / Other venue"].map(context => x => { x.markdown = contextualResearch(true, context).markdown; }),
  ]) {
    const x = contextualResearch();change(x);
    const doc = buildDoc(x.markdown, [], { v3: bundle([x.report]), ...options([x.known]) });
    const event = doc.events.find(e => e.eventId === x.known.eventId);
    assert.equal(event.md, "", change.toString());
    assert.ok(doc.problems?.some(p => p.includes("no Markdown section matches")), x.markdown);
    assert.equal(event.canon.insufficient, true, "unmatched prose does not erase the validated structured explanation");
  }
});

test("research context never overrides an explicit Markdown identity or a conflicting start", () => {
  const variants = [
    x => { x.markdown = x.markdown.replace(" | Synthetic Arena", ` | Synthetic Arena: event boxing:research:r-${"b".repeat(64)}`); },
    x => { x.markdown = x.markdown.replace(" | Synthetic Arena", " | Synthetic Arena: event hockey:espn:990000001"); },
    x => { x.markdown += "\nScheduled 2026-12-26T19:00:00Z\n"; },
  ];
  for (const change of variants) {
    const x = contextualResearch();change(x);
    const doc = buildDoc(x.markdown, [], { v3: bundle([x.report]), ...options([x.known]) });
    assert.equal(doc.events.find(e => e.eventId === x.known.eventId).md, "");
    assert.ok(doc.problems?.some(p => p.includes("no Markdown section matches")));
  }
});

test("research context respects recognized heading sports while preserving aliases, competition and body text", () => {
  for (const heading of ["MMA", "UFC", "Kickboxing", "Muay Thai", "NHL", "NBA"]) {
    const x = contextualResearch();x.markdown = x.markdown.replace("[Boxing]", `[${heading}]`);
    const doc = buildDoc(x.markdown, [], { v3: bundle([x.report]), ...options([x.known]) });
    assert.equal(doc.events.find(e => e.eventId === x.known.eventId).md, "", heading);
    assert.ok(doc.problems?.some(p => p.includes("no Markdown section matches")), heading);
  }
  for (const heading of ["", "Boxing", "Boxe", "Boxeo", "Pugilato", "Synthetic Promotion"]) {
    const x = contextualResearch();x.known.league = "Synthetic Promotion";
    x.markdown = x.markdown.replace("[Boxing] ", heading ? `[${heading}] ` : "")
      .replace("Original contextual research section.", "Original contextual research section.\nA second body line stays intact.");
    const doc = buildDoc(x.markdown, [], { v3: bundle([x.report]), ...options([x.known]) });
    assert.equal(doc.problems, undefined, heading);
    assert.equal(doc.events.length, 1, heading);
    assert.match(doc.events[0].md, /A second body line stays intact\./);
    assert.equal(doc.events[0].canon.decisionWhy, x.report.primary.why);
  }
});

test("research section context preserves all paid-identity and request-review checks", () => {
  for (const change of [
    x => { x.known.path = "research/mma"; },
    x => { x.known.espnId = `r-${"b".repeat(64)}`; },
    x => { x.known.start = "2026-12-26T19:00:00Z"; },
    x => { x.report.event.sport = "mma"; },
    x => { x.report.requestReview.sourceUrl = "https://example.org/different-source"; },
    x => { x.report.requestReview.market = "Different requested market"; },
    x => { delete x.report.requestReview; },
    x => { delete x.known.research; },
  ]) {
    const x = contextualResearch();change(x);
    const doc = buildDoc(x.markdown, [], { v3: bundle([x.report]), ...options([x.known]) });
    assert.ok(doc.problems?.some(p => p.includes("failed validation")), change.toString());
    assert.ok(doc.events.every(e => !e.canon?.insufficient), change.toString());
  }
  const x = contextualResearch();
  const ambiguous = buildDoc(x.markdown, [], { v3: bundle([x.report]), ...options([x.known, { ...x.known }]) });
  assert.ok(ambiguous.problems?.some(p => p.includes("failed validation")));
  assert.ok(ambiguous.events.every(e => !e.canon?.insufficient));
});

test("purchased research and scheduled names still require an exact match", () => {
  for (const path of ["hockey/nhl", "research/boxing"]) {
    const x = fixture(path);x.known.label += " | Synthetic Arena";
    x.report.event.participants = [{ id: "a", name: "Synthetic Away 1" }, { id: "b", name: "Synthetic Home 1" }];
    const doc = buildDoc(x.markdown, [], { v3: bundle([x.report]), ...options([x.known]) });
    assert.ok(doc.problems?.some(p => p.includes("failed validation")));
    assert.ok(reportPicks(doc).events.every(e => e.picks.length === 0));
  }
});
