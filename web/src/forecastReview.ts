import { sportFor, SPORT_BRIEF } from "./sports";

export function sportKey(path?: string, label?: string) {
  if (path?.startsWith("research/")) return sportFor(path.split("/")[1])?.id ?? sportFor(label)?.id;
  const key = path?.split("/")[0];
  if (key === "football") return "american-football";
  if (key === "soccer") return "football";
  return sportFor(key)?.id ?? sportFor(label)?.id;
}

type Row = {
  g: { espnId?: string; eventId?: string; sourceKind?: string }; path?: string; sport: string; at: number; before: boolean | null;
  primary?: { result: string; probability?: number; binary?: boolean; market: string };
};
type Point = { p: number; hit: number; sport: string; family: string };
const family = (label: string) => /player|prop|scorer/i.test(label) ? "props"
  : /spread|handicap|puck line|run line/i.test(label) ? "spread"
  : /total|over|under/i.test(label) ? "totals"
  : /moneyline|match winner|1x2|to win/i.test(label) ? "winner" : "";

// Freeze the first pre-game primary per provider fixture before filtering results.
// A later, easier-to-grade repeat must never replace a pending or void first pick.
export function primarySample(rows: Row[]): Point[] {
  const seen = new Set<string>(), sample: Point[] = [];
  for (const r of [...rows].sort((a,b) => a.at - b.at)) {
    if (r.path?.startsWith("research/") || r.g.sourceKind === "research" || r.g.eventId?.includes(":research:") || /^r-[a-f0-9]{64}$/.test(r.g.espnId ?? "")) continue;
    const x = r.primary, sport = sportKey(r.path, r.sport);
    if (!x || !sport || !r.g.espnId || r.before !== true || !(r.at > 0)) continue;
    const key = sport + ":" + r.g.espnId;
    if (seen.has(key)) continue;
    seen.add(key);
    const p = x.probability;
    if (!x.binary || typeof p !== "number" || !Number.isFinite(p) || p < 0 || p > 1 || !["won","lost"].includes(x.result)) continue;
    sample.push({ sport, family: family(x.market), p, hit: Number(x.result === "won") });
  }
  return sample;
}

export function metrics(xs: Point[]) {
  const n = xs.length, mean = (f: (x: Point) => number) => xs.reduce((a,x) => a + f(x), 0) / n;
  return n ? { n, p: mean(x => x.p), hit: mean(x => x.hit), brier: mean(x => (x.p-x.hit)**2) } : undefined;
}

// Only aggregate statistics enter the brief. Never send event, wallet or customer identifiers.
export function calibrationRecord(xs: Point[]) {
  const groups = new Map<string, Point[]>();
  for (const x of xs) for (const k of [x.sport, ...(x.family ? [x.sport+"/"+x.family] : [])]) {
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(x);
  }
  return [...groups].filter(([,g]) => g.length >= 30).sort((a,b) => b[1].length-a[1].length)
    .map(([k,g]) => { const m = metrics(g)!; return k+" "+m.n+" "+Math.round(m.p*100)+"/"+Math.round(m.hit*100); }).join(";");
}

export function relevantRecord(record: string, ids: string[], max: number) {
  const entries = record.split(";").map(x => x.trim()).flatMap(x => {
    const match = /^([a-z-]+)(?:\/(winner|spread|totals|props))? (\d{1,7}) (\d{1,3})\/(\d{1,3})$/.exec(x);
    if (!match || !ids.includes(match[1]) || Number(match[3]) < 30 || Number(match[4]) > 100 || Number(match[5]) > 100) return [];
    return [{ key: match[1] + (match[2] ? "/" + match[2] : ""), row: x }];
  });
  // Conflicting aggregate rows are ambiguous, not evidence for a correction.
  const rows = entries.filter(e => entries.filter(other => other.key === e.key).length === 1).map(e => e.row);
  const header = "Primary n predicted/actual %: ";
  let result = "";
  // Use sport-wide samples before narrower market groups when space is tight.
  const marketRow = (x: string) => x.split(" ")[0].includes("/");
  for (const row of rows.sort((a,b) => Number(marketRow(a)) - Number(marketRow(b)))) {
    const next = (result ? result + "; " : header) + row;
    if (next.length <= max) result = next;
  }
  return result;
}

export function sportChecks(ids: string[], short: boolean) {
  return ids.map(id => {
    const s = sportFor(id);
    if (!s) return "";
    const factors = SPORT_BRIEF[s.id];
    return s.name + ": " + (short ? factors.split(", ").slice(0,2).join(", ") : factors);
  }).filter(Boolean).join("; ");
}
