// Select the exact original primary or highest-ranked alternative; never invent or reorder outcomes.
export function reviewedSelection(report,review,slot="primary"){
  if(slot==="primary")return report?.primary;
  if(slot!=="alternative"||!Array.isArray(report?.alternatives)||!report.alternatives.length||report.alternatives.length>32)throw Error("Missing original alternative");
  const alternatives=report.alternatives;
  if(!alternatives.every(a=>Number.isSafeInteger(a?.rank)&&a.rank>0&&typeof a.marketId==="string"&&typeof a.outcomeId==="string"))throw Error("Ambiguous alternative ranking");
  const firstRank=Math.min(...alternatives.map(a=>a.rank)),top=alternatives.filter(a=>a.rank===firstRank);
  if(top.length!==1||top[0].marketId===report.primary?.marketId)throw Error("Ambiguous or non-distinct first alternative");
  if(top[0].marketId!==review.marketId||top[0].outcomeId!==review.outcomeId)throw Error("Review does not match first alternative");
  return top[0];
}
