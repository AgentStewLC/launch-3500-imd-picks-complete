import test from "node:test";
import assert from "node:assert/strict";
import { fixtureLeagues, fixtureGames, recheckFixtures, readFixtureResult } from "../src/fixtureFeeds.ts";
import { officialBoxingCard } from "../src/boxingCards.ts";
import { sportFor, protocolLines } from "../src/sports.ts";
import { recheckAgainstFeed } from "../src/engine/deadline.ts";
import handler from "../public/_worker.js";

const league = fixtureLeagues[0];
const start = new Date(Date.now() + 2 * 86400000).toISOString();
function row(lg, at = start) {
  const floorball = lg.sport === "Floorball";
  const zone = floorball ? "Europe/Helsinki" : "Europe/Rome";
  const local = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at)).replace(" ", "T");
  return { id: 521, tournamentId: Number(lg.path.slice(5)), sportId: floorball ? 7 : 14, category: "upcoming", teamAway: "Visitors", teamHome: "Hosts", startsAt: at, localStartsAt: local, timeZone: zone };
}
const game = fixtureGames([row(league)], league)[0];
const page = (rows, partial = false, checkedAt = new Date().toISOString()) => Response.json({ data: rows, partial, checkedAt });

test("each league produces selectable named fixtures and its own Swarm protocol", () => {
  for (const lg of fixtureLeagues) {
    const r = row(lg);
    const [g] = fixtureGames([r, { ...r, teamHome: "TBD" }, { ...r, localStartsAt: "2000-01-01T12:00" }, { ...r, category: "result" }], lg);
    assert.equal(fixtureGames([{ ...r, sportId: 1 }, { ...r, timeZoneConfidence: "fallback" }], lg).length, 0);
    assert.equal(g.label, "Visitors at Hosts");
    assert.equal(g.unconfirmed, undefined);
    assert.equal(sportFor(lg.name).id, sportFor(lg.sport).id);
    assert.match(protocolLines([lg.sport]).join(" "), /goalkeeper/i);
  }
});

test("checkout rechecks the exact day, including fixtures beyond the calendar page", async t => {
  const state = { events: [], unavailable: [league.name] };
  const fetch = t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, "/api/fixtures/20371/" + start.slice(0, 10));
    return page([row(league)]);
  });
  assert.deepEqual((await recheckFixtures([game], state)).events, [game]);
  fetch.mock.mockImplementation(async () => page([], true));
  assert.deepEqual((await recheckFixtures([game], state)).unavailable, [league.name]);
  fetch.mock.mockImplementation(async () => page([]));
  assert.deepEqual(await recheckFixtures([game], state), { events: [], unavailable: [] });
  fetch.mock.mockImplementation(async () => page([row(league)], false, "2000-01-01T00:00:00Z"));
  assert.deepEqual((await recheckFixtures([game], state)).unavailable, [league.name]);
});

test("a replacement opponent requires a new confirmation", () => {
  const fresh = { ...game, label: "Replacement at Hosts" };
  assert.equal(recheckAgainstFeed([game], { events: [fresh], failed: [] }).changed, true);
});

test("a programme time only opens the exact published card on its source day", () => {
  const names = ["Anthony Joshua", "Tyson Fury"];
  assert.equal(officialBoxingCard("boxing:openboxing:7280", names, "2026-12-11").start, "2026-12-11T20:00:00.000Z");
  assert.equal(officialBoxingCard("boxing:openboxing:7280", names, "2026-12-12"), undefined);
  assert.equal(officialBoxingCard("boxing:openboxing:7280", ["Opponent", names[1]], "2026-12-11"), undefined);
  assert.equal(officialBoxingCard("boxing:openboxing:7277", names, "2026-12-11"), undefined);
});

test("only an explicitly final score can grade a calendar result", async t => {
  const past = new Date(Date.now() - 86400000).toISOString();
  const r = { ...row(league, past), category: "result", result: "3-2" };
  const fetch = t.mock.method(globalThis, "fetch", async () => page([r]));
  assert.equal(await readFixtureResult(league, "521", past), "unsupported");
  fetch.mock.mockImplementation(async () => page([{ ...r, result: "FT 3-2" }]));
  assert.equal((await readFixtureResult(league, "521", past)).competitors[0].winner, true);
});

test("the proxy permits only fixed public schedules and shares successful reads", async t => {
  const cached = new Map(), background = [];
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(new URL(url).searchParams.get("tournament_id"), "20371");
    return Response.json({ data: [row(league)], nextCursor: null });
  });
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: {
    async match(key) { return cached.get(key.url)?.clone(); }, async put(key, res) { cached.set(key.url, res); }
  } } });
  t.after(() => { delete globalThis.caches; });
  const get = p => handler.fetch(new Request("https://example.org" + p), { ASSETS: { fetch: () => new Response("asset") } }, { waitUntil: p => background.push(p) });
  assert.equal(await (await get("/")).text(), "asset");
  assert.equal((await get("/api/fixtures/99")).status, 404);
  assert.equal((await get("/api/fixtures/20371/2000-01-01")).status, 422);
  assert.equal((await (await get("/api/fixtures/20371")).json()).data[0].id, 521);
  await Promise.all(background);
  assert.equal((await get("/api/fixtures/20371")).status, 200);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

const schedule = (path, init) => handler.fetch(new Request("https://imdpicks.com/api/schedule/" + path, init), {}, {});
const scheduleToday = "basketball/nba/20280301";
const mockScheduleClock = t => t.mock.method(Date, "now", () => Date.parse("2028-03-01T23:59:59Z"));
const noStore = response => assert.match(response.headers.get("cache-control"), /no-store/);

test("fresh same-origin schedule accepts only the three ESPN paths and both UTC date limits", async t => {
  mockScheduleClock(t);
  const event = { id: "401", date: "2028-03-01T18:00Z", competitions: [{ competitors: [{ team: { displayName: "Visitors" } }, { team: { displayName: "Hosts" } }] }] };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    return Response.json({ events: calls.length === 1 ? [event] : [], other: "not relayed" });
  });
  for (const [path, date] of [["basketball/nba", "20280301"], ["basketball/nba", "20280301"], ["football/nfl", "20280228"], ["hockey/nhl", "20280311"]]) {
    const response = await schedule(path + "/" + date, { headers: { Authorization: "private", Cookie: "private", "X-Extra": "private" } });
    assert.equal(response.status, 200);
    noStore(response);
    assert.deepEqual(await response.json(), { events: calls.length === 1 ? [event] : [] });
    const { url, init } = calls.at(-1);
    assert.equal(url, "https://site.api.espn.com/apis/site/v2/sports/" + path + "/scoreboard?dates=" + date + "&limit=500");
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "manual");
    assert.equal(init.cf.cacheTtl, -1);
    assert.ok(init.signal instanceof AbortSignal);
    assert.deepEqual(init.headers, { Accept: "application/json", "Cache-Control": "no-cache, no-store" });
  }
  assert.equal(calls.length, 4);
});

test("schedule refuses unsupported routes, queries, methods and invalid dates before fetching", async t => {
  mockScheduleClock(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("Must not fetch"); });
  for (const [path, status, method] of [
    ["hockey/nba/20280301", 404], ["basketball/ncaab/20280301", 404], ["soccer/epl/20280301", 404],
    ["basketball/nba", 404], ["basketball/nba/2028-03-01", 404], [scheduleToday + "/extra", 404],
    ["basketball/nba/20280230", 422], ["football/nfl/20280227", 422], ["hockey/nhl/20280312", 422],
    [scheduleToday + "?url=https://other.example", 400], [scheduleToday, 405, "POST"], [scheduleToday, 405, "HEAD"]
  ]) {
    const response = await schedule(path, { method });
    assert.equal(response.status, status, path);
    noStore(response);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("schedule failures, stale data, oversized or malformed scoreboards never become a successful empty day", async t => {
  mockScheduleClock(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ events: [] }));
  assert.equal((await schedule(scheduleToday)).status, 200);
  for (const upstream of [
    () => Response.redirect("https://other.example/"),
    () => Response.json({ events: [] }, { status: 503 }),
    () => Response.json({ events: [] }, { headers: { "CF-Cache-Status": "STALE" } }),
    () => Response.json({ events: [] }, { headers: { Warning: '110 proxy "Response is stale"' } }),
    () => new Response("private invalid JSON", { headers: { "Content-Type": "application/json" } }),
    () => Response.json({ events: [], extra: "x".repeat(2 * 1024 * 1024) }),
    ...[{}, { events: {} }, { events: [null] }, { events: [{ id: "1" }] }, { error: "private", events: [] }].map(body => () => Response.json(body)),
    () => { throw Error("private connection error"); }
  ]) {
    fetch.mock.mockImplementation(async () => upstream());
    const response = await schedule(scheduleToday);
    assert.equal(response.status, 502);
    noStore(response);
    assert.equal(response.headers.get("location"), null);
    assert.doesNotMatch(await response.text(), /events|private/);
  }
});

test("the schedule deadline also cancels a stalled response body", async t => {
  mockScheduleClock(t);
  const controller = new AbortController();
  let cancelled = false;
  t.mock.method(AbortSignal, "timeout", () => controller.signal);
  const stream = new ReadableStream({ cancel() { cancelled = true; } });
  t.mock.method(globalThis, "fetch", async () => new Response(stream, { headers: { "Content-Type": "application/json" } }));
  const pending = schedule(scheduleToday);
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(new DOMException("Timed out", "TimeoutError"));
  const response = await pending;
  assert.equal(response.status, 504);
  assert.equal(cancelled, true);
  noStore(response);
});
