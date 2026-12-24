import type { DayGap, Game } from "./feed.ts";

/** Browsing continuity only. Checkout always performs an independent fresh source read. */
export const RETAIN_SCHEDULE_MS = 15 * 60_000;
type Calendar = {
  events: Game[]; failed: string[]; unavailable: string[]; gaps: DayGap[]; pending: string[]; at: number;
  retainedAt?: Record<string, number>;
};
const EASTERN = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

function affectedDay(game: Game, day: string) {
  const instant = new Date(game.start);
  const utc = instant.toISOString().slice(0, 10).replaceAll("-", "");
  const days = [utc];
  if (/^(hockey|basketball|football|baseball)\//.test(game.league.path)) {
    const parts = EASTERN.formatToParts(instant);
    days.push(["year", "month", "day"].map(key => parts.find(part => part.type === key)!.value).join(""));
  }
  const [from, to = from] = day.split("-");
  return days.some(value => value >= from && value <= to);
}

/** Never extend a failed row's age, retain expired games, or resurrect a successful empty response. */
export function recoverSchedule<T extends Calendar>(previous: Calendar | null, next: T, now = Date.now()): T & { retainedAt: Record<string, number> } {
  const retainedAt: Record<string, number> = {};
  const events = next.events.slice();
  const keys = new Set(events.map(game => game.key));
  const unknown = new Set([...next.failed, ...next.unavailable, ...next.pending]);
  for (const game of previous?.events ?? []) {
    if (keys.has(game.key) || !Number.isFinite(Date.parse(game.start)) || Date.parse(game.start) <= now) continue;
    const readAt = previous?.retainedAt?.[game.key] ?? previous!.at;
    if (!Number.isFinite(readAt) || readAt > now + 60_000 || now - readAt > RETAIN_SCHEDULE_MS) continue;
    if (!unknown.has(game.league.name) && !next.gaps.some(gap => gap.league === game.league.name && affectedDay(game, gap.day))) continue;
    // Old price observations must not look like current quotes after a failed refresh.
    events.push({ ...game, odds: undefined });
    keys.add(game.key);
    retainedAt[game.key] = readAt;
  }
  events.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return { ...next, events, retainedAt };
}
