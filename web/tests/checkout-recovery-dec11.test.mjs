// Offline transaction-lifecycle regressions. Every RPC and wallet method below is a mock; no transaction is sent.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodeAbiParameters, encodeEventTopics, keccak256, parseAbiItem, stringToHex } from "viem";

const web = fileURLToPath(new URL("../", import.meta.url));
const built = await build({ stdin: { contents: 'export * from "./src/engine/checkout";', resolveDir: web, loader: "ts" }, bundle: true, platform: "node", format: "esm", write: false, logLevel: "error" });
const entry = join(mkdtempSync(join(tmpdir(), "imd-checkout-dec11-")), "checkout.mjs");
writeFileSync(entry, built.outputFiles[0].text);
const co = await import(pathToFileURL(entry).href);
const CUSTOMER = "0x" + "11".repeat(20), OTHER = "0x" + "22".repeat(20);
const TX = "0x" + "33".repeat(32), REPLACEMENT = "0x" + "44".repeat(32), REQUEST = "0x" + "55".repeat(32);
const IMD = "0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7", UNIT = 10n ** 18n;
const args = { selectionId: "same-selected-events", events: 3, body: '{"objective":"Original request bytes — keep these exact"}' };
const approvalEvent = parseAbiItem("event Approval(address indexed owner, address indexed spender, uint256 value)");

function purchased(overrides = {}) {
  const x = { requestId: REQUEST, customer: CUSTOMER, clientOrderId: co.clientOrderIdOf(args.selectionId), events: args.events,
    price: UNIT, bodyHash: keccak256(stringToHex(args.body)), ...overrides };
  const event = co.checkoutAbi.find(e => e.type === "event" && e.name === "Purchased");
  return { address: x.address ?? co.CHECKOUT,
    topics: encodeEventTopics({ abi: [event], eventName: "Purchased", args: { requestId: x.requestId, customer: x.customer, clientOrderId: x.clientOrderId } }),
    data: encodeAbiParameters([{ type: "uint8" }, { type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }],
      [x.events, x.price, UNIT / 2n, UNIT / 4n, UNIT / 8n, UNIT / 8n, x.bodyHash]) };
}
function approval(overrides = {}) {
  const x = { address: IMD, owner: CUSTOMER, spender: co.CHECKOUT, value: UNIT, ...overrides };
  return { address: x.address, topics: encodeEventTopics({ abi: [approvalEvent], eventName: "Approval", args: { owner: x.owner, spender: x.spender } }),
    data: encodeAbiParameters([{ type: "uint256" }], [x.value]) };
}
const receipt = (overrides = {}) => ({ status: "success", transactionHash: TX, blockNumber: 1234n, logs: [purchased()], ...overrides });
function harness({ estimate = 100_001n, gasLimit = 30_000_000n, result = receipt() } = {}) {
  const calls = [];
  const pc = {
    readContract: async request => { calls.push(["recipient", request]); return co.SWARM_TREASURY; },
    simulateContract: async request => { calls.push(["simulate", request]); return { request }; },
    estimateContractGas: async request => { calls.push(["estimate", request]); return estimate; },
    getBlock: async request => { calls.push(["block", request]); return { gasLimit }; },
    waitForTransactionReceipt: async request => { calls.push(["receipt", request]); return result; },
  };
  const wallet = { account: { address: CUSTOMER, type: "json-rpc" }, chain: { id: 1 },
    writeContract: async request => { calls.push(["send", request]); return TX; } };
  return { pc, wallet, calls };
}
const expectTransactionError = (status, phase, tx) => error => {
  assert.ok(error instanceof co.CheckoutTransactionError);
  assert.equal(error.status, status); assert.equal(error.phase, phase); assert.equal(error.tx, tx);
  assert.ok(error.message.length <= 180, "the existing error display does not truncate the recovery instruction");
  return true;
};

test("buy estimates its exact simulated request, sends rounded-up 20% headroom, and checkpoints before waiting", async () => {
  const { pc, wallet, calls } = harness();
  const bought = await co.buy(pc, wallet, args, tx => { calls.push(["checkpoint", tx]); });
  const simulated = calls.find(([kind]) => kind === "simulate")[1];
  const estimated = calls.find(([kind]) => kind === "estimate")[1];
  const sent = calls.find(([kind]) => kind === "send")[1];
  assert.deepEqual(estimated, simulated);
  assert.deepEqual(sent, { ...simulated, gas: 120_002n });
  assert.equal(simulated.account.address, CUSTOMER);
  assert.equal(simulated.address, co.CHECKOUT);
  assert.equal(simulated.functionName, "buy");
  assert.deepEqual(simulated.args, [co.clientOrderIdOf(args.selectionId), args.events, UNIT, stringToHex(args.body)]);
  assert.deepEqual(calls.filter(([kind]) => ["send", "checkpoint", "receipt"].includes(kind)).map(([kind]) => kind), ["send", "checkpoint", "receipt"]);
  assert.equal(calls.filter(([kind]) => kind === "recipient").length, 2);
  assert.deepEqual(bought, { requestId: REQUEST, tx: TX, block: 1234n, price: UNIT });
});

test("failed simulation, failed gas reads, invalid estimates and block-limit overflow never reach the wallet", async () => {
  for (const mode of ["simulation", "estimate-read", "block-read", "zero", "negative", "wrong-type", "missing-block-limit", "overflow"]) {
    const h = harness(mode === "zero" ? { estimate: 0n } : mode === "negative" ? { estimate: -1n }
      : mode === "wrong-type" ? { estimate: 100_001 } : mode === "missing-block-limit" ? { gasLimit: null }
      : mode === "overflow" ? { gasLimit: 120_001n } : {});
    if (mode === "simulation") h.pc.simulateContract = async () => { throw Error("simulation refused"); };
    if (mode === "estimate-read") h.pc.estimateContractGas = async () => { throw Error("gas estimate unavailable"); };
    if (mode === "block-read") h.pc.getBlock = async () => { throw Error("block unavailable"); };
    let checkpoint = false;
    await assert.rejects(co.buy(h.pc, h.wallet, args, () => { checkpoint = true; }), undefined, mode);
    assert.equal(h.calls.some(([kind]) => kind === "send"), false, mode);
    assert.equal(checkpoint, false, mode);
  }
  const exactLimit = harness({ gasLimit: 120_002n });
  await co.buy(exactLimit.pc, exactLimit.wallet, args);
  assert.equal(exactLimit.calls.find(([kind]) => kind === "send")[1].gas, 120_002n);
});

test("the last recipient check can still stop payment after simulation and gas estimation", async () => {
  const h = harness(); let reads = 0;
  h.pc.readContract = async () => ++reads === 1 ? co.SWARM_TREASURY : OTHER;
  await assert.rejects(co.buy(h.pc, h.wallet, args), /pinned Swarm treasury/);
  assert.equal(h.calls.some(([kind]) => kind === "send"), false);
});

test("a late wallet/order guard runs after every SDK read and can stop either transaction", async () => {
  for (const phase of ["payment", "approval"]) {
    const h = harness(); let checkpoint = false;
    const guard = async () => { h.calls.push(["guard"]); throw Error("wallet or order changed"); };
    const callback = () => { checkpoint = true; };
    await assert.rejects(phase === "payment" ? co.buy(h.pc, h.wallet, args, callback, guard)
      : co.approveExact(h.pc, h.wallet, UNIT, callback, guard), /wallet or order changed/);
    assert.equal(h.calls.at(-1)[0], "guard", phase);
    assert.equal(h.calls.some(([kind]) => kind === "send"), false, phase);
    assert.equal(checkpoint, false, phase);
    if (phase === "payment") {
      assert.ok(h.calls.some(([kind]) => kind === "estimate"));
      assert.ok(h.calls.some(([kind]) => kind === "block"));
      assert.equal(h.calls.filter(([kind]) => kind === "recipient").length, 2);
    }
  }
  const h = harness();
  await co.buy(h.pc, h.wallet, args, undefined, async () => { h.calls.push(["guard"]); });
  const sent = h.calls.findIndex(([kind]) => kind === "send");
  assert.equal(h.calls[sent - 1][0], "guard", "no recipient or gas read can reopen the stale-wallet window");
});

test("a pending payment retains its checkpoint and recovery waits on the same hash without another send", async () => {
  const h = harness(); let checkpoint;
  h.pc.waitForTransactionReceipt = async ({ hash }) => { assert.equal(hash, TX); throw Error("receipt timeout"); };
  await assert.rejects(co.buy(h.pc, h.wallet, args, tx => { checkpoint = tx; }), expectTransactionError("pending", "payment", TX));
  assert.equal(checkpoint, TX);
  let waits = 0;
  const reader = { waitForTransactionReceipt: async ({ hash }) => { waits++; assert.equal(hash, TX); return receipt(); } };
  const recovered = await co.recoverBuy(reader, CUSTOMER, args, checkpoint);
  assert.equal(recovered.requestId, REQUEST); assert.equal(waits, 1);
  assert.equal(h.calls.filter(([kind]) => kind === "send").length, 1);
});

test("a callback storage failure preserves the submitted payment hash as pending", async () => {
  const h = harness(); let captured;
  await assert.rejects(co.buy(h.pc, h.wallet, args, tx => { captured = tx; throw Error("storage full"); }), error => {
    expectTransactionError("pending", "payment", TX)(error);
    assert.match(error.message, /reference could not be saved/);
    return true;
  });
  assert.equal(captured, TX);
  assert.equal(h.calls.filter(([kind]) => kind === "send").length, 1);
  assert.equal(h.calls.some(([kind]) => kind === "receipt"), false);
});

test("a mined payment revert is final, retains the actual hash, and explains the Ethereum fee", async () => {
  const h = harness({ result: receipt({ status: "reverted", transactionHash: REPLACEMENT, logs: [] }) });
  await assert.rejects(co.buy(h.pc, h.wallet, args), error => {
    expectTransactionError("reverted", "payment", REPLACEMENT)(error);
    assert.match(error.message, /No IMD was paid and no research job was created/);
    assert.match(error.message, /Ethereum network fee was still charged/);
    assert.doesNotMatch(error.message, /nothing was charged/i);
    return true;
  });
});

test("successful replacement and resumed payment return the mined replacement hash", async () => {
  const h = harness({ result: receipt({ transactionHash: REPLACEMENT }) });
  assert.equal((await co.buy(h.pc, h.wallet, args)).tx, REPLACEMENT);
  const recovered = await co.recoverBuy({ waitForTransactionReceipt: h.pc.waitForTransactionReceipt }, CUSTOMER, args, TX);
  assert.equal(recovered.tx, REPLACEMENT);
  assert.equal(h.calls.filter(([kind]) => kind === "send").length, 1);
});

test("successful receipts must match checkout, customer, selection, event count, price and original body", async () => {
  const mismatches = [
    [], [purchased({ address: OTHER })], [purchased({ customer: OTHER })],
    [purchased({ clientOrderId: co.clientOrderIdOf("different selection") })],
    [purchased({ events: 4 })], [purchased({ price: 2n * UNIT })],
    [purchased({ bodyHash: keccak256(stringToHex(args.body + " ")) })],
  ];
  for (const logs of mismatches) {
    const reader = { waitForTransactionReceipt: async () => receipt({ transactionHash: REPLACEMENT, logs }) };
    await assert.rejects(co.recoverBuy(reader, CUSTOMER, args, TX), expectTransactionError("unmatched", "payment", REPLACEMENT));
  }
  // A receipt can contain more than one checkout call; only this exact order is recovered.
  const reader = { waitForTransactionReceipt: async () => receipt({ logs: [purchased({ customer: OTHER }), purchased()] }) };
  assert.equal((await co.recoverBuy(reader, CUSTOMER, args, TX)).requestId, REQUEST);
});

test("approval checkpoints immediately, verifies owner/spender/amount, and returns replacement hash", async () => {
  const h = harness({ result: receipt({ transactionHash: REPLACEMENT, logs: [approval()] }) });
  let checkpoint;
  const hash = await co.approveExact(h.pc, h.wallet, UNIT, tx => { checkpoint = tx; h.calls.push(["checkpoint", tx]); });
  assert.equal(hash, REPLACEMENT); assert.equal(checkpoint, TX);
  const sent = h.calls.find(([kind]) => kind === "send")[1];
  assert.equal(sent.address, IMD); assert.equal(sent.functionName, "approve");
  assert.deepEqual(sent.args, [co.CHECKOUT, UNIT]);
  assert.deepEqual(h.calls.filter(([kind]) => ["send", "checkpoint", "receipt"].includes(kind)).map(([kind]) => kind), ["send", "checkpoint", "receipt"]);
  const reader = { waitForTransactionReceipt: h.pc.waitForTransactionReceipt };
  assert.equal(await co.recoverApproval(reader, CUSTOMER, UNIT, TX), REPLACEMENT);
  assert.equal(h.calls.filter(([kind]) => kind === "send").length, 1);
});

test("approval receipt timeout and storage failure preserve the submitted hash", async () => {
  for (const mode of ["timeout", "storage"]) {
    const h = harness(); let captured;
    if (mode === "timeout") h.pc.waitForTransactionReceipt = async () => { throw Error("RPC down"); };
    await assert.rejects(co.approveExact(h.pc, h.wallet, UNIT, tx => { captured = tx; if (mode === "storage") throw Error("storage full"); }), expectTransactionError("pending", "approval", TX));
    assert.equal(captured, TX);
    assert.equal(h.calls.filter(([kind]) => kind === "send").length, 1);
  }
});

test("approval revert and successful cancellation are different final states, with accurate fee wording", async () => {
  const reverted = { waitForTransactionReceipt: async () => receipt({ status: "reverted", transactionHash: REPLACEMENT, logs: [] }) };
  await assert.rejects(co.recoverApproval(reverted, CUSTOMER, UNIT, TX), error => {
    expectTransactionError("reverted", "approval", REPLACEMENT)(error);
    assert.match(error.message, /No new IMD allowance was granted/);
    assert.match(error.message, /Ethereum network fee was still charged/);
    return true;
  });
  for (const logs of [[], [approval({ owner: OTHER })], [approval({ spender: OTHER })], [approval({ value: 2n * UNIT })], [approval({ address: OTHER })]]) {
    const reader = { waitForTransactionReceipt: async () => receipt({ transactionHash: REPLACEMENT, logs }) };
    await assert.rejects(co.recoverApproval(reader, CUSTOMER, UNIT, TX), expectTransactionError("unmatched", "approval", REPLACEMENT));
  }
});

// A new selection must not force one sequential chain scan per historical purchase.
function history(size) {
  const ids = Array.from({ length: size }, (_, i) => "0x" + (i + 1).toString(16).padStart(64, "0"));
  const bodies = new Map(ids.map((id, i) => [id, stringToHex("fixture-" + i)]));
  const calls = { count: 0, groups: 0, heads: 0, batches: 0, balances: 0 };
  const row = id => [CUSTOMER, 3, 1770000000, UNIT, co.clientOrderIdOf("legacy-" + id), keccak256(bodies.get(id))];
  const pc = {
    async readContract({ functionName, args }) {
      switch (functionName) {
        case "quote": calls.balances++; return [UNIT, UNIT / 2n, UNIT, 0n];
        case "payTo": return co.SWARM_TREASURY;
        case "requestOf": return "0x" + "00".repeat(32);
        case "orderCount": calls.count++; return BigInt(size);
        case "orderIdsOf": return ids.slice(Number(args[1]), Number(args[1] + args[2]));
        case "orders": return row(args[0]);
        default: throw Error(functionName);
      }
    },
    async multicall({ contracts, allowFailure }) {
      calls.batches++; assert.equal(allowFailure, false);
      return contracts.map(call => row(call.args[0]));
    },
    async getBlock() { calls.heads++; return { number: 29000000n, timestamp: 1770001200n }; },
    async getLogs({ args, event }) {
      assert.equal(event.name, "Requested");
      calls.groups++;
      return args.requestId.map(id => ({ args: { requestId: id, body: bodies.get(id) } })).reverse();
    },
  };
  return { ids, pc, calls, bodies };
}

test("quote groups verified requests by ID and rechecks current contract data on every retry", async () => {
  const { pc, calls, ids, bodies } = history(20);
  const opts = { idOfBody: s => s, cache: new Map() };
  assert.equal((await co.quote(pc, CUSTOMER, 3, "new", [], opts)).existing, null);
  assert.deepEqual(calls, { count: 1, groups: 3, heads: 1, batches: 1, balances: 1 });
  assert.equal((await co.quote(pc, CUSTOMER, 3, "fixture-0", [], opts)).existing, ids[0]);
  assert.equal(calls.heads, 1);
  assert.equal(calls.count, 2);
  assert.equal(calls.balances, 2);
  bodies.set(ids[0], stringToHex("changed-commitment"));
  assert.equal((await co.quote(pc, CUSTOMER, 3, "changed-commitment", [], opts)).existing, ids[0]);
  assert.equal(calls.groups, 4, "a different commitment cannot reuse a previous result");
});

test("incomplete history and unverified batch logs never clear the payment check", async () => {
  const { pc, ids } = history(2), opts = { idOfBody: s => s, cache: new Map() };
  const truncated = { ...pc, readContract: req => req.functionName === "orderIdsOf" ? [ids[0]] : pc.readContract(req) };
  await assert.rejects(co.quote(truncated, CUSTOMER, 3, "new", [], opts), /incomplete order history/);
  const bad = { ...pc, getLogs: async ({ event }) => event.name === "Purchased" ? [{blockNumber: 28999900n}]
    : ids.map(requestId => ({ args: { requestId, body: stringToHex("wrong") } })) };
  await assert.rejects(co.quote(bad, CUSTOMER, 3, "new", [], opts), /could not be verified/);
  assert.equal(opts.cache.size, 0);
  assert.equal((await co.quote(pc, CUSTOMER, 3, "fixture-1", [], opts)).existing, ids[1]);
});

test("failed metadata multicall falls back to ordinary reads and still finds a duplicate", async () => {
  const { pc, ids } = history(3);
  pc.multicall = async () => { throw Error("Unavailable"); };
  assert.equal((await co.quote(pc, CUSTOMER, 3, "fixture-2", [], { idOfBody: s => s, cache: new Map() })).existing, ids[2]);
});
