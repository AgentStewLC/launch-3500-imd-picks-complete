import type { Address } from "viem";

const API = "https://1click.chaindefuser.com/v0";
import { networks, type EthOrigin } from "../networks";
const SOL = "nep141:sol.omft.near";
const ETH = "nep141:eth.omft.near";
const base58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const positive = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{0,23}$/.test(v);
const unavailable = () => new Error("No SOL quote is available for this amount. Choose another payment method or try again later.");
export type SolQuote = {
  customer: Address; sender: string; deposit: string; lamports: string; eth: string;
  deadline: number; seconds: number; maxSwapWei: string; amountIMD: string; gasWei: string;
};
export type SolTransfer = SolQuote & { selection: string; signature: string; lastBlock: number; created: number };
export const transferKey = (wallet: string, selection: string) => "imd:sol:v1:" + wallet.toLowerCase() + ":" + selection;

export async function solQuote(customer: Address, sender: string, eth: bigint, maxSwap: bigint, imd: bigint, gas: bigint, cutoff: number): Promise<SolQuote> {
  const {amountIn, ...quote} = await nativeQuote(customer, sender, eth, maxSwap, imd, gas, cutoff);
  return {...quote, lamports: amountIn};
}

export async function nativeQuote(customer: Address, sender: string, eth: bigint, maxSwap: bigint, imd: bigint, gas: bigint, cutoff: number, origin?: EthOrigin) {
  const deadline = Math.min(Date.now() + 4 * 60_000, cutoff);
  const addressOK = origin ? (s: string) => /^0x[0-9a-f]{40}$/i.test(s) && !/^0x0{40}$/i.test(s) : (s: string) => base58.test(s);
  const fail = origin ? () => new Error("The bridge could not verify a quote on this network.") : unavailable;
  if (!addressOK(sender) || eth <= 0n || deadline - Date.now() < 60_000) throw fail();
  const request = { dry: false, swapType: "EXACT_OUTPUT", slippageTolerance: 50, originAsset: origin ? networks[origin].asset : SOL, depositType: "ORIGIN_CHAIN",
    destinationAsset: ETH, amount: String(eth), refundTo: sender, refundType: "ORIGIN_CHAIN", recipient: customer,
    recipientType: "DESTINATION_CHAIN", deadline: new Date(deadline).toISOString() };
  const response = await fetch(API + "/quote", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request), signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw fail();
  const { quote: q, quoteRequest: echo } = await response.json();
  if (!q || typeof q.depositAddress !== "string" || !addressOK(q.depositAddress) || (origin ? q.depositAddress.toLowerCase() === sender.toLowerCase() : q.depositAddress === sender) || q.depositMemo ||
      !positive(q.amountIn) || !positive(q.minAmountOut) || BigInt(q.minAmountOut) < eth || !Number.isFinite(q.timeEstimate) || q.timeEstimate <= 0 ||
      !echo || Object.entries(request).some(([k,v]) => (k === "recipient" || (origin && k === "refundTo")) ? String(echo[k]).toLowerCase() !== String(v).toLowerCase() : echo[k] !== v)) throw fail();
  const validity = Math.min(deadline, Date.parse(q.deadline), Date.now() + 100_000);
  if (!Number.isFinite(validity) || validity < Date.now() + 15_000 || Date.now() + (q.timeEstimate + 90) * 1000 >= cutoff)
    throw new Error(origin ? "There is too little time for this transfer before the selection closes." : "There is too little time to bridge SOL before this selection closes.");
  return { customer, sender, deposit: q.depositAddress as string, amountIn: q.amountIn as string, eth: String(eth),
    deadline: validity, seconds: q.timeEstimate, maxSwapWei: String(maxSwap), amountIMD: String(imd), gasWei: String(gas) };
}

export function readTransfer(wallet: string, selection: string): SolTransfer | null {
  const raw = localStorage.getItem(transferKey(wallet, selection));
  if (!raw) return null;
  const r = JSON.parse(raw) as SolTransfer;
  if (r.customer?.toLowerCase() !== wallet.toLowerCase() || r.selection !== selection || !base58.test(r.deposit) ||
      !positive(r.lamports) || !positive(r.eth) || !positive(r.maxSwapWei) || !positive(r.amountIMD) ||
      !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(r.signature)) throw new Error("Your saved SOL transfer needs verification.");
  return r;
}

export function walletTransfers(wallet: string): SolTransfer[] {
  const prefix = transferKey(wallet, "");
  return Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => {
    try { return readTransfer(wallet, key.slice(prefix.length)); } catch { return null; }
  }).filter((r): r is SolTransfer => !!r).sort((a,b) => b.created - a.created);
}

export async function transferStatus(r: Pick<SolQuote, "deposit" | "customer" | "sender" | "eth">, origin?: EthOrigin): Promise<string> {
  const response = await fetch(API + "/status?depositAddress=" + encodeURIComponent(r.deposit), { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw Error("Bridge status is temporarily unavailable.");
  const data = await response.json();
  const req = data.quoteResponse?.quoteRequest;
  if (data.quoteResponse?.quote?.depositAddress !== r.deposit || req?.recipient?.toLowerCase() !== r.customer.toLowerCase() ||
      (origin ? req.refundTo?.toLowerCase() !== r.sender.toLowerCase() : req.refundTo !== r.sender) || req.originAsset !== (origin ? networks[origin].asset : SOL) || req.destinationAsset !== ETH || req.amount !== r.eth) throw unavailable();
  return String(data.status);
}

export function gasBudget(maxFeePerGas: bigint, bodyBytes: number): bigint {
  // Reserve for three independently signed Ethereum transactions (swap, approval, order) including job calldata.
  if (maxFeePerGas <= 0n || !Number.isSafeInteger(bodyBytes) || bodyBytes <= 0 || bodyBytes > 16384) throw unavailable();
  return maxFeePerGas * (950_000n + BigInt(bodyBytes) * 20n);
}
