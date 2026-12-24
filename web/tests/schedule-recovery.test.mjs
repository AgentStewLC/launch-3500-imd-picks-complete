import test from "node:test";
import assert from "node:assert/strict";
import { recoverSchedule, RETAIN_SCHEDULE_MS } from "../src/scheduleRecovery.ts";

const now = Date.parse("2026-12-24T16:00:00Z");
const game = (key, league = "NHL", start = "2026-12-27T01:00:00Z") => ({
  key, league: { name: league, path: league === "NHL" ? "hockey/nhl" : "basketball/nba" }, start,
  label: key, competitors: [], odds: { provider: "Source", home: -110, away: 100 },
});
const calendar = (events, extra = {}) => ({ events, failed: [], unavailable: [], gaps: [], pending: [], at: now, ...extra });

test("a failed league retains its recent fixtures without presenting old odds as fresh", () => {
  const old = calendar([game("nhl"), game("nba", "NBA")]);
  const result = recoverSchedule(old, calendar([], { failed: ["NHL"], at: now + 60_000 }), now + 60_000);
  assert.deepEqual(result.events.map(row => row.key), ["nhl"]);
  assert.equal(result.events[0].odds, undefined);
  assert.equal(old.events[0].odds.provider, "Source");
  assert.equal(result.retainedAt.nhl, now);
  assert.deepEqual(result.failed, ["NHL"]);
});

test("a successful empty refresh removes old fixtures; fresh replacements keep current details", () => {
  const old = calendar([game("nhl")]);
  assert.deepEqual(recoverSchedule(old, calendar([]), now).events, []);
  const fresh = { ...game("nhl"), start: "2026-12-28T01:00:00Z" };
  const result = recoverSchedule(old, calendar([fresh], { failed: ["NHL"] }), now);
  assert.deepEqual(result.events, [fresh]);
  assert.deepEqual(result.retainedAt, {});
});

test("successive outages do not renew retained rows and begun or expired rows are removed", () => {
  const old = calendar([game("nhl"), game("ended", "NHL", "2026-12-24T15:00:00Z")]);
  const failed = calendar([], { failed: ["NHL"], at: now + 60_000 });
  const first = recoverSchedule(old, failed, now + 60_000);
  const second = recoverSchedule(first, { ...failed, at: now + 120_000 }, now + 120_000);
  assert.equal(second.retainedAt.nhl, now);
  assert.deepEqual(second.events.map(row => row.key), ["nhl"]);
  assert.deepEqual(recoverSchedule(second, failed, now + RETAIN_SCHEDULE_MS + 1).events, []);
});

test("partial day failures retain only affected fixtures, including evening US games", () => {
  const old = calendar([game("evening"), game("later", "NHL", "2026-12-29T01:00:00Z")]);
  const result = recoverSchedule(old, calendar([], { gaps: [{ league: "NHL", day: "20261226", status: 502 }] }), now);
  assert.deepEqual(result.events.map(row => row.key), ["evening"]);
  assert.equal(result.retainedAt.evening, now);
  assert.equal(result.gaps[0].status, 502);
});

test("in-progress leagues retain rows until their successful refresh settles", () => {
  const old = calendar([game("nhl")]);
  const partial = recoverSchedule(old, calendar([], { pending: ["NHL"] }), now);
  assert.equal(partial.events.length, 1);
  assert.deepEqual(recoverSchedule(partial, calendar([]), now).events, []);
});
