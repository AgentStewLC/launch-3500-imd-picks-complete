import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readSchedule, SCHEDULE_READ_TIMEOUT_MS } from "../src/scheduleRead.ts";
import { fixtureLeagues, fixturePage } from "../src/fixtureFeeds.ts";

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "imd-schedule-deadline-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const out = await build({
  stdin: { resolveDir: join(here, ".."), loader: "tsx", contents: `
    import React from "react";
    import { renderToStaticMarkup } from "react-dom/server.browser";
    import { useSchedule } from "./src/games.tsx";
    const use = React.useSyncExternalStore;
    React.useSyncExternalStore = (subscribe, get, serverGet) => use(subscribe, get, serverGet ?? get);
    export { loadGames, refreshSchedule, retrySchedule } from "./src/games.tsx";
    export function snapshot() {
      let value;
      function Probe() { value = useSchedule(); return null; }
      renderToStaticMarkup(React.createElement(Probe));
      return value;
    }
  ` },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", jsx: "automatic",
  define: { "import.meta.env": JSON.stringify({ VITE_MLB_STATSAPI: "off", VITE_IMD_ARCHIVE_URL: "" }) },
  loader: { ".woff2": "empty", ".webp": "empty", ".jpg": "empty", ".css": "empty" },
});
const bundle = join(dir, "schedule.mjs");
writeFileSync(bundle, out.outputFiles[0].text);
const schedule = await import(pathToFileURL(bundle).href);
const flush = () => new Promise(resolve => setImmediate(resolve));
const never = () => new Promise(() => {});
const response = json => ({ ok: true, status: 200, json: async () => json });
const fixtureResponse = () => response({ data: [], partial: false, checkedAt: new Date().toISOString() });
const event = (id, date = new Date(Date.now() + 2 * 86400000).toISOString()) => ({
  id, date, name: `${id} Visitors at ${id} Hosts`, competitions: [{ id, date, status: { type: { state: "pre" } },
    competitors: [{ homeAway: "away", team: { displayName: `${id} Visitors` } }, { homeAway: "home", team: { displayName: `${id} Hosts` } }] }],
});

test("a completed read clears its deadline and caller cancellation listener", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const caller = new AbortController();
  let readSignal;
  assert.deepEqual(await readSchedule(async signal => { readSignal = signal; return { events: [] }; }, caller.signal), { events: [] });
  t.mock.timers.tick(SCHEDULE_READ_TIMEOUT_MS);
  caller.abort();
  assert.equal(readSignal.aborted, false);
});

test("caller cancellation settles a stalled read and pre-cancelled callers start no read", async () => {
  const stopped = new AbortController();
  stopped.abort(new DOMException("Cancelled", "AbortError"));
  let called = false;
  await assert.rejects(readSchedule(async () => { called = true; return {}; }, stopped.signal), { name: "AbortError" });
  assert.equal(called, false);

  const caller = new AbortController();
  let readSignal;
  const pending = readSchedule(signal => { readSignal = signal; return never(); }, caller.signal);
  const rejected = assert.rejects(pending, error => error === caller.signal.reason);
  await flush();
  caller.abort(new DOMException("Cancelled", "AbortError"));
  await rejected;
  assert.equal(readSignal.aborted, true);
  assert.equal(readSignal.reason, caller.signal.reason);
});

test("fetch and body consumption share one deadline", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let headers, readSignal, bodyStarted = false;
  const receivedHeaders = new Promise(resolve => { headers = resolve; });
  const pending = readSchedule(async signal => {
    readSignal = signal;
    await receivedHeaders;
    bodyStarted = true;
    return never();
  });
  const rejected = assert.rejects(pending, { name: "TimeoutError" });
  await flush();
  t.mock.timers.tick(SCHEDULE_READ_TIMEOUT_MS - 1);
  headers();
  await flush();
  assert.equal(bodyStarted, true);
  assert.equal(readSignal.aborted, false);
  t.mock.timers.tick(1);
  await rejected;
  assert.equal(readSignal.aborted, true);
  assert.equal(readSignal.reason.name, "TimeoutError");
});

test("stalled scoreboard fetch and JSON body become dated gaps without losing successful days", { timeout: 2000 }, async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let nhlReads = 0;
  const timedOut = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input);
    if (url.startsWith("/api/fixtures/")) return fixtureResponse();
    const query = new URL(url).searchParams;
    if (query.get("league") === "hockey/nhl") {
      nhlReads++;
      if (nhlReads <= 2) {
        timedOut.push({ day: query.get("date"), signal: init.signal });
        return nhlReads === 1 ? never() : { ok: true, status: 200, json: never };
      }
      return response({ events: nhlReads === 3 ? [event("nhl-live")] : [] });
    }
    return response({ events: query.get("league") === "basketball/nba" ? [event("nba-live")] : [] });
  });
  const caller = new AbortController();
  const pending = schedule.loadGames(caller.signal);
  await flush();
  t.mock.timers.tick(SCHEDULE_READ_TIMEOUT_MS);
  const result = await pending;
  assert.equal(nhlReads, 7);
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.unavailable, []);
  assert.deepEqual(result.gaps, timedOut.map(({ day }) => ({ league: "NHL", day, status: "TimeoutError" })));
  assert.deepEqual(result.events.map(game => game.espnId).sort(), ["nba-live", "nhl-live"]);
  assert.ok(timedOut.every(({ signal }) => signal.aborted && signal.reason.name === "TimeoutError"));
  assert.equal(caller.signal.aborted, false);
});

for (const phase of ["fetch", "body"]) {
  test(`fixture ${phase} deadlines still apply when the shared calendar supplies a caller signal`, { timeout: 2000 }, async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const caller = new AbortController();
    let readSignal;
    t.mock.method(globalThis, "fetch", async (_url, init) => {
      readSignal = init.signal;
      return phase === "fetch" ? never() : { ok: true, status: 200, json: never };
    });
    const rejected = assert.rejects(fixturePage(fixtureLeagues[0], undefined, caller.signal), { name: "TimeoutError" });
    await flush();
    t.mock.timers.tick(SCHEDULE_READ_TIMEOUT_MS);
    await rejected;
    assert.equal(readSignal.aborted, true);
    assert.equal(caller.signal.aborted, false);
  });
}

test("a timed-out shared refresh releases Retry and a late old response cannot replace recovered data", { timeout: 2000 }, async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let healthy = false, nhlReads = 0, release;
  const late = new Promise(resolve => { release = resolve; });
  t.mock.method(globalThis, "fetch", async input => {
    const url = String(input);
    if (url.startsWith("/api/fixtures/")) return fixtureResponse();
    if (new URL(url).searchParams.get("league") === "hockey/nhl") {
      nhlReads++;
      return healthy ? response({ events: [event("recovered")] }) : late;
    }
    return response({ events: [] });
  });
  const first = schedule.refreshSchedule(true);
  assert.equal(schedule.refreshSchedule(true), first, "concurrent refreshes share the same load");
  await flush();
  t.mock.timers.tick(SCHEDULE_READ_TIMEOUT_MS);
  await first;
  assert.deepEqual(schedule.snapshot().data.failed, ["NHL"]);
  assert.equal(nhlReads, 7);

  healthy = true;
  schedule.retrySchedule();
  const retry = schedule.refreshSchedule(true);
  assert.notEqual(retry, first);
  await retry;
  assert.equal(nhlReads, 14, "Retry performs a new provider read");
  assert.deepEqual(schedule.snapshot().data.failed, []);
  assert.deepEqual(schedule.snapshot().data.events.map(game => game.espnId), ["recovered"]);
  release(response({ events: [event("stale-late-response")] }));
  await flush();
  assert.deepEqual(schedule.snapshot().data.events.map(game => game.espnId), ["recovered"]);
});
