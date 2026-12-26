/** A repeat is explicit, scoped to a wallet and stable base selection, and survives reloads.
 * Derive the next attempt from its confirmed predecessor so two tabs/devices choosing the
 * same successor get the same contract order id. Never generate an attempt on a retry. */
type StorageLike = Pick<Storage, "getItem" | "setItem">;
const INVALID = "Your saved order could not be verified. Nothing was charged. Please retry.";
export const checkoutAttemptKey = (customer: string, baseSelection: string) =>
  "imd:checkout:attempt:1:" + customer.toLowerCase() + ":" + baseSelection.toLowerCase();
export function readAttempt(storage: StorageLike, key: string): number {
  const raw = storage.getItem(key);
  if (raw === null) return 1;
  if (!/^[1-9][0-9]*$/.test(raw)) throw Error(INVALID);
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 1) throw Error(INVALID);
  return n;
}
export function advanceAttempt(storage: StorageLike, key: string, current: number, previousRequest: string): number {
  if (readAttempt(storage, key) !== current || !/^0x[0-9a-f]{64}$/i.test(previousRequest) || /^0x0{64}$/i.test(previousRequest)) throw Error(INVALID);
  // 13 hex digits = 52 bits, well within JS safe-integer and payload parsing limits.
  const next = 2 + Number.parseInt(previousRequest.slice(2, 15), 16);
  if (next === current) throw Error(INVALID);
  storage.setItem(key, String(next));
  if (readAttempt(storage, key) !== next) throw Error(INVALID);
  return next;
}
