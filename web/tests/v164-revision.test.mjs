// V16.4 revision regressions (frontend): one block per reviewer finding. SIMULATED: the chain is a read-only stub, ESPN
// answers are local fixtures; nothing is fetched or sent. Run from web/: node --test tests/v164-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { keccak256, stringToHex } from "viem";

const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v164r-"));
let seq = 0;
const load = async (rel) => { const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" }); const f = join(dir, `${rel.replace(/\W+/g, "_")}_${seq++}.mjs`); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href); };
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.document ??= { documentElement: {} };

const O = await load("../src/orders.ts");
const co = await load("../src/engine/checkout.ts");
const F = await load("../src/feed.ts");

test("finding 8972269d: a legacy order keyed by the old start time is found after the provider moves kickoff", async () => {
  const game = (start) => ({ key: "hockey/nhl:401900001", label: "Vancouver Canucks vs Boston Bruins", league: { name: "NHL", path: "hockey/nhl", sport: "NHL" }, start, espnId: "401900001", competitors: [] });
  const old = O.jobBody([game("2026-12-05T19:00:00.000Z")]), moved = O.jobBody([game("2026-12-05T21:00:00.000Z")]);
  assert.equal(old.slipId, moved.slipId, "stable key unchanged by the reschedule");
  assert.notEqual(old.legacySlipIds[0], moved.legacySlipIds[0], "the timed legacy key changes with the start");
  const CUSTOMER = "0x000000000000000000000000000000000000c057", RID = "0x" + "77".repeat(32);
  const legacyCid = co.clientOrderIdOf(old.legacySlipIds[0]); // the order was paid under the pre-revision timed key
  const bodyHex = stringToHex(old.body);
  const reads = [];
  const pc = {
    readContract: async ({ functionName, args }) => {
      reads.push(functionName);
      if (functionName === "quote") return [10n ** 18n, 5n * 10n ** 17n, 5n * 10n ** 18n, 0n];
      if (functionName === "payTo") return co.SWARM_TREASURY;
      if (functionName === "requestOf") return co.clientOrderIdOf(old.legacySlipIds[0]) === args[1] ? RID : "0x" + "0".repeat(64);
      if (functionName === "orderCount") return 1n;
      if (functionName === "orderIdsOf") return [RID];
      if (functionName === "orders") return [CUSTOMER, 1, 1_796_000_000, 10n ** 18n, legacyCid, keccak256(bodyHex)];
      throw new Error(functionName);
    },
    getBlock: async () => ({ number: 30_000_000n, timestamp: 1_796_000_600n }),
    getLogs: async ({ event }) => (event.name === "Purchased" ? [{ blockNumber: 29_999_950n }] : event.name === "Requested" ? [{ args: { body: bodyHex } }] : []),
  };
  // Reproduction: without recovery, only the timed key is tried and the moved fixture misses the paid order.
  const before = await co.quote(pc, CUSTOMER, 1, moved.slipId, moved.legacySlipIds);
  assert.equal(before.existing, null);
  // Fixed: the wallet's own committed bodies are mapped to their stable fixture ids.
  const after = await co.quote(pc, CUSTOMER, 1, moved.slipId, moved.legacySlipIds, { idOfBody: O.selectionIdOfBody, cache: new Map() });
  assert.equal(after.existing, RID, "the same paid order is found at 21:00");
  assert.equal((await co.quote(pc, CUSTOMER, 1, old.slipId, old.legacySlipIds)).existing, RID, "19:00 still found directly");
  // An intentional fresh order (attempt 2) has its own key and is not blocked by the recovered order.
  const fresh = O.jobBody([game("2026-12-05T21:00:00.000Z")], "", "", "en", 2);
  assert.equal((await co.quote(pc, CUSTOMER, 1, fresh.slipId, fresh.legacySlipIds, { idOfBody: O.selectionIdOfBody, cache: new Map() })).existing, null);
  // A log whose bytes do not match the order's committed bodyHash never maps an order: checkout stays closed (throws).
  const forged = { ...pc, getLogs: async ({ event }) => (event.name === "Purchased" ? [{ blockNumber: 1n }] : [{ args: { body: stringToHex(moved.body) } }]) };
  await assert.rejects(co.quote(forged, CUSTOMER, 1, moved.slipId, moved.legacySlipIds, { idOfBody: O.selectionIdOfBody, cache: new Map() }), /could not be verified/);
});

test("finding 20a14721: ESPN fixtures carry their verified venue country for the Country filter and search", async () => {
  const tennis = { id: 900, sport: "Tennis", name: "WTA", path: "tennis/wta", teams: false };
  const ufc = { id: 901, sport: "MMA", name: "UFC", path: "mma/ufc", teams: false };
  const pre = { type: { state: "pre" } };
  const t = F.parse({ events: [{ id: "1", name: "Open Angers Arena Loire", groupings: [{ competitions: [{ id: "11", date: "2026-12-03T10:00Z", status: pre, venue: { fullName: "Angers, France" }, competitors: [{ athlete: { displayName: "Mina Hodzic" } }, { athlete: { displayName: "Samira De Stefano" } }] }] }] }] }, tennis);
  assert.equal(t[0].label, "Mina Hodzic vs Samira De Stefano"); assert.equal(t[0].country, "France");
  const u = F.parse({ events: [{ id: "2", name: "UFC Fight Night", competitions: [
    { id: "21", date: "2026-12-13T20:00Z", status: pre, venue: { fullName: "anb Arena", address: { city: "Riyadh", country: "Saudi Arabia" } }, competitors: [{ athlete: { displayName: "A One" } }, { athlete: { displayName: "B Two" } }] },
    { id: "22", date: "2026-12-06T03:00Z", status: pre, venue: { fullName: "Meta APEX", address: { city: "Las Vegas", state: "NV", country: "USA" } }, competitors: [{ athlete: { displayName: "C Three" } }, { athlete: { displayName: "D Four" } }] },
    { id: "23", date: "2026-12-06T04:00Z", status: pre, venue: { fullName: "Some Hall" }, competitors: [{ athlete: { displayName: "E Five" } }, { athlete: { displayName: "F Six" } }] }] }] }, ufc);
  assert.deepEqual(u.map((g) => g.country), ["Saudi Arabia", "USA", undefined], "explicit country only; no guess without one");
  const epl = F.parse({ events: [{ id: "3", competitions: [{ id: "31", date: "2026-12-06T15:00Z", status: pre, venue: { fullName: "Anfield" }, competitors: [{ homeAway: "home", team: { displayName: "Liverpool" } }, { homeAway: "away", team: { displayName: "Everton" } }] }] }] }, { id: 902, sport: "Football", name: "Premier League", path: "soccer/eng.1", teams: true });
  assert.equal(epl[0].country, "England", "single-country domestic league fallback");
  const S = await load("../src/search.ts");
  assert.ok(S.countriesOfGame(t[0]).includes("france"));
  // The selector shows the Country menu whenever any fixture of the sport has a country (games.tsx).
  assert.match(readFileSync(join(here, "../src/games.tsx"), "utf8"), /countries\.length > 0[\s\S]{0,400}All countries|All countries/);
});

test("finding eb958ea3: French checkout, outage, private-report and fallback strings are translated", async () => {
  const I = await load("../src/i18n.ts");
  I.setLang("fr");
  assert.equal(I.tr("Live admission check unavailable. Nothing was charged."), "Vérification de l'admission indisponible. Aucun montant n'a été débité.");
  for (const k of ["Private research", "This report is private to the wallet that paid for it. Connect that wallet to open it.", "In English", "Payments are switched off by the operator", "What this approval allows", "Ethereum Mainnet (chain 1)", "Sources for this forecast"])
    assert.notEqual(I.tr(k), k, k);
  assert.equal(I.tr("In English"), "En anglais");
  const A = readFileSync(join(here, "../src/atomic.tsx"), "utf8");
  assert.match(A, /reasonText\(t, x\)/, "capacity reason codes are localized with the original code kept");
});

test("finding ff476b0d: the PDF labels English fallback fields next to the text they cover", () => {
  const P = readFileSync(join(here, "../src/reportpdf.ts"), "utf8");
  for (const f of ["support", "against", "risks"]) assert.match(P, new RegExp(`enTag\\("${f}"\\)`), f);
  assert.match(P, /en\("explanation"\)[^\n]*In English: the report has no translation of this text/);
});
