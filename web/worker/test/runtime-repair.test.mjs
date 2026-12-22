// Offline regressions for production ExceededCpu status reads and cron BigInt logging.
// D1 uses SQLite; HTTP/RPC fixtures are local. No jobs, payments or chain transactions are sent.
import test from "node:test";
import assert from "node:assert/strict";
import worker, { stringifyJson } from "../src/index.ts";
import { Store } from "../src/store.ts";
import { latencyOf } from "../src/keeper.ts";
import { viemChain } from "../src/chain.ts";
import { checkoutPass, CHECKOUT_FROM_BLOCK } from "../src/checkout.ts";
import { d1 } from "./d1-shim.mjs";

const origin = "https://imdpicks.com";
const call = (env, path, init = {}) => worker.fetch(new Request(`https://worker.example${path}`, {
  ...init, headers: { origin, "cf-connecting-ip": "runtime-test", ...(init.headers ?? {}) },
}), env, { waitUntil() {} });
function metered() {
  const base = d1(), count = { calls: 0, schemaBatches: 0 };
  const wrap = stmt => ({ ...stmt, bind: (...values) => wrap(stmt.bind(...values)),
    run: async () => { count.calls++; return stmt.run(); },
    first: async () => { count.calls++; return stmt.first(); },
    all: async () => { count.calls++; return stmt.all(); },
  });
  const db = { ...base, prepare: sql => wrap(base.prepare(sql)), batch: async stmts => {
    count.calls++; if (stmts.some(s => /^CREATE/.test(s.sql))) count.schemaBatches++;
    return base.batch(stmts);
  } };
  return { db, count, reset: () => { count.calls = 0; count.schemaBatches = 0; } };
}
function scan(db, values = {}) {
  const now = Date.now();
  for (const [key, value] of Object.entries({ cursor: "30000000", head: "30000000", okAt: String(now), lastPassAt: String(now), errors: "[]", ...values }))
    db.raw.prepare("INSERT INTO checkout_meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(key, String(value));
}

test("cold status reads use at most six D1 round trips, warm reads never rebuild schema", async () => {
  const m = metered(), env = { DB: m.db, PAYMENTS_OPEN: "true" };
  let response = await call(env, "/capacity");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).accepting, false, "no invented heartbeat for an empty database");
  assert.ok(m.count.calls <= 6, `cold capacity used ${m.count.calls} D1 operations (previously 27)`);
  assert.equal(m.count.schemaBatches, 2);
  scan(m.db); m.reset();
  response = await call(env, "/capacity");
  assert.equal((await response.json()).accepting, true);
  assert.ok(m.count.calls <= 4, `warm capacity used ${m.count.calls} D1 operations`);
  assert.equal(m.count.schemaBatches, 0);
  m.reset();
  assert.equal((await call(env, "/latency")).status, 200);
  assert.equal(m.count.schemaBatches, 0);
  assert.ok(m.count.calls <= 5, `warm latency used ${m.count.calls} D1 operations`);
});

test("warm status reads recheck switch, heartbeat, lag, scan errors and current queue", async () => {
  const db = d1(), env = { DB: db, PAYMENTS_OPEN: "true", MAX_OPEN_ORDERS: "1" };
  await call(env, "/capacity"); scan(db);
  const capacity = async extra => (await call({ ...env, ...extra }, "/capacity")).json();
  assert.equal((await capacity()).accepting, true);
  assert.ok((await capacity({ PAYMENTS_OPEN: "false" })).reasons.includes("payments-switched-off"));
  scan(db, { okAt: String(Date.now() - 600001) });
  assert.ok((await capacity()).reasons.includes("checkout-scanner-not-running"));
  scan(db, { head: "30000051" });
  assert.ok((await capacity()).reasons.includes("checkout-scanner-behind"));
  scan(db, { errors: '["rpc-failed"]' });
  assert.ok((await capacity()).reasons.includes("checkout-scanner-failing"));
  scan(db);
  db.raw.prepare("INSERT INTO checkout_orders(request_id,customer,events,price,paid_tx,paid_block,status,updated_at) VALUES('test','customer',1,'1','test',1,'Researching',0)").run();
  const full = await capacity();
  assert.equal(full.queue, 1); assert.ok(full.reasons.includes("queue-full")); assert.equal(full.accepting, false);
  db.raw.prepare("UPDATE checkout_orders SET status='Delivered' WHERE request_id='test'").run();
  assert.equal((await capacity()).accepting, true, "queue release is observed without stale response caching");
});

test("unreadable scanner metadata cannot open capacity", async () => {
  const db = d1(), env = { DB: db, PAYMENTS_OPEN: "true" };
  await call(env, "/capacity");
  for (const values of [{ errors: "{}" }, { errors: "[false]" }, { head: "broken" }, { okAt: "Infinity" }]) {
    scan(db, values);
    const response = await call(env, "/capacity"), body = await response.json();
    assert.equal(response.status, 200); assert.equal(body.accepting, false, JSON.stringify(values));
  }
});

test("atomic status does not parse an unused legacy signing key or gas balance", async t => {
  const db = d1(), env = { DB: db, PAYMENTS_OPEN: "true", VERIFIER_PRIVATE_KEY: `0x${"00".repeat(32)}` };
  await call(env, "/capacity"); scan(db);
  await new Store(db).setMeta("verifierWei", "unusable legacy value");
  const body = await (await call(env, "/capacity")).json();
  assert.equal(body.accepting, true); assert.equal(body.mode, "atomic"); assert.equal(body.verifierEth, null);
  t.mock.method(console, "error", () => {});
  const escrow = await call({ DB: db, PAYMENTS_OPEN: "true", SETTLEMENT_MODE: "escrow" }, "/capacity");
  assert.equal(escrow.status, 503, "unreadable escrow configuration never authorizes a purchase");
  assert.deepEqual(await escrow.json(), { error: "service_unavailable" });
});

test("D1 initialization failures return CORS-readable no-store503 and retry, without leaking errors", async t => {
  const base = d1(); let fail = true;
  const db = { ...base, batch: async stmts => { if (fail) { fail = false; throw new Error("private D1 diagnostic"); } return base.batch(stmts); } };
  t.mock.method(console, "error", () => {});
  let response = await call({ DB: db }, "/capacity");
  assert.equal(response.status, 503); assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { error: "service_unavailable" });
  response = await call({ DB: db }, "/capacity");
  assert.equal(response.status, 200, "failed schema initialization is not cached");
  assert.equal((await response.json()).accepting, false);
});

test("admission needs no settlement DB and preserves the upstream decision", async t => {
  const db = { prepare() { throw new Error("admission must not query the settlement DB"); } };
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ action: "job.open", kind: "research", blockers: [], plan: [{ title: "Review", skill: "research-report", stage: 1 }] }), { headers: { "content-type": "application/json" } }));
  const response = await call({ DB: db }, "/admission/check", { method: "POST", body: JSON.stringify({ action: "job.open", input: { objective: "test" } }) });
  assert.equal(response.status, 200); assert.deepEqual((await response.json()).blockers, []);
});

test("latency SQL projection preserves all prior samples, failure labels and queue rules", async () => {
  const db = d1(), store = new Store(db); await store.init();
  const rows = [
    { status: "Settled", verification: "verified", events: 3, latencySec: 500, reportedAt: 1000 },
    { status: "Delivered", verification: "pending", events: 2, latencySec: 500, reportedAt: 1000 },
    { status: "Late", events: 5, deliverBy: 1300 },
    { status: "Failed", reportedAt: 1200 },
    { status: "Refunded", verification: "invalid", events: 6, reportedAt: 1400 },
    { status: "Refunded", events: 6, deliverBy: 1500 },
    { status: "Submitted", events: 1 },
  ];
  for (let i = 0; i < rows.length; i++) await store.put({ orderId: `order${i}`, history: [], lastError: "irrelevant report text".repeat(10000), ...rows[i] }, { final: false, nextTryAt: 0, nowMs: i });
  const projected = await store.latencyRows(), original = await store.all();
  assert.ok(JSON.stringify(projected).length < JSON.stringify(original).length / 100, "full order documents are not transferred or parsed for latency");
  const a = latencyOf(original, 2000), b = latencyOf(projected, 2000);
  delete a.generatedAt; delete b.generatedAt;
  assert.deepEqual(b, a);
});

function mockRpc(t) {
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (request.url.startsWith("https://rpc.example.invalid") || request.url.startsWith("https://ethereum-rpc.publicnode.com")) {
      const body = await request.json();
      const result = body.method === "eth_blockNumber" ? "0x194b000" : body.method === "eth_getLogs" ? [] : undefined;
      if (result === undefined) throw new Error(`Unmocked RPC method ${body.method}`);
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }), { headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ events: [] }), { headers: { "content-type": "application/json" } });
  });
}

test("scheduled pass completes and logs BigInt scanner cursors as exact decimal strings", async t => {
  const db = d1(), pending = [], logs = [];
  mockRpc(t); t.mock.method(console, "log", value => logs.push(value));
  await worker.scheduled({}, { DB: db, RPC_URL: "https://rpc.example.invalid", SUBREQUEST_BUDGET: "45" }, { waitUntil: promise => pending.push(promise) });
  await Promise.all(pending);
  const result = logs.map(value => JSON.parse(value)).find(value => value.checkout);
  assert.ok(result, `the keeper pass emitted its summary instead of throwing during logging: ${JSON.stringify(logs)}`);
  for (const key of ["from", "to", "head", "lag"]) assert.match(result.checkout[key], /^-?\d+$/, key);
  assert.deepEqual(JSON.parse(stringifyJson({ n: 9007199254740993n })), { n: "9007199254740993" }, "no lossy Number conversion");
});

test("admin pass BigInt responses and generic failures retain the no-CORS contract", async t => {
  const token = "runtime-test-only".repeat(3), env = { DB: d1(), RPC_URL: "https://rpc.example.invalid", ADMIN_TOKEN: token };
  mockRpc(t); t.mock.method(console, "error", () => {});
  const options = { method: "POST", headers: { authorization: `Bearer ${token}` } };
  let response = await call(env, "/admin/pass", options);
  assert.equal(response.status, 200); assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.equal(typeof (await response.json()).checkout.head, "string");
  const bad = { ...env, DB: { prepare() { throw new Error("private diagnostic"); } } };
  response = await call(bad, "/admin/pass", options);
  assert.equal(response.status, 503); assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.deepEqual(await response.json(), { error: "service_unavailable" });
  response = await call(bad, "/admin/pass", { method: "POST" });
  assert.equal(response.status, 401); assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("the deployed RPC fallback is preserved and counts each provider attempt against the budget", async t => {
  const urls = [], budget = { left: 5 };
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const request = new Request(input, init); urls.push(new URL(request.url).origin);
    const body = await request.json();
    if (request.url.startsWith("https://rpc.example.invalid")) return new Response("unavailable", { status: 503 });
    assert.equal(new URL(request.url).origin, "https://ethereum-rpc.publicnode.com");
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: "0x194b000" }), { headers: { "content-type": "application/json" } });
  });
  const { pc } = viemChain("https://rpc.example.invalid", undefined, budget);
  assert.equal(await pc.getBlockNumber(), 26521600n);
  assert.deepEqual(urls, ["https://rpc.example.invalid", "https://ethereum-rpc.publicnode.com"]);
  assert.equal(budget.left, 3);
});

test("checkout keeps twenty ten-block default windows and skips Intake reads in empty ranges", async () => {
  const db = d1(), ranges = []; let requestReads = 0;
  const result = await checkoutPass(db, {
    head: async () => CHECKOUT_FROM_BLOCK + 500n,
    purchases: async (from, to) => { ranges.push([from, to]); return []; },
    requests: async () => { requestReads++; return []; }, completions: async () => [],
    blockTime: async () => { throw new Error("no purchase needs a timestamp"); },
  });
  assert.equal(ranges.length, 20);
  assert.deepEqual(ranges, Array.from({ length: 20 }, (_, i) => [CHECKOUT_FROM_BLOCK + BigInt(i) * 10n, CHECKOUT_FROM_BLOCK + BigInt(i) * 10n + 9n]));
  assert.equal(requestReads, 0, "no paid checkout in a range means no corresponding Intake request lookup");
  assert.equal(result.to, CHECKOUT_FROM_BLOCK + 199n);
  assert.equal(db.raw.prepare("SELECT v FROM checkout_meta WHERE k='cursor'").get().v, String(result.to));
});
