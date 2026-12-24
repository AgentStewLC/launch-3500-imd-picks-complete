import test from "node:test";
import assert from "node:assert/strict";
import handler from "../public/_worker.js";

const at = "2026-12-24T14:00:00.000Z";
const start = "2026-12-24T16:30:00.000Z";
const raw = (extra = {}) => ({ idEvent: "2506962", idLeague: "4920", strLeague: "Russian KHL", strSport: "Ice Hockey",
  strHomeTeam: "Lokomotiv Yaroslavl", strAwayTeam: "CSKA Moscow", strTimestamp: "2026-12-24T16:30:00",
  dateEvent: "2026-12-24", strTime: "16:30:00", strTimeLocal: "19:30:00", strStatus: "NS", strPostponed: "no",
  intHomeScore: null, intAwayScore: null, strCountry: "Russia", strVenue: "Arena 2000 Lokomotiv", ...extra });
const run = (path, init, ctx = {}) => handler.fetch(new Request("https://imdpicks.com/api/khl/" + path, init), {}, ctx);
const clock = t => t.mock.method(Date, "now", () => Date.parse(at));
const noStore = response => assert.match(response.headers.get("cache-control"), /no-store/);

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
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: {
    async match() { throw Error("Exact lookup must bypass cache"); }, async put() { throw Error("Exact lookup must not cache"); }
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
