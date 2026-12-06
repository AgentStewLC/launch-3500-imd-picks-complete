// V16.2.2 revision tests, one block per reviewer finding (ids abbreviated). Run from web/:
// node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/v1622.test.mjs
// Fixtures only: ESPN, PandaScore, TheSportsDB, api.imd.fun and the Worker are local stubs; no wallet write, no payment.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener ??= () => {};
const shown = [];
globalThis.Notification = class { static permission = "granted"; static requestPermission = async () => "granted"; constructor(t, o) { shown.push([t, o]); } };
const { build } = await import("esbuild");
const { mkdtempSync, writeFileSync } = await import("node:fs");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const dir = mkdtempSync(join(tmpdir(), "imd-v1622-"));
let n = 0;
const bundled = async (rel) => {
  const out = await build({ entryPoints: [new URL(rel, import.meta.url).pathname], bundle: true, format: "esm", platform: "node", write: false, jsx: "automatic", logLevel: "silent", define: { "import.meta.env": "{}" } });
  const f = join(dir, `${rel.replace(/\W+/g, "_")}_${n++}.mjs`); writeFileSync(f, out.outputFiles[0].text); return import(f);
};
const { settle, ruleScope } = await bundled("../src/swarm.ts");
const { admissionDecision, admissionCheck } = await bundled("../src/orders.ts");
const { primaryPrice, alternatives, unverifiedPrimaryQuotes } = await import("../src/reportdoc.ts");
const { syncSchedules, readSchedule } = await import("../worker/src/schedule.ts");
const { d1 } = await import("../worker/test/d1-shim.mjs");
const worker = (await import("../worker/src/index.ts")).default;
const { admissionProxy, DEFAULT_ORIGINS } = await import("../worker/src/index.ts");
const { workerRowState, loadWorker } = await bundled("../src/coveragepanel.tsx");
const { COVERAGE } = await import("../src/coverage.ts");
const { gateOpen } = await bundled("../src/gate.ts");
const { privateKeyToAccount, generatePrivateKey } = await import("viem/accounts");

const realFetch = globalThis.fetch;
const espn = (competition) => { globalThis.fetch = async (u) => (/summary\?event=/.test(String(u)) ? new Response(JSON.stringify({ header: { competitions: [{ ...competition, id: new URL(u).searchParams.get("event") }] } })) : new Response("{}", { status: 404 })); };
const nhlOT = (p1a, p1b) => ({ id: "1", status: { period: 4, type: { completed: true, name: "STATUS_FINAL", detail: "Final/OT" } }, competitors: [
  { homeAway: "home", winner: true, score: "4", team: { displayName: "Boston Bruins" }, linescores: [{ value: p1a }, { value: 1 }, { value: 1 }, { value: 1 }] },
  { homeAway: "away", winner: false, score: "3", team: { displayName: "Toronto Maple Leafs" }, linescores: [{ value: p1b }, { value: 1 }, { value: 1 }, { value: 0 }] }] });

test("966637b2: a regulation-only total is graded on the verified regulation score, not the overtime final", async () => {
  espn(nhlOT(1, 1));
  const g = { espnId: "9001", league: "NHL", verdict: "pick", pick: { type: "total", market: "Total goals", period: "Full game", unit: "goals", line: 6.5, rule: "Regulation only; overtime not included", selection: "Over 6.5" } };
  assert.equal((await settle(g, "hockey/nhl", "2026-11-01T00:00:00Z")).result, "lost");
  // The same pick with overtime included settles on the 4–3 final.
  espn(nhlOT(1, 1));
  assert.equal((await settle({ ...g, espnId: "9002", pick: { ...g.pick, rule: "Overtime included" } }, "hockey/nhl", "2026-11-01T00:00:00Z")).result, "won");
  // An unknown stated rule is unverifiable (manual), never graded on an assumption.
  espn(nhlOT(1, 1));
  assert.equal((await settle({ ...g, espnId: "9003", pick: { ...g.pick, rule: "Grand salami special" } }, "hockey/nhl", "2026-11-01T00:00:00Z")).result, "manual");
  // The site's stock rule texts still settle automatically.
  assert.equal(ruleScope("Winner of the event as ESPN records it at the final. A draw or no contest voids a two-way moneyline."), "final");
  assert.equal(ruleScope("Combined final score against the line: over wins above it, under below it; exactly on it is a push (void)."), "final");
  assert.equal(ruleScope("Result after regulation time (90 minutes plus stoppage time): home, draw or away."), "regulation");
});
test("966637b2: an explicit null first-period score is unverifiable, not zero", async () => {
  espn(nhlOT(null, null));
  const g = { espnId: "9004", league: "NHL", verdict: "pick", pick: { type: "total", market: "Total goals", period: "1st period", line: 1.5, selection: "Over 1.5" } };
  assert.equal((await settle(g, "hockey/nhl", "2026-11-01T00:00:00Z")).result, "manual");
  globalThis.fetch = realFetch;
});
test("966637b2: Track Record grades the primary with its typed market, line, period and rule", () => {
  const src = readFileSync(new URL("../src/pages.tsx", import.meta.url), "utf8");
  for (const field of ["market", "selection", "line", "period", "rule"]) assert.ok(src.includes(field + ": main." + field));
  assert.ok(src.includes("typeOfKind(main.kind)"));
  assert.match(src, /settle\(\{ \.\.\.g, verdict: "pick", pick: prim\[i\]!\.pick \}/);
});

test("6881195e: a quote without the primary's settlement rule never stands in for the primary price", () => {
  const primary = { selection: "Over 6.5", market: "Total", line: 6.5, unit: "goals", period: "Full game", settlement: "Overtime included", probability: 0.55 };
  const row = (decimal, rule) => ({ market: "Total", line: 6.5, unit: "goals", period: "Full game", ...(rule ? { rule } : {}), outcome: "Over 6.5", probability: 0.55, book: "Book", decimal, at: "2026-11-30T12:00:00Z", prop: false });
  const e = { primary, prices: [row(1.2), row(1.9, "Overtime included")] };
  assert.equal(primaryPrice(e)?.decimal, 1.9);
  // Both quotes stay in the report's price table; the rule-unknown one is a labelled separate observation of the
  // primary selection (unverifiedPrimaryQuotes), not an alternative outcome and not the verified price.
  assert.equal(e.prices.length, 2);
  assert.equal(alternatives(e).length, 0);
  const only = { primary, prices: [row(1.2), { ...row(2.1, "Overtime included"), outcome: "Under 6.5", probability: 0.45 }] };
  assert.equal(primaryPrice(only), undefined);
  assert.deepEqual(unverifiedPrimaryQuotes(only).map((q) => q.decimal), [1.2]);
  assert.deepEqual(alternatives(only).map((q) => q.outcome), ["Under 6.5"]);
});

test("7bdd285b: a complete empty PandaScore refresh removes the withdrawn esports match", async () => {
  const db = d1();
  const env = { PANDASCORE_TOKEN: "synthetic", SCHEDULE_SLICE: "6" };
  const tsdb = () => new Response(JSON.stringify({ events: null }));
  const at1 = new Date("2026-11-30T14:00:00Z"), at2 = new Date("2026-11-30T14:15:00Z");
  const match = [{ id: 77, name: "Team A vs Team B", scheduled_at: "2026-12-01T18:00:00Z", league: { name: "L" }, videogame: { name: "CS2" }, opponents: [{ opponent: { name: "Team A" } }, { opponent: { name: "Team B" } }] }];
  await syncSchedules(db, env, async (u) => (/pandascore/.test(String(u)) ? new Response(JSON.stringify(match)) : tsdb()), at1, 8);
  let s = await readSchedule(db, "esports", at1);
  assert.deepEqual(s.events.map((e) => e.id), ["esports:panda:77"]);
  await syncSchedules(db, env, async (u) => (/pandascore/.test(String(u)) ? new Response("[]") : tsdb()), at2, 8);
  s = await readSchedule(db, "esports", at2);
  assert.deepEqual(s.events, []);
  const st = s.status.find((x) => x.sport === "esports");
  assert.equal(st.state, "ok"); assert.equal(st.count, 0);
  // A failure keeps the last verified rows and says so.
  const db2 = d1();
  await syncSchedules(db2, env, async (u) => (/pandascore/.test(String(u)) ? new Response(JSON.stringify(match)) : tsdb()), at1, 8);
  await syncSchedules(db2, env, async (u) => (/pandascore/.test(String(u)) ? new Response("down", { status: 503 }) : tsdb()), at2, 8);
  s = await readSchedule(db2, "esports", at2);
  assert.equal(s.events.length, 1); assert.equal(s.status.find((x) => x.sport === "esports").state, "partial");
});

test("61e32f3d: a job.open answer with malformed plan stages is not an approval (Worker 502, site unverified)", async () => {
  const body = JSON.stringify({ objective: "x" });
  const bad = { action: "job.open", kind: "report", plan: [null], blockers: [] };
  const [j, code] = await admissionProxy(JSON.stringify({ action: "job.open", input: {} }), async () => new Response(JSON.stringify(bad)));
  assert.equal(code, 502);
  const r = await admissionCheck(body, "https://w.example", async () => new Response(JSON.stringify(j), { status: code }));
  assert.equal(r.ok, false); assert.equal(r.unavailable, true);
  assert.equal(admissionDecision(bad), null);
  assert.equal(admissionDecision({ action: "job.open", plan: [{ title: "a", skill: "s", stage: "1" }], blockers: [] }), null, "kind is required");
  const good = { action: "job.open", kind: "report", plan: [{ title: "Research", short: "r", skill: "research", stage: "research" }, { title: "Report", short: "w", skill: "write", stage: "report" }], blockers: [] };
  assert.deepEqual(admissionDecision(good), { ok: true, plan: 2 });
  const [j2, c2] = await admissionProxy(JSON.stringify({ action: "job.open", input: {} }), async () => new Response(JSON.stringify(good)));
  assert.equal(c2, 200); assert.deepEqual(j2, good);
});

test("2ba0bf6e: a configured Worker outage reads 'Schedule service unavailable', never 'not activated'", async () => {
  const snooker = COVERAGE.find((c) => c.sport === "snooker");
  const down = await loadWorker(true, "https://w.example", async () => new Response("x", { status: 503 }));
  assert.equal(down.failed, true); assert.equal(down.detail, "HTTP 503");
  assert.equal(workerRowState(snooker, down, true), "service-down");
  assert.equal(workerRowState(snooker, { at: 0, data: null, failed: false }, false), "not-activated");
  const okData = { events: [{ id: "snooker:tsdb:1", sport: "snooker", league: "L", name: "A vs B", startUtc: "2099-01-01T00:00:00Z", participants: [], source: "TheSportsDB", sourceUrl: "https://www.thesportsdb.com/" }], status: [{ sport: "snooker", state: "ok", count: 1, checked_at: 1 }] };
  const up = await loadWorker(true, "https://w.example", async () => new Response(JSON.stringify(okData)));
  assert.equal(workerRowState(snooker, up, true), "events");
  const again = await loadWorker(true, "https://w.example", async () => { throw new TypeError("network"); });
  assert.equal(again.failed, true); assert.equal(again.data.events.length, 1, "the last verified snapshot is kept");
});

test("aad07dec: the default Worker setup echoes the same-domain preview origin", async () => {
  const env = { DB: d1() };
  const O = "https://imdpicks-v15-preview.imd.site";
  assert.ok(DEFAULT_ORIGINS.split(",").includes(O));
  for (const [path, method] of [["/schedule", "GET"], ["/capacity", "GET"], ["/admission/check", "OPTIONS"]]) {
    const r = await worker.fetch(new Request(`https://w.example${path}`, { method, headers: { origin: O, "cf-connecting-ip": "31" } }), env, { waitUntil() {} });
    assert.equal(r.headers.get("access-control-allow-origin"), O, path);
    if (method === "OPTIONS") assert.match(r.headers.get("access-control-allow-headers"), /authorization/);
  }
  const doc = readFileSync(new URL("../../docs/FREE_API_SETUP.md", import.meta.url), "utf8") + readFileSync(new URL("../../docs/CLOUDFLARE.md", import.meta.url), "utf8");
  assert.match(doc, /imdpicks-v15-preview\.imd\.site/);
});

test("62b5386b: orders and archives need a server-verified wallet signature; other wallets are refused", async () => {
  const db = d1();
  const env = { DB: db, ADMIN_ADDRESSES: "" };
  const call = (path, init = {}) => worker.fetch(new Request(`https://w.example${path}`, { ...init, headers: { "cf-connecting-ip": "41", origin: "https://imdpicks-v15-preview.imd.site", ...(init.headers ?? {}) } }), env, { waitUntil() {} });
  const A = privateKeyToAccount(generatePrivateKey()), B = privateKeyToAccount(generatePrivateKey());
  const signInAs = async (acct) => {
    const c = await (await call(`/auth/challenge?address=${acct.address}`)).json();
    assert.match(c.message, /costs no gas/);
    const signature = await acct.signMessage({ message: c.message });
    return call("/auth/session", { method: "POST", body: JSON.stringify({ address: acct.address, nonce: c.nonce, signature }) });
  };
  const sa = await (await signInAs(A)).json();
  assert.equal(sa.address, A.address.toLowerCase());
  // A signature from B over A's challenge is refused, and a challenge is single-use.
  const c = await (await call(`/auth/challenge?address=${A.address}`)).json();
  const forged = await B.signMessage({ message: c.message });
  assert.equal((await call("/auth/session", { method: "POST", body: JSON.stringify({ address: A.address, nonce: c.nonce, signature: forged }) })).status, 401);
  assert.equal((await call("/auth/session", { method: "POST", body: JSON.stringify({ address: A.address, nonce: c.nonce, signature: await A.signMessage({ message: c.message }) }) })).status, 401);
  const sb = await (await signInAs(B)).json();
  assert.equal((await call(`/orders?payer=${A.address}`)).status, 401);
  const r = await call(`/orders?payer=${A.address}`, { headers: { authorization: `Bearer ${sa.token}` } });
  assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "private, no-store");
  assert.equal((await call(`/orders?payer=${A.address}`, { headers: { authorization: `Bearer ${sb.token}` } })).status, 403);
  assert.equal((await call(`/orders?payer=${A.address}`, { headers: { authorization: `Bearer ${sb.token}` } })).headers.get("cache-control"), "private, no-store");
  // An admin wallet listed in ADMIN_ADDRESSES may read any order history.
  env.ADMIN_ADDRESSES = B.address;
  assert.equal((await call(`/orders?payer=${A.address}`, { headers: { authorization: `Bearer ${sb.token}` } })).status, 200);
});

test("62b5386b: report view is bound to the wallet it was checked for; public Track Record lists no individual rows", () => {
  const src = readFileSync(new URL("../src/pages.tsx", import.meta.url), "utf8");
  assert.match(src, /own\.data && own\.data\.for === \(address\?\.toLowerCase\(\) \?\? null\) \? own\.data\.ok : undefined/);
  // V16.7: keyed by wallet, request and payment block, so nothing from one request survives a route to another.
  assert.match(src, /<ResearchView key=\{`\$\{address\.toLowerCase\(\)\}:\$\{requestId\.toLowerCase\(\)\}:\$\{block\}`\}/);
  assert.match(src, /const mineRows = me \? preds\.filter/);
  assert.doesNotMatch(src, /\{preds\.map\(\(p, i\) => \(/);
});

test("70d9c91e: opting out in one tab stops delivery from another open tab", async () => {
  const A = await import("../src/prefs.ts?tab=a"), B = await import("../src/prefs.ts?tab=b");
  A.setOptIn(true);
  assert.equal(B.optedIn(), true);
  A.setOptIn(false);
  assert.equal(A.optedIn(), false); assert.equal(B.optedIn(), false);
  const before = shown.length;
  assert.equal(B.notifyOnce("0x00000000000000000000000000000000000000b2", "0xabc", "t", "b"), false);
  assert.equal(shown.length, before);
  // Delivered ids are shared too: a second tab never repeats a notice the first one sent.
  A.setOptIn(true);
  assert.equal(A.notifyOnce("0x00000000000000000000000000000000000000b2", "0xdef", "t", "b"), true);
  assert.equal(B.notifyOnce("0x00000000000000000000000000000000000000b2", "0xdef", "t", "b"), false);
});

test("136c95c7: one gate drives the landing page, dock and checkout: closed whenever the operator or release is closed", () => {
  const now = Date.now();
  assert.equal(gateOpen("verified", true, { accepting: false, reasons: ["payments-switched-off"], queue: 0, maxOpen: 8, at: now }, now), false);
  assert.equal(gateOpen("verified", false, { accepting: true, reasons: [], queue: 0, maxOpen: 8, at: now }, now), false);
  assert.equal(gateOpen("verified", true, { mode: "atomic", accepting: true, reasons: [], queue: 0, maxOpen: 8, at: now }, now), true);
  // V16.7: an escrow-mode answer vouches only for the legacy keeper and never opens the atomic checkout.
  assert.equal(gateOpen("verified", true, { mode: "escrow", accepting: true, reasons: [], queue: 0, maxOpen: 8, at: now }, now), false);
  const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(main, /paidOpen\(\)/);
  assert.match(main, /\{!gate && <p className="fine pause-note"/);
});

test("29da37f1: landing copy and HTML description match the available coverage", () => {
  const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  // V16.3: the brief forbids fixed sports-count claims; the copy follows the live inventory.
  assert.doesNotMatch(main, /Browse 20 sports/); assert.match(main, /Browse upcoming events and add up to 14/);
  assert.doesNotMatch(main, /from football and tennis to darts and snooker/);
  assert.doesNotMatch(html, /UFC, NHL, NFL, NBA, MLB, tennis and football/);
  assert.match(html, /<meta name="description" content="Browse upcoming events/); assert.doesNotMatch(html, /20 sports/);
});

test("5326527e: phones anchor the notification panel to the header with 16px insets (rendered check: artifacts/v16.2)", () => {
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(css, /@media \(max-width: 639\.98px\) \{ \.bell-wrap \{ position: static; \} \.bell-pop \{ left: 16px; right: 16px; width: auto; max-width: none; \} \}/);
});
