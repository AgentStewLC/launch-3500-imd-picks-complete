// V16.4 revision regressions (Worker). SIMULATED: D1 is the local shim, gateways are local fixtures; nothing is fetched
// from the network and nothing is sent on chain. Run: cd web && node --test worker/test/
import test from "node:test";
import assert from "node:assert/strict";
import { sha256, stringToBytes } from "viem";
import { parseTsdb, tsdbLive } from "../src/schedule.ts";
import { archiveResult } from "../src/keeper.ts";
import { Store } from "../src/store.ts";
import { checkoutToArchive, markArchive } from "../src/checkout.ts";
import worker from "../src/index.ts";
import { d1 } from "./d1-shim.mjs";
import { authFor } from "./session-helper.mjs";

test("finding 493ad6d5: cancelled / postponed TheSportsDB fixtures never enter the schedule", () => {
  const row = { idEvent: "127", strEvent: "Boxer One vs Boxer Two", strLeague: "Professional Boxing", strHomeTeam: "Boxer One", strAwayTeam: "Boxer Two", strTimestamp: "2026-12-05T20:00:00", strSport: "Fighting" };
  assert.deepEqual(parseTsdb("boxing", { events: [{ ...row, strStatus: "Cancelled", strPostponed: "yes" }] }, "2026-12-01T00:00:00Z"), []);
  for (const strStatus of ["Cancelled", "Postponed", "Abandoned", "Match Finished", "FT", "Suspended", "AWD"]) assert.equal(tsdbLive({ strStatus }), false, strStatus);
  assert.equal(parseTsdb("boxing", { events: [{ ...row, strPostponed: "yes" }] }, "2026-12-01T00:00:00Z").length, 0, "postponed flag alone");
  for (const strStatus of ["Not Started", "NS", "", null, undefined]) assert.equal(tsdbLive({ strStatus, strPostponed: "no" }), true, String(strStatus));
  const live = parseTsdb("boxing", { events: [{ ...row, strStatus: "Not Started", strPostponed: "no" }] }, "2026-12-01T00:00:00Z");
  assert.equal(live.length, 1); assert.equal(live[0].id, "boxing:tsdb:127");
});

const RID = "0x" + "ab".repeat(32);
const OWNER = "0x00000000000000000000000000000000000000c1";
const hex = (b) => sha256(b);
function fixture({ reportOk = true } = {}) {
  const report = stringToBytes("# Report\n\n## 1. Vancouver Canucks vs Boston Bruins\n**Primary prediction:** Boston moneyline\n");
  const manifest = { files: [{ path: "artifacts/report.md", url: "https://files.example/report.md", hash: hex(report), mediaType: "text/markdown" }] };
  const mbytes = stringToBytes(JSON.stringify(manifest));
  const calls = [];
  const fetcher = async (url) => {
    calls.push(String(url));
    if (String(url).endsWith("/ipfs/bafyresult")) return new Response(mbytes, { headers: { "content-type": "application/json" } });
    if (String(url) === "https://files.example/report.md") return reportOk ? new Response(report) : new Response("down", { status: 503 });
    return new Response("nf", { status: 404 });
  };
  return { report, mbytes, fetcher, calls, resultHash: hex(mbytes) };
}
async function indexOrder(db, resultHash) {
  await checkoutToArchive(db); // creates the checkout tables
  db.raw.prepare("INSERT INTO checkout_orders (request_id, customer, events, price, paid_tx, paid_block, status, uri, result_hash, delivered, completed_block, updated_at) VALUES (?, ?, 1, '1000000000000000000', '0x01', 1, 'Delivered', 'ipfs://bafyresult', ?, 1, 2, 0)")
    .run(RID, OWNER, resultHash);
}

test("finding 6a450330: the atomic archive stores every verified manifest file under its manifest name", async () => {
  const db = d1(); const store = new Store(db); const f = fixture();
  await indexOrder(db, f.resultHash);
  assert.equal((await checkoutToArchive(db)).length, 1);
  const a = await archiveResult({ fetcher: f.fetcher, budget: { left: 50 }, store, secrets: [] }, RID, "ipfs://bafyresult", f.resultHash);
  assert.equal(a.complete, true); assert.deepEqual(a.files, ["artifacts/report.md"]);
  assert.ok(f.calls.includes("https://files.example/report.md"), "the listed report file was fetched");
  await markArchive(db, RID, a.complete, a.missing);
  assert.equal((await checkoutToArchive(db)).length, 0, "complete deliveries leave the retry set");
  const got = await store.artifact(RID, "artifacts/report.md");
  assert.equal(got.hashOk, true); assert.deepEqual(got.body, f.report);
  // HTTP: the owner can read the archive index and the file by its manifest name (URL-encoded slash).
  const env = { DB: db, ADMIN_TOKEN: "x".repeat(40) };
  const call = async (path) => worker.fetch(new Request(`https://w.example${path}`, { headers: { "cf-connecting-ip": "9", ...(await authFor(db, OWNER)) } }), env, { waitUntil() {} });
  const idx = await (await call(`/reports/${RID}`)).json();
  assert.deepEqual(idx.files.map((x) => x.name).sort(), ["artifacts/report.md", "result"]);
  const r = await call(`/reports/${RID}/artifacts%2Freport.md`);
  assert.equal(r.status, 200);
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), f.report);
});

test("finding 6a450330: an unavailable report file keeps the delivery in the retry set until it verifies", async () => {
  const db = d1(); const store = new Store(db); const f = fixture({ reportOk: false });
  await indexOrder(db, f.resultHash);
  const a1 = await archiveResult({ fetcher: f.fetcher, budget: { left: 50 }, store, secrets: [] }, RID, "ipfs://bafyresult", f.resultHash);
  assert.equal(a1.complete, false); assert.deepEqual(a1.missing, ["artifacts/report.md"]);
  await markArchive(db, RID, a1.complete, a1.missing);
  assert.equal((await checkoutToArchive(db)).length, 1, "still queued");
  // The gateway recovers: the next pass archives the file without fetching the result again.
  const ok = fixture();
  const a2 = await archiveResult({ fetcher: ok.fetcher, budget: { left: 50 }, store, secrets: [] }, RID, "ipfs://bafyresult", f.resultHash);
  assert.equal(a2.complete, true);
  assert.deepEqual(ok.calls, ["https://files.example/report.md"], "result.json was not refetched");
  // A file whose bytes do not match the manifest hash is never archived as verified.
  const db2 = d1(); const store2 = new Store(db2); const bad = fixture();
  const evil = async (url) => (String(url) === "https://files.example/report.md" ? new Response("tampered") : bad.fetcher(url));
  const a3 = await archiveResult({ fetcher: evil, budget: { left: 50 }, store: store2, secrets: [] }, RID, "ipfs://bafyresult", bad.resultHash);
  assert.equal(a3.complete, false); assert.equal(await store2.artifact(RID, "artifacts/report.md"), null);
});
