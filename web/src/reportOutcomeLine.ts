import type { Market, Outcome, Report } from "./engine/report";

const nameKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
const HANDICAP = /^(?:spread|handicap|puck[- ]?line|run[- ]?line|asian[- ]handicap)$/i;

/**
 * A two-way handicap may store one shared market line while both outcome labels
 * explicitly state their own, opposite signed lines. Project that recorded sign
 * only when both labels name the event's two complete, distinct participants and
 * both magnitudes equal the finite shared line. Nothing is inferred from side,
 * order or a partial team name. Undefined leaves the caller's existing line alone.
 * This never changes the delivered market, its probabilities or its observations.
 */
export function signedHandicapOutcomeLine(
  event: Pick<Report["event"], "participants">,
  market: Pick<Market, "kind" | "line" | "outcomes">,
  outcome: Pick<Outcome, "id" | "label">,
): number | undefined {
  if (!HANDICAP.test(market.kind) || typeof market.line !== "number" || !Number.isFinite(market.line) || market.line === 0
    || !Array.isArray(market.outcomes) || market.outcomes.length !== 2
    || !Array.isArray(event.participants) || event.participants.length !== 2) return undefined;
  const names = event.participants.map(p => typeof p?.name === "string" ? nameKey(p.name) : "");
  if (names.some(n => !n || /^(?:home|away|draw|tie|over|under)$/.test(n)) || new Set(names).size !== 2) return undefined;
  const ids = market.outcomes.map(o => o?.id);
  if (ids.some(id => typeof id !== "string" || !id.trim()) || new Set(ids).size !== 2) return undefined;
  const signed = market.outcomes.map(o => {
    const match = typeof o?.label === "string" ? /^(.+?)\s+([+\-\u2212]\d+(?:\.\d+)?)\s*$/.exec(o.label.trim()) : null;
    if (!match) return undefined;
    const name = nameKey(match[1]), line = Number(match[2].replace("\u2212", "-"));
    return names.includes(name) && Number.isFinite(line) && Math.abs(line) === Math.abs(market.line!) ? { name, line } : undefined;
  });
  const [a, b] = signed;
  if (!a || !b || a.name === b.name || a.line !== -b.line) return undefined;
  const index = market.outcomes.findIndex(o => o.id === outcome.id && o.label === outcome.label);
  return index < 0 ? undefined : signed[index]?.line;
}
