import { useSyncExternalStore } from "react";

/** A tiny persistent store in localStorage, shared by every component that reads it. */
/**
 * V16.2.2: every read goes back to localStorage, so a value another tab wrote (opt-out, delivered ids) is seen before
 * the next delivery, and the `storage` event re-renders this tab's controls when another tab changes it.
 */
function store<T>(key: string, fallback: T) {
  let v: T = fallback;
  let last: string | null = null;
  const read = () => {
    try { const raw = localStorage.getItem(key); if (raw !== last) { last = raw; v = raw ? (JSON.parse(raw) as T) : fallback; } } catch { /* corrupt or blocked: keep the last value */ }
    return v;
  };
  read();
  const subs = new Set<() => void>();
  const set = (n: T) => { v = n; try { const raw = JSON.stringify(n); localStorage.setItem(key, raw); last = raw; } catch { /* blocked */ } subs.forEach((f) => f()); };
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") window.addEventListener("storage", (e) => { if (e.key === key || e.key === null) { read(); subs.forEach((f) => f()); } });
  const use = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), read);
  return { get: read, set, use };
}

/* ---------- Favorite teams and athletes ---------- */
const fav = store<string[]>("imd-picks:favorites", []);
export const useFavorites = fav.use;
export const isFavorite = (name: string) => fav.get().includes(name);
export const toggleFavorite = (name: string) => fav.set(isFavorite(name) ? fav.get().filter((x) => x !== name) : [...fav.get(), name].slice(-60));

/* ---------- Follow-up question for the next analysis ---------- */
export const QUESTION_MAX = 280;
const q = store<string>("imd-picks:question", "");
export const useQuestion = q.use;
export const setQuestion = (s: string) => q.set(s.slice(0, QUESTION_MAX));
/** The question as it goes into the job body: one line, trimmed, bounded. */
export const cleanQuestion = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, QUESTION_MAX).trim();

/* ---------- Report-ready notifications ---------- */
export const notifySupported = () => typeof window !== "undefined" && "Notification" in window;
export const notifyState = (): NotificationPermission | "unsupported" => (notifySupported() ? Notification.permission : "unsupported");
export async function enableNotifications() {
  if (!notifySupported()) return "unsupported" as const;
  return Notification.requestPermission();
}
/**
 * V16.2.1: one opt-in for every report-ready sender (header bell, report page, dashboard), off by default. Turning it
 * off also unsubscribes this browser's push subscription when one exists.
 */
const opt = store<boolean | number | string>("imd.notify.optin", false);
export const optedIn = () => { const v = opt.get(); return v === true || v === 1 || v === "1"; };
export const useOptIn = () => { const v = opt.use(); return v === true || v === 1 || v === "1"; };
export function setOptIn(on: boolean) {
  opt.set(on);
  if (!on && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    void navigator.serviceWorker.getRegistration().then((r) => r?.pushManager?.getSubscription()).then((s) => s?.unsubscribe()).catch(() => {});
  }
}
/** Remembers which (wallet, request) pairs were already announced, so a reload or a second sender never notifies twice. */
const told = store<string[]>("imd-picks:notified.v2", []);
const tkey = (owner: string, id: string) => `${owner.toLowerCase()}:${id.toLowerCase()}`;
/** Sends one report-ready notice to the paying wallet's browser: requires an owner, the opt-in and permission. */
export function notifyOnce(owner: string | null | undefined, id: string, title: string, body: string) {
  if (!owner || !optedIn()) return false;
  const k = tkey(owner, id);
  if (told.get().includes(k)) return false;
  if (notifyState() !== "granted") return false;
  told.set([...told.get(), k].slice(-400));
  try { new Notification(title, { body, icon: "./favicon.svg", tag: k }); return true; } catch { return false; }
}
/** Marks an analysis as already finished when it is first seen finished, so only real transitions notify. */
export const markSeen = (owner: string | null | undefined, id: string) => { if (owner && !told.get().includes(tkey(owner, id))) told.set([...told.get(), tkey(owner, id)].slice(-400)); };
