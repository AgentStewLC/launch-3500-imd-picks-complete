import { useEffect, useRef, useState } from "react";
import { formatEther, type Hash } from "viem";
import { BURN, BURN_SHARE, CHAIN_ID, DEVELOPER, DEV_SHARE, IMD, INTAKE, JOB_ACTION, PRICE, SWARM_SHARE, erc20Abi, errText, etherscan, intakeAbi, publicClient, short } from "./config";
import { liveSlip, useSlip, clearSlip } from "./games";
import { findOnchainDuplicate, getOrder, imdMoved, jobBody, requestedIn, saveOrder, type Order } from "./orders";
import { fmt, useWallet } from "./wallet";

type Check = { ok: boolean; note: string; price?: bigint };
/** Reads the Intake's live price for job.open in IMD: 0.50 IMD must cover it, or payment stays closed. */
export async function verifySwarmBudget(): Promise<Check> {
  try {
    const [price, dec, sym] = await Promise.all([
      publicClient.readContract({ address: INTAKE, abi: intakeAbi, functionName: "priceOf", args: [JOB_ACTION, IMD] }),
      publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "decimals" }),
      publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "symbol" }),
    ]);
    if (dec !== 18 || sym !== "IMD") return { ok: false, note: "The IMD token did not verify (decimals or symbol changed). Payment is paused." };
    if (price === 0n) return { ok: false, note: "The Intake is not selling Swarm jobs for IMD right now. Payment is paused." };
    if (price > SWARM_SHARE) return { ok: false, price, note: `The Intake now charges ${formatEther(price)} IMD per job, more than the 0.50 IMD Swarm share. Payment is paused.` };
    return { ok: true, price, note: `Verified on Ethereum: the Intake sells one Swarm job for ${formatEther(price)} IMD, so the 0.50 IMD share funds it.` };
  } catch (e) { return { ok: false, note: `The Swarm price could not be read: ${errText(e)}` }; }
}

type Step = "approve" | "swarm" | "dev" | "burn";
const LABEL: Record<Step, string> = { approve: "Approve exactly 0.50 IMD for the Swarm Intake", swarm: "Pay 0.50 IMD and open the Swarm job", dev: "Send 0.25 IMD to the developer", burn: "Burn 0.25 IMD" };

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
  const lock = useRef(false);
  const job = jobBody(slip);

  useEffect(() => { verifySwarmBudget().then(setCheck); publicClient.getGasPrice().then(setGas).catch(() => {}); }, []);
  useEffect(() => {
    if (!address) return;
    setOrder(getOrder(job.slipId, address) ?? null);
    publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "allowance", args: [address, INTAKE] }).then(setAllowance).catch(() => {});
  }, [address, job.slipId]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [busy, onClose]);

  const paidSoFar = (order?.requestTx ? SWARM_SHARE : 0n) + (order?.devTx ? DEV_SHARE : 0n) + (order?.burnTx ? BURN_SHARE : 0n);
  const owed = PRICE - paidSoFar;
  const short_ = balance !== null && balance < owed;
  const steps: Step[] = ["approve", "swarm", "dev", "burn"];
  const doneOf = (s: Step) => s === "approve" ? !!order?.requestTx || (allowance ?? 0n) >= SWARM_SHARE : s === "swarm" ? !!order?.requestTx : s === "dev" ? !!order?.devTx : !!order?.burnTx;
  const next = steps.find((s) => !doneOf(s));
  const blocked = !check?.ok || !address || chainId !== CHAIN_ID || short_ || !adult || slip.length === 0;
  // Gas: approve ~46k, Intake.request ~90k + 16 gas per body byte + 2.1k per 32 bytes stored in the log, two transfers ~40k each.
  const gasUnits = (next === "approve" ? 46_000n : 0n) + (order?.requestTx ? 0n : 90_000n + BigInt(job.body.length) * 25n) + (order?.devTx ? 0n : 40_000n) + (order?.burnTx ? 0n : 40_000n);

  async function run() {
    if (lock.current || !client || !address) return;
    lock.current = true; setMsg(null);
    let o: Order = order ?? { slipId: job.slipId, payer: address, games: job.games, createdAt: Date.now() };
    const save = (p: Partial<Order>) => { o = { ...o, ...p }; saveOrder(o); setOrder(o); };
    try {
      if (!o.requestTx) {
        setBusy("dup");
        const dup = await findOnchainDuplicate(address, job.slipId);
        if (dup) { save({ requestTx: dup.tx, requestId: dup.requestId }); setMsg("This exact slip was already paid from this wallet. It was not charged again."); }
      }
      if (!o.requestTx) {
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
        save({ requestTx: h });
        const r = await publicClient.waitForTransactionReceipt({ hash: h });
        const ev = requestedIn(r);
        if (r.status !== "success" || !ev) { save({ requestTx: undefined }); throw new Error("The Swarm request reverted. Nothing else was charged."); }
        const payTo = await publicClient.readContract({ address: INTAKE, abi: intakeAbi, functionName: "payTo" });
        if (imdMoved(r, address, INTAKE) + imdMoved(r, address, payTo) < SWARM_SHARE) throw new Error("The Swarm payment did not verify on-chain.");
        save({ requestId: ev.args.requestId as Hash });
      }
      for (const [step, to, amt, field] of [["dev", DEVELOPER, DEV_SHARE, "devTx"], ["burn", BURN, BURN_SHARE, "burnTx"]] as const) {
        if (o[field]) continue;
        setBusy(step);
        const h = await client.writeContract({ chain: client.chain, account: address, address: IMD, abi: erc20Abi, functionName: "transfer", args: [to, amt] });
        save({ [field]: h });
        const r = await publicClient.waitForTransactionReceipt({ hash: h });
        if (r.status !== "success" || imdMoved(r, address, to) !== amt) { save({ [field]: undefined }); throw new Error(`The ${step === "dev" ? "developer" : "burn"} transfer did not verify.`); }
      }
      refresh(); clearSlip();
      onPaid(o.slipId);
    } catch (e) { setMsg(errText(e)); }
    finally { setBusy(null); lock.current = false; }
  }

  return (
    <div className="sheet-bg" onClick={() => !busy && onClose()}>
      <div className="sheet wide" role="dialog" aria-modal="true" aria-labelledby="co-h" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2 id="co-h">Pay 1 IMD for {slip.length} game{slip.length === 1 ? "" : "s"}</h2><button className="x" aria-label="Close" onClick={onClose} disabled={!!busy}>×</button></div>
        <p className={`note${check ? (check.ok ? " ok" : " err") : ""}`} role="status">{check?.note ?? "Verifying the Swarm price on Ethereum…"}</p>
        <dl className="facts">
          <div><dt>Swarm job (IdentityMD Intake)</dt><dd className="num">0.50 IMD</dd></div>
          <div><dt>Developer {short(DEVELOPER)}</dt><dd className="num">0.25 IMD</dd></div>
          <div><dt>Burned to {short(BURN)}</dt><dd className="num">0.25 IMD</dd></div>
          <div><dt>Network fee, estimated</dt><dd className="num">{gas ? `${Number(formatEther(gas * gasUnits)).toFixed(5)} ETH` : "…"}</dd></div>
        </dl>
        <ol className="stages">
          {steps.map((s) => {
            const tx = s === "approve" ? order?.approveTx : s === "swarm" ? order?.requestTx : s === "dev" ? order?.devTx : order?.burnTx;
            return <li key={s} className={`stage${doneOf(s) ? " done" : busy === s ? " active" : ""}`}><span className="pip" aria-hidden="true" /><span>{LABEL[s]}{busy === s ? " · confirm in your wallet, then wait for the block" : ""}{tx && <> · <a href={etherscan("tx", tx)} target="_blank" rel="noreferrer">tx</a></>}</span></li>;
          })}
        </ol>
        {!address ? <button className="btn primary block" onClick={() => openSheet(true)}>Connect a wallet to pay</button>
          : chainId !== CHAIN_ID ? <button className="btn primary block" onClick={switchChain}>Switch to Ethereum</button>
          : <>
            <p className="fine">Paying from {wallet?.info.name} {short(address)} · balance <span className="num">{fmt(balance, 18, 3)} IMD</span></p>
            {short_ && <p className="note err">You need {formatEther(owed)} IMD. <a className="btn small primary" href="#/swap" onClick={onClose}>Buy IMD</a></p>}
            <label className="check"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> I am of legal age where I live and understand the report is analysis, not a guarantee.</label>
            <button className="btn primary block" disabled={blocked || !!busy} onClick={run}>
              {busy === "dup" ? "Checking for an earlier payment…" : busy ? "Waiting for your wallet…" : order?.requestTx ? "Finish the remaining payment" : "Pay 1 IMD and start the Swarm"}
            </button>
          </>}
        {msg && <p className="note err" role="alert">{msg}</p>}
        <p className="fine">Each step asks your wallet once. The approval is for exactly 0.50 IMD, never unlimited. The developer and burn transfers are sent only after the Swarm job is open on-chain. If the Swarm request fails, nothing else is charged.</p>
      </div>
    </div>
  );
}
