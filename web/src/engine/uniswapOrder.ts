import { encodeAbiParameters, encodeFunctionData, parseAbi, parseAbiParameters, stringToHex, zeroAddress, type Address, type Hex, type PublicClient } from "viem";
import { IMD, TOKENS, erc20Abi } from "../config";
import { CHECKOUT, checkoutAbi, clientOrderIdOf } from "./checkout";
import { priceFor } from "./pricing";

// Ethereum mainnet's Uniswap v4 Quoter and Universal Router 2.0.
const QUOTER: Address = "0x99bd42b2b22e531f283b7f8a86dff631eb16a9d1";
const ROUTER: Address = "0x66a9893cc07d91d95644aedd05d03f95e1dba8af";
const pathType = "(address intermediateCurrency,uint24 fee,int24 tickSpacing,address hooks,bytes hookData)[]";
const quoteAbi = parseAbi(["function quoteExactOutput((address exactCurrency,(address intermediateCurrency,uint24 fee,int24 tickSpacing,address hooks,bytes hookData)[] path,uint128 exactAmount) params) returns (uint256 amountIn,uint256 gasEstimate)"]);
const routerAbi = parseAbi(["function execute(bytes commands,bytes[] inputs,uint256 deadline) payable"]);
const swapParams = parseAbiParameters(`(address currencyOut,${pathType} path,uint128 amountOut,uint128 amountInMaximum)`);
const settleParams = parseAbiParameters("address,uint256,bool");
const takeParams = parseAbiParameters("address,uint256");
const sweepParams = parseAbiParameters("address,address,uint256");
const actionsParams = parseAbiParameters("bytes,bytes[]");

function hop(intermediateCurrency: Address, fee: number, tickSpacing: number) {
  return { intermediateCurrency, fee, tickSpacing, hooks: zeroAddress, hookData: "0x" as Hex };
}

export type DirectQuote = {
  symbol: string; input: Address; decimals: number; amountIn: bigint; maxInput: bigint;
  amountOut: bigint; path: ReturnType<typeof hop>[]; expires: bigint;
};

export async function directQuote(pc: PublicClient, symbol: string, amountOut: bigint): Promise<DirectQuote> {
  const token = TOKENS.find(t => t.symbol === symbol && ["ETH", "USDC", "USDT"].includes(t.symbol));
  if (!token || amountOut <= 0n || amountOut > priceFor(14)) throw new Error("Invalid conversion amount.");
  const input = token.native ? zeroAddress : token.address;
  // Native ETH / IMD pool 0xb07d…bfb3 has no hook. Get the best live input amount among these hook-free routes.
  const imdHop = hop(zeroAddress, 10000, 200);
  const paths = token.native ? [[imdHop]] : [[100, 1], [500, 10], [3000, 60]].map(([fee, spacing]) => [hop(input, fee, spacing), imdHop]);
  const block = await pc.getBlock();
  const results = await Promise.allSettled(paths.map(async path => {
    const { result: [amountIn] } = await pc.simulateContract({
      address: QUOTER, abi: quoteAbi, functionName: "quoteExactOutput", blockNumber: block.number,
      args: [{ exactCurrency: IMD, path, exactAmount: amountOut }],
    });
    return { path, amountIn };
  }));
  let best: { path: typeof imdHop[]; amountIn: bigint } | undefined;
  for (const r of results) {
    if (r.status === "fulfilled" && r.value.amountIn > 0n && (!best || r.value.amountIn < best.amountIn)) best = r.value;
  }
  if (!best) throw new Error("Uniswap could not quote this conversion.");
  return { ...best, symbol, decimals: token.decimals, input, amountOut, maxInput: (best.amountIn * 1005n + 999n) / 1000n, expires: block.timestamp + 120n };
}

type Call = { to: Address; data: Hex; value?: bigint };

export async function directCheckoutAvailable(): Promise<boolean> {
  try {
    const response = await fetch("/api/checkout/direct-uniswap", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    return response.ok && response.headers.get("content-type")?.includes("application/json") === true
      && (await response.json()).available === true;
  } catch { return false; }
}


// In a regular wallet the router pulls only the quoted debit, during the swap itself.
export const PERMIT2: Address = "0x000000000022d473030f116ddee9f6b43ac78ba3";
const permitAbi = parseAbi(["function allowance(address owner,address token,address spender) view returns(uint160 amount,uint48 expiration,uint48 nonce)",
  "function approve(address token,address spender,uint160 amount,uint48 expiration)"]);
const tokenApproval = parseAbi(["function approve(address spender,uint256 amount)"]);

// USDT does not return a bool and requires resetting an existing nonzero allowance before increasing it.
export async function walletSwapApprovals(pc: PublicClient, customer: Address, q: DirectQuote): Promise<Call[]> {
  if (q.input === zeroAddress) return [];
  const [allowance, permit] = await Promise.all([
    pc.readContract({ address: q.input, abi: erc20Abi, functionName: "allowance", args: [customer, PERMIT2] }),
    pc.readContract({ address: PERMIT2, abi: permitAbi, functionName: "allowance", args: [customer, q.input, ROUTER] }),
  ]);
  const result: Call[] = [];
  const approve = (amount: bigint) => ({ to: q.input, data: encodeFunctionData({ abi: tokenApproval, functionName: "approve", args: [PERMIT2, amount] }) });
  if (allowance < q.maxInput) {
    if (q.symbol === "USDT" && allowance > 0n) result.push(approve(0n));
    result.push(approve(q.maxInput));
  }
  if (permit[0] < q.maxInput || BigInt(permit[1]) < q.expires) {
    result.push({ to: PERMIT2, data: encodeFunctionData({ abi: permitAbi, functionName: "approve", args: [q.input, ROUTER, q.maxInput, Number(q.expires)] }) });
  }
  return result;
}

export function walletSwapCall(q: DirectQuote, customer: Address, prefunded = false): Call {
  const pullFromWallet = !prefunded && q.input !== zeroAddress;
  const exactOutput = encodeAbiParameters(swapParams, [{ currencyOut: IMD, path: q.path, amountOut: q.amountOut, amountInMaximum: q.maxInput }]);
  const actions = encodeAbiParameters(actionsParams, ["0x090b0f", [exactOutput,
    encodeAbiParameters(settleParams, [q.input, 0n, pullFromWallet]), encodeAbiParameters(takeParams, [IMD, q.amountOut])]]);
  const refund = encodeAbiParameters(sweepParams, [q.input, customer, 0n]);
  return { to: ROUTER, value: q.input === zeroAddress ? q.maxInput : 0n,
    data: encodeFunctionData({ abi: routerAbi, functionName: "execute", args: [pullFromWallet ? "0x10" : "0x1004", pullFromWallet ? [actions] : [actions, refund], q.expires] }) };
}

/** The ERC-20 transfer to the router is safe only inside a wallet-enforced all-or-nothing batch. */
export function directOrderCalls(q: DirectQuote, customer: Address, order: { selectionId: string; events: number; body: string }) {
  const price = priceFor(order.events);
  const calls: Call[] = [];
  if (q.input !== zeroAddress) {
    calls.push({ to: q.input, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [ROUTER, q.maxInput] }) });
  }
  calls.push(walletSwapCall(q, customer, true));
  calls.push({ to: IMD, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [CHECKOUT, price] }) });
  calls.push({ to: CHECKOUT, data: encodeFunctionData({ abi: checkoutAbi, functionName: "buy",
    args: [clientOrderIdOf(order.selectionId), order.events, price, stringToHex(order.body)] }) });
  return calls;
}
