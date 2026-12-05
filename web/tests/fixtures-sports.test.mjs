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
