// Indexer regression tests (no network, no chain): `node --test server/indexer.test.mjs` from web/ (Node 22.6+).
// A fake PublicClient serves encoded escrow logs, getOrder results and Intake Completed events; a fake fetcher serves
// report bytes. Each test reproduces one reviewed defect: CallbackIgnored, manifest files, and a re-run's new outcome.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encodeAbiParameters, encodeEventTopics, encodeFunctionData, keccak256, parseAbi, stringToBytes, toHex } from "viem";
import { escrowAbi } from "../src/engine/abi.ts";
import { EXPECTED } from "../src/engine/sdk.ts";
import { loadState, pass, saveState } from "./indexer.ts";

const ESCROW = "0x1000000000000000000000000000000000000001";
const CUSTOMER = "0x2000000000000000000000000000000000000002";
const intakeAbi = parseAbi([
  "function requests(bytes32) view returns (address payer, address callbackTarget, bytes4 callbackSelector, bool completed)",
  "event Completed(bytes32 indexed requestId, uint8 status, bytes32 resultHash, string uri, bool delivered)",
]);
const id = (n) => toHex(BigInt(n), { size: 32 });
const STATUS = { None: 0, Submitted: 1, Delivered: 2, Failed: 3, Settled: 4, Refunded: 5 };

function escrowLog(eventName, args, block, logIndex = 0) {
  const ev = escrowAbi.find((x) => x.type === "event" && x.name === eventName);
  const topics = encodeEventTopics({ abi: escrowAbi, eventName, args });
  const rest = ev.inputs.filter((i) => !i.indexed);
  const data = encodeAbiParameters(rest, rest.map((i) => args[i.name]));
  return { address: ESCROW, topics, data, blockNumber: BigInt(block), transactionHash: id(0xabc000 + block * 10 + logIndex), logIndex };
}

/** A fake chain: escrow logs, orders by id, and Intake completions by request id. */
function chain({ head = 20n, logs = [], orders = {}, completed = {} }) {
  const calls = { completedQueries: 0, readArgs: [] };
  const pc = {
    getBlockNumber: async () => head,
    getLogs: async (q) => {
      if (q.event) { // the Intake's Completed event for one request
        calls.completedQueries++;
        const c = completed[q.args.requestId];
        return c ? [{ args: { requestId: q.args.requestId, ...c }, blockNumber: 15n }] : [];
      }
      return logs.filter((l) => l.blockNumber >= q.fromBlock && l.blockNumber <= q.toBlock);
    },
    readContract: async (q) => {
      encodeFunctionData({ abi: q.abi, functionName: q.functionName, args: q.args }); // rejects malformed args, as a node would
      calls.readArgs.push([q.functionName, ...(q.args ?? [])]);
      if (q.functionName === "getOrder") {
        const o = orders[q.args[0]];
        return o ?? { payer: "0x0000000000000000000000000000000000000000", events: 0, status: 0, retried: false, submittedAt: 0, escrow: 0n, requestId: id(0), bodyHash: id(0), resultHash: id(0), failStatus: 0 };
      }
      if (q.functionName === "requests") return ["0x0000000000000000000000000000000000000000", ESCROW, "0x00000000", !!completed[q.args[0]]];
      throw new Error(`unexpected read ${q.functionName}`);
    },
  };
  return { pc, calls };
}
const order = (o) => ({ payer: CUSTOMER, events: 2, retried: false, submittedAt: 1_800_000_000, escrow: EXPECTED.PRICE - EXPECTED.SWARM_SHARE, bodyHash: id(9), resultHash: id(0), failStatus: 0, ...o });

/** Serves bytes by the path after /ipfs/ (any gateway) or by full URL; records every requested URL. */
function fetcher(files, fail = new Set()) {
  const seen = [];
  const f = async (url) => {
    seen.push(url);
    const key = url.includes("/ipfs/") ? url.split("/ipfs/")[1] : url;
    if (fail.has(key) || !(key in files)) return new Response("no", { status: 404 });
    return new Response(files[key], { status: 200 });
  };
  return { f, seen };
}
const tmp = () => fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), "imd-indexer-"));
const ctxOf = (pc, dataDir, fetch) => ({ pc, escrow: ESCROW, dataDir, confirmations: 0n, fetcher: fetch, log: () => {} });

test("CallbackIgnored is recorded without becoming an order, and an old '0x' record is discarded", async () => {
  const logs = [escrowLog("CallbackIgnored", { requestId: id(2), selector: "0x12345678" }, 10)];
  const { pc } = chain({ head: 10n, logs });
  const dir = tmp();
  const file = path.join(dir, "state.json");
  saveState(file, { cursor: "9", seen: {}, orders: { "0x": { orderId: "0x", requestIds: ["0x"], status: "Submitted", history: [], updatedAt: "", fetchAttempts: 0, nextFetchAt: 0 } } });
  let s = loadState(file, 0n);
  const ctx = ctxOf(pc, dir, fetcher({}).f);
  s = await pass(ctx, s);
  s = await pass(ctx, s); // a second pass (and a restart rescanning the same log) must also succeed
  assert.deepEqual(Object.keys(s.orders), []);
  assert.equal(s.cursor, "10");
  assert.equal(s.ignored.length, 1);
  assert.equal(s.ignored[0].requestId, id(2));
});

test("a delivered manifest's report files are downloaded, verified and stored; missing files retry alone", async () => {
  const report = "# Report\n\nThe Swarm's analysis.\n";
  const manifest = JSON.stringify({ files: [
    { name: "report.md", url: "ipfs://report-cid/report.md", hash: keccak256(stringToBytes(report)), mediaType: "text/markdown" },
    { path: "artifacts/report.json", url: "https://api.example/artifacts/report.json", hash: keccak256(stringToBytes('{"games":[]}')), mediaType: "application/json" },
  ] });
  const req = id(0x11), oid = id(0x51);
  const logs = [escrowLog("OrderPaid", { orderId: oid, payer: CUSTOMER, requestId: req, clientOrderId: id(1), events: 2, bodyHash: id(9) }, 5)];
  const { pc } = chain({ head: 20n, logs, orders: { [oid]: order({ status: STATUS.Delivered, requestId: req }) },
    completed: { [req]: { status: 0, resultHash: keccak256(stringToBytes(manifest)), uri: "ipfs://manifest-cid/result.json", delivered: true } } });
  const dir = tmp();
  const files = { "manifest-cid/result.json": manifest, "report-cid/report.md": report, "https://api.example/artifacts/report.json": '{"games":[]}' };
  const first = fetcher(files, new Set(["https://api.example/artifacts/report.json"]));
  let s = await pass(ctxOf(pc, dir, first.f), { cursor: "0", seen: {}, orders: {} });
  let at = s.orders[oid].attempts[req];
  assert.equal(at.report.manifest, true);
  assert.equal(at.report.complete, false, "not complete while a hashed file is missing");
  assert.deepEqual(at.report.missing, ["artifacts/report.json"]);
  assert.ok(first.seen.some((u) => u.endsWith("/report-cid/report.md")), "report.md requested");
  assert.equal(fs.readFileSync(path.join(dir, at.report.files[0].path), "utf8"), report, "report.md bytes on disk");
  // Free retry: only the missing file is requested again; the manifest and report.md are reused from disk.
  at.nextFetchAt = 0;
  const second = fetcher(files);
  s = await pass(ctxOf(pc, dir, second.f), s);
  at = s.orders[oid].attempts[req];
  assert.deepEqual(second.seen, ["https://api.example/artifacts/report.json"]);
  assert.equal(at.report.complete, true);
  assert.equal(at.report.files.length, 2);
  assert.equal(fs.readFileSync(path.join(dir, at.report.files[1].path), "utf8"), '{"games":[]}');
  // Complete: a further pass downloads nothing.
  const third = fetcher(files);
  await pass(ctxOf(pc, dir, third.f), s);
  assert.deepEqual(third.seen, []);
});

test("a file whose bytes do not match the manifest hash is not stored and stays missing", async () => {
  const manifest = JSON.stringify({ files: [{ name: "report.md", url: "ipfs://r/report.md", hash: keccak256(stringToBytes("real")) }] });
  const req = id(0x12), oid = id(0x52);
  const logs = [escrowLog("OrderPaid", { orderId: oid, payer: CUSTOMER, requestId: req, clientOrderId: id(1), events: 1, bodyHash: id(9) }, 5)];
  const { pc } = chain({ logs, orders: { [oid]: order({ status: STATUS.Delivered, requestId: req }) },
    completed: { [req]: { status: 0, resultHash: keccak256(stringToBytes(manifest)), uri: "ipfs://m/result.json", delivered: true } } });
  const s = await pass(ctxOf(pc, tmp(), fetcher({ "m/result.json": manifest, "r/report.md": "forged" }).f), { cursor: "0", seen: {}, orders: {} });
  const at = s.orders[oid].attempts[req];
  assert.equal(at.report.complete, false);
  assert.deepEqual(at.report.missing, ["report.md"]);
});

test("after a re-run, the new request's outcome and report replace the failed one's (old state file)", async () => {
  const id1 = id(0x21), id2 = id(0x22), oid = id(0x61);
  const good = "# Second run report\n";
  // A record written by the previous indexer version: flat fields from the failed first run.
  const old = { cursor: "20", seen: {}, orders: { [oid]: { orderId: oid, payer: CUSTOMER, requestIds: [id1, id2], paidBlock: "5", status: "Submitted", uri: "ipfs://failure-cid/result.json", swarmStatus: 2, fetchAttempts: 0, nextFetchAt: 0, history: [], updatedAt: "" } } };
  const dir = tmp();
  const file = path.join(dir, "state.json");
  saveState(file, old);
  const { pc, calls } = chain({ head: 20n, orders: { [oid]: order({ status: STATUS.Delivered, requestId: id2, retried: true }) },
    completed: { [id1]: { status: 2, resultHash: id(0), uri: "ipfs://failure-cid/result.json", delivered: true }, [id2]: { status: 0, resultHash: keccak256(stringToBytes(good)), uri: "ipfs://second-cid/report.md", delivered: true } } });
  const fx = fetcher({ "second-cid/report.md": good });
  const s = await pass(ctxOf(pc, dir, fx.f), loadState(file, 0n));
  const r = s.orders[oid];
  assert.equal(r.current, id2);
  assert.equal(r.attempts[id2].uri, "ipfs://second-cid/report.md");
  assert.equal(r.attempts[id2].swarmStatus, 0);
  assert.equal(r.attempts[id2].report.complete, true);
  assert.ok(calls.completedQueries >= 1, "Intake Completed read for the new request");
  assert.ok(fx.seen.some((u) => u.includes("second-cid")), "new report downloaded");
  assert.equal(fs.readFileSync(path.join(dir, r.attempts[id2].report.path), "utf8"), good);
  assert.equal("uri" in r, false, "no stale flat outcome left");
});

test("OrderRetried gives the new request its own attempt; the first keeps its failure", async () => {
  const id1 = id(0x31), id2 = id(0x32), oid = id(0x71);
  const logs = [
    escrowLog("OrderPaid", { orderId: oid, payer: CUSTOMER, requestId: id1, clientOrderId: id(1), events: 1, bodyHash: id(9) }, 5),
    escrowLog("OrderFailed", { orderId: oid, requestId: id1, status: 2, reason: id(0) }, 6),
    escrowLog("OrderRetried", { orderId: oid, oldRequestId: id1, newRequestId: id2, bodyHash: id(9) }, 8),
  ];
  const orders = { [oid]: order({ status: STATUS.Failed, requestId: id1, failStatus: 2 }) };
  const completed = { [id1]: { status: 2, resultHash: id(0), uri: "ipfs://diag/result.json", delivered: true } };
  const { pc } = chain({ head: 6n, logs, orders, completed });
  const dir = tmp();
  let s = await pass(ctxOf(pc, dir, fetcher({}).f), { cursor: "0", seen: {}, orders: {} });
  assert.equal(s.orders[oid].attempts[id1].swarmStatus, 2);
  // The re-run is mined and delivers.
  const good = "re-run report";
  orders[oid] = order({ status: STATUS.Delivered, requestId: id2, retried: true });
  completed[id2] = { status: 0, resultHash: keccak256(stringToBytes(good)), uri: "ipfs://ok/report.md", delivered: true };
  const later = chain({ head: 20n, logs, orders, completed });
  s = await pass(ctxOf(later.pc, dir, fetcher({ "ok/report.md": good }).f), s);
  const r = s.orders[oid];
  assert.deepEqual(r.requestIds, [id1, id2]);
  assert.equal(r.attempts[id2].block, "8", "re-run searched from its own block");
  assert.equal(r.attempts[id1].swarmStatus, 2, "first attempt keeps its failure");
  assert.equal(r.attempts[id2].report.complete, true);
  assert.equal(r.phase, "report-ready");
});
