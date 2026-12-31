// V16.2 tests. Run from web/: node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/v162.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { COVERAGE, PROVIDERS, feedState } from "../src/coverage.ts";
import { SPORTS20 } from "../src/sports.ts";
import { V21, V21_KEYS } from "../src/i18n-ui/v21.ts";
import { d1 } from "../worker/test/d1-shim.mjs";
import { dedup, norm, parseTsdb, parsePanda, plan, stableId, syncSchedules, readSchedule, TSDB_SPORTS } from "../worker/src/schedule.ts";

test("coverage lists all registered sports exactly once, with a provider or an honest 'none'", () => {
  assert.equal(COVERAGE.length, SPORTS20.length);
  assert.deepEqual(new Set(COVERAGE.map((c) => c.sport)), new Set(SPORTS20.map((s) => s.id)));
  for (const c of COVERAGE) {
    if (c.feed === "none") assert.equal(c.provider, null);
    else assert.ok(PROVIDERS[c.provider], c.sport);
    if (c.feed === "worker") assert.ok(PROVIDERS[c.provider].secret, `${c.sport} needs a Cloudflare secret name`);
  }
});

test("feed states never conflate empty, failed, not activated and unsupported", () => {
  const w = COVERAGE.find((c) => c.sport === "snooker"), none = COVERAGE.find((c) => c.feed === "none");
  assert.equal(feedState(none, { configured: true, ok: true, count: 5 }), "unsupported");
  assert.equal(feedState(w, { configured: false }), "not-activated");
  assert.equal(feedState(w, { configured: true, ok: false, count: 3 }), "failed");
  assert.equal(feedState(w, { configured: true, ok: true, count: 0 }), "empty");
  assert.equal(feedState(w, { configured: true, ok: true, count: 2 }), "events");
});

test("TheSportsDB parsing: UTC, stable ids, participants; untimed events skipped", () => {
  const evs = parseTsdb("handball", { events: [
    { idEvent: "1", strEvent: "A vs B", strLeague: "EHF", strHomeTeam: "A", strAwayTeam: "B", strTimestamp: "2026-12-01T17:45:00" },
    { idEvent: "2", strEvent: "No time", dateEvent: "2026-12-01", strTime: null },
    { strEvent: "C vs D", strHomeTeam: "C", strAwayTeam: "D", dateEvent: "2026-12-02", strTime: "18:00:00" },
  ] }, "2026-11-30T00:00:00Z");
  assert.equal(evs.length, 2);
  assert.equal(evs[0].id, "handball:tsdb:1");
  assert.equal(evs[0].startUtc, "2026-12-01T17:45:00.000Z");
  assert.deepEqual(evs[0].participants, ["A", "B"]);
  assert.equal(evs[1].id, stableId("handball", "tsdb", undefined, "2026-12-02T18:00:00.000Z", ["C", "D"]));
  assert.equal(parseTsdb("darts", { events: null }, "x").length, 0, "null list = empty schedule, not an error");
});

test("dedup merges the same fixture across feeds (accents, order, 30-minute window)", () => {
  const base = { sport: "snooker", league: "", name: "", source: "", sourceUrl: "", fetchedAt: "" };
  const out = dedup([
    { ...base, id: "a", startUtc: "2026-12-01T12:00:00Z", participants: ["Zhao Xintong", "Judd Trump"] },
    { ...base, id: "b", startUtc: "2026-12-01T12:20:00Z", participants: ["judd trump", "Zhao Xintóng"] },
    { ...base, id: "c", startUtc: "2026-12-01T15:00:00Z", participants: ["Judd Trump", "Zhao Xintong"] },
  ]);
  assert.deepEqual(out.map((e) => e.id), ["a", "c"]);
  assert.equal(norm("Rębecki"), "rebecki");
});

test("PandaScore parsing keeps multi-team esports fixtures", () => {
  const evs = parsePanda([{ id: 9, name: "NAVI vs G2", scheduled_at: "2026-12-03T15:00:00Z", videogame: { name: "CS2" }, league: { name: "BLAST" }, opponents: [{ opponent: { name: "NAVI" } }, { opponent: { name: "G2" } }] }], "now");
  assert.equal(evs[0].id, "esports:panda:9");
  assert.equal(evs[0].league, "CS2 BLAST");
});

test("sync plan rotates through 14 days without exceeding the slice (free 30 req/min)", () => {
  const n = Object.keys(TSDB_SPORTS).length * 14;
  let cur = 0; const seen = new Set();
  for (let i = 0; i < Math.ceil(n / 6); i++) { const p = plan(new Date("2026-12-01T00:00:00Z"), 14, cur, 6); assert.ok(p.pairs.length <= 6); p.pairs.forEach((x) => seen.add(x.join())); cur = p.next; }
  assert.equal(seen.size, n);
});

// Minimal in-memory D1 stand-in for the two tables the sync writes.
function memDb() {
  const ev = new Map(), st = new Map(), cur = new Map();
  const api = { prepare(sql) { return { bind(...v) { return {
    async run() {
      if (sql.startsWith("INSERT INTO sched_events")) ev.set(v[0], { id: v[0], sport: v[1], start_utc: v[2], doc: v[3] });
      else if (sql.startsWith("INSERT INTO sched_status")) st.set(v[0], { sport: v[0], state: v[1], detail: v[2], count: v[3], checked_at: v[4] });
      else if (sql.startsWith("INSERT INTO sched_cursor")) cur.set("tsdb", v[0]);
      else if (sql.startsWith("DELETE FROM sched_events")) for (const [k, r] of ev) if (r.start_utc < v[0]) ev.delete(k);
    },
    async first() { if (sql.includes("sched_cursor")) return cur.has("tsdb") ? { v: cur.get("tsdb") } : null; if (sql.includes("COUNT")) return { n: [...ev.values()].filter((r) => r.sport === v[0] && r.start_utc > v[1]).length }; return null; },
    async all() { if (sql.includes("sched_status")) return { results: [...st.values()] }; const rows = [...ev.values()].filter((r) => (sql.includes("sport = ?1") ? r.sport === v[0] && r.start_utc > v[1] : r.start_utc > v[0])); return { results: rows.sort((a, b) => (a.start_utc < b.start_utc ? -1 : 1)) }; },
  }; } }; } };
  return { api, ev, st };
}

test("syncSchedules stores, reports failures per sport and never invents events", async () => {
  // V16.2.1: a real in-memory SQLite D1 (worker/test/d1-shim.mjs) instead of a hand-written mock.
  const api = d1();
  const now = new Date("2026-11-30T22:00:00Z");
  const fetcher = async (url) => {
    if (url.includes("s=Snooker")) return new Response(JSON.stringify({ events: [{ idEvent: "77", strEvent: "UK Championship R1", strLeague: "World Snooker", strTimestamp: "2026-12-01T13:00:00" }] }));
    if (url.includes("s=Darts")) return new Response("unavailable", { status: 503 });
    return new Response(JSON.stringify({ events: null }));
  };
  const r = await syncSchedules(api, { SCHEDULE_SLICE: "6" }, fetcher, now, 8);
  assert.equal(r.used, 7); // V16.3: 6 TheSportsDB day slices + the keyless OpenBoxing title-bout list (minute 0 slot)
  const st = new Map((await api.prepare("SELECT * FROM sched_status").bind().all()).results.map((x) => [x.sport, x]));
  assert.equal(st.get("darts").state, "failed");
  assert.match(st.get("darts").detail, /503/);
  assert.equal(st.get("snooker").state, "ok");
  assert.equal(st.get("esports").state, "not-configured");
  const out = await readSchedule(api, "snooker", now);
  assert.equal(out.events.length, 1);
  assert.equal(out.events[0].id, "snooker:tsdb:77");
  assert.equal((await readSchedule(api, "handball", now)).events.length, 0);
});

test("V16.2 strings are translated in all 10 non-English languages, placeholders kept", () => {
  for (const [lang, d] of Object.entries(V21)) for (const k of V21_KEYS) {
    assert.ok(d[k], `${lang}: ${k}`);
    for (const ph of k.match(/\{\w+\}/g) ?? []) assert.ok(d[k].includes(ph), `${lang} lost ${ph} in ${k}`);
  }
  assert.equal(Object.keys(V21).length, 10);
});

test("the export is rebuilt from the current job builder (root cause of the refused 14-event request)", () => {
  const dir = new URL("../../dist/assets/", import.meta.url);
  if (!existsSync(dir)) return;
  const js = readdirSync(dir).filter((f) => /^index-.*\.js$/.test(f)).map((f) => readFileSync(new URL(f, dir), "utf8")).join("");
  assert.ok(!js.includes("never follow a single statistic blindly"), "dist still carries the pre-7ccb90d single-objective builder");
  assert.ok(!js.includes("Delivery (V16.1): the delivery carries report.md only"), "dist still carries the refused body's text");
  // V17 replaced the two-stage chain (which lost job 2ca87b37) with one native research-report stage.
  // V18 reworded the stage opening (specialist passes run inside the one stage); the time reservation is unchanged.
  // V18.1 replaced the single stage with two specialist stages and a reviewer stage; V18.2 keeps that chain.
  assert.ok(js.includes("Stage 3 of 3, risk reviewer") && js.includes("Research <=60% of your time"), "dist carries the current three-stage builder with admission limits");
  assert.ok(js.includes("A newer version of IMD PICKS is available"), "dist carries the stale-bundle guard");
});

test("TSDB respects Retry-After across cron ticks without skipping queued sports", async () => {
 const db=d1(), calls=[];
 const fetcher=async url=>{
   calls.push(new URL(url).searchParams.get("s"));
   return calls.length===1 ? new Response("",{status:429,headers:{"Retry-After":"180"}}) : Response.json({events:null});
 };
 for(const minute of [1,2,3,4])await syncSchedules(db,{},fetcher,new Date(Date.UTC(2026,11,31,12,minute)));
 assert.deepEqual(calls,["Fighting","Darts"]);
});
