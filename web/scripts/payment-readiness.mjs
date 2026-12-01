// V16.5 payment readiness check (read-only: no wallet, no key, no transaction). Run from web/:
//   node scripts/payment-readiness.mjs [workerUrl]
// Checks, in the order a customer's payment depends on them:
//   chain:   ImdPicksCheckout code hash = committed build, tier prices 1/1.5/2 IMD, Intake price 0.5 IMD, Intake payTo =
//            pinned Swarm treasury, IMD token symbol/decimals
//   runtime: public/imd-runtime.json names an https Worker and paidResearchOpen
//   worker:  /capacity is a current (V16.4+) atomic-mode answer with accepting=true and a fresh `at`;
//            POST /admission/check exists (a malformed probe must be refused with 400, not 405/404); /health ok
// Exit code 0 only when every check passes. Prints one line per check.
import { readFileSync } from "node:fs";
import { createPublicClient, http, keccak256, parseAbi, stringToHex } from "viem";
import { mainnet } from "viem/chains";
const here = new URL(".", import.meta.url);
const art = readFileSync(new URL("../src/engine/checkout-artifact.ts", here), "utf8");
const CHECKOUT = /"address": "(0x[0-9a-fA-F]{40})"/.exec(art)[1], RUNTIME_HASH = /"runtimeHash": "(0x[0-9a-f]{64})"/.exec(art)[1];
const INTAKE = "0xa43e6F75ee006411F79Ac1C84120606C2330DE82", TREASURY = "0x4e0fA57Bde726079356537E2F34d671E9F41ADbc", IMD = "0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7";
const runtime = JSON.parse(readFileSync(new URL("../public/imd-runtime.json", here), "utf8"));
const worker = (process.argv[2] || runtime.workerUrl || "").replace(/\/+$/, "");
const pc = createPublicClient({ chain: mainnet, transport: http(process.env.RPC_URL || "https://ethereum-rpc.publicnode.com") });
const abi = parseAbi(["function payTo() view returns (address)", "function priceOf(bytes32,address) view returns (uint256)", "function decimals() view returns (uint8)", "function symbol() view returns (string)", "function quote(address,uint8) view returns (uint256,uint256,uint256,uint256)"]);
const rows = []; const ok = (name, pass, detail) => rows.push({ name, pass: !!pass, detail });
const E = 10n ** 18n, probe = "0x0000000000000000000000000000000000000001";
try {
  const code = await pc.getCode({ address: CHECKOUT });
  ok("chain: checkout code = committed build", code && keccak256(code) === RUNTIME_HASH, `${CHECKOUT} ${code ? (code.length - 2) / 2 : 0} bytes`);
  for (const [n, want] of [[1, E], [5, 15n * E / 10n], [10, 2n * E], [14, 2n * E]]) { const q = await pc.readContract({ address: CHECKOUT, abi, functionName: "quote", args: [probe, n] }); ok(`chain: tier price for ${n} events`, q[0] === want && q[1] === E / 2n, `${q[0]} wei (swarm ${q[1]})`); }
  const price = await pc.readContract({ address: INTAKE, abi, functionName: "priceOf", args: [stringToHex("job.open@job-1", { size: 32 }), IMD] });
  ok("chain: Intake job.open price 0.5 IMD", price === E / 2n, `${price}`);
  const payTo = await pc.readContract({ address: INTAKE, abi, functionName: "payTo" });
  ok("chain: Intake payTo = pinned Swarm treasury", payTo.toLowerCase() === TREASURY.toLowerCase(), payTo);
  const [sym, dec] = await Promise.all([pc.readContract({ address: IMD, abi, functionName: "symbol" }), pc.readContract({ address: IMD, abi, functionName: "decimals" })]);
  ok("chain: IMD token", sym === "IMD" && dec === 18, `${sym} / ${dec} decimals`);
} catch (e) { ok("chain: RPC reads", false, String(e?.shortMessage ?? e?.message ?? e).slice(0, 120)); }
ok("runtime: imd-runtime.json Worker URL", /^https:\/\//.test(runtime.workerUrl || ""), runtime.workerUrl || "(empty)");
ok("runtime: paidResearchOpen", runtime.paidResearchOpen === true, String(runtime.paidResearchOpen));
if (worker) {
  const get = async (p, init) => { try { const r = await fetch(worker + p, { ...init, signal: AbortSignal.timeout(15000) }); return [r.status, await r.json().catch(() => null)]; } catch (e) { return [0, String(e?.message ?? e)]; } };
  const [cs, c] = await get("/capacity");
  ok("worker: /capacity reachable", cs === 200, `HTTP ${cs}`);
  ok("worker: current build (atomic mode)", c && c.mode === "atomic", c && c.mode ? `mode ${c.mode}` : "no mode field: built before V16.4, redeploy web/worker/dist/worker.js");
  ok("worker: capacity has a fresh timestamp", c && Number.isFinite(c.at) && Math.abs(Date.now() - c.at) < 120000, c && c.at ? new Date(c.at).toISOString() : "missing `at`");
  ok("worker: accepting new orders", c && c.accepting === true && Array.isArray(c.reasons) && !c.reasons.length, c ? `reasons: ${JSON.stringify(c.reasons)}` : "unreadable");
  const [as] = await get("/admission/check", { method: "POST", headers: { "content-type": "application/json", origin: "https://imdpicks-v15-preview.imd.site" }, body: "{}" });
  ok("worker: POST /admission/check route exists", as === 400, `HTTP ${as} to a malformed probe (400 expected; 405/404 = outdated build)`);
  const [hs, h] = await get("/health");
  ok("worker: /health ok", hs === 200 && h?.ok === true, `HTTP ${hs}${h?.problems ? ` problems ${JSON.stringify(h.problems)}` : ""}`);
} else ok("worker: configured", false, "no Worker URL");
for (const r of rows) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}  —  ${r.detail}`);
const failed = rows.filter((r) => !r.pass).length;
console.log(failed ? `\n${failed} check(s) failed: paid checkout stays closed (fail-closed) until they pass.` : "\nAll checks passed: the preview can take payments.");
process.exit(failed ? 1 : 0);
