import type { Game } from "./feed";
import { fold, sportFor } from "./sports";
import { featuredFight, sameFight } from "./boxingCards";
import { isResearchGame, researchTemplate, sameResearchDetails, validateResearchRequest, researchInputOf, researchEventIdentity } from "./researchRequest";
import { leadFor, recheck, recheckAgainstFeed, type LatencyStats, type PayCheck, type PayFeed } from "./engine/deadline";

// Stable identity for saved picks and historical receipts, even after the event. Never use as proof of availability.
export const canonicalFightCoupon = researchTemplate([featuredFight]);
const canonical = canonicalFightCoupon.games[0];
export const isCanonicalFight = (g: Game) => g?.key === canonical.key && sameResearchDetails(g, canonical);
const marked = (g: Game) => isResearchGame(g) || /^research\//i.test(g.key);

/** Recreate the entire event from its inputs. Check time separately, including on reload and before payment. */
export function isCanonicalResearchGame(g: Game) {
  const input = researchInputOf(g);
  if (!input || g.odds !== undefined) return false;
  try { return sameResearchDetails(g, researchTemplate([input]).games[0]); }
  catch { return false; }
}

const matchup = (label: string) => fold(label).split(/ (?:at|vs\.?|v\.?|contre) /).sort().join("|");
export function duplicatePick(a: Game, b: Game): boolean {
  if (a.key === b.key) return true;
  if (!marked(a) && !marked(b)) return false;
  if (isCanonicalFight(a) && sameFight(b) || isCanonicalFight(b) && sameFight(a)) return true;
  const one = researchInputOf(a), two = researchInputOf(b);
  if (one && two && researchEventIdentity(one) === researchEventIdentity(two)) return true;
  const sport = (g: Game) => g.research ? g.league.path.split("/")[1] : sportFor(g.league.sport)?.id;
  if (sport(a) !== sport(b) || Date.parse(a.start) !== Date.parse(b.start)) return false;
  return matchup(a.label) === matchup(b.label);
}

/** Each custom row keeps its own source, rules and identity alongside scheduled games. */
export function selectionErrors(games: Game[], now: number, stats?: LatencyStats | null): string[] {
  const research = games.filter(marked);
  if (!research.length) return [];
  for (const game of research) {
    const input = researchInputOf(game);
    if (!input || !isCanonicalResearchGame(game)) return ["The research details changed. Rebuild and review the request before paying."];
    const errors = validateResearchRequest(input, now);
    if (errors.length) return errors;
  }
  if (games.length > 14 || games.some((g,i) => games.slice(0,i).some(other => duplicatePick(g,other))))
    return ["Remove duplicate events and select at most 14 events."];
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
  // and evaluate its deadline with all picks included, preserving removals and price changes.
  const rows = new Map(checked.eligible.map(g => [g.key, g]));
  for (const { event, reason } of checked.excluded) if (reason !== "removed") rows.set(event.key, event);
  for (const game of games) if (marked(game)) rows.set(game.key, game);
  const refreshed = games.map(g => rows.get(g.key)).filter((g): g is Game => !!g);
  const all = recheck(refreshed, stats, now);
  return { ...checked, ...all, excluded: [...checked.excluded.filter(x => x.reason === "removed"), ...all.excluded],
    changed: checked.moved.length > 0 || all.eligible.length !== games.length };
}

type ReviewedJob = { body: string; slipId: string; fits: boolean };

/** The current Swarm-chooses brief has no scheduled bookmaker prices. Always re-read
 * them, but distinguish a feed refresh from a change to the customer's paid request.
 * An explicit market, imported coupon or follow-up keeps its separate review gate. */
export function choosesMarkets(games: Game[], question: string, coupon: boolean) {
  return !coupon && !question.trim() && !games.some(g => g.research &&
    (g.research.selection || g.research.line !== undefined || g.research.decimalOdds !== undefined));
}

export function sameResearchOrder(before: Game[], check: PayCheck<Game>, shown: ReviewedJob, fresh: ReviewedJob) {
  if (check.status !== "ok" || !check.moved.length || check.excluded.length || check.removed.length ||
      !shown.fits || !fresh.fits || fresh.slipId !== shown.slipId || fresh.body !== shown.body ||
      !before.length || before.length !== check.eligible.length) return false;
  return before.every((old, i) => {
    const next = check.eligible[i];
    if (marked(old) || marked(next)) return sameResearchDetails(old, next);
    return old.key === next.key && old.espnId === next.espnId && old.league.path === next.league.path &&
      old.league.id === next.league.id && old.league.name === next.league.name && old.league.sport === next.league.sport &&
      old.label === next.label && old.cardSource === next.cardSource && old.source === next.source &&
      !next.unconfirmed && !next.mlbHold && !next.mlbOnly && Date.parse(old.start) === Date.parse(next.start);
  });
}
