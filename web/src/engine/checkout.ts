/**
 * V14 atomic checkout SDK (contracts/src/ImdPicksCheckout.sol). One customer transaction pays the tier price, buys the
 * genuine Swarm job through the IdentityMD Intake (job.open@job-1, 0.5 IMD) and pays the burn and both developer
 * rewards, or reverts and charges nothing. No verifier, keeper, Worker or owner is involved at any point.
 *
 * The contract is deployed (by anyone, once) through Arachnid's deterministic CREATE2 proxy, so its address is known
 * before deployment and compiled in here. The site opens payment only when the code at that address hashes to the
 * runtime hash of the committed source build: nothing else can ever be paid.
 */
import { decodeEventLog, getContractAddress, hexToString, keccak256, parseAbiItem, stringToHex, type Address, type Hash, type Hex, type PublicClient, type WalletClient } from "viem";
import { CHECKOUT_ARTIFACT, checkoutAbi } from "./checkout-artifact";
import { priceFor, splitOf } from "./pricing";

export { checkoutAbi };
export const CHECKOUT: Address = CHECKOUT_ARTIFACT.address as Address;
export const CREATE2_PROXY: Address = CHECKOUT_ARTIFACT.proxy as Address;
export const CHECKOUT_SALT: Hex = CHECKOUT_ARTIFACT.salt as Hex;
export const RUNTIME_HASH: Hash = CHECKOUT_ARTIFACT.runtimeHash as Hash;
export const SWARM_PRICE = 5n * 10n ** 17n;
export const MAX_EVENTS = 14;
export const MAX_BODY_BYTES = 16_384;

/** The CREATE2 address recomputed from the committed init code (tests assert it equals CHECKOUT). */
export const predictedAddress = (): Address =>
  getContractAddress({ opcode: "CREATE2", from: CREATE2_PROXY, salt: CHECKOUT_SALT, bytecode: CHECKOUT_ARTIFACT.initCode as Hex });
/** The one deployment transaction: to the proxy, data = salt ++ init code, no value. Anyone can send it. */
export const deploymentTx = () => ({ to: CREATE2_PROXY, data: (CHECKOUT_SALT + CHECKOUT_ARTIFACT.initCode.slice(2)) as Hex, value: 0n });

export type Live = "absent" | "verified" | "mismatch";
/** Classifies on-chain code: no code yet, exactly the committed build, or anything else (never paid). */
export const classifyCode = (code: Hex | undefined): Live => (!code || code === "0x" ? "absent" : keccak256(code) === RUNTIME_HASH ? "verified" : "mismatch");
export async function checkoutLive(pc: PublicClient): Promise<Live> {
  return classifyCode(await pc.getCode({ address: CHECKOUT }));
}

/** The selection's order id: the same selected events always give the same id, so the contract refuses a second charge. */
export const clientOrderIdOf = (selectionId: string): Hash => keccak256(stringToHex(`imd-picks:checkout:v14:${selectionId.toLowerCase()}`));

/**
 * V16.4 revision: the Intake the checkout buys from (pinned in the immutable contract) and the Swarm treasury its mutable
 * `payTo()` must name. The checkout pays the Intake, which forwards to payTo, so a changed payTo would redirect the
 * Swarm share: the site refuses approval and payment unless payTo is exactly the pinned treasury, read again right
 * before simulating and before submitting. Residual risk: payTo could still change between the last read and the
 * block that includes the payment; the deployed checkout is immutable and cannot check it on chain.
 */
export const INTAKE: Address = "0xa43e6F75ee006411F79Ac1C84120606C2330DE82";
export const SWARM_TREASURY: Address = "0x4e0fA57Bde726079356537E2F34d671E9F41ADbc";
const PAY_TO = [{ type: "function", name: "payTo", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "address" }] }] as const;
/** The Intake's payTo, or null when it cannot be read. */
export async function intakePayTo(pc: PublicClient): Promise<Address | null> {
  try { return (await pc.readContract({ address: INTAKE, abi: PAY_TO, functionName: "payTo" })) as Address; } catch { return null; }
}
/** Why the Swarm recipient refuses payment, or null when payTo is exactly the pinned treasury. */
export const recipientProblem = (payTo: Address | null): string | null =>
  !payTo ? "The Swarm payment recipient (Intake payTo) could not be read, so payment is closed. Nothing was charged."
    : payTo.toLowerCase() !== SWARM_TREASURY.toLowerCase() ? `The Intake now pays the Swarm share to ${payTo}, not the pinned Swarm treasury ${SWARM_TREASURY}, so payment is closed. Nothing was charged.`
    : null;
/** Throws the specific refusal unless the Intake still pays the pinned treasury (called right before approve and buy). */
export async function assertRecipient(pc: PublicClient) { const bad = recipientProblem(await intakePayTo(pc)); if (bad) throw new Error(bad); }

export type Quote = { price: bigint; intakePrice: bigint; balance: bigint; allowance: bigint; intakeOk: boolean; payTo: Address | null; recipientOk: boolean; recipientReason: string | null; enough: boolean; needsApproval: boolean; existing: Hash | null };
/**
 * Price, balance, allowance, the Intake's price and payTo, and any earlier order of this selection. V16.4 revision:
 * `legacyIds` are the pre-revision (start-time based) selection ids of the same fixtures, so an order paid before the
 * stable key was introduced is still found and never charged twice.
 */
export async function quote(pc: PublicClient, customer: Address, events: number, selectionId: string, legacyIds: string[] = [], opts: RecoverOpts = {}): Promise<Quote> {
  const n = Math.min(Math.max(events, 1), MAX_EVENTS);
  const ids = [selectionId, ...legacyIds.filter((x) => x && x !== selectionId)];
  const [[price, intakePrice, balance, allowance], payTo, ...found] = await Promise.all([
    pc.readContract({ address: CHECKOUT, abi: checkoutAbi, functionName: "quote", args: [customer, n] }) as Promise<readonly [bigint, bigint, bigint, bigint]>,
    intakePayTo(pc),
    ...ids.map((id) => pc.readContract({ address: CHECKOUT, abi: checkoutAbi, functionName: "requestOf", args: [customer, clientOrderIdOf(id)] }) as Promise<Hash>),
  ]);
  if (price !== priceFor(n)) throw new Error("The checkout contract's price does not match this site; nothing can be charged.");
  let existing = (found as Hash[]).find((x) => !/^0x0{64}$/.test(x)) ?? null;
  // V16.4 revision: a legacy order keyed by its old start time is invisible to requestOf once the provider moves the
  // fixture. Recover it from the wallet's own on-chain orders: read each earlier order's committed body and map it to
  // its stable fixture ids. A read failure throws, so checkout stays closed instead of risking a second charge.
  if (!existing && opts.idOfBody) existing = await recoverExisting(pc, customer, selectionId, opts.idOfBody, opts.cache);
  const recipientReason = recipientProblem(payTo as Address | null);
  return { price, intakePrice, balance, allowance, intakeOk: intakePrice > 0n && intakePrice <= SWARM_PRICE, payTo: payTo as Address | null, recipientOk: !recipientReason, recipientReason, enough: balance >= price, needsApproval: allowance < price, existing };
}

const ERC20 = [{ type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "v", type: "uint256" }], outputs: [{ name: "", type: "bool" }] }] as const;
const IMD: Address = "0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7";
const acct = (w: WalletClient) => { if (!w.account) throw new Error("Connect a wallet to pay"); return { account: w.account, chain: w.chain }; };

/** A submitted transaction keeps its hash even when confirmation or browser storage fails. */
export class CheckoutTransactionError extends Error {
  readonly tx: Hash;
  readonly status: "pending" | "reverted" | "unmatched";
  readonly phase: "payment" | "approval";
  constructor(tx: Hash, status: "pending" | "reverted" | "unmatched", phase: "payment" | "approval", message: string) {
    super(message);
    this.name = "CheckoutTransactionError";
    this.tx = tx; this.status = status; this.phase = phase;
  }
}

function submitted(tx: Hash, phase: "payment" | "approval", onSubmitted?: (tx: Hash) => void) {
  try { onSubmitted?.(tx); }
  catch {
    throw new CheckoutTransactionError(tx, "pending", phase, phase === "payment"
      ? "The payment was submitted, but its reference could not be saved. Keep this transaction hash and check My Research before trying again."
      : "The approval was submitted, but its reference could not be saved. Keep this transaction hash and check it before trying again.");
  }
}

async function confirmedReceipt(pc: PublicClient, tx: Hash, phase: "payment" | "approval") {
  let receipt;
  try { receipt = await pc.waitForTransactionReceipt({ hash: tx }); }
  catch {
    throw new CheckoutTransactionError(tx, "pending", phase, phase === "payment"
      ? "The payment was submitted, but confirmation is still unknown. Check this transaction or My Research before trying again."
      : "The approval was submitted, but confirmation is still unknown. Check this transaction before trying again.");
  }
  const actual = receipt.transactionHash ?? tx;
  // A mined revert is final; it must never be mistaken for a failed receipt read.
  if (receipt.status === "reverted") throw new CheckoutTransactionError(actual, "reverted", phase, phase === "payment"
    ? "The payment reverted. No IMD was paid and no research job was created. The Ethereum network fee was still charged."
    : "The approval reverted. No new IMD allowance was granted. The Ethereum network fee was still charged.");
  if (receipt.status !== "success") throw new CheckoutTransactionError(actual, "pending", phase, phase === "payment"
    ? "The payment was submitted, but confirmation is still unknown. Check this transaction or My Research before trying again."
    : "The approval was submitted, but confirmation is still unknown. Check this transaction before trying again.");
  return receipt;
}

const APPROVAL = parseAbiItem("event Approval(address indexed owner, address indexed spender, uint256 value)");
/** Reconciles one submitted approval, including a replacement, without asking the wallet to send again. */
export async function recoverApproval(pc: PublicClient, customer: Address, price: bigint, tx: Hash): Promise<Hash> {
  const r = await confirmedReceipt(pc, tx, "approval");
  const actual = r.transactionHash ?? tx;
  const approved = r.logs.some(l => {
    if (l.address.toLowerCase() !== IMD.toLowerCase()) return false;
    try {
      const d = decodeEventLog({ abi: [APPROVAL], data: l.data, topics: l.topics });
      return d.args.owner.toLowerCase() === customer.toLowerCase() && d.args.spender.toLowerCase() === CHECKOUT.toLowerCase() && d.args.value === price;
    } catch { return false; }
  });
  if (!approved) throw new CheckoutTransactionError(actual, "unmatched", "approval", "The transaction confirmed, but the expected IMD approval was not found. Check this transaction before trying again.");
  return actual;
}

/** Approves exactly the price for the checkout contract (never an unlimited allowance). */
export async function approveExact(pc: PublicClient, w: WalletClient, price: bigint, onSubmitted?: (tx: Hash) => void, beforeSubmit?: () => Promise<void>): Promise<Hash> {
  const account = acct(w);
  await assertRecipient(pc);
  await beforeSubmit?.();
  const hash = await w.writeContract({ ...account, address: IMD, abi: ERC20, functionName: "approve", args: [CHECKOUT, price] });
  submitted(hash, "approval", onSubmitted);
  return recoverApproval(pc, account.account.address, price, hash);
}

export type Bought = { requestId: Hash; tx: Hash; block: bigint; price: bigint };
export type BuyArgs = { selectionId: string; events: number; body: string };
function buyDetails(a: BuyArgs) {
  const body = stringToHex(a.body);
  if (!Number.isInteger(a.events) || a.events < 1 || a.events > MAX_EVENTS) throw new Error("Select 1 to 14 events.");
  if ((body.length - 2) / 2 > MAX_BODY_BYTES) throw new Error("This selection is too long for one Swarm job. Remove an event and try again.");
  const price = priceFor(a.events);
  const args = [clientOrderIdOf(a.selectionId), a.events, price, body] as const;
  return { body, price, args };
}

/** Reconciles the original submitted payment without any approval, simulation or new transaction. */
export async function recoverBuy(pc: PublicClient, customer: Address, a: BuyArgs, tx: Hash): Promise<Bought> {
  const { body, price, args } = buyDetails(a);
  const r = await confirmedReceipt(pc, tx, "payment");
  const actual = r.transactionHash ?? tx;
  // A successful replacement may be a cancellation or an entirely different order.
  const got = r.logs.map(l => purchasedIn([l])).find(p => p && p.customer.toLowerCase() === customer.toLowerCase()
    && p.clientOrderId.toLowerCase() === args[0].toLowerCase() && Number(p.events) === a.events && p.price === price
    && p.bodyHash.toLowerCase() === keccak256(body).toLowerCase());
  if (!got) throw new CheckoutTransactionError(actual, "unmatched", "payment", "The transaction confirmed, but it does not match this research order. Check this transaction and My Research before trying again.");
  return { requestId: got.requestId, tx: actual, block: r.blockNumber, price };
}

/** Simulates and estimates the same request, then submits one buy with explicit 20% gas headroom. */
export async function buy(pc: PublicClient, w: WalletClient, a: BuyArgs, onSubmitted?: (tx: Hash) => void, beforeSubmit?: () => Promise<void>): Promise<Bought> {
  const { args } = buyDetails(a);
  const account = acct(w);
  // Recipient re-read immediately before simulating, and again right before the wallet is asked to sign.
  await assertRecipient(pc);
  const { request } = await pc.simulateContract({ ...account, address: CHECKOUT, abi: checkoutAbi, functionName: "buy", args });
  const [estimate, block] = await Promise.all([pc.estimateContractGas(request), pc.getBlock({ blockTag: "latest" })]);
  if (typeof estimate !== "bigint" || estimate <= 0n) throw new Error("Ethereum could not provide a valid gas estimate. Nothing was submitted. Try again when the network responds.");
  if (typeof block.gasLimit !== "bigint" || block.gasLimit <= 0n) throw new Error("Ethereum could not confirm the current block gas limit. Nothing was submitted. Try again when the network responds.");
  const gas = (estimate * 120n + 99n) / 100n;
  if (gas > block.gasLimit) throw new Error("The estimated gas exceeds Ethereum's current block limit. Nothing was submitted. Try again later.");
  await assertRecipient(pc);
  await beforeSubmit?.();
  const tx = await w.writeContract({ ...request, gas });
  submitted(tx, "payment", onSubmitted);
  return recoverBuy(pc, account.account.address, a, tx);
}

type RawLog = { address: Address; topics: readonly Hex[] | Hex[]; data: Hex };
/** The Purchased event of a receipt, from the checkout contract only. */
export function purchasedIn(logs: readonly RawLog[]) {
  for (const l of logs) {
    if (l.address.toLowerCase() !== CHECKOUT.toLowerCase()) continue;
    try {
      const d = decodeEventLog({ abi: checkoutAbi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
      if (d.eventName === "Purchased") return d.args as unknown as { requestId: Hash; customer: Address; clientOrderId: Hash; events: number; price: bigint; swarm: bigint; burn: bigint; wallet1: bigint; wallet2: bigint; bodyHash: Hash };
    } catch { /* another event */ }
  }
  return null;
}

export type CheckoutOrder = { requestId: Hash; customer: Address; events: number; paidAt: number; price: bigint; clientOrderId: Hash; bodyHash: Hash };
/** Every order of a wallet, read from contract storage (no log ranges), newest first: recovery on any device. */
export async function ordersOf(pc: PublicClient, customer: Address): Promise<CheckoutOrder[]> {
  const n = Number(await pc.readContract({ address: CHECKOUT, abi: checkoutAbi, functionName: "orderCount", args: [customer] }));
  const ids: Hash[] = [];
  for (let i = 0; i < n; i += 50) ids.push(...((await pc.readContract({ address: CHECKOUT, abi: checkoutAbi, functionName: "orderIdsOf", args: [customer, BigInt(i), 50n] })) as Hash[]));
  const rows = await Promise.all(ids.map(async (requestId) => {
    const [c, events, paidAt, price, clientOrderId, bodyHash] = (await pc.readContract({ address: CHECKOUT, abi: checkoutAbi, functionName: "orders", args: [requestId] })) as readonly [Address, number, number, bigint, Hash, Hash];
    return { requestId, customer: c, events: Number(events), paidAt: Number(paidAt), price, clientOrderId, bodyHash };
  }));
  return rows.reverse();
}

/** Maps a job body to its stable selection id (orders.selectionIdOfBody), kept out of this module to avoid a cycle. */
export type RecoverOpts = { idOfBody?: (body: string) => string | null; cache?: Map<string, string | null> };
const REQUESTED = parseAbiItem("event Requested(bytes32 indexed requestId, address indexed payer, bytes32 indexed action, bytes body, address callbackTarget, bytes4 callbackSelector, address asset, uint256 amount)");
/** requestId → stable selection id of its body (null = body unreadable as a selection). Bodies are immutable on chain. */
const RECOVERED = new Map<string, string | null>();
/**
 * The committed job body of one checkout order: the Intake's Requested log in the payment's block, accepted only when
 * keccak256(body) equals the order's on-chain bodyHash (so a forged or different log can never map an order).
 */
export async function orderBody(pc: PublicClient, o: Pick<CheckoutOrder, "requestId" | "paidAt" | "bodyHash">): Promise<string | null> {
  const block = await purchaseBlock(pc, o.requestId, o.paidAt);
  if (block === null) throw new Error("An earlier order's payment block could not be read, so checkout stays closed. Nothing was charged.");
  const logs = (await pc.getLogs({ address: INTAKE, event: REQUESTED, args: { requestId: o.requestId }, fromBlock: block, toBlock: block })) as unknown as { args: { body?: Hex } }[];
  const body = logs.map((l) => l.args.body).find((b): b is Hex => !!b && keccak256(b).toLowerCase() === o.bodyHash.toLowerCase());
  if (!body) throw new Error("An earlier order's committed request could not be verified, so checkout stays closed. Nothing was charged.");
  try { return hexToString(body); } catch { return null; }
}
/**
 * The earlier order of this wallet whose committed body has the same stable selection id (same fixtures, same explicit
 * attempt and follow-up), whatever start time it was keyed with. Only orders whose clientOrderId is not the current
 * stable key are read; results are cached per request id. An intentional fresh order (attempt ≥ 2) has its own id.
 */
export async function recoverExisting(pc: PublicClient, customer: Address, selectionId: string, idOfBody: (body: string) => string | null, cache: Map<string, string | null> = RECOVERED): Promise<Hash | null> {
  const stable = clientOrderIdOf(selectionId).toLowerCase();
  const orders = await ordersOf(pc, customer);
  for (const o of orders) {
    if (o.clientOrderId.toLowerCase() === stable) return o.requestId;
    const k = o.requestId.toLowerCase();
    if (!cache.has(k)) { const body = await orderBody(pc, o); cache.set(k, body === null ? null : (idOfBody(body)?.toLowerCase() ?? null)); }
    if (cache.get(k) === selectionId.toLowerCase()) return o.requestId;
  }
  return null;
}

/** The block of an order's payment (= the Intake's Requested log), found from its timestamp with one narrow log read. */
export async function purchaseBlock(pc: PublicClient, requestId: Hash, paidAt: number): Promise<bigint | null> {
  return (await purchaseOf(pc, requestId, paidAt))?.block ?? null;
}
/** V16.7: the block and transaction of an order's payment (its Purchased log), for the Intake API's per-transaction lookup. */
export async function purchaseOf(pc: PublicClient, requestId: Hash, paidAt: number): Promise<{ block: bigint; tx: Hash } | null> {
  const head = await pc.getBlock();
  const back = BigInt(Math.max(0, Math.floor((Number(head.timestamp) - paidAt) / 12)));
  const lo = head.number - back - 64n, hi = head.number - (back * 9n) / 10n + 64n;
  const ev = checkoutAbi.find((x) => x.type === "event" && x.name === "Purchased")!;
  for (let f = lo; f <= (hi > head.number ? head.number : hi); f += 5_000n) {
    const to = f + 4_999n > head.number ? head.number : f + 4_999n;
    const logs = (await pc.getLogs({ address: CHECKOUT, event: ev as never, args: { requestId } as never, fromBlock: f, toBlock: to })) as unknown as { blockNumber: bigint; transactionHash: Hash }[];
    if (logs[0]) return { block: logs[0].blockNumber, tx: logs[0].transactionHash };
  }
  return null;
}

/** The split the contract pays for an event count (mirror of ImdPicksCheckout.splitOf). */
export const shares = (events: number) => { const p = priceFor(events); const s = splitOf(p); return { price: p, swarm: s.swarm, burn: s.burn, wallet1: s.wallet1, wallet2: s.wallet2 }; };
