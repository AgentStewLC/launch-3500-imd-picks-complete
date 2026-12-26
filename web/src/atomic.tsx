/**
 * V14 checkout: one transaction through ImdPicksCheckout (engine/checkout.ts) pays the tier price, buys the genuine
 * Swarm job through the IdentityMD Intake and pays the burn and both developer rewards, or reverts the IMD payment.
 * Ethereum network fees still apply to a reverted transaction.
 * No settlement Worker, verifier key or owner is involved. After payment the sheet follows the job on the Intake
 * (Completed event) and links the report; each order id is never charged twice; an explicit fresh request uses a new order id. ActivationCard (#/admin) sends the one permissionless deployment transaction.
 */
import { useEffect, useRef, useState } from "react";
import { formatEther, type Address, type Hash } from "viem";
import { ARCHIVE_URL, CHAIN_ID, PAID_RESEARCH_OPEN, errText, etherscan, publicClient, checkoutReader, historyClient, short } from "./config";
import { capacityOpen, refreshCapacity, useCapacity } from "./capacity";
import * as co from "./engine/checkout";
import { timeFmt, getLatency, liveSlip, recheckForPayment, refreshLatency, riskyOf, useLatency, useSlip } from "./games";
import { deliverByFor, leadFor, REPORT_TARGET_MIN } from "./engine/deadline";
import type { Coupon } from "./stakeSlip";
import { featuredFight } from "./boxingCards";
import { isCanonicalFight, selectionErrors, choosesMarkets, sameResearchOrder } from "./featuredSelection";
import { isResearchGame, recheckResearchCoupon, validateResearchCoupon } from "./researchRequest";
import { useQuestion } from "./prefs";
import { getFeedback } from "./swarm";
import { admissionCheck, jobBody, outcomeOf, selectionIdOfBody, validatePayload, type Outcome } from "./orders";
import { fmt, useDialog, useWallet } from "./wallet";
import { getLang, useT } from "./i18n";
import { imd, priceFor } from "./engine/pricing";
import { ethOrigin, fundingKey } from "./networks";
import { OrderFunding } from "./orderFunding";
import { directCheckoutAvailable, directOrderCalls, walletSwapApprovals, walletSwapCall, type DirectQuote } from "./engine/uniswapOrder";
import { TierTable, priceText } from "./tiers";
import { refreshLive, useCheckoutLive } from "./live";
import { bundleIsCurrent, watchRequest } from "./notify";
import { FrogWizard } from "./wizard";
import { explorerJobUrl, isRunning, swarmLine, swarmStatus, type SwarmStatus } from "./explorer";
import { guardedCheckout, pendingCheckoutKey, pendingCheckoutStore, type CheckoutScope, type PendingCheckout } from "./checkoutPending";
import { checkoutAttemptKey, readAttempt, advanceAttempt } from "./checkoutAttempt";

const reportHref = (requestId: Hash, block: bigint) => `#/r/${requestId}/${block}`;
const STATUS_TEXT = ["Report delivered", "Refused by the Swarm", "Ended without a result"];

/**
 * The paid job's progress (V16.7). Ethereum's Completed event settles delivered / refused / ended. Until then the Swarm's
 * own answer for this exact request decides the copy: the Intake API (by payment transaction) must name the admitted
 * job, and "researching" is shown only while the job API reports that job as running. A failed read says so; it never
 * reads as progress. Polls every 20 s.
 */
type Progress =
  | { st: "chain-error" }
  | { st: "done"; out: NonNullable<Outcome> }
  | { st: "no-tx" }
  | SwarmStatus;
function JobProgress({ requestId, block, tx, onOpen }: { requestId: Hash; block: bigint | null; tx: Hash | null; onOpen: () => void }) {
  const t = useT();
  const [p, setP] = useState<Progress | undefined>(undefined);
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      let out: Outcome;
      try { out = await outcomeOf(requestId, block ?? undefined); } catch { if (!stop) setP({ st: "chain-error" }); return; }
      if (out) { if (!stop) setP({ st: "done", out }); return; }
      if (!tx) { if (!stop) setP({ st: "no-tx" }); return; }
      // The same exact-request Intake + job status the reopened order page shows (explorer.ts swarmStatus).
      const sw = await swarmStatus(tx, requestId);
      if (!stop) setP(sw);
    };
    void tick();
    const id = setInterval(() => { if (!stop) void tick(); }, 20_000);
    return () => { stop = true; clearInterval(id); };
  }, [requestId, block, tx]);
  const out = p?.st === "done" ? p.out : null;
  // "Researching" only for a state the job API names as running; no state, an unreadable job or any other state never reads as research.
  const running = p?.st === "admitted" && !p.err && isRunning(p.state);
  const wizard = out ? (out.status === 0 ? "delivered" : "refused") : p?.st === "refused" ? "refused" : running ? "researching" : "waiting";
  const line = !p ? t("Checking the Swarm's answer for this payment…")
    : p.st === "done" ? t(STATUS_TEXT[p.out.status] ?? "Ended without a result")
    : p.st === "chain-error" ? t("Ethereum could not be read, so the job's status is unknown right now. Checking again in 20 seconds.")
    : p.st === "no-tx" ? t("Payment confirmed. Waiting for Swarm admission.")
    : swarmLine(t, p);
  const bad = (out && out.status !== 0) || p?.st === "refused" || p?.st === "chain-error" || p?.st === "intake-error";
  return (
    <div className="stack" role="status">
      <FrogWizard state={wizard} />
      <p className="note">{t("Payment for request {id} confirmed. The report appears here and under My Research when the Swarm delivers it.", { id: short(requestId) })}</p>
      <p className={bad ? "note err" : "fine"}>{line}</p>
      {p?.st === "admitted" && <p className="fine"><a href={explorerJobUrl(p.jobId)} target="_blank" rel="noreferrer">{t("Open job {x} in Explorer", { x: p.jobId.slice(0, 8) })}</a></p>}
      <p className="wrap-row">
        {block !== null && (!out || out.status === 0) && <a className="btn primary" href={reportHref(requestId, block)} onClick={onOpen}>{t(out ? "Open the report" : "Open")}</a>}
        <a className="btn ghost small" href="#/mine" onClick={onOpen}>{t("My Research")}</a>
      </p>
    </div>
  );
}

/**
 * V16.1.1: the admission gate for the exact body about to be paid for. With the settlement Worker configured it is the
 * live, free POST /requests/check (through the Worker, since api.imd.fun refuses browser origins); without it, the
 * admission limits measured against that API (8,000-character objective and rendered stage, 3,000 per stage, 16,384
 * bytes), labelled as a local check. Any refusal blocks payment with its reason.
 */
export async function admit(job: { body: string; fits: boolean }, base: string | null = ARCHIVE_URL ?? null, fetcher?: typeof fetch): Promise<{ ok: boolean; live: boolean; unavailable?: boolean; reason?: string }> {
  if (!job.fits) return { ok: false, live: false, reason: "This selection is too long for one Swarm job. Remove an event and try again." };
  // V16.4: re-validate the exact serialized payload (6,999-character hard cap, shape, events, upstream limits) every time.
  const bad = validatePayload(job.body);
  if (bad) return { ok: false, live: false, reason: bad };
  // V16.1.2: only an affirmative live answer for this exact payload admits a charge. The local length check never does.
  if (!base) return { ok: false, live: false, unavailable: true, reason: "Live admission check unavailable. Nothing was charged." };
  const r = await admissionCheck(job.body, base, fetcher);
  return r.ok ? { ok: true, live: true } : { ok: false, live: !r.unavailable, unavailable: r.unavailable, reason: r.reason };
}

/**
 * V16.4 revision: the Worker's capacity reason codes in the visitor's language. The original code stays beside the
 * translation so support can match it; an unknown code is shown unchanged.
 */
const LABEL: Record<string, string> = {
  "payments-switched-off": "Payments are switched off by the operator",
  "checkout-scanner-not-running": "The order tracker has not run recently",
  "checkout-scanner-failing": "The order tracker reported errors",
  "checkout-scanner-behind": "The order tracker is behind Ethereum",
  "verifier-key-not-configured": "The legacy verifier key is not configured",
  "keeper-not-running": "The legacy keeper is not running",
  "verifier-gas-low": "The legacy verifier is low on gas",
  "queue-full": "Too many orders are being researched right now",
  "worker-escrow-mode": "The settlement Worker is in legacy escrow mode. New orders are paused",
  "worker-outdated": "The settlement Worker runs an outdated build and must be redeployed",
  "malformed-capacity": "The settlement Worker's status answer could not be read",
  "capacity-timeout": "The delivery service did not answer the capacity check in time",
  "worker-response-unreadable": "The delivery service responded, but its capacity status could not be read",
  "http-502": "The delivery service could not return a valid capacity status",
  "http-503": "The delivery service is temporarily unavailable",
  "http-504": "The delivery service did not answer the capacity check in time",
  unreachable: "The settlement Worker could not be reached",
  "worker-origin-blocked": "The settlement Worker is online but does not allow this site's address (CORS); the operator must redeploy it",
};
export const reasonText = (t: (k: string) => string, c: string) => (LABEL[c] ? `${t(LABEL[c])} (${c})` : c);

// Limit the time spent waiting for a read, never the wallet signature or receipt. A late
// response cannot open checkout. The user can retry with the same selections.
async function checkedQuote(customer: Address, n: number, job: Pick<ReturnType<typeof jobBody>, "slipId" | "legacySlipIds" | "attempt">,
  progress?: (checked: number, total: number) => void) {
  const controller = new AbortController();
  // First read the exact order ids. Only initial orders need the legacy reschedule recovery.
  // Historical RPC reads have a separate, bounded budget; every timeout still fails closed.
  let timer = setTimeout(() => controller.abort(), 18_000);
  const directChecked = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(), 120_000); };
  try {
    const deadline = new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () =>
      reject(Error("Ethereum took too long to check your order. Your picks are saved. Please retry.")), { once: true }));
    return await Promise.race([deadline, co.quote(checkoutReader as never, customer, n, job.slipId, job.legacySlipIds,
      job.attempt > 1 ? {} : { idOfBody: selectionIdOfBody, history: historyClient as never, progress, directChecked, signal: controller.signal })]);
  } finally { clearTimeout(timer); }
}

export function AtomicCheckout({ onClose, coupon }: { onClose: () => void; coupon?: Coupon }) {
  const t = useT();
  const savedSlip = useSlip();
  const rawSlip = coupon?.games ?? savedSlip;
  const researchMode = coupon?.mode === "research";
  const fight = rawSlip.some(isCanonicalFight);
  const manual = rawSlip.some(g => isResearchGame(g) && !isCanonicalFight(g));
  const requestErrors = researchMode ? validateResearchCoupon(coupon, Date.now(), getLatency())
    : coupon && rawSlip.some(isResearchGame) ? ["Customer-supplied events need a separate unlisted-event research request."]
    : selectionErrors(rawSlip, Date.now(), getLatency());
  const slip = requestErrors.length ? [] : liveSlip(rawSlip);
  const live = useCheckoutLive();
  const { address, chainId, balance, client, openSheet, switchChain, refresh, sheet } = useWallet();
  const savedQuestion = useQuestion();
  const question = coupon?.question ?? savedQuestion;
  const [, refreshAttempt] = useState(0);
  const fullCoupon = !coupon || slip.length === rawSlip.length;
  const baseJob = jobBody(slip, question, getFeedback(), getLang(), 1, !!coupon);
  const attemptKey = address ? checkoutAttemptKey(address, baseJob.slipId) : null;
  let attempt = 1, attemptError: string | null = null;
  try { if (attemptKey) attempt = readAttempt(localStorage, attemptKey); } catch (e) { attemptError = errText(e); }
  const job = attempt === 1 ? baseJob : jobBody(slip, question, getFeedback(), getLang(), attempt, !!coupon);
  useEffect(() => {
    const changed = (e: StorageEvent) => { if (e.key === attemptKey || e.key === null) refreshAttempt(v => v + 1); };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [attemptKey]);
  const assertAttempt = () => {
    if (!attemptKey || attemptError || readAttempt(localStorage, attemptKey) !== attempt)
      throw Error("Your order or quote changed. Refresh the quote and review it again.");
  };
  const n = slip.length;
  const delivery = leadFor(n, useLatency());
  const slow = delivery.estimatedDeliveryMin > REPORT_TARGET_MIN;
  const slowMessage = t("The current delivery estimate exceeds one hour. Try again when the queue is shorter.");
  const [quoted, setQuoted] = useState<{ key: string; value: co.Quote } | null>(null);
  const quoteKey = [address?.toLowerCase(), job.slipId, chainId].join("/");
  const q = quoted?.key === quoteKey ? quoted.value : null;
  const setQ = (value: co.Quote | null) => setQuoted(value ? { key: quoteKey, value } : null);
  const [paid, setPaid] = useState<{ requestId: Hash; block: bigint | null; tx: Hash | null } | null>(null);
  const [busy, setBusy] = useState<"approve" | "pay" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendingPayment, setPendingPayment] = useState<PendingCheckout | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [memoryOnly, setMemoryOnly] = useState(false);
  const [transactionError, setTransactionError] = useState<{ tx: Hash; phase: "payment" | "approval"; status: co.CheckoutTransactionError["status"] } | null>(null);
  const [revised, setRevised] = useState<string[] | null>(null);
  const review = useRef<HTMLDivElement>(null);
  const automatic = choosesMarkets(rawSlip, question, !!coupon);
  useEffect(() => {
    if (!revised) return;
    review.current?.focus({ preventScroll: true });
    review.current?.scrollIntoView({ block: "center" });
  }, [revised]);
  const [adult, setAdult] = useState(false);
  const [adm, setAdm] = useState<{ ok: boolean; live: boolean; unavailable?: boolean; reason?: string } | null>(null);
  // Delivery-risk acknowledgement in the shared sheet, keyed by the current risky set: every entry (dock, home, panel)
  // reaches it, and deselecting or changing a risky event clears it.
  const risky = riskyOf(slip);
  const riskKey = risky.map((g) => g.key).join("|");
  const [ack, setAck] = useState("");
  useEffect(() => { if (ack && ack !== riskKey) setAck(""); }, [riskKey]); // eslint-disable-line
  const acked = !risky.length || ack === riskKey;
  const supportedNetwork = chainId === CHAIN_ID || !!ethOrigin(chainId);
  const [otherCurrency, setOtherCurrency] = useState(false);
  const [converted, setConverted] = useState(false);
  const [walletStep, setWalletStep] = useState("");
  const intent = useRef("");
  const checkoutKey = [address?.toLowerCase(), supportedNetwork, job.slipId, adult && acked].join("/");
  const pendingScope: CheckoutScope | undefined = address ? { chainId: 1, customer: address as Address, selectionId: job.slipId } : undefined;
  useEffect(() => {
    intent.current = checkoutKey;
    return () => { intent.current = ""; };
  }, [checkoutKey]);
  useEffect(() => {
    setPendingPayment(null); setPendingError(null); setMemoryOnly(false); setTransactionError(null);
    if (!pendingScope) return;
    const read = () => {
      try { setPendingPayment(pendingCheckoutStore.load(pendingScope)); setMemoryOnly(pendingCheckoutStore.isMemoryOnly(pendingScope)); setPendingError(null); }
      catch (error) { setPendingError(errText(error)); }
    };
    read();
    const changed = (event: StorageEvent) => { if (event.key === pendingCheckoutKey(pendingScope)) read(); };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [address, job.slipId]); // eslint-disable-line
  useEffect(() => {
    let savedConversion = false;
    try { savedConversion = !!(address && localStorage.getItem(fundingKey(address, job.slipId))); } catch { /* the pending-storage gate explains why payment is blocked */ }
    setOtherCurrency(!!ethOrigin(chainId) || savedConversion); setConverted(false);
  }, [address, job.slipId]);
  useEffect(() => { if (ethOrigin(chainId)) setOtherCurrency(true); }, [chainId]);
  const box = useRef<HTMLDivElement>(null);
  useDialog(box);
  const open = live === "verified";
  // V16.2.1: the operator's switches. The build flag (VITE_PAID_RESEARCH_OPEN) and a fresh `accepting: true` from the
  // Worker's /capacity must both say yes before approval or payment is offered; the Worker's reasons are shown otherwise.
  const cap = useCapacity();
  useEffect(() => { void refreshCapacity(); }, []);
  const operatorOpen = PAID_RESEARCH_OPEN && capacityOpen(cap);
  const readAt = slip.map((g) => g.odds?.readAt).filter((x): x is string => !!x).sort().pop();

  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [orderProgress, setOrderProgress] = useState<{ checked: number; total: number } | null>(null);
  const [checkingPicks, setCheckingPicks] = useState(false);
  const readVersion = useRef(0);
  const load = async () => {
    const version = ++readVersion.current;
    if (!address || !supportedNetwork || !open || n === 0) return;
    setOrderProgress(null); setQuoteError(null);
    const got = await checkedQuote(address as Address, n, job, (checked, total) => {
      if (version === readVersion.current) setOrderProgress({ checked, total });
    });
    if (version !== readVersion.current) return;
    setQuoteError(null);
    setQ(got);
    if (got.existing && paid?.requestId !== got.existing) {
      const o = await co.orderById(checkoutReader as never, got.existing).catch(() => null);
      const pu = o ? await co.purchaseOf(historyClient as never, o.requestId, o.paidAt).catch(() => null) : null;
      if (version !== readVersion.current) return;
      setPaid({ requestId: got.existing, block: pu?.block ?? null, tx: pu?.tx ?? null });
    }
  };
  const refreshOrder = () => {
    const pending = load();
    const version = readVersion.current;
    pending.catch((e) => { if (version === readVersion.current) { setQ(null); setQuoteError(errText(e)); } });
  };
  useEffect(() => {
    setQ(null); setQuoteError(null);
    refreshOrder();
    return () => { readVersion.current++; };
  }, [address, supportedNetwork, chainId, open, job.slipId, n]); // eslint-disable-line
  useEffect(() => { setPaid(null); setMsg(null); setAdult(false); setAck(""); }, [address, job.slipId]);
  // The wallet already polls IMD. Recheck the contract quote when a conversion changes that balance.
  useEffect(() => {
    if (q && !q.enough && balance != null && balance !== q.balance) refreshOrder();
  }, [balance]); // eslint-disable-line
  useEffect(() => {
    if (!q || q.enough || paid || chainId !== CHAIN_ID) return;
    const onReturn = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => { document.removeEventListener("visibilitychange", onReturn); window.removeEventListener("focus", onReturn); };
  }, [q?.enough, paid, chainId, refresh]);
  useEffect(() => { let stop = false; setAdm(null); if (n > 0 && fullCoupon) admit(job).then((r) => { if (!stop) setAdm(r); }); return () => { stop = true; }; }, [job.body]); // eslint-disable-line
  // V16.7: Escape belongs to the top dialog only. While the wallet chooser is open over checkout, its own handler closes it
  // (focus returns to "Connect a wallet to pay"); a second Escape then closes checkout.
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && !sheet && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [busy, onClose, sheet]);
  // V16.7: a declined or failed network switch is shown beside "Switch to Ethereum"; cleared on retry or success.
  const [switchErr, setSwitchErr] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  useEffect(() => { if (chainId === CHAIN_ID) setSwitchErr(null); }, [chainId]);
  const doSwitch = async () => {
    setSwitchErr(null); setSwitching(true);
    try { setSwitchErr(await switchChain()); } finally { setSwitching(false); }
  };

  const acting = useRef(false);
  // This action owns this original broadcast/recovery hash, even if its receipt names a replacement.
  const actionPending = useRef<PendingCheckout | null>(null);
  const act = async (kind: NonNullable<typeof busy>, fn: () => Promise<unknown>) => {
    if (acting.current) return;
    acting.current = true;
    const actionKey = checkoutKey;
    actionPending.current = null;
    setBusy(kind); setMsg(null); setTransactionError(null);
    try { await fn(); } catch (e) {
      if (e instanceof co.CheckoutTransactionError) {
        // The submission/recovery callback may update this ref while fn() is awaited.
        const original = actionPending.current as PendingCheckout | null;
        let saved = original;
        if (original?.phase === e.phase) {
          try {
            if (e.status === "reverted") pendingCheckoutStore.clear(original, original.tx);
            else pendingCheckoutStore.replace({ ...original, tx: e.tx }, original.tx);
            saved = pendingCheckoutStore.load(original);
            if (intent.current === actionKey) { setMemoryOnly(pendingCheckoutStore.isMemoryOnly(original)); setPendingError(null); }
          } catch (error) {
            if (intent.current === actionKey) setPendingError(errText(error));
          }
        }
        if (intent.current === actionKey) {
          setTransactionError({ tx: e.tx, phase: e.phase, status: e.status });
          if (original) setPendingPayment(saved);
        }
      }
      if (intent.current === actionKey) setMsg(errText(e));
    } finally {
      acting.current = false; setBusy(null);
      if (intent.current === actionKey) {
        refresh();
        const fresh = load(), version = readVersion.current;
        await fresh.catch(error => { if (version === readVersion.current) { setQ(null); setQuoteError(errText(error)); } });
      }
    }
  };
  const s = co.shares(Math.min(Math.max(n, 1), 14));
  const orderReady = !attemptError && !pendingPayment && !pendingError && !slow && !requestErrors.length && fullCoupon && !(coupon && revised) && operatorOpen && open && job.fits && adm?.ok && adm.live && acked && adult && !!q && q.intakeOk && q.recipientOk && !q.existing && n > 0 && n <= co.MAX_EVENTS && !paid;
  const canPay = chainId === CHAIN_ID && orderReady && !!q?.enough;
  const due = deliverByFor(slip);

  /**
   * V16.3 revision: the same fresh gate runs immediately before the allowance approval and before the payment. Release
   * flag, a fresh valid `accepting` answer from the Worker, the verified checkout contract, the schedule recheck (every
   * selected fixture verified now), deadlines, delivery-risk acknowledgement, current bundle and an affirmative live
   * admission answer for the exact body. Any stop throws (the sheet shows why) or returns null when the selection was
   * revised; the wallet is opened only after all of them pass.
   */
  const verifyPicks = async () => {
    if (!PAID_RESEARCH_OPEN) throw new Error(t("Paid research is paused while we verify report delivery and recovery."));
    if (!researchMode && coupon && rawSlip.some(isResearchGame)) throw new Error(t("Customer-supplied events need a separate unlisted-event research request."));
    // Independent reads can start together. Only the selected fixtures are refreshed.
    const [c, contract, chk] = await Promise.all([
      refreshCapacity(), refreshLive(true),
      researchMode ? refreshLatency().then(() => recheckResearchCoupon(coupon, Date.now(), getLatency()))
        : recheckForPayment(rawSlip, Date.now, !coupon),
    ]);
    if (!capacityOpen(c)) throw new Error(t("New paid orders are paused by the operator right now. Nothing was charged. Your selection stays saved in this browser.") + (c?.reasons.length ? ` (${c.reasons.map((x) => reasonText(t, x)).join(", ")})` : ""));
    if (contract !== "verified") throw new Error(t("The checkout contract is not on Ethereum yet, so nothing can be charged. Your selection stays saved in this browser."));
    if (chk.status === "unavailable") throw new Error(researchMode
      ? t("The research request could not be validated. Nothing was charged.") + " " + chk.unavailable.join(" ")
      : t("Could not confirm the schedule for {x}. Nothing was charged. Review your selection and try again.", { x: chk.unavailable.join(", ") || "ESPN" }));
    const body = chk.eligible.length ? jobBody(chk.eligible, question, getFeedback(), getLang(), attempt, !!coupon) : null;
    // Only an unchanged, independently reverified Swarm-chooses request can move past
    // a display-only sportsbook refresh. A changed IMD amount always requires review.
    if (!body || priceFor(chk.eligible.length) !== q?.price ||
        (chk.changed && !(automatic && sameResearchOrder(rawSlip, chk, job, body)))) {
      const changes = chk.moved.map(g => {
        const old = rawSlip.find(x => x.key === g.key);
        if (!old) return g.label;
        if (old.label !== g.label) return old.label + " → " + g.label;
        if (Date.parse(old.start) !== Date.parse(g.start))
          return [g.label, t("Start time"), timeFmt(old.start) + " → " + timeFmt(g.start)].join(" · ");
        if (old.cardSource !== g.cardSource) return g.label + " · " + t("Card schedule changed");
        return g.label + " · " + t("Bookmaker odds or line changed");
      });
      for (const item of chk.excluded) changes.push(item.event.label + " · " +
        t(item.reason === "deadline-passed" ? "Research deadline passed" : "No longer scheduled"));
      setRevised(changes.length ? changes : [t("Review the updated event count and IMD price.")]);
      return null;
    }
    if (!deliverByFor(chk.eligible)) throw new Error(t("This event is past its research deadline for a selection of this size."));
    const after = riskyOf(chk.eligible).map((g) => g.key).join("|");
    if (after && after !== ack) { setAck(""); throw new Error(t("Delivery risk changed for your selection. Read the warning and confirm it again.")); }
    // V16.2: a tab opened on an older release must reload first (the 0x2e341e…0c77 refusal came from an outdated bundle).
    const [fresh, a] = await Promise.all([bundleIsCurrent(), admit(body)]);
    if (!fresh.current) throw new Error(t("A newer version of IMD PICKS is available. Reload the page before paying. Nothing was charged."));
    setAdm(a);
    if (!a.ok || !a.live) throw new Error(a.unavailable ? t("Live admission check unavailable. Nothing was charged.") : t("The Swarm's admission check refused this job, so nothing was charged: {x}", { x: a.reason ?? "" }));
    // Last look at the operator switch right before the wallet opens (a pause during the checks above still stops it).
    if (!PAID_RESEARCH_OPEN || !capacityOpen(await refreshCapacity())) throw new Error(t("New paid orders are paused by the operator right now. Nothing was charged. Your selection stays saved in this browser."));
    if (leadFor(chk.eligible.length, getLatency()).estimatedDeliveryMin > REPORT_TARGET_MIN) throw new Error(slowMessage);
    if (liveSlip(chk.eligible).length !== chk.eligible.length) throw new Error(t("This event is past its research deadline for a selection of this size."));
    return { chk, body };
  };
  const preflight = async () => {
    setRevised(null);
    setCheckingPicks(true);
    try { return await verifyPicks(); }
    finally { setCheckingPicks(false); }
  };
  const checkFundingOrder = async (permittedChain = Number(CHAIN_ID)) => {
    if (!orderReady || !q || !address || !client || intent.current !== checkoutKey || !await directCheckoutAvailable()) return false;
    const checked = await preflight();
    if (!checked || checked.body.slipId !== job.slipId || intent.current !== checkoutKey) return false;
    assertAttempt();
    const fresh = await checkedQuote(address, n, job);
    const [accounts, net] = await Promise.all([client.getAddresses(), client.getChainId()]);
    assertAttempt();
    if (intent.current !== checkoutKey || accounts[0]?.toLowerCase() !== address.toLowerCase() || net !== permittedChain || fresh.existing || !fresh.intakeOk || !fresh.recipientOk || fresh.price !== q.price || fresh.balance !== q.balance)
      throw Error(t("Your order or quote changed. Refresh the quote and review it again."));
    return true;
  };
  const assertWallet = async (scope: CheckoutScope, actionKey: string) => {
    assertAttempt();
    if (!client) throw new Error(t("Reconnect the same wallet on Ethereum to continue."));
    const [accounts, network] = await Promise.all([client.getAddresses(), client.getChainId()]);
    assertAttempt();
    if (intent.current !== actionKey || accounts[0]?.toLowerCase() !== scope.customer.toLowerCase() || network !== CHAIN_ID)
      throw new Error(t("Reconnect the same wallet on Ethereum to continue."));
  };
  const submitted = (scope: CheckoutScope, args: co.BuyArgs, phase: "payment" | "approval", actionKey: string) => (tx: Hash) => {
    const pending: PendingCheckout = { ...scope, version: 1, args, phase, tx };
    actionPending.current = pending;
    const persistent = pendingCheckoutStore.remember(pending);
    if (intent.current === actionKey) { setPendingPayment(pending); setPendingError(null); setMemoryOnly(!persistent); }
  };
  const clearSubmitted = (original: PendingCheckout | null, actionKey: string) => {
    if (!original) return;
    try {
      pendingCheckoutStore.clear(original, original.tx);
      const remaining = pendingCheckoutStore.load(original);
      if (intent.current === actionKey) { setPendingPayment(remaining); setPendingError(null); setMemoryOnly(pendingCheckoutStore.isMemoryOnly(original)); }
    } catch (error) {
      // A cleanup failure must not erase a confirmed receipt or permit an untracked retry.
      if (intent.current === actionKey) setPendingError(errText(error));
    }
    actionPending.current = null;
  };
  const completePayment = (scope: CheckoutScope, bought: co.Bought, actionKey: string) => {
    clearSubmitted(actionPending.current, actionKey);
    if (intent.current !== actionKey) return;
    setPaid({ requestId: bought.requestId, block: bought.block, tx: bought.tx });
    watchRequest(scope.customer, bought.requestId, bought.block);
  };
  const resumePayment = async (pending: PendingCheckout, actionKey: string) => {
    actionPending.current = pending;
    if (intent.current === actionKey) { setPendingPayment(pending); setPendingError(null); }
    if (pending.phase === "approval") {
      await co.recoverApproval(publicClient as never, pending.customer, priceFor(pending.args.events), pending.tx);
      clearSubmitted(pending, actionKey);
    } else completePayment(pending, await co.recoverBuy(publicClient as never, pending.customer, pending.args, pending.tx), actionKey);
  };
  const guarded = (fn: () => Promise<void>) => pendingScope
    ? guardedCheckout(pendingScope, pendingCheckoutStore, saved => resumePayment(saved, checkoutKey), fn, typeof navigator !== "undefined" ? navigator.locks : undefined)
    : Promise.resolve();
  const freshOrder = () => {
    if (!q?.existing || !pendingScope || !attemptKey || acting.current || pendingPayment || pendingError || attemptError) return;
    // No new identity if a prior approval/payment still needs reconciliation. Serialize against payment in this scope.
    const start = async () => {
      assertAttempt();
      if (pendingCheckoutStore.load(pendingScope)) throw Error("Check the existing transaction before trying again.");
      pendingCheckoutStore.prepare(pendingScope);
      advanceAttempt(localStorage, attemptKey, attempt, q.existing!);
      setQ(null); setPaid(null); setAdult(false); setAck(""); setMsg(null); setAdm(null);
      refreshAttempt(v => v + 1);
    };
    acting.current = true;
    setBusy("pay");
    const run = typeof navigator !== "undefined" && navigator.locks
      ? navigator.locks.request(pendingCheckoutKey(pendingScope), { ifAvailable: true }, lock => {
        if (!lock) throw Error("Another checkout action is already in progress. Please retry.");
        return start();
      })
      : start();
    void run.catch(e => setMsg(errText(e))).finally(() => { acting.current = false; setBusy(null); });
  };
  const checkPending = () => pendingScope && act(pendingPayment?.phase === "approval" ? "approve" : "pay", () => guarded(async () => {
    setPendingPayment(null); setPendingError(null);
  }));
  const approve = () => client && q && pendingScope && act("approve", () => guarded(async () => {
    const pre = await preflight();
    if (!pre) return;
    if (pre.body.slipId !== pendingScope.selectionId) throw new Error(t("Your order or quote changed. Refresh the quote and review it again."));
    await assertWallet(pendingScope, checkoutKey);
    const args = { selectionId: pre.body.slipId, events: pre.chk.eligible.length, body: pre.body.body };
    await co.approveExact(publicClient as never, client, q.price, submitted(pendingScope, args, "approval", checkoutKey), () => assertWallet(pendingScope, checkoutKey));
    clearSubmitted(actionPending.current, checkoutKey);
  }));
  const pay = () => client && pendingScope && act("pay", () => guarded(async () => {
    const pre = await preflight();
    if (!pre) return;
    const { chk, body } = pre;
    if (body.slipId !== pendingScope.selectionId) throw new Error(t("Your order or quote changed. Refresh the quote and review it again."));
    await assertWallet(pendingScope, checkoutKey);
    const args = { selectionId: body.slipId, events: chk.eligible.length, body: body.body };
    const b = await co.buy(publicClient as never, client, args, submitted(pendingScope, args, "payment", checkoutKey), () => assertWallet(pendingScope, checkoutKey));
    completePayment(pendingScope, b, checkoutKey);
  }));
  const convertAndPay = (rate: DirectQuote) => client && address && pendingScope && act("pay", () => guarded(async () => {
    if (!orderReady) return;
    const pre = await preflight();
    if (!pre || pre.body.slipId !== job.slipId) return;
    const buyer = address as Address;
    const { chk, body } = pre;
    const orderQuote = () => checkedQuote(buyer, chk.eligible.length, body);
    const changed = () => new Error(t("Your order or quote changed. Refresh the quote and review it again."));
    const checkWallet = async () => {
      const [accounts, network] = await Promise.all([client.getAddresses(), client.getChainId()]);
      assertAttempt();
      if (accounts[0]?.toLowerCase() !== buyer.toLowerCase() || network !== CHAIN_ID || intent.current !== checkoutKey)
        throw new Error(t("Reconnect the same wallet on Ethereum to continue."));
    };
    const [latest, capabilities, block, available] = await Promise.all([
      orderQuote(), client.getCapabilities({ chainId: CHAIN_ID, account: buyer }).catch(() => null),
      publicClient.getBlock(), directCheckoutAvailable(),
    ]);
    await checkWallet();
    if (!available) throw new Error(t("Use the same wallet. Review the conversion and fees on Uniswap, then return here to confirm your Swarm order."));
    const amountToConvert = (order: co.Quote) => otherCurrency && q?.enough ? order.price : order.price - order.balance;
    const validOrder = (order: co.Quote) => order.intakeOk && order.recipientOk && !order.existing && order.price === priceFor(chk.eligible.length);
    const storageKey = "imd:funding:1:" + buyer.toLowerCase() + ":" + body.slipId;
    const resuming = !!localStorage.getItem(storageKey);
    if (!validOrder(latest) || (!resuming && (amountToConvert(latest) !== rate.amountOut || block.timestamp >= rate.expires))) throw changed();
    if (resuming || capabilities?.atomic?.status !== "ready") {
      // A submitted conversion belongs to this wallet and selection. Reconcile the receipt before ever repeating it.
      const run = async () => {
        const previous = localStorage.getItem(storageKey);
        if (previous) {
          const receipt = await publicClient.waitForTransactionReceipt({ hash: previous as Hash, timeout: 120_000 });
          if (receipt.status !== "success" || !(await orderQuote()).enough) {
            localStorage.removeItem(storageKey);
            throw changed();
          }
        } else {
          // Check storage availability before signing a conversion that might outlive this tab.
          localStorage.setItem(storageKey, ""); localStorage.removeItem(storageKey);
          if (resuming) throw changed();
          const approvals = await walletSwapApprovals(publicClient as never, buyer, rate);
          for (const call of approvals) {
            setWalletStep("Confirm the token allowance in your wallet.");
            await checkWallet();
            if ((await publicClient.getBlock()).timestamp >= rate.expires) throw changed();
            await publicClient.call({ account: buyer, ...call });
            const hash = await client.sendTransaction({ account: buyer, chain: client.chain, ...call });
            const receipt = await publicClient.waitForTransactionReceipt({ hash });
            if (receipt.status !== "success") throw changed();
          }
          const checked = await preflight();
          if (!checked || checked.body.slipId !== body.slipId) return;
          const now = await orderQuote();
          if (!validOrder(now) || amountToConvert(now) !== rate.amountOut || (await publicClient.getBlock()).timestamp >= rate.expires) throw changed();
          const swap = walletSwapCall(rate, buyer);
          setWalletStep("Confirm the conversion in your wallet.");
          await publicClient.call({ account: buyer, ...swap });
          await checkWallet();
          const hash = await client.sendTransaction({ account: buyer, chain: client.chain, ...swap });
          localStorage.setItem(storageKey, hash);
          const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
          if (receipt.status !== "success") { localStorage.removeItem(storageKey); throw changed(); }
        }
        setOtherCurrency(false);
        setConverted(true);
        const funded = await orderQuote();
        if (!validOrder(funded) || !funded.enough) throw changed();
        if (funded.needsApproval) {
          if (!await preflight()) return;
          await checkWallet();
          setWalletStep("Confirm the token allowance in your wallet.");
          const args = { selectionId: body.slipId, events: chk.eligible.length, body: body.body };
          await co.approveExact(publicClient as never, client, funded.price, submitted(pendingScope, args, "approval", checkoutKey), checkWallet);
          clearSubmitted(actionPending.current, checkoutKey);
        }
        const final = await preflight();
        if (!final || final.body.slipId !== body.slipId) return;
        await checkWallet();
        setWalletStep("Confirm the research order in your wallet.");
        const args = { selectionId: final.body.slipId, events: final.chk.eligible.length, body: final.body.body };
        const bought = await co.buy(publicClient as never, client, args, submitted(pendingScope, args, "payment", checkoutKey), checkWallet);
        completePayment(pendingScope, bought, checkoutKey);
        localStorage.removeItem(storageKey);
      };
      try {
        if (navigator.locks) await navigator.locks.request(storageKey, { ifAvailable: true }, lock => {
          if (!lock) throw new Error(t("Check My Research for this order before trying again."));
          return run();
        });
        else await run();
      } finally { setWalletStep(""); }
      return;
    }
    const calls = directOrderCalls(rate, buyer, { selectionId: body.slipId, events: chk.eligible.length, body: body.body });
    await co.assertRecipient(publicClient as never);
    await checkWallet();
    // A separate transfer to the router would be unsafe. Never permit sequential fallback.
    const bundle = await client.sendCalls({ account: buyer, chain: client.chain, calls, forceAtomic: true, experimental_fallback: false });
    const status = await client.waitForCallsStatus({ id: bundle.id, throwOnFailure: true, timeout: 180_000 });
    for (const receipt of status.receipts ?? []) {
      const real = await publicClient.getTransactionReceipt({ hash: receipt.transactionHash });
      if (real.status !== "success") continue;
      const b = co.purchasedIn(real.logs);
      if (b && b.customer.toLowerCase() === buyer.toLowerCase() && b.clientOrderId === co.clientOrderIdOf(body.slipId) && b.price === latest.price) {
        if (intent.current !== checkoutKey) return;
        setPaid({ requestId: b.requestId, block: real.blockNumber, tx: real.transactionHash });
        watchRequest(buyer, b.requestId, real.blockNumber);
        return;
      }
    }
    throw new Error(t("Check My Research for this order before trying again."));
  }));

  return (
    <div className="sheet-bg" onClick={() => !busy && onClose()}>
      <div ref={box} tabIndex={-1} className="sheet wide" role="dialog" aria-modal="true" aria-labelledby="ac-h" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2 id="ac-h">{t(n === 1 ? "Pay {p} IMD for 1 event" : "Pay {p} IMD for {n} events", { n, p: priceText(n) })}</h2><button className="x" aria-label={t("Close")} onClick={onClose} disabled={!!busy}>×</button></div>
        {live === "checking" && <p className="note" role="status">{t("Checking the checkout contract…")}</p>}
        {(live === "absent" || live === "error") && <p className="note err" role="alert">{t("The checkout contract is not on Ethereum yet, so nothing can be charged. Your selection stays saved in this browser.")}</p>}
        {live === "mismatch" && <p className="note err" role="alert">{t("The contract at the checkout address is not the published IMD PICKS checkout, so payment is closed.")}</p>}
        {!PAID_RESEARCH_OPEN ? <p className="note err" role="alert">{t("Paid research is paused while we verify report delivery and recovery.")} {t("Nothing can be charged. Your selection stays saved in this browser.")}</p>
          : !capacityOpen(cap) && <p className="note err" role="alert">{cap ? <>{t("New paid orders are paused by the operator right now. Nothing was charged. Your selection stays saved in this browser.")}{cap.reasons.length ? <span className="fine block">{t("Reason from the delivery service: {x}", { x: cap.reasons.map((x) => reasonText(t, x)).join(", ") })}</span> : null}</> : t("Checking Swarm capacity…")}</p>}
        {q && !q.recipientOk && <p className="note err" role="alert">{t(q.payTo ? "The Intake now pays the Swarm share to {a}, not the pinned Swarm treasury {b}, so payment is closed. Nothing was charged." : "The Swarm payment recipient (Intake payTo) could not be read, so payment is closed. Nothing was charged.", { a: q.payTo ?? "", b: co.SWARM_TREASURY })}</p>}
        {q && !q.intakeOk && <p className="note err" role="alert">{t("The Intake no longer sells this job for 0.5 IMD, so payment is closed. Nothing was charged.")}</p>}
        {slow && !paid && <p className="note warn" role="status">{slowMessage}</p>}
        <section aria-labelledby="ac-sel"><h3 id="ac-sel">{t("Selected events")}</h3>
          <ul className="sel-list">{slip.map((g) => <li key={g.key}>{g.label}{g.research && !isCanonicalFight(g) && <span className="fine block">{t("Added manually")} · {timeFmt(g.start)} · <a href={g.research.sourceUrl} target="_blank" rel="noreferrer">{t("Source")}</a></span>}
            {coupon ? <strong className="block">{coupon.picks[g.key]}</strong> : g.research && <strong className="block">{g.research.selection ? [g.research.market, g.research.selection, g.research.line, g.research.unit, g.research.period, g.research.settlement].filter(x => x !== undefined).join(" · ") : t("Swarm chooses the market")}</strong>}</li>)}</ul>
          {!fullCoupon && <p role="alert" className="note warn">{t("This event is past its research deadline for a selection of this size.")}</p>}</section>
        {fight && <section className="note" aria-labelledby="ac-fight">
          <h3 id="ac-fight">{t("Main card")} · <time dateTime={featuredFight.start}>{timeFmt(featuredFight.start)}</time></h3>
          <p>{t("The boxing deadline uses the promoter’s main card start. The exact fight time may vary.")} <a href={featuredFight.sourceUrl} target="_blank" rel="noreferrer">{t("Official card schedule")}</a></p>
          <p className="fine">{t("The Swarm checks this fight independently and may withhold a pick if evidence is insufficient. The fight is excluded from automatic grading and the verified record.")}</p>
        </section>}
        {manual && <section className="note" aria-labelledby="ac-research"><h3 id="ac-research">{t("Unlisted-event research")}</h3>
          <p>{t("The Swarm independently checks manually added events. If it cannot verify the details, it may return insufficient evidence without a prediction.")}</p>
          <p className="fine">{t("Manual events use the times you entered. Copied odds are unverified. Manual events are excluded from automatic grading and the verified record.")}</p>
        </section>}
        {!!requestErrors.length && <p className="note err" role="alert">{requestErrors.map(error => t(error)).join(" ")}</p>}
        {q?.existing && <p className="note" role="status">{t("You already ordered research for this exact selection. That order and its report are unchanged.")} <button className="btn small ghost" disabled={!!busy || !!pendingPayment || !!pendingError || !!attemptError} onClick={freshOrder}>{t("Request fresh research as a new order")}</button> <span className="fine block">{t("A fresh request is a new paid order with its own request id. It is never sent automatically.")}</span></p>}
        {!requestErrors.length && !job.fits && <p className="note err" role="alert">{t("This selection is too long for one Swarm job. Remove an event and try again.")}</p>}
        <dl className="facts">
          <div><dt>{t(n === 1 ? "Complete analysis of 1 event" : "Complete analysis of {n} events", { n })}</dt><dd className="num">{priceText(n)} IMD</dd></div>
          {address && <div><dt>{t("Your IMD balance")}</dt><dd className="num">{fmt(q?.balance ?? balance, 18, 3)} IMD</dd></div>}
        </dl>
        {adm && !adm.ok && (adm.unavailable ? <p className="note warn" role="status">{t("Live admission check unavailable. Nothing was charged.")} <span className="fine">{t("You can still preview this checkout; payment opens when the live check answers for this exact job.")}</span></p>
          : <p className="note err" role="alert">{t("The Swarm's admission check refused this job, so nothing was charged: {x}", { x: adm.reason ?? "" })}</p>)}
        {adm?.ok && adm.live && <p className="fine">{t("Admission check passed for this exact job.")}</p>}
        <p className="fine">{t("Payment is final. There is no refund if the Swarm refuses the job or does not deliver. The same order cannot be charged twice from this wallet.")}</p>
        {!researchMode && readAt && <p className="fine">{t(automatic ? "Odds checked {d}. Bookmaker prices refresh automatically when your research request and IMD fee stay the same." : "Odds last checked {d}. They are rechecked when you pay; only a changed start, line or price asks you to confirm again.", { d: new Date(readAt).toLocaleString() })}</p>}
        <p className="fine">{n > 0 && due && t("Estimated delivery about {m} min after payment", { m: delivery.estimatedDeliveryMin })}</p>
        {risky.length > 0 && !paid && <div className="note warn" role="status"><p>{t("Delivery risk: the report may arrive close to the start of {x}.", { x: risky.map((g) => g.label).join(", ") })}</p>
          <label className="check"><input type="checkbox" checked={ack === riskKey} onChange={(e) => setAck(e.target.checked ? riskKey : "")} /> {t("I understand the report could arrive late for these events.")}</label></div>}
        {revised && !paid && <div ref={review} className="note warn" role="alert" tabIndex={-1}>
          <strong>{t("Your selection changed while checkout was open.")}</strong>
          <ul>{revised.map((line, i) => <li key={i}>{line}</li>)}</ul>
          <span>{t(coupon || !n ? "Return to your selection to review these changes." : "Review these changes, then press the button below to continue.")}</span>
        </div>}
        {paid ? <JobProgress requestId={paid.requestId} block={paid.block} tx={paid.tx} onOpen={onClose} />
          : !address ? <button className="btn primary block" onClick={() => openSheet(true)}>{t("Connect a wallet to pay")}</button>
          : !supportedNetwork ? <>
            <button className="btn primary block" onClick={() => void doSwitch()} disabled={switching}>{t("Switch to Ethereum")}</button>
            {switchErr && <p className="note err" role="alert">{/declined|4001|reject|denied/i.test(switchErr) ? t("Request declined in the wallet. Switch to Ethereum to continue.") : switchErr}</p>}
          </>
          : <>
            {open && !q && quoteError && <div className="note err" role="alert">{t(quoteError)} <button className="btn ghost small" type="button" onClick={refreshOrder}>{t("Retry")}</button></div>}
            {open && !q && !quoteError && n > 0 && <p className="note" role="status">{orderProgress
              ? t("Checking previous orders to prevent a duplicate payment ({n}/{total})…", { n: orderProgress.checked, total: orderProgress.total })
              : t("Checking your order on Ethereum…")}</p>}
            <label className="check"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> {t("I am of legal age where I live and understand the report is analysis, not a guarantee.")}</label>
            {chainId === CHAIN_ID && q?.enough && orderReady && <button className="btn ghost" type="button" disabled={!!busy} onClick={() => setOtherCurrency(v => !v)}>{t(otherCurrency ? "Pay with IMD" : "Pay with another currency")}</button>}
            {q && (!q.enough || otherCurrency || !!ethOrigin(chainId)) && (orderReady
              ? <OrderFunding key={`${address}-${job.slipId}-${q.price - q.balance}`} missing={q.enough ? q.price : q.price - q.balance} refresh={refreshOrder}
                  wallet={client} customer={address} purchase={convertAndPay} busy={!!busy}
                  solOrder={{ selection: job.slipId, cutoff: Math.min(...slip.map(g => Date.parse(g.start))) - delivery.leadMin * 60_000,
                    bodyBytes: new TextEncoder().encode(job.body).length, check: checkFundingOrder }} />
              : !q.enough && <p className="fine">{t("You need {x} IMD.", { x: formatEther(q.price - q.balance) })}</p>)}
            {chainId === CHAIN_ID && !otherCurrency && q?.enough !== false && (q?.needsApproval
              ? <>
                {/* V16.4 revision: network, full spender and exact allowance stay in view right above the approval. */}
                <dl className="facts approve-facts" aria-label={t("What this approval allows")}>
                  <div><dt>{t("Network")}</dt><dd>{t("Ethereum Mainnet (chain 1)")}</dd></div>
                  <div><dt>{t("Spender (IMD PICKS checkout contract)")}</dt><dd className="addr"><a href={etherscan("address", co.CHECKOUT)} target="_blank" rel="noreferrer">{co.CHECKOUT}</a></dd></div>
                  <div><dt>{t("Allowance")}</dt><dd className="num">{t("{p} IMD, this payment only", { p: imd(q.price) })}</dd></div>
                </dl>
                <button className="btn primary block" disabled={!canPay || !!busy} onClick={approve}>{t(checkingPicks ? "Checking selected events and Swarm availability…" : busy === "approve" ? "Waiting for your wallet…" : "Allow exactly {p} IMD for this payment", { p: imd(q.price) })}</button>
              </>
              : <button className="btn primary block" disabled={!canPay || !!busy} onClick={pay}>{t(checkingPicks ? "Checking selected events and Swarm availability…" : busy === "pay" ? "Waiting for your wallet…" : "Pay {p} IMD and start the Swarm", { p: priceText(n) })}</button>)}
          </>}
        {converted && !paid && <p className="fine" role="status">{t("Conversion complete. Your IMD is in your wallet. Confirm the report order to start research.")}</p>}
        {walletStep && busy && <p className="note" role="status">{t(walletStep)}</p>}
        {pendingPayment && <div className="note" role="status">
          {!(transactionError?.status === "unmatched" && transactionError.tx.toLowerCase() === pendingPayment.tx.toLowerCase()) && <p>{t(pendingPayment.phase === "approval" ? "Approval submitted. Its status is not confirmed yet. Check this transaction before trying again." : "Payment submitted. Its status is not confirmed yet. Check this transaction before trying again.")}</p>}
          <p className="wrap-row"><button className="btn ghost small" type="button" disabled={!!busy} onClick={checkPending}>{t(busy ? "Checking transaction status…" : "Check transaction status")}</button>
            <a href={etherscan("tx", pendingPayment.tx)} target="_blank" rel="noreferrer">{t("View transaction on Etherscan")}</a></p>
          {memoryOnly && <p className="fine">{t("This transaction is saved only for this open page. Keep it open until its status is confirmed.")}</p>}
        </div>}
        {attemptError && <p className="note err" role="alert">{t(attemptError)}</p>}
        {pendingError && <p className="note err" role="alert">{t(pendingError)}</p>}
        {msg && <p className="note err" role="alert">{t(msg)}</p>}
        {transactionError && transactionError.tx !== pendingPayment?.tx && <p className="fine"><a href={etherscan("tx", transactionError.tx)} target="_blank" rel="noreferrer">{t("View transaction on Etherscan")}</a></p>}
        <details className="fees">
          <summary>{t("Fee breakdown")}</summary>
          <TierTable n={n} compact />
          <p className="fine">{t("One transaction pays {p} IMD: 0.5 IMD buys the Swarm job, {b} IMD is burned and {d} IMD goes to each developer wallet. If any part fails, the IMD payment reverts; Ethereum network fees still apply.", { p: imd(s.price), b: imd(s.burn), d: imd(s.wallet1) })}</p>
          <p className="fine">{t("Checkout contract")} <a href={etherscan("address", co.CHECKOUT)} target="_blank" rel="noreferrer">{short(co.CHECKOUT)}</a></p>
        </details>
      </div>
    </div>
  );
}

/** The request ids of a wallet's checkout orders (contract storage), for My Research. Empty until the contract is live. */
export function useCheckoutOrderIds(address?: Address | null) {
  const live = useCheckoutLive();
  const [ids, setIds] = useState<Hash[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!address || live !== "verified") { setIds([]); return; }
    let active = true;
    setIds([]);
    co.orderIdsOf(checkoutReader as never, address).then(ids => { if (active) setIds(ids); }, () => {});
    return () => { active = false; };
  }, [address, live, tick]);
  return { ids, reload: () => setTick((x) => x + 1) };
}

/** #/admin: the one-time, permissionless deployment of the checkout contract at its fixed address. English only, like the other operator cards. */
export function ActivationCard() {
  const live = useCheckoutLive();
  const { address, chainId, client, openSheet, switchChain } = useWallet();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [tx, setTx] = useState<Hash | null>(null);
  const deploy = async () => {
    if (!client?.account) return;
    setBusy(true); setMsg(null);
    try {
      const d = co.deploymentTx();
      const h = await client.sendTransaction({ account: client.account, chain: client.chain, to: d.to, data: d.data, value: 0n });
      setTx(h);
      const r = await publicClient.waitForTransactionReceipt({ hash: h });
      setMsg(r.status === "success" ? "Deployed." : "The deployment transaction reverted.");
      await refreshLive(true);
    } catch (e) { setMsg(errText(e)); } finally { setBusy(false); }
  };
  return (
    <section className="card stack" aria-labelledby="act-h">
      <h2 id="act-h">Checkout contract (V14)</h2>
      <dl className="facts">
        <div><dt>Address</dt><dd><a href={etherscan("address", co.CHECKOUT)} target="_blank" rel="noreferrer">{short(co.CHECKOUT)}</a></dd></div>
        <div><dt>Status</dt><dd>{live === "verified" ? "live: code matches the committed build" : live === "absent" ? "not deployed yet" : live === "mismatch" ? "code does not match: payment stays closed" : live === "error" ? "Ethereum could not be read" : "checking…"}</dd></div>
        <div><dt>Expected runtime hash</dt><dd className="num">{short(co.RUNTIME_HASH)}</dd></div>
      </dl>
      {live === "absent" && <>
        <p className="fine">The contract has no owner. One transaction from any wallet deploys it at this exact address through the deterministic deployment proxy {short(co.CREATE2_PROXY)}. It costs gas only (about 1.4 million gas), no IMD. Checkout opens on this site as soon as it confirms.</p>
        {!address ? <button className="btn primary" onClick={() => openSheet(true)}>Connect wallet</button>
          : chainId !== CHAIN_ID ? <button className="btn primary" onClick={switchChain}>Switch to Ethereum</button>
          : <button className="btn primary" disabled={busy} onClick={deploy}>{busy ? "Waiting for your wallet…" : "Deploy the checkout contract"}</button>}
      </>}
      {tx && <p className="fine"><a href={etherscan("tx", tx)} target="_blank" rel="noreferrer">{short(tx)}</a></p>}
      {msg && <p className="note" role="status">{msg}</p>}
    </section>
  );
}
