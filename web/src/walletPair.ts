import UniversalProvider from "@walletconnect/universal-provider";
import QRCode from "qrcode";
import type { EIP1193Provider } from "viem";
import type { Announced } from "./walletDiscovery";
import { walletIcons } from "./walletIcons";

let instance: Promise<UniversalProvider> | undefined;
function getProvider(projectId: string) {
  if (!instance) instance = UniversalProvider.init({
    projectId,
    metadata: { name: "IMD PICKS", description: "IMD Swarm sports reports", url: location.origin, icons: [location.origin + "/favicon.svg"] },
  }).catch(err => { instance = undefined; throw err; });
  return instance;
}
function asWallet(provider: UniversalProvider): Announced {
  return { info: { uuid: "walletconnect", rdns: "walletconnect", name: "WalletConnect", icon: walletIcons.walletconnect },
    provider: provider as unknown as EIP1193Provider };
}
export async function restorePair(projectId: string) {
  const provider = await getProvider(projectId);
  return provider.session?.expiry && provider.session.expiry > Date.now() / 1000 ? asWallet(provider) : null;
}
type ShowCode = (uri: string, image: string) => void;
type Pairing = {
  listeners: Set<ShowCode>;
  code?: { uri: string; image: string };
  result: Promise<Announced>;
};
let pending: Pairing | undefined;

function startPairing(provider: UniversalProvider): Pairing {
  const listeners = new Set<ShowCode>();
  const pairing: Pairing = { listeners, result: connect() };
  async function onUri(uri: string) {
    const image = await QRCode.toDataURL(uri, { width: 248, margin: 4, errorCorrectionLevel: "M" });
    if (pending !== pairing) return;
    pairing.code = { uri, image };
    listeners.forEach(show => show(uri, image));
  }
  async function connect() {
    provider.on("display_uri", onUri);
    try {
      const session = await provider.connect({ namespaces: { eip155: {
        chains: ["eip155:1"], methods: ["eth_sendTransaction", "personal_sign"],
        events: ["accountsChanged", "chainChanged"], rpcMap: { 1: "https://ethereum-rpc.publicnode.com" }
      } }, optionalNamespaces: { eip155: { chains: ["eip155:8453","eip155:4663"], methods: ["eth_sendTransaction","wallet_switchEthereumChain","wallet_addEthereumChain"], events: ["accountsChanged","chainChanged"], rpcMap: { 8453: "https://mainnet.base.org", 4663: "https://rpc.mainnet.chain.robinhood.com" } } } });
      if (!listeners.size || !session?.namespaces.eip155?.accounts.some(a => a.startsWith("eip155:1:"))) {
        if (session) await provider.disconnect();
        throw Error("No Ethereum account was connected.");
      }
      return asWallet(provider);
    } finally {
      provider.removeListener("display_uri", onUri);
      pending = undefined;
    }
  }
  return pairing;
}

export async function pairWallet(projectId: string, signal: AbortSignal, show: ShowCode) {
  const provider = await getProvider(projectId);
  signal.throwIfAborted();
  if (!pending && provider.session) return asWallet(provider);
  const pairing = pending ??= startPairing(provider);
  pairing.listeners.add(show);
  if (pairing.code) show(pairing.code.uri, pairing.code.image);
  let notifyAbort!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    notifyAbort = () => { pairing.listeners.delete(show); reject(signal.reason); };
    signal.addEventListener("abort", notifyAbort, { once: true });
  });
  try { return await Promise.race([pairing.result, cancelled]); }
  finally { pairing.listeners.delete(show); signal.removeEventListener("abort", notifyAbort); }
}
export async function disconnectPair() { const provider = await instance; if (provider?.session) await provider.disconnect(); }
