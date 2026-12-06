import type { EIP1193Provider } from "viem";
import { walletIcons } from "./walletIcons";

export type Announced = { info: { uuid: string; name: string; icon: string; rdns: string }; provider: EIP1193Provider };
export const brands = [
  { id: "phantom", name: "Phantom", url: "https://phantom.com/download" },
  { id: "metamask", name: "MetaMask", url: "https://metamask.io/download/" },
  { id: "rabby", name: "Rabby Wallet", url: "https://rabby.io/" },
  { id: "rainbow", name: "Rainbow", url: "https://rainbow.me/download" },
  { id: "stargazer", name: "Stargazer", url: "https://constellationnetwork.io/stargazer-wallet/" },
] as const;
type LegacyProvider = EIP1193Provider & { providers?: LegacyProvider[]; isPhantom?: boolean; isRabby?: boolean; isRainbow?: boolean; isMetaMask?: boolean };
type Injected = { ethereum?: LegacyProvider; phantom?: { ethereum?: LegacyProvider }; stargazer?: { getProvider: (network: string) => EIP1193Provider }; };
export function brandOf(w: Announced) {
  const parts = [w.info.name.toLowerCase().replace(/ wallet$/, ""), ...w.info.rdns.toLowerCase().split(".")];
  return brands.find(b => parts.includes(b.id))?.id;
}
export function installedWallets(announcements: Announced[], host: Injected): Announced[] {
  const rows = [...announcements];
  function add(id: string, provider?: EIP1193Provider) {
    if (typeof provider?.request !== "function" || rows.some(w => w.provider === provider || brandOf(w) === id)) return;
    const brand = brands.find(b => b.id === id);
    rows.push({ provider, info: { uuid: id, rdns: id, name: brand?.name ?? "Browser wallet", icon: walletIcons[id] ?? "" } });
  }
  add("phantom", host.phantom?.ethereum);
  try { add("stargazer", host.stargazer?.getProvider("ethereum")); } catch { /* Extension still starting. */ }
  const injected = host.ethereum;
  for (const eth of injected?.providers ?? (injected ? [injected] : [])) {
    if (rows.some(w => w.provider === eth)) continue;
    if (eth.isPhantom) add("phantom", eth);
    else if (eth.isRabby) add("rabby", eth);
    else if (eth.isRainbow) add("rainbow", eth);
    else if (eth.isMetaMask && (!announcements.length || injected?.providers?.includes(eth))) add("metamask", eth);
    else if (!rows.length) add("injected", eth);
  }
  return rows;
}

export function openWalletUrl(id: string, page: string) {
  const url = new URL(page);
  if (!["https:", "http:"].includes(url.protocol)) return;
  if (id === "phantom") return "https://phantom.com/ul/browse/" + encodeURIComponent(url.href) + "?ref=" + encodeURIComponent(url.origin);
  if (id === "metamask") return "https://link.metamask.io/dapp/" + url.href.replace(/^https?:\/\//, "");
  if (id === "coinbase") return "https://go.cb-w.com/dapp?cb_url=" + encodeURIComponent(url.href);
}
