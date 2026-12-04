import { useState } from "react";
import { formatEther } from "viem";
import { IMD, TOKENS } from "./config";
import { useT } from "./i18n";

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

export function OrderFunding({ missing, refresh }: { missing: bigint; refresh: () => void }) {
  const t = useT();
  const [symbol, setSymbol] = useState("ETH");
  const href = orderFundingUrl(symbol, missing);
  if (!href) return null;
  return (
    <section className="field" aria-labelledby="fund-order">
      <h3 id="fund-order">{t("Fund the remaining {amount} IMD", { amount: formatEther(missing) })}</h3>
      <label htmlFor="fund-token">{t("Token to pay")}</label>
      <select id="fund-token" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
        {fundingTokens.map((token) => <option key={token.symbol}>{token.symbol}</option>)}
      </select>
      <p className="fine">{t("Use the same wallet. Review the conversion and fees on Uniswap, then return here to confirm your Swarm order.")}</p>
      <div className="cta">
        <a className="btn primary" href={href} target="_blank" rel="noopener noreferrer">{t("Get a quote on Uniswap")}</a>
        <button className="btn ghost" type="button" onClick={refresh}>{t("Refresh balance")}</button>
      </div>
    </section>
  );
}
