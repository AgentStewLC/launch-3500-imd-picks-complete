import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "imd-browse-scoreboard-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const output = await build({ entryPoints: [join(here, "../src/browseScoreboard.ts")], bundle: true,
  platform: "node", format: "esm", write: false, logLevel: "error" });
const bundle = join(dir, "browse.mjs");
writeFileSync(bundle, output.outputFiles[0].text);
let instance = 0;
const fresh = () => import(pathToFileURL(bundle).href + "?test=" + instance++);
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const day = index => String(20261224 + index);
const row = { id: "401", date: "2026-12-27T19:00:00Z", competitions: [{ id: "401", timeValid: true,
  competitors: [{ team: { displayName: "Visitors" }, homeAway: "away" }, { team: { displayName: "Hosts" }, homeAway: "home" }] }] };
const good = () => Response.json({ events: [row] });

test("same-origin browse transport preserves IDs, grouped tennis, cricket calendars and source observation time", async t => {
  const { browseScoreboard } = await fresh();
  const checkedAt = "2026-12-24T12:00:00.000Z";
  t.mock.method(Date, "now", () => Date.parse(checkedAt) + 30_000);
  const page = { checkedAt, leagues: [{ calendar: ["2026-12-27T00:00:00Z"] }],
    events: [{ id: "tournament", date: row.date, groupings: [{ competitions: row.competitions }] }, { id: "field", date: row.date }] };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, signal: init.signal });
    return Response.json(page);
  });
  const result = await browseScoreboard("tennis/atp", "20261224-20270122");
  assert.deepEqual(result, { json: page, at: checkedAt });
  assert.equal(calls[0].url, "/api/browse-scoreboard/tennis/atp/20261224-20270122");
  assert.ok(calls[0].signal instanceof AbortSignal);
  await browseScoreboard("tennis/atp", "20261224-20270122");
  assert.equal(calls.length, 2, "a later refresh is a new transport read, not an unbounded client cache");
});

for (const failure of ["network", "http", "malformed", "error envelope"]) {
  test(`a ${failure} proxy failure falls back once to the exact ESPN league and dates`, async t => {
    const { browseScoreboard } = await fresh();
    const calls = [];
    t.mock.method(globalThis, "fetch", async url => {
      calls.push(url);
      if (calls.length === 1) {
        if (failure === "network") throw new TypeError("Network blocked");
        if (failure === "http") return new Response("Unavailable", { status: 503 });
        if (failure === "malformed") return Response.json({ events: [null] });
        return Response.json({ events: [], error: "Upstream failure" });
      }
      return good();
    });
    const result = await browseScoreboard("hockey/nhl", "20261227");
    assert.deepEqual(result.json.events, [row]);
    assert.deepEqual(calls, ["/api/browse-scoreboard/hockey/nhl/20261227",
      "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=20261227&limit=500"]);
  });
}

test("valid empty scoreboards do not trigger fallback; two malformed responses remain an error", async t => {
  const { browseScoreboard } = await fresh();
  const calls = [];
  let malformed = false;
  t.mock.method(globalThis, "fetch", async url => {
    calls.push(url);
    return Response.json(malformed ? { events: [], errors: ["Unavailable"] } : { events: [] });
  });
  assert.deepEqual((await browseScoreboard("football/nfl", "20261224")).json.events, []);
  assert.equal(calls.length, 1);
  malformed = true;
  await assert.rejects(browseScoreboard("football/nfl", "20261225"), /Invalid scoreboard/);
  assert.equal(calls.length, 3);
});

test("concurrent identical reads share transport and cancelling one subscriber leaves the other intact", async t => {
  const { browseScoreboard } = await fresh();
  const pending = deferred(), calls = [];
  t.mock.method(globalThis, "fetch", (url, init) => { calls.push({ url, signal: init.signal }); return pending.promise; });
  const first = new AbortController(), second = new AbortController();
  const one = browseScoreboard("basketball/nba", "20261227", first.signal);
  const two = browseScoreboard("basketball/nba", "20261227", second.signal);
  const rejected = assert.rejects(one, { name: "AbortError" });
  await flush();
  assert.equal(calls.length, 1);
  first.abort();
  await rejected;
  assert.equal(calls[0].signal.aborted, false);
  pending.resolve(good());
  assert.deepEqual((await two).json.events, [row]);
  assert.equal(calls.length, 1);
});

test("only eight network reads run at once and queue time does not consume the next read's deadline", async t => {
  const { browseScoreboard, BROWSE_ATTEMPT_MS, BROWSE_CONCURRENCY } = await fresh();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [], pending = [];
  let running = 0, peak = 0;
  t.mock.method(globalThis, "fetch", (url, init) => {
    const item = deferred();
    pending.push(item);
    calls.push({ url, signal: init.signal });
    running++;
    peak = Math.max(peak, running);
    let ended = false;
    const done = () => { if (!ended) { ended = true; running--; } };
    init.signal.addEventListener("abort", done, { once: true });
    return item.promise.finally(done);
  });
  const controllers = Array.from({ length: 9 }, () => new AbortController());
  const results = controllers.map((controller, i) => browseScoreboard("hockey/nhl", day(i), controller.signal)
    .then(value => ({ value }), error => ({ error })));
  await flush();
  assert.equal(calls.length, BROWSE_CONCURRENCY);
  t.mock.timers.tick(BROWSE_ATTEMPT_MS - 500);
  controllers[0].abort();
  await flush();
  assert.equal(calls.length, 9);
  assert.equal(calls[8].url, "/api/browse-scoreboard/hockey/nhl/" + day(8));
  for (let i = 1; i < 8; i++) controllers[i].abort();
  await flush();
  t.mock.timers.tick(BROWSE_ATTEMPT_MS - 500);
  assert.equal(calls[8].signal.aborted, false, "the queued read gets a complete deadline after acquiring its slot");
  pending[8].resolve(good());
  const settled = await Promise.all(results);
  assert.ok(settled.slice(0, 8).every(result => result.error?.name === "AbortError"));
  assert.deepEqual(settled[8].value.json.events, [row]);
  assert.equal(peak, 8);
  assert.equal(calls.length, 9, "caller cancellation never starts a direct fallback");
  for (let i = 0; i < 8; i++) pending[i].resolve(good());
  await flush();
});

test("aborted queued reads and pre-aborted callers never start a fetch", async t => {
  const { browseScoreboard } = await fresh();
  const calls = [], pending = [];
  t.mock.method(globalThis, "fetch", (url, init) => {
    const item = deferred();
    calls.push({ url, signal: init.signal }); pending.push(item);
    return item.promise;
  });
  const live = Array.from({ length: 8 }, (_, i) => browseScoreboard("football/nfl", day(i)));
  const queued = new AbortController();
  const rejected = assert.rejects(browseScoreboard("basketball/nba", "20261227", queued.signal), { name: "AbortError" });
  await flush();
  queued.abort();
  await rejected;
  await assert.rejects(browseScoreboard("tennis/wta", "20261227", queued.signal), { name: "AbortError" });
  assert.equal(calls.length, 8);
  for (const item of pending) item.resolve(good());
  await Promise.all(live);
  await flush();
  assert.equal(calls.length, 8);
});

for (const phase of ["fetch", "body"]) {
  test(`a stalled proxy ${phase} is aborted before fallback and its late response cannot change the result`, async t => {
    const { browseScoreboard, BROWSE_ATTEMPT_MS } = await fresh();
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const late = deferred(), calls = [];
    t.mock.method(globalThis, "fetch", (url, init) => {
      calls.push({ url, signal: init.signal });
      if (calls.length === 1) return phase === "fetch" ? late.promise : Promise.resolve({ ok: true, json: () => late.promise });
      return Promise.resolve(good());
    });
    const pending = browseScoreboard("hockey/nhl", "20261227");
    await flush();
    t.mock.timers.tick(BROWSE_ATTEMPT_MS);
    await flush();
    assert.deepEqual((await pending).json.events, [row]);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].signal.aborted, true);
    late.resolve(phase === "fetch" ? new Response("Too late", { status: 429, headers: { "Retry-After": "600" } }) : { events: [] });
    await flush();
    assert.deepEqual((await browseScoreboard("hockey/nhl", "20261228")).json.events, [row]);
    assert.equal(calls.length, 3, "a late timed-out response cannot impose a cooldown or replace current data");
  });
}

for (const format of ["seconds", "date", "missing"]) {
  test(`429 ${format} Retry-After stops direct fallback and queued retries until the cooldown ends`, async t => {
    const { browseScoreboard } = await fresh();
    let now = Date.parse("2026-12-24T12:00:00Z");
    t.mock.method(Date, "now", () => now);
    const until = now + (format === "missing" ? 60_000 : 30_000);
    const calls = [];
    t.mock.method(globalThis, "fetch", async url => {
      calls.push(url);
      return calls.length === 1 ? new Response("Rate limited", { status: 429,
        headers: format === "missing" ? {} : { "Retry-After": format === "seconds" ? "30" : new Date(until).toUTCString() } }) : good();
    });
    await assert.rejects(browseScoreboard("hockey/nhl", "20261224"), error => error.status === 429 && error.retryAt === until);
    await assert.rejects(browseScoreboard("football/nfl", "20261225"), error => error.status === 429 && error.retryAt === until);
    assert.equal(calls.length, 1);
    now = until + 1;
    assert.deepEqual((await browseScoreboard("football/nfl", "20261225")).json.events, [row]);
    assert.equal(calls.length, 2);
    assert.ok(calls.every(url => url.startsWith("/api/browse-scoreboard/")));
  });
}

test("a 429 also stops a request already waiting in the global queue", async t => {
  const { browseScoreboard } = await fresh();
  const pending = [], calls = [];
  t.mock.method(globalThis, "fetch", (url, init) => {
    const item = deferred();
    pending.push(item); calls.push({ url, signal: init.signal });
    return item.promise;
  });
  const results = Array.from({ length: 9 }, (_, i) => browseScoreboard("hockey/nhl", day(i))
    .then(value => ({ value }), error => ({ error })));
  await flush();
  assert.equal(calls.length, 8);
  pending[0].resolve(new Response("Rate limited", { status: 429, headers: { "Retry-After": "30" } }));
  await flush();
  for (let i = 1; i < 8; i++) pending[i].resolve(good());
  const settled = await Promise.all(results);
  assert.equal(settled[0].error.status, 429);
  assert.equal(settled[8].error.status, 429);
  assert.ok(settled.slice(1, 8).every(result => result.value.json.events.length === 1));
  assert.equal(calls.length, 8, "neither the queued proxy nor a direct fallback starts during cooldown");
});

test("a stalled proxy cannot leave healthy direct fallbacks behind a full calendar backlog", { timeout: 2000 }, async t => {
  const { browseScoreboard, BROWSE_ATTEMPT_MS, BROWSE_PROXY_RETRY_MS } = await fresh();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = Date.parse("2026-12-24T12:00:00Z"), healthy = false;
  t.mock.method(Date, "now", () => now);
  const calls = [], late = [];
  t.mock.method(globalThis, "fetch", (url, init) => {
    calls.push({ url, signal: init.signal });
    if (!healthy && url.startsWith("/api/")) { const item = deferred(); late.push(item); return item.promise; }
    return Promise.resolve(good());
  });
  const loads = Array.from({ length: 40 }, (_, i) => browseScoreboard("hockey/nhl", day(i)));
  await flush();
  assert.equal(calls.length, 8);
  now += BROWSE_ATTEMPT_MS;
  t.mock.timers.tick(BROWSE_ATTEMPT_MS);
  await flush();
  const results = await Promise.all(loads);
  assert.equal(results.length, 40);
  assert.ok(results.every(result => result.json.events[0].id === row.id));
  assert.equal(calls.filter(call => call.url.startsWith("/api/")).length, 8,
    "queued reads bypass the timed-out proxy instead of consuming another 6.5s batch");
  assert.equal(calls.filter(call => call.url.startsWith("https://site.api.espn.com/")).length, 40);
  assert.ok(calls.slice(0, 8).every(call => call.signal.aborted));
  healthy = true;
  now += BROWSE_PROXY_RETRY_MS + 1;
  await browseScoreboard("football/nfl", "20261227");
  assert.equal(calls.at(-1).url, "/api/browse-scoreboard/football/nfl/20261227", "the proxy is tried again after its short circuit expires");
  for (const item of late) item.resolve(good());
  await flush();
});

test("an HTTP failure prioritizes its direct fallback without bypassing the proxy for other leagues", async t => {
  const { browseScoreboard } = await fresh();
  const calls = [], pending = [];
  let healthy = false;
  t.mock.method(globalThis, "fetch", (url, init) => {
    calls.push({ url, signal: init.signal });
    if (healthy || url.startsWith("https://")) return Promise.resolve(good());
    const item = deferred(); pending.push(item); return item.promise;
  });
  const controller = new AbortController();
  const loads = Array.from({ length: 20 }, (_, i) => browseScoreboard("hockey/nhl", day(i), controller.signal)
    .then(value => ({ value }), error => ({ error })));
  await flush();
  pending[0].resolve(new Response("One league failed", { status: 502 }));
  await flush();
  assert.equal(calls.length, 9, "a queued proxy read may already acquire the just-released slot");
  pending[1].resolve(good());
  await flush();
  const directIndex = calls.findIndex(call => call.url.startsWith("https://"));
  assert.equal(directIndex, 9, "the fallback uses the next available slot ahead of the remaining calendar queue");
  assert.match(calls[directIndex].url, /dates=20261224&limit=500$/);
  assert.ok((await loads[0]).value);
  controller.abort();
  await Promise.all(loads);
  healthy = true;
  await browseScoreboard("football/nfl", "20261227");
  assert.equal(calls.at(-1).url, "/api/browse-scoreboard/football/nfl/20261227", "HTTP 502 does not open a cross-league proxy circuit");
  for (const item of pending) item.resolve(good());
  await flush();
});

test("a genuine proxy network error temporarily sends subsequent reads directly while retaining 429 protection", async t => {
  const { browseScoreboard, BROWSE_PROXY_RETRY_MS } = await fresh();
  let now = Date.parse("2026-12-24T12:00:00Z");
  t.mock.method(Date, "now", () => now);
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => {
    calls.push(url);
    if (calls.length === 1) throw new TypeError("Network blocked");
    if (calls.length === 3) return new Response("Rate limited", { status: 429, headers: { "Retry-After": "60" } });
    return good();
  });
  assert.deepEqual((await browseScoreboard("hockey/nhl", "20261224")).json.events, [row]);
  await assert.rejects(browseScoreboard("football/nfl", "20261225"), error => error.status === 429);
  assert.ok(calls[2].startsWith("https://site.api.espn.com/"));
  now += BROWSE_PROXY_RETRY_MS + 1;
  await assert.rejects(browseScoreboard("basketball/nba", "20261226"), error => error.status === 429);
  assert.equal(calls.length, 3, "the longer provider cooldown still blocks reads after the proxy circuit expires");
});
