// Synthetic fixtures and mocked reads only: no jobs, wallets, payments or live schedules.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "imd-khl-feed-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const output = await build({
  stdin: { resolveDir: fileURLToPath(new URL("../", import.meta.url)), loader: "tsx", contents: `
    export { KHL_LEAGUE, KHL_DAYS, khlGames, loadKhlSchedule, recheckKhl } from "./src/khlFeed.ts";
    export { LEAGUES, parse, recheckForPayment } from "./src/games.tsx";
    export { summaryOf } from "./src/insight.ts";
    export { settle } from "./src/swarm.ts";
  ` },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", jsx: "automatic",
  define: { "import.meta.env": JSON.stringify({ VITE_MLB_STATSAPI: "off", VITE_IMD_ARCHIVE_URL: "" }) },
  loader: { ".woff2": "empty", ".webp": "empty", ".jpg": "empty", ".png": "empty", ".css": "empty" },
});
const file = join(dir, "feed.mjs");
writeFileSync(file, output.outputFiles[0].text);
const m = await import(pathToFileURL(file).href);

const NOW = Date.parse("2026-12-24T10:00:00.000Z");
const AT = new Date(NOW).toISOString();
const START = "2026-12-26T16:30:00.000Z";
const row = (id = "3100001", patch = {}) => ({
  id, league: "KHL", home: "Synthetic Home Club", away: "Synthetic Visiting Club", startUtc: START,
  status: "scheduled", source: "TheSportsDB", sourceUrl: "https://www.thesportsdb.com/event/" + id,
  country: "Russia", venue: "Synthetic Ice Arena", ...patch,
});
const body = (data = [], patch = {}) => ({ data, partial: false, checkedAt: AT, source: "TheSportsDB", ...patch });
const response = json => Response.json(json);
const game = (source = row()) => m.khlGames([source], NOW)[0];
const currentClock = t => t.mock.method(Date, "now", () => NOW);
const dateOf = offset => new Date(NOW + offset * 86400000).toISOString().slice(0, 10);
const scoreboardEvent = (id, date = START) => ({
  id, date, name: "Synthetic NHL Visitors at Synthetic NHL Hosts",
  competitions: [{ id, date, status: { type: { state: "pre" } }, competitors: [
    { homeAway: "away", team: { displayName: "Synthetic NHL Visitors" } },
    { homeAway: "home", team: { displayName: "Synthetic NHL Hosts" } },
  ] }],
});

test("KHL normalization preserves provider and sides and offers only explicitly scheduled future games", () => {
  const rows = [row(), ...["live", "finished", "cancelled", "postponed", "unknown"].map((status, index) => row(String(3100002 + index), { status })),
    row("3100010", { startUtc: AT }), row("3100011", { startUtc: "2026-12-23T16:30:00.000Z" }),
    row("3100012", { startUtc: "2026-12-26" }), row("3100013", { startUtc: "2026-02-30T16:30:00.000Z" }),
    row("3100014", { home: "TBD" }), row("3100015", { home: "Synthetic Visiting Club" }),
    row("3100016", { league: "NHL" }), row("3100017", { source: "ESPN" }),
    row("3100018", { sourceUrl: "https://example.org/event/3100018" }),
    row("3100019"), row("3100019", { startUtc: "2026-12-27T16:30:00.000Z" }),
    row("3100020", { away: " TBD" }), row("1234567890123456"), null,
  ];
  const before = structuredClone(rows);
  rows.filter(Boolean).forEach(Object.freeze);
  Object.freeze(rows);
  const games = m.khlGames(rows, NOW);
  assert.equal(games.length, 1);
  assert.deepEqual([games[0].key, games[0].espnId, games[0].league.path, games[0].league.name, games[0].league.sport],
    ["tsdb/khl:3100001", "3100001", "tsdb/khl", "KHL", "KHL"]);
  assert.equal(games[0].label, "Synthetic Visiting Club at Synthetic Home Club");
  assert.deepEqual(games[0].competitors.map(side => [side.side, side.name]), [["away", "Synthetic Visiting Club"], ["home", "Synthetic Home Club"]]);
  assert.equal(games[0].start, START);
  assert.equal(games[0].sourceUrl, row().sourceUrl);
  assert.equal(games[0].odds, undefined, "a schedule does not invent bookmaker odds");
  assert.deepEqual(rows, before, "normalization does not mutate the source");
});

test("partial calendar days and failed days remain distinct from valid empty days", async t => {
  currentClock(t);
  const calls = [];
  const published = row("3100020", { startUtc: dateOf(0) + "T16:30:00.000Z" });
  const page = body([published], { partial: true });
  const before = structuredClone(page);
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input);
    calls.push(url);
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal instanceof AbortSignal);
    if (url === "/api/khl/" + dateOf(0)) return response(page);
    if (url === "/api/khl/" + dateOf(1)) return new Response("unavailable", { status: 503 });
    if (url === "/api/khl/" + dateOf(2)) return response(body([row("3100021", { startUtc: dateOf(3) + "T16:30:00.000Z" })]));
    return response(body());
  });
  const result = await m.loadKhlSchedule(new AbortController().signal, NOW);
  assert.equal(calls.length, m.KHL_DAYS);
  assert.equal(new Set(calls).size, 14);
  assert.deepEqual(result.games.map(g => g.espnId), ["3100020"]);
  assert.deepEqual(result.limited, ["KHL"]);
  assert.deepEqual(result.gaps.map(gap => [gap.league, gap.day]), [["KHL", dateOf(1).replaceAll("-", "")], ["KHL", dateOf(2).replaceAll("-", "")]]);
  assert.deepEqual(page, before);
});

test("an empty successful calendar is not represented as an outage", async t => {
  currentClock(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => response(body()));
  assert.deepEqual(await m.loadKhlSchedule(new AbortController().signal, NOW), { games: [], gaps: [], limited: [] });
  assert.equal(fetch.mock.callCount(), m.KHL_DAYS);
  fetch.mock.mockImplementation(async () => new Response("unavailable", { status: 503 }));
  await assert.rejects(m.loadKhlSchedule(new AbortController().signal, NOW), /KHL schedule unavailable/);
});

test("calendar reads are bounded to two concurrent requests", async t => {
  currentClock(t);
  let active = 0, peak = 0, calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++; active++; peak = Math.max(peak, active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return response(body());
  });
  const result = await m.loadKhlSchedule(new AbortController().signal, NOW);
  assert.equal(calls, 14);
  assert.equal(peak, 2, "the first calendar does not issue a fourteen-request provider burst");
  assert.deepEqual(result.gaps, []);
});

test("a provider rate limit stops queued calendar requests while keeping verified days", async t => {
  currentClock(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async input => {
    calls.push(String(input));
    if (String(input) === "/api/khl/" + dateOf(0))
      return response(body([row("3100022", { startUtc: dateOf(0) + "T16:30:00.000Z" })], { partial: true }));
    return new Response("rate limited", { status: 429, headers: { "Retry-After": "76" } });
  });
  const result = await m.loadKhlSchedule(new AbortController().signal, NOW);
  assert.ok(calls.length <= 3, "queued dates must not hit a rate-limited provider");
  assert.deepEqual(result.games.map(g => g.espnId), ["3100022"]);
  assert.deepEqual(result.limited, ["KHL"]);
  assert.equal(result.gaps.length, 13, "unread days remain explicit coverage gaps");
  assert.ok(result.gaps.every(g => g.status === "KhlRateLimitError"));
});

test("a rate limit with no verified day is unavailable and never an empty calendar", async t => {
  currentClock(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("rate limited", { status: 429 }));
  await assert.rejects(m.loadKhlSchedule(new AbortController().signal, NOW), /KHL schedule unavailable/);
  assert.equal(fetch.mock.callCount(), 2);
});

test("cancelling a calendar read never degrades into a misleading empty schedule", async t => {
  currentClock(t);
  const caller = new AbortController();
  caller.abort(new DOMException("Cancelled", "AbortError"));
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("unexpected read"); });
  await assert.rejects(m.loadKhlSchedule(caller.signal, NOW), { name: "AbortError" });
  assert.equal(fetch.mock.callCount(), 0);
});

test("a selected game outside a clipped browse calendar is checked by its exact provider ID", async t => {
  currentClock(t);
  const selected = game(row("3100034"));
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input);
    calls.push(url);
    assert.equal(init.cache, "no-store");
    if (url === "/api/khl/event/3100034") return response(body([row("3100034")]));
    if (url === "/api/khl/2026-12-26") return response(body([row("3100031"), row("3100032"), row("3100033")], { partial: true }));
    assert.match(url, /^\/api\/khl\/\d{4}-\d{2}-\d{2}$/);
    return response(body());
  });
  const browse = await m.loadKhlSchedule(new AbortController().signal, NOW);
  assert.deepEqual(browse.limited, ["KHL"]);
  assert.equal(browse.games.some(g => g.key === selected.key), false);
  const beforeCheckout = calls.length;
  const checked = await m.recheckForPayment([selected], () => NOW, false);
  assert.equal(checked.status, "ok");
  assert.equal(checked.changed, false);
  assert.deepEqual(checked.eligible.map(g => g.key), [selected.key]);
  assert.deepEqual(calls.slice(beforeCheckout), ["/api/khl/event/3100034"]);
});

test("stale, missing, unknown, duplicate and mismatched exact responses block payment without declaring removal", async t => {
  currentClock(t);
  const selected = game();
  let payload;
  const fetch = t.mock.method(globalThis, "fetch", async (input, init) => {
    assert.equal(String(input), "/api/khl/event/3100001");
    assert.equal(init.cache, "no-store");
    return response(payload);
  });
  const cases = [
    ["empty", body()], ["duplicate ID", body([row(), row()])],
    ["wrong ID", body([row("3100002")])], ["unknown status", body([row(undefined, { status: "unknown" })])],
    ["partial exact lookup", body([row()], { partial: true })],
    ["stale", body([row()], { checkedAt: new Date(NOW - 60001).toISOString() })],
    ["future checkedAt", body([row()], { checkedAt: new Date(NOW + 60001).toISOString() })],
    ["missing checkedAt", body([row()], { checkedAt: undefined })],
    ["wrong source", body([row()], { source: "ESPN" })],
    ["wrong league", body([row(undefined, { league: "NHL" })])],
    ["wrong source link", body([row(undefined, { sourceUrl: "https://www.thesportsdb.com/event/3100002" })])],
    ["null response", null],
  ];
  for (const [label, value] of cases) {
    payload = value;
    const result = await m.recheckForPayment([selected], () => NOW, false);
    assert.equal(result.status, "unavailable", label);
    assert.deepEqual(result.unavailable, ["KHL"], label);
    assert.deepEqual(result.eligible, [], label);
    assert.deepEqual(result.removed, [], label + " is unavailable rather than proof of removal");
  }
  assert.equal(fetch.mock.callCount(), cases.length, "each checkout makes its own fresh read");
});

test("exact network and body failures cannot reuse a previous successful checkout", async t => {
  currentClock(t);
  const selected = game();
  const fetch = t.mock.method(globalThis, "fetch", async () => response(body([row()])));
  assert.equal((await m.recheckForPayment([selected], () => NOW, false)).status, "ok");
  for (const failing of [
    async () => { throw Error("network unavailable"); },
    async () => new Response("rate limited", { status: 429 }),
    async () => ({ ok: true, json: async () => { throw Error("invalid body"); } }),
  ]) {
    fetch.mock.mockImplementation(failing);
    const result = await m.recheckForPayment([selected], () => NOW, false);
    assert.equal(result.status, "unavailable");
    assert.deepEqual(result.eligible, []);
  }
});

test("invalid saved KHL identities are rejected before any provider read", async t => {
  const selected = game();
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("unexpected read"); });
  for (const changed of [
    { key: "hockey/nhl:3100001" }, { espnId: "001" }, { espnId: "3100001?other=1" },
    { espnId: "1234567890123456", key: "tsdb/khl:1234567890123456" },
    { league: { ...selected.league, path: "hockey/khl" } },
    { league: { ...selected.league, id: 1 } },
    { league: { ...selected.league, name: "NHL" } },
    { league: { ...selected.league, sport: "NHL" } },
  ]) {
    const result = await m.recheckKhl([{ ...selected, ...changed }], () => NOW);
    assert.deepEqual(result, { events: [], failed: ["KHL"] });
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("confirmed live, completed, cancelled, postponed or elapsed games cannot remain payable", async t => {
  currentClock(t);
  const selected = game();
  let fresh;
  t.mock.method(globalThis, "fetch", async () => response(body([fresh])));
  for (const change of [
    ...["live", "finished", "cancelled", "postponed"].map(status => ({ status })),
    { startUtc: AT }, { startUtc: "2026-12-23T16:30:00.000Z" },
  ]) {
    fresh = row(undefined, change);
    const result = await m.recheckForPayment([selected], () => NOW, false);
    assert.equal(result.status, "ok");
    assert.deepEqual(result.eligible, []);
    assert.deepEqual(result.removed.map(g => g.key), [selected.key]);
    assert.equal(result.changed, true);
  }
});

test("a rescheduled game or changed opponent returns the fresh fixture for renewed review", async t => {
  currentClock(t);
  const selected = game();
  const before = structuredClone(selected);
  let fresh;
  t.mock.method(globalThis, "fetch", async () => response(body([fresh])));
  for (const change of [
    { startUtc: "2026-12-27T16:30:00.000Z" },
    { away: "Synthetic Replacement Club" },
  ]) {
    fresh = row(undefined, change);
    const result = await m.recheckForPayment([selected], () => NOW, false);
    assert.equal(result.status, "ok");
    assert.equal(result.changed, true);
    assert.deepEqual(result.eligible, m.khlGames([fresh], NOW));
    assert.deepEqual(result.moved, result.eligible);
    assert.deepEqual(result.removed, []);
    assert.deepEqual(selected, before, "the saved selection is not silently overwritten");
  }
});

test("an exact reschedule inside the research deadline is excluded despite a future start", async t => {
  currentClock(t);
  const selected = game();
  const fresh = row(undefined, { startUtc: new Date(NOW + 30 * 60000).toISOString() });
  t.mock.method(globalThis, "fetch", async () => response(body([fresh])));
  const result = await m.recheckForPayment([selected], () => NOW, false);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.eligible, []);
  assert.deepEqual(result.removed, []);
  assert.equal(result.excluded[0].reason, "deadline-passed");
  assert.equal(result.excluded[0].event.start, fresh.startUtc);
  assert.equal(result.changed, true);
});

test("mixed NHL and KHL checkout keeps colliding numeric IDs separate and never routes KHL to ESPN or the legacy worker", async t => {
  currentClock(t);
  const khl = game();
  const source = scoreboardEvent(khl.espnId);
  const [nhl] = m.parse({ events: [source] }, m.LEAGUES.find(lg => lg.path === "hockey/nhl"));
  assert.notEqual(nhl.key, khl.key);
  const before = structuredClone([nhl, khl]);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input);
    calls.push(url);
    assert.equal(init.cache, "no-store");
    if (url === "/api/khl/event/3100001") return response(body([row()]));
    const sourceUrl = new URL(url);
    assert.equal(sourceUrl.origin, "https://site.api.espn.com");
    assert.equal(sourceUrl.pathname, "/apis/site/v2/sports/hockey/nhl/scoreboard");
    return response({ events: [source] });
  });
  const checked = await m.recheckForPayment([nhl, khl], () => NOW, false);
  assert.equal(checked.status, "ok");
  assert.equal(checked.changed, false);
  assert.deepEqual(checked.eligible.map(g => g.key), [nhl.key, khl.key]);
  assert.deepEqual(checked.eligible.map(g => g.league.name), ["NHL", "KHL"]);
  assert.equal(calls.length, 2);
  assert.equal(calls.filter(url => url.startsWith("/api/khl/event/")).length, 1);
  assert.deepEqual([nhl, khl], before);
});

test("KHL matchup insights and grading never request an ESPN summary or infer settlement from a calendar score", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("KHL has no verified grading or insight feed"); });
  assert.equal(await m.summaryOf(game()), null);
  for (const path of ["tsdb/khl", undefined]) for (const rule of ["Official final result including overtime and shootout", "Regulation time only"]) {
    const result = await m.settle({
      espnId: "3100001", league: "KHL", verdict: "pick",
      pick: { type: "moneyline", market: "Match winner", selection: "Synthetic Home Club", rule },
    }, path, START);
    assert.equal(result.result, "manual");
    assert.equal(result.reason, "Required score detail unavailable");
  }
  assert.equal(fetch.mock.callCount(), 0);
});
