// V16.6 Mainnet + Swarm evidence (read-only: no wallet, no key, no transaction, nothing is charged). Run from web/:
//   node scripts/mainnet-evidence.mjs [--body job.json] [--worker https://…]
// Env: RPC_URL (state reads, default publicnode), LOGS_RPC_URL (comma-separated log RPCs, 2,000-block windows; default
// flashbots, mevblocker, tenderly), FROM_BLOCK (first block scanned, default the Checkout's first purchase window 26517914).
//
// Answers, from the chain and the public IdentityMD API only:
//   tokens    IMD at 0xD34a…63B7 (symbol, name, decimals); whether the Fren Pet address has code on Ethereum Mainnet;
//             the Checkout's compiled token constant and runtime hash
//   payments  every ImdPicksCheckout `Purchased` event: which token contracts emitted Transfer logs in that transaction
//             (must be IMD only), customer -> Checkout = tier price, Checkout -> Swarm treasury = 0.5 IMD, burn and both
//             developer shares, Checkout residue 0, and no repeated (customer, clientOrderId) pair
//   swarm     Intake `Completed` for each request id (status, result URI) and the Swarm job the Intake API admitted
//   worker    GET /capacity, POST /admission/check and the CORS answer for every site origin (the browser blocks a
//             response without access-control-allow-origin, which the site used to report as "unreachable")
//   --body    the exact job body (the site's serialized job.open input) checked live: straight at api.imd.fun from this
//             server-side script, and through the Worker, the route the browser must use
// Exit code 0 only when no FAIL line is printed.
import { readFileSync } from "node:fs";
import { createPublicClient, decodeEventLog, http, keccak256, parseAbi, stringToHex, formatUnits, getAddress } from "viem";
import { mainnet } from "viem/chains";

const here = new URL(".", import.meta.url);
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const IMD = "0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7", FREN_PET = "0xFF0C532FDB8Cd566Ae169C1CB157ff2Bdc83E105";
const CHECKOUT = "0x7Ab255626b971f65CFFa1778400653B48140AeF1", TREASURY = "0x4e0fA57Bde726079356537E2F34d671E9F41ADbc";
const INTAKE = "0xa43e6F75ee006411F79Ac1C84120606C2330DE82", BURN = "0x000000000000000000000000000000000000dEaD";
const WALLET_1 = "0x83027AD9d0D5374335086c539dADD1db983441B0", WALLET_2 = "0xA02c46e76283677Ca4cB7cf152474477C0f40A88";
const ORIGINS = ["https://imdpicks-v15-preview.imd.site", "https://imdpicks.com", "https://www.imdpicks.com"];
const E = 10n ** 18n, SWARM = E / 2n;
const priceFor = (n) => (n >= 10 ? 2n * E : n >= 5 ? 15n * E / 10n : E);

const art = readFileSync(new URL("../src/engine/checkout-artifact.ts", here), "utf8");
const RUNTIME_HASH = /"runtimeHash": "(0x[0-9a-f]{64})"/.exec(art)[1];
const runtime = JSON.parse(readFileSync(new URL("../public/imd-runtime.json", here), "utf8"));
const worker = (arg("--worker") || runtime.workerUrl || "").replace(/\/+$/, "");
const pc = createPublicClient({ chain: mainnet, transport: http(process.env.RPC_URL || "https://ethereum-rpc.publicnode.com", { retryCount: 4 }) });
// Free RPCs cap log ranges and some intermittently answer "pruned history"; each window is tried on each in turn.
const lcs = (process.env.LOGS_RPC_URL || "https://rpc.flashbots.net,https://rpc.mevblocker.io,https://mainnet.gateway.tenderly.co").split(",").map((u) => createPublicClient({ chain: mainnet, transport: http(u.trim(), { retryCount: 2 }) }));
const abi = parseAbi([
  "function symbol() view returns (string)", "function name() view returns (string)", "function decimals() view returns (uint8)",
  "function payTo() view returns (address)", "function priceOf(bytes32,address) view returns (uint256)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
  "event Purchased(bytes32 indexed requestId, address indexed customer, bytes32 indexed clientOrderId, uint8 events, uint256 price, uint256 swarm, uint256 burn, uint256 wallet1, uint256 wallet2, bytes32 bodyHash)",
  "event Completed(bytes32 indexed requestId, uint8 status, bytes32 resultHash, string uri, bool delivered)",
]);
const [TRANSFER, PURCHASED, COMPLETED] = ["Transfer", "Purchased", "Completed"].map((n) => abi.find((x) => x.name === n));
let fails = 0;
const out = (tag, name, detail = "") => { if (tag === "FAIL") fails++; console.log(`${tag.padEnd(4)}  ${name}${detail ? `  —  ${detail}` : ""}`); };
const check = (pass, name, detail) => out(pass ? "PASS" : "FAIL", name, detail);
const eq = (a, b) => a.toLowerCase() === b.toLowerCase();
const imd = (v) => `${formatUnits(v, 18)} IMD`;

async function scan(address, event, args, from, to) {
  const logs = [];
  for (let b = from; b <= to; b += 2000n) {
    let err;
    for (const lc of [...lcs, ...lcs]) {
      try { logs.push(...(await lc.getLogs({ address, event, args, fromBlock: b, toBlock: b + 1999n > to ? to : b + 1999n }))); err = null; break; } catch (e) { err = e; }
    }
    if (err) throw err;
  }
  return logs;
}

console.log("# tokens and contracts (Ethereum Mainnet, chain 1)");
const [sym, name, dec] = await Promise.all(["symbol", "name", "decimals"].map((f) => pc.readContract({ address: IMD, abi, functionName: f })));
check(sym === "IMD" && dec === 18, "IMD token", `${IMD} = ${name} (${sym}), ${dec} decimals`);
const fpCode = await pc.getCode({ address: FREN_PET });
out("INFO", "Fren Pet address on Ethereum Mainnet", fpCode && fpCode !== "0x" ? `${FREN_PET} has ${(fpCode.length - 2) / 2} bytes of code` : `${FREN_PET} has no contract code on chain 1, so no Mainnet transaction can move it`);
const code = await pc.getCode({ address: CHECKOUT });
check(code && keccak256(code) === RUNTIME_HASH, "ImdPicksCheckout runtime = committed build", `${CHECKOUT}, ${(code.length - 2) / 2} bytes, ${RUNTIME_HASH.slice(0, 18)}…`);
check(code.toLowerCase().includes(IMD.slice(2).toLowerCase()) && !code.toLowerCase().includes(FREN_PET.slice(2).toLowerCase()), "Checkout bytecode embeds the IMD address and not the Fren Pet address", "token is a compile-time constant: no setter, owner or upgrade path");
const payTo = await pc.readContract({ address: INTAKE, abi, functionName: "payTo" });
check(eq(payTo, TREASURY), "Intake payTo = IMD Swarm treasury", payTo);
const ip = await pc.readContract({ address: INTAKE, abi, functionName: "priceOf", args: [stringToHex("job.open@job-1", { size: 32 }), IMD] });
check(ip === SWARM, "Intake job.open price in IMD", imd(ip));
const treasuryCode = await pc.getCode({ address: TREASURY });
out("INFO", "Treasury account type", treasuryCode && treasuryCode !== "0x" ? "contract" : "externally owned account (no code)");

console.log("\n# customer purchases through the Checkout");
const head = await pc.getBlockNumber();
const from = BigInt(process.env.FROM_BLOCK || 26517914);
const purchases = await scan(CHECKOUT, PURCHASED, undefined, from, head);
out("INFO", "Purchased events", `${purchases.length} between block ${from} and ${head}`);
const seen = new Map();
for (const p of purchases) {
  const a = p.args, tx = p.transactionHash;
  const r = await pc.getTransactionReceipt({ hash: tx });
  const transfers = r.logs.filter((l) => l.topics[0] === keccak256(stringToHex("Transfer(address,address,uint256)"))).map((l) => ({ token: l.address, ...decodeEventLog({ abi: [TRANSFER], data: l.data, topics: l.topics }).args }));
  const tokens = [...new Set(transfers.map((t) => getAddress(t.token)))];
  const moved = (f, t) => transfers.filter((x) => eq(x.token, IMD) && eq(x.from, f) && eq(x.to, t)).reduce((s, x) => s + x.value, 0n);
  const want = priceFor(a.events), inn = moved(a.customer, CHECKOUT);
  const outSum = moved(CHECKOUT, TREASURY) + moved(CHECKOUT, BURN) + moved(CHECKOUT, WALLET_1) + moved(CHECKOUT, WALLET_2);
  const ok = r.status === "success" && tokens.length === 1 && eq(tokens[0], IMD) && inn === want && a.price === want && moved(CHECKOUT, TREASURY) === SWARM
    && moved(CHECKOUT, BURN) === a.burn && moved(CHECKOUT, WALLET_1) === a.wallet1 && moved(CHECKOUT, WALLET_2) === a.wallet2 && outSum === inn;
  check(ok, `purchase ${tx}`, `block ${p.blockNumber}, ${a.events} events, customer ${a.customer}, paid ${imd(inn)} (tier ${imd(want)}), treasury ${imd(moved(CHECKOUT, TREASURY))}, tokens moved: ${tokens.join(", ")}`);
  const key = `${a.customer.toLowerCase()}:${a.clientOrderId}`;
  if (seen.has(key)) check(false, "no duplicate charge", `${key} bought twice (${seen.get(key)} and ${tx})`);
  seen.set(key, tx);
}
if (purchases.length) check(seen.size === purchases.length, "no duplicate charge for one (customer, clientOrderId)", `${seen.size} distinct orders / ${purchases.length} purchases`);

console.log("\n# Swarm admission and delivery for each purchase");
const ids = purchases.map((p) => p.args.requestId);
const done = ids.length ? await scan(INTAKE, COMPLETED, { requestId: ids }, purchases[0].blockNumber, head) : [];
for (const p of purchases) {
  const c = done.find((x) => x.args.requestId === p.args.requestId);
  let job = "no Intake API answer";
  try {
    const j = await (await fetch(`https://api.imd.fun/intake/1/${p.transactionHash}`, { signal: AbortSignal.timeout(15000) })).json();
    const hit = (j.entries ?? []).find((e) => e.requestId?.toLowerCase() === p.args.requestId.toLowerCase());
    const id = hit?.admission?.result?.jobId;
    if (id) { const s = await (await fetch(`https://api.imd.fun/jobs/${id}`, { signal: AbortSignal.timeout(15000) })).json().catch(() => ({})); job = `admitted as Swarm job ${id} (state ${s.state ?? "?"}) https://explorer.imd.fun/jobs/${id}`; }
    else job = `Intake API state ${hit?.state ?? "unknown"}, no job id`;
  } catch (e) { job = `Intake API unreadable (${String(e?.message ?? e).slice(0, 60)})`; }
  out(c ? (c.args.status === 0 ? "PASS" : "INFO") : "INFO", `request ${p.args.requestId.slice(0, 18)}…`, `${c ? `Completed status ${c.args.status}${c.args.status === 0 ? " (delivered)" : " (ended without a result)"} at block ${c.blockNumber}${c.args.uri ? `, ${c.args.uri}` : ""}` : "not completed on chain yet"}; ${job}`);
}

console.log("\n# settlement Worker", worker || "(none configured)");
if (worker) {
  const [cs, cap] = await fetch(`${worker}/capacity`, { signal: AbortSignal.timeout(15000) }).then(async (r) => [r.status, await r.json().catch(() => null)], (e) => [0, String(e)]);
  check(cs === 200, "GET /capacity answers", `HTTP ${cs}`);
  check(cap?.mode === "atomic", "Worker is the current (atomic Checkout) build", cap?.mode ? `mode ${cap.mode}` : "no `mode`: a pre-V16.4 escrow build is deployed");
  check(cap?.accepting === true, "Worker accepting new paid orders", JSON.stringify(cap?.reasons ?? cap));
  for (const o of ORIGINS) {
    const g = await fetch(`${worker}/capacity`, { headers: { origin: o }, signal: AbortSignal.timeout(15000) }).catch(() => null);
    const pf = await fetch(`${worker}/admission/check`, { method: "OPTIONS", headers: { origin: o, "access-control-request-method": "POST", "access-control-request-headers": "content-type" }, signal: AbortSignal.timeout(15000) }).catch(() => null);
    const acao = g?.headers.get("access-control-allow-origin"), meth = pf?.headers.get("access-control-allow-methods") ?? "";
    check(acao === o && /POST/.test(meth), `CORS for ${o}`, `GET allow-origin=${acao ?? "(none: the browser blocks it and the site said 'unreachable')"}; preflight methods=${meth || "(none)"}`);
  }
  const ar = await fetch(`${worker}/admission/check`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(15000) }).catch(() => null);
  check(ar?.status === 400, "POST /admission/check route", `HTTP ${ar?.status ?? 0} to a malformed probe (400 = current route; 405/404 = outdated build)`);
}

const bodyFile = arg("--body");
if (bodyFile) {
  console.log("\n# live admission check of the exact job body", bodyFile);
  const input = JSON.parse(readFileSync(bodyFile, "utf8"));
  const payload = JSON.stringify({ action: "job.open", input });
  const decide = (j) => (Array.isArray(j?.blockers) ? (j.blockers.length ? `refused: ${j.blockers.map((b) => b.detail ?? b.code).join("; ")}` : Array.isArray(j.plan) && j.plan.length ? `admissible: kind ${j.kind}, ${j.plan.length} stages` : "malformed plan") : `no decision: ${JSON.stringify(j).slice(0, 160)}`);
  const up = await fetch("https://api.imd.fun/requests/check", { method: "POST", headers: { "content-type": "application/json" }, body: payload, signal: AbortSignal.timeout(20000) }).then(async (r) => [r.status, await r.json().catch(() => null)], (e) => [0, String(e)]);
  check(up[0] === 200 && Array.isArray(up[1]?.blockers) && !up[1].blockers.length && up[1].plan?.length, "api.imd.fun/requests/check (server side)", `HTTP ${up[0]}, ${decide(up[1])}`);
  if (worker) {
    const wr = await fetch(`${worker}/admission/check`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGINS[0] }, body: payload, signal: AbortSignal.timeout(20000) }).then(async (r) => [r.status, await r.json().catch(() => null), r.headers.get("access-control-allow-origin")], (e) => [0, String(e), null]);
    check(wr[0] === 200 && wr[2] === ORIGINS[0] && Array.isArray(wr[1]?.blockers) && !wr[1].blockers.length, "Worker /admission/check from the preview origin (the browser's route)", `HTTP ${wr[0]}, allow-origin ${wr[2] ?? "(none)"}, ${decide(wr[1])}`);
  }
}
console.log(fails ? `\n${fails} FAIL line(s): paid checkout must stay closed until they pass.` : "\nNo FAIL lines.");
process.exit(fails ? 1 : 0);
