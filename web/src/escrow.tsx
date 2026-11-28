/**
 * Escrow checkout (ImdPicksEscrow). Used instead of the four-transfer checkout once an authorized deployment sets
 * VITE_IMD_ESCROW at build time; until then ESCROW is null and the existing checkout stays in place unchanged.
 * Customers see: selected events, wallet balance, 1 IMD plus gas, payment status, Swarm progress, the report, and the
 * refund / free-retry state. The internal allocation is shown only on #/admin (EscrowLedger).
 */
import { useEffect, useRef, useState } from "react";
import { formatEther, type Address, type Hash } from "viem";
import { CHAIN_ID, ESCROW, PAID_RESEARCH_OPEN, errText, etherscan, publicClient, short } from "./config";
import * as sdk from "./engine/sdk";
import { liveSlip, useSlip } from "./games";
import { useQuestion } from "./prefs";
import { getFeedback } from "./swarm";
import { jobBody } from "./orders";
import { fmt, useDialog, useWallet } from "./wallet";
import { getLang, useT } from "./i18n";

export type View = {
  phase: sdk.Phase; order: sdk.EscrowOrder | null; reportHref?: string; refundInHours?: number; paidBefore?: boolean;
};

/** What each phase says. Pure, so render tests can cover every state without a chain. */
export function EscrowStatus({ v, busy, onRefund, onRetry }: { v: View; busy: boolean; onRefund: () => void; onRetry: () => void }) {
  const t = useT();
  const o = v.order;
  const stage = (done: boolean, active: boolean, label: string) => <li className={`stage${done ? " done" : active ? " active" : ""}`}><span className="pip" aria-hidden="true" /><span>{t(label)}</span></li>;
  const paid = !!o && o.status !== "None";
  const ready = v.phase === "report-ready" || v.phase === "complete";
  return (
    <section aria-labelledby="esc-st" className="stack">
      <h3 id="esc-st">{t("Payment status")}</h3>
      {v.paidBefore && <p className="note" role="status">{t("This selection is already paid. Its status is shown below; it cannot be charged twice.")}</p>}
      <ol className="stages">
        {stage(paid, false, "Payment of 1 IMD")}
        {stage(ready || v.phase === "failed" || v.phase === "refund-available" || v.phase === "refunded", paid && (v.phase === "researching" || v.phase === "retry-running"), "Swarm research running")}
        {stage(ready, false, "Report ready")}
      </ol>
      {(v.phase === "researching") && <p className="note ok" role="status">{t("Payment received. The Swarm is researching your events. You can close this window; the order is saved on Ethereum.")}{v.refundInHours ? ` ${t("A refund opens in {h} hours if no report arrives.", { h: v.refundInHours })}` : ""}</p>}
      {v.phase === "retry-running" && <p className="note ok" role="status">{t("The free second run is in progress.")}</p>}
      {ready && <p className="note ok" role="status">{t("The report is ready.")} {v.reportHref && <a className="btn small primary" href={v.reportHref}>{t("Open the report")}</a>}</p>}
      {v.phase === "failed" && <div className="note err" role="alert"><p>{t("The Swarm could not complete this research. Get 0.5 IMD back, or run the research again for free.")}</p>
        <div className="row-actions wrap-row"><button className="btn small primary" disabled={busy} onClick={onRefund}>{t("Get 0.5 IMD back")}</button><button className="btn small ghost" disabled={busy} onClick={onRetry}>{t("Run again for free")}</button></div></div>}
      {v.phase === "refund-available" && (o && o.escrow > 0n
        ? <div className="note err" role="alert"><p>{t("No report after 3 days. You can get 0.5 IMD back now.")}</p><button className="btn small primary" disabled={busy} onClick={onRefund}>{t("Get 0.5 IMD back")}</button></div>
        : <p className="note err" role="status">{t("The second run also failed, and its cost was covered by your original payment. Nothing more can be refunded.")}</p>)}
      {v.phase === "refunded" && <p className="note" role="status">{t("Refunded: 0.5 IMD returned to your wallet.")}</p>}
      {o && paid && <p className="fine">{t("Order {id}", { id: short(o.orderId) })} · {t("Swarm task {id}", { id: short(o.requestId) })}</p>}
    </section>
  );
}

export function EscrowCheckout({ onClose }: { onClose: () => void }) {
  const t = useT();
  const escrow = ESCROW as Address;
  const slip = liveSlip(useSlip());
  const { address, chainId, balance, client, openSheet, switchChain, refresh } = useWallet();
  const question = useQuestion();
  const job = jobBody(slip, question, getFeedback(), getLang());
  const [bad, setBad] = useState<string[] | null>(null);
  const [q, setQ] = useState<Awaited<ReturnType<typeof sdk.quote>> | null>(null);
  const [found, setFound] = useState<Awaited<ReturnType<typeof sdk.findOrder>> | null>(null);
  const [paidBlock, setPaidBlock] = useState<bigint | null>(null);
  const [busy, setBusy] = useState<"approve" | "pay" | "refund" | "retry" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [adult, setAdult] = useState(false);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const box = useRef<HTMLDivElement>(null);
  useDialog(box);

  useEffect(() => { sdk.verifyEscrow(publicClient, escrow).then(setBad).catch((e) => setBad([errText(e)])); }, [escrow]);
  const load = async () => {
    if (!address) return;
    const [qq, f] = await Promise.all([sdk.quote(publicClient, escrow, address), sdk.findOrder(publicClient, escrow, address, job.slipId)]);
    setQ(qq); setFound(f); setNow(Math.floor(Date.now() / 1000));
    if (f.latest && f.latest.status !== "None" && paidBlock === null) {
      const logs = await publicClient.getContractEvents({ address: escrow, abi: sdk.escrowAbi, eventName: "OrderPaid", args: { orderId: f.latest.orderId }, fromBlock: 0n }).catch(() => []);
      if (logs[0]?.blockNumber) setPaidBlock(logs[0].blockNumber);
    }
  };
  useEffect(() => { load().catch((e) => setMsg(errText(e))); }, [address, job.slipId]); // eslint-disable-line
  // Poll while the Swarm is working, so progress and the report appear without a reload.
  const ph = sdk.phaseOf(found?.latest ?? null, now);
  useEffect(() => {
    if (ph !== "researching" && ph !== "retry-running") return;
    const id = setInterval(() => load().catch(() => {}), 20_000);
    return () => clearInterval(id);
  }, [ph]); // eslint-disable-line
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [busy, onClose]);

  const act = async (kind: NonNullable<typeof busy>, fn: () => Promise<unknown>) => {
    setBusy(kind); setMsg(null);
    try { await fn(); } catch (e) { setMsg(errText(e)); } finally { setBusy(null); refresh(); await load().catch(() => {}); }
  };
  const o = found?.latest ?? null;
  const verified = bad !== null && bad.length === 0;
  const canPay = PAID_RESEARCH_OPEN && verified && !!found?.canPay && !!q?.priceFits && !!q?.enoughImd && adult && slip.length > 0 && slip.length <= sdk.MAX_EVENTS;
  const view: View = {
    phase: ph, order: o, paidBefore: !!o && o.status !== "None" && o.status !== "Refunded" && busy !== "pay",
    reportHref: o && paidBlock ? `#/research/${o.requestId}/${paidBlock}` : undefined,
    refundInHours: o && ph === "researching" ? Math.ceil(sdk.refundOpensIn(o, now) / 3600) : undefined,
  };
  return (
    <div className="sheet-bg" onClick={() => !busy && onClose()}>
      <div ref={box} tabIndex={-1} className="sheet wide" role="dialog" aria-modal="true" aria-labelledby="esc-h" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2 id="esc-h">{!PAID_RESEARCH_OPEN ? t("Checkout preview") : t(slip.length === 1 ? "Pay 1 IMD for 1 event" : "Pay 1 IMD for {n} events", { n: slip.length })}</h2><button className="x" aria-label={t("Close")} onClick={onClose} disabled={!!busy}>×</button></div>
        {!PAID_RESEARCH_OPEN && <p className="note err" role="alert">{t("Paid research is paused while we verify report delivery and recovery.")} {t("Nothing can be charged. Your selection stays saved in this browser.")}</p>}
        {bad && bad.length > 0 && <p className="note err" role="alert">{t("The payment contract did not verify, so payment is closed: {e}", { e: bad.join("; ") })}</p>}
        <section aria-labelledby="esc-sel"><h3 id="esc-sel">{t("Selected events")}</h3>
          <ul className="sel-list">{slip.map((g) => <li key={g.key}>{g.label}</li>)}</ul></section>
        <dl className="facts">
          <div><dt>{t(slip.length === 1 ? "Complete analysis of 1 event" : "Complete analysis of {n} events", { n: slip.length })}</dt><dd className="num">1 IMD</dd></div>
          <div><dt>{t("Ethereum gas, estimated, paid to the network")}</dt><dd className="num">{q ? `${Number(formatEther(q.gasWei)).toFixed(5)} ETH` : "…"}</dd></div>
          {address && <div><dt>{t("Your IMD balance")}</dt><dd className="num">{fmt(q?.balance ?? balance, 18, 3)} IMD</dd></div>}
        </dl>
        {address && !found && <p className="note" role="status">{t("Checking your order on Ethereum…")}</p>}
        {o && o.status !== "None" && o.status !== "Refunded" ? <EscrowStatus v={view} busy={!!busy}
          onRefund={() => client && act("refund", () => sdk.refund(publicClient, client, escrow, o.orderId))}
          onRetry={() => client && act("retry", () => sdk.retry(publicClient, client, escrow, o.orderId, job.body))} />
          : !address ? <button className="btn primary block" onClick={() => openSheet(true)}>{t("Connect a wallet to pay")}</button>
          : chainId !== CHAIN_ID ? <button className="btn primary block" onClick={switchChain}>{t("Switch to Ethereum")}</button>
          : <>
            {o?.status === "Refunded" && <EscrowStatus v={{ ...view, paidBefore: false }} busy={!!busy} onRefund={() => {}} onRetry={() => {}} />}
            {q && !q.enoughImd && <p className="note err">{t("You need {x} IMD.", { x: formatEther(sdk.EXPECTED.PRICE - q.balance) })} <a className="btn small primary" href="#/swap" onClick={onClose}>{t("Buy IMD")}</a></p>}
            <label className="check"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> {t("I am of legal age where I live and understand the report is analysis, not a guarantee.")}</label>
            {q?.needsApproval
              ? <button className="btn primary block" disabled={!canPay || !!busy} onClick={() => client && act("approve", () => sdk.approveExact(publicClient, client, escrow))}>{t(busy === "approve" ? "Waiting for your wallet…" : "Allow exactly 1 IMD for this payment")}</button>
              : <button className="btn primary block" disabled={!canPay || !!busy} onClick={() => client && found && act("pay", async () => { const p = await sdk.pay(publicClient, client, escrow, { clientOrderId: found.nextClientOrderId, events: slip.length, body: job.body }); setPaidBlock(p.block); })}>{t(busy === "pay" ? "Waiting for your wallet…" : "Pay 1 IMD and start the Swarm")}</button>}
          </>}
        {msg && <p className="note err" role="alert">{t(msg)}</p>}
        <p className="fine">{t("If the Swarm fails or sends no report within 3 days, 0.5 IMD is refundable. The other half pays for the Swarm job as it starts.")} <a href={etherscan("address", escrow ?? "")} target="_blank" rel="noreferrer">{short(escrow ?? "0x0000000000")}</a></p>
      </div>
    </div>
  );
}

/** Internal developer accounting for the escrow (shown on #/admin after the operator signature). English, internal. */
export function EscrowLedger() {
  const [d, setD] = useState<{ acc: Awaited<ReturnType<typeof sdk.accounting>>; events: sdk.EscrowEvent[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!ESCROW) return;
    const e = ESCROW;
    (async () => {
      const head = await publicClient.getBlockNumber();
      const acc = await sdk.accounting(publicClient, e);
      const events = await sdk.escrowEvents(publicClient, e, head > 50_000n ? head - 50_000n : 0n, head);
      setD({ acc, events });
    })().catch((x) => setErr(errText(x)));
  }, []);
  const imd = (v: bigint) => Number(formatEther(v)).toLocaleString(undefined, { maximumFractionDigits: 3 });
  if (!ESCROW) return <section className="card"><h2>Payment engine (escrow)</h2><p className="muted">Not deployed. ImdPicksEscrow is source-only in this export; after an authorized deployment, build with VITE_IMD_ESCROW set to its address and this ledger reads its totals and events.</p></section>;
  return (
    <section className="card stack">
      <h2>Payment engine (escrow) · {short(ESCROW)}</h2>
      {err && <p className="note err" role="alert">Could not read the escrow: {err}</p>}
      {!d && !err && <p className="muted" role="status">Reading the escrow on Ethereum…</p>}
      {d && <>
        <p className={`note ${d.acc.reconciles ? "ok" : "err"}`}>{d.acc.reconciles ? "Reconciles exactly: paid = Swarm + burned + wallet 1 + wallet 2 + refunds + escrowed, and the balance covers the escrow." : "Does not reconcile. Investigate before anything else."}</p>
        <dl className="facts">
          {([["Paid by customers", d.acc.totalPaid], ["Swarm research funded", d.acc.totalSwarmFunded], ["Burned", d.acc.totalBurned], ["Wallet 1 rewards", d.acc.totalWallet1], ["Wallet 2 rewards", d.acc.totalWallet2], ["Refunded to customers", d.acc.totalRefunded], ["Held in escrow now", d.acc.totalEscrowed], ["Contract IMD balance", d.acc.balance]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="num">{imd(v)} IMD</dd></div>)}
        </dl>
        <h3>Transaction history (last 50,000 blocks)</h3>
        <ul className="history">{d.events.slice().reverse().map((e) => <li key={`${e.tx}:${e.logIndex}`} className="hist-row card"><span className="hist-main"><span>{e.name.replace(/^Order/, "")} · {short(e.orderId as Hash)}</span><span className="fine">block {e.block.toString()}</span></span><a href={etherscan("tx", e.tx)} target="_blank" rel="noreferrer">Etherscan</a></li>)}</ul>
      </>}
    </section>
  );
}
