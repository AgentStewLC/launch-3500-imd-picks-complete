import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { BURN, DEVELOPER, IMD, INTAKE, etherscan, short } from "./config";
import { GameCard, GamesList, Slip, SPORTS, liveSlip, noVig, pct, toggle, useSchedule, useSlip } from "./games";
import { Checkout } from "./checkout";
import { Swap } from "./swap";
import { Dashboard, Economy, How, MyResearch, ReadFailed, Record, ResearchIndex, ResearchView, shareHash } from "./pages";
import { scanAnalyses, type Analysis } from "./swarm";
import { AccountControl, WalletProvider } from "./wallet";

const NAV = [
  { hash: "#/", label: "Home" }, { hash: "#/sports", label: "Sports" }, { hash: "#/picks", label: "My Picks" }, { hash: "#/research", label: "Swarm Research" },
  { hash: "#/dashboard", label: "My Dashboard" }, { hash: "#/record", label: "Track Record" }, { hash: "#/swap", label: "Swap" }, { hash: "#/economy", label: "Token Economy" }, { hash: "#/how", label: "How It Works" },
];
const ALIAS: Record<string, string> = { "#/history": "#/dashboard", "#/safe": "#/how" };
const useHash = () => {
  const [h, set] = useState(location.hash || "#/");
  useEffect(() => {
    const f = () => { set(location.hash || "#/"); scrollTo(0, 0); requestAnimationFrame(() => document.getElementById("main")?.focus({ preventScroll: true })); };
    addEventListener("hashchange", f); return () => removeEventListener("hashchange", f);
  }, []);
  return ALIAS[h] ?? h;
};

export function Mark({ size = 30 }: { size?: number }) {
  // Original mark: a rising probability curve breaking out of a frame, the "beyond the odds" moment.
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" rx="18" fill="#111C2C" />
      <path d="M14 46 C24 46 26 30 34 30 S44 22 50 14" fill="none" stroke="#40E5AC" strokeWidth="6" strokeLinecap="round" />
      <circle cx="50" cy="14" r="6" fill="#FFFFFF" />
      <path d="M14 52h22" stroke="#40E5AC" strokeOpacity=".45" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
const Brand = () => <span className="logo"><Mark /><span className="logo-word">IMD <span className="logo-accent">PICKS</span></span></span>;

const PHOTOS: Record<string, string> = { NBA: "nba", NHL: "nhl", NFL: "nfl", MLB: "mlb", Tennis: "tennis", Football: "football", UFC: "ufc" };

function Home({ onCheckout }: { onCheckout: () => void }) {
  const { data } = useSchedule();
  const slip = useSlip();
  const picked = new Set(slip.map((g) => g.key));
  const [recent, setRecent] = useState<Analysis[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => { setErr(null); scanAnalyses().then(setRecent).catch((e) => setErr(String(e?.message ?? e))); }, [n]);
  const unknown = (x: string) => (recent ? x : err ? "Unknown" : "…");
  const withOdds = (data?.events ?? []).filter((g) => noVig(g.odds)).slice(0, 4);
  const next = withOdds.length >= 2 ? withOdds : (data?.events ?? []).slice(0, 4);
  const delivered = recent?.filter((r) => r.outcome?.status === 0).length ?? 0;
  return (
    <>
      <section className="hero" aria-labelledby="hero-h">
        <img className="hero-img" src="./img/hero.webp" alt="" width={1600} height={900} fetchPriority="high" />
        <div className="hero-copy">
          <h1 id="hero-h">Beyond the Odds.</h1>
          <p className="hero-line">You select the games. The Swarm does the thinking.</p>
          <p className="lede">Pick 1 to 14 events. For 1 IMD, AI agents estimate their own probabilities and compare them with the bookmaker's.</p>
          <div className="cta"><a className="btn primary" href="#/sports">Select events</a>{slip.length > 0 && <button className="btn ghost" onClick={onCheckout}>Research {liveSlip(slip).length} for 1 IMD</button>}</div>
        </div>
      </section>
      <section className="stack" aria-labelledby="up-h">
        <div className="sec-head"><h2 id="up-h">Upcoming events</h2><a href="#/sports">{data?.events.length ? `All ${data.events.length} events` : "Browse sports"}</a></div>
        {!data && <ul className="grid" aria-hidden="true">{[0, 1, 2, 3].map((i) => <li key={i} className="game skeleton" />)}</ul>}
        <ul className="grid">{next.map((g) => <li key={g.key}><GameCard g={g} on={picked.has(g.key)} onPick={toggle} /></li>)}</ul>
        {data && next.length === 0 && <p className="note" role="status">{data.failed.length ? "ESPN schedules could not be loaded right now. Try again in a minute." : "No upcoming events on the ESPN schedules right now."}</p>}
        <p className="fine">Percentages beside each name are the bookmaker's no-vig probabilities from the ESPN line, not the Swarm's.</p>
      </section>
      <section className="stack" aria-labelledby="sp-h">
        <h2 id="sp-h">Seven sports, one analysis</h2>
        <ul className="sport-tiles">{SPORTS.map((s) => (
          <li key={s}><a className="tile" href="#/sports"><img src={`./img/${PHOTOS[s]}.webp`} alt="" loading="lazy" width={640} height={400} /><span>{s}</span></a></li>
        ))}</ul>
      </section>
      <section className="steps three" aria-label="How it works">
        <div className="card step"><span className="step-n num">1</span><h3>You select</h3><p>Up to 14 events across UFC, NHL, NFL, NBA, MLB, tennis and football.</p></div>
        <div className="card step"><span className="step-n num">2</span><h3>The Swarm researches</h3><p>Specialists, a model, both sides argued and a critic. No pick when there is no edge.</p></div>
        <div className="card step"><span className="step-n num">3</span><h3>Results stay public</h3><p>Paid, recorded and settled on Ethereum and ESPN, wins and losses alike.</p></div>
      </section>
      <section className="chart-grid two-col">
        <div className="card">
          <div className="sec-head"><h2>Recent research</h2><a href="#/research">Open</a></div>
          {!recent && !err && <p className="muted" role="status">Reading Ethereum…</p>}
          {err && <ReadFailed what="Recent research" err={err} retry={() => setN((x) => x + 1)} />}
          {recent && recent.length === 0 && <p className="muted">No paid analyses yet. Yours could be the first.</p>}
          <ul className="ledger">{recent?.slice(0, 4).map((r) => <li key={r.requestId}><a href={shareHash(r)}>{r.games} events · block {r.block.toString()}</a><span className="fine">{r.outcome ? (r.outcome.status === 0 ? "Delivered" : "Ended") : "Researching"}</span></li>)}</ul>
        </div>
        <div className="card">
          <div className="sec-head"><h2>Verified performance</h2><a href="#/record">Track Record</a></div>
          <dl className="facts">
            <div><dt>Analyses paid on Ethereum</dt><dd className="num">{unknown(String(recent?.length))}</dd></div>
            <div><dt>Reports delivered</dt><dd className="num">{unknown(String(delivered))}</dd></div>
          </dl>
          <p className="fine">Wins, losses and calibration are computed on the Track Record page from delivered reports only.</p>
        </div>
      </section>
    </>
  );
}

function Picks({ onCheckout }: { onCheckout: () => void }) {
  const slip = useSlip();
  return (
    <>
      <h1 className="page-h">My Picks</h1>
      <div className="layout">
        <div className="stack">
          {slip.length === 0 ? <div className="card empty"><p>No events selected yet.</p><a className="btn primary" href="#/sports">Browse sports</a></div> : (
            <ul className="grid">{slip.map((g) => {
              const nv = noVig(g.odds);
              return <li key={g.key} className="card">
                <span className="league">{g.league.name}</span><h3>{g.label}</h3>
                <dl className="facts">
                  {g.competitors.map((c) => <div key={c.name}><dt>{c.name}{c.record ? ` (${c.record})` : ""}</dt><dd className="num">{nv && c.side ? `book ${pct(c.side === "home" ? nv.home : nv.away, 1)}` : "no line"}</dd></div>)}
                  {nv?.draw !== undefined && <div><dt>Draw</dt><dd className="num">book {pct(nv.draw, 1)}</dd></div>}
                  {nv && <div><dt>Bookmaker margin</dt><dd className="num">{pct(nv.margin, 1)}</dd></div>}
                </dl>
                <button className="btn ghost small" onClick={() => toggle(g)}>Remove</button>
              </li>;
            })}</ul>
          )}
        </div>
        {slip.length > 0 && <aside className="aside always" id="picks-panel" aria-label="Selection panel"><Slip onCheckout={onCheckout} /></aside>}
        {slip.length === 0 && <aside className="aside" aria-label="Selection panel"><Slip onCheckout={onCheckout} /></aside>}
      </div>
    </>
  );
}

function App() {
  const hash = useHash();
  const slip = useSlip();
  const [pay, setPay] = useState(false);
  const mine = /^#\/research\/(0x[0-9a-fA-F]{64})$/.exec(hash)?.[1];
  const pub = /^#\/r\/(0x[0-9a-fA-F]{64})\/(\d+)$/.exec(hash);
  const page = mine || pub ? "#/research" : NAV.find((n) => n.hash === hash)?.hash ?? "#/";
  const checkout = () => setPay(true);
  useEffect(() => { document.title = page === "#/" ? "IMD PICKS · Beyond the Odds" : `${NAV.find((n) => n.hash === page)?.label} · IMD PICKS`; }, [page]);
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <header className="top">
        <a className="brand" href="#/" aria-label="IMD PICKS home"><Brand /></a>
        <nav aria-label="Main" className="nav">{NAV.slice(1).map((n) => <a key={n.hash} href={n.hash} aria-current={page === n.hash ? "page" : undefined}>{n.label}</a>)}</nav>
        <a className="btn ghost slip-btn" href="#/picks" aria-label={`My Picks, ${slip.length} of 14 selected`}>Picks <span className="pill-n num">{slip.length}</span></a>
        <AccountControl />
      </header>
      <nav aria-label="Sections" className="mnav">{NAV.map((n) => <a key={n.hash} href={n.hash} aria-current={page === n.hash ? "page" : undefined}>{n.label}</a>)}</nav>
      <main id="main" className="wrap" tabIndex={-1}>
        {page === "#/" && <Home onCheckout={checkout} />}
        {page === "#/sports" && (<><h1 className="page-h">Sports</h1><div className="layout"><GamesList /><aside className="aside" aria-label="Selection panel"><Slip onCheckout={checkout} /></aside></div></>)}
        {page === "#/picks" && <Picks onCheckout={checkout} />}
        {page === "#/research" && (mine ? <MyResearch slipId={mine} /> : pub ? <ResearchView requestId={pub[1] as `0x${string}`} block={BigInt(pub[2])} /> : <ResearchIndex />)}
        {page === "#/dashboard" && <Dashboard />}
        {page === "#/record" && <Record />}
        {page === "#/swap" && (<><h1 className="page-h">Swap</h1><p className="muted lede-s">Swap between ETH, IMD, USDC and USDT from your own wallet. Quotes from the KyberSwap aggregator, with no platform fee.</p><div className="swap-wrap"><Swap /></div></>)}
        {page === "#/economy" && <Economy />}
        {page === "#/how" && <How />}
      </main>
      {slip.length > 0 && !pay && (
        <div className="dock" role="region" aria-label="Selection">
          {page === "#/picks" ? <button className="dock-l linkish plain" onClick={() => document.getElementById("picks-panel")?.scrollIntoView({ behavior: "smooth", block: "start" })}>{slip.length} selected · save</button>
            : <a href="#/picks" className="dock-l">{slip.length} selected · review</a>}
          <button className="btn primary small" onClick={checkout} disabled={!liveSlip(slip).length}>Research for 1 IMD</button>
        </div>
      )}
      <footer className="foot wrap">
        <div className="foot-brand"><Brand /><p className="fine">Research, not betting advice. No profit is guaranteed. 18+ or the legal age where you live. Help: 1-800-GAMBLER.</p></div>
        <p className="fine">Paid only in the <a href={etherscan("token", IMD)} target="_blank" rel="noreferrer">IMD token {short(IMD)}</a> on Ethereum: 0.50 IMD to the Swarm through the <a href={etherscan("address", INTAKE)} target="_blank" rel="noreferrer">IdentityMD Intake</a>, 0.25 IMD to the developer <a href={etherscan("address", DEVELOPER)} target="_blank" rel="noreferrer">{short(DEVELOPER)}</a>, 0.25 IMD burned at <a href={etherscan("address", BURN)} target="_blank" rel="noreferrer">{short(BURN)}</a>.</p>
      </footer>
      {pay && <Checkout onClose={() => setPay(false)} onPaid={(id) => { setPay(false); location.hash = `#/research/${id}`; }} />}
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><WalletProvider><App /></WalletProvider></StrictMode>);
