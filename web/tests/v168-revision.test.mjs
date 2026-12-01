// V16.8 revision regressions (one block per review finding). Run from web/: node --test tests/v168-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v168r-"));
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
const bundle = async (name, contents, env = {}) => {
  const out = await build({ stdin: { contents, resolveDir: join(here, ".."), loader: "tsx" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": JSON.stringify(env) }, jsx: "automatic" });
  const f = join(dir, `${name}.mjs`); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href);
};
const R = await bundle("r", `
  import { renderToStaticMarkup } from "react-dom/server.browser";
  import React, { createElement as h } from "react";
  const use = React.useSyncExternalStore; React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
  import { GameCard, Matchup, loadGames } from "./src/games.tsx";
  import { MlbBoard } from "./src/mlbpanel.tsx";
  import * as mlb from "./src/mlb.ts";
  import * as search from "./src/search.ts";
  export { mlb, search, loadGames };
  export const card = (g) => renderToStaticMarkup(h(GameCard, { g, on: false, onPick: () => {} }));
  export const matchup = (g) => renderToStaticMarkup(h(Matchup, { g }));
  export const board = (n, pending) => renderToStaticMarkup(h(MlbBoard, { listed: n, pending }));`);
const { mlb } = R;
const LG = { id: 4, sport: "MLB", name: "MLB", path: "baseball/mlb", teams: true };
const res = (j, status = 200) => ({ ok: status < 300, status, json: async () => j });
const bad = () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected token '<'"); } });
const TEAMS = ["Toronto Blue Jays", "Pittsburgh Pirates", "Boston Red Sox", "Chicago White Sox", "Athletics", "Seattle Mariners", "New York Yankees", "Detroit Tigers", "Atlanta Braves", "Miami Marlins",
  "Houston Astros", "Texas Rangers", "Chicago Cubs", "San Diego Padres", "Kansas City Royals", "Colorado Rockies", "Minnesota Twins", "Tampa Bay Rays", "Baltimore Orioles", "Philadelphia Phillies",
  "Washington Nationals", "New York Mets", "St. Louis Cardinals", "Milwaukee Brewers", "Los Angeles Dodgers", "Arizona Diamondbacks", "San Francisco Giants", "Los Angeles Angels", "Cleveland Guardians", "Cincinnati Reds", "Seattle Mariners", "Northeastern Huskies", "Boston Red Sox", "Toronto Blue Jays"];
const sg = (pk, date, away, home, { tbd = false, official = date.slice(0, 10), state = "Preview" } = {}) => ({ gamePk: pk, gameDate: date, officialDate: official, gameType: "S", seriesDescription: "Spring Training", season: "2027",
  status: { abstractGameState: state, detailedState: state === "Preview" ? "Scheduled" : state, startTimeTBD: tbd }, venue: { name: "Park" },
  teams: { away: { team: { id: 100 + pk % 97, name: away } }, home: { team: { id: 200 + pk % 97, name: home } } } });
const ev = (id, date, away, home, timeValid) => ({ id: String(id), date, ...(timeValid === undefined ? {} : { timeValid }), competitions: [{ id: String(id), date, ...(timeValid === undefined ? {} : { timeValid }), status: { type: { state: "pre" } },
  competitors: [{ homeAway: "home", team: { displayName: home } }, { homeAway: "away", team: { displayName: away } }] }] });
const SEVENTEEN = { dates: [{ date: "2027-02-19", games: Array.from({ length: 17 }, (_, i) => sg(868500 + i, `2027-02-19T${String(17 + (i % 6)).padStart(2, "0")}:05:00Z`, TEAMS[2 * i], TEAMS[2 * i + 1])) }] };
const DEC1 = new Date("2026-12-01T17:00:00Z");
const offseason = (sched, espnDay) => async (url) => {
  if (url.includes("statsapi.mlb.com")) {
    if (url.includes("fields=dates")) return res({ dates: [{ date: "2027-02-19", totalGames: 17 }] });
    if (url.includes("startDate=2027-02-19")) return res(sched);
    return res({ dates: [] });
  }
  if (url.includes("/baseball/mlb/scoreboard?dates=20270219")) return espnDay();
  return res({ events: [] });
};

test("7504aa30: an ESPN day answering 200 with invalid JSON is a dated gap; the 17 official fixtures stay, View only", async () => {
  const { games, gaps } = await mlb.loadMlb(LG, undefined, offseason(SEVENTEEN, bad), DEC1);
  assert.equal(games.length, 17);
  assert.ok(games.every((g) => g.mlbOnly && g.unconfirmed));
  assert.deepEqual(gaps.map((x) => [x.league, x.day, x.status]), [["MLB", "20270219", "invalid JSON"]]);
  assert.match(R.card(games[0]), /View only/);
  // A payload that is JSON but not a scoreboard, and a network error, are gaps too.
  const odd = await mlb.espnMlbDays(["2027-02-19", "2027-02-20"], LG, undefined, async (u) => (u.includes("20270219") ? res({ events: "x" }) : Promise.reject(new TypeError("fetch failed"))));
  assert.deepEqual(odd.gaps.map((x) => x.status), ["unreadable", "network"]);
  // Through the shared loader: MLB keeps its 17 rows and reports the gap; no league failed.
  const real = globalThis.fetch;
  globalThis.fetch = (u) => offseason(SEVENTEEN, bad)(String(u));
  try {
    const d = await R.loadGames(new AbortController().signal);
    // loadGames runs at the real clock; the stub's fixtures are in Feb 2027, still in the future.
    assert.equal(d.events.filter((g) => g.league.sport === "MLB").length, 17);
    assert.deepEqual(d.failed, []);
    assert.ok(d.gaps.some((x) => x.league === "MLB" && x.day === "20270219"));
  } finally { globalThis.fetch = real; }
});

test("4db97655: a placeholder or different ESPN time never replaces a confirmed MLB start", () => {
  const m = mlb.parseMlbSchedule({ dates: [{ date: "2027-02-19", games: [sg(868573, "2027-02-19T18:05:00Z", "Toronto Blue Jays", "Pittsburgh Pirates")] }] });
  const e = { key: "4:401917883:401917883", espnId: "401917883", league: LG, label: "Toronto Blue Jays at Pittsburgh Pirates", title: "MLB", start: "2027-02-19T05:00Z", competitors: [{ name: "Toronto Blue Jays", side: "away" }, { name: "Pittsburgh Pirates", side: "home" }] };
  const [held] = mlb.toGames(m, new Map([[868573, e]]), LG, new Set([e.key]));
  assert.equal(held.start, "2027-02-19T18:05:00.000Z");
  assert.equal(held.unconfirmed, true); assert.equal(held.mlbHold, true); assert.equal(held.key, e.key);
  const html = R.card(held);
  assert.match(html, /disabled/); assert.match(html, /View only/); assert.match(html, /does not match the MLB Stats API/);
  // Confirmed on ESPN but a different time: still held. Confirmed and equal: selectable with ESPN's own start string.
  const [diff] = mlb.toGames(m, new Map([[868573, { ...e, start: "2027-02-19T19:05Z" }]]), LG, new Set());
  assert.equal(diff.mlbHold, true); assert.equal(diff.start, "2027-02-19T18:05:00.000Z");
  const [ok] = mlb.toGames(m, new Map([[868573, { ...e, start: "2027-02-19T18:05Z" }]]), LG, new Set());
  assert.equal(ok.unconfirmed, undefined); assert.equal(ok.start, "2027-02-19T18:05Z");
});

test("4db97655: espnMlbDays reports ESPN's timeValid=false games as tentative", async () => {
  const r = await mlb.espnMlbDays(["2027-02-19"], LG, undefined, async () => res({ events: [ev(401917883, "2027-02-19T05:00Z", "Toronto Blue Jays", "Pittsburgh Pirates", false), ev(401917900, "2027-02-19T20:10Z", "Boston Red Sox", "Chicago White Sox", true)] }));
  assert.deepEqual([...r.tentative], ["4:401917883:401917883"]);
});

test("61c09684: after UTC midnight the previous official date's evening game stays listed", async () => {
  const all = [sg(990001, "2027-07-01T02:10:00Z", "Los Angeles Dodgers", "San Francisco Giants", { official: "2027-06-30" }), sg(990002, "2027-07-01T22:10:00Z", "Seattle Mariners", "Athletics"), sg(990000, "2027-06-30T20:10:00Z", "New York Mets", "Miami Marlins", { official: "2027-06-30" })];
  const calls = [];
  const fx = async (url) => {
    calls.push(url);
    const q = new URL(url).searchParams;
    const inRange = all.filter((g) => g.officialDate >= q.get("startDate") && g.officialDate <= q.get("endDate"));
    return res({ dates: [...new Set(inRange.map((g) => g.officialDate))].map((d) => ({ date: d, games: inRange.filter((g) => g.officialDate === d) })) });
  };
  const up = await mlb.upcomingMlb(new Date("2027-07-01T00:15:00Z"), undefined, fx);
  assert.ok(calls[0].includes("startDate=2027-06-30&endDate=2027-07-08"));
  assert.deepEqual(up.games.map((g) => g.pk).sort(), [990001, 990002]); // the finished afternoon game is filtered out
});

test("3e4e3469: the other leagues are published while the MLB read is pending; the MLB read is bounded", async () => {
  const nhl = { events: Array.from({ length: 9 }, (_, i) => ev(7000 + i, new Date(Date.now() + (i + 1) * 3600e3).toISOString(), "Boston Bruins", "Toronto Maple Leafs")) };
  const nba = { events: Array.from({ length: 8 }, (_, i) => ev(8000 + i, new Date(Date.now() + (i + 2) * 3600e3).toISOString(), "Boston Celtics", "New York Knicks")) };
  let release;
  const gate = new Promise((r) => { release = r; });
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => {
    u = String(u);
    if (u.includes("statsapi.mlb.com")) { await gate; return res({}, 503); }
    if (u.includes("hockey/nhl/scoreboard")) return res(nhl);
    if (u.includes("basketball/nba/scoreboard")) return res(nba);
    return res({ events: [] });
  };
  try {
    let partial;
    const full = R.loadGames(new AbortController().signal, (p) => { partial = p; });
    for (let i = 0; i < 50 && !partial; i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(partial, "partial schedule published while MLB is pending");
    assert.deepEqual(partial.pending, ["MLB"]);
    assert.equal(partial.events.filter((g) => ["NHL", "NBA"].includes(g.league.name)).length, 17);
    assert.deepEqual(partial.failed, []);
    release();
    const d = await full;
    assert.deepEqual(d.pending, []); assert.deepEqual(d.failed, []);
    assert.equal(d.events.length, 17);
  } finally { globalThis.fetch = real; }
  // A stalled Stats API is abandoned after the bound (the caller then reads ESPN's MLB scoreboard).
  const t0 = Date.now();
  await assert.rejects(mlb.loadMlbBounded(LG, undefined, () => new Promise(() => {}), DEC1, 100), /timed out/);
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(mlb.MLB_TIMEOUT_MS, 10_000);
});

test("f92843af: a date-only MLB fixture matches its published date in search and the date filter", () => {
  const tz = process.env.TZ; process.env.TZ = "America/Los_Angeles";
  try {
    const g = { key: "4:401917876:401917876", label: "Cleveland Guardians at Cincinnati Reds", title: "MLB", start: "2027-02-19T05:00Z", league: { name: "MLB", sport: "MLB", path: "baseball/mlb" },
      competitors: [{ name: "Cleveland Guardians" }, { name: "Cincinnati Reds" }], dateOnly: true, startDate: "2027-02-19", unconfirmed: true, mlb: { pk: 868344 } };
    assert.equal(R.search.search([g], "2027-02-19").length, 1);
    assert.equal(R.search.search([g], "2027-02-18").length, 0);
    assert.equal(R.search.search([g], "", { day: "2027-02-19" }).length, 1);
    // A confirmed start still matches the viewer's local day (unchanged for every other event).
    const c = { ...g, dateOnly: undefined, startDate: undefined, mlb: undefined };
    assert.equal(R.search.search([c], "2027-02-18").length, 1);
  } finally { process.env.TZ = tz; }
});

test("404ac2f9: with VITE_MLB_STATSAPI=off the Baseball board and Stats API panels are not rendered", async () => {
  const off = await bundle("off", `export { MLB_ENABLED } from "./src/mlb.ts";`, { VITE_MLB_STATSAPI: "off" });
  assert.equal(off.MLB_ENABLED, false);
  const src = readFileSync(join(here, "../src/games.tsx"), "utf8");
  assert.match(src, /sport === "MLB" && data && MLB_ENABLED && <MlbBoard/);
  assert.match(src, /g\.mlb && MLB_ENABLED && <MlbStats/);
  assert.match(src, /l\.sport === "MLB" && MLB_ENABLED\s*\?/);
});

test("4f1e1834: view-only MLB cards keep full opacity; only the selection label is muted", async () => {
  const css = readFileSync(join(here, "../src/styles.css"), "utf8");
  assert.match(css, /\.game\.off\.view\{opacity:1\}/);
  assert.match(css, /\.game\.view \.add\{color:var\(--muted\)/);
  const { games } = await mlb.loadMlb(LG, undefined, offseason(SEVENTEEN, () => res({ events: [] })), DEC1);
  assert.match(R.card(games[0]), /class="game off view"/);
  // #A9B6CA (muted) and #40E5AC (link) on #111C2C (card), no opacity.
  const L = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => (Math.max(L(a), L(b)) + 0.05) / (Math.min(L(a), L(b)) + 0.05);
  assert.ok(ratio("#A9B6CA", "#111C2C") >= 4.5); assert.ok(ratio("#40E5AC", "#111C2C") >= 4.5);
});

test("9ab25019: an empty Stats API schedule says so on the Baseball board", async () => {
  const r = await mlb.loadMlb(LG, undefined, async () => res({ dates: [] }), DEC1);
  assert.equal(r.games.length, 0);
  const html = R.board(0);
  assert.match(html, /No upcoming MLB games have been published in the schedule window/);
  assert.match(html, /Schedule from the MLB Stats API, read/);
  assert.doesNotMatch(html, /these are the next scheduled MLB games/);
  assert.match(R.board(0, true), /Loading the MLB schedule/);
});

test("48956442: a postponed last fixture does not hide the latest final", async () => {
  const pp = sg(1, "2026-10-30T00:08:00Z", "Tampa Bay Rays", "Milwaukee Brewers", { official: "2026-10-29", state: "Final" });
  pp.status.detailedState = "Postponed"; pp.status.abstractGameState = "Preview";
  const fin = sg(2, "2026-10-29T00:08:00Z", "Tampa Bay Rays", "Milwaukee Brewers", { official: "2026-10-28", state: "Final" });
  fin.teams.away.score = 1; fin.teams.home.score = 4;
  const calls = [];
  const fx = async (url) => {
    calls.push(url);
    if (url.includes("fields=dates")) return res({ dates: [{ date: "2026-10-28", totalGames: 1 }, { date: "2026-10-29", totalGames: 1 }] });
    if (url.includes("startDate=2026-10-29&endDate=2026-10-29")) return res({ dates: [{ date: "2026-10-29", games: [pp] }] });
    if (url.includes("startDate=2026-10-28&endDate=2026-10-28")) return res({ dates: [{ date: "2026-10-28", games: [fin] }] });
    return res({ dates: [] });
  };
  const s = await mlb.mlbScores(DEC1, fx);
  assert.equal(s.finalsDate, "2026-10-28");
  assert.deepEqual(s.finals.map((g) => [g.away.score, g.home.score]), [[1, 4]]);
});

test("71e75a04: Next up leaves out MLB fixtures that are not selectable", () => {
  const src = readFileSync(join(here, "../src/main.tsx"), "utf8");
  assert.match(src, /const open = \(data\?\.events \?\? \[\]\)\.filter\(\(g\) => !tooSoon\(g\) && !\(g\.mlb && g\.unconfirmed\)\);/);
});
