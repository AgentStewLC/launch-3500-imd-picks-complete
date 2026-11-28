/**
 * Persistent prediction snapshots and a chronological out-of-sample evaluation.
 *
 * Every verified pick that was recorded on Ethereum before its event started is stored once, with the features the
 * report gave at prediction time (sport, market, stated probability, bookmaker probability, recorded price, confidence,
 * data quality) and, once ESPN posts the final, its result. A stored prediction is never rewritten: a later read of the
 * same pick can only add the result it did not have yet.
 *
 * The evaluation splits the snapshots by time at a cutoff that is frozen the first time there is enough data, together
 * with the recalibration fitted on the snapshots before it. Training uses only picks recorded before the cutoff whose
 * events started at least SETTLE_GAP before it, so no outcome that was unknown at the cutoff is used. Every pick
 * recorded after the cutoff is the holdout, scored with the frozen parameters. Nothing here changes a probability the
 * Swarm stated; the fitted recalibration is reported, and sent as feedback in later briefs.
 */
export type Snapshot = {
  id: string; recordedAt: number; start: number; sport: string; market: string;
  p: number; book?: number; odds?: number; confidence?: string | number; dataQuality?: string | number;
  result?: "won" | "lost"; observedAt?: number;
};
export type Frozen = { cutoff: number; frozenAt: number; a: number; b: number; trainN: number; trainFrom: number; trainTo: number };
export type SportRow = { sport: string; n: number; meanP: number; hitRate: number; brierRaw: number; brierCal: number };
export type Backtest =
  | { ok: false; reason: string; snapshots: number; settled: number; need: { train: number; holdout: number } }
  | { ok: true; frozen: Frozen; holdout: { n: number; from: number; to: number }; coverage: { settled: number; used: number; pending: number };
      brierRaw: number; brierCal: number; logLossRaw: number; logLossCal: number; accuracy: number; bySport: SportRow[];
      /** The bookmaker's implied probability on the same holdout picks that recorded one: the baseline to beat. */
      book: { n: number; brierSwarm: number; brierBook: number; logLossSwarm: number; logLossBook: number } | null;
      /** Promotion gate: the recalibrated version is adopted only when it beats the stated probabilities out of sample on both scores. */
      promotion: Promotion };
export type Promotion = { candidate: string; incumbent: string; promote: boolean; reason: string };
/** One evaluation in the auditable learning history. Appended, never edited. */
export type LearningEntry = { at: number; holdout: number; cutoff: number; brierRaw: number; brierCal: number; logLossRaw: number; logLossCal: number; brierBook: number | null; promote: boolean; reason: string };

const SNAP = "imd-picks:snapshots:v1";
const FROZEN = "imd-picks:backtest:v1";
export const MIN_TRAIN = 20;
export const MIN_HOLDOUT = 10;
/** An event's result is treated as known only this long after its start. */
export const SETTLE_GAP = 24 * 3600_000;

const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

export const loadSnapshots = (): Snapshot[] => read<Snapshot[]>(SNAP, []);
/**
 * Adds new snapshots and results. A snapshot already stored keeps its prediction fields as first recorded; only a
 * missing result (and when it was observed) is filled in.
 */
export function mergeSnapshots(incoming: Snapshot[], now = Date.now(), stored = loadSnapshots()): Snapshot[] {
  const byId = new Map(stored.map((s) => [s.id, s]));
  for (const s of incoming) {
    const old = byId.get(s.id);
    if (!old) byId.set(s.id, { ...s, observedAt: s.result ? s.observedAt ?? now : undefined });
    else if (!old.result && s.result) byId.set(s.id, { ...old, result: s.result, observedAt: s.observedAt ?? now });
  }
  const out = [...byId.values()].sort((a, b) => a.recordedAt - b.recordedAt || (a.id < b.id ? -1 : 1));
  return out;
}
export const saveSnapshots = (s: Snapshot[]) => write(SNAP, s);

const clamp = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));
const logit = (p: number) => Math.log(clamp(p) / (1 - clamp(p)));
const sig = (x: number) => 1 / (1 + Math.exp(-x));
export const recal = (p: number, a: number, b: number) => sig(a + b * logit(p));
/** Logistic recalibration p' = σ(a + b·logit p), fitted by Newton's method with a small ridge toward the identity (a 0, b 1). */
export function fitRecal(xs: { p: number; hit: boolean }[], ridge = 1): { a: number; b: number } {
  let a = 0, b = 1;
  for (let it = 0; it < 50; it++) {
    let ga = ridge * a, gb = ridge * (b - 1), haa = ridge, hab = 0, hbb = ridge;
    for (const x of xs) {
      const z = logit(x.p), q = sig(a + b * z), y = x.hit ? 1 : 0, w = q * (1 - q);
      ga += q - y; gb += (q - y) * z; haa += w; hab += w * z; hbb += w * z * z;
    }
    const det = haa * hbb - hab * hab;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) break;
    const da = (hbb * ga - hab * gb) / det, db = (haa * gb - hab * ga) / det;
    a -= da; b -= db;
    if (Math.abs(da) + Math.abs(db) < 1e-9) break;
  }
  return { a, b };
}
const brierOf = (xs: { p: number; hit: boolean }[]) => xs.reduce((s, x) => s + (x.p - (x.hit ? 1 : 0)) ** 2, 0) / xs.length;
const logLossOf = (xs: { p: number; hit: boolean }[]) => -xs.reduce((s, x) => s + Math.log(x.hit ? clamp(x.p) : 1 - clamp(x.p)), 0) / xs.length;

/** Picks the cutoff once: the recording time of the snapshot at 70% of the settled history, if both sides are large enough. */
export function freeze(snaps: Snapshot[], now = Date.now()): Frozen | null {
  const settled = snaps.filter((s) => s.result).sort((a, b) => a.recordedAt - b.recordedAt);
  if (settled.length < MIN_TRAIN + MIN_HOLDOUT) return null;
  const cutoff = settled[Math.floor(settled.length * 0.7)].recordedAt;
  const train = settled.filter((s) => s.recordedAt < cutoff && s.start + SETTLE_GAP < cutoff);
  const hold = settled.filter((s) => s.recordedAt >= cutoff);
  if (train.length < MIN_TRAIN || hold.length < MIN_HOLDOUT) return null;
  const { a, b } = fitRecal(train.map((s) => ({ p: s.p, hit: s.result === "won" })));
  return { cutoff, frozenAt: now, a, b, trainN: train.length, trainFrom: train[0].recordedAt, trainTo: train[train.length - 1].recordedAt };
}

/** Scores the holdout with the frozen parameters. `frozen` is read from storage unless given (tests pass it in). */
export function evaluate(snaps: Snapshot[], frozen: Frozen | null): Backtest {
  const settled = snaps.filter((s) => s.result);
  if (!frozen) return { ok: false, reason: "Not enough timestamped data for a backtest", snapshots: snaps.length, settled: settled.length, need: { train: MIN_TRAIN, holdout: MIN_HOLDOUT } };
  const hold = settled.filter((s) => s.recordedAt >= frozen.cutoff).sort((a, b) => a.recordedAt - b.recordedAt);
  const pending = snaps.filter((s) => !s.result && s.recordedAt >= frozen.cutoff).length;
  if (hold.length < MIN_HOLDOUT) return { ok: false, reason: "Not enough timestamped data for a backtest", snapshots: snaps.length, settled: settled.length, need: { train: MIN_TRAIN, holdout: MIN_HOLDOUT } };
  const raw = hold.map((s) => ({ p: s.p, hit: s.result === "won", sport: s.sport }));
  const cal = raw.map((x) => ({ ...x, p: recal(x.p, frozen.a, frozen.b) }));
  const sports = [...new Set(raw.map((x) => x.sport))].sort();
  const withBook = hold.filter((s) => s.book !== undefined && s.book > 0 && s.book < 1);
  const book = withBook.length >= MIN_HOLDOUT ? (() => {
    const sw = withBook.map((s) => ({ p: s.p, hit: s.result === "won" })), bk = withBook.map((s) => ({ p: s.book!, hit: s.result === "won" }));
    return { n: withBook.length, brierSwarm: brierOf(sw), brierBook: brierOf(bk), logLossSwarm: logLossOf(sw), logLossBook: logLossOf(bk) };
  })() : null;
  const bc = brierOf(cal), br = brierOf(raw), lc = logLossOf(cal), lr = logLossOf(raw);
  const promote = bc < br && lc < lr;
  const promotion: Promotion = {
    candidate: `recalibrated a=${frozen.a.toFixed(3)} b=${frozen.b.toFixed(3)}`, incumbent: "stated probabilities", promote,
    reason: promote ? "Recalibration lowers both the holdout Brier score and log loss" : "Recalibration does not lower both holdout scores, so the stated probabilities stay",
  };
  return {
    book, promotion,
    ok: true, frozen, holdout: { n: hold.length, from: hold[0].recordedAt, to: hold[hold.length - 1].recordedAt },
    coverage: { settled: settled.length, used: frozen.trainN + hold.length, pending },
    brierRaw: brierOf(raw), brierCal: brierOf(cal), logLossRaw: logLossOf(raw), logLossCal: logLossOf(cal),
    accuracy: raw.filter((x) => x.p >= 0.5 === x.hit).length / raw.length,
    bySport: sports.map((sport) => {
      const r = raw.filter((x) => x.sport === sport), c = cal.filter((x) => x.sport === sport);
      return { sport, n: r.length, meanP: r.reduce((s, x) => s + x.p, 0) / r.length, hitRate: r.filter((x) => x.hit).length / r.length, brierRaw: brierOf(r), brierCal: brierOf(c) };
    }),
  };
}
const HISTORY = "imd-picks:learning:v1";
export const loadHistory = (): LearningEntry[] => read<LearningEntry[]>(HISTORY, []);
/** Appends an evaluation to the learning history when the holdout has grown since the last entry. Entries are never edited. */
export function recordLearning(b: Backtest, now = Date.now(), stored = loadHistory()): LearningEntry[] {
  if (!b.ok) return stored;
  const last = stored[stored.length - 1];
  if (last && last.holdout === b.holdout.n && last.cutoff === b.frozen.cutoff) return stored;
  const next = [...stored, { at: now, holdout: b.holdout.n, cutoff: b.frozen.cutoff, brierRaw: b.brierRaw, brierCal: b.brierCal, logLossRaw: b.logLossRaw, logLossCal: b.logLossCal, brierBook: b.book?.brierBook ?? null, promote: b.promotion.promote, reason: b.promotion.reason }];
  write(HISTORY, next);
  return next;
}
export const loadFrozen = () => read<Frozen | null>(FROZEN, null);
/** Stores new snapshots, freezes the cutoff the first time it can, and evaluates. */
export function runBacktest(incoming: Snapshot[], now = Date.now()): Backtest {
  const snaps = mergeSnapshots(incoming, now);
  saveSnapshots(snaps);
  let fr = loadFrozen();
  if (!fr) { fr = freeze(snaps, now); if (fr) write(FROZEN, fr); }
  const out = evaluate(snaps, fr);
  recordLearning(out, now);
  return out;
}

/* ---------- Feedback carried into later briefs ---------- */
const FEEDBACK = "imd-picks:feedback:v1";
/** Saved with the time it was computed, so a fresh tab's checkout carries the latest verified record too. */
export const saveFeedback = (text: string, now = Date.now()) => write(FEEDBACK, { text, at: now });
export const loadFeedback = (): string => read<{ text?: string } | null>(FEEDBACK, null)?.text ?? "";
/** One sentence for the brief, from the frozen out-of-sample result only. */
export function backtestLine(b: Backtest): string {
  if (!b.ok) return "";
  const dir = b.frozen.b < 0.95 ? "stated probabilities were too extreme" : b.frozen.b > 1.05 ? "stated probabilities were too timid" : "stated probabilities were close to calibrated";
  return `out-of-sample check on ${b.holdout.n} later picks: Brier ${b.brierRaw.toFixed(3)} as stated vs ${b.brierCal.toFixed(3)} after recalibration fitted on ${b.frozen.trainN} earlier picks (${dir}).`;
}
