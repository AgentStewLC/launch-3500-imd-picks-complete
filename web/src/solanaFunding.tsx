import { useEffect, useRef, useState } from "react";
import { formatEther, formatUnits, type Address } from "viem";
import { publicClient, short } from "./config";
import { useT } from "./i18n";
import { openWalletUrl } from "./walletDiscovery";
import { directQuote, type DirectQuote } from "./engine/uniswapOrder";
import { gasBudget, readTransfer, solQuote, transferKey, transferStatus, walletTransfers, type SolQuote, type SolTransfer } from "./engine/solanaBridge";

export type SolOrder = {
  selection: string; cutoff: number; bodyBytes: number;
  check: (network?: number) => Promise<boolean>;
};
const sol = (lamports: string | bigint) => formatUnits(BigInt(lamports), 9);
const statusLabels: Record<string, string> = {
  PENDING_DEPOSIT: "Waiting for the SOL deposit", KNOWN_DEPOSIT_TX: "Confirming on Solana",
  PROCESSING: "Transferring to Ethereum", SUCCESS: "ETH delivered to your wallet",
  INCOMPLETE_DEPOSIT: "The bridge received a partial deposit. Check the transfer status.",
  REFUNDED: "Bridge refund processed", FAILED: "The bridge reported a failure. Check the transfer status.",
  DROPPED: "The Solana transfer was not completed."
};
function Links({ record }: { record: SolTransfer }) {
  const t = useT();
  return <div className="wrap-row"><a href={"https://solscan.io/tx/" + record.signature} target="_blank" rel="noreferrer">{t("Solana transaction")}</a>
    <a href={"https://1click.chaindefuser.com/v0/status?depositAddress=" + record.deposit} target="_blank" rel="noreferrer">{t("Bridge status")}</a></div>;
}
export function SolHistory({ customer }: { customer: Address }) {
  const t = useT();
  const transfers = walletTransfers(customer);
  if (!transfers.length) return null;
  return <details className="card"><summary>{t("SOL transfer history")}</summary>{transfers.map(r =>
    <div className="field" key={r.signature}><strong>{sol(r.lamports)} SOL</strong> · {new Date(r.created).toLocaleString()}<Links record={r} /></div>)}</details>;
}
type Reviewed = { quote: SolQuote; fee: bigint; sufficient: boolean };
export function SolFunding({ customer, missing, order, purchase, busy }: {
  customer: Address; missing: bigint; order: SolOrder; busy?: boolean; purchase: (q: DirectQuote) => void;
}) {
  const t = useT(), key = transferKey(customer, order.selection);
  const [review, setReview] = useState<Reviewed | null>(null);
  const [record, setRecord] = useState(() => readTransfer(customer, order.selection));
  const [status, setStatus] = useState(""), [err, setErr] = useState(""), [working, setWorking] = useState(false);
  const [needWallet, setNeedWallet] = useState(false), [expired, setExpired] = useState(false);
  const active = useRef(true), auto = useRef(false), locked = useRef(false);
  const latest = useRef({ missing, order, purchase }); latest.current = { missing, order, purchase };
  useEffect(() => {
    active.current = true;
    const update = (ev: StorageEvent) => { if (ev.key === key) { setRecord(readTransfer(customer, order.selection)); setReview(null); auto.current = false; } };
    window.addEventListener("storage", update);
    return () => { active.current = false; auto.current = false; window.removeEventListener("storage", update); };
  }, [key]);
  useEffect(() => {
    setExpired(false);
    if (!review) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, review.quote.deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [review]);
  const run = async (fn: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true; setWorking(true); setErr("");
    try { await fn(); }
    catch (e) { if (active.current) setErr((e as Error).message || "Unable to complete this step."); }
    finally { locked.current = false; if (active.current) setWorking(false); }
  };
  const finish = async (r: SolTransfer) => {
    const data = latest.current;
    if (!active.current) return;
    if (!await data.order.check()) throw Error("Your order or quote changed. Refresh the quote and review it again.");
    const rate = await directQuote(publicClient as never, "ETH", data.missing);
    const balance = await publicClient.getBalance({ address: customer });
    if (rate.maxInput > BigInt(r.maxSwapWei) || rate.amountOut.toString() !== r.amountIMD || balance < rate.maxInput)
      throw Error("Your ETH is in your wallet. Select ETH to review a new price for the report.");
    if (active.current) latest.current.purchase(rate);
  };
  useEffect(() => {
    if (!record) return;
    let cancelled = false, timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let retry = true;
      try {
        let result = await transferStatus(record);
        if (result === "PENDING_DEPOSIT" && Date.now() - record.created > 180_000 &&
          await (await import("./solanaWallet")).definitivelyFailed(record)) result = "DROPPED";
        if (cancelled) return;
        setStatus(result);
        retry = !["REFUNDED","SUCCESS","DROPPED"].includes(result);
        if (result === "SUCCESS" && auto.current) {
          auto.current = false;
          if (!locked.current) void run(() => finish(record));
        }
      } catch { if (!cancelled) setStatus("UNKNOWN"); }
      if (!cancelled && retry) timer = setTimeout(poll, 8000);
    };
    void poll();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [record]);
  const getQuote = () => run(async () => {
    setReview(null); setNeedWallet(false);
    const sdk = await import("./solanaWallet");
    const phantom = sdk.phantomSol();
    if (!phantom) { setNeedWallet(true); return; }
    const source = (await phantom.connect()).publicKey.toString();
    const [rate, fees, balance] = await Promise.all([directQuote(publicClient as never, "ETH", missing),
      publicClient.estimateFeesPerGas(), publicClient.getBalance({ address: customer })]);
    const gas = gasBudget(fees.maxFeePerGas, order.bodyBytes);
    const quote = await solQuote(customer, source, rate.maxInput + (balance >= gas ? 0n : gas - balance),
      rate.maxInput, missing, gas, order.cutoff);
    const prepared = await sdk.prepareSol(quote);
    if (active.current) setReview({ quote, fee: prepared.fee, sufficient: prepared.balance >= BigInt(quote.lamports) + prepared.fee });
  });
  const pay = () => run(async () => {
    if (!review) return;
    const q = review.quote;
    const send = async () => {
      if (readTransfer(customer, order.selection)) { setRecord(readTransfer(customer, order.selection)); return; }
      if (!await latest.current.order.check()) throw Error("Your order or quote changed. Refresh the quote and review it again.");
      if (!active.current) return;
      const fresh = await directQuote(publicClient as never, "ETH", latest.current.missing);
      if (fresh.maxInput > BigInt(q.maxSwapWei) || fresh.amountOut.toString() !== q.amountIMD)
        throw Error("Your order or quote changed. Refresh the quote and review it again.");
      const sdk = await import("./solanaWallet");
      const valid = () => active.current && Date.now() + (q.seconds + 90) * 1000 < latest.current.order.cutoff;
      const signed = await sdk.signDeposit(q, review.fee, valid);
      const receipt: SolTransfer = { ...q, selection: order.selection, created: Date.now(), signature: signed.signature, lastBlock: signed.lastBlock };
      // Persist before broadcasting. A lost RPC response must never cause a second transfer.
      localStorage.setItem(key, JSON.stringify(receipt));
      setRecord(receipt); setReview(null); auto.current = true;
      await sdk.broadcast(signed.raw);
    };
    if (!navigator.locks) throw Error("Open IMD PICKS in an up-to-date browser to pay with SOL.");
    await navigator.locks.request(key, { ifAvailable: true }, lock => {
      if (!lock) throw Error("This transfer is already open in another tab.");
      return send();
    });
  });
  const q = review?.quote;
  return <div className="stack sol-funding" aria-live="polite">
    {record ? <>
      <strong>{t(statusLabels[status] ?? "Checking your SOL transfer")}</strong>
      <p className="fine">{sol(record.lamports)} SOL · Ethereum {short(customer)}</p><Links record={record} />
      {status === "SUCCESS" && <button type="button" className="btn primary" disabled={busy || working} onClick={() => run(() => finish(record))}>{t("Continue to the research order")}</button>}
      {["REFUNDED","DROPPED"].includes(status) && <button type="button" className="btn ghost" onClick={() => {
        localStorage.removeItem(key); setRecord(null); setStatus(""); setErr("");
      }}>{t("Get a new quote")}</button>}
    </> : <>
      <p className="fine">{t("Pay from Phantom on Solana. NEAR Intents delivers ETH to your wallet and Uniswap converts the report price into IMD. Confirm each step in your wallet.")}</p>
      {q && review && <><strong>{t("Total including Solana fee")} · {sol(BigInt(q.lamports) + review.fee)} SOL</strong>
        <p className="fine">{t("Report")} · {formatEther(missing)} IMD<br/>{t("ETH delivered, including funds for Ethereum fees")} · {formatEther(BigInt(q.eth))} ETH<br/>
        {t("Estimated bridge time")} · {q.seconds} s<br/>{t("Ethereum recipient")} · <span className="addr">{customer}</span></p>
        <p className="fine">{t("Unused ETH stays in your wallet. If the selection closes during the transfer, the ETH stays yours.")}</p>
        {!review.sufficient && <p className="fine">{t("Insufficient SOL for this transfer and its network fee.")}</p>}
        {expired && <p className="fine">{t("Your order or quote changed. Refresh the quote and review it again.")}</p>}
        <button type="button" className="btn primary" disabled={working || busy || expired || !review.sufficient} onClick={pay}>{t("Pay with SOL and start research")}</button></>}
      <button type="button" className={q ? "btn ghost" : "btn primary"} disabled={working || busy} onClick={getQuote}>{t(working ? "Waiting for your wallet." : q ? "Refresh quote" : "Get SOL quote in Phantom")}</button>
      {needWallet && <a className="btn ghost" href={/Android|iPhone|iPad/i.test(navigator.userAgent) ? openWalletUrl("phantom", location.href) : "https://phantom.com/download"}>{t("Open in {x}", { x: "Phantom" })}</a>}
    </>}
    {err && <p className="note err" role="alert">{t(err)}</p>}
  </div>;
}
