// V16.5 regressions: the payment blocker found on 2026-12-01 (preview runtime file without a Worker URL; deployed Worker
// built before V16.4: /capacity without mode/at, POST /admission/check answering 405), the API audit (Big Balls Data and
// SportStatsAPI removed, TheSportsDB volleyball added) and the committed runtime file.
// Run from web/: node --test tests/v165.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v165-"));
const load = async (rel) => { const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" }); const f = join(dir, rel.replace(/\W+/g, "_") + ".mjs"); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href); };
const K = await load("../src/capacity.ts");
const O = await load("../src/orders.ts");
const C = await load("../src/config.ts");
const S = await load("../worker/src/schedule.ts");

// The exact /capacity body the deployed Worker answered on 2026-12-01 (curl, recorded in README V16.5).
const DEPLOYED = { accepting: false, reasons: ["payments-switched-off", "verifier-key-not-configured", "keeper-not-running"], queue: 0, maxOpen: 8, lastPassAt: null, verifierEth: null, escrow: "0xa1988b43DaFB75f25aDFaa6752BdC5d966038E98", chainId: 1 };

test("V16.5: the deployed pre-V16.4 Worker is diagnosed as outdated and never opens payment", () => {
  const now = Date.now();
  const c = K.parseCapacity(DEPLOYED, now);
  assert.equal(c.accepting, false);
  assert.ok(c.reasons.includes("worker-outdated"), "outdated build named");
  assert.equal(K.capacityOpen(c, now), false);
  // Even an old Worker claiming accepting without mode stays closed.
  assert.equal(K.capacityOpen(K.parseCapacity({ accepting: true, reasons: [], queue: 0, maxOpen: 8, at: now }, now), now), false);
  // The current Worker's answer (mode atomic) opens.
  assert.equal(K.capacityOpen(K.parseCapacity({ accepting: true, reasons: [], queue: 0, maxOpen: 8, at: now, mode: "atomic" }, now), now), true);
});

test("V16.5: an admission route answering 405/404 is 'unavailable' (outdated Worker), never a refusal of the selection", async () => {
  for (const status of [405, 404]) {
    const r = await O.admissionCheck('{"objective":"x"}', "https://w.example", async () => new Response(JSON.stringify({ error: "method not allowed" }), { status }));
    assert.equal(r.ok, false); assert.equal(r.unavailable, true); assert.match(r.reason, /outdated Worker build/);
  }
  const blocked = await O.admissionCheck('{"objective":"x"}', "https://w.example", async () => new Response(JSON.stringify({ error: "too_large", detail: "too big" }), { status: 413 }));
  assert.equal(blocked.unavailable, false, "a real refusal stays a refusal");
});

test("V16.5: the committed runtime file names the settlement Worker and parses", () => {
  const j = JSON.parse(readFileSync(join(here, "../public/imd-runtime.json"), "utf8"));
  assert.deepEqual(C.parseRuntime(j), { workerUrl: "https://imd-picks-settlement.shytoshisotama.workers.dev", paidResearchOpen: true });
});

test("V16.5: volleyball is synced from TheSportsDB; removed feeds have no Worker env", () => {
  assert.equal(S.TSDB_SPORTS.volleyball, "Volleyball");
  const ev = S.parseTsdb("volleyball", { events: [{ idEvent: "2553034", strEvent: "VfB Friedrichshafen vs VC Olympia Berlin", strLeague: "German Volleyball Bundesliga", strHomeTeam: "VfB Friedrichshafen", strAwayTeam: "VC Olympia Berlin", strTimestamp: "2026-12-05T16:00:00", strStatus: "Not Started" }] }, "2026-12-01T00:00:00Z");
  assert.equal(ev.length, 1); assert.equal(ev[0].id, "volleyball:tsdb:2553034"); assert.equal(ev[0].startUtc, "2026-12-05T16:00:00.000Z");
  const src = readFileSync(join(here, "../worker/src/index.ts"), "utf8");
  assert.ok(!/BBS_API_KEY|SPORTSTATS_KEY/.test(src));
});
