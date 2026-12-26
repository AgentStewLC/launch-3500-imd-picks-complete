import { useId, useState, type CSSProperties } from "react";
import { useT } from "./i18n";
import { SPORT_BANNER_FOCUS, SPORT_PHOTOS } from "./sportArt";
import "./sportBanner.css";

/** The keyed inner component resets image failure state immediately when the active filter changes. */
export function SportBanner({ sport }: { sport: string }) {
  return <SportBannerView key={sport} sport={sport} />;
}

function SportBannerView({ sport }: { sport: string }) {
  const t = useT();
  const headingId = useId();
  const [imageState, setImageState] = useState<"selected" | "fallback" | "unavailable">("selected");
  const known = Object.prototype.hasOwnProperty.call(SPORT_PHOTOS, sport);
  const selectedFile = known && SPORT_PHOTOS[sport] === "nhl" ? "swarm-ice" : known ? SPORT_PHOTOS[sport] : "hero";
  const file = imageState === "fallback" ? "hero" : selectedFile;
  const hockey = file === "swarm-ice";
  const focus = imageState === "selected" && known ? SPORT_BANNER_FOCUS[sport] : "center 50%";
  const dimensions = hockey ? { width: 1800, height: 750 }
    : file === "hero" ? { width: 1600, height: 900 } : { width: 640, height: 400 };
  const title = sport === "All" || !sport ? "Sports" : sport === "MLB" ? "Baseball" : sport;
  const onImageError = () => setImageState(file === "hero" ? "unavailable" : "fallback");

  return <section className={`sport-banner${imageState === "unavailable" ? " sport-banner--no-art" : ""}`}
    data-sport={sport.toLowerCase().replace(/\s+/g, "-")} aria-labelledby={headingId} style={{ "--banner-focus": focus, "--banner-mobile-focus": hockey ? "50% 35%" : focus } as CSSProperties}>
    <div className="sport-banner-grid" aria-hidden="true" />
    {imageState !== "unavailable" && <picture className="sport-banner-art" key={file}>
      {hockey && <source media="(max-width: 650px)" srcSet="./img/swarm-ice-mobile.webp?v=fc0fe2f8" width={850} height={572} />}
      <img src={`./img/${file}.webp?v=fc0fe2f8`} alt="" {...dimensions} loading="eager" fetchPriority="high" decoding="async" onError={onImageError} />
    </picture>}
    <span className="sport-banner-brand" aria-hidden="true">IMD <b>PICKS</b><svg viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1"><path d="M9 2v14M2 9h14" /></svg></span>
    <div className="sport-banner-copy">
      <span className="sport-banner-eyebrow">{t("Sports intelligence")}</span>
      <h1 id={headingId}>{t(title)}</h1>
      <p>{t("Browse upcoming events and add up to 14 to your selection.")}</p>
      <a className="btn ghost sport-banner-live" href="#/live"><span aria-hidden="true" />{t("Live scores")}<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 10h12m-5-5 5 5-5 5" /></svg></a>
    </div>
  </section>;
}
