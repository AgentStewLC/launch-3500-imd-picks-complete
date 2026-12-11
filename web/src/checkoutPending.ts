import type { Address, Hash } from "viem";
import type { BuyArgs } from "./engine/checkout";

export type CheckoutScope = { chainId: 1; customer: Address; selectionId: string };
export type PendingCheckout = CheckoutScope & {
  version: 1; tx: Hash; phase: "payment" | "approval"; args: BuyArgs;
};
type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export const STORAGE_UNAVAILABLE = "This browser cannot save a pending payment. Enable site storage before paying.";
export const INVALID_PENDING = "Saved transaction data could not be read. Check My Research or the transaction in your wallet before trying again.";
export const CHECKOUT_BUSY = "Another checkout action is already running for this wallet and selection. Check its transaction status before trying again.";

const isHash = (value: unknown): value is Hash => typeof value === "string" && /^0x[0-9a-f]{64}$/i.test(value);
const validScope = (scope: CheckoutScope) => scope && scope.chainId === 1 && typeof scope.customer === "string"
  && /^0x[0-9a-f]{40}$/i.test(scope.customer) && typeof scope.selectionId === "string" && !!scope.selectionId.trim();
export function pendingCheckoutKey(scope: CheckoutScope) {
  if (!validScope(scope)) throw new Error(INVALID_PENDING);
  return `imd:checkout-pending:1:${scope.customer.toLowerCase()}:${encodeURIComponent(scope.selectionId.toLowerCase())}`;
}
export function parsePendingCheckout(value: unknown, scope: CheckoutScope): PendingCheckout | null {
  if (!validScope(scope) || !value || typeof value !== "object") return null;
  const p = value as Partial<PendingCheckout>;
  if (p.version !== 1 || p.chainId !== 1 || typeof p.customer !== "string" || p.customer.toLowerCase() !== scope.customer.toLowerCase()
    || typeof p.selectionId !== "string" || p.selectionId.toLowerCase() !== scope.selectionId.toLowerCase() || !isHash(p.tx)
    || (p.phase !== "payment" && p.phase !== "approval") || !p.args || typeof p.args.body !== "string"
    || !p.args.body || new TextEncoder().encode(p.args.body).length > 16_384 || !Number.isInteger(p.args.events) || p.args.events < 1 || p.args.events > 14
    || typeof p.args.selectionId !== "string" || p.args.selectionId.toLowerCase() !== scope.selectionId.toLowerCase()) return null;
  return { version: 1, chainId: 1, customer: scope.customer, selectionId: scope.selectionId, tx: p.tx, phase: p.phase,
    args: { selectionId: p.args.selectionId, events: p.args.events, body: p.args.body } };
}
function decodeStored(raw: string | null, scope: CheckoutScope): PendingCheckout | null {
  if (raw === null) return null;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error(INVALID_PENDING); }
  const pending = parsePendingCheckout(value, scope);
  if (!pending) throw new Error(INVALID_PENDING);
  return pending;
}

/** Broadcast hashes survive reloads; a storage failure after broadcast retains an in-memory recovery record. */
export class PendingCheckoutStore {
  private memory = new Map<string, { pending: PendingCheckout; persistent: boolean }>();
  constructor(private storage: () => StorageLike = () => localStorage) {}
  load(scope: CheckoutScope): PendingCheckout | null {
    const key = pendingCheckoutKey(scope), cached = this.memory.get(key);
    if (cached && !cached.persistent) return cached.pending;
    let raw: string | null;
    try { raw = this.storage().getItem(key); } catch {
      if (cached) return cached.pending;
      throw new Error(STORAGE_UNAVAILABLE);
    }
    const pending = decodeStored(raw, scope);
    if (!pending) { this.memory.delete(key); return null; }
    this.memory.set(key, { pending, persistent: true });
    return pending;
  }
  prepare(scope: CheckoutScope) {
    const probe = pendingCheckoutKey(scope) + ":storage-check";
    try { const storage = this.storage(); storage.setItem(probe, "1"); storage.removeItem(probe); }
    catch { throw new Error(STORAGE_UNAVAILABLE); }
  }
  remember(pending: PendingCheckout): boolean {
    const safe = parsePendingCheckout(pending, pending);
    if (!safe) throw new Error(INVALID_PENDING);
    const key = pendingCheckoutKey(safe);
    this.memory.set(key, { pending: safe, persistent: false });
    try {
      this.storage().setItem(key, JSON.stringify(safe));
      this.memory.set(key, { pending: safe, persistent: true });
      return true;
    } catch { return false; }
  }
  replace(pending: PendingCheckout, expectedTx: Hash): boolean | null {
    const current = this.load(pending);
    if (!current || current.tx.toLowerCase() !== expectedTx.toLowerCase()) return null;
    const safe = parsePendingCheckout(pending, pending);
    if (!safe) throw new Error(INVALID_PENDING);
    const key = pendingCheckoutKey(safe);
    let raw: string | null;
    try { raw = this.storage().getItem(key); }
    catch { this.memory.set(key, { pending: safe, persistent: false }); return false; }
    const stored = decodeStored(raw, pending);
    if (stored && stored.tx.toLowerCase() !== expectedTx.toLowerCase()) {
      // Another tab can persist a new hash after our original checkpoint failed to reach disk.
      if (!this.isMemoryOnly(pending)) return null;
      this.memory.set(key, { pending: safe, persistent: false });
      return false;
    }
    return this.remember(safe);
  }
  isMemoryOnly(scope: CheckoutScope): boolean {
    return this.memory.get(pendingCheckoutKey(scope))?.persistent === false;
  }
  clear(scope: CheckoutScope, expectedTx: Hash) {
    const key = pendingCheckoutKey(scope), current = this.load(scope);
    if (!current || current.tx.toLowerCase() !== expectedTx.toLowerCase()) return;
    // Resolve only this hash in memory and on disk; never erase a newer tab's checkpoint.
    try {
      const storage = this.storage(), stored = decodeStored(storage.getItem(key), scope);
      if (stored?.tx.toLowerCase() === expectedTx.toLowerCase()) storage.removeItem(key);
    } catch { /* a failed removal leaves the disk record available for read-only recovery */ }
    this.memory.delete(key);
  }
}

export const pendingCheckoutStore = new PendingCheckoutStore();
const active = new Set<string>();
/** Recheck inside the lock. Web Locks serialize tabs; the fallback serializes actions in this page only. */
export async function guardedCheckout(
  scope: CheckoutScope, store: PendingCheckoutStore,
  recover: (pending: PendingCheckout) => Promise<void>, submit: () => Promise<void>,
  locks?: Pick<LockManager, "request">,
) {
  const key = pendingCheckoutKey(scope);
  const run = async () => {
    if (active.has(key)) throw new Error(CHECKOUT_BUSY);
    active.add(key);
    try {
      const pending = store.load(scope);
      if (pending) return await recover(pending);
      store.prepare(scope);
      await submit();
    } finally { active.delete(key); }
  };
  if (locks) return locks.request(key, { ifAvailable: true }, lock => {
    if (!lock) throw new Error(CHECKOUT_BUSY);
    return run();
  });
  return run();
}
