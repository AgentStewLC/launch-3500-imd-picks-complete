import test from "node:test";
import assert from "node:assert/strict";
import handler from "../public/_worker.js";

const DAY = 86400000;
const BASE = Date.parse("2028-03-01T23:59:59Z");
const dateAt = offset => new Date(BASE + offset * DAY).toISOString().slice(0, 10).replaceAll("-", "");
const teamEvent = { id: "401", date: "2028-03-02T18:00Z", competitions: [{
  id: "401", competitors: [{ team: { displayName: "Visitors", logo: "https://cdn.example/away.png" } }, { team: { displayName: "Hosts" } }]
}] };
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

function runtime(t) {
  let now = BASE;
  const entries = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "caches");
  t.mock.method(Date, "now", () => now);
  const cache = {
    async match(key) {
      const entry = entries.get(key.url);
      return entry && entry.expires > now ? entry.response.clone() : undefined;
    },
    async put(key, response) {
      const seconds = Number(/max-age=(\d+)/.exec(response.headers.get("cache-control"))?.[1]);
      entries.set(key.url, { response, expires: now + seconds * 1000 });
    }
  };
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: cache } });
  t.after(() => original ? Object.defineProperty(globalThis, "caches", original) : delete globalThis.caches);
  const background = [];
  const get = (path, init, host = "imdpicks.com") => handler.fetch(
    new Request("https://" + host + "/api/browse-scoreboard/" + path, init),
    {}, { waitUntil: promise => background.push(promise) }
  );
  return { get, cache, entries, advance: milliseconds => { now += milliseconds; }, background };
}

test("fixed browser routes cover the supported leagues without forwarding client credentials", async t => {
  const { get } = runtime(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    return Response.json({ events: [teamEvent], leagues: [{ calendar: ["2028-03-02T00:00Z"], name: "not required" }], privateDebug: "not relayed" });
  });
  const paths = [
    "mma/ufc", "hockey/nhl", "football/nfl", "basketball/nba", "baseball/mlb",
    "soccer/eng.1", "soccer/esp.1", "soccer/uefa.champions", "soccer/usa.1", "tennis/atp", "tennis/wta",
    "soccer/ger.1", "soccer/ita.1", "soccer/fra.1", "soccer/uefa.europa", "soccer/fifa.world",
    "golf/pga", "golf/lpga", "racing/f1", "rugby/180659", "volleyball/womens-college-volleyball",
    "cricket/8044", "cricket/8048", "golf/eur", "golf/champions-tour", "golf/ntw",
    "soccer/eng.2", "soccer/sco.1", "soccer/bel.1", "soccer/por.1",
    "basketball/mens-college-basketball", "basketball/womens-college-basketball", "football/college-football"
  ];
  for (const path of paths) {
    const response = await get(path + "/" + dateAt(0), { headers: { Authorization: "private", Cookie: "private", "X-Other": "private" } });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("cache-control"), "public, max-age=120");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(await response.json(), { events: [teamEvent], leagues: [{ calendar: ["2028-03-02T00:00Z"] }], checkedAt: new Date(BASE).toISOString() });
    const { url, init } = calls.at(-1);
    assert.equal(url, "https://site.api.espn.com/apis/site/v2/sports/" + path + "/scoreboard?dates=" + dateAt(0) + "&limit=500");
    assert.deepEqual(init.headers, { Accept: "application/json", "Cache-Control": "no-cache" });
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "manual");
    assert.equal(init.cf.cacheTtl, -1);
    assert.ok(init.signal instanceof AbortSignal);
  }
  assert.equal(calls.length, paths.length);
});

test("UTC day and range limits reject unsupported inputs before a provider request", async t => {
  const { get } = runtime(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [] }));
  for (const path of ["hockey/nhl/" + dateAt(-2), "hockey/nhl/" + dateAt(60)]) assert.equal((await get(path)).status, 200);
  for (const path of ["mma/ufc", "tennis/atp", "tennis/wta", "golf/pga", "golf/lpga", "golf/eur", "golf/champions-tour", "golf/ntw", "racing/f1", "rugby/180659"])
    assert.equal((await get(path + "/" + dateAt(0) + "-" + dateAt(59))).status, 200, path);
  const before = fetch.mock.callCount();
  for (const [path, expected, method] of [
    ["hockey/khl/" + dateAt(0), 404], ["hockey/nhl", 404], ["hockey/nhl/2028-03-01", 404],
    ["hockey/nhl/" + dateAt(0) + "/extra", 404], ["basketball/nba/20280230", 422],
    ["basketball/nba/" + dateAt(-3), 422], ["basketball/nba/" + dateAt(61), 422],
    ["mma/ufc/" + dateAt(0) + "-" + dateAt(60), 422], ["tennis/atp/" + dateAt(2) + "-" + dateAt(1), 422],
    ["hockey/nhl/" + dateAt(0) + "-" + dateAt(1), 422], ["cricket/8044/" + dateAt(0) + "-" + dateAt(1), 422],
    ["soccer/eng.1/" + dateAt(0) + "?url=https://other.example", 400],
    ["soccer/eng.1/" + dateAt(0), 405, "POST"], ["soccer/eng.1/" + dateAt(0), 405, "HEAD"]
  ]) {
    const response = await get(path, { method });
    assert.equal(response.status, expected, path);
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
  assert.equal(fetch.mock.callCount(), before);
});

test("tennis groups, announced fields, team logos and a genuine empty day survive validation", async t => {
  const { get } = runtime(t);
  const tennis = { id: "tournament", groupings: [{ name: "Men", competitions: [{ id: "match", date: "2028-03-03T12:00Z", competitors: [{ athlete: { displayName: "A" } }, { athlete: { displayName: "B" } }] }] }] };
  const pendingGolf = { id: "golf", date: "2028-03-20T05:00Z", name: "Published field pending" };
  const events = [[tennis], [pendingGolf], [teamEvent], []];
  let next = 0;
  t.mock.method(globalThis, "fetch", async () => Response.json({ events: events[next++] }));
  for (const [index, path] of ["tennis/atp", "golf/pga", "hockey/nhl", "cricket/8048"].entries()) {
    const response = await get(path + "/" + dateAt(0));
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).events, events[index]);
  }
});

test("concurrent reads share one provider request and the successful snapshot expires after 120 seconds", async t => {
  const { get, advance } = runtime(t);
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const fetch = t.mock.method(globalThis, "fetch", async () => { await waiting; return Response.json({ events: [teamEvent] }); });
  const path = "hockey/nhl/" + dateAt(0);
  const one = get(path), two = get(path);
  await nextTurn();
  assert.equal(fetch.mock.callCount(), 1);
  release();
  const responses = await Promise.all([one, two]);
  assert.deepEqual(await responses[0].json(), await responses[1].json());
  advance(119999);
  const cached = await get(path);
  assert.equal(cached.status, 200);
  assert.equal(fetch.mock.callCount(), 1);
  advance(1);
  await get(path);
  assert.equal(fetch.mock.callCount(), 2);
});

test("invalid and unavailable providers remain errors, never an invented empty schedule", async t => {
  const { get } = runtime(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [] }));
  const bad = [
    () => Response.redirect("https://other.example/"),
    () => Response.json({ events: [] }, { status: 503 }),
    () => Response.json({ events: [] }, { headers: { "CF-Cache-Status": "STALE" } }),
    () => Response.json({ events: [] }, { headers: { Warning: '110 proxy "Response is stale"' } }),
    () => new Response("private HTML", { headers: { "Content-Type": "text/html" } }),
    () => new Response("private invalid JSON", { headers: { "Content-Type": "application/json" } }),
    () => Response.json({ events: [], extra: "x".repeat(2 * 1024 * 1024) }),
    ...[{}, { events: {} }, { events: [null] }, { events: [{ id: "1" }] },
      { error: "private", events: [] }, { ok: false, events: [] }, { errors: ["private"], events: [] },
      { events: [ { ...teamEvent, groupings: [null] } ] }, { events: [ { ...teamEvent, competitions: {} } ] },
      { events: [ { ...teamEvent, competitions: [{ competitors: [null] }] } ] }, { events: [], leagues: {} }
    ].map(body => () => Response.json(body)),
    () => { throw Error("private connection error"); }
  ];
  for (const [index, make] of bad.entries()) {
    fetch.mock.mockImplementation(async () => make());
    const response = await get("hockey/nhl/" + dateAt(0), {}, "case" + index + ".example");
    assert.equal(response.status, 502, "case " + index);
    assert.equal(response.headers.get("cache-control"), "public, max-age=15");
    assert.equal(response.headers.get("location"), null);
    assert.doesNotMatch(await response.text(), /events|private/);
  }
});

test("short-lived failure caching permits recovery and a broken cache does not block source reads", async t => {
  const { get, advance, cache } = runtime(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ error: "private" }, { status: 503 }));
  const path = "football/nfl/" + dateAt(0);
  assert.equal((await get(path)).status, 502);
  fetch.mock.mockImplementation(async () => Response.json({ events: [teamEvent] }));
  advance(14999);
  assert.equal((await get(path)).status, 502);
  assert.equal(fetch.mock.callCount(), 1);
  advance(1);
  assert.equal((await get(path)).status, 200);
  assert.equal(fetch.mock.callCount(), 2);
  t.mock.method(cache, "match", async () => { throw Error("cache unavailable"); });
  t.mock.method(cache, "put", async () => { throw Error("cache unavailable"); });
  assert.equal((await get(path)).status, 200);
  assert.equal(fetch.mock.callCount(), 3);
});

test("upstream rate limits stay 429 and cache a bounded provider cooldown before recovery", async t => {
  const { get, advance } = runtime(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [] }));
  const cases = [
    ["3600", 3600], ["1", 15], ["999999", 86400], ["not-a-delay", 60],
    [() => new Date(Date.now() + 90000).toUTCString(), 90]
  ];
  for (const [index, [header, seconds]] of cases.entries()) {
    const retry = typeof header === "function" ? header() : header;
    fetch.mock.mockImplementation(async () => Response.json({ error: "private provider reason", events: [] }, { status: 429, headers: { "Retry-After": retry } }));
    const path = "hockey/nhl/" + new Date(Date.now()).toISOString().slice(0, 10).replaceAll("-", "");
    const read = () => get(path, {}, "limited" + index + ".example");
    const before = fetch.mock.callCount();
    const retryAt = new Date(Date.now() + seconds * 1000).toUTCString();
    const response = await read();
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), retryAt);
    assert.equal(response.headers.get("cache-control"), "public, max-age=" + seconds);
    assert.doesNotMatch(await response.text(), /events|private/);
    fetch.mock.mockImplementation(async () => Response.json({ events: [teamEvent] }));
    advance(seconds * 1000 - 1);
    const cached = await read();
    assert.equal(cached.status, 429, "a provider cooldown must not trigger an early retry");
    assert.equal(cached.headers.get("retry-after"), retryAt, "a cached error must not restart the cooldown");
    assert.equal(fetch.mock.callCount(), before + 1);
    advance(1);
    const recovered = await read();
    assert.equal(recovered.status, 200);
    assert.deepEqual((await recovered.json()).events, [teamEvent]);
    assert.equal(fetch.mock.callCount(), before + 2);
  }
});

test("the browsing deadline cancels a stalled JSON body and releases its coalesced read", async t => {
  const { get, advance } = runtime(t);
  const controller = new AbortController();
  let cancelled = false;
  const timeout = t.mock.method(AbortSignal, "timeout", milliseconds => { assert.equal(milliseconds, 6000); return controller.signal; });
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { "Content-Type": "application/json" } }));
  const path = "basketball/nba/" + dateAt(0);
  const pending = get(path);
  await nextTurn();
  controller.abort(new DOMException("Timed out", "TimeoutError"));
  assert.equal((await pending).status, 504);
  assert.equal(cancelled, true);
  advance(15000);
  timeout.mock.mockImplementation(() => new AbortController().signal);
  fetch.mock.mockImplementation(async () => Response.json({ events: [] }));
  assert.equal((await get(path)).status, 200);
  assert.equal(fetch.mock.callCount(), 2);
});

test("a cached browsing response never replaces the fresh checkout check", async t => {
  const { get } = runtime(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [teamEvent] }));
  const path = "hockey/nhl/" + dateAt(0);
  await get(path);
  fetch.mock.mockImplementation(async () => Response.json({ events: [] }));
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await handler.fetch(new Request("https://imdpicks.com/api/schedule/" + path), {}, {});
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.deepEqual(await response.json(), { events: [] });
  }
  assert.equal(fetch.mock.callCount(), 3);
  assert.deepEqual((await (await get(path)).json()).events, [teamEvent]);
  assert.equal(fetch.mock.callCount(), 3);
});
