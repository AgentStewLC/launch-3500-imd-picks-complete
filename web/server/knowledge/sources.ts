/**
 * Source adapters. Each declares its permission status; nothing is labelled "permitted" that has not been verified.
 * - espn-site: ESPN's public, unauthenticated site API, which the website already reads in the browser. Its terms
 *   for third-party server-side use are NOT verified: confirm or license before production (see docs/KNOWLEDGE_ENGINE.md).
 * - the-odds-api: licensed odds feed, needs ODDS_API_KEY (paid plans for volume). Not run without a key.
 */
export type League = { sport: string; league: string; path: string };
export const LEAGUES: League[] = [
  { sport: "ufc", league: "UFC", path: "mma/ufc" },
  { sport: "nhl", league: "NHL", path: "hockey/nhl" },
  { sport: "nba", league: "NBA", path: "basketball/nba" },
  { sport: "nfl", league: "NFL", path: "football/nfl" },
  { sport: "mlb", league: "MLB", path: "baseball/mlb" },
  { sport: "football", league: "Premier League", path: "soccer/eng.1" },
  { sport: "football", league: "UEFA Champions League", path: "soccer/uefa.champions" },
  { sport: "tennis", league: "ATP", path: "tennis/atp" },
  { sport: "tennis", league: "WTA", path: "tennis/wta" },
];
export const SOURCES = [
  { id: "espn-site", name: "ESPN site API (public, unauthenticated)", url: "https://site.api.espn.com/apis/site/v2/sports/", permission: "public-terms-unverified" },
  { id: "the-odds-api", name: "The Odds API", url: "https://api.the-odds-api.com/v4/", permission: "licensed-with-key", needsKey: true },
];
export const espnScoreboardUrl = (l: League, ymd?: string) => `https://site.api.espn.com/apis/site/v2/sports/${l.path}/scoreboard${ymd ? `?dates=${ymd}` : ""}`;

type Json = Record<string, any>;
export type Parsed = {
  events: { key: string; name: string; startAt: number; status: string; venue?: string;
    sides: { key: string; name: string; short?: string; kind: string; side: string; record?: string; score?: string; winner?: boolean }[];
    odds?: Json; final: boolean }[];
};
/** ESPN scoreboard JSON -> normalized events. Team sports and individual sports (UFC cards, tennis draws) alike. */
export function parseEspn(j: Json, l: League): Parsed {
  const out: Parsed["events"] = [];
  for (const ev of j?.events ?? []) {
    const comps = ev.competitions?.length ? ev.competitions : [ev];
    for (const c of comps) {
      const sides = (c.competitors ?? []).map((x: Json, i: number) => {
        const who = x.team ?? x.athlete ?? {};
        return { key: String(who.id ?? x.id ?? `${ev.id}-${i}`), name: String(who.displayName ?? who.fullName ?? who.name ?? "?"), short: who.abbreviation ?? who.shortName,
          kind: x.team ? "team" : "athlete", side: String(x.homeAway ?? (i === 0 ? "a" : "b")), record: x.records?.[0]?.summary, score: x.score !== undefined ? String(x.score) : undefined, winner: x.winner };
      });
      if (sides.length < 2) continue;
      const st = c.status?.type ?? ev.status?.type ?? {};
      out.push({ key: String(comps.length > 1 ? `${ev.id}-${c.id}` : ev.id), name: sides.map((s: { name: string }) => s.name).join(" vs "), startAt: Date.parse(c.date ?? ev.date),
        status: String(st.name ?? "unknown"), venue: c.venue?.fullName, sides, odds: c.odds?.[0], final: !!st.completed });
    }
  }
  return { events: out.filter((e) => Number.isFinite(e.startAt)) };
}
