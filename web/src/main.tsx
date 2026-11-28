import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./base.css";
import "./app.css";
import { DEVELOPER, IMD, INTAKE, BURN, etherscan, short } from "./config";
import { GamesList, Slip, SportArt, useSlip } from "./games";
import { Checkout } from "./checkout";
import { Swap } from "./swap";
import { History, Record, Research, Safe } from "./pages";
import { AccountControl, WalletProvider } from "./wallet";

const NAV = [{ hash: "#/", label: "Games" }, { hash: "#/swap", label: "Swap" }, { hash: "#/history", label: "History" }, { hash: "#/record", label: "Track record" }, { hash: "#/safe", label: "Play safe" }];
const useHash = () => {
  const [h, set] = useState(location.hash || "#/");
  useEffect(() => { const f = () => { set(location.hash || "#/"); scrollTo(0, 0); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return h;
};

function Logo() {
  return (
    <span className="logo">
      <svg className="logo-mark" width="30" height="30" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2EE6A0" /><stop offset="1" stopColor="#46CDF2" /></linearGradient></defs><rect x="1" y="1" width="62" height="62" rx="16" fill="#0D141B" stroke="#1E2B36" strokeWidth="2" /><path d="M19 50V14h13a12 12 0 0 1 0 24H19" fill="none" stroke="url(#lg)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="31" cy="26" r="4.5" fill="#F2C14E" /><path d="M36 46.5l5 4.5 10-12" fill="none" stroke="url(#lg)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <span className="logo-word">IMD <span className="logo-accent">PICKS</span></span>
    </span>
  );
}

function App() {
  const hash = useHash();
  const slip = useSlip();
  const [slipOpen, setSlipOpen] = useState(false);
  const [pay, setPay] = useState(false);
  const research = /^#\/research\/(0x[0-9a-fA-F]{64})$/.exec(hash)?.[1];
  const page = research ? "research" : NAV.find((n) => n.hash === hash)?.hash ?? "#/";
  useEffect(() => { if (!slipOpen) return; const k = (e: KeyboardEvent) => e.key === "Escape" && setSlipOpen(false); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [slipOpen]);
  const checkout = () => { setSlipOpen(false); setPay(true); };
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <a className="brand" href="#/" aria-label="IMD PICKS home"><Logo /></a>
        <nav aria-label="Main" className="nav">{NAV.map((n) => <a key={n.hash} href={n.hash} aria-current={page === n.hash ? "page" : undefined}>{n.label}</a>)}</nav>
        <button className="btn ghost slip-btn" aria-label={`Slip, ${slip.length} of 14 games`} onClick={() => setSlipOpen(true)}>Slip <span className="pill-n">{slip.length}</span></button>
        <AccountControl />
      </header>
      <nav aria-label="Sections" className="mnav">{NAV.map((n) => <a key={n.hash} href={n.hash} aria-current={page === n.hash ? "page" : undefined}>{n.label}</a>)}</nav>
      <main id="main" className="wrap">
        {page === "#/" && (
          <div className="layout">
            <div>
              <div className="hero">
                <div className="hero-copy">
                  <h1>You select the games. <span className="accent">The Swarm does the thinking.</span></h1>
                  <p className="lede">Pick up to 14 games across any sport. For 1 IMD the IMD Swarm researches each one and says where the value is, or that there is none.</p>
                </div>
                <div className="hero-art" aria-hidden="true">{["NBA", "Soccer", "NHL", "Tennis"].map((s) => <SportArt key={s} sport={s} />)}</div>
              </div>
              <GamesList />
            </div>
            <aside className="aside" aria-label="Selection builder"><Slip onCheckout={checkout} /></aside>
          </div>
        )}
        {page === "#/swap" && (<><h1 className="page-h">Swap</h1><p className="muted">Get IMD, or swap between ETH, IMD, USDC, USDT and WETH, from your own wallet.</p><div className="swap-wrap"><Swap /></div></>)}
        {page === "#/history" && (<><h1 className="page-h">History</h1><p className="muted">Slips paid from the connected wallet, with every payment verified on Ethereum.</p><History /></>)}
        {page === "#/record" && <Record />}
        {page === "#/safe" && <Safe />}
        {page === "research" && research && <Research slipId={research} />}
      </main>
      <footer className="foot wrap">
        <p>Research only. No result is guaranteed and No bet is often the right call. 18+ or the legal age where you live. Help: 1-800-GAMBLER.</p>
        <p>Payments only in the <a href={etherscan("token", IMD)} target="_blank" rel="noreferrer">IMD token {short(IMD)}</a> on Ethereum: 0.50 IMD to the Swarm through the <a href={etherscan("address", INTAKE)} target="_blank" rel="noreferrer">IdentityMD Intake</a>, 0.25 IMD to the developer <a href={etherscan("address", DEVELOPER)} target="_blank" rel="noreferrer">{short(DEVELOPER)}</a>, 0.25 IMD burned to <a href={etherscan("address", BURN)} target="_blank" rel="noreferrer">{short(BURN)}</a>.</p>
        <p className="fine">© IMD PICKS</p>
      </footer>
      {slipOpen && (
        <div className="sheet-bg" onClick={() => setSlipOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Your slip" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head"><span className="fine">Saved in this browser</span><button className="x" aria-label="Close" autoFocus onClick={() => setSlipOpen(false)}>×</button></div>
            <Slip onCheckout={checkout} />
          </div>
        </div>
      )}
      {pay && <Checkout onClose={() => setPay(false)} onPaid={(id) => { setPay(false); location.hash = `#/research/${id}`; }} />}
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><WalletProvider><App /></WalletProvider></StrictMode>);
