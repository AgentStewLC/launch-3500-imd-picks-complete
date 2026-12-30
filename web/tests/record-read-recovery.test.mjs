// Offline Record lifecycle tests: no live chain, reports, results, jobs or wallet calls.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const output = await build({ stdin: { contents: `
  export * from "./src/recordRead";
  export { gate, recordSelection, loadSnapshots, loadFrozen, loadSelections, loadHistory, runBacktest, TRAIN_RULE } from "./src/backtest";
`, resolveDir: web, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "error" });
const file = join(mkdtempSync(join(tmpdir(), "imd-record-recovery-")), "reader.mjs");
writeFileSync(file, output.outputFiles[0].text);
const m = await import(pathToFileURL(file).href);
const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)) };
test.beforeEach(() => memory.clear());
const snapshotKey = "imd-picks:snapshots:v2";
const snapshot = (id = "fresh", extra = {}) => ({ id, recordedAt: 1000, start: 2000, sport: "NHL", market: "Winner / moneyline", p: .6, ...extra });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

test("malformed persisted snapshot containers cannot block fresh verified input", () => {
  for (const corrupt of ["{", "{}", "null", '"wrong type"', "42"]) {
    memory.set(snapshotKey, corrupt);
    const fresh = snapshot();
    const result = m.runBacktest([fresh], 3000);
    assert.equal(result.snapshots, 1, corrupt);
    assert.deepEqual(m.loadSnapshots(), [fresh], corrupt);
    assert.equal(fresh.observedAt, undefined, "fresh input is not mutated");
  }
});

test("malformed snapshot rows cannot shadow a verified row; valid first predictions stay immutable", () => {
  const original = snapshot("first", { p: .7 });
  memory.set(snapshotKey, JSON.stringify([null, {}, { ...snapshot(), p: "0.9" }, { ...snapshot("bad-time"), recordedAt: null },
    { ...snapshot("bad-result"), result: "won-ish" }, { ...snapshot("bad-probability"), p: 2 }, original]));
  m.runBacktest([snapshot(), snapshot("first", { p: .2, result: "won" })], 4000);
  const saved = m.loadSnapshots();
  assert.equal(saved.length, 2);
  assert.equal(saved.find(x => x.id === "fresh").p, .6);
  assert.deepEqual(saved.find(x => x.id === "first"), { ...original, result: "won", observedAt: 4000 });
});

test("corrupt backtest auxiliary storage is ignored before evaluating a complete verified sample", () => {
  memory.set("imd-picks:backtest:v3", JSON.stringify({ rule: m.TRAIN_RULE, cutoff: "wrong" }));
  memory.set("imd-picks:model-selection:v1", JSON.stringify([null, {}]));
  memory.set("imd-picks:learning:v2", "{}");
  assert.equal(m.loadFrozen(), null);
  assert.deepEqual(m.loadSelections(), []);
  assert.deepEqual(m.loadHistory(), []);
  const rows = Array.from({ length: 40 }, (_, i) => snapshot(`event-${i}`, { recordedAt: 10_000 + i * 1000,
    start: 10_100 + i * 1000, finalAt: 10_200 + i * 1000, result: i % 3 ? "won" : "lost", book: .5 }));
  const result = m.runBacktest(rows, 60_000);
  assert.equal(result.ok, true);
  assert.equal(m.loadSnapshots().length, 40);
  assert.ok(Number.isFinite(result.brierRaw));
  assert.ok(Number.isFinite(result.brierCal));
  assert.equal(m.loadHistory().length, 1);
});

test("out-of-range persisted dates and invalid training chronology cannot reach the backtest view", () => {
  const valid = { cutoff: 1000, frozenAt: 40_000, a: 0, b: 1, trainN: 20, trainFrom: 100, trainTo: 900, rule: m.TRAIN_RULE };
  for (const extra of [{ cutoff: 1e100 }, { frozenAt: 1e100 }, { trainFrom: 1e100 }, { trainTo: 1e100 },
    { trainFrom: 950, trainTo: 900 }, { trainTo: 1100 }, { trainN: -1 }, { trainN: 20.5 }]) {
    memory.set("imd-picks:backtest:v3", JSON.stringify({ ...valid, ...extra }));
    assert.equal(m.loadFrozen(), null, JSON.stringify(extra));
    const rows = Array.from({ length: 10 }, (_, i) => snapshot(`date-${i}`, { recordedAt: 10_000 + i * 1000,
      start: 10_100 + i * 1000, finalAt: 10_200 + i * 1000, result: "won" }));
    assert.equal(m.runBacktest(rows, 40_000).ok, false, "invalid persisted dates cannot produce a renderable frozen result");
  }
  memory.set(snapshotKey, JSON.stringify([snapshot("huge-start", { start: 1e100 }), snapshot("huge-final", { finalAt: 1e100 }),
    snapshot("after-start", { recordedAt: 3000 }), snapshot("valid")]));
  assert.deepEqual(m.loadSnapshots().map(x => x.id), ["valid"]);
  memory.set("imd-picks:model-selection:v1", JSON.stringify([{ version: "test", reason: "test", at: 1e100, cutoff: 1000, a: 0, b: 1, holdout: 10 }]));
  assert.deepEqual(m.loadSelections(), []);
});

test("three report reads run concurrently and complete in original row order", async () => {
  const waits = Array.from({ length: 6 }, deferred), started = [], progress = [];
  let active = 0, maxActive = 0, complete = false;
  const pending = m.readRecordRows([0, 1, 2, 3, 4, 5], async row => {
    started.push(row); active++; maxActive = Math.max(maxActive, active);
    await waits[row].promise; active--;
    return { row, result: row % 2 ? "lost" : "won", eligible: row < 4 };
  }, (checked, total) => progress.push([checked, total])).then(rows => { complete = true; return rows; });
  assert.deepEqual(started, [0, 1, 2]);
  for (const index of [2, 1, 4, 0, 5]) { waits[index].resolve(); await flush(); assert.equal(complete, false); }
  assert.deepEqual(started, [0, 1, 2, 3, 4, 5]);
  assert.equal(progress.at(-1)[0], 5);
  waits[3].resolve();
  const rows = await pending;
  assert.equal(maxActive, 3);
  assert.equal(active, 0);
  assert.deepEqual(rows, [0, 1, 2, 3, 4, 5].map(row => ({ row, result: row % 2 ? "lost" : "won", eligible: row < 4 })));
  assert.deepEqual(progress, Array.from({ length: 7 }, (_, checked) => [checked, 6]));
});

test("a report failure drains the active reads before a retry can start", async () => {
  const waits = Array.from({ length: 4 }, deferred), started = [];
  let done = false;
  const pending = m.readRecordRows([0, 1, 2, 3], async row => { started.push(row); return waits[row].promise; }, () => {})
    .then(() => { throw Error("unexpected success"); }, error => { done = true; return error; });
  waits[1].reject(Error("report processing failed")); await flush();
  assert.equal(done, false);
  assert.deepEqual(started, [0, 1, 2]);
  waits[0].resolve("first"); await flush();
  assert.equal(done, false);
  waits[2].resolve("third");
  assert.match((await pending).message, /report processing failed/);
  assert.deepEqual(started, [0, 1, 2], "a failed read does not start more queued work");
});

test("post-load processing errors stop loading and Retry succeeds", async () => {
  let calls = 0, fail = true;
  const reader = m.createRecordReader(async () => { calls++; return { verified: true }; }, data => {
    if (fail) throw Error("processing failed");
    return data;
  }, 120_000);
  await reader.refresh();
  assert.equal(reader.getSnapshot().loading, false);
  assert.match(reader.getSnapshot().err, /processing failed/);
  assert.equal(reader.getSnapshot().data, undefined);
  fail = false;
  await reader.refresh(true);
  assert.equal(calls, 2);
  assert.equal(reader.getSnapshot().loading, false);
  assert.equal(reader.getSnapshot().err, undefined);
  assert.deepEqual(reader.getSnapshot().data, { verified: true });
});

test("refreshes never overlap, show elapsed history reads, and publish no partial accuracy", async t => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1000 });
  const history = deferred(), waits = Array.from({ length: 4 }, deferred), states = [];
  let calls = 0, finishes = 0;
  const reader = m.createRecordReader(async progress => {
    calls++;
    await history.promise;
    return m.readRecordRows([0, 1, 2, 3], async row => { await waits[row].promise; return row; },
      (completed, total) => progress({ stage: "reports", completed, total }));
  }, rows => { finishes++; return { accuracy: .5, rows }; }, 120_000);
  let reentrant;
  reader.subscribe(() => { states.push(reader.getSnapshot()); if (reader.getSnapshot().loading && !reentrant) reentrant = reader.refresh(true); });
  const pending = reader.refresh();
  assert.equal(reentrant, pending);
  assert.equal(reader.refresh(true), pending);
  await flush();
  t.mock.timers.tick(m.RECORD_SLOW_MS);
  assert.equal(reader.getSnapshot().loading, true);
  assert.deepEqual(reader.getSnapshot().progress, { stage: "chain" });
  assert.equal(reader.getSnapshot().elapsedMs, m.RECORD_SLOW_MS);
  assert.equal(reader.getSnapshot().slow, true);
  assert.equal(reader.getSnapshot().data, undefined);
  history.resolve(); await flush();
  waits[2].resolve(); waits[1].resolve(); waits[0].resolve(); await flush();
  assert.deepEqual(reader.getSnapshot().progress, { stage: "reports", completed: 3, total: 4 });
  assert.equal(finishes, 0);
  assert.ok(states.every(s => s.data === undefined));
  assert.equal(reader.refresh(true), pending);
  waits[3].resolve(); await pending;
  assert.equal(calls, 1);
  assert.equal(finishes, 1);
  assert.deepEqual(reader.getSnapshot().data, { accuracy: .5, rows: [0, 1, 2, 3] });
  assert.equal(reader.getSnapshot().loading, false);
  assert.ok(states.filter(s => s.loading).every(s => s.data === undefined));
  assert.equal(states.filter(s => s.progress?.stage === "reports").at(-1).progress.completed, 4);
  const count = states.length;
  t.mock.timers.tick(m.RECORD_SLOW_MS * 2);
  assert.equal(states.length, count, "the elapsed timer stops after completion");
  await reader.refresh();
  assert.equal(calls, 1, "a complete fresh record respects the refresh TTL");
});

test("a failed background refresh preserves the last successful time and throttles automatic retries", async t => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1000 });
  let fail = false, calls = 0;
  const reader = m.createRecordReader(async () => { calls++; if (fail) throw Error("history unavailable"); return { checked: 7 }; }, x => x, 120_000);
  await reader.refresh();
  const complete = reader.getSnapshot().data;
  const successfulAt = reader.getSnapshot().at;
  t.mock.timers.tick(120_001);
  fail = true;
  const pending = reader.refresh(true);
  assert.equal(reader.getSnapshot().loading, true);
  assert.equal(reader.getSnapshot().data, complete);
  await pending;
  assert.equal(reader.getSnapshot().data, complete);
  assert.equal(reader.getSnapshot().loading, false);
  assert.match(reader.getSnapshot().err, /history unavailable/);
  assert.equal(reader.getSnapshot().at, successfulAt);
  await reader.refresh();
  t.mock.timers.tick(30_000); await reader.refresh();
  assert.equal(calls, 2, "automatic refreshes wait after a failure without changing the successful timestamp");
  await reader.refresh(true);
  assert.equal(calls, 3, "manual Retry is available immediately");
  t.mock.timers.tick(120_000); await reader.refresh();
  assert.equal(calls, 4, "automatic refresh resumes after the retry interval");
});

test("a favorable repeated comparison cannot select a model or reuse legacy grades", () => {
  const old = JSON.stringify([snapshot("legacy", {result:"won"})]);
  memory.set("imd-picks:snapshots:v1",old);
  const archive = JSON.stringify([{version:"legacy", reason:"old", at:61000, cutoff:38000, a:1, b:1, holdout:11}]);
  memory.set("imd-picks:model-selection:v1",archive);
  const rows = Array.from({length:40}, (_,i) => snapshot(String(i), {recordedAt:10000+i*1000,
    start:10100+i*1000, finalAt:10200+i*1000, result:"won", book:.45}));
  const comparison = m.gate(rows.slice(-11), {a:2,b:1}, null);
  assert.ok(comparison.gate.candidate.brier < comparison.gate.incumbent.brier);
  assert.ok(comparison.gate.candidate.logLoss < comparison.gate.book.logLoss);
  assert.equal(comparison.promote,false);
  for (const time of [62000,63000]) {
    const result = m.runBacktest(rows,time);
    assert.equal(result.ok,true);
    assert.equal(result.active,null);
    assert.equal(result.promotion.promote,false);
    m.recordSelection({...result,promotion:{...comparison,promote:true}},time);
    assert.equal(memory.get("imd-picks:model-selection:v1"),archive);
    assert.equal(m.loadSnapshots().length,40);
    assert.ok(m.loadHistory().every(h => h.promote === false && h.selected === null));
    assert.equal(memory.get("imd-picks:snapshots:v1"),old);
  }
});

test("invalid chronology and a shifted fixture cannot supply a learning label", () => {
  m.runBacktest([snapshot("original"),snapshot("early",{result:"won",finalAt:1999}),
    snapshot("future",{result:"lost",finalAt:5000}),snapshot("late",{recordedAt:2000})],4000);
  m.runBacktest([snapshot("original",{start:3000,result:"won",finalAt:3100})],4000);
  assert.deepEqual(m.loadSnapshots(),[snapshot("original")]);
});
