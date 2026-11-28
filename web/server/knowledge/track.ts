/**
 * Continuous learning and track record, persisted in the knowledge DB (node:sqlite).
 *
 * - registerReport: the indexer calls it once a delivered v3 report is retrieved, hash-verified, schema-validated and
 *   on time by the CHAIN's delivery timestamp. One immutable prediction per market (its most likely outcome), with a
 *   stable id sha256(requestId|eventId|marketId|outcomeId). recorded_at is the on-chain delivery time, so the table's
 *   CHECK (recorded_at < event_start) and immutability triggers keep late reports out of the pre-event record.
 * - settlePredictions: settles open predictions against the provenance-stamped final result observations the
 *   scheduler ingests (winner/1x2 and game totals; other markets stay open until a result feed carries their stat).
 * - evaluateModels: chronological, leak-free evaluation per model version (only predictions recorded AND settled
 *   before the cutoff), against the same-market no-vig baseline and the previously promoted version. Every decision
 *   is written to model_evaluations with its sample sizes and cutoff; promotion needs MIN_EVAL settled predictions.
 */
import { createHash } from "node:crypto";
import type { Db } from "./store.ts";
import type { Bundle, Report } from "../../src/engine/report.ts";

export const MIN_EVAL = 50;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const predictionId = (requestId: string, eventId: string, marketId: string, outcomeId: string) => sha(`${requestId.toLowerCase()}|${eventId}|${marketId}|${outcomeId}`);

export function registerReport(db: Db, reports: Report[] | Bundle, d: { requestId: string; resultHash: string; confirmedAtMs: number; late: boolean }) {
  const list = Array.isArray(reports) ? reports : reports.reports;
  let inserted = 0, skipped = 0;
  if (d.late) return { inserted, skipped: list.length, reason: "late: outside the pre-event record" };
  const ins = db.prepare("INSERT OR IGNORE INTO predictions (id, event_id, market, outcome, probability, model_version, report_hash, recorded_at, event_start, request_id, market_p, decimal_odds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const r of list) {
    const start = Date.parse(r.event.start);
    if (!(d.confirmedAtMs < start) || r.timing !== "pre-event") { skipped++; continue; }
    for (const m of r.markets) {
      const o = m.outcomes.find((x) => x.id === m.mostLikely);
      if (!o) { skipped++; continue; }
      const id = predictionId(d.requestId, r.event.id, m.id, o.id);
      const res = ins.run(id, r.event.id, `${m.kind}${m.line !== undefined ? `@${m.line}` : ""}`, o.id, o.p, r.modelVersion, d.resultHash, d.confirmedAtMs, start, d.requestId.toLowerCase(), o.noVig ?? null, o.price?.decimal ?? null);
      if (Number(res.changes) > 0) inserted++; else skipped++;
    }
  }
  return { inserted, skipped };
}

type ResultPayload = { sides: { key: string; score: string | null; winner: boolean | null }[] };
/** The knowledge event a report's event id refers to: exact id, or the same ESPN id (event or grouped competition). */
function resolveEvent(db: Db, eventId: string) {
  const tail = eventId.split(":").pop() ?? eventId;
  return db.prepare("SELECT id FROM events WHERE id = ? OR id LIKE ? OR id LIKE ? ORDER BY id LIMIT 1").get(eventId, `%:espn:${tail}`, `%-${tail}`) as { id: string } | undefined;
}
export function settlePredictions(db: Db, now: number) {
  const open = db.prepare("SELECT p.* FROM predictions p LEFT JOIN settlements s ON s.prediction_id = p.id WHERE s.prediction_id IS NULL AND p.event_start < ?").all(now) as { id: string; event_id: string; market: string; outcome: string }[];
  const put = db.prepare("INSERT OR IGNORE INTO settlements (prediction_id, result, result_source, known_at) VALUES (?, ?, ?, ?)");
  let settled = 0, waiting = 0;
  for (const p of open) {
    const ev = resolveEvent(db, p.event_id);
    const row = ev && (db.prepare("SELECT source_id, source_url, fetched_at, payload FROM observations WHERE event_id = ? AND kind = 'result' ORDER BY fetched_at DESC LIMIT 1").get(ev.id) as { source_id: string; source_url: string; fetched_at: number; payload: string } | undefined);
    if (!row) { waiting++; continue; }
    const r = JSON.parse(row.payload) as ResultPayload;
    const [kind, lineS] = p.market.split("@");
    const tail = p.outcome.split(":").pop();
    let result: "win" | "loss" | "void" | null = null;
    if (["moneyline", "winner", "1x2", "match-winner", "fight-winner"].includes(kind)) {
      const won = r.sides.find((s) => s.winner === true);
      if (p.outcome === "draw") result = won ? "loss" : r.sides.length === 2 && r.sides[0].score !== null && r.sides[0].score === r.sides[1].score ? "win" : null;
      else if (won) result = won.key === tail ? "win" : r.sides.some((s) => s.key === tail) ? "loss" : null;
      else if (r.sides.length === 2 && r.sides[0].score !== null && r.sides[0].score === r.sides[1].score) result = kind === "1x2" ? "loss" : "void";
    } else if (kind === "total" && lineS !== undefined && r.sides.every((s) => s.score !== null && Number.isFinite(Number(s.score)))) {
      const sum = r.sides.reduce((a, s) => a + Number(s.score), 0), line = Number(lineS);
      result = sum === line ? "void" : (sum > line) === (p.outcome === "over") ? "win" : "loss";
    }
    if (!result) { waiting++; continue; }
    put.run(p.id, result, `${row.source_id} ${row.source_url} fetched ${new Date(row.fetched_at).toISOString()}`, row.fetched_at);
    settled++;
  }
  return { settled, waiting };
}

const clampP = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));
export function evaluateModels(db: Db, cutoff: number) {
  const rows = db.prepare("SELECT p.model_version AS v, p.probability AS p, p.market_p AS mp, s.result AS res, p.recorded_at AS rec FROM predictions p JOIN settlements s ON s.prediction_id = p.id WHERE p.recorded_at < ? AND s.known_at < ? AND s.result <> 'void' ORDER BY p.recorded_at").all(cutoff, cutoff) as { v: string; p: number; mp: number | null; res: string; rec: number }[];
  const by = new Map<string, typeof rows>();
  for (const r of rows) by.set(r.v, [...(by.get(r.v) ?? []), r]);
  const out: { version: string; n: number; decision: string }[] = [];
  for (const [v, xs] of by) {
    const y = (r: (typeof xs)[number]) => (r.res === "win" ? 1 : 0);
    const brier = xs.reduce((a, r) => a + (r.p - y(r)) ** 2, 0) / xs.length;
    const logLoss = -xs.reduce((a, r) => a + (y(r) ? Math.log(clampP(r.p)) : Math.log(1 - clampP(r.p))), 0) / xs.length;
    const base = xs.filter((r) => r.mp !== null);
    const baseBrier = base.length ? base.reduce((a, r) => a + ((r.mp as number) - y(r)) ** 2, 0) / base.length : null;
    const prior = db.prepare("SELECT version, brier FROM model_versions WHERE promoted = 1 AND version <> ? ORDER BY created_at DESC LIMIT 1").get(v) as { version: string; brier: number } | undefined;
    const decision = xs.length < MIN_EVAL || base.length < MIN_EVAL ? "insufficient-sample"
      : baseBrier !== null && brier < baseBrier && (!prior || brier < prior.brier) ? "promoted" : "kept";
    db.prepare("INSERT OR IGNORE INTO model_versions (version, created_at, parent, change, train_n, holdout_n, brier, log_loss, baseline_brier, promoted) VALUES (?, ?, ?, 'first seen in a verified delivered report', 0, 0, NULL, NULL, NULL, 0)").run(v, xs[0].rec, prior?.version ?? null);
    const last = db.prepare("SELECT n FROM model_evaluations WHERE version = ? ORDER BY id DESC LIMIT 1").get(v) as { n: number } | undefined;
    if (last?.n !== xs.length) {
      db.prepare("INSERT INTO model_evaluations (version, evaluated_at, cutoff, n, brier, log_loss, baseline_n, baseline_brier, prior_version, prior_brier, decision) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(v, Date.now(), cutoff, xs.length, brier, logLoss, base.length, baseBrier, prior?.version ?? null, prior?.brier ?? null, decision);
      db.prepare("UPDATE model_versions SET holdout_n = ?, brier = ?, log_loss = ?, baseline_brier = ?, promoted = MAX(promoted, ?) WHERE version = ?").run(xs.length, brier, logLoss, baseBrier, decision === "promoted" ? 1 : 0, v);
    }
    out.push({ version: v, n: xs.length, decision });
  }
  return out;
}
