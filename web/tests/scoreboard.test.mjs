import test from "node:test";
import assert from "node:assert/strict";
import { hasLiveScores, readScores, scoreWindow } from "../src/scoreboard.ts";

import { scoreFeed } from "../src/scoreFeed.ts";

const now = Date.parse("2026-12-06T01:00:00Z");
const date = "2026-12-05T23:00:00Z";
const status = (state, extra = {}) => ({ type: { state }, ...extra });
const fighters = ["Blue", "Red"].map(displayName => ({ athlete: { displayName }, score: 0 }));
const teams = [{ team: { displayName: "Nord" }, score: "0" }, { team: { displayName: "Sud" }, score: "2" }];
const game = { id: "35", date, competitors: teams, status: status("in", { period: 2, displayClock: "12:24" }) };
const feed = (contests, parent) => ({ events: [{ date, status: parent, competitions: contests }] });

test("a bout has its own round and clock, never its card's state or judges' placeholder totals", () => {
  const contests = [{ ...game, competitors: fighters, status: status("in", { period: 3, displayClock: "1:08" }) },
    { id: "22", date, competitors: fighters }, { id: "56", date, competitors: fighters, status: status("pre") }];
  const result = readScores(feed(contests, status("in")), "mma/ufc", now);
  assert.equal(result.length, 1);
  assert.deepEqual([result[0].round, result[0].clock, result[0].phase], [3, "1:08", "live"]);
  assert.equal(result[0].sides[0].score, undefined);
});

test("a live zero, a missing score and a recent final stay distinct across midnight", () => {
  const done = { ...game, id: "1", status: status("post") };
  const [live, final] = readScores(feed([done, { ...game, competitors: [teams[0], { team: teams[1].team }] }]), "hockey/nhl", now);
  assert.deepEqual(live.sides.map(x => x.score), ["0", undefined]);
  assert.deepEqual([live.detail, final.phase], ["P 2 · 12:24", "final"]);
  assert.deepEqual(readScores(feed([done]), "hockey/nhl", now + 86400000), []);
  assert.throws(() => readScores({}, "hockey/nhl", now));
});

test("sets, service delays and suspended games are displayed as reported", () => {
  const set = { ...game, competitors: fighters.map(side => ({ ...side, score: undefined, linescores: [{ value: 0 }, { value: 6 }] })) };
  const [tennis] = readScores({ events: [{ groupings: [{ competitions: [set, set] }] }] }, "tennis/wta", now);
  assert.deepEqual(tennis.sides[0].sets, ["0", "6"]);
  assert.equal(tennis.sides[0].score, undefined);
  const [paused] = readScores(feed([{ ...game, status: { type: { name: "STATUS_SUSPENDED", state: "in", detail: "Rain delay" } } }]), "soccer/eng.1", now);
  assert.equal(paused.phase, "break");
  assert.equal(paused.detail, "Rain delay");
  assert.equal(hasLiveScores("openboxing/heavyweight"), false);
  assert.equal(hasLiveScores("mma/ufc"), true);
});

test("selected games start and stop automatic checks at their coverage boundaries", () => {
  const hour = 3600000;
  assert.deepEqual(scoreWindow("hockey/nhl", now, now - 2 * hour), { active: false, next: now - hour });
  assert.deepEqual(scoreWindow("hockey/nhl", now, now - hour), { active: true, next: now });
  assert.equal(scoreWindow("hockey/nhl", now, now + 36 * hour).active, false);
  assert.equal(scoreWindow("cricket/8044", now, now + 50 * hour).active, true);
});

test("multiple selection cards share one league feed and discard a late response after removal", async t => {
  const page = new EventTarget();
  page.hidden = false;
  globalThis.document = page;
  const requests = [];
  t.mock.method(globalThis, "fetch", (url, { signal }) => new Promise(resolve => requests.push({ url, signal, resolve })));
  const feed = scoreFeed("hockey/nhl");
  const stop1 = feed.subscribe(() => {});
  const stop2 = feed.subscribe(() => {});
  try {
    await Promise.resolve();
    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /hockey\/nhl\/scoreboard$/);
    stop1();
    assert.equal(requests[0].signal.aborted, false);
    page.hidden = true;
    page.dispatchEvent(new Event("visibilitychange"));
    assert.equal(requests[0].signal.aborted, true);
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    assert.equal(requests.length, 2);
    requests[1].resolve(Response.json({ events: [] }));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(feed.snapshot().rows, []);
    stop2();
    requests[0].resolve(Response.json({ events: [] }));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(feed.snapshot(), undefined);
  } finally {
    stop2();
    delete globalThis.document;
  }
});
