import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readSchedule, SCHEDULE_READ_TIMEOUT_MS } from "../src/scheduleRead.ts";
import { fixtureLeagues, fixturePage, golfSource } from "../src/fixtureFeeds.ts";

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
    export { LEAGUES, loadGames, refreshSchedule, retrySchedule, recheckForPayment, parse } from "./src/games.tsx";
    export { BROWSE_ATTEMPT_MS } from "./src/browseScoreboard.ts";
    export { makeResearchCoupon } from "./src/researchRequest.ts";
    export { feedGapsFor } from "./src/feed.ts";
    export { sportKey } from "./src/forecastReview.ts";
    export { eventFromLegacy } from "./src/predict.ts";
    export { protocolLines, sportFor } from "./src/sports.ts";
    export { matches } from "./src/search.ts";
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
let schedule, instance = 0;
// Each scenario starts in a fresh browser session. Retries within a test retain the real shared cache and circuit.
beforeEach(async () => { schedule = await import(pathToFileURL(bundle).href + "?scenario=" + ++instance); });
const flush = () => new Promise(resolve => setImmediate(resolve));
const never = () => new Promise(() => {});
const response = json => ({ ok: true, status: 200, headers: new Headers(), json: async () => json });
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
  const failedDays = [keyAt(0), keyAt(1)];
  const timedOut = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input);
    if (url.startsWith("/api/fixtures/")) return fixtureResponse();
    const { path, day, transport } = scoreboardRequest(input);
    if (path === "hockey/nhl") {
      nhlReads++;
      if (failedDays.includes(day)) {
        timedOut.push({ day, transport, signal: init.signal });
        return day === failedDays[0] ? never() : { ok: true, status: 200, json: never };
      }
      return response({ events: day === keyAt(2) ? [event("nhl-live")] : [] });
    }
    return response({ events: path === "basketball/nba" ? [event("nba-live")] : [] });
  });
  const caller = new AbortController();
  const pending = schedule.loadGames(caller.signal);
  await flush();
  t.mock.timers.tick(schedule.BROWSE_ATTEMPT_MS);
  await flush();
  t.mock.timers.tick(schedule.BROWSE_ATTEMPT_MS);
  await flush();
  const result = await pending;
  assert.equal(nhlReads, 9, "seven primary days plus a fallback for each timed-out day");
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.unavailable, []);
  assert.deepEqual(result.gaps, failedDays.map(day => ({ league: "NHL", day, status: "TimeoutError" })));
  assert.deepEqual(result.events.map(game => game.espnId).sort(), ["nba-live", "nhl-live"]);
  for (const day of failedDays) assert.deepEqual(timedOut.filter(row => row.day === day).map(row => row.transport), ["proxy", "direct"]);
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
    if (scoreboardRequest(input).path === "hockey/nhl") {
      nhlReads++;
      return healthy ? response({ events: [event("recovered")] }) : late;
    }
    return response({ events: [] });
  });
  const first = schedule.refreshSchedule(true);
  assert.equal(schedule.refreshSchedule(true), first, "concurrent refreshes share the same load");
  await flush();
  t.mock.timers.tick(schedule.BROWSE_ATTEMPT_MS);
  await flush();
  t.mock.timers.tick(schedule.BROWSE_ATTEMPT_MS);
  await flush();
  await first;
  assert.deepEqual(schedule.snapshot().data.failed, ["NHL"]);
  assert.equal(nhlReads, 14, "each primary NHL day and its direct fallback reach their deadline");

  healthy = true;
  schedule.retrySchedule();
  const retry = schedule.refreshSchedule(true);
  assert.notEqual(retry, first);
  await retry;
  assert.equal(nhlReads, 21, "Retry performs seven fresh day reads while the failed proxy cools down");
  assert.deepEqual(schedule.snapshot().data.failed, []);
  assert.deepEqual(schedule.snapshot().data.events.map(game => game.espnId), ["recovered"]);
  release(response({ events: [event("stale-late-response")] }));
  await flush();
  assert.deepEqual(schedule.snapshot().data.events.map(game => game.espnId), ["recovered"]);
});

const dayAt = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const keyAt = offset => dayAt(offset).replaceAll("-", "");
function scoreboardRequest(input, scope = "browse") {
  const url = new URL(String(input), "https://imdpicks.com");
  const proxy = /^\/api\/browse-scoreboard\/([^/]+\/[^/]+)\/(\d{8}(?:-\d{8})?)$/.exec(url.pathname);
  let path, day, transport;
  if (proxy) {
    assert.equal(scope, "browse", "checkout must use its own fresh transport");
    assert.equal(url.origin, "https://imdpicks.com", "browsing starts through the site's same-origin relay");
    assert.equal(url.search, "");
    [path, day, transport] = [proxy[1], proxy[2], "proxy"];
  } else {
    assert.equal(url.origin, "https://site.api.espn.com", "direct fallback and checkout use the real ESPN source");
    const match = /^\/apis\/site\/v2\/sports\/([^/]+\/[^/]+)\/scoreboard$/.exec(url.pathname);
    assert.ok(match, "the provider URL contains a league scoreboard path");
    assert.equal(url.searchParams.get("limit"), "500");
    assert.equal(url.searchParams.has("league"), false, "relay-only query fields are not sent to ESPN");
    [path, day, transport] = [match[1], url.searchParams.get("dates"), "direct"];
  }
  const league = schedule.LEAGUES.find(league => league.path === path);
  assert.ok(league, "only configured league scoreboard paths are requested");
  if (scope === "browse" && !league.teams && league.sport !== "Cricket") {
    assert.equal(day, keyAt(0) + "-" + keyAt(path.startsWith("golf/") ? 59 : 29));
  } else assert.match(day, /^\d{8}$/);
  return { path, day, transport };
}
function cricketEvent(id, offset, timeValid = true) {
  const out = event(id, dayAt(offset) + "T09:00:00Z");
  if (timeValid !== undefined) out.competitions[0].timeValid = timeValid;
  return out;
}

test("every upcoming ESPN league reads the same-origin primary relay while fixture routes remain separate", async t => {
  const paths = new Map();
  let fixtures = 0;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    if (String(input).startsWith("/api/fixtures/")) { fixtures++; return fixtureResponse(); }
    const { path, transport } = scoreboardRequest(input);
    assert.equal(transport, "proxy", "a successful primary relay does not also contact ESPN from the browser");
    paths.set(path, 1 + (paths.get(path) || 0));
    assert.ok(init.signal instanceof AbortSignal, "the existing per-day deadline reaches the source request");
    return response({ events: [] });
  });
  const result = await schedule.loadGames(new AbortController().signal);
  const expected = schedule.LEAGUES.filter(league => !league.path.startsWith("se24/"));
  assert.deepEqual([...paths.keys()].sort(), expected.map(league => league.path).sort());
  for (const league of expected) assert.equal(paths.get(league.path), league.sport === "Cricket" ? 14 : league.teams ? 7 : 1, league.name);
  assert.equal(fixtures, fixtureLeagues.length);
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.unavailable, []);
});

test("five golf tours each use one request, preserve simultaneous tournaments and lock unverified fields or times", async t => {
  const reads = [], date = dayAt(34) + "T05:00Z";
  function tournament(id, timeValid, players) {
    const comp = { id: id + "7", date, timeValid, competitors: players.map(displayName => ({ athlete: { displayName } })) };
    return { id, name: "Tournament " + id, date, competitions: [comp] };
  }
  t.mock.method(globalThis, "fetch", async input => {
    if (String(input).startsWith("/api/fixtures/")) return fixtureResponse();
    const { path } = scoreboardRequest(input);
    if (!path.startsWith("golf/")) return response({ events: [] });
    reads.push(path);
    if (path === "golf/pga") return response({ events: [
      tournament("11", false, []), tournament("12", false, []), tournament("11", false, []),
      tournament("13", true, []), tournament("14", false, ["Player A", "Player B"]),
      tournament("15", true, ["Player C", "Player D"]),
      { id: "16", date: "2030-02-31T05:00Z", name: "Invalid date" },
    ] });
    if (path === "golf/eur") return response({ events: [{ id: "17", name: "Tournament 17", date }] });
    return response({ events: [] });
  });
  const result = await schedule.loadGames(new AbortController().signal);
  assert.deepEqual(reads.sort(), ["golf/champions-tour", "golf/eur", "golf/lpga", "golf/ntw", "golf/pga"]);
  const events = new Map(result.events.map(g => [g.title, g]));
  assert.equal(result.events.length, 6);
  for (const id of ["11", "12", "14", "17"]) {
    const g = events.get("Tournament " + id);
    assert.equal(g.dateOnly, true);
    assert.equal(g.unconfirmed, true);
    assert.equal(g.startDate, dayAt(34));
    assert.equal(golfSource(g), "https://www.espn.com/golf/leaderboard?tournamentId=" + id);
  }
  assert.equal(events.get("Tournament 13").unconfirmed, true);
  assert.equal(events.get("Tournament 15").unconfirmed, undefined);
  assert.equal(events.get("Tournament 15").espnId, "157");
  assert.equal(events.has("Invalid date"), false);
});

test("new team competitions preserve provider IDs and require a confirmed start", async t => {
  const paths = ["soccer/eng.2", "soccer/sco.1", "soccer/bel.1", "soccer/por.1",
    "basketball/mens-college-basketball", "basketball/womens-college-basketball", "football/college-football"];
  t.mock.method(globalThis, "fetch", async input => {
    if (String(input).startsWith("/api/fixtures/")) return fixtureResponse();
    const { path, day } = scoreboardRequest(input);
    if (!paths.includes(path) || day !== keyAt(2)) return response({ events: [] });
    const confirmed = event(path + "-confirmed");
    confirmed.competitions[0].timeValid = true;
    return response({ events: [confirmed, event(path + "-pending")] });
  });
  const result = await schedule.loadGames(new AbortController().signal);
  assert.equal(result.events.length, paths.length * 2);
  for (const path of paths) {
    const games = result.events.filter(g => g.league.path === path);
    assert.deepEqual(games.filter(g => !g.unconfirmed).map(g => g.espnId), [path + "-confirmed"]);
    assert.equal(games.find(g => g.unconfirmed).dateOnly, true);
    assert.ok(games.every(g => !golfSource(g)));
  }
});

test("college and golf identities survive sport protocols, legacy reports, and league search", () => {
  for (const [path, sport, check, query, excluded] of [
    ["football/college-football", "american-football", /EPA\/play/i, "NCAAF", "NFL"],
    ["basketball/mens-college-basketball", "basketball", /pace/i, "NCAAM", "NBA"],
    ["basketball/womens-college-basketball", "basketball", /pace/i, "NCAAW", "NBA"],
    ["golf/champions-tour", "golf", /strokes gained/i, "Golf", "LPGA"],
    ["golf/lpga", "golf", /strokes gained/i, "LPGA", "Korn Ferry"],
  ]) {
    const league = schedule.LEAGUES.find(l => l.path === path);
    const key = schedule.sportKey(path, league.sport);
    assert.equal(key, sport);
    assert.equal(schedule.sportFor(league.name)?.id, sport);
    assert.match(schedule.protocolLines([key], 6).join(" "), check);
    const row = { label: "First vs Second", league: league.name, espnId: "12345" };
    assert.equal(schedule.eventFromLegacy(row, { path }).sport, sport);
    assert.equal(schedule.eventFromLegacy(row).sport, sport);
    const game = { ...row, league, title: league.name, start: dayAt(1) + "T12:00Z", competitors: [] };
    assert.equal(schedule.matches(game, query), true);
    assert.equal(schedule.matches(game, excluded), false);
    assert.notEqual(league.sport, excluded);
  }
  for (const [path, name] of [["football/nfl", "NFL"], ["basketball/nba", "NBA"]]) {
    const league = schedule.LEAGUES.find(l => l.path === path);
    assert.equal(league.sport, name);
    assert.equal(schedule.eventFromLegacy({ league: name }, { path }).sport, name.toLowerCase());
  }
});

test("BBL reads its published calendar and keeps verified event identities and start times", async t => {
  const reads = [], expectedDays = [keyAt(0), keyAt(1), keyAt(3)];
  const firstEvent = cricketEvent("bbl-first", 1), laterEvent = cricketEvent("bbl-later", 3);
  const calendar = [dayAt(1), dayAt(3), dayAt(20)].map(day => day + "T00:00:00Z");
  t.mock.method(globalThis, "fetch", async input => {
    if (String(input).startsWith("/api/fixtures/")) return fixtureResponse();
    const { path, day } = scoreboardRequest(input);
    if (path !== "cricket/8044") return response({ events: [] });
    reads.push(day);
    return response({ leagues: [{ id: "8044", name: "Big Bash League", calendar }],
      events: day === expectedDays[1] ? [firstEvent] : day === expectedDays[2] ? [laterEvent] : [] });
  });
  const result = await schedule.loadGames(new AbortController().signal);
  assert.deepEqual(reads.sort(), expectedDays.sort(), "unpublished and out-of-window days are not fetched");
  assert.deepEqual(result.events.map(game => ({ key: game.key, id: game.espnId, path: game.league.path, start: game.start, unconfirmed: game.unconfirmed })), [
    { key: "21:bbl-first:bbl-first", id: "bbl-first", path: "cricket/8044", start: firstEvent.date, unconfirmed: undefined },
    { key: "21:bbl-later:bbl-later", id: "bbl-later", path: "cricket/8044", start: laterEvent.date, unconfirmed: undefined },
  ]);
  assert.deepEqual(result.unavailable, []);
  assert.deepEqual(result.gaps, []);
});

test("a valid empty IPL scoreboard stays empty rather than unavailable", async t => {
  const reads = [];
  t.mock.method(globalThis, "fetch", async input => {
    if (String(input).startsWith("/api/fixtures/")) return fixtureResponse();
    const { path, day } = scoreboardRequest(input);
    if (path === "cricket/8048") {
      reads.push(day);
      return response({ leagues: [{ id: "8048", name: "Indian Premier League", calendar: [] }], events: [] });
    }
    return response({ events: [] });
  });
  const result = await schedule.loadGames(new AbortController().signal);
  assert.equal(new Set(reads).size, 14, "an empty calendar does not invent unpublished playing dates");
  assert.deepEqual(result.events, []);
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.unavailable, []);
  assert.deepEqual(result.gaps, []);
});

test("real primary failures remain dated gaps or an unavailable league, with successful cricket days preserved", async t => {
  const failedDays = [keyAt(1), keyAt(2), keyAt(3)], goodDay = keyAt(4);
  const calendar = [1, 2, 3, 4].map(offset => dayAt(offset) + "T00:00:00Z");
  t.mock.method(globalThis, "fetch", async input => {
    if (String(input).startsWith("/api/fixtures/")) return fixtureResponse();
    const { path, day } = scoreboardRequest(input);
    if (path === "cricket/8048") return { ok: false, status: 503 };
    if (path !== "cricket/8044") return response({ events: [] });
    if (day === failedDays[0]) return { ok: false, status: 503 };
    if (day === failedDays[1]) return response({ error: "Unavailable" });
    if (day === failedDays[2]) return { ok: true, status: 200, json: async () => { throw new SyntaxError("Invalid JSON"); } };
    return response({ leagues: [{ id: "8044", calendar }], events: day === goodDay ? [cricketEvent("verified-bbl-day", 4)] : [] });
  });
  const result = await schedule.loadGames(new AbortController().signal);
  assert.deepEqual(result.unavailable, ["Indian Premier League"]);
  assert.deepEqual(result.gaps, failedDays.map((day, index) => ({ league: "Big Bash League", day, status: [503, "invalid scoreboard", "SyntaxError"][index] })));
  assert.deepEqual(result.events.map(game => game.espnId), ["verified-bbl-day"]);
  assert.deepEqual(schedule.feedGapsFor([
    { start: dayAt(1) + "T09:00:00Z", league: { name: "Big Bash League" } },
    { start: dayAt(4) + "T09:00:00Z", league: { name: "Indian Premier League" } },
  ], result.gaps, result.unavailable), ["Big Bash League", "Indian Premier League"], "payment rechecks retain unavailable days and leagues");
});

test("the primary cricket feed still requires a published valid start time", async t => {
  const pending = cricketEvent("bbl-time-pending", 2, false);
  const missing = cricketEvent("bbl-time-missing", 2);
  delete missing.competitions[0].timeValid;
  const confirmed = cricketEvent("bbl-time-confirmed", 2, true);
  t.mock.method(globalThis, "fetch", async input => {
    if (String(input).startsWith("/api/fixtures/")) return fixtureResponse();
    const { path } = scoreboardRequest(input);
    return response({ events: path === "cricket/8044" ? [pending, missing, confirmed] : [] });
  });
  const result = await schedule.loadGames(new AbortController().signal);
  const byId = new Map(result.events.map(game => [game.espnId, game]));
  for (const id of ["bbl-time-pending", "bbl-time-missing"]) {
    assert.equal(byId.get(id).unconfirmed, true);
    assert.equal(byId.get(id).dateOnly, true);
  }
  assert.equal(byId.get("bbl-time-confirmed").unconfirmed, undefined);
  assert.equal(result.events.length, 3, "daily copies of the same event remain deduplicated");
});

const paymentNow = () => Date.parse("2026-12-26T10:00:00Z");
const evening = "2026-12-28T01:00:00Z";
function selectedGame(path, source) {
  const league = schedule.LEAGUES.find(g => g.path === path);
  const [game] = schedule.parse({ events: [source] }, league);
  assert.ok(game);
  return game;
}
const check = (selected, now = paymentNow) => schedule.recheckForPayment(selected, now, false);

test("payment reads only the selected NHL, NFL and NBA Eastern dates, once per league and afresh each time", async t => {
  const boards = {
    "hockey/nhl": [event("h1", evening), event("h2", "2026-12-28T02:00:00Z")],
    "football/nfl": [event("f1", "2026-12-27T18:00:00Z")],
    "basketball/nba": [event("b1", evening)],
  };
  const games = Object.entries(boards).flatMap(([path, rows]) => rows.map(row => selectedGame(path, row)));
  const custom = schedule.makeResearchCoupon([{ categoryId: "golf", competition: "Tour", event: "Test Open",
    start: evening, sourceUrl: "https://www.pgatour.com/fixture" }], paymentNow()).games[0];
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const { path, day } = scoreboardRequest(url, "checkout");
    calls.push([path, day, init.cache, init.signal instanceof AbortSignal]);
    return response({ events: boards[path] });
  });
  for (let i = 0; i < 2; i++) {
    calls.length = 0;
    const result = await check([custom, ...games]);
    assert.equal(result.status, "ok");
    assert.equal(result.changed, false);
    assert.deepEqual(result.eligible.map(g => g.key), [custom, ...games].map(g => g.key));
    assert.deepEqual(calls.sort(), Object.keys(boards).map(path => [path, "20261227", "no-store", true]).sort());
  }
  calls.length = 0;
  assert.equal((await check([custom])).status, "ok");
  assert.equal(calls.length, 0);
});

test("explicit checkout failures retry via the matching same-origin scoreboard, including a stalled response body", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const games = ["hockey/nhl", "football/nfl", "basketball/nba"].map((path, i) => selectedGame(path, event(String(i), evening)));
  const calls = [], signals = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input);
    calls.push([url, init.cache]);
    if (url.startsWith("/api/schedule/")) {
      const g = games.find(g => url === "/api/schedule/" + g.league.path + "/20261227");
      return response({ events: [event(g.espnId, evening)] });
    }
    const { path } = scoreboardRequest(url, "checkout");
    if (path === "hockey/nhl") throw new TypeError("blocked");
    if (path === "football/nfl") return { ok: false, status: 503 };
    signals.push(init.signal);
    return { ok: true, json: never };
  });
  const pending = check(games);
  await flush();
  t.mock.timers.tick(SCHEDULE_READ_TIMEOUT_MS);
  await flush();
  const result = await pending;
  assert.equal(result.status, "ok");
  assert.equal(result.changed, false);
  assert.ok(signals[0].aborted);
  assert.equal(calls.length, 6);
  assert.ok(calls.every(([, cache]) => cache === "no-store"));
  for (const g of games) assert.ok(calls.some(([url]) => url === "/api/schedule/" + g.league.path + "/20261227"));
});

test("a UTC-day listing or a verified move across dates is recovered by exact event identity", async t => {
  const game = selectedGame("basketball/nba", event("1", evening));
  const calls = [];
  const moved = event("1", "2026-12-28T23:00:00Z");
  moved.competitions[0].odds = [{ provider: { name: "Test" }, homeTeamOdds: { moneyLine: -161 }, awayTeamOdds: { moneyLine: 125 } }];
  t.mock.method(globalThis, "fetch", async url => {
    const { day } = scoreboardRequest(url, "checkout");
    calls.push(day);
    return response({ events: day === "20261228" ? [moved] : [] });
  });
  const revised = await check([game]);
  assert.equal(revised.status, "ok");
  assert.equal(revised.changed, true);
  assert.equal(revised.moved[0].start, moved.date);
  assert.equal(revised.eligible[0].odds.home, -161);
  assert.deepEqual(calls, ["20261227", "20261228"]);
});

test("unconfirmed or missing days retain the entire selection, while an explicit cancellation is removed", async t => {
  const nhl = selectedGame("hockey/nhl", event("11", evening));
  const nba = selectedGame("basketball/nba", event("22", evening));
  let mode;
  t.mock.method(globalThis, "fetch", async url => {
    if (String(url).includes("basketball/nba")) return response({ events: [event("22", evening)] });
    if (mode === "failure") return response({ error: "invalid schedule" });
    if (mode === "missing") return response({ events: [event("different-id", evening)] });
    const row = event("11", evening);
    if (mode === "tentative") row.competitions[0].timeValid = false;
    if (mode === "cancelled") row.competitions[0].status.type.name = "STATUS_CANCELED";
    return response({ events: [row] });
  });
  for (mode of ["failure", "missing", "tentative"]) {
    const unavailable = await schedule.recheckForPayment([nhl, nba], paymentNow, true);
    assert.equal(unavailable.status, "unavailable");
    assert.deepEqual(unavailable.unavailable, ["NHL"]);
    assert.deepEqual(unavailable.removed, []);
    assert.deepEqual(unavailable.eligible, []);
  }
  mode = "cancelled";
  const revised = await check([nhl, nba]);
  assert.equal(revised.status, "ok");
  assert.equal(revised.changed, true);
  assert.deepEqual(revised.removed, [nhl]);
  assert.deepEqual(revised.eligible, [nba]);
});

test("other ESPN leagues retry only the selected day and retain golf and cricket time requirements", async t => {
  const date = "2026-12-28T11:00:00Z";
  const row = event("101", date);
  row.competitions[0].timeValid = true;
  const games = ["golf/pga", "cricket/8044", "soccer/eng.1"].map(path => selectedGame(path, row));
  const calls = new Map();
  let tentative = false;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(String(url));
    const path = parsed.pathname.split("/").slice(-3, -1).join("/");
    assert.equal(parsed.searchParams.get("dates"), "20261228");
    assert.equal(init.cache, "no-store");
    calls.set(path, 1 + (calls.get(path) || 0));
    if (calls.get(path) === 1) throw new TypeError("temporary");
    return response({ events: [tentative ? event("101", date) : row] });
  });
  assert.equal((await check(games)).status, "ok");
  assert.deepEqual([...calls.values()], [2, 2, 2]);
  tentative = true;
  const unavailable = await check(games);
  assert.equal(unavailable.status, "unavailable");
  assert.deepEqual(unavailable.unavailable.sort(), ["Big Bash League", "PGA Tour"]);
});

test("a pending browse refresh cannot supply a checkout result or block it", { timeout: 2000 }, async t => {
  const row = event("checkout", evening);
  const game = selectedGame("hockey/nhl", row);
  let release;
  const browse = new Promise(resolve => { release = resolve; });
  let direct = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).startsWith("/api/fixtures/")) return fixtureResponse();
    if (init.cache !== "no-store") return browse;
    direct++;
    return response({ events: [event("checkout", "2026-12-28T02:30:00Z")] });
  });
  const loading = schedule.refreshSchedule(true);
  await flush();
  try {
    const result = await check([game]);
    assert.equal(result.status, "ok");
    assert.equal(result.moved[0].start, "2026-12-28T02:30:00Z");
    assert.equal(direct, 1);
  } finally {
    release(response({ events: [row] }));
    await loading;
  }
});

test("MLB checkout keeps the official join for a selected doubleheader game and refuses disagreement", async t => {
  const built = await build({ entryPoints: [join(here, "../src/checkoutSchedule.ts")], bundle: true, format: "esm",
    platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" } });
  const path = join(dir, "checkout-mlb.mjs");
  writeFileSync(path, built.outputFiles[0].text);
  const { checkoutScoreboards } = await import(pathToFileURL(path));
  const first = event("first", "2026-12-27T15:00:00Z");
  const second = event("second", "2026-12-27T19:00:00Z");
  second.competitions[0].competitors = first.competitions[0].competitors;
  const selected = { ...selectedGame("baseball/mlb", second), mlb: { pk: 2, joined: true } };
  let secondDate = second.date;
  const official = (gamePk, gameDate) => ({ gamePk, gameDate, status: { abstractGameState: "Preview" },
    teams: { away: { team: { id: 1, name: "first Visitors" } }, home: { team: { id: 2, name: "first Hosts" } } } });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.cache, "no-store");
    if (String(url).startsWith("https://statsapi.mlb.com/")) {
      assert.match(url, /startDate=2026-12-27&endDate=2026-12-27/);
      return response({ dates: [{ games: [official(1, first.date), official(2, secondDate)] }] });
    }
    return response({ events: [first, second] });
  });
  const read = () => checkoutScoreboards([selected], schedule.LEAGUES);
  const verified = await read();
  assert.deepEqual(verified.failed, []);
  assert.equal(verified.events[0].mlb.pk, 2);
  secondDate = "2026-12-27T21:00:00Z";
  assert.deepEqual((await read()).failed, ["MLB"]);
});

test("missing UK football odds do not discard verified matches or entire leagues", async t => {
  const paths = ["soccer/eng.1", "soccer/eng.2", "soccer/sco.1"];
  const quote = { provider: { displayName: "Test bookmaker" }, homeTeamOdds: { moneyLine: -120 },
    awayTeamOdds: { moneyLine: 260 }, drawOdds: { moneyLine: 230 } };
  t.mock.method(globalThis, "fetch", async input => {
    if (String(input).startsWith("/api/fixtures/")) return fixtureResponse();
    const { path, day } = scoreboardRequest(input);
    if (!paths.includes(path) || ![keyAt(1), keyAt(5)].includes(day)) return response({ events: [] });
    const hasQuote = day === keyAt(1);
    const row = event(path + (hasQuote ? "-priced" : "-unpriced"), dayAt(hasQuote ? 1 : 5) + "T15:00:00Z");
    row.competitions[0].timeValid = true;
    row.competitions[0].odds = hasQuote ? [null, quote, null] : [null];
    return response({ events: [row] });
  });
  const result = await schedule.loadGames(new AbortController().signal);
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.unavailable, []);
  assert.deepEqual(result.gaps, []);
  assert.equal(result.events.length, 6);
  for (const path of paths) {
    const priced = result.events.find(g => g.espnId === path + "-priced");
    const unpriced = result.events.find(g => g.espnId === path + "-unpriced");
    assert.equal(priced.odds.provider, "Test bookmaker");
    assert.deepEqual([priced.odds.home, priced.odds.away, priced.odds.draw], [-120, 260, 230]);
    assert.equal(priced.odds.quotes.length, 1);
    assert.equal(unpriced.odds, undefined);
    assert.equal(unpriced.unconfirmed, undefined);
    assert.equal(unpriced.start, dayAt(5) + "T15:00:00Z");
  }
});
