// V16.1 revision tests. Run from web/: node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/v161.test.mjs
// No network and no payments: they read the source, the dictionaries and the committed public/ and dist/ files.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { SPORTS20, scheduled, researchOnly } from "../src/sports.ts";
import { V16_DICTS } from "../src/i18n-v16.ts";
import { V161_KEYS, V161_DICTS } from "../src/i18n-v161.ts";
import { HI_ALL } from "../src/i18n-hi.ts";

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const pub = (p) => new URL(`../public/${p}`, import.meta.url);
const dist = (p) => new URL(`../../dist/${p}`, import.meta.url);

test("cricket is selectable: ESPN Big Bash League and IPL leagues appended, and Cricket is a SPORTS chip", () => {
  const games = src("games.tsx");
  assert.match(games, /\{ id: 21, sport: "Cricket", name: "Big Bash League", path: "cricket\/8044", teams: true, optional: true \}/);
  assert.match(games, /\{ id: 22, sport: "Cricket", name: "Indian Premier League", path: "cricket\/8048", teams: true, optional: true \}/);
  assert.match(games, /export const SPORTS = \[[^\]]*"Cricket"/);
  // ESPN's cricket scoreboard answers a date range with 404; optional leagues then fall back to day-by-day reads.
  assert.match(games, /r\.status !== 400 && !\(lg\.optional && r\.status === 404\)/);
  assert.equal(SPORTS20.find((s) => s.id === "cricket").coverage, "schedule");
  assert.equal(scheduled().length + researchOnly().length, SPORTS20.length);
  assert.equal(researchOnly().length, 8);
});

test("sport tiles have a credited photo or the sport’s own colour", () => {
  const main = src("main.tsx");
  const block = main.slice(main.indexOf("const PHOTOS"), main.indexOf("};", main.indexOf("const PHOTOS")));
  const map = Object.fromEntries([...block.matchAll(/(?:"([^"]+)"|(\w+)): "([a-z-]+)"/g)].map((m) => [m[1] ?? m[2], m[3]]));
  const games = src("games.tsx");
  const chips = JSON.parse(games.match(/export const SPORTS = (\[[^\]]*\])/)[1]);
  const tiles = [...chips, ...researchOnly().map((s) => s.name)];
  assert.equal(new Set(tiles).size, SPORTS20.length, "Each registered sport has a tile");
  const credits = readFileSync(pub("photo-credits.html"), "utf8");
  for (const t of tiles) {
    if (["Floorball", "Water polo"].includes(t)) {
      assert.match(main, /className="tile-art"/);
      assert.match(SPORTS20.find(s => s.name === t).color, /^#[0-9A-F]{6}$/i);
      continue;
    }
    assert.ok(map[t], `${t} has a PHOTOS entry`);
    assert.ok(existsSync(pub(`img/${map[t]}.webp`)), `${t} -> img/${map[t]}.webp exists`);
    if (!["nba", "nhl", "nfl", "mlb", "tennis", "football", "ufc"].includes(map[t])) assert.ok(credits.includes(`./img/${map[t]}.webp`), `${map[t]} is credited`);
  }
  assert.ok(main.includes('href="./photo-credits.html"'), "the footer links the credits page");
});

test("Hindi covers the whole interface, and every V16.1 string exists in all 10 non-English languages", () => {
  assert.ok(Object.keys(HI_ALL).length >= 680);
  const ph = (s) => [...s.matchAll(/\{\w+\}/g)].map((x) => x[0]).sort().join(",");
  for (const l of ["fr", "es", "pt", "it", "ru", "ja", "zh", "th", "pcm", "hi"]) {
    for (const k of V161_KEYS) {
      assert.ok(V16_DICTS[l][k], `${l} has ${k}`);
      assert.equal(ph(V161_DICTS[l][k]), ph(k), `${l} keeps placeholders in ${k}`);
    }
  }
  for (const k of ["Connect a wallet to pay", "Any day", "Payment is final. There is no refund if the Swarm refuses the job or does not deliver. The same selection cannot be charged twice from this wallet.", "Research locked"])
    assert.match(V16_DICTS.hi[k], /[ऀ-ॿ]/, `hi "${k}" is Devanagari`);
  assert.equal(V16_DICTS.hi["Research locked"], "शोध लॉक");
});

test("the committed dist is built from this source: V16 headline, Hindi option and lock label ship", () => {
  const html = readFileSync(dist("index.html"), "utf8");
  const js = [...html.matchAll(/src="\.\/(assets\/index-[\w-]+\.js)"/g)].map((m) => m[1]);
  assert.equal(js.length, 1, "index.html loads one relative entry bundle");
  const bundle = readFileSync(dist(js[0]), "utf8");
  for (const s of ["Get Swarm sports forecasts", "हिन्दी", "Research locked", "Big Bash League", "photo-credits.html"]) assert.ok(bundle.includes(s), `bundle has ${s}`);
  for (const f of readdirSync(new URL("../public/img/", import.meta.url))) assert.ok(existsSync(dist(`img/${f}`)), `dist/img/${f}`);
  assert.ok(existsSync(dist("photo-credits.html")));
});
