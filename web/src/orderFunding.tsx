import { useEffect, useState } from "react";
import { formatEther, formatUnits, type Address, type WalletClient } from "viem";
import { IMD, TOKENS, publicClient } from "./config";
import { directCheckoutAvailable, directQuote, type DirectQuote } from "./engine/uniswapOrder";
import { useT } from "./i18n";
import { SolFunding, type SolOrder } from "./solanaFunding";
import { ethOrigin, networks, fundingKey, type Network } from "./networks";
import { useWallet } from "./wallet";
import { EthFunding } from "./ethFunding";
import { NetworkPicker } from "./networkPicker";
import { transferKey } from "./engine/solanaBridge";

const fundingTokens = TOKENS.filter(({ symbol }) => ["ETH", "USDC", "USDT"].includes(symbol));

/** Exact output is the unpaid part of this order, in IMD's 18-decimal base units. */
export function orderFundingUrl(symbol: string, missing: bigint): string | undefined {
  const token = fundingTokens.find((candidate) => candidate.symbol === symbol);
  if (!token || missing <= 0n) return undefined;
  const params = new URLSearchParams({
    chain: "mainnet",
    inputCurrency: token.native ? "ETH" : token.address,
    outputCurrency: IMD,
    field: "output",
    value: formatEther(missing),
  });
  return `https://app.uniswap.org/swap?${params}`;
}

type FundingProps = {
  missing: bigint; refresh: () => void; wallet?: WalletClient | null; customer?: Address | null;
  solOrder?: SolOrder; busy?: boolean; purchase?: (quote: DirectQuote) => void;
};

export function OrderFunding({ missing, refresh, wallet, customer, busy, purchase, solOrder }: FundingProps) {
  const t = useT();
  const { wallet: connected, chainId, switchChain } = useWallet();
  const [symbol, setSymbol] = useState("ETH");
  const [network,setNetwork] = useState<Network>(() => {
    if (customer && solOrder) {
      const saved = localStorage.getItem(fundingKey(customer,solOrder.selection));
      if (saved) { const source = JSON.parse(saved).source; if (source === "base" || source === "robinhood") return source; }
      if (localStorage.getItem(transferKey(customer,solOrder.selection))) return "solana";
    }
    return ethOrigin(chainId) ?? "ethereum";
  });
  const [locked,setLocked] = useState(false);
  const [switchError,setSwitchError] = useState("");
  const [ready, setReady] = useState(false);
  const [atomic, setAtomic] = useState(false);
  const [rate, setRate] = useState<DirectQuote | null>(null);
  const [retry, setRetry] = useState(0);
  const [rateError, setRateError] = useState(false);
  useEffect(() => {
    let active = true;
    setReady(false);
    if (wallet && customer) {
      directCheckoutAvailable().then(available => { if (active) setReady(available); });
      wallet.getCapabilities({ account: customer, chainId: 1 }).then(c => { if (active) setAtomic(c?.atomic?.status === "ready"); }).catch(() => {});
    }
    return () => { active = false; };
  }, [wallet, customer]);
  useEffect(() => {
    let active = true;
    setRate(null); setRateError(false);
    if (ready && network === "ethereum") directQuote(publicClient as never, symbol, missing).then(r => {
      if (active) setRate(r);
    }).catch(() => { if (active) setRateError(true); });
    return () => { active = false; };
  }, [ready, network, symbol, missing, retry]);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    if (!rate) return;
    const delay = Math.max(0, Number(rate.expires) * 1000 - Date.now());
    const timer = window.setTimeout(() => setExpired(true), delay);
    return () => window.clearTimeout(timer);
  }, [rate]);
  const href = orderFundingUrl(symbol, missing);
  const solSelected = network === "solana" && solOrder && customer && purchase;
  if (!href && !solSelected) return null;
  return (
    <section className="field" aria-labelledby="fund-order">
      <h3 id="fund-order">{t("Pay for your report")}</h3>
      {customer && solOrder && purchase && <NetworkPicker label={t("Pay from network")} value={network} disabled={busy || locked} onChange={v => { setNetwork(v); setSwitchError(""); }} />}
      {(network === "base" || network === "robinhood") && customer && solOrder && purchase && connected
        ? <EthFunding key={network} source={network} customer={customer} provider={connected.provider} missing={missing} order={solOrder} purchase={purchase} busy={busy} onLock={setLocked} useEthereum={() => setNetwork("ethereum")} />
        : chainId !== 1 && (network === "ethereum" || network === "solana") ? <><button type="button" className="btn primary" onClick={async () => setSwitchError(await switchChain() ?? "")}>{t("Switch to Ethereum")}</button>{switchError && <p role="alert">{switchError}</p>}</>
        : solSelected ? <SolFunding customer={customer} missing={missing} order={solOrder} busy={busy} purchase={purchase} /> : <>
      <label htmlFor="fund-token">{networks.ethereum.name} · {t("Token to pay")}</label>
      <select id="fund-token" value={symbol} disabled={busy} onChange={(e) => setSymbol(e.target.value)}>
        {fundingTokens.map((token) => <option key={token.symbol}>{token.symbol}</option>)}
      </select>
      {ready && purchase && <div className="stack" aria-live="polite">
        {rate && rate.symbol === symbol && rate.amountOut === missing ? <>
          <p>{t("Estimated cost: {n} {token}", { n: formatUnits(rate.amountIn, rate.decimals), token: symbol })}</p>
          <p className="fine">{t("Maximum {n} {token}, plus Ethereum network fees.", { n: formatUnits(rate.maxInput, rate.decimals), token: symbol })}</p>
          <p className="fine">{t("Uniswap converts the payment into {amount} IMD for the research order.", { amount: formatEther(missing) })} {t(atomic ? "Confirm once in your wallet." : "Follow the confirmations in your wallet. After a completed conversion, any unused IMD stays in your wallet.")}</p>
          {expired && <p className="fine">{t("Your order or quote changed. Refresh the quote and review it again.")}</p>}
          <button type="button" className="btn primary" disabled={busy || expired} onClick={() => purchase(rate)}>{t("Pay with {token} and start research", { token: symbol })}</button>
        </> : <p className="fine">{t(rateError ? "Uniswap could not quote this conversion." : "Checking the Uniswap price.")}</p>}
        <button type="button" className="btn ghost" disabled={busy} onClick={() => { setRate(null); setRetry(n => n + 1); }}>{t("Refresh quote")}</button>
      </div>}
      {!ready && <p className="fine">{t("Use the same wallet. Review the conversion and fees on Uniswap, then return here to confirm your Swarm order.")}</p>}
      <div className="cta">
        <a className={ready ? "btn ghost" : "btn primary"} href={href} target="_blank" rel="noopener noreferrer">{t("Get a quote on Uniswap")}</a>
        <button className="btn ghost" type="button" onClick={refresh}>{t("Refresh balance")}</button>
      </div></>}
    </section>
  );
}
