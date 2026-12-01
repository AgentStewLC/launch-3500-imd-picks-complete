// V16.8.2 revision regressions (one block per review finding). Run from web/: node --test tests/v1682-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v1682r-"));
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
const out = await build({ stdin: { contents: `
  import React from "react";
  const use = React.useSyncExternalStore; React.useSyncExternalStore = (s, g, gs) => use(s, g, gs ?? g);
  import { renderToStaticMarkup } from "react-dom/server.browser";
  import { createElement as h } from "react";
  import { GameCard, loadGames } from "./src/games.tsx";
  import * as mlb from "./src/mlb.ts";
  export { mlb, loadGames };
  export const card = (g) => renderToStaticMarkup(h(GameCard, { g, on: false, onPick: () => {} }));`, resolveDir: join(here, ".."), loader: "tsx" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" });
const f = join(dir, "r.mjs"); writeFileSync(f, out.outputFiles[0].text);
const R = await import(pathToFileURL(f).href);
const { mlb } = R;
const LG = { id: 4, sport: "MLB", name: "MLB", path: "baseball/mlb", teams: true };
const res = (j, status = 200) => ({ ok: status < 300, status, json: async () => j });
const T = ["Toronto Blue Jays", "Pittsburgh Pirates", "Boston Red Sox", "Chicago White Sox", "Athletics", "Seattle Mariners", "New York Yankees", "Detroit Tigers", "Atlanta Braves", "Miami Marlins",
  "Houston Astros", "Texas Rangers", "Chicago Cubs", "San Diego Padres", "Kansas City Royals", "Colorado Rockies", "Minnesota Twins", "Tampa Bay Rays", "Baltimore Orioles", "Philadelphia Phillies",
  "Washington Nationals", "New York Mets", "St. Louis Cardinals", "Milwaukee Brewers", "Los Angeles Dodgers", "Arizona Diamondbacks", "San Francisco Giants", "Los Angeles Angels", "Cleveland Guardians", "Cincinnati Reds", "Seattle Mariners", "Northeastern Huskies", "Boston Red Sox", "Toronto Blue Jays"];
const sg = (pk, date, away, home, { tbd = false, official = date.slice(0, 10), state = "Preview", score } = {}) => ({ gamePk: pk, gameDate: date, officialDate: official, gameType: "S", seriesDescription: "Spring Training", season: "2027",
  status: { abstractGameState: state, detailedState: state === "Preview" ? "Scheduled" : state, startTimeTBD: tbd }, venue: { name: "Park" },
  teams: { away: { team: { id: 100 + pk % 97, name: away }, score: score?.[0] }, home: { team: { id: 200 + pk % 97, name: home }, score: score?.[1] } } });
// The official Feb 19 capture: 17 Preview games, two date-only with the placeholder instant 08:33Z.
const FEB19 = Array.from({ length: 17 }, (_, i) => i === 14 ? sg(868344, "2027-02-19T08:33:00Z", "Cleveland Guardians", "Cincinnati Reds", { tbd: true }) : i === 15 ? sg(868575, "2027-02-19T08:33:00Z", "Northeastern Huskies", "Boston Red Sox", { tbd: true })
  : sg(868500 + i, `2027-02-19T${17 + (i % 6)}:05:00Z`, T[2 * i], T[2 * i + 1]));
// A schedule replay that honours the requested date range (dates-only requests answer totals).
const ranged = (games, log = []) => (url) => {
  log.push(url);
  const q = new URL(url).searchParams; const s = q.get("startDate"), e = q.get("endDate"); const g = games.filter((x) => x.officialDate >= s && x.officialDate <= e);
  const ds = [...new Set(g.map((x) => x.officialDate))].sort();
  return q.get("fields") ? { dates: ds.map((d) => ({ date: d, totalGames: g.filter((x) => x.officialDate === d).length })) } : { dates: ds.map((d) => ({ date: d, games: g.filter((x) => x.officialDate === d) })) };
};
const stub = (games, espn, log) => async (u) => (u.includes("statsapi.mlb.com") ? res(ranged(games, log)(u)) : espn(u));
const DEC1 = new Date("2026-12-01T17:00:00Z");

test("08eef2f2: a stalled ESPN day keeps the official fixtures and becomes a retryable dated gap", async () => {
  const fx = stub(FEB19, (u) => (u.includes("scoreboard?dates=20270219") ? new Promise(() => {}) : res({ events: [] })));
  const t0 = Date.now();
  const { games, gaps } = await mlb.loadMlbBounded(LG, undefined, fx, DEC1, 200, 150);
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(games.length, 17);
  assert.ok(games.every((g) => g.mlbOnly && g.unconfirmed));
  assert.match(R.card(games.find((g) => !g.dateOnly)), /View only/);
  assert.deepEqual(gaps.map((x) => [x.league, x.day, x.status]), [["MLB", "20270219", "timeout"]]);
  assert.equal(mlb.mlbMeta().source, "mlb-statsapi");
  // The official schedule itself is still bounded: a stalled Stats API rejects (the caller then reads ESPN only).
  await assert.rejects(mlb.loadMlbBounded(LG, undefined, () => new Promise(() => {}), DEC1, 100, 100), /timed out/);
  assert.equal(mlb.MLB_TIMEOUT_MS, 10_000); assert.equal(mlb.ESPN_DAY_TIMEOUT_MS, 8_000);
  // Through the shared loader (real clock, Feb 2027 still ahead): no league failed, MLB keeps 17 rows and the gap.
  const real = globalThis.fetch; let stalled = 0;
  globalThis.fetch = (u, i) => { u = String(u); if (u.includes("baseball/mlb/scoreboard?dates=20270219")) { stalled++; return new Promise((_, rej) => i?.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })))); } return stub(FEB19, () => res({ events: [] }))(u); };
  try {
    // The loader's own bounds are the production ones; keep this case to the stalled day only.
    const d = await R.loadGames(new AbortController().signal);
    assert.equal(d.events.filter((g) => g.league.sport === "MLB").length, 17);
    assert.deepEqual(d.failed, []);
    assert.ok(d.gaps.some((x) => x.league === "MLB" && x.day === "20270219" && x.status === "timeout"));
    assert.equal(stalled, 1);
  } finally { globalThis.fetch = real; }
});

test("9409daee: the season's last final in the current window does not hide next season's fixtures", async () => {
  const final = sg(849799, "2026-10-28T23:08:00Z", "Milwaukee Brewers", "Tampa Bay Rays", { state: "Final", score: [4, 1] });
  const log = [];
  const up = await mlb.upcomingMlb(new Date("2026-10-29T18:00:00Z"), undefined, (u) => Promise.resolve(res(ranged([final, ...FEB19], log)(u))));
  assert.equal(up.games.length, 17);
  assert.equal(up.from, "2027-02-19"); assert.equal(up.to, "2027-02-25"); assert.equal(up.offseason, true);
  // The first request keeps the previous date; discovery starts after the window already read.
  assert.match(log[0], /startDate=2026-10-28&endDate=2026-11-05/);
  assert.match(log[1], /startDate=2026-11-06&.*fields=/);
  assert.ok(!log.slice(1).some((u) => u.includes("startDate=2026-10-28")));
  // A discovered window holding only completed or cancelled fixtures moves on to the next listed date.
  const nov = [sg(849900, "2026-11-20T20:00:00Z", "Seattle Mariners", "Athletics", { state: "Final", score: [2, 3] }), { ...sg(849901, "2026-11-21T20:00:00Z", "Seattle Mariners", "Athletics"), status: { abstractGameState: "Final", detailedState: "Cancelled" } }];
  const up2 = await mlb.upcomingMlb(new Date("2026-10-29T18:00:00Z"), undefined, (u) => Promise.resolve(res(ranged([final, ...nov, ...FEB19])(u))));
  assert.equal(up2.games.length, 17); assert.equal(up2.from, "2027-02-19");
  // Nothing published at all: an empty off-season result, not an error.
  const none = await mlb.upcomingMlb(new Date("2026-10-29T18:00:00Z"), undefined, (u) => Promise.resolve(res(ranged([final])(u))));
  assert.deepEqual([none.games.length, none.offseason], [0, true]);
});

test("b7c5e797: date-only MLB fixtures stay listed on their published day after the placeholder instant", async () => {
  const real = globalThis.fetch, now = Date.now;
  globalThis.fetch = (u) => stub(FEB19, () => res({ events: [] }))(String(u));
  Date.now = () => Date.parse("2027-02-19T16:00:00Z");
  try {
    const d = await R.loadGames(new AbortController().signal);
    const m = d.events.filter((g) => g.league.sport === "MLB");
    assert.equal(m.length, 17);
    const tbd = m.filter((g) => g.dateOnly);
    assert.deepEqual(tbd.map((g) => g.label).sort(), ["Cleveland Guardians at Cincinnati Reds", "Northeastern Huskies at Boston Red Sox"]);
    assert.ok(tbd.every((g) => g.unconfirmed && g.startDate === "2027-02-19"));
    for (const g of tbd) assert.match(R.card(g), /Time to be confirmed[\s\S]*View only/);
  } finally { globalThis.fetch = real; Date.now = now; }
  // The rule: kept through the published date, dropped the day after; confirmed starts keep the instant cutoff.
  const g = { mlb: {}, dateOnly: true, startDate: "2027-02-19" };
  assert.equal(mlb.mlbDateOnlyOpen(g, new Date("2027-02-19T23:00:00Z")), true);
  assert.equal(mlb.mlbDateOnlyOpen(g, new Date("2027-02-20T01:00:00Z")), false);
  assert.equal(mlb.mlbDateOnlyOpen({ ...g, dateOnly: false }, new Date("2027-02-19T16:00:00Z")), false);
  assert.equal(mlb.mlbDateOnlyOpen({ dateOnly: true, startDate: "2027-02-19" }, new Date("2027-02-19T16:00:00Z")), false);
});
