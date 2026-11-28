/**
 * IMD PICKS payment engine SDK (ImdPicksEscrow). Framework-free: the React checkout, the admin page and the Node
 * indexer (web/server/indexer.ts) all use these functions. Only viem is required.
 *
 * Flow: approveExact (1 IMD, only if the allowance is short) -> pay (pulls 1 IMD, buys the Swarm job in the same
 * transaction) -> the Intake calls back onResult/onFailure -> settle (anyone) or refund/retry.
 */
import { decodeEventLog, encodeAbiParameters, getAddress, isAddress, keccak256, parseAbi, stringToHex, toHex, type Address, type Hash, type Hex, type PublicClient, type WalletClient } from "viem";
import { escrowAbi } from "./abi.ts";

export { escrowAbi };

/** The facts the escrow must report before any client trusts it. A configured address that disagrees is refused. */
export const EXPECTED = {
  IMD: "0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7",
  INTAKE: "0xa43e6F75ee006411F79Ac1C84120606C2330DE82",
  BURN: "0x000000000000000000000000000000000000dEaD",
  WALLET_1: "0x83027AD9d0D5374335086c539dADD1db983441B0",
  WALLET_2: "0xA02c46e76283677Ca4cB7cf152474477C0f40A88",
  PRICE: 10n ** 18n,
  SWARM_SHARE: 5n * 10n ** 17n,
  BURN_SHARE: 25n * 10n ** 16n,
  WALLET_SHARE: 125n * 10n ** 15n,
  RESULT_TIMEOUT: 3n * 24n * 3600n,
} as const;
export const ACTION = stringToHex("job.open@job-1", { size: 32 });
export const MAX_EVENTS = 14;
export const MAX_BODY_BYTES = 16_384;

export const STATUS = ["None", "Submitted", "Delivered", "Failed", "Settled", "Refunded"] as const;
export type OrderStatus = (typeof STATUS)[number];
export type EscrowOrder = {
  orderId: Hash; payer: Address; events: number; status: OrderStatus; retried: boolean; submittedAt: number;
  escrow: bigint; requestId: Hash; bodyHash: Hash; resultHash: Hash; failStatus: number;
};

const erc20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function decimals() view returns (uint8)",
]);
const intake = parseAbi([
  "function priceOf(bytes32 action, address asset) view returns (uint256)",
  "function requests(bytes32) view returns (address payer, address callbackTarget, bytes4 callbackSelector, bool completed)",
  "event Completed(bytes32 indexed requestId, uint8 status, bytes32 resultHash, string uri, bool delivered)",
]);

/** Reads the escrow's constants and refuses it unless every one matches EXPECTED. Returns the list of mismatches. */
export async function verifyEscrow(pc: PublicClient, escrow: Address): Promise<string[]> {
  const bad: string[] = [];
  const code = await pc.getCode({ address: escrow });
  if (!code || code === "0x") return ["no contract at the configured escrow address"];
  const read = (functionName: "IMD" | "INTAKE" | "BURN" | "WALLET_1" | "WALLET_2" | "PRICE" | "SWARM_SHARE" | "BURN_SHARE" | "WALLET_SHARE" | "RESULT_TIMEOUT") =>
    pc.readContract({ address: escrow, abi: escrowAbi, functionName }) as Promise<string | bigint>;
  for (const k of Object.keys(EXPECTED) as (keyof typeof EXPECTED)[]) {
    try {
      const v = await read(k);
      const want = EXPECTED[k];
      if (typeof want === "bigint" ? v !== want : getAddress(v as string) !== getAddress(want)) bad.push(`${k} is ${String(v)}, expected ${String(want)}`);
    } catch { bad.push(`${k} unreadable`); }
  }
  const dec = await pc.readContract({ address: EXPECTED.IMD, abi: erc20, functionName: "decimals" }).catch(() => -1);
  if (dec !== 18) bad.push(`IMD decimals ${dec}, expected 18`);
  return bad;
}

/** The escrow address from configuration, checksummed, or null when none is configured or it is malformed. */
export const parseEscrow = (v: unknown): Address | null => (typeof v === "string" && isAddress(v, { strict: false }) && !/^0x0{40}$/i.test(v) ? getAddress(v) : null);

/**
 * Client order id: the selection's stable key plus an attempt number. The same selection therefore maps to the same
 * on-chain order, so paying it twice reverts with OrderExists. A new attempt is only opened after a refund.
 */
export const clientOrderId = (selectionKey: string, attempt = 0): Hash => keccak256(stringToHex(`imd-picks:order:v1:${selectionKey}:${attempt}`));
/** Mirrors ImdPicksEscrow.orderIdOf, so a client can find its order without a read. */
export const orderIdOf = (chainId: number, escrow: Address, payer: Address, cid: Hash): Hash =>
  keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "address" }, { type: "address" }, { type: "bytes32" }], [BigInt(chainId), escrow, payer, cid]));

export async function getOrder(pc: PublicClient, escrow: Address, orderId: Hash): Promise<EscrowOrder> {
  const o = await pc.readContract({ address: escrow, abi: escrowAbi, functionName: "getOrder", args: [orderId] });
  return { orderId, payer: o.payer, events: Number(o.events), status: STATUS[Number(o.status)] ?? "None", retried: o.retried, submittedAt: Number(o.submittedAt), escrow: BigInt(o.escrow), requestId: o.requestId, bodyHash: o.bodyHash, resultHash: o.resultHash, failStatus: Number(o.failStatus) };
}

/**
 * Finds the payer's order for a selection without local storage: attempt 0, 1, … until an unused id. Returns the latest
 * used attempt (to show or recover) and the next attempt id (payable only when there is no order or it was refunded).
 */
export async function findOrder(pc: PublicClient, escrow: Address, payer: Address, selectionKey: string, maxAttempts = 8) {
  const chainId = await pc.getChainId();
  let latest: EscrowOrder | null = null;
  let attempt = 0;
  for (; attempt < maxAttempts; attempt++) {
    const o = await getOrder(pc, escrow, orderIdOf(chainId, escrow, payer, clientOrderId(selectionKey, attempt)));
    if (o.status === "None") break;
    latest = o;
  }
  const canPay = attempt < maxAttempts && (!latest || latest.status === "Refunded");
  return { latest, nextAttempt: attempt, nextClientOrderId: clientOrderId(selectionKey, attempt), canPay };
}

/** Balance, allowance, Intake price and a gas figure for "1 IMD plus gas". */
export async function quote(pc: PublicClient, escrow: Address, payer: Address) {
  const [balance, allowance, price, gasPrice] = await Promise.all([
    pc.readContract({ address: EXPECTED.IMD, abi: erc20, functionName: "balanceOf", args: [payer] }),
    pc.readContract({ address: EXPECTED.IMD, abi: erc20, functionName: "allowance", args: [payer, escrow] }),
    pc.readContract({ address: EXPECTED.INTAKE, abi: intake, functionName: "priceOf", args: [ACTION, EXPECTED.IMD] }),
    pc.getGasPrice(),
  ]);
  const needsApproval = allowance < EXPECTED.PRICE;
  // Measured on a mainnet fork: approve ~46k, pay ~300k (14 events, ~7 KB body). Rounded up.
  const gasUnits = (needsApproval ? 60_000n : 0n) + 360_000n;
  return { balance, allowance, needsApproval, intakePrice: price, priceFits: price > 0n && price <= EXPECTED.SWARM_SHARE, enoughImd: balance >= EXPECTED.PRICE, gasPrice, gasWei: gasUnits * gasPrice };
}

const chainOf = (w: WalletClient) => { if (!w.account) throw new Error("wallet has no account"); return { account: w.account, chain: w.chain }; };

/** Approves exactly 1 IMD to the escrow, only when the current allowance is short. Never unlimited. */
export async function approveExact(pc: PublicClient, w: WalletClient, escrow: Address): Promise<Hash | null> {
  const { account, chain } = chainOf(w);
  const cur = await pc.readContract({ address: EXPECTED.IMD, abi: erc20, functionName: "allowance", args: [account.address, escrow] });
  if (cur >= EXPECTED.PRICE) return null;
  const hash = await w.writeContract({ address: EXPECTED.IMD, abi: erc20, functionName: "approve", args: [escrow, EXPECTED.PRICE], account, chain });
  const r = await pc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("approval reverted");
  return hash;
}

export type Paid = { orderId: Hash; requestId: Hash; txHash: Hash; block: bigint };

/** Pays and submits in one transaction. Simulated first, so an invalid order (duplicate, price change) costs no gas. */
export async function pay(pc: PublicClient, w: WalletClient, escrow: Address, a: { clientOrderId: Hash; events: number; body: string }): Promise<Paid> {
  const { account, chain } = chainOf(w);
  const bytes = new TextEncoder().encode(a.body);
  if (a.events < 1 || a.events > MAX_EVENTS) throw new Error(`events must be 1..${MAX_EVENTS}`);
  if (bytes.length === 0 || bytes.length > MAX_BODY_BYTES) throw new Error(`body must be 1..${MAX_BODY_BYTES} bytes`);
  const { request } = await pc.simulateContract({ address: escrow, abi: escrowAbi, functionName: "pay", args: [a.clientOrderId, a.events, toHex(bytes)], account, chain });
  const txHash = await w.writeContract(request);
  return paidFromReceipt(pc, escrow, txHash);
}

/** Recovers the order from a pay transaction hash (after a reload or a dropped connection). */
export async function paidFromReceipt(pc: PublicClient, escrow: Address, txHash: Hash): Promise<Paid> {
  const r = await pc.waitForTransactionReceipt({ hash: txHash });
  if (r.status !== "success") throw new Error("payment reverted; nothing was charged");
  for (const l of r.logs) {
    if (getAddress(l.address) !== getAddress(escrow)) continue;
    try {
      const d = decodeEventLog({ abi: escrowAbi, data: l.data, topics: l.topics });
      if (d.eventName === "OrderPaid") return { orderId: d.args.orderId, requestId: d.args.requestId, txHash, block: r.blockNumber };
    } catch { /* another event */ }
  }
  throw new Error("no OrderPaid event in this transaction");
}

const send = async (pc: PublicClient, w: WalletClient, escrow: Address, functionName: "settle" | "refund", orderId: Hash) => {
  const { account, chain } = chainOf(w);
  const { request } = await pc.simulateContract({ address: escrow, abi: escrowAbi, functionName, args: [orderId], account, chain });
  const hash = await w.writeContract(request);
  const r = await pc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${functionName} reverted`);
  return hash;
};
export const settle = (pc: PublicClient, w: WalletClient, escrow: Address, orderId: Hash) => send(pc, w, escrow, "settle", orderId);
export const refund = (pc: PublicClient, w: WalletClient, escrow: Address, orderId: Hash) => send(pc, w, escrow, "refund", orderId);
export async function retry(pc: PublicClient, w: WalletClient, escrow: Address, orderId: Hash, body: string): Promise<Hash> {
  const { account, chain } = chainOf(w);
  const { request, result } = await pc.simulateContract({ address: escrow, abi: escrowAbi, functionName: "retry", args: [orderId, toHex(new TextEncoder().encode(body))], account, chain });
  const hash = await w.writeContract(request);
  const r = await pc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("retry reverted");
  return result;
}

/** The Swarm side of an order: whether the Intake has completed the request and, if so, its outcome and report URI. */
export async function swarmProgress(pc: PublicClient, requestId: Hash, fromBlock: bigint) {
  const [, , , completed] = await pc.readContract({ address: EXPECTED.INTAKE, abi: intake, functionName: "requests", args: [requestId] });
  if (!completed) return { completed: false as const };
  const logs = await pc.getLogs({ address: EXPECTED.INTAKE, event: intake[2], args: { requestId }, fromBlock, toBlock: "latest" });
  const l = logs[0];
  return { completed: true as const, status: l ? Number(l.args.status) : undefined, resultHash: l?.args.resultHash as Hash | undefined, uri: l?.args.uri, delivered: l?.args.delivered, block: l?.blockNumber };
}

/** What the customer sees. The internal allocation never appears in a phase. */
export type Phase = "unpaid" | "researching" | "report-ready" | "complete" | "failed" | "refund-available" | "refunded" | "retry-running";
export function phaseOf(o: EscrowOrder | null, nowSec = Math.floor(Date.now() / 1000)): Phase {
  if (!o || o.status === "None") return "unpaid";
  if (o.status === "Submitted") {
    if (o.escrow > 0n && BigInt(nowSec) > BigInt(o.submittedAt) + EXPECTED.RESULT_TIMEOUT) return "refund-available";
    return o.retried ? "retry-running" : "researching";
  }
  if (o.status === "Delivered") return "report-ready";
  if (o.status === "Settled") return "complete";
  if (o.status === "Failed") return o.escrow > 0n ? "failed" : "refund-available";
  return "refunded";
}
/** Seconds until a timeout refund opens for a running order, or 0. */
export const refundOpensIn = (o: EscrowOrder, nowSec = Math.floor(Date.now() / 1000)) => Math.max(0, o.submittedAt + Number(EXPECTED.RESULT_TIMEOUT) - nowSec + 1);

/** Lifetime totals straight from the contract (developer accounting). */
export async function accounting(pc: PublicClient, escrow: Address) {
  const names = ["totalPaid", "totalSwarmFunded", "totalBurned", "totalWallet1", "totalWallet2", "totalRefunded", "totalEscrowed"] as const;
  const vals = await Promise.all(names.map((functionName) => pc.readContract({ address: escrow, abi: escrowAbi, functionName }) as Promise<bigint>));
  const balance = await pc.readContract({ address: EXPECTED.IMD, abi: erc20, functionName: "balanceOf", args: [escrow] });
  const t = Object.fromEntries(names.map((n, i) => [n, vals[i]])) as Record<(typeof names)[number], bigint>;
  const reconciles = t.totalPaid === t.totalSwarmFunded + t.totalBurned + t.totalWallet1 + t.totalWallet2 + t.totalRefunded + t.totalEscrowed && balance >= t.totalEscrowed;
  return { ...t, balance, reconciles };
}

export type EscrowEvent = { name: string; orderId: Hash; block: bigint; tx: Hash; logIndex: number; args: Record<string, unknown> };
/** Every escrow event in a block range, decoded, in chain order. The indexer and the admin history use it. */
export async function escrowEvents(pc: PublicClient, escrow: Address, fromBlock: bigint, toBlock: bigint): Promise<EscrowEvent[]> {
  const logs = await pc.getLogs({ address: escrow, fromBlock, toBlock });
  const out: EscrowEvent[] = [];
  for (const l of logs) {
    try {
      const d = decodeEventLog({ abi: escrowAbi, data: l.data, topics: l.topics });
      const args = d.args as Record<string, unknown>;
      out.push({ name: d.eventName, orderId: (args.orderId ?? "0x") as Hash, block: l.blockNumber!, tx: l.transactionHash!, logIndex: l.logIndex!, args });
    } catch { /* not ours */ }
  }
  return out;
}

export type { Address, Hash, Hex };
