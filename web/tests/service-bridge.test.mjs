import test from "node:test";
import assert from "node:assert/strict";
import edge from "../public/_worker.js";

const base = "https://imdpicks.com";
const upstream = "https://imd-picks-settlement.shytoshisotama.workers.dev";
const capacity = (overrides = {}) => ({ mode: "atomic", accepting: true, reasons: [], queue: 0, maxOpen: 8, at: 1797900000000, ...overrides });
const plan = () => ({ action: "job.open", kind: "research", blockers: [], plan: [{ title: "Verify", skill: "research", stage: 1 }] });
const input = '{ "action": "job.open", "input": { "objective": "KHL – Montréal 🏒" } }';
const env = { ASSETS: { fetch: async () => new Response("asset") } };
const run = (path = "/api/swarm/capacity", init) => edge.fetch(new Request(base + path, init), env, { waitUntil() {} });
const post = (body = input, headers = {}) => ({ method: "POST", body, headers: { "Content-Type": "application/json", ...headers } });
const noStore = response => assert.match(response.headers.get("cache-control"), /no-store/);

test("capacity uses one fixed upstream and forwards no credentials or client-controlled headers", async t => {
  const payload = capacity({ scanner: { secret: "never relay" }, other: "extra" });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    return Response.json(payload);
  });
  const response = await run(undefined, { headers: { Authorization: "Bearer private", Cookie: "session=private", Origin: "https://other.example", "X-Forwarded-For": "1.2.3.4" } });
  assert.equal(response.status, 200);
  noStore(response);
  assert.deepEqual(await response.json(), capacity());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, upstream + "/capacity");
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.redirect, "manual");
  assert.equal(calls[0].init.cache, undefined, "no compatibility-date-dependent fetch cache option");
  assert.deepEqual(calls[0].init.headers, { Accept: "application/json", "Cache-Control": "no-cache", Origin: base });
  assert.equal(calls[0].init.body, undefined);
});

test("closed, stale and contradictory capacity fields are preserved without inventing a newer acceptance", async t => {
  for (const body of [capacity({ accepting: false, reasons: ["payments-switched-off"], maxOpen: 0 }), capacity({ at: 1000 }), capacity({ reasons: ["queue-full"], queue: 8 })]) {
    t.mock.method(globalThis, "fetch", async () => Response.json(body));
    const response = await run();
    assert.deepEqual(await response.json(), body);
    noStore(response);
  }
});

test("unknown service routes, query parameters and unsupported methods never reach upstream", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("Must not fetch"); });
  for (const [path, init, status] of [
    ["/api/swarm", undefined, 404], ["/api/swarm/auth/session", post(), 404],
    ["/api/swarm/capacity?url=https://evil.example", undefined, 400],
    ["/api/swarm/admission/check?target=other", post(), 400],
    ["/api/swarm/capacity", { method: "POST" }, 405],
    ["/api/swarm/admission/check", undefined, 405],
    ["/api/swarm/capacity", { method: "OPTIONS" }, 405],
  ]) {
    const response = await run(path, init);
    assert.equal(response.status, status);
    noStore(response);
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await (await run("/not-a-service-route")).text(), "asset");
});

test("admission forwards the exact validated JSON text to the free check and keeps its real plan", async t => {
  let observed;
  const decision = plan();
  t.mock.method(globalThis, "fetch", async (url, init) => { observed = { url, init }; return Response.json({ ...decision, stack: "never relay", plan: decision.plan.map(stage => ({ ...stage, debug: { token: "never relay" } })) }); });
  const response = await run("/api/swarm/admission/check", post(input, { Authorization: "private", Cookie: "private", "X-Arbitrary": "private" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), decision);
  assert.equal(observed.url, upstream + "/admission/check");
  assert.equal(observed.init.method, "POST");
  assert.equal(observed.init.body, input);
  assert.deepEqual(observed.init.headers, { Accept: "application/json", "Cache-Control": "no-cache", Origin: base, "Content-Type": "application/json" });
  noStore(response);
});

test("malformed admission inputs and declared oversized bodies never reach the service", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("Must not fetch"); });
  for (const [body, headers, status] of [
    ["not JSON", {}, 400], ["null", {}, 400], ["[]", {}, 400],
    ['{"action":"job.pay","input":{}}', {}, 400], ['{"action":"job.open","input":[]}', {}, 400],
    ['{"action":"job.open","input":null}', {}, 400],
    [input, { "Content-Type": "text/plain" }, 415], [input, { "Content-Length": "20001" }, 413],
  ]) assert.equal((await run("/api/swarm/admission/check", post(body, headers))).status, status);
  assert.equal(fetch.mock.callCount(), 0);
});

test("the admission limit counts UTF-8 bytes and stops reading an oversized stream", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("Must not fetch"); });
  const unicode = JSON.stringify({ action: "job.open", input: { objective: "🏒".repeat(5000) } });
  assert.ok(unicode.length < 20000);
  assert.equal((await run("/api/swarm/admission/check", post(unicode))).status, 413);
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(20001)); },
    cancel() { cancelled = true; }
  });
  const request = new Request(base + "/api/swarm/admission/check", { method: "POST", body: stream, duplex: "half", headers: { "Content-Type": "application/json" } });
  assert.equal((await edge.fetch(request, env, {})).status, 413);
  assert.equal(cancelled, true);
  assert.equal(fetch.mock.callCount(), 0);
});

test("valid negative admission decisions retain blockers on both success and rejection HTTP statuses", async t => {
  const blocked = { action: "job.open", kind: "research", blockers: [{ code: "queue_full", detail: "Queue is full" }] };
  for (const status of [200, 400, 422]) {
    t.mock.method(globalThis, "fetch", async () => Response.json({ ...blocked, ok: false, internal: "never relay", blockers: blocked.blockers.map(blocker => ({ ...blocker, stack: "never relay" })) }, { status }));
    const response = await run("/api/swarm/admission/check", post());
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), blocked);
  }
});

test("an incomplete, contradictory or invalid admission plan cannot become an approval", async t => {
  for (const body of [{}, { blockers: [] }, { ...plan(), action: "other" }, { ...plan(), kind: "" },
    { ...plan(), plan: [] }, { ...plan(), plan: [null] }, { ...plan(), ok: false }, { ...plan(), error: "refused" },
    { ...plan(), blockers: [null] }, { ...plan(), blockers: [{}] }, { ...plan(), blockers: ["unknown refusal"] }]) {
    t.mock.method(globalThis, "fetch", async () => Response.json(body));
    const response = await run("/api/swarm/admission/check", post());
    assert.equal(response.status, 502);
    assert.equal((await response.json()).upstreamStatus, 200);
  }
});

test("invalid capacity fields remain unavailable instead of receiving default acceptance values", async t => {
  for (const body of [{}, capacity({ mode: "unknown" }), capacity({ accepting: "true" }), capacity({ at: null }),
    capacity({ queue: 0.5 }), capacity({ maxOpen: -1 }), capacity({ reasons: ["private stack trace"] })]) {
    t.mock.method(globalThis, "fetch", async () => Response.json(body));
    const response = await run();
    assert.equal(response.status, 502);
    assert.equal((await response.json()).accepting, undefined);
  }
});

test("upstream HTTP errors and redirects remain closed and never expose response text", async t => {
  for (const status of [301, 403, 500, 504]) {
    const fetch = t.mock.method(globalThis, "fetch", async (_url, init) => {
      assert.equal(init.redirect, "manual");
      return new Response("private upstream stack", { status, headers: { Location: "https://other.example", "Set-Cookie": "private" } });
    });
    const response = await run();
    assert.equal(response.status, status === 504 ? 504 : 502);
    assert.deepEqual(await response.json(), { error: "The delivery service check is unavailable", upstreamStatus: status });
    assert.equal(response.headers.get("location"), null);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal(fetch.mock.callCount(), 1);
  }
});

test("rate limits retain their status and safe Retry-After value without a retry", async t => {
  for (const retry of ["60", "Tue, 22 Dec 2026 03:00:00 GMT", "private detail"]) {
    const fetch = t.mock.method(globalThis, "fetch", async () => new Response("private", { status: 429, headers: { "Retry-After": retry } }));
    const response = await run();
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), retry === "private detail" ? null : retry);
    assert.equal(fetch.mock.callCount(), 1);
    noStore(response);
  }
});

test("malformed and oversized upstream JSON is a readable generic failure", async t => {
  for (const body of ["<html>private upstream error</html>", JSON.stringify({ value: "x".repeat(128001) }), "null"]) {
    t.mock.method(globalThis, "fetch", async () => new Response(body));
    const response = await run();
    assert.equal(response.status, 502);
    const result = await response.json();
    assert.equal(result.upstreamStatus, 200);
    assert.doesNotMatch(JSON.stringify(result), /private|<html>|xxxx/);
  }
});

test("network failures and the twelve-second deadline return readable closed errors", async t => {
  let budget;
  const controller = new AbortController();
  t.mock.method(AbortSignal, "timeout", ms => { budget = ms; return controller.signal; });
  t.mock.method(globalThis, "fetch", async (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
  }));
  const pending = run();
  controller.abort(new DOMException("private timeout detail", "TimeoutError"));
  const response = await pending;
  assert.equal(budget, 12000);
  assert.equal(response.status, 504);
  assert.deepEqual(await response.json(), { error: "The delivery service check timed out" });
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () => { throw Error("private connection details"); });
  const down = await run();
  assert.equal(down.status, 502);
  assert.deepEqual(await down.json(), { error: "The delivery service check could not be read" });
});

test("a stalled incoming body expires inside the same twelve-second check budget", async t => {
  const controller = new AbortController();
  let budget, cancelled = false;
  t.mock.method(AbortSignal, "timeout", ms => { budget = ms; return controller.signal; });
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("Must not fetch"); });
  const stream = new ReadableStream({ cancel() { cancelled = true; } });
  const request = new Request(base + "/api/swarm/admission/check", { method: "POST", body: stream, duplex: "half", headers: { "Content-Type": "application/json" } });
  const pending = edge.fetch(request, env, {});
  controller.abort(new DOMException("Timed out", "TimeoutError"));
  const response = await pending;
  assert.equal(budget, 12000);
  assert.equal(response.status, 504);
  assert.equal(cancelled, true);
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(await response.json(), { error: "The admission request timed out" });
});

test("a stalled upstream response body is cancelled by the check deadline", async t => {
  const controller = new AbortController();
  let cancelled = false;
  t.mock.method(AbortSignal, "timeout", () => controller.signal);
  const stream = new ReadableStream({ cancel() { cancelled = true; } });
  t.mock.method(globalThis, "fetch", async () => new Response(stream));
  const pending = run();
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(new DOMException("Timed out", "TimeoutError"));
  const response = await pending;
  assert.equal(response.status, 504);
  assert.equal(cancelled, true);
  assert.deepEqual(await response.json(), { error: "The delivery service check timed out", upstreamStatus: 200 });
});

