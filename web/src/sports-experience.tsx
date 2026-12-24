import { useT } from "./i18n";
import { PRICE_TIERS, imd } from "./engine/pricing";

export function ArrowIcon({ diagonal = false }: { diagonal?: boolean }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {diagonal ? <path d="M6 18 18 6M6 6h12v12" /> : <path d="M4 12h15m-6-6 6 6-6 6" />}
  </svg>;
}

/** Decorative sport marks, never used as a substitute for the sport's accessible name. */
export function SportGlyph({ sport }: { sport: string }) {
  const paths = sport === "NHL" || sport === "KHL" ? <><path d="m8 3 6 14h6l1 3h-9L5 4" /><ellipse cx="5" cy="19" rx="3" ry="1.5" /></>
    : sport === "UFC" || sport === "Boxing" ? <><path d="M7 16V8a2 2 0 0 1 4 0V5a2 2 0 0 1 4 0v2a2 2 0 0 1 4 0v7l-3 4H8l-4-6a2 2 0 0 1 3-2" /><path d="M8 18v3h8v-3M11 8v4m4-5v5" /></>
    : sport === "NFL" ? <><path d="M3 21C0 9 9 0 21 3c3 12-6 21-18 18Z" /><path d="m8 16 8-8m-9 5 4 4m-1-7 4 4m-1-7 4 4" /></>
    : sport === "NBA" ? <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3v18M5.5 5.5a9 9 0 0 1 0 13M18.5 5.5a9 9 0 0 0 0 13" /></>
    : sport === "Tennis" ? <><ellipse cx="15" cy="8" rx="5.5" ry="7" transform="rotate(35 15 8)" /><path d="m11 14-7 8m5-11 10-5M10 7l8 6M8 17l-2-2" /></>
    : sport === "Football" ? <><circle cx="12" cy="12" r="9" /><path d="m12 7 5 4-2 6H9l-2-6 5-4Zm0-4v4m9 5-4-1m0 9-2-3m-8 3 2-3m-6-5 4-1" /></>
    : <><circle cx="12" cy="12" r="9" /><path d="m7 14 4-6 3 8 3-6" /></>;
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>;
}

export function ArenaStrip() {
  const t = useT();
  return <div className="arena-strip">
    <span><span className="arena-signal" aria-hidden="true" />{t("Sports intelligence")}</span>
    <a href="https://imd.fun/" target="_blank" rel="noopener noreferrer">{t("Powered by IMD Swarm")} <ArrowIcon diagonal /></a>
  </div>;
}

export function ReportExperience() {
  const t = useT();
  return <section className="report-experience" aria-labelledby="report-experience-h">
    <div className="experience-intro">
      <span className="arena-eyebrow">{t("Inside your report")}</span>
      <h2 id="report-experience-h">{t("A closer look at every game.")}</h2>
      <a className="experience-link" href="#/how">{t("View the process")} <ArrowIcon /></a>
      <div className="pitch-diagram" aria-hidden="true"><span /><i /><b /></div>
    </div>
    <div className="experience-features">
      <article className="experience-feature feature-primary">
        <span className="feature-number" aria-hidden="true">01</span>
        <div><h3>{t("Primary prediction")}</h3><p>{t("The Swarm’s leading forecast for your event.")}</p></div>
        <svg viewBox="0 0 32 32" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="16" cy="16" r="12" /><circle cx="16" cy="16" r="5" /><path d="M16 0v7m0 18v7M0 16h7m18 0h7" /></svg>
      </article>
      <article className="experience-feature">
        <span className="feature-number" aria-hidden="true">02</span>
        <div><h3>{t("Alternative pick")}</h3><p>{t("Another angle, with its own probability and reasoning.")}</p></div>
        <ArrowIcon diagonal />
      </article>
      <article className="experience-feature">
        <span className="feature-number" aria-hidden="true">03</span>
        <div><h3>{t("The reasoning")}</h3><p>{t("The evidence, context and risks behind each forecast.")}</p></div>
        <svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M5 27V14h5v13m4 0V5h5v22m4 0V10h5v17M2 27h28" /></svg>
      </article>
    </div>
  </section>;
}

/** Uses the same tier catalogue as checkout; these links only open event selection. */
export function PricingExperience() {
  const t = useT();
  return <section className="arena-pricing" aria-labelledby="arena-pricing-h">
    <div className="arena-pricing-copy"><span className="arena-eyebrow">{t("Choose your lineup")}</span><h2 id="arena-pricing-h">{t("One report. Your whole selection.")}</h2><p className="fine">{t("Plus network gas")}</p></div>
    <div className="arena-tiers">{PRICE_TIERS.map((tier) => <a className="arena-tier" href="#/sports" key={tier.tier}>
      <span className="arena-tier-label">{t("{n} events", { n: `${tier.min}–${tier.max}` })}</span>
      <span className="arena-tier-price num">{imd(tier.price)} <small>IMD</small></span>
      <span className="arena-tier-action">{t("Select events")} <ArrowIcon /></span>
    </a>)}</div>
  </section>;
}
