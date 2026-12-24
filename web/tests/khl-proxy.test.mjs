import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

let moduleNumber = 0, handler;
const freshWorker = async () => (await import("../public/_worker.js?khl-test=" + ++moduleNumber)).default;
beforeEach(async () => { handler = await freshWorker(); });

const at = "2026-12-24T14:00:00.000Z";
const start = "2026-12-24T16:30:00.000Z";
const raw = (extra = {}) => ({ idEvent: "2506962", idLeague: "4920", strLeague: "Russian KHL", strSport: "Ice Hockey",
  strHomeTeam: "Lokomotiv Yaroslavl", strAwayTeam: "CSKA Moscow", strTimestamp: "2026-12-24T16:30:00",
  dateEvent: "2026-12-24", strTime: "16:30:00", strTimeLocal: "19:30:00", strStatus: "NS", strPostponed: "no",
  intHomeScore: null, intAwayScore: null, strCountry: "Russia", strVenue: "Arena 2000 Lokomotiv", ...extra });
const run = (path, init, ctx = {}) => handler.fetch(new Request("https://imdpicks.com/api/khl/" + path, init), {}, ctx);
const clock = t => t.mock.method(Date, "now", () => Date.parse(at));
const noStore = response => assert.match(response.headers.get("cache-control"), /no-store/);
function cacheFor(t) {
  const entries = new Map(), writes = [];
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: {
    async match(key) { return entries.get(key.url)?.clone(); },
    async put(key, response) { writes.push(key.url); entries.set(key.url, response); }
  } } });
  t.after(() => { delete globalThis.caches; });
  return { entries, writes };
}

test("KHL calendar uses the fixed league, true UTC time and a shared five-minute cache", async t => {
  clock(t);
  const cached = new Map(), waits = [], calls = [];
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: {
    async match(key) { return cached.get(key.url)?.clone(); }, async put(key, res) { cached.set(key.url, res); }
  } } });
  t.after(() => { delete globalThis.caches; });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    return Response.json({ events: [raw({ secret: "not exposed", strThumb: "https://other.example/tracker" })] });
  });
  const ctx = { waitUntil: promise => waits.push(promise) };
  const response = await run("2026-12-24", { headers: { Cookie: "private", Authorization: "Bearer private" } }, ctx);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "public, max-age=300");
  assert.deepEqual(await response.json(), { data: [{ id: "2506962", league: "KHL", home: "Lokomotiv Yaroslavl", away: "CSKA Moscow",
    startUtc: start, status: "scheduled", source: "TheSportsDB", sourceUrl: "https://www.thesportsdb.com/event/2506962", country: "Russia", venue: "Arena 2000 Lokomotiv" }],
    partial: false, checkedAt: at, source: "TheSportsDB" });
  assert.equal(calls[0].url, "https://www.thesportsdb.com/api/v1/json/123/eventsday.php?d=2026-12-24&l=4920");
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.redirect, "manual");
  assert.deepEqual(calls[0].init.headers, { Accept: "application/json", "Cache-Control": "no-cache, no-store" });
  assert.deepEqual(calls[0].init.cf, { cacheTtl: -1 });
  await Promise.all(waits);
  assert.equal((await run("2026-12-24", undefined, ctx)).status, 200);
  assert.equal(calls.length, 1);
});

test("the free three-row daily cap is explicitly partial, while a valid null day stays empty", async t => {
  clock(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [0, 1, 2].map(n => raw({ idEvent: String(2506961 + n) })) }));
  const capped = await (await run("2026-12-24")).json();
  assert.equal(capped.data.length, 3);
  assert.equal(capped.partial, true);
  fetch.mock.mockImplementation(async () => Response.json({ events: null }));
  assert.deepEqual(await (await run("2026-12-24")).json(), { data: [], partial: false, checkedAt: at, source: "TheSportsDB" });
});

test("exact event confirmation bypasses all calendar caches and keeps removal distinct from invalid data", async t => {
  clock(t);
  const cacheReads = [];
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: {
    async match(key) { cacheReads.push(key.url); }, async put() { throw Error("Exact lookup must not cache"); }
  } } });
  t.after(() => { delete globalThis.caches; });
  const fetch = t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, "https://www.thesportsdb.com/api/v1/json/123/lookupevent.php?id=2506962");
    return Response.json({ events: [raw()] });
  });
  for (let i = 0; i < 2; i++) {
    const response = await run("event/2506962");
    assert.equal(response.status, 200); noStore(response);
    assert.equal((await response.json()).data[0].id, "2506962");
  }
  assert.equal(fetch.mock.callCount(), 2);
  for (const events of [[], null]) {
    fetch.mock.mockImplementation(async () => Response.json({ events }));
    const response = await run("event/2506962");
    assert.equal(response.status, 200); noStore(response);
    assert.deepEqual((await response.json()).data, []);
  }
  for (const events of [[raw({ idEvent: "2506963" })], [raw(), raw()], [raw({ idLeague: "4380" })]]) {
    fetch.mock.mockImplementation(async () => Response.json({ events }));
    const response = await run("event/2506962");
    assert.equal(response.status, 502); noStore(response);
  }
  assert.ok(cacheReads.every(url => url === "https://imdpicks.com/api/khl/_provider-cooldown"), "only rate-limit metadata may be read from cache during checkout");
});

test("simultaneous visitors share one daily source read while exact checkouts stay independent", async t => {
  clock(t);
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  const fetch = t.mock.method(globalThis, "fetch", async () => { await ready; return Response.json({ events: [raw()] }); });
  const pending = [run("2026-12-24"), run("2026-12-24"), run("2026-12-24")];
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fetch.mock.callCount(), 1);
  release();
  const replies = await Promise.all(pending);
  for (const response of replies) {
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data[0].id, "2506962");
  }
  const exact = await Promise.all([run("event/2506962"), run("event/2506962")]);
  assert.equal(fetch.mock.callCount(), 3, "the two payment checks each read the provider afresh");
  for (const response of exact) { assert.equal(response.status, 200); noStore(response); }
});

test("provider Retry-After blocks all uncached days and exact lookups until the original deadline, including in a fresh isolate", async t => {
  let now = Date.parse(at);
  t.mock.method(Date, "now", () => now);
  const { entries, writes } = cacheFor(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("limited", { status: 429, headers: { "Retry-After": "76" } }));
  const first = await run("2026-12-24");
  assert.equal(first.status, 429); noStore(first);
  assert.equal(first.headers.get("retry-after"), "76");
  const key = "https://imdpicks.com/api/khl/_provider-cooldown";
  const originalDeadline = (await entries.get(key).clone().json()).until;
  assert.equal(originalDeadline, now + 76000);
  now += 20000;
  for (const path of ["2026-12-25", "event/2506962"]) {
    const blocked = await run(path);
    assert.equal(blocked.status, 429); noStore(blocked);
    assert.equal(blocked.headers.get("retry-after"), "56");
  }
  const cold = await freshWorker();
  const coldRead = () => cold.fetch(new Request("https://imdpicks.com/api/khl/event/2506962"), {}, {});
  assert.equal((await coldRead()).headers.get("retry-after"), "56");
  now = originalDeadline - 1;
  assert.equal((await coldRead()).headers.get("retry-after"), "1");
  assert.equal(fetch.mock.callCount(), 1, "no early retry reaches the provider");
  assert.equal(writes.length, 1, "reading cooldown does not restart its lifetime");
  assert.equal((await entries.get(key).clone().json()).until, originalDeadline);
  now = originalDeadline;
  fetch.mock.mockImplementation(async () => Response.json({ events: [raw()] }));
  const recovered = await coldRead();
  assert.equal(recovered.status, 200); noStore(recovered);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal((await recovered.json()).checkedAt, new Date(now).toISOString());
});

test("missing or malformed Retry-After receives a conservative default and HTTP-date deadlines are respected", async t => {
  clock(t);
  let header;
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("limited", {
    status: 429, headers: header === undefined ? {} : { "Retry-After": header }
  }));
  for (const [value, expected] of [[undefined, "60"], ["invalid", "60"], ["0", "1"], [new Date(Date.parse(at) + 90000).toUTCString(), "90"]]) {
    header = value;
    const worker = await freshWorker();
    const read = () => worker.fetch(new Request("https://imdpicks.com/api/khl/2026-12-24"), {}, {});
    const before = fetch.mock.callCount();
    for (let n = 0; n < 2; n++) {
      const response = await read();
      assert.equal(response.status, 429);
      assert.equal(response.headers.get("retry-after"), expected);
    }
    assert.equal(fetch.mock.callCount(), before + 1);
  }
});

test("a current calendar survives provider cooldown but an expired cached day cannot be refreshed without a new source read", async t => {
  let now = Date.parse(at);
  t.mock.method(Date, "now", () => now);
  const { entries } = cacheFor(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [raw()] }));
  assert.equal((await run("2026-12-24")).status, 200);
  fetch.mock.mockImplementation(async () => new Response("limited", { status: 429, headers: { "Retry-After": "600" } }));
  assert.equal((await run("2026-12-25")).status, 429);
  now += 30000;
  const valid = await run("2026-12-24");
  assert.equal(valid.status, 200);
  assert.equal((await valid.json()).checkedAt, at, "a cache hit retains the actual observation time");
  assert.equal(fetch.mock.callCount(), 2);
  now = Date.parse(at) + 300001;
  const expired = await run("2026-12-24");
  assert.equal(expired.status, 429); noStore(expired);
  assert.equal(expired.headers.get("retry-after"), "300");
  assert.equal(fetch.mock.callCount(), 2, "expired data is not permission to ignore active backoff");
  assert.equal((await entries.get("https://imdpicks.com/api/khl/2026-12-24").clone().json()).checkedAt, at);
  now = Date.parse(at) + 600000;
  fetch.mock.mockImplementation(async () => Response.json({ events: [raw()] }));
  const renewed = await run("2026-12-24");
  assert.equal(renewed.status, 200);
  assert.equal((await renewed.json()).checkedAt, new Date(now).toISOString());
  assert.equal(fetch.mock.callCount(), 3, "only a successful fresh source read advances checkedAt");
});

test("started, finished, postponed, cancelled and ambiguous source statuses never normalize as scheduled", async t => {
  clock(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [raw()] }));
  for (const [extra, expected] of [
    [{ strStatus: "1P", intHomeScore: "0", intAwayScore: "0" }, "live"],
    [{ strStatus: "FT", intHomeScore: "2", intAwayScore: "1" }, "finished"],
    [{ strStatus: "AOT", intHomeScore: "2", intAwayScore: "1" }, "finished"],
    [{ strStatus: "Postponed" }, "postponed"], [{ strPostponed: "yes" }, "postponed"],
    [{ strStatus: "Cancelled" }, "cancelled"], [{ strStatus: "Suspended" }, "unknown"],
    [{ strStatus: "" }, "unknown"], [{ strStatus: "Mystery" }, "unknown"],
    [{ intHomeScore: "0" }, "unknown"], [{ strResult: "2-1" }, "unknown"],
  ]) {
    fetch.mock.mockImplementation(async () => Response.json({ events: [raw(extra)] }));
    assert.equal((await (await run("event/2506962")).json()).data[0].status, expected);
  }
});

test("foreign leagues, ambiguous participants and invalid or conflicting UTC timestamps fail closed", async t => {
  clock(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [raw()] }));
  for (const extra of [
    { idLeague: "4380" }, { strSport: "Soccer" }, { idEvent: "wrong" }, { strHomeTeam: "TBD" },
    { strHomeTeam: "CSKA Moscow" }, { strHomeTeam: "" }, { strAwayTeam: "Opponent\nOther field" },
    { strTimestamp: "2026-12-24" }, { strTimestamp: "2026-12-24T24:00:00" },
    { strTimestamp: "2026-02-30T16:30:00" }, { strTimestamp: "2026-12-24T16:30:00", strTime: "19:30:00" },
    { strTimestamp: "2026-12-24T16:30:00", dateEvent: "2026-12-25" }, { strTimestamp: null, strTime: "TBC" },
  ]) {
    fetch.mock.mockImplementation(async () => Response.json({ events: [raw(extra)] }));
    assert.equal((await run("2026-12-24")).status, 502, JSON.stringify(extra));
  }
  for (const extra of [{ strTimestamp: null }, { strTimestamp: "2026-12-24T16:30:00Z" }, { strTimestamp: "2026-12-24T19:30:00+03:00" }]) {
    fetch.mock.mockImplementation(async () => Response.json({ events: [raw(extra)] }));
    assert.equal((await (await run("event/2506962")).json()).data[0].startUtc, start);
  }
});

test("unknown routes, unsafe ids, date overflows and methods never reach the provider", async t => {
  clock(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("Must not fetch"); });
  for (const [path, init, status] of [
    ["event/0", undefined, 404], ["event/001", undefined, 404], ["event/abc", undefined, 404],
    ["event/2506962?url=https://other.example", undefined, 400], ["2026-12-24?key=secret", undefined, 400],
    ["2026-12-24", { method: "POST" }, 405], ["2026-12-24", { method: "OPTIONS" }, 405],
    ["2026-02-30", undefined, 422], ["2026-12-16", undefined, 422], ["2027-01-22", undefined, 422],
  ]) {
    const response = await run(path, init);
    assert.equal(response.status, status); noStore(response);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("provider failures, stale and oversized bodies stay errors rather than empty KHL calendars", async t => {
  clock(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [] }));
  for (const upstream of [
    () => new Response("secret", { status: 302, headers: { Location: "https://other.example" } }),
    () => Response.json({ events: [] }, { status: 503 }),
    () => Response.json({ events: [] }, { headers: { "CF-Cache-Status": "STALE" } }),
    () => Response.json({ events: [] }, { headers: { Warning: '110 cache "Stale"' } }),
    () => new Response("secret", { headers: { "Content-Type": "application/json" } }),
    () => Response.json({ events: [], extra: "x".repeat(256 * 1024) }),
    ...[{}, { events: {} }, { events: [null] }, { events: [], error: "secret" }].map(body => () => Response.json(body)),
    () => { throw Error("secret"); }
  ]) {
    fetch.mock.mockImplementation(async () => upstream());
    const response = await run("2026-12-24");
    assert.equal(response.status, 502); noStore(response);
    assert.equal(response.headers.get("location"), null);
    assert.doesNotMatch(await response.text(), /secret|data/);
  }
  fetch.mock.mockImplementation(async () => new Response("secret", { status: 429, headers: { "Retry-After": "60" } }));
  const limited = await run("2026-12-24");
  assert.equal(limited.status, 429); assert.equal(limited.headers.get("retry-after"), "60"); noStore(limited);
});

test("the KHL read deadline cancels a stalled response body", async t => {
  clock(t);
  const controller = new AbortController();
  let cancelled = false;
  t.mock.method(AbortSignal, "timeout", () => controller.signal);
  const stream = new ReadableStream({ cancel() { cancelled = true; } });
  t.mock.method(globalThis, "fetch", async () => new Response(stream, { headers: { "Content-Type": "application/json" } }));
  const pending = run("event/2506962");
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(new DOMException("Timed out", "TimeoutError"));
  const response = await pending;
  assert.equal(response.status, 504); assert.equal(cancelled, true); noStore(response);
});
