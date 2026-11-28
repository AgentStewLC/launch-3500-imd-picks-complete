/**
 * Optional full-refund reserve (contracts/src/ImdPicksRefundReserve.sol). Source only: nothing is deployed. When an
 * authorized deployment adds it, the indexer's keeper calls `topUp` for every refunded order the Swarm failed or never
 * answered, so the customer gets the full tier price back: half from the escrow and half (V9: 0.5, 0.75 or 1 IMD) from
 * the separately funded reserve.
 */
import { getAddress, parseAbi, type Address, type Hash, type PublicClient, type WalletClient } from "viem";
import { EXPECTED } from "./sdk.ts";

export const reserveAbi = parseAbi([
  "function IMD() view returns (address)",
  "function ESCROW() view returns (address)",
  "function MIN_TOP_UP() view returns (uint256)",
  "function MAX_TOP_UP() view returns (uint256)",
  "function topUpOf(bytes32 orderId) view returns (uint256)",
  "function coverage() view returns (uint256 tier1Orders, uint256 tier3Orders)",
  "function available() view returns (uint256)",
  "function toppedUp(bytes32) view returns (bool)",
  "function totalFunded() view returns (uint256)",
  "function totalToppedUp() view returns (uint256)",
  "function ordersToppedUp() view returns (uint256)",
  "function eligibility(bytes32 orderId) view returns (uint8 why, address payer)",
  "function fund(uint256 amount)",
  "function topUp(bytes32 orderId)",
  "event ReserveFunded(address indexed from, uint256 amount)",
  "event RefundToppedUp(bytes32 indexed orderId, address indexed payer, uint256 amount)",
]);
/** `Ineligible` in the contract: 0 eligible, 1 not refunded yet, 2 refused by the plane (never topped up), 3 done. */
export const INELIGIBLE = ["eligible", "not-refunded", "refused", "already-topped-up", "late-report", "grace-pending", "intake-completed"] as const;
/** V9: a top-up is the order's Swarm half: price / 2, between MIN_TOP_UP (tier 1) and MAX_TOP_UP (tier 3). */
export const MIN_TOP_UP = EXPECTED.MIN_SWARM_SHARE; // 0.5 IMD
export const MAX_TOP_UP = EXPECTED.PRICE_TIER_3 / 2n; // 1 IMD

/** Problems with a configured reserve address (empty when it is the expected contract for this escrow). */
export async function verifyReserve(pc: PublicClient, reserve: Address, escrow: Address): Promise<string[]> {
  const code = await pc.getCode({ address: reserve });
  if (!code || code === "0x") return ["no contract at the configured reserve address"];
  const bad: string[] = [];
  try {
    const [imd, esc, top] = await Promise.all([
      pc.readContract({ address: reserve, abi: reserveAbi, functionName: "IMD" }),
      pc.readContract({ address: reserve, abi: reserveAbi, functionName: "ESCROW" }),
      pc.readContract({ address: reserve, abi: reserveAbi, functionName: "MIN_TOP_UP" }),
    ]);
    const max = await pc.readContract({ address: reserve, abi: reserveAbi, functionName: "MAX_TOP_UP" });
    if (max !== MAX_TOP_UP) bad.push(`reserve MAX_TOP_UP is ${max}`);
    if (getAddress(imd) !== getAddress(EXPECTED.IMD)) bad.push(`reserve IMD is ${imd}`);
    if (getAddress(esc) !== getAddress(escrow)) bad.push(`reserve ESCROW is ${esc}, expected ${escrow}`);
    if (top !== MIN_TOP_UP) bad.push(`reserve MIN_TOP_UP is ${top}`);
  } catch { bad.push("reserve constants unreadable"); }
  return bad;
}

export async function reserveStatus(pc: PublicClient, reserve: Address, orderId: Hash) {
  const [[why], available, amount] = await Promise.all([
    pc.readContract({ address: reserve, abi: reserveAbi, functionName: "eligibility", args: [orderId] }),
    pc.readContract({ address: reserve, abi: reserveAbi, functionName: "available" }),
    pc.readContract({ address: reserve, abi: reserveAbi, functionName: "topUpOf", args: [orderId] }),
  ]);
  return { why: INELIGIBLE[Number(why)] ?? "not-refunded", available, amount, covered: available >= amount };
}

/** Permissionless: pays the order's payer the missing Swarm half of its tier price. Simulated first, so an ineligible call costs no gas. */
export async function topUp(pc: PublicClient, w: WalletClient, reserve: Address, orderId: Hash): Promise<Hash> {
  if (!w.account) throw new Error("wallet has no account");
  const { request } = await pc.simulateContract({ address: reserve, abi: reserveAbi, functionName: "topUp", args: [orderId], account: w.account, chain: w.chain });
  const hash = await w.writeContract(request);
  const r = await pc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("topUp reverted");
  return hash;
}
