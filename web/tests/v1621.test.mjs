// V16.2.1 revision tests, one block per reviewer finding. Run from web/:
// node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/v1621.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
const shown = [];
globalThis.Notification = class { static permission = "granted"; static requestPermission = async () => "granted"; constructor(t, o) { shown.push([t, o]); } };
const { admissionProxy } = await import("../worker/src/index.ts");
const { recheckAgainstFeed, materialOdds } = await import("../src/engine/deadline.ts");
// swarm.ts (also imported by orders.ts) imports games.tsx (JSX), which Node's type stripping cannot load: those two
// are bundled with Vite's own esbuild first.
const { build } = await import("esbuild");
const { mkdtempSync, writeFileSync } = await import("node:fs");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const dir = mkdtempSync(join(tmpdir(), "imd-v1621-"));
const bundled = async (rel) => {
  const out = await build({ entryPoints: [new URL(rel, import.meta.url).pathname], bundle: true, format: "esm", platform: "node", write: false, jsx: "automatic", logLevel: "silent" });
  const f = join(dir, rel.replace(/\W+/g, "_") + ".mjs"); writeFileSync(f, out.outputFiles[0].text); return import(f);
};
const { settle, periodOf } = await bundled("../src/swarm.ts");
const { admissionCheck, admissionDecision } = await bundled("../src/orders.ts");
const { primaryPrice, alternatives } = await import("../src/reportdoc.ts");
const { parseTsdb, syncSchedules, readSchedule } = await import("../worker/src/schedule.ts");
const { d1 } = await import("../worker/test/d1-shim.mjs");
const { notifyOnce, setOptIn, optedIn } = await import("../src/prefs.ts");
const { capacityOpen } = await import("../src/capacity.ts");
const { refusalOf } = await import("../src/refusal.ts");

const BODY = JSON.stringify({ objective: "x", shape: "chain", steps: [] });
const proxied = async (status, text) => {
  const [j, code] = await admissionProxy(JSON.stringify({ action: "job.open", input: JSON.parse(BODY) }), async () => new Response(text, { status }));
  return admissionCheck(BODY, "https://w.example", async () => new Response(JSON.stringify(j), { status: code }));
};

test("b2587d85: a Worker answer of accepting:false keeps the operator switch closed", () => {
  const now = Date.now();
  assert.equal(capacityOpen({ accepting: false, reasons: ["payments-switched-off"], queue: 0, maxOpen: 0, at: now }, now), false);
  assert.equal(capacityOpen(null, now), false);
  assert.equal(capacityOpen({ accepting: true, reasons: [], mode: "atomic", queue: 0, maxOpen: 5, at: now - 121_000 }, now), false, "stale answer");
  assert.equal(capacityOpen({ accepting: true, reasons: [], mode: "atomic", queue: 0, maxOpen: 5, at: now }, now), true);
});

test("92092cd8: only an affirmative job.open decision admits; HTML and {ok:false} do not", async () => {
  const html = await proxied(200, "<html>Temporary error</html>");
  assert.equal(html.ok, false); assert.equal(html.unavailable, true);
  const [, code] = await admissionProxy(JSON.stringify({ action: "job.open", input: {} }), async () => new Response("<html>x</html>", { status: 200 }));
  assert.equal(code, 502);
  assert.equal((await proxied(200, JSON.stringify({ ok: false }))).ok, false);
  assert.equal((await proxied(200, JSON.stringify({ action: "job.open", kind: "job", blockers: [] }))).ok, false, "no plan");
  // V16.2.2: the approval fixture now has the live job.open stage shape (kind "report"; title, short, skill, stage).
  const good = await proxied(200, JSON.stringify({ action: "job.open", kind: "report", plan: [{ title: "Research", short: "r", skill: "research", stage: "research" }, { title: "Report", short: "w", skill: "write", stage: "report" }], blockers: [] }));
  assert.deepEqual(good, { ok: true, plan: 2 });
  const refused = await proxied(200, JSON.stringify({ action: "job.open", plan: [], blockers: [{ code: "body_invalid", detail: "objective too long" }] }));
  assert.equal(refused.ok, false); assert.equal(refused.reason, "objective too long"); assert.ok(!refused.unavailable);
  assert.equal(admissionDecision([]), null);
});

test("2b9d63f2: a new readAt with unchanged prices is not a change; a moved price is", () => {
  const ev = (readAt, home = -110) => ({ key: "nhl:1", start: "2026-12-01T19:00:00Z", league: { name: "NHL" }, odds: { provider: "DraftKings", home, away: -110, readAt, quotes: [{ provider: "DraftKings", home, away: -110 }] } });
  const now = Date.parse("2026-11-30T14:01:00Z");
  const a = recheckAgainstFeed([ev("2026-11-30T14:00:00Z")], { events: [ev("2026-11-30T14:01:00Z")], failed: [] }, null, now);
  assert.equal(a.changed, false); assert.deepEqual(a.moved, []); assert.equal(a.eligible[0].odds.readAt, "2026-11-30T14:01:00Z", "fresh observation kept");
  const b = recheckAgainstFeed([ev("2026-11-30T14:01:00Z")], { events: [ev("2026-11-30T14:02:00Z")], failed: [] }, null, now);
  assert.equal(b.changed, false);
  const c = recheckAgainstFeed([ev("2026-11-30T14:01:00Z")], { events: [ev("2026-11-30T14:02:00Z", -125)], failed: [] }, null, now);
  assert.equal(c.changed, true);
  assert.equal(materialOdds({ a: 1, readAt: "x" }), materialOdds({ readAt: "y", a: 1 }));
});

test("fd4d46b6: a first-period total is graded from the first-period score, else unverifiable", async () => {
  const comp = (id, lines) => ({ header: { competitions: [{ id, status: { type: { completed: true, name: "STATUS_FINAL" } }, competitors: [
    { homeAway: "home", winner: true, score: "4", team: { displayName: "Fixture Team A" }, ...(lines ? { linescores: [{ value: 0 }, { value: 2 }, { value: 2 }] } : {}) },
    { homeAway: "away", winner: false, score: "3", team: { displayName: "Fixture Team B" }, ...(lines ? { linescores: [{ value: 0 }, { value: 1 }, { value: 2 }] } : {}) }] }] } });
  const g = (id) => ({ league: "NHL", espnId: id, verdict: "pick", pick: { type: "total", market: "First period total", period: "1st period", line: 1.5, selection: "Over 1.5" } });
  globalThis.fetch = async (url) => new Response(JSON.stringify(comp(new URL(url).searchParams.get("event"), String(url).includes("event=11"))));
  assert.equal((await settle(g("11"), "hockey/nhl")).result, "lost");
  assert.equal((await settle(g("12"), "hockey/nhl")).result, "manual");
  const full = { ...g("13"), pick: { type: "total", market: "Total goals", line: 6.5, selection: "Over 6.5" } };
  assert.equal((await settle(full, "hockey/nhl")).result, "won");
  assert.deepEqual(periodOf("Total 1st period"), { n: 1, kind: "period" });
  assert.equal(periodOf("Moneyline full game"), null);
});

test("610b296c: the primary price and alternatives use the complete market identity", () => {
  const row = (period, line, decimal, p) => ({ market: "Total", line, unit: "goals", period, outcome: `Over ${line}`, probability: p, book: "Book", decimal, at: "2026-11-30T10:00:00Z", prop: false });
  const e = { n: 1, label: "A vs B", sides: [], verdict: "pick", findings: [], notes: [], sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md: "",
    primary: { selection: "Over 1.5", market: "Total", line: 1.5, unit: "goals", period: "first period" },
    prices: [row(undefined, 1.5, 1.2, 0.8), row("first period", 1.5, 1.9, 0.55), row("first period", 0.5, 1.25, 0.78)] };
  assert.equal(primaryPrice(e).decimal, 1.9);
  assert.deepEqual(alternatives(e).map((x) => [x.period, x.line]), [[undefined, 1.5], ["first period", 0.5]]);
  assert.equal(primaryPrice({ ...e, prices: [row(undefined, 1.5, 1.2, 0.8)] }), undefined, "a full-game price never stands in");
});

test("0afc5a47: a successful day removes withdrawn fixtures; a failed day makes the sport partial", async () => {
  const db = d1();
  const t0 = new Date("2026-11-30T14:00:00Z");
  const snooker = (ev) => async (url) => (String(url).includes("s=Snooker") ? ev(String(url)) : new Response(JSON.stringify({ events: null })));
  await syncSchedules(db, { SCHEDULE_SLICE: "12" }, snooker((u) => new Response(JSON.stringify({ events: !u.includes("d=2026-11-30") ? null : [{ idEvent: "77", strEvent: "Fixture R1", strLeague: "World Snooker", strTimestamp: "2026-11-30T18:00:00" }] }))), t0, 12);
  assert.deepEqual((await readSchedule(db, "snooker", t0)).events.map((e) => e.id), ["snooker:tsdb:77"]);
  await db.prepare("UPDATE sched_cursor SET v = 0").bind().run();
  const t1 = new Date("2026-11-30T14:01:00Z");
  const r = await syncSchedules(db, { SCHEDULE_SLICE: "12" }, snooker((u) => (u.includes("d=2026-11-30") ? new Response(JSON.stringify({ events: null })) : new Response("down", { status: 503 }))), t1, 12);
  assert.ok(r.errors.some((x) => /snooker 2026-12-01 HTTP 503/.test(x)));
  const out = await readSchedule(db, "snooker", t1);
  assert.deepEqual(out.events, []);
  const st = out.status.find((s) => s.sport === "snooker");
  assert.equal(st.state, "partial"); assert.match(st.detail, /2026-12-01 HTTP 503/);
});

test("5bdfbfbb: TheSportsDB Fighting events count as boxing only when the league is boxing", () => {
  const at = "2026-11-30T14:00:00Z";
  assert.deepEqual(parseTsdb("boxing", { events: [{ idEvent: "77", strEvent: "Fixture wrestling event", strLeague: "WWE", strSport: "Fighting", strTimestamp: "2026-12-01T18:00:00" }] }, at), []);
  assert.equal(parseTsdb("boxing", { events: [{ idEvent: "78", strEvent: "A vs B", strLeague: "Boxing", strSport: "Fighting", strTimestamp: "2026-12-01T18:00:00" }] }, at).length, 1);
  assert.equal(parseTsdb("snooker", { events: [{ idEvent: "79", strEvent: "C vs D", strLeague: "World Snooker", strTimestamp: "2026-12-01T18:00:00" }] }, at).length, 1);
});

test("13b11032: opting out stops every report-ready sender; delivery needs an owner and is deduplicated", () => {
  setOptIn(false);
  assert.equal(optedIn(), false);
  assert.equal(notifyOnce("0xabc", "0x01", "IMD PICKS", "ready"), false);
  assert.equal(shown.length, 0);
  setOptIn(true);
  assert.equal(notifyOnce(null, "0x02", "IMD PICKS", "ready"), false, "no owner, no notice");
  assert.equal(notifyOnce("0xABC", "0x02", "IMD PICKS", "ready"), true);
  assert.equal(notifyOnce("0xabc", "0x02", "IMD PICKS", "ready"), false, "dedup per wallet and request");
  assert.equal(shown.length, 1);
});

test("01b0bbc6: the refusal's outcome record gives the reason and the character limit", () => {
  const r = refusalOf({ status: "refused", reason: "body_invalid", detail: "objective: Too big: expected string to have <=8000 characters" }, "ipfs://x");
  assert.equal(r.reason, "body_invalid"); assert.equal(r.limit, 8000);
  assert.equal(refusalOf({ outcome: { error: { code: "no_capacity", message: "queue full" } } }, "ipfs://y").detail, "queue full");
});
