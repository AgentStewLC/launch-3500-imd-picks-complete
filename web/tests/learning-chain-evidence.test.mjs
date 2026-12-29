import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFinalDelivery,verifyOriginalArtifact,extractOriginalForecast,inspectDelivery,READ_ENDPOINTS,keccakHex} from "../research/learning-chain-evidence.mjs";
const hash=(x,kind="sha256")=>"0x"+(kind==="keccak-256"?keccakHex(x):createHash(kind).update(x).digest("hex"));
const txHash="0x"+"1".repeat(64),requestId="0x"+"2".repeat(64),blockHash="0x"+"3".repeat(64);
const input={txHash,requestId},bn="0x"+(27000000).toString(16),delivery="2025-12-20T22:00:00.000Z",start="2025-12-20T23:00:00.000Z";
const result={schema:"imd-picks.report/5",requestId,reports:[{schema:"imd-picks.report/5",modelVersion:"synthetic exact version",createdAt:"2025-12-20T21:50:00Z",timing:"pre-event",event:{id:"nhl:espn:game1",sport:"nhl",start,participants:[{id:"home1",name:"Home"},{id:"away1",name:"Away"}]},markets:[{id:"full-winner",kind:"winner",period:"Full game incl. OT/shootout",settlement:"Win/loss; normal completion; no push or halves",outcomes:[{id:"away-outcome",label:"Away",p:.3},{id:"home-outcome",label:"Home",p:.7}]}]}]};
const raw=Buffer.from(JSON.stringify(result));
const review={league:"NHL",eventId:"nhl:espn:game1",homeId:"home1",awayId:"away1",start,marketId:"full-winner",identityAndRulesReviewed:true};
const topic=hash("Completed(bytes32,uint8,bytes32,string,bool)","keccak-256");
const word=n=>BigInt(n).toString(16).padStart(64,"0");
function data(resultHash=hash(raw),status=0,uri="ipfs://synthetic-private-report",delivered=1){
  const b=Buffer.from(uri);return "0x"+word(status)+resultHash.slice(2)+word(128)+word(delivered)+word(b.length)+b.toString("hex").padEnd(Math.ceil(b.length/32)*64,"0");
}
function fixture(commit=hash(raw)){
 const log={address:"0xa43e6f75ee006411f79ac1c84120606c2330de82",topics:[topic,requestId],data:data(commit),removed:false,transactionHash:txHash,blockHash,blockNumber:bn};
 const receipt={status:"0x1",transactionHash:txHash,blockHash,blockNumber:bn,logs:[log]};
 const block={number:bn,hash:blockHash,timestamp:"0x"+(Date.parse(delivery)/1000).toString(16),transactions:[txHash]};
 return {receipt,block,final:{number:"0x"+(27000100).toString(16),hash:"0x"+"4".repeat(64)}};
}
function mock(change=()=>{},commit=hash(raw)){
 const calls=[];
 return {calls,fetcher:async(url,opt)=>{
  assert.ok(READ_ENDPOINTS.includes(url));assert.equal(opt.method,"POST");assert.equal(opt.credentials,"omit");assert.equal(opt.redirect,"error");
  const q=JSON.parse(opt.body);calls.push(q.method);
  const f=fixture(commit);change(f,url);
  const answer=q.method==="eth_chainId"?"0x1":q.method==="eth_getTransactionReceipt"?(assert.deepEqual(q.params,[txHash]),f.receipt):q.method==="eth_getBlockByNumber"?(q.params[0]==="finalized"?f.final:f.block):assert.fail("Unexpected RPC method");
  return new Response(JSON.stringify({jsonrpc:"2.0",id:1,result:answer}),{headers:{"content-type":"application/json"}});
 }};
}
const anchor={resultHash:hash(raw),requestId,deliveredAt:delivery};
const altered=fn=>{const j=structuredClone(result);fn(j);return Buffer.from(JSON.stringify(j));};
test("Node Keccak vector and independently derived Intake ABI topic",()=>{
 assert.equal(hash("","keccak-256"),"0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
 assert.notEqual(topic,hash("Completed(bytes32,uint8,bytes32,string,bool)","sha3-256"));
});
test("two read-only RPCs must agree on a finalized matching completion",async()=>{
 const m=mock();const a=await readFinalDelivery(input,m.fetcher);
 assert.equal(a.deliveredAt,delivery);assert.equal(a.resultHash,hash(raw));assert.equal(a.rpcQuorum,2);assert.equal(a.uri,undefined);
 assert.equal(m.calls.length,8);assert.equal(m.calls.filter(x=>x==="eth_getTransactionReceipt").length,2);
});
test("reject wrong request/contract, failed status and nonfinal receipt",async()=>{
 for(const change of [f=>f.receipt.logs[0].topics[1]="0x"+"8".repeat(64),f=>f.receipt.logs[0].address="0x"+"0".repeat(40),f=>f.receipt.status="0x0",f=>f.receipt.logs[0].data=data(hash(raw),1),f=>f.final.number="0x1",f=>f.receipt.logs[0].removed=true,f=>f.receipt.logs.push(f.receipt.logs[0])]){
  await assert.rejects(readFinalDelivery(input,mock(change).fetcher));
 }
});
test("quorum does not accept divergent canonical block time or result digest",async()=>{
 for(const change of [f=>f.block.timestamp="0x1",f=>f.receipt.logs[0].data=data("0x"+"9".repeat(64))]){
  await assert.rejects(readFinalDelivery(input,mock((f,u)=>{if(u===READ_ENDPOINTS[1])change(f);}).fetcher),/disagree/);
 }
});
test("reject missing membership, invalid ABI padding, malformed identifiers before RPC",async()=>{
 for(const change of [f=>f.block.transactions=[],f=>f.receipt.logs[0].data=f.receipt.logs[0].data.slice(0,-2)+"ff",f=>f.block.hash="0x"+"a".repeat(64)])
  await assert.rejects(readFinalDelivery(input,mock(change).fetcher));
 const m=mock();await assert.rejects(readFinalDelivery({...input,txHash:"https://bad"},m.fetcher));assert.equal(m.calls.length,0);
});
test("exact direct JSON commitment matches SHA-256 or keccak, rejects modified or sibling bytes",()=>{
 for(const kind of ["sha256","keccak-256"])assert.equal(verifyOriginalArtifact({...anchor,resultHash:hash(raw,kind)},raw).artifactSha256,hash(raw).slice(2));
 assert.throws(()=>verifyOriginalArtifact(anchor,Buffer.concat([raw,Buffer.from(" ")])));
 assert.throws(()=>verifyOriginalArtifact(anchor,raw,raw));
});
test("verified manifest must contain a unique hashed report.json; modified/report sibling rejected",()=>{
 const mk=files=>Buffer.from(JSON.stringify({files}));
 const good={path:"artifacts/report.json",hash:hash(raw,"keccak-256"),url:"https://private.invalid/report.json"};
 const b=mk([good]);
 assert.equal(verifyOriginalArtifact({...anchor,resultHash:hash(b)},b,raw).artifactKind,"verified-manifest-json");
 for(const files of [[{...good,hash:undefined}],[good,good],[{...good,path:"unrelated.json"}]]){
  const b=mk(files);assert.throws(()=>verifyOriginalArtifact({...anchor,resultHash:hash(b)},b,raw));
 }
 assert.throws(()=>verifyOriginalArtifact({...anchor,resultHash:hash(b)},b,Buffer.from("{}")));
});
test("extract exact home label from original full-game market, no score or new probability",()=>{
 const p=extractOriginalForecast(anchor,verifyOriginalArtifact(anchor,raw),review);
 assert.equal(p.homeProbability,.7);assert.equal(p.freezeAt,delivery);assert.equal(p.reportedModelVersion,"synthetic exact version");
 assert.equal(p.actualStartVerified,false);assert.equal(p.sourceAuthenticityVerified,false);assert.equal(p.productionEnabled,false);
});
test("refuse late delivery, missing review and wrong participant or market identity",()=>{
 const o=verifyOriginalArtifact(anchor,raw);
 assert.throws(()=>extractOriginalForecast({...anchor,deliveredAt:start},o,review));
 for(const r of [{...review,identityAndRulesReviewed:false},{...review,homeId:"other"},{...review,marketId:"other"},{...review,start:"2025-12-20T23:01:00.000Z"}])assert.throws(()=>extractOriginalForecast(anchor,o,r));
});
test("reject altered rule, regulation market, absent/duplicate probabilities or ambiguous event",()=>{
 for(const fn of [j=>j.reports[0].markets[0].period="Regulation (60 minutes)",j=>j.reports[0].markets[0].settlement="Unknown",j=>j.reports[0].markets[0].outcomes[0].p=.6,j=>delete j.reports[0].markets[0].outcomes[0].p,j=>j.reports.push(j.reports[0]),j=>j.reports[0].createdAt=start,j=>j.requestId="0x"+"9".repeat(64)]){
  const b=altered(fn),a={...anchor,resultHash:hash(b)};
  assert.throws(()=>extractOriginalForecast(a,verifyOriginalArtifact(a,b),review));
 }
});
test("end-to-end explicit synthetic receipt + original bytes returns only private candidate",async()=>{
 const m=mock(),e=await inspectDelivery(input,raw,undefined,review,m.fetcher);
 assert.equal(e.forecast.homeProbability,.7);assert.equal(e.productionEnabled,false);
 assert.equal(e.anchor.uri,undefined);assert.equal(e.forecast.status,"private-chain-anchored-candidate-review-required");
 assert.ok(!JSON.stringify(e).includes("synthetic-private-report"));
});
test("chain evidence can enter the existing Learning Engine grader only after a fresh proof and reviewed result",async()=>{
 const {evaluateAuthorizedChainCohort}=await import("../research/learning-chain-evidence.mjs");
 const official={league:review.league,eventId:review.eventId,homeId:review.homeId,awayId:review.awayId,originalStart:start,actualStart:"2025-12-20T23:05:00.000Z",scheduleUnchanged:true,status:"completed",finalAt:"2025-12-21T02:00:00.000Z",homeScore:3,awayScore:2,winnerId:review.homeId,source:"https://api-web.nhle.com/synthetic",evidenceSha256:"b".repeat(64),reviewed:true};
 const record={input,rawResult:raw,rawReport:undefined,review,result:official};
 const b={mode:"synthetic",asOf:"2025-12-21T03:00:00.000Z",cohort:[{league:"NHL",eventId:review.eventId,start},{league:"NHL",eventId:"game2",start}],records:[record]};
 const x=await evaluateAuthorizedChainCohort(b,mock().fetcher);
 assert.equal(x.eligible,1);assert.equal(x.coverage,.5);assert.ok(Math.abs(x.overall.brier-.09)<1e-12);assert.equal(x.productionEnabled,false);assert.equal(x.realAccuracyValidated,false);
 const y=await evaluateAuthorizedChainCohort({...b,records:[{...record,result:{...official,actualStart:"2025-12-20T21:55:00.000Z"}}]},mock().fetcher);
 assert.equal(y.eligible,0);assert.equal(y.excluded["official-result-unverified"],1);
 const z=await evaluateAuthorizedChainCohort({...b,records:[{...record,rawResult:Buffer.from("{}")}]},mock().fetcher);
 assert.equal(z.eligible,0);assert.equal(z.excluded["chain-or-original-evidence-unverified"],1);
 await assert.rejects(evaluateAuthorizedChainCohort({...b,records:[record,record]},mock().fetcher),/duplicate/);
});

test("legacy NHL/NBA full-game terms and UTC minute precision preserve original probabilities",()=>{
 for(const [league,sport,period,settlement] of [
  ["NHL","nhl","full game","OT included, SO +1, no push"],
  ["NHL","hockey","full game incl. OT/SO","win/lose; outright winner incl. OT/SO"],
  ["NHL","hockey/nhl","Full game including overtime and shootout","Higher final score wins. A shootout adds one goal to the winner."],
  ["NBA","basketball","full game incl. OT","win/lose; outright winner incl. OT"],
  ["NBA","nba","full game","OT included, no push"],
  ["NBA","basketball/nba","Full game including overtime","Higher final score wins."],
  ["NHL","NHL","full-game-including-ot-shootout","Full game incl. OT/SO; one shootout goal added to winner; no score-based push on half-goal lines; administrative voids governed by applicable book rules."],
  ["NHL","nhl","full-game","Full game including OT. A shootout adds one goal to the winning team's score and game total."],
  ["NBA","nba","full-game","Full game including all OT periods."]
 ]){
  const b=altered(j=>{const r=j.reports[0];r.event.sport=sport;r.event.start="2025-12-20T23:00Z";Object.assign(r.markets[0],{period,settlement});});
  const a={...anchor,resultHash:hash(b)};
  assert.equal(extractOriginalForecast(a,verifyOriginalArtifact(a,b),{...review,league}).homeProbability,.7);
 }
});
test("abbreviated original outcomes demand explicit identity review and exact IDs and labels",()=>{
 const b=altered(j=>{const m=j.reports[0].markets[0];m.outcomes[0].label="AWY ML";m.outcomes[1].label="HME ML";});
 const a={...anchor,resultHash:hash(b)},o=verifyOriginalArtifact(a,b);
 const mapping={homeOutcomeId:"home-outcome",awayOutcomeId:"away-outcome",homeLabel:"HME ML",awayLabel:"AWY ML"};
 assert.throws(()=>extractOriginalForecast(a,o,review));
 assert.equal(extractOriginalForecast(a,o,{...review,outcomeMapping:mapping}).homeProbability,.7);
 assert.throws(()=>extractOriginalForecast(a,o,{...review,outcomeMapping:{...mapping,homeLabel:"Home"}}));
 assert.throws(()=>extractOriginalForecast(anchor,verifyOriginalArtifact(anchor,raw),{...review,outcomeMapping:{homeOutcomeId:"away-outcome",awayOutcomeId:"home-outcome",homeLabel:"Away",awayLabel:"Home"}}));
});
test("explicit binary settlement allowed, pushes and inconsistent settlement remain rejected",()=>{
 for(const [push,win,ok] of [[0,.7,true],[.02,.7,false],[0,.5,false]]){
  const b=altered(j=>{const m=j.reports[0].markets[0];m.period="Full game";m.settlement="Full game including OT and shootout. Credit the shootout winner one goal. Win/loss on completion.";m.outcomes[1].settle={win,loss:1-win-push,push,halfWin:0,halfLoss:0};});
  const a={...anchor,resultHash:hash(b)},o=verifyOriginalArtifact(a,b);
  if(ok)assert.equal(extractOriginalForecast(a,o,review).homeProbability,.7);
  else assert.throws(()=>extractOriginalForecast(a,o,review));
 }
 const b=altered(j=>{const r=j.reports[0];r.event.sport="football/nfl";Object.assign(r.markets[0],{period:"Full game including overtime",settlement:"Higher final score wins. A final tie pushes."});});
 const a={...anchor,resultHash:hash(b)};
 assert.throws(()=>extractOriginalForecast(a,verifyOriginalArtifact(a,b),{...review,league:"NFL"}));
});

const marketAudit=async()=> (await import("../research/learning-market-audit.mjs")).evaluateAuthorizedMarketCohort;
const auditedResult=(r=review)=>({league:r.league,eventId:r.eventId,homeId:r.homeId,awayId:r.awayId,originalStart:r.start,actualStart:"2025-12-20T23:05:00.000Z",scheduleUnchanged:true,status:"completed",finalAt:"2025-12-21T02:00:00.000Z",homeScore:3,awayScore:2,winnerId:r.homeId,source:"https://www.nhl.com/synthetic/"+r.eventId,evidenceSha256:"b".repeat(64),reviewed:true});
function auditFixture(kind="total",mutate=()=>{}){
 const j=structuredClone(result),r=j.reports[0];
 const m={id:"primary",kind,period:"full game",settlement:"OT included, SO +1, no push",unit:"goals",label:"Game total",line:4.5,outcomes:[{id:"over",label:"Over",p:.65},{id:"under",label:"Under",p:.35}]};
 if(kind==="team-total"){m.line=2.5;m.label="Home total";}
 if(kind==="puck-line"){m.line=1.5;m.label="Puck line";m.outcomes=[{id:"over",label:"Away +1.5",p:.65},{id:"under",label:"Home -1.5",p:.35}];}
 if(kind==="moneyline"){r.primary={marketId:"full-winner",outcomeId:"home-outcome",tier:"forecast-only"};}
 else{r.markets.push(m);r.primary={marketId:"primary",outcomeId:"over",tier:"forecast-only"};}
 mutate(j);
 const b=Buffer.from(JSON.stringify(j)),rec={fixtureId:"public-fixture-1",review,result:auditedResult(),primaryReview:{marketId:r.primary.marketId,outcomeId:r.primary.outcomeId,identityAndRulesReviewed:true}};
 return {b,bundle:{mode:"synthetic",asOf:"2025-12-21T03:00:00.000Z",cohort:[{fixtureId:rec.fixtureId,league:review.league,eventId:review.eventId,start}],deliveries:[{input,rawResult:b,rawReport:undefined,records:[rec]}]}};
}
test("market audit grades supported original half-line primaries separately from winner",async()=>{
 const evaluate=await marketAudit();
 for(const kind of ["moneyline","total","team-total","puck-line"]){
  const {b,bundle}=auditFixture(kind),m=mock(()=>{},hash(b)),out=await evaluate(bundle,m.fetcher);
  assert.equal(out.eligible,1);assert.equal(out.primary.eligible,1);assert.equal(out.primary.byMarket[kind].correct,1);
  assert.equal(out.winner.overall.correct,1);assert.equal(out.calibration.stillNeededForPilot,99);assert.equal(out.calibration.applyEnabled,false);
  assert.equal(out.productionEnabled,false);assert.equal(out.realAccuracyValidated,false);assert.equal(m.calls.length,8);
  assert.ok(!JSON.stringify(out).includes("public-fixture-1"));assert.ok(!JSON.stringify(out).includes("synthetic exact version"));
 }
});
test("market audit refuses pushes, wrong labels, inconsistent handicap and altered primary",async()=>{
 const evaluate=await marketAudit();
 for(const [kind,mutate] of [
  ["total",j=>j.reports[0].markets[1].line=5],
  ["total",j=>j.reports[0].markets[1].settlement="regulation only"],
  ["total",j=>j.reports[0].markets[1].outcomes[1].p=.7],
  ["total",j=>j.reports[0].markets[1].outcomes[0].settle={win:.65,push:.02,loss:.33}],
  ["team-total",j=>j.reports[0].markets[1].label="Unknown total"],
  ["puck-line",j=>j.reports[0].markets[1].outcomes[1].label="Home +1.5"],
  ["puck-line",j=>j.reports[0].markets[1].line=-1.5],
  ["puck-line",j=>j.reports[0].markets[1].outcomes[1].label="Unknown -1.5"]
 ]){
  const {b,bundle}=auditFixture(kind,mutate),o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);
  assert.equal(o.eligible,1);assert.equal(o.primary.eligible,0);assert.equal(o.primary.excluded["unsupported-or-unverified-primary"],1);
 }
 const {b,bundle}=auditFixture();bundle.deliveries[0].records[0].primaryReview.outcomeId="under";
 const o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);assert.equal(o.primary.eligible,0);
});
test("one receipt per delivery, missing records counted, duplicate source and canonical fixture rejected",async()=>{
 const evaluate=await marketAudit(),{b,bundle}=auditFixture();
 const j=JSON.parse(b),r=structuredClone(j.reports[0]);r.event.id="game2";j.reports.push(r);
 const b2=Buffer.from(JSON.stringify(j)),d=bundle.deliveries[0],rec=structuredClone(d.records[0]);rec.fixtureId="public-fixture-2";rec.review.eventId="game2";rec.result=auditedResult(rec.review);d.records.push(rec);d.rawResult=b2;
 bundle.cohort.push({fixtureId:rec.fixtureId,league:review.league,eventId:"game2",start},{fixtureId:"public-fixture-3",league:review.league,eventId:"game3",start});
 const m=mock(()=>{},hash(b2)),out=await evaluate(bundle,m.fetcher);assert.equal(out.expected,3);assert.equal(out.eligible,2);assert.equal(out.primary.eligible,2);assert.equal(out.excluded["missing-record"],1);assert.equal(m.calls.length,8);
 const dup=structuredClone(bundle);dup.deliveries[0].rawResult=b2;dup.deliveries[0].records[1].result.source=dup.deliveries[0].records[0].result.source;
 await assert.rejects(evaluate(dup,m.fetcher),/Duplicate result source fixture/);
 await assert.rejects(evaluate({...bundle,cohort:[...bundle.cohort,bundle.cohort[0]]},m.fetcher),/Duplicate expected fixture/);
});
test("market audit withholds all figures on tampering, late actual start, and missing primary review",async()=>{
 const evaluate=await marketAudit(),{b,bundle}=auditFixture(),d=bundle.deliveries[0],m=()=>mock(()=>{},hash(b)).fetcher;
 d.rawResult=Buffer.from("{}");let o=await evaluate(bundle,m());assert.equal(o.eligible,0);assert.equal(o.winner.overall,null);assert.equal(o.primary.eligible,0);
 d.rawResult=b;d.records[0].result.actualStart="2025-12-20T21:59:00.000Z";o=await evaluate(bundle,m());assert.equal(o.excluded["official-result-unverified"],1);assert.equal(o.primary.eligible,0);
 d.records[0].result=auditedResult();d.records[0].primaryReview=null;o=await evaluate(bundle,m());assert.equal(o.eligible,1);assert.equal(o.primary.excluded["not-reviewed"],1);
});

test("a documented fallback replaces only one explicit null receipt, never a contradictory proof",async()=>{
 const {ARCHIVE_READ_ENDPOINT}=await import("../research/learning-chain-evidence.mjs");
 const run=(mode)=>{const calls=[];return {calls,fetcher:async(url,opt)=>{
   const q=JSON.parse(opt.body);calls.push([url,q.method]);assert.ok([...READ_ENDPOINTS,ARCHIVE_READ_ENDPOINT].includes(url));assert.equal(opt.credentials,"omit");assert.equal(opt.redirect,"error");
   const f=fixture();
   if(mode==="conflict"&&url===ARCHIVE_READ_ENDPOINT)f.block.timestamp="0x1";
   if(mode==="invalid"&&url===READ_ENDPOINTS[0])f.receipt.status="0x0";
   const absent=q.method==="eth_getTransactionReceipt"&&(url===READ_ENDPOINTS[0]&&mode!=="invalid"||mode==="both"&&url===READ_ENDPOINTS[1]);
   const answer=absent?null:q.method==="eth_chainId"?"0x1":q.method==="eth_getTransactionReceipt"?f.receipt:q.method==="eth_getBlockByNumber"?(q.params[0]==="finalized"?f.final:f.block):assert.fail("Unexpected RPC method");
   return new Response(JSON.stringify({jsonrpc:"2.0",id:1,result:answer}),{headers:{"content-type":"application/json"}});
 }};};
 const ok=run("ok"),a=await readFinalDelivery(input,ok.fetcher);
 assert.equal(a.rpcQuorum,2);assert.equal(a.rpcFallbackUsed,true);assert.equal(a.deliveredAt,delivery);
 assert.equal(ok.calls.filter(([u,m])=>u===ARCHIVE_READ_ENDPOINT&&m==="eth_getTransactionReceipt").length,1);
 for(const mode of ["both","invalid"]){const x=run(mode);await assert.rejects(readFinalDelivery(input,x.fetcher));assert.equal(x.calls.filter(([u])=>u===ARCHIVE_READ_ENDPOINT).length,0);}
 const c=run("conflict");await assert.rejects(readFinalDelivery(input,c.fetcher),/disagree/);
});

function nflAuditFixture(kind="moneyline",mutate=()=>{}){
 const j=structuredClone(result),r=j.reports[0];r.event.sport="football/nfl";r.event.id="nfl:synthetic:1";
 const settle=(win,loss,push)=>({win,loss,push,halfWin:0,halfLoss:0});
 const m=r.markets[0];Object.assign(m,{kind:"moneyline",period:"full game including overtime",settlement:"Final game including overtime; selected team wins outright; a final tie pushes.",line:null});
 m.outcomes[0].p=.29;m.outcomes[0].settle=settle(.29,.70,.01);
 m.outcomes[1].p=.70;m.outcomes[1].settle=settle(.70,.29,.01);
 r.primary={marketId:m.id,outcomeId:"home-outcome",tier:"forecast-only"};
 if(kind==="spread"){
   r.markets.push({id:"spread",kind:"spread",label:"Spread",line:3,unit:"points",period:m.period,settlement:"Final game including overtime; handicap added to selected team score; equality pushes.",outcomes:[{id:"h",label:"Home -3",p:.48,settle:settle(.48,.47,.05)},{id:"a",label:"Away +3",p:.47,settle:settle(.47,.48,.05)}]});r.primary={marketId:"spread",outcomeId:"h",tier:"forecast-only"};
 }else if(kind==="total"){
   r.markets.push({id:"total",kind:"total",label:"Total",line:41.5,unit:"points",period:m.period,settlement:"Final game including overtime; over/under combined points; equality pushes (impossible at this half-point line).",outcomes:[{id:"o",label:"Over 41.5",p:.6,settle:settle(.6,.4,0)},{id:"u",label:"Under 41.5",p:.4,settle:settle(.4,.6,0)}]});r.primary={marketId:"total",outcomeId:"o",tier:"forecast-only"};
 }
 mutate(j);
 const nr={...review,league:"NFL",eventId:r.event.id};
 const rec={fixtureId:"synthetic-nfl-1",review:nr,result:{...auditedResult(nr),source:"https://www.nfl.com/games/synthetic",homeScore:24,awayScore:21,winnerId:nr.homeId},primaryReview:{marketId:r.primary.marketId,outcomeId:r.primary.outcomeId,identityAndRulesReviewed:true}};
 const b=Buffer.from(JSON.stringify(j));
 return {b,rec,bundle:{mode:"synthetic",asOf:"2025-12-21T03:00:00.000Z",cohort:[{fixtureId:rec.fixtureId,league:nr.league,eventId:nr.eventId,start}],deliveries:[{input,rawResult:b,rawReport:undefined,records:[rec]}]}};
}
test("NFL ties are distinct from defeats and cannot contaminate binary metrics",async()=>{
 const {b,rec,bundle}=nflAuditFixture();rec.result.awayScore=24;rec.result.winnerId=null;
 const evaluate=await marketAudit(),o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);
 assert.equal(o.eligible,1);assert.equal(o.winner.overall,null);assert.equal(o.primary.overall,null);
 assert.equal(o.nfl.winner.counts.tie,1);assert.equal(o.nfl.primary.counts.push,1);assert.equal(o.nfl.primary.counts.loss,0);
 assert.ok(Math.abs(o.nfl.winner.brier-(.7**2+.29**2+.99**2))<1e-10);
 assert.equal(o.calibration.stillNeededForPilot,100);
});
test("NFL primary point spread push and half-point total win are independently graded",async()=>{
 const evaluate=await marketAudit();
 for(const kind of ["spread","total"]){
  const {b,bundle}=nflAuditFixture(kind),o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);
  assert.equal(o.nfl.winner.counts.home,1);assert.equal(o.primary.eligible,1);
  assert.equal(o.nfl.primary.counts[kind==="spread"?"push":"win"],1);
  assert.equal(o.nfl.primaryByMarket[kind==="spread"?"point-spread":"total"].n,1);
 }
});
test("NFL rejects contradictory push, missing original settlement, false tie and late kickoff",async()=>{
 const evaluate=await marketAudit();
 for(const mutate of [j=>delete j.reports[0].markets[0].outcomes[0].settle,j=>{j.reports[0].markets[0].outcomes[0].settle.push=.02;j.reports[0].markets[0].outcomes[0].settle.loss=.69;},j=>j.reports[0].markets[0].outcomes[0].settle.halfWin=.01]){
  const {b,bundle}=nflAuditFixture("moneyline",mutate),o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);
  assert.equal(o.eligible,0);assert.equal(o.nfl.winner,null);
 }
 const {b,rec,bundle}=nflAuditFixture();rec.result.winnerId=null;
 let o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);assert.equal(o.eligible,0);
 rec.result.winnerId=rec.review.homeId;rec.result.actualStart="2025-12-20T21:59:00.000Z";
 o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);assert.equal(o.eligible,0);
});
test("NFL rejects unreviewed spread labels, wrong side and impossible half-point push",async()=>{
 const evaluate=await marketAudit();
 for(const mutate of [j=>j.reports[0].markets[1].outcomes[0].label="Other -3",j=>j.reports[0].markets[1].outcomes[1].label="Away -3",j=>{const m=j.reports[0].markets[1];m.line=3.5;m.outcomes[0].label="Home -3.5";m.outcomes[1].label="Away +3.5";}]){
  const {b,bundle}=nflAuditFixture("spread",mutate),o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);
  assert.equal(o.eligible,1);assert.equal(o.primary.eligible,0);assert.equal(o.nfl.primary,null);
 }
});
test("current scheduler slash-qualified ESPN IDs are admitted only for matching leagues",async()=>{
 const {reviewedEventId}=await import("../research/learning-chain-evidence.mjs");
 assert.equal(reviewedEventId("football/nfl:espn:123","NFL"),true);
 assert.equal(reviewedEventId("football/nfl:espn:123","NHL"),false);
 assert.equal(reviewedEventId("football/../../private:espn:123","NFL"),false);
 const evaluate=await marketAudit(),{b,bundle,rec}=nflAuditFixture("moneyline",j=>j.reports[0].event.id="football/nfl:espn:123");
 const o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);assert.equal(o.nfl.winner.n,1);
});
test("original highest-ranked NFL alternative is scored separately; lower rank, duplicate rank and same market rejected",async()=>{
 const evaluate=await marketAudit();
 for(const mode of ["valid","lower","duplicate","same"]){
  const {b,bundle,rec}=nflAuditFixture("spread",j=>{
    const r=j.reports[0];
    r.alternatives=[{rank:2,marketId:"full-winner",outcomeId:"home-outcome"},{rank:3,marketId:"full-winner",outcomeId:"away-outcome"}];
    if(mode==="duplicate")r.alternatives[1].rank=2;
    if(mode==="same")r.alternatives[0]={rank:2,marketId:"spread",outcomeId:"a"};
  });
  rec.alternativeReview={marketId:mode==="same"?"spread":"full-winner",outcomeId:mode==="lower"?"away-outcome":mode==="same"?"a":"home-outcome",identityAndRulesReviewed:true};
  const o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);
  assert.equal(o.nfl.primary.counts.push,1);
  assert.equal(o.alternative.eligible,mode==="valid"?1:0);
  if(mode==="valid")assert.equal(o.nfl.alternative.counts.win,1);
  else assert.equal(o.nfl.alternative,null);
 }
});
test("binary original alternative can be scored without reviewed primary",async()=>{
 const evaluate=await marketAudit(),{b,bundle}=auditFixture("total",j=>j.reports[0].alternatives=[{rank:1,marketId:"full-winner",outcomeId:"home-outcome"}]);
 const r=bundle.deliveries[0].records[0];r.primaryReview=null;r.alternativeReview={marketId:"full-winner",outcomeId:"home-outcome",identityAndRulesReviewed:true};
 const o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);
 assert.equal(o.primary.eligible,0);assert.equal(o.alternative.overall.correct,1);assert.equal(o.nfl.alternative,null);
});
test("NFL official versioned gamebook URLs are fixture-bound, with no generic CDN admission",async()=>{
 const evaluate=await marketAudit(),{b,bundle,rec}=nflAuditFixture(),prefix="https://static.www.nfl.com/image/upload/",uuid="00000000-0000-0000-0000-000000000001";
 rec.result.source=prefix+"v123/gamecenter/"+uuid+".pdf";
 let o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);assert.equal(o.eligible,1);
 for(const source of [prefix+"v123/other/"+uuid+".pdf",prefix+"v123/gamecenter/"+uuid+".pdf?redirect=x","https://static.www.nfl.com.invalid/image/upload/v123/gamecenter/"+uuid+".pdf"]){
   rec.result.source=source;o=await evaluate(bundle,mock(()=>{},hash(b)).fetcher);assert.equal(o.eligible,0);
 }
 const {reviewedResultSourceKey}=await import("../research/learning-ledger.mjs");
 assert.equal(reviewedResultSourceKey(prefix+"v123/gamecenter/"+uuid+".pdf","NFL"),reviewedResultSourceKey(prefix+"v456/gamecenter/"+uuid+".pdf#page=2","NFL"));
});

test("score-only cohort grades original half-goal selections without a moneyline",async()=>{
 const {evaluateAuthorizedMarketCohort}=await import("../research/learning-market-audit.mjs");
 const {scoreOriginalHalfLine}=await import("../research/learning-score-only.mjs");
 const j=structuredClone(result),r=j.reports[0];
 r.event.participants=[{id:"home1",name:"Home Bears"},{id:"away1",name:"Away Cats"}];
 const settle=(win)=>({win,loss:1-win,push:0,halfWin:0,halfLoss:0});
 const m={id:"team-total",kind:"team-total",label:"Home team total",period:"Full game",unit:"goals",line:3.5,settlement:"Full game including OT and shootout. Credit the shootout winner one goal. Win/loss on completion.",outcomes:[{id:"under",label:"Home under 3.5",p:.65,settle:settle(.65)},{id:"over",label:"Home over 3.5",p:.35,settle:settle(.35)}]};
 r.markets=[m];r.primary={marketId:m.id,outcomeId:"under"};r.alternatives=[];
 const rb=Buffer.from(JSON.stringify(j)),a={...anchor,resultHash:hash(rb)},o=verifyOriginalArtifact(a,rb);
 const rv={...review,marketId:m.id},sel={marketId:m.id,outcomeId:"under",identityAndRulesReviewed:true},end="2025-12-21T03:00:00.000Z",asOf=Date.parse(end);
 const g={league:"NHL",eventId:review.eventId,homeId:review.homeId,awayId:review.awayId,originalStart:start,actualStart:start,finalAt:"2025-12-21T02:30:00.000Z",status:"completed",scheduleUnchanged:true,homeScore:2,awayScore:3,winnerId:review.awayId,reviewed:true,source:"https://www.nhl.com/game/game1",evidenceSha256:"a".repeat(64)};
 const scored=scoreOriginalHalfLine(a,o,rv,g,sel,asOf);assert.equal(scored.y,1);assert.equal(scored.p,.65);
 const b={mode:"synthetic",asOf:end,cohort:[{fixtureId:"nhl-fixture1",league:"NHL",eventId:rv.eventId,start}],deliveries:[{input,rawResult:rb,rawReport:undefined,records:[{fixtureId:"nhl-fixture1",review:rv,result:g,primaryReview:sel,alternativeReview:null,scoreOnly:true}]}]};
 const x=await evaluateAuthorizedMarketCohort(b,mock(()=>{},hash(rb)).fetcher,asOf);assert.equal(x.eligible,0);assert.equal(x.scoreOnly.primary.eligible,1);assert.equal(x.scoreOnly.primary.overall.correct,1);assert.equal(x.excluded["score-only-not-a-winner-forecast"],1);assert.equal(x.productionEnabled,false);
 for(const bad of [{...g,winnerId:rv.homeId},{...g,actualStart:delivery},{...g,scheduleUnchanged:false}])assert.throws(()=>scoreOriginalHalfLine(a,o,rv,bad,sel,asOf));
 for(const mutate of [m=>m.label="Away team total",m=>m.line=3,m=>m.outcomes[0].label="Home under 4.5",m=>m.outcomes[0].settle.push=.1,m=>m.settlement="regulation only",m=>m.outcomes[1].p=.5]){
  const bad=structuredClone(j);mutate(bad.reports[0].markets[0]);const bytes=Buffer.from(JSON.stringify(bad)),an={...a,resultHash:hash(bytes)};
  assert.throws(()=>scoreOriginalHalfLine(an,verifyOriginalArtifact(an,bytes),rv,g,sel,asOf));
 }
});
test("score-only signed handicap accepts exact opposing city prefixes and typographic minus",async()=>{
 const {scoreOriginalHalfLine}=await import("../research/learning-score-only.mjs");
 const j=structuredClone(result),r=j.reports[0];r.event.participants=[{id:"home1",name:"Home Bears"},{id:"away1",name:"Away Cats"}];
 r.markets=[{id:"spread",kind:"puck-line",label:"Puck line",period:"Full game",unit:"goals",line:1.5,settlement:"Full game including OT and shootout. Credit the shootout winner one goal. Win/loss on completion.",outcomes:[{id:"a",label:"Away +1.5",p:.7},{id:"h",label:"Home −1.5",p:.3}]}];r.primary={marketId:"spread",outcomeId:"a"};
 const b=Buffer.from(JSON.stringify(j)),a={...anchor,resultHash:hash(b)},o=verifyOriginalArtifact(a,b),rv={...review,marketId:"spread"},sel={marketId:"spread",outcomeId:"a",identityAndRulesReviewed:true};
 const g={league:"NHL",eventId:review.eventId,homeId:review.homeId,awayId:review.awayId,originalStart:start,actualStart:start,finalAt:"2025-12-21T02:30:00.000Z",status:"completed",scheduleUnchanged:true,homeScore:4,awayScore:3,winnerId:review.homeId,reviewed:true,source:"https://www.nhl.com/game/game1",evidenceSha256:"a".repeat(64)};
 assert.equal(scoreOriginalHalfLine(a,o,rv,g,sel,Date.parse("2025-12-21T03:00:00.000Z")).y,1);
 assert.throws(()=>scoreOriginalHalfLine(a,o,rv,g,{...sel,outcomeId:"h"},Date.parse("2025-12-21T03:00:00.000Z")));
});
test("NBA and tied NFL score-only totals use completed full-game scores, not winner inference",async()=>{
 const {scoreOriginalHalfLine}=await import("../research/learning-score-only.mjs");
 for(const [league,homeScore,awayScore,settlement,source] of [
  ["NBA",105,104,"Full game including OT. Win/loss on completion.","https://www.nba.com/game/synthetic"],
  ["NFL",21,21,"Full game including OT. Win/loss on completion.","https://www.nfl.com/games/synthetic"]
 ]){
  const j=structuredClone(result),r=j.reports[0],line=homeScore+awayScore-.5;
  r.event.id=league.toLowerCase()+":espn:game1";r.event.sport=league.toLowerCase();
  r.markets=[{id:"total",kind:"total",label:"Game total",period:"Full game",unit:"points",line,settlement,outcomes:[{id:"over",label:"Over",p:.6},{id:"under",label:"Under",p:.4}]},
   {id:"spread",kind:"point-spread",label:"Point spread",period:"Full game",unit:"points",line:1.5,settlement,outcomes:[{id:"home",label:"Home +1.5",p:.6},{id:"away",label:"Away -1.5",p:.4}]}];
  r.primary={marketId:"total",outcomeId:"over"};r.alternatives=[{rank:1,marketId:"spread",outcomeId:"home"}];
  const b=Buffer.from(JSON.stringify(j)),a={...anchor,resultHash:hash(b)},o=verifyOriginalArtifact(a,b),rv={...review,league,eventId:r.event.id,marketId:"total"};
  const g={league,eventId:rv.eventId,homeId:rv.homeId,awayId:rv.awayId,originalStart:start,actualStart:start,finalAt:"2025-12-21T02:30:00.000Z",status:"completed",scheduleUnchanged:true,homeScore,awayScore,winnerId:homeScore===awayScore?null:rv.homeId,reviewed:true,source,evidenceSha256:"a".repeat(64)};
  const asOf=Date.parse("2025-12-21T03:00:00.000Z");
  assert.equal(scoreOriginalHalfLine(a,o,rv,g,{...r.primary,identityAndRulesReviewed:true},asOf).y,1);
  assert.equal(scoreOriginalHalfLine(a,o,rv,g,{marketId:"spread",outcomeId:"home",identityAndRulesReviewed:true},asOf,"alternative").y,1);
  assert.throws(()=>scoreOriginalHalfLine(a,o,rv,g,{marketId:"spread",outcomeId:"away",identityAndRulesReviewed:true},asOf,"alternative"));
 }
});
