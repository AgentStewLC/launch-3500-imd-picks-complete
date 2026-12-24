// Research-only: public metadata and retrospective aggregate scoring.
// No imports from the application, wallet, payment or live forecast code.
import { createHash } from "node:crypto";

export const PILOT = Object.freeze({
  version: "imd-picks.market-research/1",
  minPaired: 100, minCoverage: 0.8, maxAgeMs: 30 * 60 * 1000,
  // A fixed hypothesis, not a fitted model or a production probability adjustment.
  weights: Object.freeze({ swarm: 0.5, kalshi: 0.25, polymarket: 0.25 }),
  productionEnabled: false
});
const providers = ["kalshi", "polymarket"];
const hash = x => createHash("sha256").update(x).digest("hex");
const text = x => typeof x === "string" && x.trim().length > 0;
const num = x => typeof x === "number" && Number.isFinite(x);
const probability = x => num(x) && x >= 0 && x <= 1;
const timestamp = x => typeof x === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(x)
  && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,19) === x.slice(0,19) ? Date.parse(x) : NaN;
const validId = x => typeof x === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$/.test(x);
const jsonArray = x => { try { const a = typeof x === "string" ? JSON.parse(x) : x; return Array.isArray(a) ? a : []; } catch { return []; } };
const obj = x => !!x && typeof x === "object" && !Array.isArray(x);
const isHash = x => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
const urls = {
  kalshi: ["kalshi.com", "external-api-read.kalshi.com", "external-api.kalshi.com", "api.elections.kalshi.com"],
  polymarket: ["polymarket.com", "gamma-api.polymarket.com", "data-api.polymarket.com", "clob.polymarket.com"]
};
function sourceUrl(value, provider) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.port
      && (provider ? urls[provider].includes(u.hostname) : true);
  } catch { return false; }
}

/** The only outbound URLs accepted. No query strings, credentials, POST or redirects. */
export function metadataUrl(provider, id) {
  if (provider === "kalshi" && typeof id === "string" && /^[A-Z0-9][A-Z0-9-]{0,119}$/.test(id))
    return "https://external-api-read.kalshi.com/trade-api/v2/markets/" + id;
  if (provider === "polymarket" && typeof id === "string" && /^[a-z0-9][a-z0-9-]{0,159}$/.test(id))
    return "https://gamma-api.polymarket.com/events/slug/" + id;
  throw Error("Invalid public market identifier");
}

/** Capture a bounded public response. Intentionally projects metadata, without live prices or results. */
export async function readMetadata(provider, id, fetcher = fetch) {
  const url = metadataUrl(provider, id);
  const signal = AbortSignal.timeout(8000);
  const response = await fetcher(url, {
    method: "GET", redirect: "error", credentials: "omit",
    headers: { Accept: "application/json" }, signal
  });
  if (!response.ok) throw Error("Public provider HTTP " + response.status);
  if (!response.headers.get("content-type")?.toLowerCase().includes("application/json"))
    throw Error("Expected JSON");
  const limit = 2 * 1024 * 1024;
  if (Number(response.headers.get("content-length")) > limit) throw Error("Response too large");
  if (!response.body) throw Error("Missing body");
  const reader = response.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw Error("Response too large");
      chunks.push(Buffer.from(value));
    }
  } finally {
    // Cancel incomplete responses without delaying the result.
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const bytes = Buffer.concat(chunks);
  const payload = JSON.parse(bytes.toString("utf8"));
  let markets;
  if (provider === "kalshi") {
    const m = payload?.market;
    if (!obj(m) || m.ticker !== id || !text(m.event_ticker) || !text(m.title) || !text(m.rules_primary))
      throw Error("Missing or inconsistent Kalshi market identity/rules");
    markets = [{ id: m.ticker, eventId: m.event_ticker, title: m.title,
      outcomes: [m.yes_sub_title || "Yes", m.no_sub_title || "No"],
      rules: [m.rules_primary, m.rules_secondary].filter(text).join("\n"),
      scheduledTime: m.occurrence_datetime ?? null }];
  } else {
    if (!obj(payload) || payload.slug !== id || !text(payload.title) || !Array.isArray(payload.markets))
      throw Error("Missing or inconsistent Polymarket event identity");
    markets = payload.markets.filter(m => obj(m) && validId(m.id) && text(m.question) && text(m.description))
      .map(m => ({ id: m.id, eventId: String(payload.id ?? ""), title: m.question,
        outcomes: jsonArray(m.outcomes).filter(text), rules: m.description,
        scheduledTime: m.gameStartTime ?? payload.startTime ?? null, marketType: m.sportsMarketType ?? null }));
    if (!markets.length || !validId(String(payload.id ?? ""))) throw Error("No identifiable markets with rules");
  }
  return { provider, requestedId: id, source: url, capturedAt: new Date().toISOString(),
    rawSha256: hash(bytes), markets, status: "identity-review-required" };
}

const allowedLeagues = new Set(["NHL", "NBA", "NFL", "MLB"]);
// This pilot only assesses a completed binary whole-game winner. Draws, abandoned
// games, period winners, props, alternate lines, and unresolved contracts are excluded.
const canonicalRules = "completed-full-game-winner-including-overtime-if-applicable";
const participant = x => obj(x) && validId(x.id) && text(x.name);
const eventValid = e => obj(e) && validId(e.id) && allowedLeagues.has(e.league)
  && Array.isArray(e.participants) && e.participants.length === 2 && e.participants.every(participant)
  && e.participants[0].id !== e.participants[1].id && Number.isFinite(timestamp(e.start));
const completeIdentity = (observed, expected) => obj(observed) && observed.id === expected.id
  && observed.league === expected.league && observed.start === expected.start
  && Array.isArray(observed.participants) && observed.participants.length === 2
  && expected.participants.every(p => observed.participants.some(q => q?.id === p.id && q?.name === p.name));

function observationReason(x, provider, row, cutoff) {
  if (!obj(x)) return "missing";
  if (x.provider !== provider || !validId(x.marketId) || !sourceUrl(x.source, provider)
      || !sourceUrl(x.rulesSource, provider) || !isHash(x.evidenceSha256)) return "provenance";
  // Quarantine known history endpoints pending independent evidence of pre-event availability.
  if (provider === "polymarket") {
    try { if (decodeURIComponent(new URL(x.source).pathname).toLowerCase().includes("prices-history")) return "quarantined-price-history"; }
    catch { return "provenance"; }
  }
  // Manual audited link to the canonical game, with exact participants and selected side.
  if (!completeIdentity(x.event, row.event) || x.outcomeId !== row.outcomeId
      || x.rules !== canonicalRules || x.identityAndRulesReviewed !== true) return "identity-or-rules";
  if (!probability(x.p)) return "probability";
  const at = timestamp(x.observedAt);
  if (!Number.isFinite(at) || at > cutoff || cutoff - at > PILOT.maxAgeMs
      || x.preEventArchiveReviewed !== true) return "time-or-archive";
  return null;
}
function forecastReason(row, plan) {
  if (!obj(row) || !eventValid(row.event) || !row.event.participants.some(p => p.id === row.outcomeId))
    return "invalid-event";
  if (row.rules !== canonicalRules || row.result?.status !== "completed" || !row.event.participants.some(p => p.id === row.result.winnerId)
    || row.result.originalScheduleCompleted !== true || row.result.officialResultReviewed !== true || !sourceUrl(row.result.source)
    || !isHash(row.result.evidenceSha256)) return "unverified-completed-result";
  const start = timestamp(row.event.start), frozen = timestamp(row.freezeAt), final = timestamp(row.result.finalAt);
  const forecast = timestamp(row.swarm?.recordedAt);
  if (![start,frozen,final,forecast].every(Number.isFinite) || frozen >= start || forecast !== frozen
    || final <= start || final > timestamp(plan.asOf) || frozen < timestamp(plan.holdoutFrom)) return "chronology";
  if (row.swarm?.modelVersion !== plan.swarmVersion || !probability(row.swarm?.p)
    || row.swarm.preEventArchiveReviewed !== true || !sourceUrl(row.swarm.source) || !isHash(row.swarm.evidenceSha256)) return "unverified-baseline";
  return null;
}
function metrics(rows, key) {
  if (!rows.length) return null;
  const p = x => Math.max(1e-6, Math.min(1-1e-6, x));
  return {
    n: rows.length,
    brier: rows.reduce((s,r) => s + (r[key]-r.y)**2,0)/rows.length,
    logLoss: -rows.reduce((s,r) => s+Math.log(r.y ? p(r[key]) : 1-p(r[key])),0)/rows.length
  };
}

/** Fixed, paired historical comparison. Never produces per-event predictions or recommendations.
 * A review flag is a documented human assertion, not cryptographic proof that a source said something.
 */
export function compareHistorical(dataset) {
  const plan = dataset?.plan;
  if (!obj(plan) || !text(plan.swarmVersion) || !["synthetic", "historical"].includes(plan.mode)
    || !Number.isFinite(timestamp(plan.holdoutFrom)) || timestamp(plan.holdoutFrom) >= timestamp(plan.asOf)
    || !Number.isFinite(timestamp(plan.asOf)) || !Number.isFinite(timestamp(plan.registeredAt))
    || timestamp(plan.registeredAt) > timestamp(plan.asOf) || !Array.isArray(dataset.rows))
    throw Error("Invalid frozen research plan/dataset");
  const counts = {}, paired = [], base = [], events = new Set(), marketIds = new Set();
  const count = reason => counts[reason] = (counts[reason] || 0) + 1;
  // Duplicates invalidate the dataset rather than letting row order select a result.
  for (const row of dataset.rows) {
    if (validId(row?.event?.id)) {
      if (events.has(row.event.id)) throw Error("Duplicate canonical event");
      events.add(row.event.id);
    }
    for (const p of providers) {
      const id = row?.[p]?.marketId;
      if (validId(id)) {
        if (marketIds.has(p + ":" + id)) throw Error("Provider market reused across events");
        marketIds.add(p + ":" + id);
      }
    }
  }
  for (const row of dataset.rows) {
    const reason = forecastReason(row, plan);
    if (reason) { count("baseline:" + reason); continue; }
    const y = Number(row.result.winnerId === row.outcomeId);
    const b = { sport: row.event.league, y, swarm: row.swarm.p };
    base.push(b);
    const bad = providers.map(p => [p, observationReason(row[p], p, row, timestamp(row.freezeAt))]).filter(x => x[1]);
    if (bad.length) { for (const [p,r] of bad) count(p + ":" + r); continue; }
    const k = row.kalshi.p, m = row.polymarket.p;
    paired.push({ ...b, kalshi: k, polymarket: m, candidate: PILOT.weights.swarm*b.swarm + PILOT.weights.kalshi*k + PILOT.weights.polymarket*m });
  }
  const summarize = rows => Object.fromEntries(["swarm","kalshi","polymarket","candidate"].map(k => [k, metrics(rows,k)]));
  const score = summarize(paired), coverage = base.length ? paired.length/base.length : 0;
  const gates = {
    historicalOnly: plan.mode === "historical",
    preregisteredBeforeHoldout: timestamp(plan.registeredAt) < timestamp(plan.holdoutFrom),
    baselineCoverage: dataset.rows.length > 0 && base.length/dataset.rows.length >= PILOT.minCoverage,
    sample: paired.length >= PILOT.minPaired,
    coverage: coverage >= PILOT.minCoverage,
    candidateBeatsAllBrier: paired.length > 0 && ["swarm","kalshi","polymarket"].every(k => score.candidate.brier < score[k].brier),
    candidateBeatsAllLogLoss: paired.length > 0 && ["swarm","kalshi","polymarket"].every(k => score.candidate.logLoss < score[k].logLoss)
  };
  return {
    version:PILOT.version, mode:plan.mode, total:dataset.rows.length, baselineEligible:base.length, paired:paired.length,
    coverage, excluded:counts, allBaseline:metrics(base,"swarm"), pairedScores:score,
    byLeague: Object.fromEntries([...new Set(base.map(x => x.sport))].sort().map(sport => {
      const b=base.filter(x=>x.sport===sport), p=paired.filter(x=>x.sport===sport);
      return [sport,{eligible:b.length, paired:p.length, coverage:p.length/b.length, scores:summarize(p)}];
    })),
    gates, preliminaryStatus:Object.values(gates).every(Boolean) ? "eligible-for-independent-review" : "insufficient-evidence",
    productionEnabled:false
  };
}
