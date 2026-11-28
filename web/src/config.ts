import { createPublicClient, fallback, http, parseAbi, stringToHex, type Address } from "viem";
import { mainnet } from "viem/chains";

/** Site metadata, the same values index.html carries. */
export const SITE_NAME = "IMD PICKS";

/** The one IMD token. Every payment, balance, approval, burn and swap uses this address and no other. */
export const IMD: Address = "0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7";
export const IMD_DECIMALS = 18; // verified on-chain: decimals() = 18, symbol() = "IMD", name() = "Identity.md"
export const CHAIN = mainnet; // Ethereum Mainnet, chain id 1
export const CHAIN_ID = 1;

/** Developer wallet: receives 0.25 IMD per slip. */
export const DEVELOPER: Address = "0x83027AD9d0D5374335086c539dADD1db983441B0";

/**
 * Burn sink. The IMD token (OpenZeppelin v5 ERC-20 / LayerZero OFT) has no burn() or burnFrom(),
 * and transfer(address(0)) reverts with ERC20InvalidReceiver, so the only permanent burn available
 * to a holder is a transfer to the dead address, which no key controls. The site shows its live
 * balance as the public burn ledger.
 */
export const BURN: Address = "0x000000000000000000000000000000000000dEaD";

/**
 * IdentityMD Intake v2 on Ethereum (verified on Sourcify). `request()` buys one Swarm job in one
 * transaction: it pulls the price in IMD, forwards it whole to the Swarm treasury, and emits the job
 * body in `Requested`. The Swarm's writer later calls `complete()`, emitting `Completed`.
 */
export const INTAKE: Address = "0xa43e6f75ee006411f79ac1c84120606c2330de82";
/** The Intake's deployment block, found by bisecting eth_getCode on an archive node (no code at 26,164,896). No Requested log can be older. */
export const INTAKE_DEPLOY_BLOCK = 26_164_897n;
/** action + "@" + version, right-padded to bytes32, as Intake.request expects. */
export const JOB_ACTION = stringToHex("job.open@job-1", { size: 32 });

export const UNIT = 10n ** 18n;
export const PRICE = UNIT; // 1 IMD per slip
export const SWARM_SHARE = UNIT / 2n; // 0.50 IMD
export const DEV_SHARE = UNIT / 4n; // 0.25 IMD
export const BURN_SHARE = UNIT / 4n; // 0.25 IMD
export const MAX_GAMES = 14;
/**
 * Release gate for paid research. It stays false until 1-, 5- and 14-event runs are recorded in README.md
 * ("Release gate") through confirmed payment, Swarm delivery, report retrieval, recovery after a wallet reconnect,
 * and the defined failure and refund paths. The live token and Intake price checks are separate prerequisites:
 * passing them alone never opens payment.
 */
export const PAID_RESEARCH_OPEN = false;

/** Public, keyless, CORS-open RPCs. publicnode serves recent logs only; tenderly and mevblocker serve older ranges (checked 2026-11-28). */
export const RPCS = ["https://ethereum-rpc.publicnode.com", "https://gateway.tenderly.co/public/mainnet", "https://rpc.mevblocker.io", "https://eth.llamarpc.com", "https://cloudflare-eth.com"];
export const publicClient = createPublicClient({ chain: CHAIN, transport: fallback(RPCS.map((u) => http(u))) });

export const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

export const intakeAbi = parseAbi([
  "function priceOf(bytes32 action, address asset) view returns (uint256)",
  "function payTo() view returns (address)",
  "function requests(bytes32 requestId) view returns (address payer, address callbackTarget, bytes4 callbackSelector, bool completed)",
  "function request(bytes32 action, bytes body, (address target, bytes4 selector) callback, address asset, uint256 amount) payable returns (bytes32 requestId)",
  "event Requested(bytes32 indexed requestId, address indexed payer, bytes32 indexed action, bytes body, address callbackTarget, bytes4 callbackSelector, address asset, uint256 amount)",
  "event Completed(bytes32 indexed requestId, uint8 status, bytes32 resultHash, string uri, bool delivered)",
]);

/** Swap tokens. ETH is the aggregator's native placeholder; IMD is the exact address above. */
export type SwapToken = { symbol: string; address: Address; decimals: number; native?: boolean };
export const NATIVE: Address = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
export const TOKENS: SwapToken[] = [
  { symbol: "ETH", address: NATIVE, decimals: 18, native: true },
  { symbol: "IMD", address: IMD, decimals: 18 },
  { symbol: "USDC", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
  { symbol: "USDT", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
  { symbol: "WETH", address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", decimals: 18 },
];
/** KyberSwap Aggregator: keyless, browser-callable, routes IMD through its Uniswap v4 pools. No fee is set. */
export const KYBER_API = "https://aggregator-api.kyberswap.com/ethereum/api/v1";
export const KYBER_ROUTER: Address = "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5";

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const etherscan = (kind: "tx" | "address" | "token", v: string) => `https://etherscan.io/${kind}/${v}`;
export const errText = (e: unknown) => {
  const m = (e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as Error)?.message ?? String(e);
  return /reject|denied|4001/i.test(m) ? "Request declined in the wallet." : m.split("\n")[0].slice(0, 180);
};
