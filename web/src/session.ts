/**
 * V16.2.2 private Worker session. The settlement Worker serves order history and archived report bytes only to a wallet
 * that signed its single-use challenge (personal_sign: no gas, no transaction, no token approval) or to a configured
 * admin wallet. The session token lives in this tab's sessionStorage, keyed by wallet, so a wallet switch never reuses
 * another wallet's session; requests carry it only for the wallet currently connected.
 */
import type { EIP1193Provider } from "viem";
import { ARCHIVE_URL } from "./config";

type Sess = { token: string; address: string; expiresAt: string };
const KEY = (a: string) => `imd-picks:session:${a.toLowerCase()}`;
let active: string | null = null;
/** The wallet the site is acting for right now (set by the wallet provider on every connect, switch and disconnect). */
export const setActiveWallet = (a: string | null) => { active = a ? a.toLowerCase() : null; };
export function sessionOf(address: string | null | undefined): Sess | null {
  if (!address) return null;
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY(address)) ?? "null") as Sess | null;
    return s && s.address === address.toLowerCase() && Date.parse(s.expiresAt) > Date.now() + 30_000 ? s : null;
  } catch { return null; }
}
/** Authorization header for the connected wallet's own session; empty for any other wallet or none. */
export const authHeaders = (): Record<string, string> => { const s = sessionOf(active); return s ? { authorization: `Bearer ${s.token}` } : {}; };
/** Signs the Worker's challenge with the connected wallet and stores the session for that wallet only. */
export async function signIn(provider: EIP1193Provider, address: string, base: string | null = ARCHIVE_URL, fetcher: typeof fetch = fetch): Promise<Sess> {
  if (!base) throw new Error("The private archive is not configured for this build.");
  const c = await fetcher(`${base}/auth/challenge?address=${address}`, { cache: "no-store" });
  if (!c.ok) throw new Error(`sign-in challenge HTTP ${c.status}`);
  const { nonce, message } = (await c.json()) as { nonce: string; message: string };
  // V16.4 revision: the wallet opens only for a challenge that names this wallet, this site, the nonce we will send back
  // and an expiry that has not passed (domain-bound, single-use, expiring sign-in).
  const bad = challengeProblem(message, nonce, address, typeof location !== "undefined" ? location.origin : "");
  if (bad) throw new Error(bad);
  const signature = (await provider.request({ method: "personal_sign", params: [`0x${[...new TextEncoder().encode(message)].map((b) => b.toString(16).padStart(2, "0")).join("")}`, address as `0x${string}`] } as never)) as string;
  const r = await fetcher(`${base}/auth/session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address, nonce, signature }) });
  if (!r.ok) throw new Error(`sign-in HTTP ${r.status}`);
  const s = (await r.json()) as Sess;
  if (s.address !== address.toLowerCase()) throw new Error("the session names another wallet");
  try { sessionStorage.setItem(KEY(address), JSON.stringify(s)); } catch { /* storage blocked: session lasts this call only */ }
  return s;
}
/** Why a sign-in challenge must not be signed, or null when it names this wallet, this site, its nonce and a future expiry. */
export function challengeProblem(message: string, nonce: string, address: string, origin: string, now = Date.now()): string | null {
  const g = (k: string) => new RegExp(`^${k}: (.+)$`, "m").exec(String(message ?? ""))?.[1]?.trim() ?? null;
  if (!/^[0-9a-f]{32}$/.test(String(nonce ?? "")) || g("Nonce") !== nonce) return "the sign-in challenge has no matching nonce";
  if (g("Wallet") !== address.toLowerCase()) return "the challenge names another wallet";
  if (!origin || g("Site") !== origin) return "the challenge names another site";
  const exp = Date.parse(g("Expires") ?? "");
  if (!Number.isFinite(exp) || exp <= now) return "the sign-in challenge has expired";
  return null;
}
export const signOut = (address: string) => { try { sessionStorage.removeItem(KEY(address)); } catch { /* blocked */ } };
