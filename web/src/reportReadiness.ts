import { winRanking } from "./forecastRanking";
import type { ReportDoc } from "./reportdoc";
import type { PicksSummary } from "./toppicks";

/** Display availability is separate from delivery and file-integrity verification. */
export function reportReadiness(summary: PicksSummary) {
  const available = summary.events.filter(({ e, status, picks, gap, noBet }) => !e.missing && !gap
    && ((status === "ok" && picks.some(p => p.rank === 1)) || (status === "nobet" && !!noBet)));
  const availableSet = new Set(available);
  const affected = summary.events.filter(event => !availableSet.has(event));
  const forecasts = available.filter(event => event.status === "ok").length;
  const ranked = winRanking(summary).filter(row => row.rank !== undefined);
  return {
    state: affected.length ? available.length ? "partial" as const : "unavailable" as const : "ready" as const,
    total: summary.events.length, readable: available.length, forecasts, affected, available, ranked,
    hasIssues: affected.length > 0,
    showRanking: ranked.length > 1,
    showCombined: forecasts > 1,
  };
}

/** Preserve the supplied original. Section excerpts are used only when the complete text is not available. */
export function originalResearchText(doc: Pick<ReportDoc, "intro" | "tail" | "events">, original?: string) {
  if (original?.trim()) return original;
  return [...new Set([doc.intro, ...doc.events.map(event => event.md), doc.tail].filter(text => text?.trim()))].join("\n\n");
}

export const REPORT_READINESS_KEYS = [
  "Report needs attention",
  "Partial report",
  "Research is readable for {n} of {m} events.",
  "Some forecasts could not be displayed. Read the available forecasts and the original research below.",
  "No forecast cards could be displayed. Read the original research below.",
  "Affected events",
  "Report reading details",
  "Original research is unavailable in this view. Use the original file downloads.",
] as const;
