// Offline browser-checkpoint tests. Storage, locks and submit/recovery callbacks are all local mocks.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = fileURLToPath(new URL("../", import.meta.url));
const built = await build({ stdin: { contents: 'export * from "./src/checkoutPending";', resolveDir: web, loader: "ts" }, bundle: true, platform: "node", format: "esm", write: false, logLevel: "error" });
const entry = join(mkdtempSync(join(tmpdir(), "imd-pending-dec11-")), "pending.mjs");
writeFileSync(entry, built.outputFiles[0].text);
const { PendingCheckoutStore, guardedCheckout, pendingCheckoutKey, parsePendingCheckout, STORAGE_UNAVAILABLE, INVALID_PENDING, CHECKOUT_BUSY } = await import(pathToFileURL(entry).href);

const CUSTOMER = "0x" + "ab".repeat(20), OTHER = "0x" + "cd".repeat(20);
const TX = "0x" + "11".repeat(32), REPLACEMENT = "0x" + "22".repeat(32), NEWER = "0x" + "33".repeat(32);
const scope = { chainId: 1, customer: CUSTOMER, selectionId: "selection/ABC" };
const pending = (changes = {}) => ({ ...scope, version: 1, tx: TX, phase: "payment",
  args: { selectionId: scope.selectionId, events: 3, body: '{"objective":"Exact original request bytes — 日本語"}' }, ...changes });
function storageMock() {
  const data = new Map();
  return { data, failRead: false, failWrite: false, failRemove: false,
    getItem(key) { if (this.failRead) throw Error("storage blocked"); return data.get(key) ?? null; },
    setItem(key, value) { if (this.failWrite) throw Error("storage full"); data.set(key, String(value)); },
    removeItem(key) { if (this.failRemove) throw Error("storage blocked"); data.delete(key); },
  };
}

test("scope keys normalize wallet/selection case and isolate every other wallet or selection", () => {
  assert.equal(pendingCheckoutKey(scope), pendingCheckoutKey({ ...scope, customer: CUSTOMER.toUpperCase(), selectionId: scope.selectionId.toLowerCase() }));
  assert.notEqual(pendingCheckoutKey(scope), pendingCheckoutKey({ ...scope, customer: OTHER }));
  assert.notEqual(pendingCheckoutKey(scope), pendingCheckoutKey({ ...scope, selectionId: "selection/ABD" }));
  assert.match(pendingCheckoutKey(scope), /selection%2Fabc$/);
  for (const invalid of [null, {}, { ...scope, chainId: 10 }, { ...scope, customer: "0x123" }, { ...scope, selectionId: " " }, { ...scope, selectionId: null }]) {
    assert.throws(() => pendingCheckoutKey(invalid), { message: INVALID_PENDING });
    assert.equal(parsePendingCheckout(pending(), invalid), null);
  }
});

test("a reload restores the exact original body, event count, phase and broadcast hash only in its scope", () => {
  const storage = storageMock(), first = new PendingCheckoutStore(() => storage);
  const original = pending({ phase: "approval" });
  first.prepare(scope);
  assert.equal(first.remember(original), true);
  const reopened = new PendingCheckoutStore(() => storage);
  assert.deepEqual(reopened.load(scope), original);
  assert.equal(reopened.load({ ...scope, customer: OTHER }), null);
  assert.equal(reopened.load({ ...scope, selectionId: "unrelated selection" }), null);
  assert.equal(storage.data.size, 1, "the availability probe is removed without touching the checkpoint");
  assert.equal(reopened.isMemoryOnly(scope), false);
});

test("malformed hashes, payloads and mismatched stored scope never become recovery records", () => {
  const original = pending();
  const invalid = [null, [], {}, { ...original, version: 2 }, { ...original, chainId: 10 },
    { ...original, customer: OTHER }, { ...original, selectionId: "different selection" },
    ...["", "0x123", "0x" + "zz".repeat(32), TX.slice(0, -1), TX + "0"].map(tx => ({ ...original, tx })),
    { ...original, phase: "conversion" }, { ...original, args: null },
    ...[{ ...original.args, selectionId: "different selection" }, { ...original.args, body: "" },
      { ...original.args, body: "界".repeat(5_462) }, { ...original.args, events: 0 },
      { ...original.args, events: 15 }, { ...original.args, events: 1.5 }].map(args => ({ ...original, args }))];
  for (const value of invalid) assert.equal(parsePendingCheckout(value, scope), null, JSON.stringify(value)?.slice(0, 150));
});

test("unreadable or corrupt saved records block a new submission instead of being silently discarded", async () => {
  for (const value of ["{broken json", JSON.stringify(pending({ tx: "not a hash" })), JSON.stringify(pending({ customer: OTHER }))]) {
    const storage = storageMock(), store = new PendingCheckoutStore(() => storage);
    storage.setItem(pendingCheckoutKey(scope), value);
    let sends = 0, recoveries = 0;
    await assert.rejects(guardedCheckout(scope, store, async () => { recoveries++; }, async () => { sends++; }), { message: INVALID_PENDING });
    assert.equal(sends, 0); assert.equal(recoveries, 0);
    assert.equal(storage.getItem(pendingCheckoutKey(scope)), value);
  }
});

test("storage is checked before a fresh submit, and storage denial never opens the wallet", async () => {
  for (const mode of ["read", "write", "remove", "access"]) {
    const storage = storageMock();
    if (mode === "read") storage.failRead = true;
    if (mode === "write") storage.failWrite = true;
    if (mode === "remove") storage.failRemove = true;
    const store = new PendingCheckoutStore(() => { if (mode === "access") throw Error("SecurityError"); return storage; });
    let sends = 0;
    await assert.rejects(guardedCheckout(scope, store, async () => {}, async () => { sends++; }), { message: STORAGE_UNAVAILABLE });
    assert.equal(sends, 0, mode);
  }
});

test("a storage failure after broadcast keeps the original hash in memory and prevents another submit", async () => {
  const storage = storageMock(), store = new PendingCheckoutStore(() => storage);
  let sends = 0, recoveries = 0;
  await assert.rejects(guardedCheckout(scope, store, async () => {}, async () => {
    sends++;
    storage.failWrite = true;
    assert.equal(store.remember(pending()), false);
    throw Error("receipt status unknown");
  }), /receipt status unknown/);
  storage.failRead = true;
  assert.deepEqual(store.load(scope), pending());
  assert.equal(store.isMemoryOnly(scope), true);
  await guardedCheckout(scope, store, async saved => { recoveries++; assert.equal(saved.tx, TX); }, async () => { sends++; });
  assert.equal(sends, 1); assert.equal(recoveries, 1);
});

test("read-only recovery needs no wallet, account/network guard or writable storage", async () => {
  const storage = storageMock(), store = new PendingCheckoutStore(() => storage);
  store.remember(pending());
  storage.failWrite = true;
  let readHash;
  const reader = { waitForTransactionReceipt: async ({ hash }) => { readHash = hash; return { status: "success" }; } };
  await guardedCheckout(scope, store, async saved => { await reader.waitForTransactionReceipt({ hash: saved.tx }); }, async () => {
    assert.fail("status recovery must not enter preflight, wallet guards, approval, conversion or payment submission");
  });
  assert.equal(readHash, TX);
});

test("unknown and unmatched outcomes retain the checkpoint until an explicit verified resolution", async () => {
  const storage = storageMock(), store = new PendingCheckoutStore(() => storage);
  store.remember(pending());
  let sends = 0;
  for (const status of ["pending", "unmatched"]) {
    await assert.rejects(guardedCheckout(scope, store, async saved => {
      assert.equal(saved.tx, TX); throw Error(status);
    }, async () => { sends++; }), new RegExp(status));
    assert.equal(store.load(scope).tx, TX);
  }
  assert.equal(sends, 0);
  store.clear(scope, TX); // The caller has verified a matching success or a mined revert.
  assert.equal(store.load(scope), null);
  assert.equal(sends, 0, "clearing a final result never retries automatically");
  await guardedCheckout(scope, store, async () => assert.fail("no pending hash"), async () => { sends++; });
  assert.equal(sends, 1, "only a later explicit action can submit");
});

test("a pending approval blocks payment and conversion just as a pending purchase does", async () => {
  const storage = storageMock(), store = new PendingCheckoutStore(() => storage);
  store.remember(pending({ phase: "approval" }));
  for (const action of ["approve", "pay", "convert"]) {
    await guardedCheckout(scope, store, async saved => { assert.equal(saved.phase, "approval"); assert.equal(saved.tx, TX); }, async () => assert.fail(action));
  }
});

test("late completion and late replacement errors cannot delete or overwrite a newer checkpoint", () => {
  const storage = storageMock(), oldTab = new PendingCheckoutStore(() => storage), newTab = new PendingCheckoutStore(() => storage);
  oldTab.remember(pending());
  const originallyRecovered = oldTab.load(scope);
  newTab.remember(pending({ tx: NEWER }));
  oldTab.clear(scope, originallyRecovered.tx);
  assert.equal(newTab.load(scope).tx, NEWER);
  assert.equal(oldTab.replace({ ...originallyRecovered, tx: REPLACEMENT }, originallyRecovered.tx), null);
  assert.equal(newTab.load(scope).tx, NEWER);
  newTab.clear(scope, NEWER);
  assert.equal(newTab.load(scope), null);
});

test("the matching replacement hash is persisted and a failed cleanup remains safely recoverable", () => {
  const storage = storageMock(), store = new PendingCheckoutStore(() => storage);
  store.remember(pending());
  assert.equal(store.replace(pending({ tx: REPLACEMENT }), TX), true);
  assert.equal(new PendingCheckoutStore(() => storage).load(scope).tx, REPLACEMENT);
  storage.failRemove = true;
  assert.doesNotThrow(() => store.clear(scope, REPLACEMENT));
  assert.equal(new PendingCheckoutStore(() => storage).load(scope).tx, REPLACEMENT);
  storage.failRemove = false;
  store.clear(scope, REPLACEMENT);
  assert.equal(store.load(scope), null);
});

test("resolving a memory-only checkpoint preserves a newer disk hash from another tab", () => {
  const storage = storageMock(), oldTab = new PendingCheckoutStore(() => storage), newTab = new PendingCheckoutStore(() => storage);
  oldTab.prepare(scope);
  storage.failWrite = true;
  assert.equal(oldTab.remember(pending()), false);
  storage.failWrite = false;
  newTab.remember(pending({ tx: NEWER }));
  assert.equal(oldTab.load(scope).tx, TX, "the unresolved original remains recoverable on its own page");
  assert.equal(oldTab.replace(pending({ tx: REPLACEMENT }), TX), false);
  assert.equal(oldTab.load(scope).tx, REPLACEMENT);
  assert.equal(newTab.load(scope).tx, NEWER, "an older replacement cannot overwrite the newer persisted transaction");
  oldTab.clear(scope, REPLACEMENT);
  assert.equal(newTab.load(scope).tx, NEWER);
  assert.equal(oldTab.load(scope).tx, NEWER, "resolving the old memory record reveals the still-pending newer one");
  assert.equal(oldTab.isMemoryOnly(scope), false);
});

test("the pending record is re-read inside the browser lock before any fresh submit", async () => {
  const storage = storageMock(), store = new PendingCheckoutStore(() => storage);
  let sends = 0, recoveries = 0, locked = false;
  const locks = { request: async (name, options, run) => {
    assert.equal(name, pendingCheckoutKey(scope)); assert.deepEqual(options, { ifAvailable: true });
    store.remember(pending()); // Another tab checkpoints while this action is reaching the lock.
    locked = true;
    return run({ name });
  } };
  await guardedCheckout(scope, store, async saved => { assert.equal(locked, true); assert.equal(saved.tx, TX); recoveries++; }, async () => { sends++; }, locks);
  assert.equal(sends, 0); assert.equal(recoveries, 1);
  await assert.rejects(guardedCheckout(scope, store, async () => { recoveries++; }, async () => { sends++; }, { request: async (_name, _options, run) => run(null) }), { message: CHECKOUT_BUSY });
  assert.equal(sends, 0); assert.equal(recoveries, 1);
});

test("the same-page fallback blocks overlapping actions and releases its guard after completion", async () => {
  const storage = storageMock(), store = new PendingCheckoutStore(() => storage);
  let release, sends = 0;
  const waiting = new Promise(resolve => { release = resolve; });
  const first = guardedCheckout(scope, store, async () => {}, async () => { sends++; await waiting; });
  try {
    await assert.rejects(guardedCheckout(scope, store, async () => {}, async () => { sends++; }), { message: CHECKOUT_BUSY });
    assert.equal(sends, 1);
  } finally { release(); await first; }
  await guardedCheckout(scope, store, async () => {}, async () => { sends++; });
  assert.equal(sends, 2);
});
