import { espnScoreboardUrl, type parse } from "./feed";
import { readSchedule } from "./scheduleRead.ts";

/** Browse requests share capacity; checkout deliberately uses its own fresh transport. */
export const BROWSE_CONCURRENCY = 8;
export const BROWSE_ATTEMPT_MS = 6500;
export const BROWSE_PROXY_RETRY_MS = 30_000;
type Events = NonNullable<Parameters<typeof parse>[0]["events"]>;
export type BrowseScoreboardPage = { events: Events; leagues?: { calendar?: unknown }[]; checkedAt?: string };
export type BrowseScoreboardRead = { json: BrowseScoreboardPage; at: string };

export class BrowseScoreboardError extends Error {
  constructor(message: string, readonly status?: number, readonly retryAt?: number) {
    super(message);
    this.name = "BrowseScoreboardError";
  }
}

const aborted = (signal?: AbortSignal) => signal?.reason ?? new DOMException("Schedule read aborted", "AbortError");
type Waiting = { start: () => void };
const waiting: Waiting[] = [];
const fallbacks: Waiting[] = [];
let active = 0;

function drain() {
  while (active < BROWSE_CONCURRENCY && (fallbacks.length || waiting.length)) (fallbacks.shift() ?? waiting.shift())!.start();
}

/** Time spent waiting for capacity is not a network timeout. Cancellation never starts a queued read. */
function acquire(signal?: AbortSignal, fallback = false): Promise<() => void> {
  if (signal?.aborted) return Promise.reject(aborted(signal));
  return new Promise((resolve, reject) => {
    const queue = fallback ? fallbacks : waiting;
    const entry: Waiting = { start: () => {
      signal?.removeEventListener("abort", cancel);
      if (signal?.aborted) { reject(aborted(signal)); return; }
      active++;
      let released = false;
      resolve(() => {
        if (released) return;
        released = true;
        active--;
        drain();
      });
    } };
    const cancel = () => {
      const index = queue.indexOf(entry);
      if (index !== -1) queue.splice(index, 1);
      signal?.removeEventListener("abort", cancel);
      reject(aborted(signal));
    };
    signal?.addEventListener("abort", cancel, { once: true });
    queue.push(entry);
    drain();
  });
}

let retryAt = 0;
let proxyRetryAt = 0;
function rateLimit() {
  if (Date.now() < retryAt) throw new BrowseScoreboardError("Schedule temporarily rate limited", 429, retryAt);
}
function retryTime(value: string | null, now = Date.now()) {
  const seconds = value && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
  const date = value ? Date.parse(value) : NaN;
  const requested = Number.isFinite(seconds) ? now + seconds * 1000 : Number.isFinite(date) ? date : now + 60_000;
  // Empty, zero and past Retry-After values still get a short cooldown instead of a request loop.
  return Math.max(now + 1000, requested);
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
function scoreboard(value: unknown): BrowseScoreboardPage {
  if (!record(value) || value.error || value.ok === false
    || (value.errors && (!Array.isArray(value.errors) || value.errors.length))
    || !Array.isArray(value.events) || !value.events.every(record)
    || (value.leagues !== undefined && (!Array.isArray(value.leagues) || !value.leagues.every(record)))) {
    throw new BrowseScoreboardError("Invalid scoreboard");
  }
  // Preserve tournament groupings, pending fields and cricket calendars. Sport-specific parsing decides eligibility.
  return value as BrowseScoreboardPage;
}

function proxyReady(proxy: boolean) {
  if (proxy && Date.now() < proxyRetryAt) throw new BrowseScoreboardError("Schedule proxy temporarily unreachable");
}
const transportFailure = (error: unknown) => error instanceof Error && (error.name === "TypeError" || error.name === "TimeoutError");

async function attempt(url: string, signal: AbortSignal, proxy = false): Promise<BrowseScoreboardRead> {
  signal.throwIfAborted();
  rateLimit();
  proxyReady(proxy);
  // A fallback must not wait behind the entire calendar's first attempts and miss the overall load budget.
  const release = await acquire(signal, !proxy);
  try {
    signal.throwIfAborted();
    rateLimit();
    proxyReady(proxy);
    return await readSchedule(async readSignal => {
      const response = await fetch(url, { signal: readSignal });
      readSignal.throwIfAborted();
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if (response.status === 429) {
          retryAt = Math.max(retryAt, retryTime(response.headers.get("Retry-After")));
          throw new BrowseScoreboardError("Schedule temporarily rate limited", 429, retryAt);
        }
        throw new BrowseScoreboardError("Schedule HTTP " + response.status, response.status);
      }
      const json = scoreboard(await response.json());
      readSignal.throwIfAborted();
      const checked = typeof json.checkedAt === "string" ? Date.parse(json.checkedAt) : NaN;
      return { json, at: Number.isFinite(checked) && checked <= Date.now() + 60_000 ? new Date(checked).toISOString() : new Date().toISOString() };
    }, signal, BROWSE_ATTEMPT_MS);
  } catch (error) {
    // Only a transport failure opens the circuit. A single league's HTTP/schema error says nothing about other leagues.
    // Set this before releasing capacity so queued requests can bypass the unreachable proxy immediately.
    if (proxy && !signal.aborted && transportFailure(error)) proxyRetryAt = Math.max(proxyRetryAt, Date.now() + BROWSE_PROXY_RETRY_MS);
    throw error;
  } finally {
    // readSchedule settles on cancellation even if fetch/body ignores it. A late response cannot release twice.
    release();
  }
}

async function read(path: string, dates: string, signal: AbortSignal): Promise<BrowseScoreboardRead> {
  try { return await attempt(`/api/browse-scoreboard/${path}/${dates}`, signal, true); }
  catch (error) {
    if (signal.aborted) throw aborted(signal);
    if (error instanceof BrowseScoreboardError && error.status === 429) throw error;
    return attempt(espnScoreboardUrl(path, dates), signal);
  }
}

type Shared = { controller: AbortController; promise: Promise<BrowseScoreboardRead>; subscribers: number; settled: boolean };
const inflight = new Map<string, Shared>();

/**
 * Coalesce only concurrent browse reads. Each caller can cancel its own subscription; the shared request is
 * cancelled only after its last subscriber leaves. A later refresh always starts a new transport read.
 */
export function browseScoreboard(path: string, dates: string, signal?: AbortSignal): Promise<BrowseScoreboardRead> {
  if (signal?.aborted) return Promise.reject(aborted(signal));
  const key = path + "/" + dates;
  let entry = inflight.get(key);
  if (!entry) {
    const controller = new AbortController();
    entry = { controller, promise: read(path, dates, controller.signal), subscribers: 0, settled: false };
    inflight.set(key, entry);
    const shared = entry;
    const settled = () => { shared.settled = true; if (inflight.get(key) === shared) inflight.delete(key); };
    void shared.promise.then(settled, settled);
  }
  const shared = entry;
  shared.subscribers++;
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (complete: () => void) => {
      if (done) return;
      done = true;
      signal?.removeEventListener("abort", cancel);
      shared.subscribers--;
      if (!shared.subscribers && !shared.settled) {
        if (inflight.get(key) === shared) inflight.delete(key);
        shared.controller.abort(new DOMException("Schedule read has no subscribers", "AbortError"));
      }
      complete();
    };
    const cancel = () => finish(() => reject(aborted(signal)));
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) { cancel(); return; }
    void shared.promise.then(value => finish(() => resolve(value)), error => finish(() => reject(error)));
  });
}
