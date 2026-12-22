/** One deadline covers a schedule request and its complete response body. */
export const SCHEDULE_READ_TIMEOUT_MS = 10_000;

/**
 * Abort the underlying read and settle even if a fetch/body implementation ignores cancellation.
 * The caller's signal remains independent, so one timed-out day does not discard other days.
 */
export async function readSchedule<T>(read: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal, ms = SCHEDULE_READ_TIMEOUT_MS): Promise<T> {
  signal?.throwIfAborted();
  const controller = new AbortController();
  let rejectInterrupted!: (reason: unknown) => void;
  const interrupted = new Promise<never>((_, reject) => { rejectInterrupted = reject; });
  const stop = (reason: unknown) => { rejectInterrupted(reason); controller.abort(reason); };
  const onAbort = () => stop(signal?.reason ?? new DOMException("Schedule read aborted", "AbortError"));
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => stop(new DOMException("Schedule read timed out", "TimeoutError")), ms);
  try {
    return await Promise.race([Promise.resolve().then(() => { controller.signal.throwIfAborted(); return read(controller.signal); }), interrupted]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
