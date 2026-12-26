import { InlineScore } from "./inlineScore";
import { StrictMode, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./editorial.css";
import "./sports-experience.css";
import "./sports-surfaces.css";
import "./forecastRanking.css";
import "./sportFinder.css";
import { ArenaStrip, ArrowIcon, PricingExperience, ReportExperience, SportGlyph } from "./sports-experience";
import { SportBanner } from "./sportBanner";
import { SPORT_PHOTOS as PHOTOS } from "./sportArt";
import { IMD, etherscan, loadRuntime, short } from "./config";
import { startCapacity } from "./capacity";
import { startLatency } from "./games";
import { useCheckoutLive } from "./live";
import { usePaidGate } from "./gate";
import { StakePage } from "./stakePage";
import { AddEventDialog, ResearchRequestPage } from "./researchRequestPage";
import type { AddEventSeed } from "./researchForm";
import type { Coupon } from "./stakeSlip";
import { AtomicCheckout } from "./atomic";
import { LANGS, setLang, useLang, useT, type Lang } from "./i18n";
import { GameCard, GamesList, Logo, Matchup, RemovePick, Slip, SPORTS, type Game, liveSlip, noVig, pct, timeFmt, toggle, tooSoon, useSchedule, useSlip } from "./games";
import { browseSportsHash, isRetiredCategory } from "./sportsCatalog";
import { priceText } from "./tiers";
import { Scoreboard } from "./scoreboardView";
import { Swap } from "./swap";
import { Admin, Dashboard, HomePerformance, How, MyResearch, ReadFailed, Record, PrivateResearch } from "./pages";
import { scanAnalyses, type Analysis } from "./swarm";
import { sportFor } from "./sports";
import { HeaderBell } from "./notify";
import { RecoveredResearch } from "./recoveredpage";
import { AccountControl, WalletProvider } from "./wallet";
import "./redesign/index";

const NAV = [
  { hash: "#/", label: "Home" }, { hash: "#/sports", label: "Sports" }, { hash: "#/picks", label: "My Picks" }, { hash: "#/stake", label: "Stake slip" }, { hash: "#/mine", label: "My Research" },
  { hash: "#/record", label: "Track Record" }, { hash: "#/swap", label: "Swap" }, { hash: "#/how", label: "How It Works" },
];
/** Old links keep working. The public Token Economy page is gone; its accounting lives at the restricted #/admin. */
const ALIAS: Record<string, string> = { "#/history": "#/mine", "#/dashboard": "#/mine", "#/safe": "#/how", "#/economy": "#/" };
const HIDDEN = ["#/research", "#/admin", "#/live"];
const useHash = () => {
  const [h, set] = useState(() => browseSportsHash(location.hash || "#/"));
  useEffect(() => {
    const f = () => {
      const raw = location.hash || "#/", next = browseSportsHash(raw);
      if (next !== raw) history.replaceState(history.state, "", next);
      set(next); scrollTo(0, 0); requestAnimationFrame(() => document.getElementById("main")?.focus({ preventScroll: true }));
    };
    if (browseSportsHash(location.hash) !== location.hash) f();
    addEventListener("hashchange", f); return () => removeEventListener("hashchange", f);
  }, []);
  return ALIAS[h] ?? h;
};

export function Mark({ size = 30 }: { size?: number }) {
  // Original mark: a rising probability curve breaking out of a frame, the "beyond the odds" moment.
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" rx="10" fill="#142014" stroke="#a3ff72" strokeOpacity=".4" />
      <path d="M14 46 C24 46 26 30 34 30 S44 22 50 14" fill="none" stroke="#a3ff72" strokeWidth="6" strokeLinecap="round" />
      <circle cx="50" cy="14" r="6" fill="#FFFFFF" />
      <path d="M14 52h22" stroke="#a3ff72" strokeOpacity=".45" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
const Brand = () => <span className="logo"><Mark /><span className="logo-word">IMD <span className="logo-accent">PICKS</span></span></span>;

function SportsGallery({ sports }: { sports: string[] }) {
  const t = useT();
  const rail = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const measure = () => setEnds({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
    measure();
    const size = new ResizeObserver(measure);
    size.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => { size.disconnect(); el.removeEventListener("scroll", measure); };
  }, [sports.length]);
  const move = (direction: number) => {
    const el = rail.current;
    if (el) el.scrollBy({ left: direction * el.clientWidth * .85,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };
  return <section className="stack gallery" aria-labelledby="sp-h">
    <div className="sec-head"><div><span className="arena-eyebrow">{t("Explore the sports")}</span><h2 id="sp-h">{t("Your sports. Your selection.")}</h2></div>
      {!(ends.start && ends.end) && <div className="gallery-controls">
        <button type="button" aria-label={t("Previous sports")} aria-controls="sport-gallery" disabled={ends.start} onClick={() => move(-1)}>←</button>
        <button type="button" aria-label={t("Next sports")} aria-controls="sport-gallery" disabled={ends.end} onClick={() => move(1)}>→</button>
      </div>}
    </div>
    <ul className="sport-tiles" ref={rail} id="sport-gallery">{sports.map(s => (
      <li key={s}><a className="tile" href={`#/sports/${encodeURIComponent(s)}`}>
        {PHOTOS[s] ? <img src={`./img/${PHOTOS[s]}.webp?v=fc0fe2f8`} alt="" loading="lazy" width={640} height={400} />
          : <span className="tile-art" style={{ "--c": sportFor(s)?.color ?? "#40E5AC" } as CSSProperties} aria-hidden="true" />}
        <span className="tile-sport-mark"><SportGlyph sport={s} /></span>
        <span className="tile-name">{t(s)}</span><span className="tile-arrow"><ArrowIcon diagonal /></span>
      </a></li>
    ))}</ul>
    <a className="experience-link" href="#/sports">{t("Explore all sports & esports")} <ArrowIcon /></a>
  </section>;
}

// Open the standalone practice site only on demand. No client data in the URL.
const playFree: Record<Lang, string> = {
  en: "Play free", fr: "Jouer gratuitement", es: "Jugar gratis", ru: "Играть бесплатно",
  ja: "無料でプレイ", zh: "免费玩", pt: "Jogar grátis", it: "Gioca gratis", th: "เล่นฟรี",
  "en-NG": "Play free", pcm: "Play for free", hi: "मुफ़्त खेलें",
};

function PracticeLink() {
  const lang = useLang();
  return (
    <a className="practice-link" target="_blank" rel="noopener noreferrer"
      href={`https://pepe-run.launch-3500-imd-picks-complete.pages.dev/play/#${lang === "fr" ? "fr" : "en"}`}>
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M7 6h10c2 0 3 1.5 3.5 4l1.1 6c.6 3-2 4-3.7 2.3L15.6 16H8.4l-2.3 2.3C4.4 20 1.8 19 2.4 16l1.1-6C4 7.5 5 6 7 6Z" />
        <path d="M6 11h4m-2-2v4m7-1h.1m2.4-2h.1" />
      </svg>
      <span>PEPE RUN<small>{playFree[lang]}</small></span>
      <span aria-hidden="true">↗</span>
    </a>
  );
}

function Home({ onCheckout }: { onCheckout: () => void }) {
  const gate = usePaidGate();
  const t = useT();
  const { data, err: schedErr, retry } = useSchedule();
  const slip = useSlip();
  const picked = new Set(slip.map((g) => g.key));
  const [recent, setRecent] = useState<Analysis[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => { setErr(null); scanAnalyses().then(setRecent).catch((e) => setErr(String(e?.message ?? e))); }, [n]);
  const unknown = (x: string) => (recent ? x : err ? t("Unknown") : "…");
  // Only events still open for research (before their dynamic deadline) are featured; those with a bookmaker line come first,
  // and eligible events without one fill the remaining slots.
  // V16.8 revision: an MLB fixture that is not selectable (time unconfirmed, not on ESPN yet, or the sources disagree) is
  // not research-ready, so it is left out of Next up; it stays in the Baseball calendar with its published date.
  const open = (data?.events ?? []).filter((g) => !tooSoon(g) && !g.unconfirmed);
  // Discovery is the supported sport catalogue, not an availability claim. A partial schedule feed must not
  // erase other sports from the photographic navigation; event eligibility remains in GamesList.
  const tiles = useMemo(() => {
    return [...new Set(["UFC", "NHL", "NFL", "NBA", "Football", "Tennis", ...SPORTS, ...(data?.events ?? []).map((g) => g.league.sport)])].filter(name => !isRetiredCategory(name));
  }, [data]);
  const next = [...open.filter((g) => noVig(g.odds)), ...open.filter((g) => !noVig(g.odds))].slice(0, 4);
  const delivered = recent?.filter((r) => r.outcome?.status === 0).length ?? 0;
  return (
    <>
      <ArenaStrip />
      <div className="cover arena-cover">
        <section className="hero" aria-labelledby="hero-h">
          <picture className="hero-art">
            <source media="(max-width: 650px)" srcSet="./img/swarm-ice-mobile.webp?v=fc0fe2f8" width={850} height={572} />
            <img className="hero-img" src="./img/swarm-ice.webp?v=fc0fe2f8" alt="" width={1800} height={750} fetchPriority="high" />
          </picture>
          <PracticeLink />
          <div className="hero-copy">
            <span className="arena-eyebrow">IMD PICKS <span aria-hidden="true">/</span> {t("Sports intelligence")}</span>
            <h1 id="hero-h">{t("Beyond the Odds.")}</h1>
            <p className="hero-tagline">{t("Into the game.")}</p>
            <p className="lede">{t("Explore sports. Choose your events. See the Swarm’s predictions, alternatives and reasoning in one clear report.")}</p>
            <div className="cta"><a className="btn primary" href="#/sports">{t("Build your report")} <ArrowIcon /></a><a className="btn ghost" href="#/live"><span className="score-signal" aria-hidden="true" />{t("Live scores")}</a>{liveSlip(slip).length > 0 && <button className="btn ghost" onClick={onCheckout}>{gate ? t("Research {n} for {p} IMD", { n: liveSlip(slip).length, p: priceText(liveSlip(slip).length) }) : t("Preview checkout")}</button>}</div>
            {!gate && <p className="fine pause-note" role="status">{t("Paid research is paused. You can browse events and save selections.")}</p>}
            <div className="hero-specs"><span><b className="num">{priceText(1)} IMD</b> {t("{n} events", { n: "1–4" })}</span><span>{t("Plus network gas")}</span></div>
          </div>
        </section>
        <aside className="hero-side" aria-labelledby="nu-h">
          <div className="sec-head"><div><span className="arena-eyebrow">{t("Research your next game")}</span><h2 id="nu-h" className="hs-h">{t("Next up")}</h2></div><span className="panel-cross" aria-hidden="true">+</span></div>
          {!data && !schedErr && <ul className="hs-list" aria-hidden="true">{[0, 1, 2].map((i) => <li key={i} className="hs-row skeleton" />)}</ul>}
          {/* V9.1: an outage leaves the inventory unknown, so it is never shown as an empty slate. */}
          {((data && next.length === 0 && data.failed.length > 0) || (!data && schedErr)) && <div className="load-fail" role="alert"><p className="err-text">{t("Could not load upcoming events.")}</p><button className="btn small ghost" onClick={retry}>{t("Retry schedules")}</button></div>}
          {data && next.length === 0 && data.failed.length === 0 && <p className="fine">{t("No events open for research right now. Each event shows when its research closes.")}</p>}
          {next.length > 0 && <ul className="hs-list">{next.slice(0, 4).map((g) => <li key={g.key}><a href={`#/sports/${encodeURIComponent(g.league.sport)}`} className="hs-row"><span className="league">{g.league.name}</span><span className="hs-match"><span className="hs-marks" aria-hidden="true">{g.competitors.slice(0, 2).map(c => <Logo c={c} size={25} key={c.name} />)}</span><span className="hs-name">{g.label}</span></span>
            <time className="fine num" dateTime={g.start}>{timeFmt(g.start)}</time></a></li>)}</ul>}
          <a className="hs-footer" href="#/sports">{t("Browse sports")} <ArrowIcon /></a>
        </aside>
      </div>
      <SportsGallery sports={tiles} />
      <section className="stack" aria-labelledby="up-h">
        <div className="sec-head"><div><span className="arena-eyebrow">{t("Choose your lineup")}</span><h2 id="up-h">{t("Upcoming events")}</h2></div><a className="experience-link" href="#/sports">{data?.events.length ? t("All {n} events", { n: data.events.length }) : t("Browse sports")} <ArrowIcon /></a></div>
        {!data && <ul className="grid" aria-hidden="true">{[0, 1, 2, 3].map((i) => <li key={i} className="game skeleton" />)}</ul>}
        <ul className="grid">{next.map((g) => <li key={g.key}><GameCard g={g} on={picked.has(g.key)} onPick={toggle} /></li>)}</ul>
        {data && data.failed.length > 0 && next.length === 0 && <div className="load-fail spaced" role="alert"><p className="err-text">{t("ESPN schedules could not be loaded.")}</p><button className="btn small ghost" onClick={retry}>{t("Retry schedules")}</button></div>}
        {data && data.failed.length === 0 && next.length === 0 && <p className="note" role="status">{t("No events open for research right now. Each event shows when its research closes.")}</p>}
        {next.length > 0 && <p className="fine">{t("Percentages beside each name are the bookmaker's no-vig probabilities from the ESPN line, not the Swarm's.")}</p>}
      </section>
      <ReportExperience />
      <PricingExperience />
      <section className="arena-how" aria-labelledby="arena-how-h"><div className="sec-head"><div><span className="arena-eyebrow">{t("How it works")}</span><h2 id="arena-how-h">{t("From selection to perspective.")}</h2></div><a className="experience-link" href="#/how">{t("View the process")} <ArrowIcon /></a></div><div className="steps three">
        <div className="card step"><span className="step-n num">1</span><h3>{t("You select")}</h3><p>{t("Browse upcoming events and add up to 14 to your selection.")}</p></div>
        <div className="card step"><span className="step-n num">2</span><h3>{t("The Swarm researches")}</h3><p>{t("Specialists, a model, both sides argued and a critic. No pick when there is no edge.")}</p></div>
        <div className="card step"><span className="step-n num">3</span><h3>{t("Reports linked to your wallet")}</h3><p>{t("Open My Research with the wallet you used to order to find your reports and picks.")}</p></div>
      </div></section>
      <section className="chart-grid two-col">
        <div className="card">
          <div className="sec-head"><h2>{t("Research activity")}</h2></div>
          <p className="fine">{t("Anonymous totals only. Individual research is private to the wallet that paid for it.")}</p>
          {!recent && !err && <p className="muted" role="status">{t("Reading Ethereum…")}</p>}
          {err && <ReadFailed inline what={t("Recent research")} err={err} retry={() => setN((x) => x + 1)} />}
          {recent && recent.length === 0 && <p className="muted">{t("No paid analyses yet. Yours could be the first.")}</p>}
          <dl className="facts">
            <div><dt>{t("Analyses paid on Ethereum")}</dt><dd className="num">{unknown(String(recent?.length))}</dd></div>
            <div><dt>{t("Reports delivered")}</dt><dd className="num">{unknown(String(delivered))}</dd></div>
          </dl>
        </div>
        <HomePerformance />
      </section>
    </>
  );
}

function MobilePick({ game }: { game: Game }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = `picked-match-${game.key}`;
  return <li className="mobile-pick">
    <div className="mobile-pick-row">
      <button className="pick-disclosure" type="button" aria-expanded={open} aria-controls={id}
        aria-label={`${t(open ? "Hide" : "Compare")} · ${game.label}`} onClick={() => setOpen(!open)}>
        <span className="league">{game.league.name}</span>
        <span className="pick-name">{game.label}</span>
      </button>
      <RemovePick g={game} />
    </div>
    <InlineScore path={game.league.path} id={game.espnId} start={game.start} />
    <div id={id} hidden={!open}>{open && <Matchup g={game} />}</div>
  </li>;
}

function Picks({ onCheckout }: { onCheckout: () => void }) {
  const t = useT();
  const slip = useSlip();
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 699px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 699px)");
    const update = () => setCompact(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return (
    <>
      <h1 className="page-h">{t("My Picks")}</h1>
      <div className="layout">
        <div className="stack">
          {slip.length === 0 ? <div className="card empty"><p>{t("No events selected yet.")}</p><a className="btn primary" href="#/sports">{t("Browse sports")}</a></div> : compact ? (
            <ul className="mobile-picks" aria-label={t("Your selection")}>
              {slip.map(game => <MobilePick key={game.key} game={game} />)}
            </ul>
          ) : (
            <ul className="grid">{slip.map((g) => {
              const nv = noVig(g.odds);
              return <li key={g.key} className="card">
                <div className="pick-row"><div><span className="league">{g.league.name}</span><h3>{g.label}</h3></div><RemovePick g={g} /></div>
                <InlineScore path={g.league.path} id={g.espnId} start={g.start} />
                <Matchup g={g} />
                <dl className="facts sr">
                  {g.competitors.map((c) => <div key={c.name}><dt>{c.name}{c.record ? ` (${c.record})` : ""}</dt><dd className="num">{nv && c.side ? `${t("book")} ${pct(c.side === "home" ? nv.home : nv.away, 1)}` : t("no line")}</dd></div>)}
                  {nv?.draw !== undefined && <div><dt>{t("Draw")}</dt><dd className="num">{t("book")} {pct(nv.draw, 1)}</dd></div>}
                  {nv && <div><dt>{t("Bookmaker margin")}</dt><dd className="num">{pct(nv.margin, 1)}</dd></div>}
                </dl>
              </li>;
            })}</ul>
          )}
        </div>
        {slip.length > 0 && <aside className="aside always" id="picks-panel" aria-label={t("Selection panel")}><Slip onCheckout={onCheckout} /></aside>}
        {slip.length === 0 && <aside className="aside" aria-label={t("Selection panel")}><Slip onCheckout={onCheckout} /></aside>}
      </div>
    </>
  );
}

function App() {
  useCheckoutLive();
  const gate = usePaidGate();
  const t = useT();
  const lang = useLang();
  const hash = useHash();
  const slip = useSlip();
  const [pay, setPay] = useState(false);
  const [addEvent, setAddEvent] = useState<AddEventSeed>();
  useEffect(() => { setAddEvent(undefined); }, [hash]);
  const [coupon, setCoupon] = useState<Coupon>();
  const mine = /^#\/research\/(0x[0-9a-fA-F]{64})$/.exec(hash)?.[1];
  const pub = /^#\/r\/(0x[0-9a-fA-F]{64})\/(\d+)$/.exec(hash);
  const rec = /^#\/recovered\/([0-9a-fA-F-]{36})$/.exec(hash)?.[1];
  const liveScores = hash === "#/live" || hash.startsWith("#/live?");
  const page = hash === "#/request" || hash.startsWith("#/request?") ? "#/request" : hash.startsWith("#/stake?") ? "#/stake" : liveScores ? "#/live" : mine || pub || rec ? "#/research" : /^#\/sports\/[^/]+$/.test(hash) ? "#/sports" : HIDDEN.includes(hash) ? hash : NAV.find((n) => n.hash === hash)?.hash ?? "#/";
  // V16.7.1: the control that opened checkout (the dock's button, a panel button) stays mounted while the sheet is open
  // and gets focus back when it closes, after the nested wallet chooser has returned focus to its own opener.
  const opener = useRef<HTMLElement | null>(null);
  const checkout = (review?: Coupon) => { setCoupon(review); opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null; setPay(true); };
  useEffect(() => {
    if (pay || !opener.current) return;
    const el = opener.current; opener.current = null;
    const id = setTimeout(() => { if (el.isConnected && !el.closest("[inert],[hidden]")) el.focus(); }, 0);
    return () => clearTimeout(id);
  }, [pay]);
  useEffect(() => { document.title = page === "#/" ? `IMD PICKS · ${t("Beyond the Odds.").replace(/\.$/, "")}` : `${t(NAV.find((n) => n.hash === page)?.label ?? (page === "#/live" ? "Live scores" : page === "#/admin" ? "Admin" : "Research"))} · IMD PICKS`; }, [page, lang]); // eslint-disable-line
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>{t("Skip to content")}</a>
      <header className="top">
        <a className="brand" href="#/" aria-label={t("IMD PICKS home")}><Brand /></a>
        <nav aria-label={t("Main")} className="nav">{NAV.slice(1).map((n) => <a key={n.hash} href={n.hash} aria-current={page === n.hash || (n.hash === "#/mine" && page === "#/research") ? "page" : undefined}>{t(n.label)}</a>)}</nav>
        <HeaderBell />
        <label className="lang-wrap">
          {/* Phones show only the active code; the select itself (full native names) sits on top and opens the picker. */}
          <span className="lang-code" aria-hidden="true">{LANGS.find((l) => l.id === lang)?.short}</span>
          <select className="lang-sel" value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label={`${t("Language")}, ${LANGS.find((l) => l.id === lang)?.label ?? ""}`}>
            {LANGS.map((l) => <option key={l.id} value={l.id} lang={l.id}>{l.short} · {l.label}</option>)}
          </select>
        </label>
        <a className="btn ghost slip-btn" href="#/picks" aria-label={`${t("My Picks")}, ${slip.length} / 14`}>{t("Picks")} <span className="pill-n num">{slip.length}</span></a>
        <AccountControl />
      </header>
      <nav aria-label={t("Sections")} className="mnav">{NAV.map((n) => <a key={n.hash} href={n.hash} aria-current={page === n.hash || (n.hash === "#/mine" && page === "#/research") ? "page" : undefined}>{t(n.label)}</a>)}</nav>
      <main id="main" data-page={page.slice(2).split(/[/?]/)[0] || "home"} className={page === "#/" ? "wrap editorial-home" : "wrap"} tabIndex={-1}>
        {page === "#/" && <Home onCheckout={() => checkout()} />}
        {page === "#/live" && <Scoreboard query={hash.split("?")[1] ?? ""} />}
        {page === "#/sports" && <div className="layout sports-layout"><GamesList onAddEvent={setAddEvent} onResearch={checkout} renderBanner={sport => <SportBanner sport={sport} />} /><aside className="aside" aria-label={t("Selection panel")}><Slip onCheckout={() => checkout()} /></aside></div>}
        {page === "#/stake" && <StakePage key={hash} checkout={checkout} />}
        {page === "#/request" && <ResearchRequestPage key={hash} checkout={checkout} />}
        {page === "#/picks" && <Picks onCheckout={() => checkout()} />}
        {page === "#/research" && (rec ? <RecoveredResearch jobId={rec} /> : mine ? <MyResearch slipId={mine} /> : pub ? <PrivateResearch key={hash} requestId={pub[1] as `0x${string}`} block={BigInt(pub[2])} /> : <Dashboard />)}
        {page === "#/mine" && <Dashboard />}
        {page === "#/record" && <Record />}
        {page === "#/swap" && (<><h1 className="page-h">{t("Swap")}</h1><p className="muted lede-s">{t("Choose the network where your funds are held and the network where you want to receive them.")}</p><div className="swap-wrap"><Swap /></div></>)}
        {page === "#/admin" && <Admin />}
        {page === "#/how" && <How />}
      </main>
      {slip.length > 0 && page !== "#/stake" && page !== "#/request" && page !== "#/mine" && page !== "#/research" && (
        <div className="dock" role="region" aria-label={t("Selection")} hidden={pay}>
          {page === "#/picks" ? <button className="dock-l linkish plain" onClick={() => document.getElementById("picks-panel")?.scrollIntoView({ behavior: "smooth", block: "start" })}>{t("{n} selected · save", { n: slip.length })}</button>
            : page === "#/sports" || page === "#/" ? (
              <details className="dock-edit" onKeyDown={e => {
                if (e.key === "Escape" && e.currentTarget.open) {
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector("summary")?.focus();
                }
              }}>
                <summary>{t("Edit picks")} <span className="num">{slip.length}</span></summary>
                <div className="dock-selection">
                  <h2>{t("Your selection")}</h2>
                  <ul className="slip-list">{slip.map(g => <li key={g.key} className="slip-game">
                    <div className="slip-info"><span className="league">{g.league.name}</span><span className="block">{g.label}</span><InlineScore path={g.league.path} id={g.espnId} start={g.start} /></div>
                    <RemovePick g={g} />
                  </li>)}</ul>
                  <a href="#/picks">{t("My Picks")}</a>
                </div>
              </details>
            ) : <a href="#/picks" className="dock-l">{t("{n} selected · review", { n: slip.length })}</a>}
          <button className="btn primary small" onClick={() => checkout()} disabled={!liveSlip(slip).length}>{gate ? t("Research for {p} IMD", { p: priceText(liveSlip(slip).length) }) : t("Preview checkout")}</button>
        </div>
      )}
      <footer className="foot wrap">
        <div className="foot-brand"><Brand /><p className="strong">{t("Beyond the Odds.")}</p><p className="fine">{t("Research, not betting advice. No profit is guaranteed. 18+ or the legal age where you live. Help: 1-800-GAMBLER.")}</p></div>
        <div><a className="btn ghost" href="https://t.me/+b0j27hAiXshiNGYx" target="_blank" rel="noopener noreferrer">{t("Get support on Telegram")}</a></div>
        <p className="fine">{t("1 IMD for 1–4 events, 1.5 IMD for 5–9, 2 IMD for 10–14, plus gas.")} {t("Paid in the IMD token {token} on Ethereum Mainnet. Every payment is public on Etherscan.", { token: short(IMD) })} <a href={etherscan("token", IMD)} target="_blank" rel="noreferrer">Etherscan</a> · <a href="#/how">{t("Payment terms and disclosures")}</a> · <a href="./photo-credits.html">{t("Photo credits")}</a></p>
      </footer>
      {/* V14: every new order goes through the atomic checkout contract (one transaction: Swarm job, burn, rewards). */}
      {addEvent && page === "#/sports" && <AddEventDialog seed={addEvent} dismiss={() => setAddEvent(undefined)} checkout={checkout} />}
      {pay && <AtomicCheckout coupon={coupon} onClose={() => setPay(false)} />}
    </>
  );
}

// V16.3: read the owner's runtime switch file first (fail closed, 4 s cap), then start Worker polling and render.
void loadRuntime().finally(() => { startCapacity(); startLatency(); createRoot(document.getElementById("root")!).render(<StrictMode><WalletProvider><App /></WalletProvider></StrictMode>); });
