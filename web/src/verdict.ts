/**
 * V20: the final verdict of one event, built only from what the report delivered (the ranked BEST PICK #1 from
 * toppicks.ts and the Swarm's own risk sentences). The web card and the PDF both render this exact object, so the
 * online and PDF verdicts are identical. Nothing is invented: no risk sentence means the computed risk level is named.
 */
import { confNote, confText, label, oddsText, pickPct, riskWord, type EventPicks } from "./toppicks";

type Tr = (k: string, v?: Record<string, string | number>) => string;
export type FinalVerdict = { pick: string; figures: string; why?: string; risks: string[]; notes: string[] };

/** `preliminary`: research recovered before its verification stage (the recovered-report page). */
export function verdictOf(t: Tr, ev: EventPicks | undefined, o: { preliminary?: boolean } = {}): FinalVerdict | undefined {
  const b = ev?.picks[0];
  if (!ev || !b) return undefined;
  const e = ev.e;
  // The same sentence can arrive twice, once with a "Main risk:" style label: compare without the label and case.
  const key = (s: string) => s.replace(/^[^:]{1,30}:\s*/, "").replace(/[.\s]+$/, "").toLowerCase();
  const seen = new Set<string>(), said: string[] = [];
  for (const s of [...e.topics.risks, ...e.topics.against].map((x) => x.trim()).filter(Boolean)) { const k = key(s); if (!seen.has(k)) { seen.add(k); said.push(s); } if (said.length === 2) break; }
  return {
    pick: t("Best supported pick: {pick}", { pick: label(b) }),
    figures: `${t("Winning probability")}: ${pickPct(t, b)} · ${t("Odds")}: ${oddsText(t, b)} · ${confText(t, b.confidence)} · ${riskWord(t, b.risk)}`,
    why: b.why[0],
    risks: said.length ? said : [t("The report names no specific risk for this pick. Treat it as {r}.", { r: riskWord(t, b.risk) })],
    notes: [
      // V20.1: one wording online and in the PDF, consistent with the delivery status (no staking advice).
      ...(b.confidence === "LOW" ? [t("Evidence is limited. Treat this as a low-confidence forecast.")] : []),
      ...(b.statedConfidence || b.noP ? [confNote(t, b)] : []),
      ...(o.preliminary ? [t("Verification did not run.")] : []),
      t("No result is guaranteed. Check the live price before betting."),
    ],
  };
}
