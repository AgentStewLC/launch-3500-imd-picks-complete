// Fixed public service checks and shared, read-only schedules. No paid jobs or private Worker routes are proxied.
const competitions = new Set(["20371", "20372", "190921"]);
const DAY = 86400000;
const isoDay = t => new Date(t).toISOString().slice(0, 10);
const reply = (body, status, seconds) => Response.json(body, { status, headers: { "Cache-Control": "public, max-age=" + seconds } });

const SERVICE = "https://imd-picks-settlement.shytoshisotama.workers.dev";
const CHECK_BODY_LIMIT = 20000;
const SERVICE_BODY_LIMIT = 128000;
const serviceReply = (body, status = 200, extra = {}) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", ...extra }
});
const record = value => !!value && typeof value === "object" && !Array.isArray(value);
const count = value => Number.isInteger(value) && value >= 0;
const text = value => typeof value === "string" && !!value.trim();

// Count actual UTF-8 bytes while reading, including requests with no Content-Length header.
async function boundedText(body, limit, signal) {
  if (!body) return "";
  const reader = body.getReader(), decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, value = "";
  let abort;
  const deadline = new Promise((_, reject) => {
    abort = () => { reject(signal.reason ?? new DOMException("Timed out", "TimeoutError")); void reader.cancel().catch(() => {}); };
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
  try {
    while (true) {
      const part = await Promise.race([reader.read(), deadline]);
      if (part.done) return value + decoder.decode();
      bytes += part.value.byteLength;
      if (bytes > limit) { void reader.cancel().catch(() => {}); throw new RangeError("Body too large"); }
      value += decoder.decode(part.value, { stream: true });
    }
  } finally { signal.removeEventListener("abort", abort); reader.releaseLock(); }
}

function capacityFields(value) {
  if (!record(value) || !["atomic", "escrow"].includes(value.mode) || typeof value.accepting !== "boolean"
    || !Array.isArray(value.reasons) || !value.reasons.every(reason => typeof reason === "string" && /^[a-z][a-z0-9-]{0,95}$/.test(reason))
    || !count(value.queue) || !count(value.maxOpen) || !Number.isFinite(value.at) || value.at <= 0) return null;
  const { mode, accepting, reasons, queue, maxOpen, at } = value;
  return { mode, accepting, reasons, queue, maxOpen, at };
}
function admissionFields(value) {
  if (!record(value) || value.action !== "job.open" || !Array.isArray(value.blockers)) return null;
  const blockers = [];
  for (const blocker of value.blockers) {
    if (!record(blocker) || (!text(blocker.code) && !text(blocker.detail))) return null;
    blockers.push({ ...(text(blocker.code) ? { code: blocker.code } : {}), ...(text(blocker.detail) ? { detail: blocker.detail } : {}) });
  }
  if (!value.blockers.length && (value.error !== undefined || value.ok === false || !text(value.kind) || !Array.isArray(value.plan) || !value.plan.length
    || !value.plan.every(stage => record(stage) && text(stage.title) && text(stage.skill)
      && (text(stage.stage) || (typeof stage.stage === "number" && Number.isFinite(stage.stage)))))) return null;
  let plan;
  if (value.plan !== undefined) {
    if (!Array.isArray(value.plan) || !value.plan.every(stage => record(stage) && text(stage.title) && text(stage.skill)
      && (text(stage.stage) || (typeof stage.stage === "number" && Number.isFinite(stage.stage))))) return null;
    plan = value.plan.map(({ title, skill, stage }) => ({ title, skill, stage }));
  }
  // Project only decision fields; nested stack/debug fields are neither needed by the client nor relayed.
  return { action: value.action, ...(text(value.kind) ? { kind: value.kind } : {}), blockers, ...(plan ? { plan } : {}) };
}

async function serviceCheck(request, url) {
  const capacity = url.pathname === "/api/swarm/capacity";
  const admission = url.pathname === "/api/swarm/admission/check";
  if (!capacity && !admission) return serviceReply({ error: "Unknown service check" }, 404);
  if (url.search) return serviceReply({ error: "Query parameters are not supported" }, 400);
  const method = capacity ? "GET" : "POST";
  if (request.method !== method) return serviceReply({ error: "Method not allowed" }, 405, { Allow: method });
  const signal = AbortSignal.timeout(12000);
  let body;
  if (admission) {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? ""))
      return serviceReply({ error: "A JSON request is required" }, 415);
    const length = request.headers.get("content-length");
    if (length && (!/^\d+$/.test(length) || Number(length) > CHECK_BODY_LIMIT))
      return serviceReply({ error: "The admission request is too large" }, 413);
    try {
      body = await boundedText(request.body, CHECK_BODY_LIMIT, signal);
      const input = JSON.parse(body);
      if (!record(input) || input.action !== "job.open" || !record(input.input))
        return serviceReply({ error: "Only job.open admission requests are supported" }, 400);
    } catch (error) {
      if (signal.aborted || error?.name === "TimeoutError" || error?.name === "AbortError")
        return serviceReply({ error: "The admission request timed out" }, 504);
      return serviceReply({ error: error instanceof RangeError ? "The admission request is too large" : "Invalid JSON request" }, error instanceof RangeError ? 413 : 400);
    }
  }
  let upstreamStatus;
  try {
    const upstream = await fetch(SERVICE + (capacity ? "/capacity" : "/admission/check"), {
      method, headers: { Accept: "application/json", "Cache-Control": "no-cache", Origin: url.origin, ...(admission ? { "Content-Type": "application/json" } : {}) },
      ...(admission ? { body } : {}), redirect: "manual", signal
    });
    upstreamStatus = upstream.status;
    if (!upstream.ok) {
      if (admission && upstream.status >= 400 && upstream.status < 500 && upstream.status !== 429) {
        const negative = admissionFields(JSON.parse(await boundedText(upstream.body, SERVICE_BODY_LIMIT, signal)));
        if (negative?.blockers.length) return serviceReply(negative, upstream.status);
      }
      const retry = upstream.headers.get("retry-after");
      const validRetry = retry && (/^\d{1,6}$/.test(retry) || (Number.isFinite(Date.parse(retry)) && new Date(retry).toUTCString() === retry));
      return serviceReply({ error: "The delivery service check is unavailable", upstreamStatus: upstream.status },
        upstream.status === 429 ? 429 : upstream.status === 504 ? 504 : 502,
        upstream.status === 429 && validRetry ? { "Retry-After": retry } : {});
    }
    const value = JSON.parse(await boundedText(upstream.body, SERVICE_BODY_LIMIT, signal));
    const result = capacity ? capacityFields(value) : admissionFields(value);
    if (!result) return serviceReply({ error: "The delivery service returned an invalid check", upstreamStatus: upstream.status }, 502);
    return serviceReply(result);
  } catch (error) {
    const timedOut = signal.aborted || error?.name === "TimeoutError" || error?.name === "AbortError";
    return serviceReply({ error: timedOut ? "The delivery service check timed out" : "The delivery service check could not be read",
      ...(upstreamStatus !== undefined ? { upstreamStatus } : {}) }, timedOut ? 504 : 502);
  }
}

// Checkout must see a fresh scoreboard, including when a previous attempt succeeded.
// Keep these reads separate from the shared fixture cache below.
const SCHEDULE_LIMIT = 2 * 1024 * 1024;
function scheduleEvent(event) {
  return record(event) && text(event.id) && text(event.date) && Number.isFinite(Date.parse(event.date))
    && Array.isArray(event.competitions) && event.competitions.length > 0 && event.competitions.every(c =>
      record(c) && Array.isArray(c.competitors) && c.competitors.length >= 2 && c.competitors.every(record));
}
async function schedule(request, url) {
  const match = /^\/api\/schedule\/(basketball\/nba|football\/nfl|hockey\/nhl)\/(\d{8})$/.exec(url.pathname);
  if (!match) return serviceReply({ error: "Unknown schedule" }, 404);
  if (request.method !== "GET") return serviceReply({ error: "Method not allowed" }, 405, { Allow: "GET" });
  if (url.search) return serviceReply({ error: "Query parameters are not supported" }, 400);
  const [, league, dates] = match;
  const day = dates.slice(0, 4) + "-" + dates.slice(4, 6) + "-" + dates.slice(6);
  const time = Date.parse(day + "T00:00:00Z"), now = Date.now();
  if (!Number.isFinite(time) || isoDay(time) !== day || day < isoDay(now - 2 * DAY) || day > isoDay(now + 10 * DAY))
    return serviceReply({ error: "Outside schedule coverage" }, 422);

  const signal = AbortSignal.timeout(6000);
  try {
    const upstream = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard?dates=${dates}&limit=500`, {
      method: "GET", redirect: "manual", signal,
      headers: { Accept: "application/json", "Cache-Control": "no-cache, no-store" },
      cf: { cacheTtl: -1 }
    });
    if (upstream.status !== 200 || !/^application\/json(?:\s*;|$)/i.test(upstream.headers.get("content-type") ?? "")
      || /^(?:STALE|UPDATING)$/i.test(upstream.headers.get("cf-cache-status") ?? "")
      || /(?:^|,\s*)11[01]\s/.test(upstream.headers.get("warning") ?? "")
      || Number(upstream.headers.get("content-length")) > SCHEDULE_LIMIT) {
      void upstream.body?.cancel().catch(() => {});
      return serviceReply({ error: "Schedule unavailable" }, upstream.status === 504 ? 504 : 502);
    }
    const page = JSON.parse(await boundedText(upstream.body, SCHEDULE_LIMIT, signal));
    if (!record(page) || page.error || page.ok === false || (page.errors && (!Array.isArray(page.errors) || page.errors.length))
      || !Array.isArray(page.events) || !page.events.every(scheduleEvent))
      return serviceReply({ error: "Invalid schedule" }, 502);
    return serviceReply({ events: page.events });
  } catch (error) {
    const timedOut = signal.aborted || error?.name === "TimeoutError" || error?.name === "AbortError";
    return serviceReply({ error: timedOut ? "Schedule timed out" : "Schedule unavailable" }, timedOut ? 504 : 502);
  }
}

// KHL is absent from ESPN's schedule. Use the existing public TheSportsDB API for this fixed league only.
// Its free daily response is capped at three rows; hitting that cap is incomplete coverage, never a full calendar.
// Shared calendar reads are short-lived; checkout looks up the selected event afresh by its immutable source id.
const KHL_LEAGUE_ID = "4920";
const KHL_FREE_DAY_LIMIT = 3;
const KHL_BODY_LIMIT = 256 * 1024;
const KHL_CACHE_SECONDS = 300;
const khlCalendarReads = new Map();
let khlRetryUntil = 0;

// This is rate-limit state, not a schedule or an exact-event result. Its absolute deadline must never
// be extended by reading it. Cache API shares it within the serving location; memory covers in-flight reads.
const khlCooldownKey = url => new Request(url.origin + "/api/khl/_provider-cooldown");
async function khlBackoff(cache, url) {
  if (cache) {
    try {
      const cached = await cache.match(khlCooldownKey(url));
      const value = cached && await cached.json();
      if (record(value) && Number.isFinite(value.until)) khlRetryUntil = Math.max(khlRetryUntil, value.until);
    } catch { /* A cache outage must not turn an unavailable provider into a successful schedule. */ }
  }
  return Math.max(0, Math.ceil((khlRetryUntil - Date.now()) / 1000));
}
async function khlStore(cache, key, response, ctx) {
  if (!cache) return;
  const storing = cache.put(key, response).catch(() => {});
  if (ctx?.waitUntil) ctx.waitUntil(storing);
  await storing;
}
async function khlLimited(upstream, cache, url, ctx) {
  const now = Date.now(), raw = upstream.headers.get("retry-after");
  const date = raw && Number.isFinite(Date.parse(raw)) && new Date(raw).toUTCString() === raw ? Date.parse(raw) : NaN;
  const seconds = raw && /^\d{1,6}$/.test(raw) ? Number(raw) : Number.isFinite(date) ? Math.ceil((date - now) / 1000) : 60;
  khlRetryUntil = Math.max(khlRetryUntil, now + Math.max(1, seconds) * 1000);
  const remaining = Math.max(1, Math.ceil((khlRetryUntil - now) / 1000));
  await khlStore(cache, khlCooldownKey(url), reply({ until: khlRetryUntil }, 200, remaining), ctx);
  return serviceReply({ error: "KHL schedule temporarily rate limited" }, 429, { "Retry-After": String(remaining) });
}
async function khlCachedDay(cache, key) {
  if (!cache) return;
  try {
    const cached = await cache.match(key);
    if (!cached || cached.status !== 200) return;
    const value = await cached.clone().json(), age = Date.now() - Date.parse(value.checkedAt);
    // Retain the original source observation time. A stale response cannot acquire a fresh checkedAt.
    if (value.source === "TheSportsDB" && Array.isArray(value.data) && typeof value.partial === "boolean"
      && Number.isFinite(age) && age >= -60000 && age <= KHL_CACHE_SECONDS * 1000) return cached;
  } catch { /* A damaged cache entry is not confirmation of any fixture. */ }
}
const khlId = value => typeof value === "string" && /^[1-9]\d{0,14}$/.test(value);
const khlLabel = value => typeof value === "string" && value.trim() && value.length <= 200 && !/[\u0000-\u001f\u007f]/.test(value) ? value.trim() : undefined;
const khlScore = value => value !== null && value !== "" && value !== undefined && /^\d{1,3}$/.test(String(value)) ? Number(value) : undefined;
const khlLogo = value => typeof value === "string" && /^https:\/\/(?:r2\.|www\.)thesportsdb\.com\//.test(value) ? value : undefined;
function khlStart(event) {
  // TheSportsDB's dateEvent/strTime and unzoned strTimestamp are UTC (not strTimeLocal).
  const raw = event.strTimestamp || (event.dateEvent && event.strTime ? `${event.dateEvent}T${event.strTime}` : "");
  if (typeof raw !== "string") return;
  const normalized = raw.replace(" ", "T");
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/.exec(normalized);
  if (!match || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4] || 0) > 59) return;
  const date = Date.parse(match[1] + "T00:00:00Z"), time = Date.parse(normalized + (match[5] ? "" : "Z"));
  if (!Number.isFinite(date) || isoDay(date) !== match[1] || !Number.isFinite(time)) return;
  const result = new Date(time).toISOString();
  // If both UTC representations are present, a disagreement is not a confirmed start time.
  if (event.dateEvent && (event.dateEvent !== result.slice(0, 10))) return;
  if (event.strTime && (!/^\d{2}:\d{2}(?::\d{2})?$/.test(event.strTime) || event.strTime !== result.slice(11, 11 + event.strTime.length))) return;
  return result;
}
function khlStatus(event) {
  const value = typeof event.strStatus === "string" ? event.strStatus.trim().toLowerCase() : "";
  if (/^(?:yes|y|true|1)$/i.test(String(event.strPostponed || ""))) return "postponed";
  if (/^(?:canc|cancelled|canceled|abandoned|abd|void|walkover|wo|awarded|awd|forfeit)$/.test(value)) return "cancelled";
  if (/^(?:pst|postponed|postponed match)$/.test(value)) return "postponed";
  if (/^(?:ft|aot|aet|ap|final|finished|match finished|after extra time|after overtime|after penalties)$/.test(value)) return "finished";
  if (/^(?:live|in progress|inprogress|1p|2p|3p|p1|p2|p3|ot|so|bt|break|intermission)$/.test(value)) return "live";
  // A score alongside NS contradicts the claimed pre-game state. Do not turn that row into a paid fixture.
  if (/^(?:ns|not started|notstarted|scheduled)$/.test(value)
    && [event.intHomeScore, event.intAwayScore].every(v => v === null || v === undefined || v === "")
    && !event.strResult?.trim()) return "scheduled";
  return "unknown";
}
function khlEvent(event) {
  if (!record(event) || !khlId(event.idEvent) || String(event.idLeague) !== KHL_LEAGUE_ID || event.strSport !== "Ice Hockey") return null;
  const home = khlLabel(event.strHomeTeam), away = khlLabel(event.strAwayTeam), startUtc = khlStart(event);
  if (!home || !away || home.toLowerCase() === away.toLowerCase() || !startUtc
    || [home, away].some(name => /^(?:tbd|tba|unknown|winner of|loser of)\b/i.test(name))) return null;
  const optional = {
    country: khlLabel(event.strCountry), venue: khlLabel(event.strVenue), homeLogo: khlLogo(event.strHomeTeamBadge), awayLogo: khlLogo(event.strAwayTeamBadge),
    homeScore: khlScore(event.intHomeScore), awayScore: khlScore(event.intAwayScore)
  };
  return { id: event.idEvent, league: "KHL", home, away, startUtc, status: khlStatus(event), source: "TheSportsDB",
    sourceUrl: "https://www.thesportsdb.com/event/" + event.idEvent,
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)) };
}
async function khlSchedule(request, url, ctx) {
  const match = /^\/api\/khl\/(?:(\d{4}-\d{2}-\d{2})|event\/([1-9]\d{0,14}))$/.exec(url.pathname);
  if (!match) return serviceReply({ error: "Unknown KHL schedule" }, 404);
  if (request.method !== "GET") return serviceReply({ error: "Method not allowed" }, 405, { Allow: "GET" });
  if (url.search) return serviceReply({ error: "Query parameters are not supported" }, 400);
  const [, day, id] = match, now = Date.now();
  if (day) {
    const time = Date.parse(day + "T00:00:00Z");
    if (!Number.isFinite(time) || isoDay(time) !== day || day < isoDay(now - 7 * DAY) || day > isoDay(now + 28 * DAY))
      return serviceReply({ error: "Outside KHL schedule coverage" }, 422);
  }
  const key = day ? new Request(url.origin + url.pathname) : null;
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cached = key && await khlCachedDay(cache, key);
  if (cached) return cached;
  const retry = await khlBackoff(cache, url);
  if (retry) return serviceReply({ error: "KHL schedule temporarily rate limited" }, 429, { "Retry-After": String(retry) });

  // Concurrent visitors share only a browse read. Every exact checkout still starts its own fresh lookup.
  const read = () => khlReadSource(day, id, key, cache, url, ctx);
  if (id) return read();
  let pending = khlCalendarReads.get(key.url);
  if (!pending) { pending = read(); khlCalendarReads.set(key.url, pending); }
  try { return (await pending).clone(); }
  finally { if (khlCalendarReads.get(key.url) === pending) khlCalendarReads.delete(key.url); }
}
async function khlReadSource(day, id, key, cache, url, ctx) {
  const signal = AbortSignal.timeout(8000);
  try {
    const upstream = await fetch("https://www.thesportsdb.com/api/v1/json/123/" + (id ? "lookupevent.php?id=" + id : "eventsday.php?d=" + day + "&l=" + KHL_LEAGUE_ID), {
      method: "GET", redirect: "manual", signal, headers: { Accept: "application/json", "Cache-Control": "no-cache, no-store" }, cf: { cacheTtl: -1 }
    });
    if (upstream.status !== 200 || !/^application\/json(?:\s*;|$)/i.test(upstream.headers.get("content-type") ?? "")
      || /^(?:STALE|UPDATING)$/i.test(upstream.headers.get("cf-cache-status") ?? "")
      || /(?:^|,\s*)11[01]\s/.test(upstream.headers.get("warning") ?? "")
      || Number(upstream.headers.get("content-length")) > KHL_BODY_LIMIT) {
      void upstream.body?.cancel().catch(() => {});
      if (upstream.status === 429) return khlLimited(upstream, cache, url, ctx);
      return serviceReply({ error: "KHL schedule unavailable" }, upstream.status === 504 ? 504 : 502);
    }
    const page = JSON.parse(await boundedText(upstream.body, KHL_BODY_LIMIT, signal));
    if (!record(page) || page.error || page.errors || !Object.hasOwn(page, "events") || !(page.events === null || Array.isArray(page.events)))
      return serviceReply({ error: "Invalid KHL schedule" }, 502);
    const rows = page.events || [], data = rows.map(khlEvent);
    if (rows.length > 1500 || data.some(event => !event) || new Set(data.map(event => event.id)).size !== data.length
      || (id && (data.length > 1 || data.some(event => event.id !== id)))
      || (day && data.some(event => event.startUtc.slice(0, 10) !== day)))
      return serviceReply({ error: "Invalid KHL schedule" }, 502);
    const body = { data, partial: !id && rows.length >= KHL_FREE_DAY_LIMIT, checkedAt: new Date(Date.now()).toISOString(), source: "TheSportsDB" };
    const response = id ? serviceReply(body) : reply(body, 200, KHL_CACHE_SECONDS);
    if (key) await khlStore(cache, key, response.clone(), ctx);
    return response;
  } catch (error) {
    const timedOut = signal.aborted || error?.name === "TimeoutError" || error?.name === "AbortError";
    return serviceReply({ error: timedOut ? "KHL schedule timed out" : "KHL schedule unavailable" }, timedOut ? 504 : 502);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/khl" || url.pathname.startsWith("/api/khl/")) return khlSchedule(request, url, ctx);
    if (url.pathname === "/api/schedule" || url.pathname.startsWith("/api/schedule/")) return schedule(request, url);
    if (url.pathname === "/api/swarm" || url.pathname.startsWith("/api/swarm/")) return serviceCheck(request, url);
    if (url.pathname === "/api/checkout/direct-uniswap") {
      return Response.json({ available: request.method === "GET" }, {
        status: request.method === "GET" ? 200 : 405,
        headers: { "Cache-Control": "private, no-store", "Allow": "GET" }
      });
    }
    if (!url.pathname.startsWith("/api/fixtures/")) return env.ASSETS.fetch(request);
    if (request.method !== "GET" || url.search) return reply({ error: "Invalid request" }, 400, 60);
    const parts = /^\/api\/fixtures\/(\d+)(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(url.pathname);
    if (!parts || !competitions.has(parts[1])) return reply({ error: "Unknown competition" }, 404, 60);
    const now = Date.now(), today = isoDay(now);
    const day = parts[2], from = day || today;
    const time = Date.parse(from + "T00:00:00Z");
    if (!Number.isFinite(time) || isoDay(time) !== from || from < isoDay(now - 7 * DAY) || from > isoDay(now + 28 * DAY))
      return reply({ error: "Outside provider coverage" }, 422, 300);
    const key = new Request(url.origin + url.pathname + "?cacheDay=" + today);
    const cached = await caches.default.match(key);
    if (cached) return cached;
    const query = new URLSearchParams({ tournament_id: parts[1], from, to: isoDay(time + (day ? 1 : 14) * DAY), limit: day ? "20" : "4" });
    let response;
    try {
      const read = () => fetch("https://sportsevents24.com/api/v1/events?" + query, { signal: AbortSignal.timeout(8000) });
      let upstream = await read();
      let page = upstream.ok ? await upstream.json() : null;
      if (!day && page?.nextCursor && Array.isArray(page.data) && page.data.length && page.data.every(row => Date.parse(row.startsAt) <= now)) {
        query.set("from", isoDay(now + DAY));
        upstream = await read();
        page = upstream.ok ? await upstream.json() : null;
      }
      if (!upstream.ok) {
        const retry = Number(upstream.headers.get("Retry-After"));
        response = reply({ error: "Fixture feed unavailable" }, 503, upstream.status === 429 ? Math.max(600, Math.min(retry || 3600, 86400)) : 120);
      } else {
        if (!Array.isArray(page.data)) throw Error("Invalid fixture feed");
        response = reply({ data: page.data.filter(row => row.tournamentId === Number(parts[1])), partial: !!page.nextCursor,
          checkedAt: new Date(now).toISOString() }, 200, day ? 600 : 86400);
      }
    } catch { response = reply({ error: "Fixture feed unavailable" }, 503, 120); }
    ctx.waitUntil(caches.default.put(key, response.clone()));
    return response;
  }
};
