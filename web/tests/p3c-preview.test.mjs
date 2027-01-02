// Offline only: node --test tests/p3c-preview.test.mjs (from web/).
// P3C_COMPARISON=1 adds the measured matrix summary to the test diagnostics.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadTs } from "./helpers/load-ts.mjs";
import {
  P3C_PREVIEW, previewP3c, render, templateHash, fill, REPORT_LANGS,
} from "../research/p3c-preview.mjs";
import {
  comparisonCases, compareP3cCase, summarizeComparisons, syntheticSlip,
} from "../research/p3c-compare.mjs";

const memory = new Map();
globalThis.localStorage ??= {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
};
globalThis.document ??= { documentElement: {} };
const originalFetch = globalThis.fetch;
let networkAttempts = 0;
globalThis.fetch = async () => {
  networkAttempts += 1;
  throw new Error("Network is disabled in the offline P3c preview checks.");
};
after(() => { globalThis.fetch = originalFetch; });

// The app's real functions and real viem selection hashes, with no wallet or RPC
// operation invoked. The existing loader bundles only into its temporary folder.
const orders = await loadTs(fileURLToPath(new URL("../src/orders.ts", import.meta.url)));

test("P3c preserves the published core and template fingerprints", () => {
  const source = readFileSync(new URL("../research/p3c-preview.mjs", import.meta.url), "utf8");
  const begin = "// BEGIN PUBLISHED P3C CORE\n";
  const end = "// END PUBLISHED P3C CORE\n";
  const core = source.slice(source.indexOf(begin) + begin.length, source.indexOf(end));
  assert.equal(createHash("sha256").update(core).digest("hex"), P3C_PREVIEW.publishedCoreSha256);
  assert.equal(templateHash(), P3C_PREVIEW.publishedTemplateSha256);
  assert.equal(P3C_PREVIEW.submissionAllowed, false);
});

test("720 long-name cases fit the actual validator and preserve actual selection IDs", (t) => {
  const cases = comparisonCases();
  assert.equal(cases.length, 720);
  const rows = cases.map((entry) => compareP3cCase(orders, entry));
  const summary = summarizeComparisons(rows);
  assert.deepEqual(summary.failures, []);
  assert.equal(summary.compatible, 720);
  assert.ok(rows.every((row) => row.sameSelectionIds));
  if (process.env.P3C_COMPARISON === "1") t.diagnostic(JSON.stringify(summary, null, 2));
});

test("German orders use the live validator at every tier without changing the published P3c fixture", () => {
  assert.equal(orders.REPORT_LANGS.de,"German");
  for(const n of [1,4,5,9,10,14]){
    const games=syntheticSlip(n,{longNames:false});
    const body=orders.jobBody(games,"","","de").body;
    assert.equal(orders.validatePayload(body,n),null);
    assert.match(JSON.parse(body).objective,/Report language: German \(de\)/);
    assert.deepEqual(JSON.parse(body).outputs,orders.JOB_OUTPUTS);
    assert.deepEqual(orders.selectionIdsOfBody(body),orders.selectionIdsOfBody(orders.jobBody(games).body));
  }
});
test("all published P3c language keys and tier boundaries retain the native chain and artifacts", () => {
  assert.deepEqual({...REPORT_LANGS,de:'German'}, orders.REPORT_LANGS);
  for (const lang of Object.keys(REPORT_LANGS)) for (const n of [1, 5, 14]) {
    const games = syntheticSlip(n, { longNames: false });
    const result = compareP3cCase(orders, { id: n + "/" + lang, games, options: { lang } });
    assert.deepEqual(result.problems, [], result.id);
    const body = JSON.parse(previewP3c(games, { lang }).body);
    if (lang !== "en") assert.ok(body.objective.includes("Report language: " + REPORT_LANGS[lang] + " (" + lang + ")"));
    assert.deepEqual(body.outputs, orders.JOB_OUTPUTS);
  }
  for (let n = 1; n <= 14; n += 1) {
    const preview = previewP3c(syntheticSlip(n, { longNames: false }));
    assert.equal(orders.validatePayload(preview.body, n), null);
    const [tier, price] = n <= 4 ? [1, "1"] : n <= 9 ? [2, "1.5"] : [3, "2"];
    assert.ok(JSON.parse(preview.body).objective.includes("Tier " + tier + " (customer paid " + price + " IMD)."));
  }
});

test("provider identities, card caveats, follow-up normalization and repeat IDs survive actual readers", () => {
  const games = syntheticSlip(5, { longNames: false });
  games[0].cardSource = "synthetic-card-opening";
  games[1].label = 'Synthetic "Away" at Home 🏒';
  const options = { question: "  Which\n assumption\t matters?  ", lang: "hi", attempt: 2 };
  const result = compareP3cCase(orders, { id: "reader-details", games, options });
  assert.deepEqual(result.problems, []);
  const preview = previewP3c(games, options);
  assert.match(preview.body, /card opening, bout time pending/);
  assert.equal(orders.questionOf(preview.body), "Which assumption matters?");
  const first = previewP3c(games, { ...options, attempt: 1 });
  const otherQuestion = previewP3c(games, { ...options, question: "Another question?" });
  assert.notEqual(orders.selectionIdOfBody(first.body), orders.selectionIdOfBody(preview.body));
  assert.notEqual(orders.selectionIdOfBody(otherQuestion.body), orders.selectionIdOfBody(preview.body));
});

test("the actual 6999-character boundary passes and 7000 fails without truncation", (t) => {
  const games = syntheticSlip(14);
  const options = { question: "ह".repeat(280), feedback: "hockey 80 65/60;football 42 55/50", lang: "hi", attempt: 2 };
  const base = previewP3c(games, options);
  assert.equal(base.fits, true);
  const room = 6999 - base.limits.chars;
  assert.ok(room >= 0);
  const expanded = structuredClone(games);
  expanded[0].label += "x".repeat(room);
  const atLimit = previewP3c(expanded, options);
  assert.equal(atLimit.fits, true);
  assert.equal(atLimit.limits.chars, 6999);
  assert.equal(orders.validatePayload(atLimit.body, 14), null);
  assert.ok(orders.eventsOfBody(atLimit.body).some((event) => event.label === expanded[0].label));
  expanded[0].label += "x";
  const oversized = previewP3c(expanded, options);
  assert.equal(oversized.fits, false);
  assert.equal(oversized.limits.chars, 7000);
  assert.equal(Object.hasOwn(oversized, "body"), false);
  assert.equal(oversized.submissionAllowed, false);
  if (process.env.P3C_COMPARISON === "1") t.diagnostic("14-event stress headroom before added label text: " + room + " code points.");
});

test("the preview makes coupon, question and language departures explicit", () => {
  const games = syntheticSlip(1, { longNames: false });
  const longQuestion = "x".repeat(281);
  assert.equal(orders.jobBody(games, longQuestion).question.length, 280);
  assert.throws(() => previewP3c(games, { question: longQuestion }));
  assert.equal(orders.jobBody(games, "x".repeat(400), "", "en", 1, true).question.length, 400);
  assert.throws(() => previewP3c(games, { coupon: true }), /does not support coupon/);
  assert.throws(() => previewP3c(games, { coupon: "true" }), /must be boolean/);
  assert.throws(() => previewP3c(games, { unknownOption: true }), /Unsupported P3c preview option/);
  assert.doesNotMatch(JSON.parse(orders.jobBody(games, "", "", "zz").body).objective, /Report language/);
  assert.throws(() => previewP3c(games, { lang: "zz" }));
  // Preserve this upstream limitation in the record: JavaScript's positional
  // renderer ignores an extra coupon argument. The guarded API must be used.
  assert.equal(render(games, "", "", "en", 1, true).fits, true);
});

test("P3c refuses ambiguous or unsupported identities instead of changing them", () => {
  const games = syntheticSlip(2, { longNames: false, reverse: false });
  games[1].espnId = games[0].espnId;
  const current = orders.jobBody(games);
  assert.equal(orders.validatePayload(current.body, 2), null);
  assert.equal(orders.eventsOfBody(current.body).length, 2);
  assert.throws(() => previewP3c(games), "Published core is stricter than path+provider-ID identity.");
  const unknown = syntheticSlip(1, { longNames: false });
  unknown[0].league = { name: "Synthetic Unmapped", path: "unknown/league", sport: "Unmapped" };
  assert.throws(() => previewP3c(unknown), /unmapped sport/);
  const duplicateKeys = syntheticSlip(2);
  duplicateKeys[1].key = duplicateKeys[0].key;
  assert.throws(() => previewP3c(duplicateKeys));
});

test("source-reviewed input failures and digit-bearing template tokens stay closed", () => {
  const games = syntheticSlip(1, { longNames: false });
  for (const badGames of [null, {}, [], syntheticSlip(15)]) assert.throws(() => previewP3c(badGames));
  for (const options of [null, [], { question: null }, { feedback: 1 }, { attempt: 0 }, { attempt: 1.5 }, { attempt: -1 }]) {
    assert.throws(() => previewP3c(games, options));
  }
  for (const question of ["Fresh research request #9", "Show {FACTORS3}", "x".repeat(279) + "🏒", "\uD800"]) {
    assert.throws(() => previewP3c(games, { question }));
  }
  for (const label of ["Away\nFake row", "Away {NAME}", "Fresh research request #9", "Away | starts 2027-01-01T20:00Z"]) {
    const invalid = structuredClone(games); invalid[0].label = label;
    assert.throws(() => previewP3c(invalid));
  }
  for (const start of ["2027-02-30T20:00:00Z", "2027-01-01T20:00:00", "not-a-date"]) {
    const invalid = structuredClone(games); invalid[0].start = start;
    assert.throws(() => previewP3c(invalid));
  }
  assert.equal(fill("{FACTORS3}", { FACTORS3: "NHL goalie GSAx" }), "NHL goalie GSAx");
  assert.throws(() => fill("{FACTORS3}"), /unknown FACTORS3/);
  assert.throws(() => fill("{UNKNOWN9}", { UNKNOWN9: "oops" }), /unexpected field UNKNOWN9/);
});

test("preview payloads do not inherit feed odds and retain the research-only evidence duties", () => {
  const games = syntheticSlip(14, { longNames: false });
  games[0].odds = { provider: "SyntheticNeverCopy", home: -155, away: 135 };
  games[12].league = { name: "NFL", path: "football/nfl", sport: "NFL" };
  const preview = previewP3c(games, { feedback: "hockey 80 65/60;cricket 50 55/50" });
  assert.equal(preview.submissionAllowed, false);
  assert.doesNotMatch(preview.body, /SyntheticNeverCopy|cricket 50 55\/50|NO BET/);
  for (const text of ["GSAx", "EPA/play", "pace", "non-winner", "No edge demonstrated", "publishedAt", "fresh quote at freeze", "positive conservative EV", "hockey 80 65/60"]) {
    assert.ok(preview.body.includes(text), text);
  }
  assert.equal(networkAttempts, 0);
});


test("UTC formatting equivalence does not hide an altered kickoff", () => {
  const games = syntheticSlip(1, { longNames: false });
  const changed = { ...orders, eventsOfBody(body) { return orders.eventsOfBody(body).map(e => ({ ...e, start: new Date(Date.parse(e.start) + 60000).toISOString() })); } };
  const result = compareP3cCase(changed, { id: "shifted-kickoff", games });
  assert.ok(result.problems.includes("Current parsed event identities differ."));
  assert.ok(result.problems.includes("P3c parsed event identities differ."));
});
