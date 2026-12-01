// V16.8 MLB regressions. Run from web/: node --test tests/v168-mlb.test.mjs
// - the off-season search finds the next scheduled MLB games (the cause of the missing Baseball tab);
// - Stats API games are joined to ESPN by club and nearest start, so paid research keeps ESPN's id, key and job line;
// - games ESPN does not list are listed but never selectable; time-to-be-announced games are date-only;
// - a Stats API failure falls back to the ESPN-only MLB read, and every other league is read exactly as before.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v168-"));
const load = async (rel) => { const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" }); const f = join(dir, rel.replace(/[^a-z0-9]/gi, "_") + ".mjs"); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href); };
const mlb = await load("../src/mlb.ts");
const LG = { id: 4, sport: "MLB", name: "MLB", path: "baseball/mlb", teams: true };

const sg = (pk, date, away, home, extra = {}) => ({ gamePk: pk, gameDate: date, officialDate: date.slice(0, 10), gameType: "S", seriesDescription: "Spring Training", season: "2027",
  status: { abstractGameState: "Preview", detailedState: "Scheduled", startTimeTBD: false, ...(extra.status ?? {}) }, venue: { name: "LECOM Park" },
  teams: { away: { team: { id: away[0], name: away[1] }, leagueRecord: { wins: 0, losses: 0 } }, home: { team: { id: home[0], name: home[1] }, leagueRecord: { wins: 0, losses: 0 } } } });
const espnEv = (id, date, away, home) => ({ id: String(id), date, competitions: [{ id: String(id), date, status: { type: { state: "pre" } }, venue: { fullName: "ESPN Venue" },
  competitors: [{ homeAway: "home", team: { displayName: home, logo: `https://a.espncdn.com/${id}h.png` } }, { homeAway: "away", team: { displayName: away, logo: `https://a.espncdn.com/${id}a.png` } }] }] });
const res = (j, status = 200) => ({ ok: status < 300, status, json: async () => j });
const BLUE = [141, "Toronto Blue Jays"], PIT = [134, "Pittsburgh Pirates"], RED = [111, "Boston Red Sox"], WHITE = [145, "Chicago White Sox"], ATH = [133, "Athletics"], SEA = [136, "Seattle Mariners"];
const SPRING = { dates: [{ date: "2027-02-19", games: [sg(1, "2027-02-19T18:05:00Z", BLUE, PIT), sg(2, "2027-02-19T20:10:00Z", RED, WHITE), sg(3, "2027-02-19T21:05:00Z", ATH, SEA), sg(4, "2027-02-19T05:00:00Z", WHITE, RED, { status: { startTimeTBD: true } })] }] };
const ESPN_DAY = { events: [espnEv(401917883, "2027-02-19T18:05Z", "Toronto Blue Jays", "Pittsburgh Pirates"), espnEv(401917900, "2027-02-19T20:10Z", "Boston Red Sox", "Chicago White Sox")] };
// A stub of both APIs for 1 Dec 2026: the next 7 days are empty, the next game date is 19 Feb 2027.
const stub = (calls, { statsDown = false } = {}) => async (url) => {
  calls.push(url);
  if (url.includes("statsapi.mlb.com")) {
    if (statsDown) return res({}, 503);
    if (url.includes("fields=dates")) return res({ dates: [{ date: "2027-02-19", totalGames: 4 }, { date: "2027-02-20", totalGames: 16 }] });
    if (url.includes("startDate=2026-12-01")) return res({ totalGames: 0, dates: [] });
    if (url.includes("startDate=2027-02-19")) return res(SPRING);
    return res({ dates: [] });
  }
  if (url.includes("/baseball/mlb/scoreboard?dates=20270219")) return res(ESPN_DAY);
  if (url.includes("/scoreboard")) return res({ events: [] });
  return res({}, 404);
};
const NOW = new Date("2026-12-01T17:00:00Z");

test("V16.8: off-season, the MLB list starts at the next date the Stats API lists a game", async () => {
  const calls = [];
  const up = await mlb.upcomingMlb(NOW, undefined, stub(calls));
  assert.equal(up.offseason, true);
  assert.equal(up.from, "2027-02-19");
  assert.equal(up.to, "2027-02-25");
  assert.equal(up.games.length, 4);
  // Revision: the request starts on the previous official date (evening games after UTC midnight).
  assert.ok(calls[0].startsWith("https://statsapi.mlb.com/api/v1/schedule?sportId=1&startDate=2026-11-30&endDate=2026-12-08"));
  assert.ok(calls.some((u) => u.includes("fields=dates,date,totalGames")));
});

test("V16.8: club matching keeps Red Sox and White Sox apart and accepts short club names", () => {
  assert.equal(mlb.sameTeam("Boston Red Sox", "Boston Red Sox"), true);
  assert.equal(mlb.sameTeam("Boston Red Sox", "Chicago White Sox"), false);
  assert.equal(mlb.sameTeam("Athletics", "Oakland Athletics"), true);
  assert.equal(mlb.sameTeam("Toronto Blue Jays", "Pittsburgh Pirates"), false);
});

test("V16.8: joined games keep ESPN's identity; the others are view-only; TBD games are date-only", async () => {
  const calls = [];
  const { games, gaps } = await mlb.loadMlb(LG, undefined, stub(calls), NOW);
  assert.deepEqual(gaps, []);
  assert.equal(games.length, 4);
  const jays = games.find((g) => g.mlb.pk === 1);
  assert.equal(jays.key, "4:401917883:401917883");
  assert.equal(jays.espnId, "401917883");
  assert.equal(jays.league.path, "baseball/mlb");
  assert.equal(jays.label, "Toronto Blue Jays at Pittsburgh Pirates");
  assert.equal(jays.unconfirmed, undefined);
  assert.equal(jays.mlb.joined, true);
  const sox = games.find((g) => g.mlb.pk === 2);
  assert.equal(sox.espnId, "401917900");
  const ath = games.find((g) => g.mlb.pk === 3);
  assert.equal(ath.mlbOnly, true);
  assert.equal(ath.unconfirmed, true);
  assert.equal(ath.key, "4:mlb-3");
  const tbd = games.find((g) => g.mlb.pk === 4);
  assert.equal(tbd.dateOnly, true);
  assert.equal(tbd.startDate, "2027-02-19");
  assert.equal(tbd.unconfirmed, true);
  assert.equal(mlb.mlbMeta().joined, 2);
  assert.equal(mlb.mlbMeta().source, "mlb-statsapi");
});

test("V16.8: a doubleheader joins each game to the ESPN game nearest its start", () => {
  const a = mlb.parseMlbSchedule({ dates: [{ date: "2027-05-01", games: [sg(10, "2027-05-01T17:05:00Z", RED, WHITE), sg(11, "2027-05-01T23:10:00Z", RED, WHITE)] }] });
  const e = [
    { key: "4:B:B", espnId: "B", start: "2027-05-01T23:10Z", competitors: [{ name: "Boston Red Sox", side: "away" }, { name: "Chicago White Sox", side: "home" }] },
    { key: "4:A:A", espnId: "A", start: "2027-05-01T17:05Z", competitors: [{ name: "Boston Red Sox", side: "away" }, { name: "Chicago White Sox", side: "home" }] },
  ];
  const j = mlb.joinEspn(a, e);
  assert.equal(j.get(10).espnId, "A");
  assert.equal(j.get(11).espnId, "B");
});

test("V16.8: loadGames reads MLB from the Stats API, falls back to ESPN when it fails, and leaves every other league alone", async () => {
  const stubStore = new Map();
  globalThis.localStorage = { getItem: (k) => stubStore.get(k) ?? null, setItem: (k, v) => stubStore.set(k, v), removeItem: (k) => stubStore.delete(k) };
  const games = await load("../src/games.tsx");
  const realFetch = globalThis.fetch;
  try {
    // Every ESPN league answers with one NHL game; the MLB Stats API answers as on 1 Dec 2026.
    const nhl = { events: [espnEv(999, new Date(Date.now() + 2 * 864e5).toISOString(), "Boston Bruins", "Toronto Maple Leafs")] };
    const calls = [];
    const base = stub(calls);
    globalThis.fetch = async (url) => (String(url).includes("hockey/nhl/scoreboard") ? res(nhl) : base(String(url)));
    const ok = await games.loadGames(new AbortController().signal);
    assert.deepEqual(ok.failed, []);
    assert.ok(ok.events.some((g) => g.league.name === "NHL" && g.espnId === "999"), "NHL unchanged");
    const m = ok.events.filter((g) => g.league.sport === "MLB");
    assert.ok(m.length >= 3, `MLB games listed (${m.length})`);
    assert.ok(m.some((g) => g.key === "4:401917883:401917883"));
    // Stats API down: MLB is read from ESPN as before V16.8 (empty off-season week, not a failure).
    const calls2 = [];
    const down = stub(calls2, { statsDown: true });
    globalThis.fetch = async (url) => (String(url).includes("hockey/nhl/scoreboard") ? res(nhl) : down(String(url)));
    const fb = await games.loadGames(new AbortController().signal);
    assert.deepEqual(fb.failed, []);
    assert.ok(fb.events.some((g) => g.league.name === "NHL"));
    assert.equal(fb.events.filter((g) => g.league.sport === "MLB").length, 0);
    assert.ok(calls2.some((u) => u.includes("site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard")));
  } finally { globalThis.fetch = realFetch; }
});

test("V16.8: the job line of a joined MLB game is the ESPN line", async () => {
  const { games } = await mlb.loadMlb(LG, undefined, stub([]), NOW);
  const g = games.find((x) => x.mlb.pk === 1);
  const line = `[${g.league.name}] ${g.label} | starts ${new Date(g.start).toISOString()} | espn ${g.league.path} ${g.espnId}`;
  assert.equal(line, "[MLB] Toronto Blue Jays at Pittsburgh Pirates | starts 2027-02-19T18:05:00.000Z | espn baseball/mlb 401917883");
});

test("V16.8: scores fall back to the last date with finals; team stats fall back to the previous season", async () => {
  const fin = sg(20, "2026-11-01T00:08:00Z", [119, "Los Angeles Dodgers"], BLUE, { status: { abstractGameState: "Final", detailedState: "Final" } });
  fin.teams.away.score = 5; fin.teams.home.score = 4;
  const fx = async (url) => {
    if (url.includes("fields=dates")) return res({ dates: [{ date: "2026-10-31", totalGames: 1 }] });
    if (url.includes("startDate=2026-10-31")) return res({ dates: [{ date: "2026-10-31", games: [fin] }] });
    if (url.includes("/teams/141/stats") && url.includes("season=2027")) return res({ stats: [{ group: { displayName: "hitting" }, splits: [] }] });
    if (url.includes("/teams/141/stats")) return res({ stats: [{ group: { displayName: "hitting" }, splits: [{ stat: { avg: ".247", homeRuns: 152 } }] }, { group: { displayName: "pitching" }, splits: [{ stat: { era: "3.90", wins: 79, losses: 83 } }] }] });
    if (url.includes("/teams/141/leaders")) return res({ teamLeaders: [{ leaderCategory: "homeRuns", statGroup: "hitting", leaders: [{ value: "33", person: { fullName: "Kazuma Okamoto" } }] }, { leaderCategory: "homeRuns", statGroup: "pitching", leaders: [{ value: "15", person: { fullName: "A Pitcher" } }] }] });
    return res({ dates: [] });
  };
  const s = await mlb.mlbScores(NOW, fx);
  assert.equal(s.finalsDate, "2026-10-31");
  assert.equal(s.finals[0].away.score, 5);
  const t = await mlb.teamStats(141, "2027", fx);
  assert.equal(t.season, "2026");
  assert.equal(t.pitching.era, "3.90");
  assert.deepEqual(t.leaders, [{ category: "homeRuns", group: "hitting", name: "Kazuma Okamoto", value: "33" }]);
});

test("V16.8: rendered MLB rows: joined games are selectable, MLB-only games are view-only, the Baseball tab shows its source", async () => {
  const stubStore = new Map();
  globalThis.localStorage ??= { getItem: (k) => stubStore.get(k) ?? null, setItem: (k, v) => stubStore.set(k, v), removeItem: (k) => stubStore.delete(k) };
  const out = await build({ stdin: { contents: `
    import { renderToStaticMarkup } from "react-dom/server.browser";
    import React, { createElement as h } from "react";
    // Test-only: the site's stores give no server snapshot; reuse the client one so the cards can be rendered to HTML.
    const use = React.useSyncExternalStore; React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
    import { GameCard, Matchup } from "./src/games.tsx";
    import { MlbBoard } from "./src/mlbpanel.tsx";
    import * as mlb from "./src/mlb.ts";
    export { mlb };
    export const card = (g, on = false) => renderToStaticMarkup(h(GameCard, { g, on, onPick: () => {} }));
    export const matchup = (g) => renderToStaticMarkup(h(Matchup, { g }));
    export const board = (n) => renderToStaticMarkup(h(MlbBoard, { listed: n }));`, resolveDir: join(here, ".."), loader: "tsx" },
    bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" });
  const f = join(dir, "render.mjs"); writeFileSync(f, out.outputFiles[0].text);
  const r = await import(pathToFileURL(f).href);
  const { games } = await r.mlb.loadMlb(LG, undefined, stub([]), new Date());
  const jays = games.find((g) => g.mlb.pk === 1), ath = games.find((g) => g.mlb.pk === 3);
  const a = r.card(jays);
  assert.match(a, /MLB · Spring Training/);
  assert.match(a, /Toronto Blue Jays/);
  assert.doesNotMatch(a, /disabled/);
  const b = r.card(ath);
  assert.match(b, /disabled/);
  assert.match(b, /View only/);
  assert.match(b, /Listed by the MLB Stats API/);
  const m = r.matchup(ath);
  assert.match(m, /MLB statistics/);
  assert.match(m, /MLB Advanced Media/);
  assert.doesNotMatch(m, /Loading form, head-to-head and injuries/);
  const mj = r.matchup(jays);
  assert.match(mj, /Loading form, head-to-head and injuries/); // the ESPN centre stays for joined games
  assert.match(mj, /Local time/);
  const bd = r.board(games.length);
  assert.match(bd, /MLB off-season: these are the next scheduled MLB games/);
  assert.match(bd, /Schedule from the MLB Stats API/);
  assert.match(bd, /Games ESPN does not list yet/);
});
