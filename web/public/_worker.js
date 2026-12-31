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

// Browsing has its own short, shared cache. Checkout above always reads a fresh scoreboard.
// Paths and date windows are fixed here; this endpoint cannot proxy an arbitrary URL or query.
const BROWSE_LEAGUES = new Set([
  "mma/ufc", "hockey/nhl", "football/nfl", "basketball/nba", "baseball/mlb",
  "soccer/eng.1", "soccer/esp.1", "soccer/uefa.champions", "soccer/usa.1",
  "tennis/atp", "tennis/wta", "soccer/ger.1", "soccer/ita.1", "soccer/fra.1",
  "soccer/uefa.europa", "soccer/fifa.world", "golf/pga", "golf/lpga", "racing/f1",
  "rugby/180659", "volleyball/womens-college-volleyball", "cricket/8044", "cricket/8048",
  "golf/eur", "golf/champions-tour", "golf/ntw", "soccer/eng.2", "soccer/sco.1",
  "soccer/bel.1", "soccer/por.1", "basketball/mens-college-basketball",
  "basketball/womens-college-basketball", "football/college-football"
]);
const BROWSE_RANGES = new Set([
  "mma/ufc", "tennis/atp", "tennis/wta", "golf/pga", "golf/lpga", "golf/eur",
  "golf/champions-tour", "golf/ntw", "racing/f1", "rugby/180659"
]);
const browsePending = new Map();
const browseReply = (body, status = 200, seconds = status === 200 ? 120 : 15) => Response.json(body, {
  status, headers: { "Cache-Control": "public, max-age=" + seconds,
    // An absolute retry time survives caching without restarting the provider's cooldown on each cache hit.
    "X-Content-Type-Options": "nosniff", ...(status === 200 ? {} : { "Retry-After": status === 429
      ? new Date(Date.now() + seconds * 1000).toUTCString() : String(seconds) }) }
});
function browseRetrySeconds(value) {
  let seconds = 60;
  if (value && /^\d{1,6}$/.test(value)) seconds = Number(value);
  else if (value && Number.isFinite(Date.parse(value)) && new Date(value).toUTCString() === value)
    seconds = Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Math.min(86400, Math.max(15, seconds));
}
const eventDate = value => text(value) && Number.isFinite(Date.parse(value));
function browseCompetition(value) {
  return record(value)
    && (value.date === undefined || eventDate(value.date))
    && (value.startDate === undefined || eventDate(value.startDate))
    && (value.competitors == null || (Array.isArray(value.competitors) && value.competitors.every(record)));
}
function browseEvent(value) {
  if (!record(value) || !text(value.id) || (value.date !== undefined && !eventDate(value.date))
    || (value.competitions != null && (!Array.isArray(value.competitions) || !value.competitions.every(browseCompetition)))
    || (value.groupings != null && (!Array.isArray(value.groupings) || !value.groupings.every(group => record(group)
      && (group.competitions == null || (Array.isArray(group.competitions) && group.competitions.every(browseCompetition))))))) return false;
  // A pending field may have no entrants yet; tennis may put its matches under groupings.
  const matches = [...(value.competitions ?? []), ...(value.groupings ?? []).flatMap(group => group.competitions ?? [])];
  return eventDate(value.date) || matches.some(match => eventDate(match.date) || eventDate(match.startDate));
}
function browseDay(value) {
  const day = value.slice(0, 4) + "-" + value.slice(4, 6) + "-" + value.slice(6);
  const time = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(time) && isoDay(time) === day ? time : NaN;
}
async function readBrowseScoreboard(key, league, dates, ctx) {
  // Cache failures must not take down a healthy public scoreboard read.
  try {
    const cached = await caches.default.match(key);
    if (cached) return cached;
  } catch { /* the cache is optional */ }
  const signal = AbortSignal.timeout(6000);
  let response;
  try {
    const upstream = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard?dates=${dates}&limit=500`, {
      method: "GET", redirect: "manual", signal,
      headers: { Accept: "application/json", "Cache-Control": "no-cache" }, cf: { cacheTtl: -1 }
    });
    if (upstream.status !== 200 || !/^application\/json(?:\s*;|$)/i.test(upstream.headers.get("content-type") ?? "")
      || /^(?:STALE|UPDATING)$/i.test(upstream.headers.get("cf-cache-status") ?? "")
      || /(?:^|,\s*)11[01]\s/.test(upstream.headers.get("warning") ?? "")
      || Number(upstream.headers.get("content-length")) > SCHEDULE_LIMIT) {
      void upstream.body?.cancel().catch(() => {});
      response = upstream.status === 429
        ? browseReply({ error: "Schedule temporarily rate limited" }, 429, browseRetrySeconds(upstream.headers.get("retry-after")))
        : browseReply({ error: "Schedule unavailable" }, upstream.status === 504 ? 504 : 502);
    } else {
      const page = JSON.parse(await boundedText(upstream.body, SCHEDULE_LIMIT, signal));
      if (!record(page) || page.error || page.ok === false || (page.errors && (!Array.isArray(page.errors) || page.errors.length))
        || !Array.isArray(page.events) || !page.events.every(browseEvent)
        || (page.leagues !== undefined && (!Array.isArray(page.leagues) || !page.leagues.every(record))))
        response = browseReply({ error: "Invalid schedule" }, 502);
      else response = browseReply({ events: page.events,
        ...(page.leagues ? { leagues: page.leagues.map(league => ({ ...(Array.isArray(league.calendar) ? { calendar: league.calendar } : {}) })) } : {}),
        checkedAt: new Date(Date.now()).toISOString() });
    }
  } catch (error) {
    const timedOut = signal.aborted || error?.name === "TimeoutError" || error?.name === "AbortError";
    response = browseReply({ error: timedOut ? "Schedule timed out" : "Schedule unavailable" }, timedOut ? 504 : 502);
  }
  try {
    const stored = caches.default.put(key, response.clone()).catch(() => {});
    // Keep this read coalesced until its cache write completes, including non-Worker test runtimes.
    ctx?.waitUntil?.(stored);
    await stored;
  } catch { /* serve the result even if the shared cache is unavailable */ }
  return response;
}
async function browseScoreboard(request, url, ctx) {
  const match = /^\/api\/browse-scoreboard\/([^/]+\/[^/]+)\/(\d{8}(?:-\d{8})?)$/.exec(url.pathname);
  if (!match || !BROWSE_LEAGUES.has(match[1])) return serviceReply({ error: "Unknown schedule" }, 404);
  if (request.method !== "GET") return serviceReply({ error: "Method not allowed" }, 405, { Allow: "GET" });
  if (url.search) return serviceReply({ error: "Query parameters are not supported" }, 400);
  const [, league, dates] = match, parts = dates.split("-");
  const from = browseDay(parts[0]), to = browseDay(parts[1] ?? parts[0]);
  const today = Date.parse(isoDay(Date.now()) + "T00:00:00Z");
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < today - 2 * DAY || to > today + 60 * DAY
    || to < from || to - from > 59 * DAY || (parts.length === 2 && !BROWSE_RANGES.has(league)))
    return serviceReply({ error: "Outside schedule coverage" }, 422);
  const key = new Request(url.origin + url.pathname);
  let pending = browsePending.get(key.url);
  if (!pending) {
    pending = readBrowseScoreboard(key, league, dates, ctx).finally(() => { browsePending.delete(key.url); });
    browsePending.set(key.url, pending);
  }
  return (await pending).clone();
}

// Fixed read-only aggregate. Set only after the verified game deployment.
const SKIN_SHOP = null;
async function burnStats(request, ctx) {
  if (request.method !== 'GET' || new URL(request.url).search) return reply({error:'Invalid request'},400,0);
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(request).catch(()=>null);
  if (cached) return cached;
  const checkout='0x7Ab255626b971f65CFFa1778400653B48140AeF1';
  const token='0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7';
  const issues=[];
  for(const rpc of ['https://ethereum-rpc.publicnode.com','https://gateway.tenderly.co/public/mainnet','https://rpc.mevblocker.io','https://eth.llamarpc.com']){
    try{
      const signal=AbortSignal.timeout(2700);
      async function call(method,params){
        const response=await fetch(rpc,{method:'POST',redirect:'manual',signal,
          headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
        if(!response.ok)throw Error(method+"-"+response.status);
        const value=await response.json();
        if(value.error||value.id!==1||value.result==null)throw Error(method+"-"+Number(value.error?.code));
        return value.result;
      }
      const [network,block]=await Promise.all([call('eth_chainId',[]),call('eth_getBlockByNumber',['finalized',false])]);
      const at=Number(block.timestamp)*1000;
      if(network!=='0x1'||!/^0x[0-9a-f]+$/i.test(block.number)||!Number.isSafeInteger(at)||at>Date.now()+60000||at<Date.now()-3600000)throw Error("block-"+Number(block.number)+"-"+Math.round((Date.now()-at)/60000));
      async function read(to,data){
        const hex=await call('eth_call',[{to,data},block.number]);
        if(!/^0x[a-f0-9]{64}$/i.test(hex))throw Error('data-'+data.slice(0,10));
        return BigInt(hex);
      }
      const [orders,game,all]=await Promise.all([read(checkout,'0xd89135cd'),SKIN_SHOP?read(SKIN_SHOP,'0xd89135cd'):0n,
        read(token,'0x70a08231'+'dead'.padStart(64,'0'))]);
      if(orders+game>all)throw Error("inconsistent");
      const response=reply({picks:String(orders+game),network:String(all),gameActive:!!SKIN_SHOP,block:Number(block.number),at},200,60);
      if(cache)ctx.waitUntil(cache.put(request,response.clone()).catch(()=>{}));
      return response;
    }catch(e){issues.push(/^(eth_|block-|data-|inconsistent)/.test(e.message)?e.message:'rpc-'+e.name+'-'+(String(e.message).includes('redirect')?'redirect':'unavailable'));}
  }
  return reply({error:'No verified burn snapshot',issues},503,0);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/browse-scoreboard" || url.pathname.startsWith("/api/browse-scoreboard/")) return browseScoreboard(request, url, ctx);
    if (url.pathname === "/api/schedule" || url.pathname.startsWith("/api/schedule/")) return schedule(request, url);
    if (url.pathname === "/api/swarm/burns") return burnStats(request, ctx);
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
