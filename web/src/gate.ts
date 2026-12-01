/**
 * V16.2.2: one paid-research gate for the landing page, the selection dock and the checkout sheet. Paid copy appears only
 * when the checkout contract verifies, the build's release switch (VITE_PAID_RESEARCH_OPEN) is on and the Worker's
 * /capacity answered `accepting` within two minutes; otherwise every surface says "Preview checkout" and shows the pause.
 */
import { PAID_RESEARCH_OPEN } from "./config";
import { capacityOpen, useCapacity } from "./capacity";
import { useCheckoutLive } from "./live";

export const gateOpen = (live: string, release: boolean, cap: Parameters<typeof capacityOpen>[0], now = Date.now()) => live === "verified" && release && capacityOpen(cap, now);
export function usePaidGate(): boolean {
  const live = useCheckoutLive();
  const cap = useCapacity();
  return gateOpen(live, PAID_RESEARCH_OPEN, cap);
}
