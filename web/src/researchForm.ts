/** Form helpers keep the displayed calendar time and the submitted UTC instant in agreement. */
export function formStart(value: string, zone: "local" | "utc"): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, m, d, h, n] = match.map(Number);
  const date = zone === "utc" ? new Date(Date.UTC(y, m - 1, d, h, n)) : new Date(y, m - 1, d, h, n);
  const parts = zone === "utc"
    ? [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes()]
    : [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()];
  // Reject impossible dates and local clock times skipped by daylight saving changes.
  if (![y, m, d, h, n].every((part, i) => part === parts[i])) return null;
  if (zone === "local") {
    // A repeated clock hour has two valid instants. Require UTC instead of guessing which one was intended.
    const offsets = new Set([-86400000, 86400000].map(delta => new Date(date.getTime() + delta).getTimezoneOffset()));
    for (const offset of offsets) {
      const delta = (offset - date.getTimezoneOffset()) * 60000;
      if (!delta) continue;
      const candidate = new Date(date.getTime() + delta);
      if (candidate.getFullYear() === y && candidate.getMonth() + 1 === m && candidate.getDate() === d && candidate.getHours() === h && candidate.getMinutes() === n) return null;
    }
  }
  return date.toISOString();
}

export function startForForm(iso: string, zone: "local" | "utc"): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  if (zone === "utc") return date.toISOString().slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export type ResearchPrefill = { categoryId?: string; event?: string; selection?: string; start?: string; sourceUrl?: string };
const PREFILL = "imd-picks:research-prefill.v1";
/** Explicit navigation from an unmatched slip; receipt identifiers and account data are never copied. */
export function openResearchRequest(prefill: ResearchPrefill = {}) {
  try { sessionStorage.setItem(PREFILL, JSON.stringify(prefill)); } catch { /* The empty form remains available. */ }
  location.hash = "/request" + (prefill.categoryId ? "?category=" + encodeURIComponent(prefill.categoryId) : "");
}
export function readResearchPrefill(): ResearchPrefill {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(PREFILL) || "null");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([key, val]) => ["categoryId", "event", "selection", "start", "sourceUrl"].includes(key) && typeof val === "string" && val.length <= 600));
  } catch { return {}; }
}
export function clearResearchPrefill() { try { sessionStorage.removeItem(PREFILL); } catch { /* Optional browser storage. */ } }

/** Only on-screen tournament details and the visitor's search are used to seed the inline form. */
export type AddEventSeed = {
  categoryId?: string; competition?: string; event?: string; day?: string; sourceUrl?: string;
};
