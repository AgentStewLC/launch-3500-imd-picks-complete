import { setActiveWallet } from "./session";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createWalletClient, custom, formatUnits, getAddress, numberToHex, type Address, type EIP1193Provider, type WalletClient } from "viem";
import { CHAIN, CHAIN_ID, IMD, erc20Abi, publicClient, short, errText } from "./config";
import { tr, useT } from "./i18n";
import { brands, brandOf, installedWallets, openWalletUrl, type Announced } from "./walletDiscovery";
import { walletIcons } from "./walletIcons";
export type { Announced } from "./walletDiscovery";

// Public Reown project ID for IMD PICKS. Only WalletConnect uses the relay.
const PROJECT_ID = "3a06579f8fb41f65997bce9365c9ea6f";

/** EIP-6963: every installed extension announces itself, so MetaMask and Rabby are listed side by side. */
let found: Announced[] = [];
const subs = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", (e: Event) => {
    const d = (e as CustomEvent<Announced>).detail;
    if (!d?.info?.uuid || typeof d.info.name !== "string" || typeof d.info.rdns !== "string" || typeof d.provider?.request !== "function" || found.some((p) => p.info.uuid === d.info.uuid || p.provider === d.provider)) return;
    found = [...found, d];
    subs.forEach((f) => f());
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}
/** Current EIP-6963 list, outside React (used by the interaction tests). */
export const __announced = () => found;
export const useAnnounced = () =>
  useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => found, () => found);

function useInstalled(sheet: boolean) {
  const announcements = useAnnounced();
  const [scan, setScan] = useState(0);
  useEffect(() => {
    const refresh = () => { window.dispatchEvent(new Event("eip6963:requestProvider")); setScan(n => n + 1); };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("ethereum#initialized", refresh);
    return () => { window.removeEventListener("focus", refresh); window.removeEventListener("ethereum#initialized", refresh); };
  }, [sheet]);
  return useMemo(() => installedWallets(announcements, window as Parameters<typeof installedWallets>[1]), [announcements, scan]);
}

const KEY = "imd-picks:wallet";
type Ctx = {
  wallet: Announced | null; address: Address | null; chainId: number | null; balance: bigint | null; ethBalance: bigint | null;
  client: WalletClient | null; connecting: string | null; error: string | null;
  connect: (w: Announced) => Promise<void>; disconnect: () => Promise<void>; switchChain: () => Promise<string | null>; refresh: () => void;
  sheet: boolean; openSheet: (v: boolean) => void;
};
const WalletCtx = createContext<Ctx | null>(null);
export const useWallet = () => useContext(WalletCtx)!;

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<Announced | null>(null);
  const [address, setAddress] = useState<Address | null>(null);
  // V16.2.2: private Worker requests carry only the currently connected wallet's own session.
  setActiveWallet(address);
  const [chainId, setChainId] = useState<number | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [ethBalance, setEth] = useState<bigint | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, openSheet] = useState(false);
  const [tick, setTick] = useState(0);

  const installed = useInstalled(sheet);
  const generation = useRef(0);

  // Reconnect silently on reload to the wallet chosen last time (eth_accounts never prompts).
  useEffect(() => {
    if (wallet) return;
    const saved = localStorage.getItem(KEY);
    if (!saved) return;
    let active = true;
    const version = generation.current;
    const restore = async () => {
      const w = saved === "walletconnect" ? await (await import("./walletPair")).restorePair(PROJECT_ID)
        : installed.find(a => a.info.rdns === saved || brandOf(a) === saved);
      if (!w) return;
      const accounts = await w.provider.request({ method: "eth_accounts" });
      if (!accounts[0]) return;
      const account = getAddress(accounts[0]), network = Number(await w.provider.request({ method: "eth_chainId" }));
      if (active && version === generation.current && localStorage.getItem(KEY) === saved) {
        setWallet(w); setAddress(account); setChainId(network);
      }
    };
    void restore().catch(() => {});
    return () => { active = false; };
  }, [installed, wallet]);

  // Follow the chosen wallet's account and network.
  useEffect(() => {
    if (!wallet) return;
    const p = wallet.provider as EIP1193Provider & { removeListener?: (e: string, f: (...a: never[]) => void) => void };
    const clear = () => { generation.current++; localStorage.removeItem(KEY); setAddress(null); setWallet(null); setChainId(null); };
    const onAcc = (acc: string[]) => acc[0] ? setAddress(getAddress(acc[0])) : clear();
    const storage = (e: StorageEvent) => {
      if (e.key === KEY || e.key === null) {
        generation.current++; setWallet(null); setAddress(null); setChainId(null);
      }
    };
    window.addEventListener("storage", storage);
    const restored = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener("pageshow", restored);
    p.on?.("disconnect", clear);
    const onChain = (c: string) => setChainId(Number(c));
    p.on?.("accountsChanged", onAcc as never);
    p.on?.("chainChanged", onChain as never);
    return () => { window.removeEventListener("pageshow", restored); window.removeEventListener("storage", storage); p.removeListener?.("disconnect", clear); p.removeListener?.("accountsChanged", onAcc as never); p.removeListener?.("chainChanged", onChain as never); };
  }, [wallet]);

  // Balances are read from Ethereum mainnet RPCs, not from the wallet, so they are right on any network.
  useEffect(() => {
    if (!address) { setBalance(null); setEth(null); return; }
    let live = true;
    const read = () => Promise.all([
      publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "balanceOf", args: [address] }),
      publicClient.getBalance({ address }),
    ]).then(([b, e]) => { if (live) { setBalance(b); setEth(e); } }).catch(() => {});
    read();
    const t = setInterval(read, 20_000);
    return () => { live = false; clearInterval(t); };
  }, [address, tick]);

  const client = useMemo(
    () => (wallet && address ? createWalletClient({ chain: CHAIN, transport: custom(wallet.provider), account: address }) : null),
    [wallet, address],
  );

  const connect = useCallback(async (w: Announced) => {
    const version = ++generation.current;
    setConnecting(w.info.uuid); setError(null);
    try {
      const acc = (await w.provider.request({ method: "eth_requestAccounts" })) as string[];
      if (!acc[0]) throw new Error(tr("The wallet returned no account."));
      const account = getAddress(acc[0]), network = Number(await w.provider.request({ method: "eth_chainId" }));
      if (generation.current !== version) return;
      setWallet(w); setAddress(account); setChainId(network);
      localStorage.setItem(KEY, w.info.rdns);
      openSheet(false);
    } catch (e) { setError(`${w.info.name}: ${tr(errText(e))}`); }
    finally { setConnecting(null); }
  }, []);

  const disconnect = useCallback(async () => {
    generation.current++;
    setWallet(null); setAddress(null); setChainId(null);
    localStorage.removeItem(KEY);
    try {
      if (wallet?.info.rdns === "walletconnect") await (await import("./walletPair")).disconnectPair();
      else await wallet?.provider.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] } as never);
    } catch { /* not every wallet supports revoking */ }
  }, [wallet]);

  // V16.7: also returns the error it recorded (null on success), so the checkout can show a declined switch beside its button.
  const switchChain = useCallback(async (): Promise<string | null> => {
    if (!wallet) return null;
    setError(null);
    try {
      await wallet.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(CHAIN_ID) }] });
      return null;
    } catch (e) {
      if ((e as { code?: number }).code === 4902) {
        try {
          await wallet.provider.request({ method: "wallet_addEthereumChain", params: [{ chainId: numberToHex(CHAIN_ID), chainName: CHAIN.name, nativeCurrency: CHAIN.nativeCurrency, rpcUrls: ["https://ethereum-rpc.publicnode.com"], blockExplorerUrls: ["https://etherscan.io"] }] });
          return null;
        } catch (e2) { const m = tr(errText(e2)); setError(m); return m; }
      }
      const m = (e as { code?: number }).code === 4001 ? tr("Request declined in the wallet.") : tr(errText(e));
      setError(m); return m;
    }
  }, [wallet]);

  const value: Ctx = { wallet, address, chainId, balance, ethBalance, client, connecting, error, connect, disconnect, switchChain, refresh: () => setTick((t) => t + 1), sheet, openSheet };
  return <WalletCtx.Provider value={value}>{children}<ConnectSheet installed={installed} /></WalletCtx.Provider>;
}

export const fmt = (v: bigint | null, dec = 18, max = 4) => (v === null ? "…" : Number(formatUnits(v, dec)).toLocaleString(undefined, { maximumFractionDigits: max }));

const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// V9.1: native <summary> controls (the expandable payment terms) are focusable and must be part of the wrap.
const FOCUSABLE = 'a[href],summary,button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
/**
 * Modal behaviour for a sheet: focus moves into it, Tab and Shift+Tab wrap inside it, everything else on the
 * page is made inert while it is open, and focus returns to the trigger when it closes.
 */
// The element focused before the current one: autoFocus inside a sheet moves focus before its effect runs.
let focusPrev: HTMLElement | null = null, focusCur: HTMLElement | null = null;
if (typeof document !== "undefined") document.addEventListener("focusin", (e) => { if (e.target !== focusCur) { focusPrev = focusCur; focusCur = e.target as HTMLElement; } }, true);
export function useDialog(ref: RefObject<HTMLElement>, open = true) {
  useEffect(() => {
    const box = ref.current;
    if (!open || !box) return;
    // The trigger is remembered on the dialog node, so a re-run of this effect cannot replace it with a control inside the sheet.
    const mem = box as HTMLElement & { _back?: HTMLElement | null };
    if (!mem._back?.isConnected) mem._back = box.contains(document.activeElement) ? (focusPrev && !box.contains(focusPrev) ? focusPrev : null) : (document.activeElement as HTMLElement | null);
    const back = mem._back;
    const layer = box.closest(".sheet-bg") ?? box;
    const root = document.getElementById("root");
    const made: Element[] = [];
    for (const el of [...(root?.children ?? []), ...document.body.children]) {
      if (el === root || el.contains(layer) || el.hasAttribute("inert")) continue;
      el.setAttribute("inert", ""); made.push(el);
    }
    const items = () => [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => !e.closest("[inert]") && e.getClientRects().length);
    if (!box.contains(document.activeElement)) (box.querySelector<HTMLElement>("[autofocus]") ?? items()[0] ?? box).focus();
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const f = items();
      if (!f.length) { e.preventDefault(); return; }
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
    };
    box.addEventListener("keydown", key);
    return () => { box.removeEventListener("keydown", key); made.forEach((el) => el.removeAttribute("inert")); setTimeout(() => { if (back?.isConnected && !back.closest("[inert]")) back.focus(); }, 0); };
  }, [ref, open]);
}

function ConnectSheet({ installed }: { installed: Announced[] }) {
  const t = useT();
  const { sheet, openSheet, connect, connecting, error } = useWallet();
  const controller = useRef<AbortController | null>(null);
  const [pairing, setPairing] = useState(false);
  const [remoteError, setRemoteError] = useState("");
  const [qr, setQr] = useState<{ uri: string; image: string } | null>(null);
  useEffect(() => {
    if (!sheet) { controller.current?.abort(); controller.current = null; setQr(null); setPairing(false); setRemoteError(""); }
    return () => controller.current?.abort();
  }, [sheet]);
  const pair = async () => {
    if (controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setRemoteError(""); setPairing(true);
    try {
      const { pairWallet } = await import("./walletPair");
      const w = await pairWallet(PROJECT_ID, abort.signal, (uri, image) => setQr({ uri, image }));
      if (!abort.signal.aborted) await connect(w);
    } catch { if (!abort.signal.aborted) setRemoteError(t("WalletConnect could not connect. Try again or choose an installed wallet.")); }
    finally { if (controller.current === abort) { controller.current = null; setPairing(false); setQr(null); } }
  };
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, sheet);
  useEffect(() => {
    if (!sheet) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && openSheet(false);
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [sheet, openSheet]);
  if (!sheet) return null;
  const phone = isPhone();
  const available = brands.filter(b => !installed.some(w => brandOf(w) === b.id));
  return (
    <div className="sheet-bg" onClick={() => openSheet(false)}>
      <div ref={box} tabIndex={-1} className="sheet wallet-sheet" role="dialog" aria-modal="true" aria-labelledby="ws-h" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2 id="ws-h">{t("Connect a wallet")}</h2><button className="x" aria-label={t("Close")} autoFocus onClick={() => openSheet(false)}>×</button></div>
        {!!installed.length && <h3 className="wallet-category">{t("Installed wallets")}</h3>}
        {installed.map(w => (
          <button key={w.info.uuid} className="row wrow" onClick={() => connect(w)} disabled={!!connecting || pairing}>
            <span className="ic">{w.info.icon ? <img src={w.info.icon} width={28} height={28} alt="" /> : <span className="dot" />}</span>
            <span>{w.info.name}{connecting === w.info.uuid ? ` · ${t("confirm in wallet.")}` : ""}</span>
          </button>
        ))}
        <h3 className="wallet-category">{t("More wallets")}</h3>
        <button className="row wrow" disabled={!!connecting || pairing} onClick={pair}>
          <img src={walletIcons.walletconnect} width={28} height={28} alt="" />WalletConnect
          <small>{t("QR code")}</small>
        </button>
        {pairing && <div className="wallet-pair" aria-live="polite">
          {qr ? <><img src={qr.image} width={248} height={248} alt={t("WalletConnect QR code")} />
            <p>{t("Scan with your wallet to connect.")}</p>
            {phone && <a className="btn ghost" href={qr.uri}>{t("Open wallet")}</a>}
          </> : <p>{t("Preparing wallet connection…")}</p>}
        </div>}
        {remoteError && <p className="note err" role="alert">{remoteError}</p>}
        {available.map(b => {
          const mobile = phone ? openWalletUrl(b.id, location.href) : undefined;
          return <a key={b.id} className="row wrow" href={mobile ?? b.url} target={mobile ? undefined : "_blank"} rel="noreferrer">
            <span className="ic">{walletIcons[b.id] ? <img src={walletIcons[b.id]} width={28} height={28} alt="" /> : <span aria-hidden="true">✧</span>}</span>
            <span>{b.name}</span><small>{t(mobile ? "Open wallet" : "Get wallet")}</small>
          </a>;
        })}
        {phone && !installed.length && <a className="row wrow" href={openWalletUrl("coinbase", location.href)}>{t("Open in {x}", { x: "Coinbase Wallet" })}</a>}
        {error && <p className="note err" role="alert">{error}</p>}
        <p className="fine">{t("IMD PICKS never asks for a seed phrase or private key, and never asks for an unlimited approval.")}</p>
      </div>
    </div>
  );
}

import { ethOrigin, networks } from "./networks";
import { networkIcons } from "./networkIcons";

/** Header control: Connect, Switch to Ethereum, or the address with balance and Disconnect. */
export function AccountControl() {
  const t = useT();
  const { address, chainId, balance, wallet, openSheet, disconnect, switchChain } = useWallet();
  const [menu, setMenu] = useState(false);
  if (!address) return <button className="btn primary acct" onClick={() => openSheet(true)}>{t("Connect")}</button>;
  // Narrow headers show only "Ethereum"; the accessible name keeps the full action. Checkout and Swap keep the full label.
  const source = ethOrigin(chainId);
  if (chainId !== CHAIN_ID && !source) return <button className="btn primary acct" aria-label={t("Switch to Ethereum")} onClick={switchChain}><span className="acct-long" aria-hidden="true">{t("Switch to Ethereum")}</span><span className="acct-short" aria-hidden="true">Ethereum</span></button>;
  return (
    <div className="acct-wrap">
      <button className="btn ghost acct" aria-expanded={menu} onClick={() => setMenu(!menu)}>
        {source ? <img src={networkIcons[source]} alt={networks[source].name} width={18} height={18} /> : wallet?.info.icon && <img src={wallet.info.icon} width={18} height={18} alt="" />}
        <span className="num">{fmt(balance, 18, 2)} IMD</span><span className="muted">{short(address)}</span>
      </button>
      {menu && (
        <div className="acct-menu" role="menu">
          <p className="fine">{wallet?.info.name} · {source ? networks[source].name : "Ethereum"}</p>
          <p className="num">{fmt(balance, 18, 2)} IMD · Ethereum</p>
          {source && <button role="menuitem" className="btn ghost small" onClick={switchChain}>{t("Switch to Ethereum")}</button>}
          <a role="menuitem" href={`https://etherscan.io/address/${address}`} target="_blank" rel="noreferrer">{t("View on Etherscan")}</a>
          <button role="menuitem" className="btn ghost small" onClick={() => { setMenu(false); openSheet(true); }}>{t("Change wallet")}</button>
          <button role="menuitem" className="btn ghost small" onClick={() => { setMenu(false); disconnect(); }}>{t("Disconnect")}</button>
        </div>
      )}
    </div>
  );
}
