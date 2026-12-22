import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "imd-capacity-status-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const load = async (rel) => {
  const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", jsx: "automatic",
    define: { "import.meta.env": JSON.stringify({ VITE_IMD_ARCHIVE_URL: "https://worker.example" }) } });
  const file = join(dir, rel.replace(/[^a-z0-9]/gi, "_") + ".mjs");
  writeFileSync(file, out.outputFiles[0].text);
  return import(pathToFileURL(file).href);
};
const { refreshCapacity, capacityOpen, parseCapacity } = await load("../src/capacity.ts");
const { admissionCheck } = await load("../src/orders.ts");
const accepting = (at = Date.now()) => ({ mode: "atomic", accepting: true, reasons: [], queue: 0, maxOpen: 8, at });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};
// Advance only AbortSignal deadlines, without making the suite sleep or changing the Worker's freshness timestamp.
function deadlines(t) {
  const original = AbortSignal.timeout;
  const pending = [];
  let elapsed = 0;
  AbortSignal.timeout = (ms) => {
    const controller = new AbortController();
    pending.push({ at: elapsed + ms, controller });
    return controller.signal;
  };
  t.after(() => { AbortSignal.timeout = original; });
  return (ms) => {
    elapsed += ms;
    for (const { at, controller } of pending)
      if (at <= elapsed && !controller.signal.aborted) controller.abort(new DOMException("Timed out", "TimeoutError"));
  };
}

test("capacity accepts a verified answer after nine seconds within its bounded wait", async (t) => {
  const advance = deadlines(t), reply = deferred();
  let calls = 0;
  const result = refreshCapacity(async (_url, init) => {
    calls++;
    if (init.mode === "no-cors") return new Response(null);
    init.signal.addEventListener("abort", () => reply.reject(init.signal.reason), { once: true });
    return reply.promise;
  });
  advance(9000);
  reply.resolve(json(accepting()));
  assert.equal(capacityOpen(await result), true);
  assert.equal(calls, 1);
});

test("capacity closes after fifteen seconds without starting an opaque probe", async (t) => {
  const advance = deadlines(t);
  let calls = 0;
  const result = refreshCapacity(async (_url, init) => {
    calls++;
    if (init.mode === "no-cors") return new Response(null);
    return new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true }));
  });
  advance(15000);
  const answer = await result;
  assert.deepEqual(answer.reasons, ["capacity-timeout"]);
  assert.equal(capacityOpen(answer), false);
  assert.equal(calls, 1);
});

test("browser TimeoutError and AbortError both stay closed and never imply CORS", async () => {
  for (const name of ["TimeoutError", "AbortError"]) {
    let calls = 0;
    const answer = await refreshCapacity(async () => { calls++; throw new DOMException("Request ended", name); });
    assert.deepEqual(answer.reasons, ["capacity-timeout"]);
    assert.equal(capacityOpen(answer), false);
    assert.equal(calls, 1);
  }
});

test("a timeout while reading the capacity body retains its timeout diagnosis", async () => {
  let calls = 0;
  const answer = await refreshCapacity(async () => {
    calls++;
    return { ok: true, json: async () => { throw new DOMException("Body timed out", "TimeoutError"); } };
  });
  assert.deepEqual(answer.reasons, ["capacity-timeout"]);
  assert.equal(capacityOpen(answer), false);
  assert.equal(calls, 1);
});

test("an opaque response cannot establish the cause of an unreadable capacity request", async () => {
  const modes = [];
  const answer = await refreshCapacity(async (_url, init) => {
    modes.push(init.mode ?? "cors");
    if (init.mode === "no-cors") return new Response(null, { status: 502 });
    throw new TypeError("Failed to fetch");
  });
  assert.deepEqual(modes, ["cors", "no-cors"]);
  assert.deepEqual(answer.reasons, ["worker-response-unreadable"]);
  assert.equal(capacityOpen(answer), false);
});

test("unreachable, unreadable and HTTP-error capacity answers all remain closed", async () => {
  const down = await refreshCapacity(async () => { throw new TypeError("Failed to fetch"); });
  assert.deepEqual(down.reasons, ["unreachable"]);
  const malformed = await refreshCapacity(async () => new Response("not JSON"));
  const unavailable = await refreshCapacity(async () => json({ error: "Unavailable" }, 503));
  assert.deepEqual(unavailable.reasons, ["http-503"]);
  for (const answer of [down, malformed, unavailable]) assert.equal(capacityOpen(answer), false);
});

test("an older accepting response cannot replace or escape a newer failed check", async () => {
  const old = deferred();
  const earlier = refreshCapacity(async () => old.promise);
  const newer = await refreshCapacity(async () => json({ error: "Unavailable" }, 503));
  old.resolve(json(accepting()));
  const result = await earlier;
  assert.deepEqual(result, newer);
  assert.equal(capacityOpen(result), false);
});

test("an older failure cannot overwrite a newer verified capacity response", async () => {
  const old = deferred();
  const earlier = refreshCapacity(async () => old.promise);
  const newer = await refreshCapacity(async () => json(accepting()));
  old.resolve(json({ error: "Unavailable" }, 503));
  const result = await earlier;
  assert.deepEqual(result, newer);
  assert.equal(capacityOpen(result), true);
});

test("a superseded payment check waits for the newer request still in flight", async () => {
  const old = deferred(), current = deferred();
  let settled = false;
  const earlier = refreshCapacity(async () => old.promise).then((answer) => { settled = true; return answer; });
  const newer = refreshCapacity(async () => current.promise);
  old.resolve(json(accepting()));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(settled, false, "the older accepting result is not released while a newer check is pending");
  current.resolve(json({ error: "Unavailable" }, 503));
  const [a, b] = await Promise.all([earlier, newer]);
  assert.deepEqual(a, b);
  assert.equal(capacityOpen(a), false);
});

test("admission fetch and body timeouts are unavailable without an opaque probe", async () => {
  for (const phase of ["fetch", "body"]) {
    let calls = 0;
    const answer = await admissionCheck('{"objective":"x"}', "https://worker.example", async () => {
      calls++;
      const fail = () => { throw new DOMException("Timed out", "TimeoutError"); };
      if (phase === "fetch") fail();
      return { ok: true, status: 200, json: async () => fail() };
    });
    assert.equal(answer.ok, false);
    assert.equal(answer.unavailable, true);
    assert.equal(answer.reason, "The admission check timed out. Nothing was charged.");
    assert.equal(calls, 1);
  }
});

test("an unreadable admission response stays neutral and cannot admit a purchase", async () => {
  const answer = await admissionCheck('{"objective":"x"}', "https://worker.example", async (_url, init) => {
    if (init.mode === "no-cors") return new Response(null, { status: 500 });
    throw new TypeError("Failed to fetch");
  });
  assert.equal(answer.ok, false);
  assert.equal(answer.unavailable, true);
  assert.equal(answer.reason, "The delivery service responded, but its admission answer could not be read. Nothing was charged.");
});

test("capacity freshness, queue, atomic mode and affirmative admission requirements stay intact", async () => {
  const now = Date.now();
  for (const data of [
    accepting(now - 121000), accepting(now + 61000),
    { ...accepting(now), mode: "escrow" }, { ...accepting(now), queue: 8 },
    { ...accepting(now), reasons: ["payments-switched-off"] }, { accepting: true },
  ]) assert.equal(capacityOpen(parseCapacity(data, now), now), false);
  assert.equal(capacityOpen(parseCapacity(accepting(now), now), now), true);
  const valid = { action: "job.open", kind: "research", blockers: [], plan: [{ title: "Review", skill: "research", stage: 1 }] };
  const admitted = await admissionCheck('{"objective":"x"}', "https://worker.example", async () => json(valid));
  assert.equal(admitted.ok, true);
  for (const data of [{}, { ...valid, blockers: [{ code: "paused" }] }, { ...valid, plan: [] }]) {
    const answer = await admissionCheck('{"objective":"x"}', "https://worker.example", async () => json(data));
    assert.equal(answer.ok, false);
  }
});
