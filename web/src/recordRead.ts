/** Track Record work stays bounded while its final statistics remain all-or-nothing. */
export const RECORD_CONCURRENCY = 3;
export const RECORD_SLOW_MS = 30_000;
export type RecordProgress = { stage: "chain" | "summary" } | { stage: "reports"; completed: number; total: number };

/** Preserve input order even when reports finish out of order. Drain active reads before rejecting. */
export async function readRecordRows<T, R>(rows: readonly T[], read: (row: T) => Promise<R>, progress: (completed: number, total: number) => void): Promise<R[]> {
  const out = new Array<R>(rows.length);
  let next = 0, completed = 0, failed = false, failure: unknown;
  progress(0, rows.length);
  const work = async () => {
    while (!failed && next < rows.length) {
      const index = next++;
      try {
        out[index] = await read(rows[index]);
        progress(++completed, rows.length);
      } catch (e) { failed = true; failure ??= e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(RECORD_CONCURRENCY, rows.length) }, work));
  if (failed) throw failure;
  return out;
}

type ReadState<T> = { data?: T; err?: string; at: number; loading: boolean; progress?: RecordProgress; elapsedMs: number; slow: boolean };
/** One shared refresh, including post-load processing. A failure keeps the last complete record available. */
export function createRecordReader<T, R>(read: (progress: (p: RecordProgress) => void) => Promise<T>, finish: (value: T) => R, ttl: number) {
  let state: ReadState<R> = { at: 0, loading: false, elapsedMs: 0, slow: false };
  let pending: Promise<void> | null = null;
  let retryAfter = 0;
  const subs = new Set<() => void>();
  const emit = (next: ReadState<R>) => { state = next; subs.forEach(f => f()); };
  const refresh = (force = false): Promise<void> => {
    if (pending) return pending;
    if (!force && ((state.data && Date.now() - state.at < ttl) || Date.now() < retryAfter)) return Promise.resolve();
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const elapsedMs = Math.max(0, Date.now() - startedAt);
      emit({ ...state, elapsedMs, slow: elapsedMs >= RECORD_SLOW_MS });
    }, 10_000);
    // Assign the promise before notifying subscribers, so even a synchronous refresh cannot overlap this read.
    pending = Promise.resolve().then(() => read(progress => emit({ ...state, progress }))).then(value => {
      emit({ ...state, progress: { stage: "summary" } });
      const data = finish(value);
      retryAfter = 0;
      emit({ data, at: Date.now(), loading: false, elapsedMs: 0, slow: false });
    }).catch(e => {
      retryAfter = Date.now() + ttl;
      emit({ data: state.data, err: String(e?.shortMessage ?? e?.message ?? e), at: state.at, loading: false, elapsedMs: 0, slow: false });
    }).finally(() => { clearInterval(timer); pending = null; });
    emit({ ...state, loading: true, err: undefined, progress: { stage: "chain" }, elapsedMs: 0, slow: false });
    return pending;
  };
  return {
    getSnapshot: () => state,
    subscribe: (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; },
    refresh,
    reset: () => { state = { ...state, at: 0 }; retryAfter = 0; },
  };
}
