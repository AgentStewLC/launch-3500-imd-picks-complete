import { Connection, PublicKey, SystemProgram, Transaction, type BlockhashWithExpiryBlockHeight } from "@solana/web3.js";
import bs58 from "bs58";
import type { SolQuote, SolTransfer } from "./engine/solanaBridge";

type Phantom = { publicKey?: PublicKey; connect: () => Promise<{ publicKey: PublicKey }>; signTransaction(tx: Transaction): Promise<Transaction> };
export const phantomSol = () => (window as Window & { phantom?: { solana?: Phantom } }).phantom?.solana;
const urls = ["https://solana-rpc.publicnode.com", "https://solana-mainnet.gateway.tatum.io"];
async function rpc<T>(fn: (c: Connection) => Promise<T>): Promise<T> {
  let error: unknown;
  for (const url of urls) {
    try {
      return await fn(new Connection(url, { commitment: "confirmed", disableRetryOnRateLimit: true,
        fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) }));
    } catch (e) { error = e; }
  }
  throw error;
}

function transfer(q: SolQuote, block: BlockhashWithExpiryBlockHeight) {
  const from = new PublicKey(q.sender);
  return new Transaction({ feePayer: from, ...block }).add(SystemProgram.transfer({
    fromPubkey: from, toPubkey: new PublicKey(q.deposit), lamports: BigInt(q.lamports)
  }));
}
export async function prepareSol(q: SolQuote) {
  const block = await rpc(c => c.getLatestBlockhash());
  const tx = transfer(q, block);
  const [fee, balance] = await Promise.all([rpc(c => c.getFeeForMessage(tx.compileMessage())), rpc(c => c.getBalance(tx.feePayer!))]);
  if (fee.value == null || !Number.isSafeInteger(fee.value) || fee.value < 0) throw new Error("The Solana network fee is unavailable.");
  return { tx, fee: BigInt(fee.value), balance: BigInt(balance), lastBlock: block.lastValidBlockHeight };
}
export async function signDeposit(q: SolQuote, feeCap: bigint, valid: () => boolean) {
  const wallet = phantomSol();
  const { tx, fee, balance, lastBlock } = await prepareSol(q);
  const check = () => {
    if (!wallet || wallet.publicKey?.toString() !== q.sender || !valid() || Date.now() >= q.deadline)
      throw new Error("Your order or quote changed. Refresh the quote and review it again.");
  };
  check();
  if (balance < BigInt(q.lamports) + fee) throw new Error("Insufficient SOL for this transfer and its network fee.");
  if (fee > feeCap) throw new Error("Your order or quote changed. Refresh the quote and review it again.");
  const message = tx.serializeMessage();
  const signed = await wallet!.signTransaction(tx);
  check();
  if (!signed.signature || !signed.serializeMessage().equals(message) || !signed.verifySignatures()) throw Error("Invalid wallet signature.");
  return { raw: signed.serialize(), signature: bs58.encode(signed.signature), lastBlock };
}
export async function broadcast(raw: Uint8Array) {
  return rpc(c => c.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 3 }));
}
export async function definitivelyFailed(r: SolTransfer) {
  // Two independent finalized views are required before an apparently missing deposit can be retried.
  const results = await Promise.all(urls.map(async url => {
    const c = new Connection(url, { commitment: "finalized", fetch: (i,o) => fetch(i, { ...o, signal: AbortSignal.timeout(8000) }) });
    const height = await c.getBlockHeight("finalized");
    const status = (await c.getSignatureStatuses([r.signature], { searchTransactionHistory: true })).value[0];
    return status ? status.confirmationStatus === "finalized" && !!status.err : height > r.lastBlock + 40;
  }));
  return results.every(Boolean);
}
