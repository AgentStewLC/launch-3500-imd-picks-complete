/**
 * Swarm capacity gate. The settlement Worker (VITE_IMD_ARCHIVE_URL, web/worker) answers /capacity with `accepting`:
 * true only when its PAYMENTS_OPEN switch is on, the verifier key is configured, the keeper ran recently, the verifier
 * has gas and the research queue has room. Checkout charges nothing unless a fresh answer says `accepting`, so no
 * customer pays for an order the Swarm is unlikely to complete in time. Unreachable or unreadable = closed.
 */
import { useSyncExternalStore } from "react";
import { ARCHIVE_URL } from "./config";

export type Capacity = { mode?: "atomic" | "escrow"; accepting: boolean; reasons: string[]; queue: number; maxOpen: number; at: number; receivedAt?: number };
let cap: Capacity | null = null;
const subs = new Set<() => void>();
const closed = (why: string): Capacity => ({ accepting: false, reasons: [why], queue: 0, maxOpen: 0, at: 0, receivedAt: Date.now() });
/** How old (by the Worker's own clock) an accepting answer may be, and how far ahead of the browser clock it may run. */
export const CAPACITY_MAX_AGE_MS = 120_000;
export const CAPACITY_MAX_SKEW_MS = 60_000;
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/**
 * V16.3 revision: the whole Worker answer is validated, nothing is defaulted. `accepting` must be literal true, `reasons`
 * an empty array, `queue` and `maxOpen` non-negative integers with queue < maxOpen, and `at` the Worker's own finite
 * generation time (ms). The Worker's time is kept as it is; a missing, contradictory or malformed answer is closed with
 * the reason it failed.
 */
export function parseCapacity(j: unknown, now = Date.now()): Capacity {
  if (!j || typeof j !== "object" || Array.isArray(j)) return closed("unreadable");
  const v = j as Record<string, unknown>;
  // V16.5: a Worker built before V16.4 has no `mode` (and no `at`): it still runs the old escrow-only checks and has no
  // /admission/check route, so it can never admit an atomic purchase. Say so instead of a generic "malformed" answer.
  const outdated = v.mode !== "atomic" && v.mode !== "escrow";
  const reasons0 = Array.isArray(v.reasons) && v.reasons.every((x) => typeof x === "string") ? (v.reasons as string[]) : null;
  const reasons = reasons0 && outdated ? [...reasons0, "worker-outdated"] : reasons0;
  if (typeof v.accepting !== "boolean" || !reasons || !isCount(v.queue) || !isCount(v.maxOpen) || typeof v.at !== "number" || !Number.isFinite(v.at) || v.at <= 0)
    return { ...closed("malformed-capacity"), reasons: reasons?.length ? [...reasons, "malformed-capacity"] : ["malformed-capacity"] };
  const out: Capacity = { mode: v.mode === "atomic" || v.mode === "escrow" ? v.mode : undefined, accepting: v.accepting, reasons: [...reasons], queue: v.queue, maxOpen: v.maxOpen, at: v.at, receivedAt: now };
  // V16.7: in escrow mode the Worker vouches only for the legacy escrow keeper (heartbeat, verifier gas), not for the
  // atomic checkout scanner that tracks new orders, so its `accepting` never opens the atomic checkout.
  if (v.mode === "escrow") out.reasons.push("worker-escrow-mode");
  if (v.accepting && reasons.length) out.reasons.push("contradictory-capacity");
  if (v.accepting && !(v.queue < v.maxOpen)) out.reasons.push("queue-full");
  if (out.reasons.length) out.accepting = false;
  return out;
}

export async function refreshCapacity(fetcher: typeof fetch = (i, init) => fetch(i, init)): Promise<Capacity | null> {
  if (!ARCHIVE_URL || typeof fetch === "undefined") return null;
  try {
    const r = await fetcher(`${ARCHIVE_URL}/capacity`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    cap = r.ok ? parseCapacity(await r.json().catch(() => null)) : closed(`http-${r.status}`);
  } catch { cap = closed(await unreachableReason(`${ARCHIVE_URL}/capacity`)); }
  subs.forEach((f) => f());
  return cap;
}
/**
 * V16.6: why a Worker request threw. A browser cannot tell a CORS refusal from a network failure, so a second, opaque
 * (no-cors) GET is made: if it resolves, the Worker is online and only this site's origin is refused (a Worker build
 * whose ALLOWED_ORIGINS or allowed methods omit this site); if it throws too, the Worker is unreachable. Either way the
 * gate stays closed; this only names the cause for the customer and the operator.
 */
export async function unreachableReason(url: string, fetcher: typeof fetch = (i, init) => fetch(i, init)): Promise<"worker-origin-blocked" | "unreachable"> {
  try { await fetcher(url, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(8000) }); return "worker-origin-blocked"; }
  catch { return "unreachable"; }
}
/** Open only on a fully valid accepting answer in atomic mode whose Worker timestamp is fresh (not older than 2 min, not in the future). */
export const capacityOpen = (c: Capacity | null, now = Date.now()) =>
  !!c && c.mode === "atomic" && c.accepting === true && c.reasons.length === 0 && isCount(c.queue) && isCount(c.maxOpen) && c.queue < c.maxOpen
  && Number.isFinite(c.at) && c.at > 0 && now - c.at < CAPACITY_MAX_AGE_MS && c.at - now < CAPACITY_MAX_SKEW_MS;
/** Started by main.tsx after the runtime file is read, so a Worker URL set there is polled too. */
export function startCapacity() { if (ARCHIVE_URL && typeof window !== "undefined") { void refreshCapacity(); setInterval(() => void refreshCapacity(), 60_000); } }
export const useCapacity = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => cap);
