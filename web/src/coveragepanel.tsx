/**
 * V16.2: the twenty-sport coverage panel on Sports. Every sport shows which free feed lists it and in which state the
 * feed is: events, empty schedule, failure, not activated, or no permitted feed (research only). Events synced by the
 * settlement Worker (GET /schedule) are listed with their UTC start, league, participants and source; they never
 * appear unless the Worker returned them. Nothing here is estimated.
 */
import { useEffect, useState, type CSSProperties } from "react";
import { ARCHIVE_URL } from "./config";
import { COVERAGE, FEED_STATE_TEXT, PROVIDERS, feedState, type FeedState } from "./coverage";
import { SPORTS20, sportFor } from "./sports";
import { useT } from "./i18n";

type WEv = { id: string; sport: string; league: string; name: string; startUtc: string; participants: string[]; source: string; sourceUrl: string; venue?: string };
type WStatus = { sport: string; state: string; detail?: string; count: number | null; checked_at: number };
type Feed = { events: WEv[]; status: WStatus[] } | null;

/**
 * V16.2.2: `failed` means the configured Worker could not be read (HTTP error, network, unreadable JSON). The last verified
 * snapshot is kept beside it (`data`, `snapAt`) so an outage never empties the list or reads as an unactivated feed.
 */
export type WorkerRead = { at: number; data: Feed; failed: boolean; snapAt?: number; detail?: string };
let cache: WorkerRead | null = null;
export async function loadWorker(force = false, base: string | null = ARCHIVE_URL, fetcher: typeof fetch = (i, init) => fetch(i, init)): Promise<WorkerRead> {
  if (!base) return { at: Date.now(), data: null, failed: false };
  if (!force && cache && Date.now() - cache.at < 120_000) return cache;
  const prev = cache;
  try {
    const r = await fetcher(`${base}/schedule`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    const j = r.ok ? ((await r.json().catch(() => null)) as Feed) : null;
    cache = j && Array.isArray(j.events) && Array.isArray(j.status) ? { at: Date.now(), data: j, failed: false, snapAt: Date.now() }
      : { at: Date.now(), data: prev?.data ?? null, snapAt: prev?.snapAt, failed: true, detail: r.ok ? "unreadable answer" : `HTTP ${r.status}` };
  } catch (e) { cache = { at: Date.now(), data: prev?.data ?? null, snapAt: prev?.snapAt, failed: true, detail: (e as Error)?.name ?? "network error" }; }
  return cache;
}
/** The state one Worker-fed sport is shown in; an outage of the configured Worker is never "not activated". */
export function workerRowState(c: (typeof COVERAGE)[number], w: WorkerRead | null, configuredUrl: boolean): FeedState | "browser" | "service-down" {
  if (c.feed === "espn" || c.feed === "calendar") return "browser";
  if (c.feed === "worker" && configuredUrl && w?.failed) return "service-down";
  const st = w?.data?.status.find((s) => s.sport === c.sport);
  const evs = (w?.data?.events ?? []).filter((e) => e.sport === c.sport);
  return feedState(c, { configured: c.feed === "worker" && configuredUrl && !!st && st.state !== "not-configured", ok: st ? st.state !== "failed" : undefined, partial: st?.state === "partial", count: evs.length });
}

const left = (iso: string) => {
  const m = Math.round((Date.parse(iso) - Date.now()) / 60000);
  return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`;
};

export function CoveragePanel({ focus }: { focus: string | null }) {
  const t = useT();
  const [w, setW] = useState<WorkerRead | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { let stop = false; void loadWorker().then((x) => { if (!stop) setW(x); }); return () => { stop = true; }; }, []);
  const retry = () => { setBusy(true); void loadWorker(true).then((x) => { setW(x); setBusy(false); }); };
  const focusId = focus ? sportFor(focus)?.id ?? null : null;
  useEffect(() => { if (focusId) document.getElementById(`cov-${focusId}`)?.scrollIntoView({ block: "nearest" }); }, [focusId]);
  const rows = COVERAGE.map((c) => {
    const sp = SPORTS20.find((s) => s.id === c.sport)!;
    const st = w?.data?.status.find((s) => s.sport === c.sport);
    const evs = (w?.data?.events ?? []).filter((e) => e.sport === c.sport);
    const state = workerRowState(c, w, !!ARCHIVE_URL);
    return { c, sp, st, evs, state };
  });
  return (
    <details className="card coverage" open={!!focusId}>
      <summary><span className="cov-title">Schedule coverage by sport (operator diagnostics)</span></summary>
      {!!ARCHIVE_URL && w?.failed && <div className="load-fail" role="alert"><p className="err-text">{t("Schedule service unavailable")} ({w.detail}).{w.snapAt ? ` ${t("Showing the last verified snapshot from {d} UTC.", { d: new Date(w.snapAt).toISOString().slice(0, 16).replace("T", " ") })}` : ""}</p>
        <button className="btn small ghost" onClick={retry} disabled={busy}>{t("Retry")}</button></div>}
      <p className="fine">{t("Sports marked ESPN load live in your browser. The others come from free feeds synced by the IMD PICKS Worker; until a feed is activated it says so here. No event or price is ever invented.")}</p>
      <ul className="cov-list">
        {rows.map(({ c, sp, st, evs, state }) => (
          <li key={c.sport} id={`cov-${c.sport}`} className={`cov-row${focusId === c.sport ? " on" : ""}`} style={{ "--c": sp.color } as CSSProperties}>
            <div className="cov-head"><strong>{t(sp.name)}</strong>
              <span className={`cov-state s-${state}`}>{state === "browser" ? t(c.feed === "calendar" ? "SportsEvents24 calendar" : "Live from ESPN in your browser") : state === "service-down" ? t("Schedule service unavailable") : t(FEED_STATE_TEXT[state])}</span></div>
            <p className="fine">{c.provider ? PROVIDERS[c.provider].name : t("No permitted free feed")} · {c.note}{c.observed ? ` · ${t("Measured")}: ${c.observed}` : ""}{st?.state === "partial" || st?.state === "failed" ? ` · ${st.detail}` : ""}{st?.checked_at ? ` · ${t("Checked")} ${new Date(st.checked_at).toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}</p>
            {evs.length > 0 && (
              <ul className="cov-events">{evs.slice(0, focusId === c.sport ? 30 : 3).map((e) => (
                <li key={e.id}><span className="num">{e.startUtc.slice(0, 16).replace("T", " ")} UTC · {t("starts in {x}", { x: left(e.startUtc) })}</span>
                  <span>{e.name}{e.league ? ` · ${e.league}` : ""}</span>
                  <a className="fine" href={e.sourceUrl} target="_blank" rel="noopener noreferrer">{e.source}</a></li>))}</ul>
            )}
            {evs.length > 0 && <p className="fine">{t("Listed for research. Checkout opens for this feed once its payment-time recheck is verified; until then it cannot be charged.")}</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}
