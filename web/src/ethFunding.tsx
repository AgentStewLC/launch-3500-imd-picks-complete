import { useEffect, useRef, useState } from "react";
import { formatEther, numberToHex, toHex, type Address, type EIP1193Provider, type Hash } from "viem";
import { publicClient, short } from "./config";
import { gasBudget, nativeQuote, transferStatus } from "./engine/solanaBridge";
import { directQuote, type DirectQuote } from "./engine/uniswapOrder";
import { networks, fundingKey, type EthOrigin } from "./networks";
import { useT } from "./i18n";
import type { SolOrder } from "./solanaFunding";

type Quote = Awaited<ReturnType<typeof nativeQuote>>;
type Transfer = Quote & { source: EthOrigin; selection: string; created: number; hash?: Hash };
const canRetry = (status: string) => ["REFUNDED", "REVERTED"].includes(status);
const unavailable = () => Error("Your order or quote changed. Refresh the quote and review it again.");

function saved(key: string): Transfer | null {
  const value = localStorage.getItem(key);
  if (!value) return null;
  const r: Transfer = JSON.parse(value);
  if (!["base","robinhood"].includes(r.source) || !/^0x[\da-f]{40}$/i.test(r.deposit) ||
    !/^0x[\da-f]{40}$/i.test(r.customer) || r.sender.toLowerCase() !== r.customer.toLowerCase() ||
    fundingKey(r.customer,r.selection) !== key || ![r.amountIn,r.eth,r.maxSwapWei,r.amountIMD].every(v => /^[1-9]\d*$/.test(v)))
    throw Error("Check your saved bridge transfer before continuing.");
  return r;
}

export function EthTransferHistory({customer}: {customer: Address}) {
  const t = useT(), prefix = fundingKey(customer,"");
  const records = Object.keys(localStorage).filter(k => k.startsWith(prefix)).flatMap(k => {
    try { const r = saved(k); return r ? [r] : []; } catch { return []; }
  }).sort((a,b) => b.created-a.created);
  if (!records.length) return null;
  return <details className="card"><summary>{t("ETH transfer history")}</summary>{records.map(r => <div className="field" key={r.deposit}>
    <strong>{formatEther(BigInt(r.amountIn))} ETH · {networks[r.source].name} → Ethereum</strong>
    <span>{new Date(r.created).toLocaleString()}</span>
    <a href={"https://1click.chaindefuser.com/v0/status?depositAddress="+r.deposit} target="_blank" rel="noreferrer">{t("Bridge status")}</a>
    {r.hash && <a href={networks[r.source].explorer+"/tx/"+r.hash} target="_blank" rel="noreferrer">{t("View transaction")}</a>}
  </div>)}</details>;
}

async function selectChain(p: EIP1193Provider, name: EthOrigin | "ethereum", buyer: Address) {
  const network = networks[name], chainId = numberToHex(network.id);
  if (Number(await p.request({method:"eth_chainId"})) !== network.id) {
    try { await p.request({method:"wallet_switchEthereumChain", params:[{chainId}]}); }
    catch (e) {
      if (Number((e as {code?: number}).code) !== 4902) throw e;
      await p.request({method:"wallet_addEthereumChain",params:[{chainId,chainName:network.name,nativeCurrency:{name:"Ether",symbol:"ETH",decimals:18},rpcUrls:[network.rpc],blockExplorerUrls:[network.explorer]}]});
      await p.request({method:"wallet_switchEthereumChain",params:[{chainId}]});
    }
  }
  await checkChain(p, network.id, buyer);
}
async function checkChain(p: EIP1193Provider, chain: number, buyer: Address) {
  const [id, accounts] = await Promise.all([p.request({method:"eth_chainId"}), p.request({method:"eth_accounts"})]);
  if (Number(id) !== chain || accounts[0]?.toLowerCase() !== buyer.toLowerCase()) throw Error("Reconnect the same wallet on the selected network.");
}

export function EthFunding({source, customer, provider, missing, order, purchase, busy, onLock, useEthereum}: {
  source: EthOrigin; customer: Address; provider: EIP1193Provider; missing: bigint; order: SolOrder;
  purchase: (q: DirectQuote) => void; busy?: boolean; onLock: (v: boolean) => void; useEthereum: () => void;
}) {
  const t = useT(), network = networks[source], key = fundingKey(customer, order.selection);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [record, setRecord] = useState<Transfer | null>(() => saved(key));
  const [status, setStatus] = useState(""), [working, setWorking] = useState(false), [error, setError] = useState("");
  const [expired,setExpired] = useState(false);
  const mounted = useRef(true), locked = useRef(false), resume = useRef(false);
  const latest = useRef({ order, purchase, missing }); latest.current = { order, purchase, missing };
  useEffect(() => {
    mounted.current = true;
    const update = (e: StorageEvent) => { if (e.key === key) { setRecord(saved(key)); setQuote(null); } };
    window.addEventListener("storage",update);
    return () => { mounted.current = false; window.removeEventListener("storage",update); };
  }, [key]);
  useEffect(() => { onLock(working || !!record); return () => onLock(false); },[working,record,onLock]);
  useEffect(() => {
    setExpired(false);
    if (quote) { const timer = setTimeout(() => setExpired(true),Math.max(0,quote.deadline-Date.now())); return () => clearTimeout(timer); }
  }, [quote]);
  const run = async (fn: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true; setWorking(true); setError("");
    try { await fn(); } catch(e) { if (mounted.current) setError((e as Error).message); }
    finally { locked.current = false; if (mounted.current) setWorking(false); }
  };
  const finish = async (r: Transfer) => {
    await selectChain(provider,"ethereum",customer);
    if (!mounted.current || !await latest.current.order.check()) throw unavailable();
    const rate = await directQuote(publicClient as never,"ETH",latest.current.missing);
    if (rate.maxInput > BigInt(r.maxSwapWei) || String(rate.amountOut) !== r.amountIMD)
      throw Error("Your ETH arrived. Choose Ethereum to review a new price.");
    const balance = await publicClient.getBalance({address:customer});
    if (balance < rate.maxInput) throw Error("Check your ETH balance on Ethereum.");
    if (mounted.current) latest.current.purchase(rate);
  };
  useEffect(() => {
    if (!record) return;
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let result = "UNKNOWN";
      try {
        result = await transferStatus(record,record.source);
        if (record.hash && result === "PENDING_DEPOSIT" && Number(await provider.request({method:"eth_chainId"})) === networks[record.source].id) {
          const r = await provider.request({method:"eth_getTransactionReceipt",params:[record.hash]});
          if (r?.status === "0x0") result = "REVERTED";
        }
      } catch { /* provider outages can be retried without creating another deposit */ }
      if (stop) return;
      setStatus(result);
      if (result === "SUCCESS" && resume.current && !locked.current) { resume.current = false; void run(() => finish(record)); }
      else if (!canRetry(result) && (result !== "SUCCESS" || resume.current)) timer = setTimeout(poll,6000);
    };
    void poll(); return () => { stop = true; clearTimeout(timer); };
  }, [record,provider]);
  const review = () => run(async () => {
    setQuote(null);
    await selectChain(provider,source,customer);
    if (!mounted.current || !await latest.current.order.check(network.id)) throw unavailable();
    const [rate,fees,balance,code] = await Promise.all([directQuote(publicClient as never,"ETH",missing),
      publicClient.estimateFeesPerGas(),publicClient.getBalance({address:customer}),provider.request({method:"eth_getCode",params:[customer,"latest"]})]);
    if (code !== "0x" && !/^0xef0100[0-9a-f]{40}$/i.test(code)) throw Error("Use a wallet with the same signing address on both networks.");
    const reserve = gasBudget(fees.maxFeePerGas,order.bodyBytes);
    const q = await nativeQuote(customer,customer,rate.maxInput + (balance < reserve ? reserve-balance : 0n),rate.maxInput,missing,reserve,order.cutoff,source);
    if (mounted.current) setQuote(q);
  });
  const send = () => run(async () => {
    if (!quote || !navigator.locks) throw unavailable();
    await navigator.locks.request(key,{ifAvailable:true},async lock => {
      if (!lock) throw Error("This transfer is already open in another tab.");
      const previous = saved(key); if (previous) { setRecord(previous); return; }
      if (!await latest.current.order.check(network.id)) throw unavailable();
      const rate = await directQuote(publicClient as never,"ETH",latest.current.missing);
      if (rate.maxInput > BigInt(quote.maxSwapWei) || String(rate.amountOut) !== quote.amountIMD) throw unavailable();
      const tx = { from:customer,to:quote.deposit as Address,value:toHex(BigInt(quote.amountIn)),chainId:numberToHex(network.id) };
      await checkChain(provider,network.id,customer);
      const [balance, gas, gasPrice] = await Promise.all([provider.request({method:"eth_getBalance",params:[customer,"pending"]}),
        provider.request({method:"eth_estimateGas",params:[tx]}),provider.request({method:"eth_gasPrice"})]);
      if (BigInt(balance) < BigInt(quote.amountIn) + BigInt(gas)*BigInt(gasPrice)) throw Error("Insufficient ETH on the selected network to cover the transfer and network fee.");
      await checkChain(provider,network.id,customer);
      if (!mounted.current || Date.now() >= quote.deadline || Date.now()+(quote.seconds+90)*1000 >= latest.current.order.cutoff) throw unavailable();
      const r: Transfer = {...quote, source,selection:order.selection,created:Date.now()};
      localStorage.setItem(key,JSON.stringify(r)); setRecord(r); setQuote(null);
      try {
        r.hash = await provider.request({method:"eth_sendTransaction",params:[tx]});
        localStorage.setItem(key,JSON.stringify(r)); resume.current = true;
        if (mounted.current) setRecord({...r});
      } catch (e) {
        if (Number((e as {code?:number}).code) === 4001) { localStorage.removeItem(key); if (mounted.current) setRecord(null); }
        throw e;
      }
    });
  });
  return <div className="stack" aria-live="polite">
    <strong>ETH · {network.name} <small className="muted">#{network.id}</small></strong>
    {record ? <>
      <p>{t(status === "SUCCESS" ? "ETH delivered to your wallet" : canRetry(status) ? "Transfer returned or reverted" : "Checking your transfer")}</p>
      <div className="wrap-row"><a href={"https://1click.chaindefuser.com/v0/status?depositAddress="+record.deposit} target="_blank" rel="noreferrer">{t("Bridge status")}</a>
      {record.hash && <a href={networks[record.source].explorer+"/tx/"+record.hash} target="_blank" rel="noreferrer">{t("View transaction")}</a>}</div>
      {status === "SUCCESS" && <><button type="button" className="btn primary" disabled={working || busy} onClick={() => run(() => finish(record))}>{t("Continue to the research order")}</button>
        <button type="button" className="btn ghost" disabled={working || busy} onClick={() => { useEthereum(); localStorage.removeItem(key); setRecord(null); onLock(false); }}>{t("Use delivered ETH at a new price")}</button></>}
      {canRetry(status) && <button type="button" className="btn ghost" onClick={() => { localStorage.removeItem(key); setRecord(null); }}>{t("Get a new quote")}</button>}
    </> : <>
      <p className="fine">{t("ETH goes to your same wallet on Ethereum. Uniswap converts the report price to IMD. Confirm each step in your wallet.")}</p>
      {quote && <><dl className="facts">
        <div><dt>{t("You pay")}</dt><dd>{formatEther(BigInt(quote.amountIn))} ETH · {network.name}</dd></div>
        <div><dt>{t("ETH delivered, including funds for Ethereum fees")}</dt><dd>{formatEther(BigInt(quote.eth))} ETH</dd></div>
        <div><dt>{t("Report")}</dt><dd>{formatEther(missing)} IMD</dd></div>
        <div><dt>{t("Ethereum recipient")}</dt><dd>{short(customer)}</dd></div>
        <div><dt>{t("Estimated bridge time")}</dt><dd>≈ {quote.seconds} s</dd></div></dl>
        <p className="fine">{t("The sending network fee is shown in your wallet. Any unused ETH stays yours.")}</p>
        <button className="btn primary" type="button" disabled={working || busy || expired} onClick={send}>{t("Pay with {token} and start research",{token:"ETH · "+network.name})}</button></>}
      <button type="button" className={quote ? "btn ghost" : "btn primary"} disabled={working || busy} onClick={review}>{t(working ? "Waiting for your wallet." : quote ? "Refresh quote" : "Review ETH price")}</button>
    </>}
    {error && <p role="alert" className="note err">{t(error)}</p>}
  </div>;
}
