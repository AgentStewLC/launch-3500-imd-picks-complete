import type { PicksSummary } from "./toppicks";

/**
 * A reading aid for customers, separate from both the Swarm's own order and the
 * value score. Keep the original index so two similarly named events never mix.
 */
export function winRanking(summary: PicksSummary) {
  const rows = summary.events.map(({ e, status, picks, gap, noBet }, index) => {
    const primary = status === "ok" && !e.missing && !gap && !noBet ? picks.find(p => p.rank === 1) : undefined;
    const verified = !(e.sourceKind === "research" || e.requestReview)
      || (e.requestReview?.verification === "verified" && e.requestReview.coverage === "analysed");
    const probability = verified && primary && !primary.noP && Number.isFinite(primary.p) && primary.p >= 0 && primary.p <= 1
      ? primary.p : undefined;
    return { index, probability };
  });
  rows.sort((a, b) => (b.probability ?? -1) - (a.probability ?? -1) || a.index - b.index);
  let rank = 0;
  return rows.map((row, i) => {
    if (row.probability !== rows[i - 1]?.probability) rank = i + 1;
    return { ...row, rank: row.probability === undefined ? undefined : rank };
  });
}

export function rankingLabels(lang: string) {
  return lang === "de" ? {
    title:"Tipps nach Gewinnchance", note:"Der Swarm schätzt für jeden Haupttipp die Chance auf einen vollständigen Gewinn. Die Quoten beeinflussen die Rangfolge nicht.",
    unranked:"Ohne Rang", all:"Alle Tipps zeigen", fewer:"Top 3 zeigen", view:"Tipp ansehen"
  } : lang === "fr" ? {
    title: "Pronostics par probabilité de gain",
    note: "Le Swarm estime la probabilité de gain complet de chaque choix principal. Les cotes ne déterminent pas le classement.",
    unranked: "Non classé", all: "Voir tout le classement", fewer: "Voir les trois premiers", view: "Voir le pronostic",
  } : {
    title: "Picks by win probability",
    note: "The Swarm estimates the chance of a full win for each primary pick. Odds don’t affect this ranking.",
    unranked: "Unranked", all: "Show all picks", fewer: "Show top three", view: "View pick",
  };
}
