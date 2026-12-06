type ScoreValue = string | number | { displayValue?: string; value?: number };
type Side = {
  team?: { displayName?: string }; athlete?: { displayName?: string; fullName?: string }; roster?: { displayName?: string };
  score?: ScoreValue; linescores?: ScoreValue[]; winner?: boolean | string;
};
type Status = {
  displayClock?: string; period?: number;
  type?: { state?: string; name?: string; completed?: boolean; shortDetail?: string; detail?: string; description?: string };
};
type Contest = { id?: string; date?: string; startDate?: string; status?: Status; competitors?: Side[] };
type Feed = { events?: { date?: string; status?: Status; competitions?: Contest[]; groupings?: { competitions?: Contest[] }[] }[] };

export function hasLiveScores(path?: string) {
  return /^(?:hockey|football|basketball|baseball|soccer|mma|tennis|volleyball|cricket|rugby)\/[a-z0-9.-]+$/.test(path ?? "");
}

const hour = 3600000;
const scoreLifetime = (path?: string) => path?.startsWith("cricket/") ? 144 * hour : 36 * hour;

export function scoreWindow(path: string | undefined, start: number, now: number) {
  const opens = start - hour, ends = start + scoreLifetime(path);
  return {
    active: now >= opens && now < ends,
    next: [opens, start, ends].find(boundary => boundary > now) ?? Infinity,
  };
}

function score(value?: ScoreValue): string | undefined {
  if (value === undefined || value === null) return undefined;
  const raw = typeof value === "object" ? value.displayValue ?? value.value : value;
  if (raw === undefined || raw === null) return undefined;
  const text = String(raw).trim();
  return text.length > 0 && text.length <= 75 ? text : undefined;
}

export type ScoreRow = {
  id: string; start: number; phase: "live" | "break" | "final"; detail?: string; round?: number; clock?: string;
  sides: { name: string; score?: string; sets?: string[]; won: boolean }[];
};

export function readScores(feed: Feed, path: string, now = Date.now()): ScoreRow[] {
  if (!Array.isArray(feed?.events)) throw Error("Unreadable scoreboard");
  const fight = path.startsWith("mma/");
  const sets = /^(?:tennis|volleyball)\//.test(path);
  const rows = new Map<string, ScoreRow>();
  for (const event of feed.events) {
    const contests = [...(event.competitions ?? []), ...(event.groupings ?? []).flatMap(g => g.competitions ?? [])];
    for (const contest of contests) {
      // The status of a fight card or a tournament never establishes that an individual bout or match is live.
      const status = contest.status ?? (!fight && !sets && contests.length === 1 ? event.status : undefined);
      const state = status?.type?.state, name = status?.type?.name ?? "";
      if (!status || !contest.id || (state !== "in" && state !== "post") || /cancel|postpon|abandon/i.test(name)) continue;
      const start = Date.parse(contest.date ?? contest.startDate ?? event.date ?? "");
      const elapsed = now - start;
      // Undated scoreboard URLs can return the last card of an earlier season.
      const liveWindow = scoreLifetime(path);
      if (!Number.isFinite(start) || elapsed < -3600000 || elapsed > (state === "post" ? 86400000 : liveWindow)) continue;
      const sides = (contest.competitors ?? []).map(side => ({
        name: (side.team?.displayName ?? side.athlete?.displayName ?? side.athlete?.fullName ?? side.roster?.displayName ?? "").trim(),
        score: fight ? undefined : score(side.score),
        sets: sets ? side.linescores?.map(s => score(s) ?? "—") : undefined,
        won: state === "post" && (side.winner === true || side.winner === "true"),
      }));
      if (sides.length !== 2 || sides.some(side => !side.name)) continue;
      const published = status.type?.detail || status.type?.shortDetail || status.type?.description;
      let detail = published && !/^(?:in progress|final)$/i.test(published) ? published : undefined;
      if (!fight && !detail && state === "in" && Number.isInteger(status.period) && status.period! > 0) {
        const unit = sets ? "Set" : path.startsWith("baseball/") || path.startsWith("cricket/") ? "Inning"
          : /^(?:basketball|football)\//.test(path) ? "Q" : "P";
        detail = [unit + " " + status.period, !sets && !/^(?:baseball|cricket)\//.test(path) ? status.displayClock : undefined].filter(Boolean).join(" · ");
      }
      const round = fight && Number.isInteger(status.period) && status.period! > 0 ? status.period : undefined;
      rows.set(contest.id, {
        id: contest.id, start, phase: state === "post" ? "final" : /suspend|delay/i.test(name) ? "break" : "live",
        detail,
        round, clock: fight && round ? status.displayClock : undefined, sides,
      });
    }
  }
  return [...rows.values()].sort((a, b) => Number(a.phase === "final") - Number(b.phase === "final") || b.start - a.start);
}
