/**
 * V16.2: report-ready notifications and the stale-bundle payment guard.
 *
 * Notifications are opt-in and owner-only: a paid request is watched only in the browser of the wallet that paid
 * (keyed by wallet address, so switching wallets shows the other wallet's list, never a merged one). The Intake's
 * Completed event is the only trigger, so every notice is a verified on-chain fact, recorded once per request
 * (dedup). A browser notification is shown only after the visitor allowed it and only while a tab of this site is
 * open; push after every tab is closed needs a Web Push service, which is not activated (stated in the panel).
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Hash } from "viem";
import { outcomeOf } from "./orders";
import { useT } from "./i18n";
import { useWallet } from "./wallet";
import { notifyOnce, optedIn as optedInPref, setOptIn as setOptInPref, useOptIn } from "./prefs";

type Item = { requestId: Hash; block?: string; status?: number; at?: number; read?: boolean };
const KEY = (addr: string) => `imd.notify.v1.${addr.toLowerCase()}`;
const subs = new Set<() => void>();
let version = 0;
const bump = () => { version++; subs.forEach((f) => f()); };

// Keep navigation hints outside the 50-entry polling queue. These are never proof of payment.
const receiptKey = (addr: string) => `imd.receipts.v1.${addr.toLowerCase()}`;
const validId = (id: unknown): id is Hash => typeof id === "string" && /^0x[0-9a-f]{64}$/i.test(id);
const validBlock = (block: unknown): block is string => typeof block === "string" && /^[1-9]\d{0,15}$/.test(block);
function load(addr: string, key = KEY(addr)): Item[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(rows) ? rows.filter(i => validId(i?.requestId)) : [];
  } catch { return []; }
}
function receipts(addr: string, recent: Item[]) {
  const links = new Map<string, { requestId: Hash; block: string }>();
  for (const { requestId, block } of [...load(addr, receiptKey(addr)), ...recent]) {
    if (validBlock(block)) links.set(requestId.toLowerCase(), { requestId, block });
  }
  return Array.from(links.values());
}
function save(addr: string, items: Item[]) { try { localStorage.setItem(KEY(addr), JSON.stringify(items.slice(-50))); } catch { /* private mode */ } bump(); }

/** Called after a payment confirms: start watching this request for this wallet. Idempotent. */
export function watchRequest(addr: string, requestId: Hash, block?: bigint | null) {
  const items = load(addr);
  if (!validId(requestId)) return;
  const old = items.find(i => i.requestId.toLowerCase() === requestId.toLowerCase());
  const record = { requestId, block: block?.toString() };
  // Include legacy receipts before the oldest notification rolls off.
  try {
    localStorage.setItem(receiptKey(addr), JSON.stringify(receipts(addr, [...items, record]).slice(-250)));
  } catch { /* Notification and on-chain history remain independent fallbacks. */ }
  if (old) {
    if (block && old.block !== String(block)) save(addr, items.map(i => i === old ? { ...i, block: String(block) } : i));
    return;
  }
  save(addr, [...items, { requestId, block: block ? block.toString() : undefined }]);
}
/** Navigation hints only. PrivateResearch still checks the connected wallet on chain. */
export function receiptLinks(addr: string) {
  return receipts(addr, load(addr)).reverse().map(({ requestId, block }) => ({ requestId, block: BigInt(block) }));
}
/** The shared opt-in (prefs.ts): the bell, the report page and the dashboard all read the same switch. */
export const optedIn = optedInPref;
export function setOptIn(on: boolean) { setOptInPref(on); bump(); }

/** Pure: applies a polled outcome; returns the new list and whether a new notice was created. Exported for tests. */
export function applyOutcome(items: Item[], requestId: Hash, status: number | undefined, now: number): { items: Item[]; fresh: boolean } {
  let fresh = false;
  const next = items.map((i) => {
    if (i.requestId !== requestId || status === undefined || i.status !== undefined) return i;
    fresh = true; return { ...i, status, at: now, read: false };
  });
  return { items: next, fresh };
}

const STATUS = ["Report delivered", "Refused by the Swarm", "Ended without a result"];

export function NotifyBell({ address }: { address: string | null }) {
  const t = useT();
  useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => version);
  const [open, setOpen] = useState(false);
  const on = useOptIn();
  const items = address ? load(address) : [];
  const unread = items.filter((i) => i.status !== undefined && !i.read).length;
  useEffect(() => {
    if (!address) return;
    let stop = false;
    const tick = async () => {
      for (const i of load(address).filter((x) => x.status === undefined)) {
        const o = await outcomeOf(i.requestId, i.block ? BigInt(i.block) : undefined).catch(() => undefined);
        if (stop || !o) continue;
        const r = applyOutcome(load(address), i.requestId, o.status, Date.now());
        if (!r.fresh) continue;
        save(address, r.items);
        if (document.hidden) notifyOnce(address, i.requestId, "IMD PICKS", t(STATUS[o.status] ?? "Ended without a result"));
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 30_000);
    return () => { stop = true; clearInterval(id); };
  }, [address]); // eslint-disable-line
  if (!address) return null;
  const markRead = () => save(address, load(address).map((i) => ({ ...i, read: true })));
  const enable = async () => {
    setOptIn(!optedIn());
    if (!optedIn() || !("Notification" in window)) return;
    if (Notification.permission === "default") await Notification.requestPermission().catch(() => "denied");
    bump();
  };
  const perm = typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";
  return (
    <div className="bell-wrap">
      <button className="bell" aria-expanded={open} aria-label={t("Notifications ({n} unread)", { n: unread })} onClick={() => { setOpen(!open); if (!open) markRead(); }}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zm-2 15a2 2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
        {unread > 0 && <span className="bell-n num" aria-hidden="true">{unread}</span>}
      </button>
      {open && (
        <div className="bell-pop card" role="region" aria-label={t("Notifications")}>
          {items.length === 0 ? <p className="fine">{t("No paid research to watch in this wallet yet.")}</p> : (
            <ul className="ledger">{[...items].reverse().map((i) => (
              <li key={i.requestId}>{i.status === 0 && i.block ? <a href={`#/r/${i.requestId}/${i.block}`}>{i.requestId.slice(0, 10)}…</a> : <span>{i.requestId.slice(0, 10)}…</span>}
                <span className="fine">{i.status === undefined ? t("The Swarm is researching…") : t(STATUS[i.status] ?? "Ended without a result")}</span></li>))}</ul>
          )}
          <label className="check"><input type="checkbox" checked={on} onChange={() => void enable()} /> {t("Browser notification when a report is ready")}</label>
          <p className="fine">{perm === "denied" ? t("Your browser blocks notifications for this site.") : perm === "unsupported" ? t("This browser does not support notifications; the bell still updates.") : t("Works while a tab of this site is open. Push after closing the site is not activated.")}</p>
        </div>
      )}
    </div>
  );
}

/**
 * The stale-bundle guard (root cause of the refused request 0x2e341e…0c77, see docs/V16_2_DELIVERY_FIX.md): before
 * any charge, the page re-reads ./index.html without cache and compares its entry script with the one running now.
 * A tab opened on an older release must reload before paying, so an outdated job builder can never be charged.
 */
export function entryOf(html: string): string | null { return /<script[^>]+type="module"[^>]+src="\.?\/?(assets\/index-[\w-]+\.js)"/.exec(html)?.[1] ?? null; }
export async function bundleIsCurrent(fetcher: typeof fetch = fetch): Promise<{ current: boolean; running: string | null; served: string | null }> {
  const el = document.querySelector<HTMLScriptElement>('script[type="module"][src*="assets/index-"]');
  const running = el ? /(assets\/index-[\w-]+\.js)/.exec(el.src)?.[1] ?? null : null;
  if (!running) return { current: true, running, served: null }; // dev server: no hashed bundle to compare
  try {
    const r = await fetcher(`./index.html?v=${Date.now()}`, { cache: "no-store" });
    const served = r.ok ? entryOf(await r.text()) : null;
    return { current: !served || served === running, running, served };
  } catch { return { current: true, running, served: null }; }
}

/** The header's bell: the connected wallet's own notices only (wallet switch = a different list). */
export function HeaderBell() {
  const { address } = useWallet();
  return <NotifyBell address={address ?? null} />;
}
