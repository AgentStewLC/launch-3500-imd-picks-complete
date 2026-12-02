// V17: the two-stage brief these tests pin is now legacyJobBody (kept for the old-versus-new comparison); the sent
// single-stage brief is covered by tests/v17.test.mjs.
// V16.3 revision regression tests: one block per reviewer finding (reproduction first, then the fixed behaviour).
// Run from web/: node --test --experimental-strip-types tests/v1630-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { d1 } from "../worker/test/d1-shim.mjs";

const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v1630-"));
let seq = 0;
const load = async (rel, env = {}) => {
  const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": JSON.stringify(env) }, jsx: "automatic" });
  const f = join(dir, `${rel.replace(/\W+/g, "_")}_${seq++}.mjs`); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href);
};
const res = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => (typeof body === "string" ? JSON.parse(body) : body), text: async () => JSON.stringify(body) });
const ENABLED = { VITE_PAID_RESEARCH_OPEN: "true", VITE_IMD_ARCHIVE_URL: "https://worker.example" };

test("0e51a84c: the runtime file is authoritative; false, 404 and malformed all close an enabled build", async () => {
  for (const [name, r] of [["false", res(200, { workerUrl: "https://worker.example", paidResearchOpen: false })], ["404", res(404, {})], ["string", res(200, { paidResearchOpen: "false" })]]) {
    const C = await load("../src/config.ts", ENABLED);
    assert.equal(C.PAID_RESEARCH_OPEN, true, "build flag starts enabled");
    const out = await C.loadRuntime(async () => r);
    assert.equal(out.paidResearchOpen, false, name); assert.equal(C.PAID_RESEARCH_OPEN, false, name);
  }
  const C = await load("../src/config.ts", ENABLED);
  assert.equal((await C.loadRuntime(async () => { throw new Error("timeout"); })).paidResearchOpen, false, "timeout");
  const D = await load("../src/config.ts", {});
  assert.equal((await D.loadRuntime(async () => res(200, { workerUrl: "https://worker.example", paidResearchOpen: true }))).paidResearchOpen, true, "explicit true + https opens");
});

test("16819698: capacity must be a complete, consistent, fresh Worker answer", async () => {
  const K = await load("../src/capacity.ts");
  const now = Date.now();
  assert.equal(K.capacityOpen(K.parseCapacity({ accepting: true }, now), now), false, "missing fields");
  const contra = K.parseCapacity({ accepting: true, reasons: ["payments-switched-off"], queue: 9, maxOpen: 8, at: 0 }, now);
  assert.equal(K.capacityOpen(contra, now), false, "contradictory"); assert.equal(contra.at, 0, "Worker time is never replaced");
  assert.equal(K.capacityOpen(K.parseCapacity({ accepting: true, reasons: [], mode: "atomic", queue: 8, maxOpen: 8, at: now }, now), now), false, "queue not below maxOpen");
  assert.equal(K.capacityOpen(K.parseCapacity({ accepting: true, reasons: [], mode: "atomic", queue: 1.5, maxOpen: 8, at: now }, now), now), false, "non-integer");
  assert.equal(K.capacityOpen(K.parseCapacity({ accepting: true, reasons: [], mode: "atomic", queue: 1, maxOpen: 8, at: now - 130_000 }, now), now), false, "stale Worker timestamp");
  assert.equal(K.capacityOpen(K.parseCapacity({ accepting: true, reasons: [], mode: "atomic", queue: 1, maxOpen: 8, at: now + 600_000 }, now), now), false, "future timestamp");
  assert.equal(K.capacityOpen(K.parseCapacity({ accepting: true, reasons: [], mode: "atomic", queue: 1, maxOpen: 8, at: now - 5_000 }, now), now), true, "valid answer opens");
});

test("16819698: the Worker's /capacity carries its own generation time and counts checkout purchases", async () => {
  const W = await import("../worker/src/index.ts");
  const { Store } = await import("../worker/src/store.ts");
  const db = d1(); const store = new Store(db); await store.init();
  const c = await W.capacity({ DB: db }, store, 1_800_000_000_000);
  assert.equal(c.at, 1_800_000_000_000); assert.equal(c.accepting, false);
});

test("239742ea: checkout Purchased + Intake outcomes drive queue, latency and owner lookup", async () => {
  const X = await import("../worker/src/checkout.ts");
  const W = await import("../worker/src/index.ts");
  const { Store } = await import("../worker/src/store.ts");
  const db = d1(); const store = new Store(db); await store.init();
  const rid = "0x" + "ab".repeat(32), cust = "0x83027ad9d0d5374335086c539dadd1db983441b0", tx = "0x55a96dd163b79a04918db9ee7165623c3a965bd1d3b116b9210cac7b37bd8152";
  let done = false;
  const reader = {
    head: async () => 26_531_000n,
    purchases: async (f, t) => (26_530_964n >= f && 26_530_964n <= t ? [{ requestId: rid, customer: cust, clientOrderId: "0x" + "01".repeat(32), events: 14, price: 2n * 10n ** 18n, swarm: 5n * 10n ** 17n, burn: 1n, wallet1: 1n, wallet2: 1n, bodyHash: "0x" + "02".repeat(32), tx, block: 26_530_964n }] : []),
    requests: async (f, t) => (26_530_964n >= f && 26_530_964n <= t ? [{ requestId: rid, payer: X.CHECKOUT_ADDRESS.toLowerCase(), asset: X.IMD_ADDRESS.toLowerCase(), amount: 5n * 10n ** 17n, tx, block: 26_530_964n }] : []),
    completions: async (ids) => (done && ids.includes(rid) ? [{ requestId: rid, status: 0, resultHash: "0x" + "03".repeat(32), uri: "ipfs://bafy", delivered: true, tx: "0x" + "04".repeat(32), block: 26_531_100n }] : []),
    blockTime: async (b) => (b === 26_530_964n ? 1_800_000_000 : 1_800_000_900),
  };
  await X.checkoutPass(db, reader, { span: 20_000n, windows: 1, startBlock: 26_530_000n });
  assert.equal(await X.checkoutOpenCount(db), 1, "the escrow-invisible purchase is open");
  assert.equal((await W.capacity({ DB: db }, store)).queue, 1, "capacity counts it");
  assert.equal(await X.checkoutCustomerOf(db, rid), cust, "owner-scoped archive lookup");
  done = true; reader.head = async () => 26_531_200n;
  await X.checkoutPass(db, reader, { span: 20_000n, windows: 1 });
  assert.equal(await X.checkoutOpenCount(db), 0);
  const l = await X.checkoutLatency(db);
  assert.deepEqual(l.samples.map((s) => [s.events, s.seconds]), [[14, 900]], "measured latency");
  const [row] = await X.checkoutByCustomer(db, cust);
  assert.equal(row.status, "Delivered"); assert.equal(row.uri, "ipfs://bafy"); assert.equal(row.intake.ok, true, "0.5 IMD Intake payment recorded");
});

test("da49ab30: The Odds API fetches fixtures under the default budget and rotates over league keys", async () => {
  const S = await import("../worker/src/schedule.ts");
  const db = d1(); const calls = [];
  const fetcher = async (u) => { calls.push(String(u)); if (String(u).includes("/v4/sports?")) return res(200, [{ key: "baseball_kbo", active: true }, { key: "cricket_big_bash", active: true }, { key: "boxing_boxing", active: true }]); if (String(u).includes("the-odds-api.com")) return res(200, [], { "x-requests-remaining": "480" }); return res(200, { events: null }); };
  const env = { ODDS_API_KEY: "test" };
  const a = await S.syncSchedules(db, env, fetcher, new Date("2026-12-01T01:03:00Z"));
  const b = await S.syncSchedules(db, env, fetcher, new Date("2026-12-01T01:08:00Z"));
  const odds = calls.filter((u) => u.includes("the-odds-api.com"));
  const fixtures = odds.filter((u) => /\/v4\/sports\/[a-z_]+\/(events|odds)/.test(u));
  assert.ok(a.used <= 8 && b.used <= 8);
  assert.equal(odds.filter((u) => u.includes("/v4/sports?")).length, 1, "discovery cached between passes");
  assert.equal(fixtures.length, 4, "two fixture requests per odds pass");
  assert.deepEqual([...new Set(fixtures.map((u) => /sports\/([a-z_]+)\//.exec(u)[1]))].sort(), ["baseball_kbo", "boxing_boxing", "cricket_big_bash"], "the cursor reaches every key");
});

test("0a62bd70: a Worker fixture is verified only when its provider slice succeeded recently", async () => {
  const S = await import("../worker/src/schedule.ts");
  const G = await load("../src/games.tsx");
  const db = d1(); const now = new Date("2026-12-01T01:03:00Z");
  const ev = { id: "baseball:oddsapi:e1", sport: "baseball", league: "Winter League", name: "Red Foxes vs Blue Hawks", startUtc: "2026-12-04T01:00:00.000Z", participants: ["Red Foxes", "Blue Hawks"], source: "The Odds API", sourceUrl: "", fetchedAt: now.toISOString() };
  let ok = true;
  const fetcher = async (u) => (String(u).includes("/v4/sports?") ? res(200, [{ key: "baseball_kbo", active: true }]) : String(u).includes("the-odds-api.com") ? (ok ? res(200, [{ id: "e1", sport_key: "baseball_kbo", sport_title: "Winter League", commence_time: ev.startUtc, home_team: "Blue Hawks", away_team: "Red Foxes" }]) : res(503, {})) : res(200, { events: null }));
  await S.syncSchedules(db, { ODDS_API_KEY: "k" }, fetcher, now);
  let read = await S.readSchedule(db, null, now);
  assert.equal(read.events[0].verify.state, "ok");
  assert.ok(G.workerVerifiedKeys({ at: 0, failed: false, data: read }, now.getTime()).size === 1, "verified after a good slice");
  ok = false;
  await S.syncSchedules(db, { ODDS_API_KEY: "k" }, fetcher, new Date("2026-12-01T01:13:00Z"));
  read = await S.readSchedule(db, null, now);
  assert.equal(read.events.length, 1, "a failed slice keeps the fixture (not removed)");
  assert.equal(read.events[0].verify.state, "failed");
  assert.equal(G.workerVerifiedKeys({ at: 0, failed: false, data: read }, now.getTime()).size, 0, "not verified for payment");
  assert.equal(G.workerVerifiedKeys({ at: 0, failed: false, data: { ...read, events: read.events.map((e) => ({ ...e, verify: { state: "ok", verifiedAt: now.getTime() - 4 * 3600e3 } })) } }, now.getTime()).size, 0, "stale refresh not verified");
});

test("f3b27875: a date-only bout keeps its source date and is not selectable", async () => {
  const G = await load("../src/games.tsx");
  const [g] = G.workerGames({ at: 0, failed: false, data: { events: [{ id: "boxing:openboxing:7276", sport: "boxing", league: "WBC Cruiserweight title", name: "A vs B", startUtc: "2026-12-05T00:00:00.000Z", startDate: "2026-12-05", dateOnly: true, participants: ["A", "B"], source: "OpenBoxing", sourceUrl: "", fetchedAt: "" }], status: [] } });
  assert.equal(g.startDate, "2026-12-05"); assert.equal(g.unconfirmed, true);
  assert.match(G.sourceDayFmt("2026-12-05"), /5/, "the source day is shown unchanged in any time zone");
});

test("c69a11a1: OpenBoxing results grade Worker-fed bouts; unsupported providers stay manual", async () => {
  const W = await load("../src/swarm.ts");
  const bouts = [{ boutId: 7276, date: "2026-12-05", status: "FINISHED", boxers: { boxerA: { name: { first: "David", last: "Benavidez" } }, boxerB: { name: "Other Boxer" } }, result: { winner: "BOXER A", methodOfVictory: "UD", totalRounds: 12 } }];
  const seen = [];
  globalThis.fetch = async (u) => { seen.push(String(u)); return res(200, bouts); };
  const r = await W.settle({ espnId: "7276", league: "WBC Cruiserweight title", pick: { market: "moneyline", selection: "David Benavidez" }, verdict: "pick" }, "openboxing/boxing", "2026-12-05T00:00:00Z");
  assert.equal(r.result, "won"); assert.ok(seen[0].includes("/cruiserweight/bouts/"));
  const l = await W.settle({ espnId: "7276", league: "WBC Cruiserweight title", pick: { market: "moneyline", selection: "Other Boxer" }, verdict: "pick" }, "openboxing/boxing");
  assert.equal(l.result, "lost");
  const u = await W.settle({ espnId: "x1", league: "IPL", pick: { market: "moneyline", selection: "A" }, verdict: "pick" }, "bbs/cricket");
  assert.equal(u.result, "manual");
});

test("c97963997: search and suggestions find the provider's explicit country", async () => {
  const S = await load("../src/search.ts");
  const mk = (label, country, path) => ({ key: label, label, title: label, start: "2026-12-05T10:00:00Z", league: { name: "Winter League", sport: "MLB", path }, competitors: label.split(" vs ").map((name) => ({ name })), country });
  const list = [mk("Red Foxes vs Blue Hawks", "Japan", "oddsapi/baseball"), mk("Cork vs Kerry", "Ireland", "tsdb/handball"), mk("Auckland vs Otago", "New Zealand", "tsdb/handball")];
  assert.deepEqual(S.search(list, "Japan").map((g) => g.label), ["Red Foxes vs Blue Hawks"]);
  assert.deepEqual(S.search(list, "", { country: "Japan" }).map((g) => g.label), ["Red Foxes vs Blue Hawks"]);
  assert.ok(S.suggest(list, "jap").some((s) => s.kind === "country" && s.label === "Japan"));
});

test("bea242f4: every sport keeps its protocol clause and the verified feedback at 1/4/7/10/14 events", async () => {
  const O = await load("../src/orders.ts"); const P = await load("../src/sports.ts");
  const lg = (sport, name, path, teams = true) => ({ id: 0, sport, name, path, teams });
  const cyc = [lg("NBA", "NBA", "basketball/nba"), lg("Football", "Premier League", "soccer/eng.1"), lg("Tennis", "ATP", "tennis/atp", false), lg("NHL", "NHL", "hockey/nhl"), lg("Cricket", "Indian Premier League", "cricket/8048"), lg("MLB", "NPB", "oddsapi/baseball"), lg("Boxing", "WBO Heavyweight title", "openboxing/boxing", false)];
  const fb = "Settled 12: 7 correct. Over-confident on favourites.";
  for (const n of [1, 4, 7, 10, 14]) {
    const games = Array.from({ length: n }, (_, i) => { const L = cyc[i % 7]; return { key: `${L.path}:${i}`, league: L, label: `Team Alpha ${i} vs Team Bravo ${i}`, title: "", start: new Date(Date.parse("2026-12-05T18:00:00Z") + i * 3600e3).toISOString(), competitors: [{ name: `Team Alpha ${i}`, side: "away" }, { name: `Team Bravo ${i}`, side: "home" }], espnId: String(1000 + i), odds: { provider: "DraftKings", home: -150, away: 130, details: "X -1.5", overUnder: 5.5 } }; });
    const j = O.legacyJobBody(games, "", fb, "fr", 2);
    const obj = JSON.parse(j.body).objective;
    assert.ok(j.fits && j.limits.total <= 7000, `n=${n} total ${j.limits.total}`);
    console.log(`n=${n} level=${j.level} total=${j.limits.total} bytes=${j.bytes}`);
    for (const clause of P.protocolLines(games.map((g) => g.league.sport), 5)) assert.ok(obj.includes(clause.split(":")[0] + ":"), `n=${n} keeps ${clause.split(":")[0]}`);
    assert.ok(obj.includes("Over-confident on favourites"), `n=${n} keeps feedback`);
  }
});

test("6ee951cd: the 14-event mixed French repeat order with feedback fits the 6,500 target, and its compact body parses back", async () => {
  const O = await load("../src/orders.ts"); const W = await load("../src/swarm.ts"); const R = await load("../src/engine/report.ts"); const P = await load("../src/sports.ts");
  const lg = (sport, name, path, teams = true) => ({ id: 0, sport, name, path, teams });
  const cyc = [lg("NBA", "NBA", "basketball/nba"), lg("Football", "Premier League", "soccer/eng.1"), lg("Tennis", "ATP", "tennis/atp", false), lg("NHL", "NHL", "hockey/nhl"), lg("Cricket", "Indian Premier League", "cricket/8048"), lg("MLB", "NPB", "oddsapi/baseball"), lg("Boxing", "WBO Heavyweight title", "openboxing/boxing", false)];
  for (const [lang, fb, attempt] of [["fr", "Settled 12: 7 correct. Over-confident on favourites.", 2], ["en", "", 1]]) for (const n of [1, 4, 7, 10, 14]) {
    const games = Array.from({ length: n }, (_, i) => { const L = cyc[i % 7]; return { key: `${L.path}:${i}`, league: L, label: `Team Alpha ${i} vs Team Bravo ${i}`, title: "", start: new Date(Date.parse("2026-12-05T18:00:00Z") + i * 3600e3).toISOString(), competitors: [{ name: `Team Alpha ${i}`, side: "away" }, { name: `Team Bravo ${i}`, side: "home" }], espnId: String(1000 + i), odds: { provider: "DraftKings", home: -150, away: 130, details: "X -1.5", overUnder: 5.5 } }; });
    const j = O.legacyJobBody(games, "", fb, lang, attempt);
    console.log(`${lang} n=${n} level=${j.level} total=${j.limits.total} bytes=${j.bytes}`);
    assert.ok(j.fits, `${lang} n=${n} fits`); assert.ok(j.limits.total <= 6500, `${lang} n=${n} total ${j.limits.total} <= 6500`);
    const obj = JSON.parse(j.body).objective;
    for (const clause of P.protocolLines(games.map((g) => g.league.sport), 5)) { const name = clause.split(":")[0]; assert.ok(obj.includes(`\n${name}:`) || obj.includes(`\n${name} protocol:`), `${lang} n=${n} keeps ${name}`); }
    if (fb) assert.ok(obj.includes("Over-confident on favourites"));
    if (lang === "fr") assert.match(obj, /Report language: French \(fr\)/);
    for (const f of ["playing style", "overlooked context", "counter", "insufficient evidence", "V16 evidence rules"]) assert.ok(obj.toLowerCase().includes(f.toLowerCase()), `${lang} n=${n} keeps ${f}`);
    const ev = W.eventsOf(j.body);
    assert.equal(ev.length, n, "every event line parses back");
    assert.deepEqual(R.purchasedEventIds(j.body).sort(), games.map((g) => g.espnId).sort());
    for (const e of ev) assert.ok(games.some((g) => g.espnId === e.espnId && Date.parse(g.start) === Date.parse(e.start)), "start round-trips");
    assert.equal(O.selectionIdOfBody(j.body), j.slipId, "the duplicate-payment key recomputed from the body matches");
    assert.equal(O.attemptOf(obj), attempt);
  }
});
