// Shared, read-only Pages endpoint. Only these senior competitions can reach the free provider.
const competitions = new Set(["20371", "20372", "190921"]);
const DAY = 86400000;
const isoDay = t => new Date(t).toISOString().slice(0, 10);
const reply = (body, status, seconds) => Response.json(body, { status, headers: { "Cache-Control": "public, max-age=" + seconds } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/checkout/direct-uniswap") {
      return Response.json({ available: request.method === "GET" && request.cf?.country === "CA" }, {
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
