/**
 * V16.3 revision: verified results for Worker-fed fixtures, routed by provider and canonical event id, normalised to the
 * ESPN competition shape so the existing exact-market rules in swarm.ts grade them. Original forecasts are never
 * touched. A provider without a verified result source returns "unsupported" and the market stays unverifiable (manual).
 *
 * - OpenBoxing (keyless, CORS-open): /api/{weight}/bouts/index.json, FINISHED bouts with winner BOXER A / BOXER B /
 *   DRAW / NO CONTEST. Winner markets only; scores do not exist in boxing, so line markets stay manual.
 * - TheSportsDB (free key 123, CORS-open): lookupevent.php?id=, final only when strStatus says finished and both scores
 *   are numbers.
 * - The Odds API (key on the Worker): GET <worker>/results/oddsapi/<eventId>, completed scores from /v4/sports/{key}/scores.
 * - Big Balls Data, SportStatsAPI, PandaScore: no verified result endpoint wired yet: "unsupported" (manual grading).
 */
import { ARCHIVE_URL } from "./config";

export type ProvCompetitor = { winner?: boolean; score?: string; homeAway?: string; team?: { displayName?: string }; athlete?: { displayName?: string } };
export type ProvCompetition = { id?: string; status?: { type?: { completed?: boolean; name?: string; detail?: string } }; competitors?: ProvCompetitor[] };

export const WEIGHTS = ["light-heavyweight", "super-middleweight", "super-welterweight", "super-lightweight", "super-featherweight", "super-bantamweight", "super-flyweight", "light-flyweight", "heavyweight", "bridgerweight", "cruiserweight", "middleweight", "welterweight", "lightweight", "featherweight", "bantamweight", "flyweight", "minimumweight"];
/** "WBC Cruiserweight title" -> "cruiserweight" (longest weight-class name first, so "Light Heavyweight" wins over "Heavyweight"). */
export const weightOf = (league = "") => { const l = league.toLowerCase().replace(/[\s_]+/g, "-"); return WEIGHTS.find((w) => l.includes(w)) ?? null; };

type Bout = { boutId?: number; status?: string; boxers?: { boxerA?: { name?: unknown }; boxerB?: { name?: unknown } }; result?: { winner?: string | null; methodOfVictory?: string | null; totalRounds?: number | null } };
const boxer = (n: unknown) => (typeof n === "string" ? n : n && typeof n === "object" ? `${(n as { first?: string }).first ?? ""} ${(n as { last?: string }).last ?? ""}`.trim() : "");
export function boutCompetition(b: Bout): ProvCompetition {
  const a = boxer(b.boxers?.boxerA?.name), z = boxer(b.boxers?.boxerB?.name);
  const w = b.result?.winner ?? null;
  if (b.status !== "FINISHED") return { id: String(b.boutId), status: { type: { completed: false, name: "STATUS_SCHEDULED" } }, competitors: [{ athlete: { displayName: a } }, { athlete: { displayName: z } }] };
  if (w === "NO CONTEST") return { id: String(b.boutId), status: { type: { completed: true, name: "STATUS_CANCELED", detail: "No contest" } }, competitors: [] };
  return { id: String(b.boutId), status: { type: { completed: true, name: "STATUS_FINAL", detail: [b.result?.methodOfVictory, b.result?.totalRounds ? `R${b.result.totalRounds}` : ""].filter(Boolean).join(" ") } },
    competitors: [{ athlete: { displayName: a }, winner: w === "BOXER A" }, { athlete: { displayName: z }, winner: w === "BOXER B" }] };
}
type TsdbEv = { idEvent?: string; strStatus?: string | null; strHomeTeam?: string; strAwayTeam?: string; intHomeScore?: string | null; intAwayScore?: string | null; strPostponed?: string };
export function tsdbCompetition(e: TsdbEv): ProvCompetition {
  const h = e.intHomeScore, a = e.intAwayScore;
  const fin = /finished|^ft$|^aet$|^ap$|final/i.test(e.strStatus ?? "") && h != null && a != null && /^\d+$/.test(String(h)) && /^\d+$/.test(String(a));
  if (/cancel|postpon|abandon/i.test(e.strStatus ?? "") || e.strPostponed === "yes") return { id: e.idEvent, status: { type: { completed: true, name: "STATUS_CANCELED" } }, competitors: [] };
  return { id: e.idEvent, status: { type: { completed: fin, name: fin ? "STATUS_FINAL" : "STATUS_SCHEDULED" } },
    competitors: [{ team: { displayName: e.strHomeTeam }, homeAway: "home", score: fin ? String(h) : undefined, winner: fin ? Number(h) > Number(a) : undefined }, { team: { displayName: e.strAwayTeam }, homeAway: "away", score: fin ? String(a) : undefined, winner: fin ? Number(a) > Number(h) : undefined }] };
}
type OddsScore = { completed?: boolean; home_team?: string; away_team?: string; scores?: { name?: string; score?: string }[] | null };
export function oddsCompetition(id: string, s: OddsScore): ProvCompetition | null {
  const sc = (n?: string) => s.scores?.find((x) => x.name === n)?.score;
  const h = sc(s.home_team), a = sc(s.away_team);
  const fin = s.completed === true && h != null && a != null && /^\d+(\.\d+)?$/.test(h) && /^\d+(\.\d+)?$/.test(a);
  if (!s.home_team || !s.away_team) return null;
  return { id, status: { type: { completed: fin, name: fin ? "STATUS_FINAL" : "STATUS_SCHEDULED" } },
    competitors: [{ team: { displayName: s.home_team }, homeAway: "home", score: fin ? h : undefined, winner: fin ? Number(h) > Number(a) : undefined }, { team: { displayName: s.away_team }, homeAway: "away", score: fin ? a : undefined, winner: fin ? Number(a) > Number(h) : undefined }] };
}

/** The verified competition for a Worker-fed event: null = not final / not readable yet (pending); "unsupported" = no verified source (manual). */
export async function providerCompetition(path: string, id: string, league?: string, fetcher: typeof fetch = (i, init) => fetch(i, init), base: string | null = ARCHIVE_URL): Promise<ProvCompetition | null | "unsupported"> {
  const prov = path.split("/")[0];
  try {
    if (prov === "openboxing") {
      const w = weightOf(league);
      const urls = w ? [`https://openboxing.org/api/${w}/bouts/index.json`, "https://openboxing.org/api/bouts/all/index.json"] : ["https://openboxing.org/api/bouts/all/index.json"];
      for (const u of urls) {
        const r = await fetcher(u, { signal: AbortSignal.timeout(15_000) });
        if (!r.ok) continue;
        const j = await r.json();
        if (!Array.isArray(j)) continue;
        const b = (j as Bout[]).find((x) => String(x.boutId) === String(id));
        if (b) return boutCompetition(b);
      }
      return null;
    }
    if (prov === "tsdb") {
      const r = await fetcher(`https://www.thesportsdb.com/api/v1/json/123/lookupevent.php?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) return null;
      const e = ((await r.json()) as { events?: TsdbEv[] | null }).events?.[0];
      return e && String(e.idEvent) === String(id) ? tsdbCompetition(e) : null;
    }
    if (prov === "oddsapi") {
      if (!base) return null;
      const r = await fetcher(`${base}/results/oddsapi/${encodeURIComponent(id)}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (r.status === 501) return "unsupported";
      if (!r.ok) return null;
      const s = (await r.json()) as OddsScore & { id?: string };
      return s && s.id === id ? oddsCompetition(id, s) : null;
    }
  } catch { return null; }
  return "unsupported";
}
