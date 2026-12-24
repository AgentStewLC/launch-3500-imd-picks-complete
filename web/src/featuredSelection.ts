import type { Game } from "./feed";
import { featuredFight, sameFight } from "./boxingCards";
import { isResearchGame, researchTemplate, sameResearchDetails, validateResearchCoupon } from "./researchRequest";
import { leadFor, recheck, recheckAgainstFeed, type LatencyStats, type PayCheck, type PayFeed } from "./engine/deadline";

// Stable identity for saved picks and historical receipts, even after the event. Never use as proof of availability.
export const canonicalFightCoupon = researchTemplate([featuredFight]);
const canonical = canonicalFightCoupon.games[0];
export const isCanonicalFight = (g: Game) => g?.key === canonical.key && sameResearchDetails(g, canonical);
const marked = (g: Game) => isResearchGame(g) || /^research\//i.test(g.key);

/** An ordinary selection can include this one exact promoter listing. Custom requests stay separate. */
export function selectionErrors(games: Game[], now: number, stats?: LatencyStats | null): string[] {
  const research = games.filter(marked);
  if (!research.length) return [];
  if (research.length !== 1 || !isCanonicalFight(research[0]))
    return ["Customer-supplied events need a separate unlisted-event research request."];
  if (games.length > 14 || new Set(games.map(g => g.key)).size !== games.length
      || games.some(g => !marked(g) && sameFight(g))) return ["Remove duplicate events and select at most 14 events."];
  // Check the template against the hard cutoff. Apply measured latency once, at the combined size.
  const errors = validateResearchCoupon(canonicalFightCoupon, now);
  if (errors.length) return errors;
  return recheck(games, stats, now).eligible.length === games.length ? []
    : ["This event is past its research deadline for a selection of this size."];
}

/** Refresh scheduled rows against their real feed. Never pass a research row off as a feed fixture. */
export function recheckSelection(games: Game[], feed: PayFeed<Game> | null, stats: LatencyStats | null, now: number): PayCheck<Game> {
  const scheduled = games.filter(g => !marked(g));
  if (scheduled.length === games.length) return recheckAgainstFeed(games, feed, stats, now);
  const errors = selectionErrors(games, now, stats);
  if (errors.length) return { status: "unavailable", unavailable: errors, eligible: [], excluded: [],
    removed: [], moved: [], changed: true, lead: leadFor(games.length, stats, now) };
  const checked = recheckAgainstFeed(scheduled, scheduled.length ? feed : { events: [], failed: [] }, stats, now);
  if (checked.status !== "ok") return checked;
  // The scheduled subset can have a different latency tier. Restore every matched row
  // and evaluate its deadline with the fight included, preserving removals and price changes.
  const rows = new Map(checked.eligible.map(g => [g.key, g]));
  for (const { event, reason } of checked.excluded) if (reason !== "removed") rows.set(event.key, event);
  rows.set(canonical.key, canonical);
  const refreshed = games.map(g => rows.get(g.key)).filter((g): g is Game => !!g);
  const all = recheck(refreshed, stats, now);
  return { ...checked, ...all, excluded: [...checked.excluded.filter(x => x.reason === "removed"), ...all.excluded],
    changed: checked.moved.length > 0 || all.eligible.length !== games.length };
}
