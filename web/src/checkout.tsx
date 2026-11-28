import { useEffect, useRef, useState } from "react";
import { formatEther, type Hash } from "viem";
import { BURN, BURN_SHARE, CHAIN_ID, DEVELOPER, DEV_SHARE, IMD, INTAKE, JOB_ACTION, PRICE, SWARM_SHARE, erc20Abi, errText, etherscan, intakeAbi, publicClient, short } from "./config";
import { liveSlip, useSlip, clearSlip } from "./games";
import { setQuestion, useQuestion } from "./prefs";
import { discardUnseen, findOnchainDuplicate, getOrder, imdMoved, jobBody, nonceOf, reconcileOrder, requestReceiptOk, requestedIn, saveOrder, type Order, type StepId } from "./orders";
import { fmt, useDialog, useWallet } from "./wallet";

type Check = { ok: boolean; note: string; price?: bigint };
/** Reads the Intake's live price for job.open in IMD: 0.50 IMD must cover it, or payment stays closed. */
export async function verifySwarmBudget(): Promise<Check> {
  try {
    // Bounded: if Ethereum cannot be read within 25 s, payment stays closed and the dialog says so instead of spinning.
    const [price, dec, sym] = await Promise.race([Promise.all([
      publicClient.readContract({ address: INTAKE, abi: intakeAbi, functionName: "priceOf", args: [JOB_ACTION, IMD] }),
      publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "decimals" }),
      publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "symbol" }),
    ]), new Promise<never>((_, no) => setTimeout(() => no(new Error("Ethereum did not answer within 25 seconds. Close and reopen checkout to try again; nothing was charged.")), 25_000))]);
    if (dec !== 18 || sym !== "IMD") return { ok: false, note: "The IMD token did not verify (decimals or symbol changed). Payment is paused." };
    if (price === 0n) return { ok: false, note: "The Intake is not selling Swarm jobs for IMD right now. Payment is paused." };
    if (price > SWARM_SHARE) return { ok: false, price, note: `The Swarm Intake now charges more per job (${formatEther(price)} IMD) than this analysis can fund, so payment is paused and nothing can be charged.` };
    return { ok: true, price, note: "Verified on Ethereum just now: the Swarm Intake accepts this job at its current price, so payment is open." };
  } catch (e) { return { ok: false, note: `The Swarm price could not be read: ${errText(e)}` }; }
}

const PENDING = "An earlier transaction from this payment is still waiting for its block. Nothing more is sent until it confirms; try again in a minute.";
const UNKNOWN = "Ethereum could not be read to verify an earlier transaction from this payment, so its hash is kept and nothing was sent. Retry the check in a minute.";
const UNSEEN = "Ethereum does not know an earlier transaction from this payment yet, and nothing proves it was dropped, so its hash is kept and nothing was sent. If your wallet still shows it pending, wait. Only if you cancelled or rejected it in your wallet, discard it below.";
type Unverified = { step: StepId; state: "unknown" | "unseen" }[];
const NAME: Record<StepId, string> = { swarm: "Swarm request", dev: "second payment transfer", burn: "third payment transfer" };
type Step = "approve" | "swarm" | "dev" | "burn";
const LABEL: Record<Step, string> = { approve: "Allow the Swarm Intake to take its part of the payment, nothing more", swarm: "Open the Swarm research job (payment 1 of 3)", dev: "Complete payment (2 of 3)", burn: "Complete payment (3 of 3)" };

export function Checkout({ onClose, onPaid }: { onClose: () => void; onPaid: (slipId: string) => void }) {
  const slip = liveSlip(useSlip());
  const { address, chainId, balance, client, openSheet, switchChain, refresh, wallet } = useWallet();
  const [check, setCheck] = useState<Check | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [allowance, setAllowance] = useState<bigint | null>(null);
  const [busy, setBusy] = useState<Step | "dup" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [adult, setAdult] = useState(false);
  const [gas, setGas] = useState<bigint | null>(null);
  const [unseen, setUnseen] = useState<StepId[]>([]);
  const lock = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  useDialog(box);
  const question = useQuestion();
  const job = jobBody(slip, question);

  useEffect(() => { verifySwarmBudget().then(setCheck); publicClient.getGasPrice().then(setGas).catch(() => {}); }, []);
  useEffect(() => {
    if (!address) return;
    const saved = getOrder(job.slipId, address, job.legacyId) ?? null;
    setOrder(saved);
    // A saved hash is not a payment: re-read every one from its receipt before showing a step as done.
    if (saved && (saved.requestTx && !saved.requestOk || saved.devTx && !saved.devOk || saved.burnTx && !saved.burnOk)) {
      reconcileOrder(saved).then(({ order: n, pending, unverified }) => { saveOrder(n); setOrder(n); note(pending.length > 0, unverified); }).catch(() => setMsg(UNKNOWN));
    }
    publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "allowance", args: [address, INTAKE] }).then(setAllowance).catch(() => {});
  }, [address, job.slipId]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && !document.querySelector(".wallet-sheet") && onClose(); /* the wallet sheet on top closes first */ addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [busy, onClose]);

  const paidSoFar = (order?.requestOk ? SWARM_SHARE : 0n) + (order?.devOk ? DEV_SHARE : 0n) + (order?.burnOk ? BURN_SHARE : 0n);
  const owed = PRICE - paidSoFar;
  const short_ = balance !== null && balance < owed;
  const steps: Step[] = ["approve", "swarm", "dev", "burn"];
  const pendingOf = (s: Step) => (s === "swarm" ? !!order?.requestTx && !order.requestOk : s === "dev" ? !!order?.devTx && !order.devOk : s === "burn" ? !!order?.burnTx && !order.burnOk : false);
  const doneOf = (s: Step) => s === "approve" ? !!order?.requestOk || (allowance ?? 0n) >= SWARM_SHARE : s === "swarm" ? !!order?.requestOk : s === "dev" ? !!order?.devOk : !!order?.burnOk;
  const next = steps.find((s) => !doneOf(s));
  const blocked = !check?.ok || !address || chainId !== CHAIN_ID || short_ || !adult || slip.length === 0;
  // Gas: approve ~46k, Intake.request ~90k + 16 gas per body byte + 2.1k per 32 bytes stored in the log, two transfers ~40k each.
  const gasUnits = (next === "approve" ? 46_000n : 0n) + (order?.requestOk ? 0n : 90_000n + BigInt(job.body.length) * 25n) + (order?.devOk ? 0n : 40_000n) + (order?.burnOk ? 0n : 40_000n);

  /** Says why nothing was sent, and lists the never-seen hashes the visitor may discard. Returns true when sending must stop. */
  function note(pending: boolean, unverified: Unverified) {
    setUnseen(unverified.filter((u) => u.state === "unseen").map((u) => u.step));
    if (pending) { setMsg(PENDING); return true; }
    if (unverified.some((u) => u.state === "unknown")) { setMsg(UNKNOWN); return true; }
    if (unverified.length) { setMsg(UNSEEN); return true; }
    return false;
  }
  function discard(step: StepId) {
    if (!order) return;
    const n = discardUnseen(order, step); saveOrder(n); setOrder(n); setUnseen((u) => u.filter((x) => x !== step)); setMsg(null);
  }
  const ask = (h: Hash) => (client!.request as unknown as (a: { method: string; params: unknown[] }) => Promise<unknown>)({ method: "eth_getTransactionByHash", params: [h] });

  async function run() {
    if (lock.current || !client || !address) return;
    lock.current = true; setMsg(null);
    let o: Order = order ?? { slipId: job.slipId, payer: address, games: job.games, createdAt: Date.now() };
    const save = (p: Partial<Order>) => { o = { ...o, ...p }; saveOrder(o); setOrder(o); };
    try {
      // 1. Every hash saved before a reload is re-read from Ethereum. Pending stays pending; reverted or dropped is cleared.
      if (o.requestTx && !o.requestOk || o.devTx && !o.devOk || o.burnTx && !o.burnOk) {
        setBusy("dup");
        // A lookup that fails rejects here: the saved hashes stay as they are and nothing is sent.
        const { order: n, pending, unverified } = await reconcileOrder(o).catch(() => { throw new Error(UNKNOWN); });
        save(n);
        if (note(pending.length > 0, unverified)) return;
      }
      // 2. The same selection already paid from this wallet, in any earlier transaction, is never paid again.
      if (!o.requestOk) {
        setBusy("dup");
        const dup = await findOnchainDuplicate(address, job.slipId, job.legacyId).catch((e) => { throw new Error(`Earlier payments could not be checked, so nothing was charged. ${errText(e)}`); });
        if (dup) { save({ requestTx: dup.tx, requestId: dup.requestId, requestOk: true, ...(dup.devTx && !o.devOk ? { devTx: dup.devTx, devOk: true } : {}), ...(dup.burnTx && !o.burnOk ? { burnTx: dup.burnTx, burnOk: true } : {}) }); setMsg("This selection was already paid from this wallet. It was not charged again."); }
      }
      if (!o.requestOk) {
        const al = await publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "allowance", args: [address, INTAKE] });
        if (al < SWARM_SHARE) {
          setBusy("approve");
          const h = await client.writeContract({ chain: client.chain, account: address, address: IMD, abi: erc20Abi, functionName: "approve", args: [INTAKE, SWARM_SHARE] });
          save({ approveTx: h });
          const r = await publicClient.waitForTransactionReceipt({ hash: h });
          if (r.status !== "success") throw new Error("The approval reverted.");
          setAllowance(SWARM_SHARE);
        }
        setBusy("swarm");
        const fresh = await verifySwarmBudget();
        if (!fresh.ok) throw new Error(fresh.note);
        const h = await client.writeContract({ chain: client.chain, account: address, address: INTAKE, abi: intakeAbi, functionName: "request",
          args: [JOB_ACTION, `0x${Array.from(new TextEncoder().encode(job.body), (b) => b.toString(16).padStart(2, "0")).join("")}`, { target: "0x0000000000000000000000000000000000000000", selector: "0x00000000" }, IMD, SWARM_SHARE] });
        save({ requestTx: h, requestOk: false });
        nonceOf(h, ask).then((nc) => nc !== undefined && save({ nonces: { ...o.nonces, swarm: nc } }));
        const r = await publicClient.waitForTransactionReceipt({ hash: h });
        if (r.status !== "success" || !requestedIn(r)) { save({ requestTx: undefined }); throw new Error("The Swarm request reverted. Nothing else was charged."); }
        if (!(await requestReceiptOk(r, address))) throw new Error("The Swarm payment did not verify on-chain. Nothing else was charged.");
        save({ requestId: requestedIn(r)!.args.requestId as Hash, requestOk: true });
      }
      // 3. Only now, with the Swarm job confirmed, the developer and burn transfers.
      if (!o.requestOk) throw new Error("The Swarm job is not confirmed, so nothing else was sent.");
      for (const [step, to, amt, field, ok] of [["dev", DEVELOPER, DEV_SHARE, "devTx", "devOk"], ["burn", BURN, BURN_SHARE, "burnTx", "burnOk"]] as const) {
        if (o[ok]) continue;
        setBusy(step);
        // The request id rides after the transfer arguments, so the transaction itself says which analysis it pays for.
        const h = await client.writeContract({ chain: client.chain, account: address, address: IMD, abi: erc20Abi, functionName: "transfer", args: [to, amt], ...(o.requestId ? { dataSuffix: o.requestId } : {}) });
        save({ [field]: h, [ok]: false });
        nonceOf(h, ask).then((nc) => nc !== undefined && save({ nonces: { ...o.nonces, [step]: nc } }));
        const r = await publicClient.waitForTransactionReceipt({ hash: h });
        if (r.status !== "success" || imdMoved(r, address, to) !== amt) { save({ [field]: undefined }); throw new Error(`The ${step === "dev" ? "developer" : "burn"} transfer did not verify.`); }
        save({ [ok]: true });
      }
      refresh(); clearSlip(); setQuestion("");
      onPaid(o.slipId);
    } catch (e) { setMsg(errText(e)); }
    finally { setBusy(null); lock.current = false; }
  }

  return (
    <div className="sheet-bg" onClick={() => !busy && onClose()}>
      <div ref={box} tabIndex={-1} className="sheet wide" role="dialog" aria-modal="true" aria-labelledby="co-h" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2 id="co-h">Pay 1 IMD for {slip.length} event{slip.length === 1 ? "" : "s"}</h2><button className="x" aria-label="Close" onClick={onClose} disabled={!!busy}>×</button></div>
        <p className={`note${check ? (check.ok ? " ok" : " err") : ""}`} role="status">{check?.note ?? "Verifying the Swarm price on Ethereum…"}</p>
        <dl className="facts">
          <div><dt>Complete analysis of {slip.length} event{slip.length === 1 ? "" : "s"}</dt><dd className="num">1 IMD</dd></div>
          {job.question && <div><dt>Follow-up question included</dt><dd>no extra cost</dd></div>}
          <div><dt>Ethereum gas, estimated, paid to the network</dt><dd className="num">{gas ? `${Number(formatEther(gas * gasUnits)).toFixed(5)} ETH` : "…"}</dd></div>
        </dl>
        <ol className="stages">
          {steps.map((s) => {
            const tx = s === "approve" ? order?.approveTx : s === "swarm" ? order?.requestTx : s === "dev" ? order?.devTx : order?.burnTx;
            return <li key={s} className={`stage${doneOf(s) ? " done" : busy === s ? " active" : ""}`}><span className="pip" aria-hidden="true" /><span>{LABEL[s]}{busy === s ? " · confirm in your wallet, then wait for the block" : pendingOf(s) && busy !== s ? " · sent, not confirmed yet" : ""}{tx && <> · <a href={etherscan("tx", tx)} target="_blank" rel="noreferrer">tx</a></>}</span></li>;
          })}
        </ol>
        {!address ? <button className="btn primary block" onClick={() => openSheet(true)}>Connect a wallet to pay</button>
          : chainId !== CHAIN_ID ? <button className="btn primary block" onClick={switchChain}>Switch to Ethereum</button>
          : <>
            <p className="fine">Paying from {wallet?.info.name} {short(address)} · balance <span className="num">{fmt(balance, 18, 3)} IMD</span></p>
            {short_ && <p className="note err">You need {formatEther(owed)} IMD. <a className="btn small primary" href="#/swap" onClick={onClose}>Buy IMD</a></p>}
            <label className="check"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> I am of legal age where I live and understand the report is analysis, not a guarantee.</label>
            <button className="btn primary block" disabled={blocked || !!busy} onClick={run}>
              {busy === "dup" ? "Checking earlier payments on Ethereum…" : busy ? "Waiting for your wallet…" : order?.requestTx || order?.devTx || order?.burnTx ? "Finish the remaining payment" : "Pay 1 IMD and start the Swarm"}
            </button>
          </>}
        {msg && <p className="note err" role="alert">{msg}</p>}
        {!busy && unseen.map((s) => <button key={s} className="btn ghost small" onClick={() => discard(s)}>I cancelled the {NAME[s]} in my wallet: discard its hash</button>)}
        <p className="fine">Your wallet asks you to confirm each transfer; together they total exactly 1 IMD plus gas. The approval covers only the Swarm job, never an unlimited amount. The rest of the payment is sent only after the Swarm job is open on Ethereum, so if the request fails nothing else is charged. The same selection is never charged twice from one wallet. <a href="#/how" onClick={onClose}>Payment terms and disclosures</a></p>
      </div>
    </div>
  );
}
