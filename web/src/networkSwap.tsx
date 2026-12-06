import { useEffect, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { useT } from "./i18n";
import { ethOrigin, networks, type Network } from "./networks";
import { NetworkPicker } from "./networkPicker";
import { useWallet } from "./wallet";
import type { ReactNode } from "react";

const nativeEvm = "0x0000000000000000000000000000000000000000";
const nativeSol = "11111111111111111111111111111111";
const stable = {
  ethereum: "0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", base: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  robinhood: "0x5fc5360d0400a0fd4f2af552add042d716f1d168", solana: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
};
function token(net: Network, coin: string) {
  const native = coin === "native";
  return {address: native ? (net === "solana" ? nativeSol : nativeEvm) : stable[net],
    symbol: native ? (net === "solana" ? "SOL" : "ETH") : (net === "robinhood" ? "USDG" : "USDC"),
    decimals: native ? (net === "solana" ? 9 : 18) : 6 };
}
export function NetworkSwap({ ethereumSwap }: { ethereumSwap: ReactNode }) {
  const t = useT(), {chainId, address} = useWallet();
  const [from,setFrom] = useState<Network>(() => ethOrigin(chainId) ?? "ethereum");
  const [to,setTo] = useState<Network>("ethereum"), [input,setInput] = useState("native"), [output,setOutput] = useState("native");
  const [amount,setAmount] = useState(""), [estimate,setEstimate] = useState(""), [err,setErr] = useState(false);
  const old = from === "ethereum" && to === "ethereum", a = token(from,input), b = token(to,output);
  const same = from === to && input === output;
  const params = new URLSearchParams({fromChain:String(networks[from].id),toChain:String(networks[to].id),fromToken:a.address,toToken:b.address});
  if (/^\d+(\.\d+)?$/.test(amount) && Number(amount)>0) params.set("fromAmount",amount);
  const href = "https://jumper.exchange/?" + params;
  useEffect(() => {
    setEstimate(""); setErr(false);
    if (old || same || !/^\d+(\.\d+)?$/.test(amount) || Number(amount) <= 0 || (amount.split(".")[1]?.length ?? 0)>a.decimals) return;
    const controller = new AbortController();
    const quote = async () => {
      // Read-only indicative quote. Wallet addresses for execution are set on Jumper.
      const previewEvm = "0x0000000000000000000000000000000000000001";
      const previewSol = "9WzDXwBbmkg8ZTbNdB6NUvC6B5fB4NBi1KtF8YbkaBrR";
      const req = new URLSearchParams({fromChain:String(networks[from].id),toChain:String(networks[to].id),
        fromToken:a.address,toToken:b.address,fromAmount:String(parseUnits(amount,a.decimals)),
        fromAddress: from === "solana" ? previewSol : address ?? previewEvm, toAddress: to === "solana" ? previewSol : address ?? previewEvm});
      try {
        const res = await fetch("https://li.quest/v1/quote?"+req,{signal:controller.signal});
        if (!res.ok) throw Error();
        const data = await res.json(), route = data.action;
        if (route?.fromChainId !== networks[from].id || route.toChainId !== networks[to].id || route.fromAmount !== req.get("fromAmount") ||
          route.fromToken.address.toLowerCase() !== a.address.toLowerCase() || route.toToken.address.toLowerCase() !== b.address.toLowerCase() ||
          route.toToken.decimals !== b.decimals || !/^[1-9]\d*$/.test(data.estimate?.toAmount)) throw Error();
        if (!controller.signal.aborted) setEstimate(formatUnits(BigInt(data.estimate.toAmount),b.decimals));
      } catch { if (!controller.signal.aborted) setErr(true); }
    };
    const timer = setTimeout(quote,500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [from,to,input,output,amount,address]);
  return <div className="stack">
    <section className="card stack">
      <NetworkPicker label={t("Pay from network")} value={from} onChange={v => {setFrom(v); if(v===to && input===output) setOutput(input==="native"?"stable":"native");}} />
      <NetworkPicker label={t("Receive on network")} value={to} onChange={v => {setTo(v); if(v===from && input===output) setOutput(input==="native"?"stable":"native");}} />
    </section>
    {old ? ethereumSwap : <section className="card stack">
      <label className="field">{t("You pay")} · {networks[from].name}
        <select value={input} onChange={e=>{setInput(e.target.value);if(from===to && output===e.target.value) setOutput(e.target.value==="native"?"stable":"native");}}>
          {["native","stable"].map(k=><option key={k} value={k}>{token(from,k).symbol}</option>)}</select>
        <input inputMode="decimal" placeholder="0.00" value={amount} onChange={e=>setAmount(e.target.value.replace(",","."))} /></label>
      <label className="field">{t("You receive, estimated")} · {networks[to].name}
        <select value={output} onChange={e=>setOutput(e.target.value)}>
          {["native","stable"].map(k=><option key={k} value={k} disabled={from===to && input===k}>{token(to,k).symbol}</option>)}</select></label>
      <output aria-live="polite">{estimate && ("≈ "+estimate+" "+b.symbol)}{err && t("No quote is available for this amount.")}</output>
      <a className="btn primary" href={href} target="_blank" rel="noopener noreferrer">{t("Review swap on Jumper")} ↗</a>
      <p className="fine">{t("Review the final rate, recipient and fees in Jumper before signing. To swap IMD, select Ethereum on both sides.")}</p>
    </section>}</div>;
}
