// Synthetic data ONLY for exercising validation and aggregate scoring.
export const rules = "completed-full-game-winner-including-overtime-if-applicable";
const hash = "a".repeat(64);
export function syntheticDataset(n=120) {
  const from = Date.parse("2026-01-02T00:00:00Z");
  const rows = Array.from({length:n}, (_,i) => {
    const start = new Date(from + i*86400000 + 3600000).toISOString();
    const freezeAt = new Date(Date.parse(start)-3600000).toISOString();
    const event = { id:"synthetic:"+i, league:i%2?"NBA":"NHL", start,
      participants:[{id:"a:"+i,name:"Synthetic Team A "+i},{id:"b:"+i,name:"Synthetic Team B "+i}] };
    const outcomeId = event.participants[0].id;
    const winnerId = event.participants[i%2].id;
    const provider = (p, source, prob) => ({
      provider:p, marketId:p+"-"+i, source, rulesSource:source,
      evidenceSha256:hash, event:structuredClone(event), outcomeId, rules, identityAndRulesReviewed:true,
      p:prob, observedAt:new Date(Date.parse(freezeAt)-60000).toISOString(), preEventArchiveReviewed:true
    });
    // All estimates are artificial; the fixture is not intended to resemble a real season.
    return { event, outcomeId, rules, freezeAt,
      swarm:{p:0.55,recordedAt:freezeAt,modelVersion:"synthetic-baseline",source:"https://example.invalid/baseline",evidenceSha256:hash,preEventArchiveReviewed:true},
      kalshi:provider("kalshi","https://kalshi.com/synthetic-fixture",0.6),
      polymarket:provider("polymarket","https://polymarket.com/synthetic-fixture",0.4),
      result:{status:"completed",originalScheduleCompleted:true,officialResultReviewed:true,winnerId,finalAt:new Date(Date.parse(start)+10800000).toISOString(),source:"https://example.invalid/result",evidenceSha256:hash}
    };
  });
  return { plan:{mode:"synthetic",swarmVersion:"synthetic-baseline",registeredAt:"2026-01-01T00:00:00Z",
    holdoutFrom:"2026-01-02T00:00:00Z",asOf:new Date(from+(n+1)*86400000).toISOString()},rows };
}
