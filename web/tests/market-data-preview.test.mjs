import test from "node:test";
import assert from "node:assert/strict";
import { compareHistorical, metadataUrl, readMetadata, PILOT } from "../research/market-data-preview.mjs";
import { syntheticDataset } from "../research/market-data-fixtures.mjs";

const response = payload => new Response(JSON.stringify(payload),{headers:{"content-type":"application/json"}});
test("only exact public GET metadata addresses are constructed",()=>{
  assert.equal(metadataUrl("kalshi","KXTEST-TEAM"),"https://external-api-read.kalshi.com/trade-api/v2/markets/KXTEST-TEAM");
  assert.equal(metadataUrl("polymarket","synthetic-event"),"https://gamma-api.polymarket.com/events/slug/synthetic-event");
  for(const [p,id] of [["kalshi","../orders"],["polymarket","event?key=x"],["other","id"],["kalshi","https://other.com"],["polymarket","x/y"],["kalshi","A%2FB"]])
    assert.throws(()=>metadataUrl(p,id),/Invalid/);
});
test("Kalshi metadata preserves identity and rules, excludes current price and result",async()=>{
  let called=0;
  const result=await readMetadata("kalshi","KXTEST-TEAM",async(url,opts)=>{
    called++; assert.equal(url,metadataUrl("kalshi","KXTEST-TEAM")); assert.equal(opts.method,"GET");
    assert.equal(opts.redirect,"error"); assert.equal(opts.credentials,"omit"); assert.deepEqual(opts.headers,{Accept:"application/json"});
    return response({market:{ticker:"KXTEST-TEAM",event_ticker:"KXTEST",title:"Synthetic game",rules_primary:"Synthetic rules",yes_sub_title:"A",no_sub_title:"B",last_price_dollars:"0.91",result:"yes"}});
  });
  assert.equal(called,1);assert.equal(result.status,"identity-review-required");
  assert.deepEqual(result.markets[0].outcomes,["A","B"]);assert.equal(result.markets[0].rules,"Synthetic rules");
  assert.match(result.rawSha256,/^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(result),/last_price|0\.91|"result"/);
});
test("Polymarket event metadata reads JSON outcomes and projects only identifiable markets",async()=>{
  const result=await readMetadata("polymarket","synthetic-event",async()=>response({id:"123",slug:"synthetic-event",title:"A vs B",markets:[
    {id:"321",question:"A vs B",description:"Synthetic rules",outcomes:'["A","B"]',sportsMarketType:"moneyline",outcomePrices:'["0.7","0.3"]'},
    {id:"322",question:"No rules"}
  ]}));
  assert.equal(result.markets.length,1);assert.deepEqual(result.markets[0].outcomes,["A","B"]);
  assert.equal(result.markets[0].eventId,"123");assert.doesNotMatch(JSON.stringify(result),/outcomePrices|0\.7/);
});
test("mismatched identities, missing rules, rate limits and malformed body fail closed",async()=>{
  for(const fn of [
    async()=>response({market:{ticker:"WRONG",title:"X",event_ticker:"E",rules_primary:"R"}}),
    async()=>response({market:{ticker:"TEST",title:"X",event_ticker:"E"}}),
    async()=>new Response("Rate limited",{status:429}),
    async()=>new Response("not json",{headers:{"content-type":"application/json"}}),
    async()=>new Response("<html>blocked</html>",{headers:{"content-type":"text/html"}}),
    async()=>new Response("{}",{headers:{"content-type":"application/json","content-length":"2097153"}})
  ]) await assert.rejects(readMetadata("kalshi","TEST",fn));
});
test("streamed bodies cannot exceed the byte limit even without content length",async()=>{
  const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(2*1024*1024+1));c.close();}});
  await assert.rejects(readMetadata("kalshi","TEST",async()=>new Response(stream,{headers:{"content-type":"application/json"}})),/too large/);
});
test("empty historical dataset never generates scores or enables production",()=>{
  const d=syntheticDataset(0);d.plan.mode="historical";
  const x=compareHistorical(d);assert.equal(x.paired,0);assert.equal(x.pairedScores.swarm,null);
  assert.equal(x.preliminaryStatus,"insufficient-evidence");assert.equal(x.productionEnabled,false);
});
test("synthetic paired comparison uses the same events and exact metrics, never promotes",()=>{
  const x=compareHistorical(syntheticDataset(120));
  assert.equal(x.paired,120);assert.equal(x.coverage,1);
  assert.equal(x.pairedScores.candidate.n,120);
  assert.ok(Math.abs(x.pairedScores.swarm.brier-0.2525)<1e-12);
  assert.ok(Math.abs(x.pairedScores.kalshi.brier-0.26)<1e-12);
  assert.ok(Math.abs(x.pairedScores.candidate.brier-0.250625)<1e-12);
  assert.equal(x.byLeague.NHL.paired,60);assert.equal(x.byLeague.NBA.paired,60);
  assert.equal(x.gates.historicalOnly,false);assert.equal(x.productionEnabled,false);
  assert.equal(x.preliminaryStatus,"insufficient-evidence");
});
test("identity, outcome direction and period are exact, including names and date",()=>{
  const d=syntheticDataset(7);
  d.rows[0].kalshi.event.start="2026-01-03T01:00:00.000Z";
  d.rows[1].kalshi.event.league="NFL";
  d.rows[2].polymarket.event.participants[0].name="Wrong Team";
  d.rows[3].kalshi.outcomeId=d.rows[3].event.participants[1].id;
  d.rows[4].polymarket.rules="regulation-only";
  d.rows[5].kalshi.identityAndRulesReviewed=false;
  d.rows[6].kalshi.event.id="other";
  const x=compareHistorical(d);assert.equal(x.paired,0);assert.equal(x.baselineEligible,7);
  assert.equal(x.excluded["kalshi:identity-or-rules"],5);assert.equal(x.excluded["polymarket:identity-or-rules"],2);
});
test("post-freeze, stale, untimed or unreviewed archive data is rejected",()=>{
  const d=syntheticDataset(5);
  d.rows[0].kalshi.observedAt=d.rows[0].event.start;
  d.rows[1].kalshi.observedAt=new Date(Date.parse(d.rows[1].freezeAt)-PILOT.maxAgeMs-1000).toISOString();
  d.rows[2].polymarket.observedAt="not a timestamp";
  d.rows[3].polymarket.preEventArchiveReviewed=false;
  d.rows[4].kalshi.observedAt="2026-02-30T00:00:00Z";
  const x=compareHistorical(d);
  assert.equal(x.paired,0);assert.equal(x.excluded["kalshi:time-or-archive"],3);assert.equal(x.excluded["polymarket:time-or-archive"],2);
});
test("unknown, invalid and wrong source data do not produce market scores",()=>{
  const d=syntheticDataset(5);
  delete d.rows[0].kalshi;
  d.rows[1].kalshi.p="0.5";d.rows[2].polymarket.p=1.01;
  d.rows[3].kalshi.source="https://kalshi.com.attacker.invalid/path";
  d.rows[4].polymarket.evidenceSha256="unverified";
  const x=compareHistorical(d);assert.equal(x.paired,0);assert.equal(x.excluded["kalshi:missing"],1);
  assert.equal(x.excluded["kalshi:probability"],1);assert.equal(x.excluded["polymarket:probability"],1);
  assert.equal(x.excluded["kalshi:provenance"],1);assert.equal(x.excluded["polymarket:provenance"],1);
});
test("voids, altered kickoff, missing review, and wrong model cannot enter calibration",()=>{
  const d=syntheticDataset(6);
  d.rows[0].result.status="cancelled";
  d.rows[1].result.originalScheduleCompleted=false;
  d.rows[2].result.officialResultReviewed=false;
  d.rows[3].swarm.modelVersion="new";
  d.rows[4].swarm.recordedAt=d.rows[4].event.start;
  d.rows[5].swarm.preEventArchiveReviewed=false;
  const x=compareHistorical(d);assert.equal(x.baselineEligible,0);assert.equal(x.paired,0);
  assert.equal(x.excluded["baseline:unverified-completed-result"],3);
  assert.equal(x.excluded["baseline:unverified-baseline"],2);assert.equal(x.excluded["baseline:chronology"],1);
});
test("duplicate canonical events and reused provider market identifiers invalidate the dataset",()=>{
  const d=syntheticDataset(2);d.rows[1].event.id=d.rows[0].event.id;
  assert.throws(()=>compareHistorical(d),/Duplicate canonical/);
  const e=syntheticDataset(2);e.rows[1].kalshi.marketId=e.rows[0].kalshi.marketId;
  assert.throws(()=>compareHistorical(e),/Provider market reused/);
});
test("low coverage, small sample and late registration are visible, never auto-enable",()=>{
  const d=syntheticDataset(120);d.plan.mode="historical";d.plan.registeredAt="2026-03-01T00:00:00Z";
  d.rows.slice(0,30).forEach(r=>delete r.polymarket);
  const x=compareHistorical(d);assert.equal(x.paired,90);assert.equal(x.coverage,0.75);
  assert.equal(x.gates.sample,false);assert.equal(x.gates.coverage,false);assert.equal(x.gates.preregisteredBeforeHoldout,false);
  assert.equal(x.productionEnabled,false);
});
test("a mechanically favorable candidate still needs independent review",()=>{
  const d=syntheticDataset(120);
  // Construct artificial complementary biases; deliberately label as synthetic.
  for(const [i,r] of d.rows.entries()){
    const y=r.result.winnerId===r.outcomeId;
    const truthSide=q=>y?q:1-q;
    r.swarm.p=truthSide(i%2?0.5:0.95);
    r.kalshi.p=truthSide(i%2?0.95:0.5);
    r.polymarket.p=truthSide(i%2?0.95:0.5);
  }
  const x=compareHistorical(d);
  assert.equal(x.gates.candidateBeatsAllBrier,true);
  assert.equal(x.gates.candidateBeatsAllLogLoss,true);
  assert.equal(x.preliminaryStatus,"insufficient-evidence");
  assert.equal(x.productionEnabled,false);
});

test("Polymarket price-history references cannot enter historical scoring",()=>{
  const d=syntheticDataset(3);d.plan.mode="historical";
  d.rows[0].polymarket.source="https://data-api.polymarket.com/v2/prices-history?token_id=1";
  d.rows[1].polymarket.source="https://clob.polymarket.com/prices-history?market=1";
  d.rows[2].polymarket.source="https://data-api.polymarket.com/v2/prices%2Dhistory?token_id=1";
  const r=compareHistorical(d);assert.equal(r.paired,0);assert.equal(r.excluded["polymarket:quarantined-price-history"],3);
});
