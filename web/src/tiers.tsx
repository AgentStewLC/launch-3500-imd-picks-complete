/**
 * Price tiers shown to customers (V9 prices, V10 distribution): the tier table (current tier marked), the next-tier hint, and the expandable
 * payment terms with the exact split and refund coverage for the selection's own price. All numbers come from
 * engine/pricing.ts, the mirror of ImdPicksEscrow.priceFor / splitOf.
 */
import { PRICE_TIERS, imd, nextTierIn, priceFor, MAX_EVENTS } from "./engine/pricing";
import { useT } from "./i18n";

/** Price for a selection size, or the tier-1 price for an empty selection (what the first event will cost). */
export const priceOf = (n: number) => priceFor(Math.min(Math.max(n, 1), MAX_EVENTS));
export const priceText = (n: number) => imd(priceOf(n));

export function TierTable({ n, compact = false }: { n: number; compact?: boolean }) {
  const t = useT();
  const next = n > 0 && n <= MAX_EVENTS ? nextTierIn(n) : null;
  return (
    <div className={`tiers${compact ? " compact" : ""}`}>
      <table className="tier-table">
        <caption>{t("Price tiers")}</caption>
        <tbody>
          {PRICE_TIERS.map((tier) => {
            const on = n >= tier.min && n <= tier.max;
            return (
              <tr key={tier.tier} className={on ? "on" : undefined} aria-current={on ? "true" : undefined}>
                <th scope="row">{t("{a}–{b} events", { a: tier.min, b: tier.max })}</th>
                <td className="num">{imd(tier.price)} IMD</td>
                <td className="fine">{on ? t("Your selection") : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {next && next.more > 0 && <p className="fine">{t("{n} more events moves this selection to {p} IMD.", { n: next.more, p: imd(next.price) })}</p>}
    </div>
  );
}

/** Expandable terms: the price and gas disclosure only (V21: the internal fee distribution is not shown; no refund or retry is promised). */
export function PayTerms({ n, due }: { n: number; due: string }) {
  const t = useT();
  const p = priceOf(n);
  void due;
  return (
    <details className="terms">
      <summary>{t("Payment terms")}</summary>
      <p className="fine">{t("Price for this selection: {p} IMD (1–4 events 1 IMD, 5–9 events 1.5 IMD, 10–14 events 2 IMD). Gas is extra and goes to the Ethereum network, not to IMD PICKS.", { p: imd(p) })}</p>
      <p className="fine">{t("The same selection cannot be paid twice from your wallet: an existing order is recovered instead of charged again.")}</p>
      <p className="fine">{t("Forecasts are research, not advice. No outcome is guaranteed.")}</p>
    </details>
  );
}
