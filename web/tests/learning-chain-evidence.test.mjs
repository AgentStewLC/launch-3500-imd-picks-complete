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
  ["NBA","basketball/nba","Full game including overtime","Higher final score wins."]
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
