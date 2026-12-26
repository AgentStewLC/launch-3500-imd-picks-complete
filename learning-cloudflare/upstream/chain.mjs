// Private, one-delivery, read-only Ethereum evidence adapter. Node >=22 with existing viem dependency or native Keccak support.
// No scanning, IPFS downloads, wallets, transaction submission, or production imports.
import {createHash,getHashes} from "node:crypto";
import {gradeReviewedForecast,aggregateForecastMetrics} from "./learning-ledger.mjs";
const INTAKE="0xa43e6f75ee006411f79ac1c84120606c2330de82";
const DEPLOY_BLOCK=26164897n;
export const READ_ENDPOINTS=Object.freeze(["https://ethereum-rpc.publicnode.com","https://gateway.tenderly.co/public/mainnet"]);
// A documented public read endpoint, used only when exactly one primary returns an explicit null receipt.
export const ARCHIVE_READ_ENDPOINT="https://eth.drpc.org";
class ReceiptUnavailable extends Error{}
const RULE="completed-full-game-winner-including-overtime-if-applicable";
const MAX=2*1024*1024;
const nativeKeccak=getHashes().includes("keccak-256");
const viemKeccak=nativeKeccak?null:(await import("viem")).keccak256;
export const keccakHex=x=>nativeKeccak?createHash("keccak-256").update(x).digest("hex"):viemKeccak(Buffer.from(x)).slice(2);
const h=(x,alg="sha256")=>alg==="keccak-256"?keccakHex(x):createHash(alg).update(x).digest("hex");
const bytes32=v=>typeof v==="string"&&/^0x[a-fA-F0-9]{64}$/.test(v);
const eq=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();
const qty=v=>{if(typeof v!=="string"||!/^0x(?:0|[1-9a-fA-F][a-fA-F0-9]*)$/.test(v))throw Error("Invalid RPC quantity");return BigInt(v);};
const must=(c,m)=>{if(!c)throw Error(m);};
const decode=b=>new TextDecoder("utf-8",{fatal:true}).decode(b);
const iso=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19)?Date.parse(v):NaN;
const goodHash=v=>bytes32(v)&&!/^0x0{64}$/i.test(v);
const commitmentTopic=()=>"0x"+h("Completed(bytes32,uint8,bytes32,string,bool)","keccak-256");
const canon=v=>JSON.stringify(v);
const id=v=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(v)&&!/^0x[0-9a-f]{40,}$/i.test(v);
// Current scheduler emits sport/league:espn:<numeric event>. Accept only known paired prefixes.
export const reviewedEventId=(v,league)=>id(v)||(typeof v==="string"&&v.length<=160&&({
  NHL:/^hockey\/nhl:espn:[0-9]+$/,NBA:/^basketball\/nba:espn:[0-9]+$/,NFL:/^football\/nfl:espn:[0-9]+$/,MLB:/^baseball\/mlb:espn:[0-9]+$/
}[league]?.test(v)===true));
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join("|")===[...keys].sort().join("|");
function hashMatches(bytes,expected){
  if(typeof expected!=="string")return false;
  const x=expected.replace(/^0x/i,"").toLowerCase();
  return /^[a-f0-9]{64}$/.test(x)&&!/^0+$/.test(x)&&(h(bytes)===x||h(bytes,"keccak-256")===x);
}
function boundedBytes(b){
  must(Buffer.isBuffer(b)&&b.length>0&&b.length<=MAX,"Missing or oversized private artifact");return b;
}
function decodeCompleted(data){
  // Non-indexed ABI: uint8 status, bytes32 hash, offset to URI, bool delivered, URI length, URI bytes.
  must(typeof data==="string"&&/^0x[0-9a-fA-F]+$/.test(data)&&data.length%64===2&&data.length<=33000,"Malformed completion event data");
  const b=Buffer.from(data.slice(2),"hex");must(b.length>=160,"Truncated completion event");
  const word=n=>BigInt("0x"+b.subarray(n*32,(n+1)*32).toString("hex"));
  must(word(0)===0n&&word(2)===128n&&(word(3)===0n||word(3)===1n),"Completion status or ABI invalid");
  const length=word(4);must(length>0n&&length<=8192n,"Missing or oversized result URI");
  const n=Number(length);must(b.length===160+Math.ceil(n/32)*32&&b.subarray(160+n).every(x=>x===0),"Malformed URI padding");
  const uri=decode(b.subarray(160,160+n)),resultHash="0x"+b.subarray(32,64).toString("hex");
  must(goodHash(resultHash)&&uri.trim().length>0,"Missing result commitment");
  return {resultHash,uri}; // URI is never fetched or output by this module.
}
async function readJson(endpoint,method,params,fetcher){
  const response=await fetcher(endpoint,{method:"POST",redirect:"error",credentials:"omit",headers:{"Content-Type":"application/json",Accept:"application/json"},
    signal:AbortSignal.timeout(7000),body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
  must(response.ok&&response.headers.get("content-type")?.toLowerCase().includes("application/json")&&response.body&&!(Number(response.headers.get("content-length"))>MAX),"RPC response unavailable or invalid");
  const reader=response.body.getReader(),parts=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;must(size<=MAX,"RPC response too large");parts.push(Buffer.from(value));}}
  finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
  const j=JSON.parse(decode(Buffer.concat(parts)));
  must(j?.jsonrpc==="2.0"&&j.id===1&&!j.error,"RPC result missing or failed");
  if(method==="eth_getTransactionReceipt"&&j.result===null)throw new ReceiptUnavailable("Explicitly unavailable receipt");
  must(j.result!==null&&j.result!==undefined,"RPC result missing or failed");
  return j.result;
}
async function providerAnchor(endpoint,input,fetcher,now){
  const rpc=(m,p)=>readJson(endpoint,m,p,fetcher);
  const [chain,receipt,final]=await Promise.all([rpc("eth_chainId",[]),rpc("eth_getTransactionReceipt",[input.txHash]),rpc("eth_getBlockByNumber",["finalized",false])]);
  must(qty(chain)===1n&&receipt.status==="0x1"&&eq(receipt.transactionHash,input.txHash)&&goodHash(receipt.blockHash)&&Array.isArray(receipt.logs),"Not a successful mainnet receipt");
  const bn=qty(receipt.blockNumber);
  must(bn>=DEPLOY_BLOCK&&qty(final.number)>=bn&&goodHash(final.hash),"Delivery block is not finalized");
  const logs=receipt.logs.filter(l=>eq(l.address,INTAKE)&&Array.isArray(l.topics)&&eq(l.topics[0],commitmentTopic())&&eq(l.topics[1],input.requestId));
  must(logs.length===1,"Missing or ambiguous matching Intake completion");
  const log=logs[0];
  must(log.topics.length===2&&log.removed===false&&eq(log.transactionHash,input.txHash)&&eq(log.blockHash,receipt.blockHash)&&qty(log.blockNumber)===bn,"Inconsistent completion log");
  const completion=decodeCompleted(log.data);
  const block=await rpc("eth_getBlockByNumber",[receipt.blockNumber,false]);
  must(qty(block.number)===bn&&eq(block.hash,receipt.blockHash)&&Array.isArray(block.transactions)&&block.transactions.some(t=>eq(t,input.txHash)),"Block/receipt membership mismatch");
  // The time is a block timestamp, not the report author's claimed creation time.
  const ts=qty(block.timestamp)*1000n;
  must(ts>0n&&ts<=BigInt(now)&&ts<=BigInt(Number.MAX_SAFE_INTEGER),"Invalid delivery block time");
  return {blockNumber:String(bn),blockHash:block.hash.toLowerCase(),deliveredAt:new Date(Number(ts)).toISOString(),...completion};
}
/** Query only the explicitly provided public transaction hash, using two configured RPCs.
 * A provider quorum is not a cryptographic receipt inclusion proof or an independently run full node.
 */
export async function readFinalDelivery(input,fetcher=fetch,now=Date.now()){
  must(exact(input,["txHash","requestId"])&&goodHash(input.txHash)&&goodHash(input.requestId)&&Number.isSafeInteger(now),"One explicit transaction and request ID required");
  const primary=await Promise.allSettled(READ_ENDPOINTS.map(e=>providerAnchor(e,input,fetcher,now)));
  const answers=primary.filter(r=>r.status==="fulfilled").map(r=>r.value);
  let rpcFallbackUsed=false;
  if(answers.length!==2){
    const failures=primary.filter(r=>r.status==="rejected");
    // Never replace a disagreeing, failed, malformed or non-final proof. Null is an
    // explicit absence, not evidence against a matching receipt; two fresh valid proofs still required.
    must(answers.length===1&&failures.length===1&&failures[0].reason instanceof ReceiptUnavailable,"Two valid receipts not available");
    answers.push(await providerAnchor(ARCHIVE_READ_ENDPOINT,input,fetcher,now));
    rpcFallbackUsed=true;
  }
  must(canon(answers[0])===canon(answers[1]),"RPC providers disagree about delivery");
  const {uri:_,...anchor}=answers[0];
  return {...anchor,chainId:1,requestId:input.requestId.toLowerCase(),txHash:input.txHash.toLowerCase(),rpcQuorum:2,rpcFallbackUsed,proofType:"finalized-intake-completion-rpc-quorum"};
}

/** Byte-chain check; direct JSON or unique hashed report.json from verified manifest.
 * No arbitrary URL lookup, no access outside caller-provided local files.
 */
export function verifyOriginalArtifact(anchor,rawResult,rawReport){
  boundedBytes(rawResult);must(hashMatches(rawResult,anchor?.resultHash),"Result bytes do not match chain commitment");
  const root=JSON.parse(decode(rawResult));
  if(root?.schema==="imd-picks.report/5"&&Array.isArray(root.reports)){
    must(rawReport===undefined,"Ambiguous direct report and separate file");return {report:root,artifactSha256:h(rawResult),artifactKind:"direct-json"};
  }
  must(Array.isArray(root?.files)&&root.files.length<=32,"No supported verified report artifact");
  const list=root.files.filter(f=>typeof (f?.path??f?.name)==="string"&&/(?:^|\/)report\.json$/.test(f.path??f.name));
  must(list.length===1&&typeof list[0].hash==="string","Missing, duplicate or unhashed report.json");
  boundedBytes(rawReport);must(hashMatches(rawReport,list[0].hash),"Report artifact bytes do not match manifest");
  const report=JSON.parse(decode(rawReport));must(report?.schema==="imd-picks.report/5"&&Array.isArray(report.reports),"Unsupported original report schema");
  return {report,artifactSha256:h(rawReport),artifactKind:"verified-manifest-json"};
}
const leaguePeriod={
  NHL:new Set(["full game incl. ot/shootout","full game including overtime and shootout"]),
  NBA:new Set(["full game incl. ot","full game including overtime"]),
  NFL:new Set(["full game incl. ot","full game including overtime"]),
  MLB:new Set(["full game incl. extra innings","full game including extra innings"])
};
// Legacy Stage 3 reports use different exact phrases for equivalent contracts.
const legacyTerms={
  NHL:new Map([
    ["full game",new Set(["OT included, SO +1, no push","Full game including OT and shootout. Credit the shootout winner one goal. Win/loss on completion."])],
    ["full game incl. ot/so",new Set(["win/lose; outright winner incl. OT/SO"])],
    ["full-game-including-ot-shootout",new Set(["Full game incl. OT/SO; one shootout goal added to winner; no score-based push on half-goal lines; administrative voids governed by applicable book rules."])],
    ["full-game",new Set(["Full game including OT. A shootout adds one goal to the winning team's score and game total."])],
    ["full game including overtime and shootout",new Set(["Higher final score wins. A shootout adds one goal to the winner."])]
  ]),
  NBA:new Map([
    ["full game",new Set(["OT included, no push"])],
    ["full game incl. ot",new Set(["win/lose; outright winner incl. OT"])],
    ["full-game",new Set(["Full game including all OT periods."])],
    ["full game including overtime",new Set(["Higher final score wins."])]
  ])
};
const sportAliases={NHL:["nhl","hockey/nhl","hockey"],NBA:["nba","basketball/nba","basketball"],NFL:["nfl","football/nfl"],MLB:["mlb","baseball/mlb"]};
// Minute-precision UTC appears in older reports; only normalize the original scheduled time.
const originalStart=v=>iso(typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(v)?v.slice(0,-1)+":00Z":v);
const probability=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1;
const close=(a,b)=>Math.abs(a-b)<=.005;
function binarySettlement(o){
  if(o.settle===undefined)return true;
  const s=o.settle;
  return s&&exact(s,["win","loss","push","halfWin","halfLoss"])&&probability(s.win)&&probability(s.loss)&&s.push===0&&s.halfWin===0&&s.halfLoss===0&&close(s.win,o.p)&&close(s.win+s.loss,1);
}
// Common private identity/chronology validation for original, explicitly reviewed markets.
function reviewedMarket(anchor,original,review){
  const base=["league","eventId","homeId","awayId","start","marketId","identityAndRulesReviewed"];
  const explicit=exact(review,[...base,"outcomeMapping"]);
  must((exact(review,base)||explicit)&&leaguePeriod[review.league]&&reviewedEventId(review.eventId,review.league)&&id(review.homeId)&&id(review.awayId)&&review.homeId!==review.awayId&&id(review.marketId)&&review.identityAndRulesReviewed===true,"Reviewed exact event and market mapping required");
  const delivery=iso(anchor.deliveredAt),start=iso(review.start);
  must(Number.isFinite(delivery)&&Number.isFinite(start)&&delivery<start,"Delivery was not before scheduled start");
  const reports=original.report?.reports;
  must(Array.isArray(reports)&&reports.length<=14,"Invalid bundle");
  if(original.report.requestId!==undefined)must(eq(original.report.requestId,anchor.requestId),"Embedded request ID mismatch");
  const matching=reports.filter(r=>r?.event?.id===review.eventId);
  must(matching.length===1,"Missing or ambiguous exact event");
  const r=matching[0],e=r.event;
  must(r.schema==="imd-picks.report/5"&&r.timing==="pre-event"&&typeof r.modelVersion==="string"&&r.modelVersion.trim().length>0&&r.modelVersion.length<=160&&Number.isFinite(iso(r.createdAt))&&iso(r.createdAt)<=delivery&&typeof e.sport==="string"&&sportAliases[review.league].includes(e.sport.toLowerCase())&&originalStart(e.start)===start,"Original report chronology or identity mismatch");
  must(Array.isArray(e.participants)&&e.participants.length===2,"Ambiguous participant mapping");
  const home=e.participants.find(p=>p?.id===review.homeId),away=e.participants.find(p=>p?.id===review.awayId);
  must(home&&away&&typeof home.name==="string"&&typeof away.name==="string"&&home.name.trim()&&away.name.trim()&&home.name!==away.name,"Exact participant identities not found");
  const markets=Array.isArray(r.markets)?r.markets.filter(m=>m?.id===review.marketId):[];
  must(markets.length===1,"Missing or ambiguous market");
  const m=markets[0];
  return {r,home,away,m,explicit,start};
}
function reviewedSides(m,home,away,review,explicit){
  must(Array.isArray(m.outcomes)&&m.outcomes.length===2,"Binary original probabilities required");
  let hp=m.outcomes.find(o=>o?.label===home.name),ap=m.outcomes.find(o=>o?.label===away.name);
  if(explicit){
    const mp=review.outcomeMapping;
    must(exact(mp,["homeOutcomeId","awayOutcomeId","homeLabel","awayLabel"])&&id(mp.homeOutcomeId)&&id(mp.awayOutcomeId)&&mp.homeOutcomeId!==mp.awayOutcomeId&&typeof mp.homeLabel==="string"&&typeof mp.awayLabel==="string"&&mp.homeLabel.trim()&&mp.awayLabel.trim()&&mp.homeLabel!==mp.awayLabel,
      "Explicit reviewed outcome mapping required");
    const hMatch=m.outcomes.find(o=>o?.id===mp.homeOutcomeId&&o.label===mp.homeLabel);
    const aMatch=m.outcomes.find(o=>o?.id===mp.awayOutcomeId&&o.label===mp.awayLabel);
    must(hMatch&&aMatch&&(!hp||hp===hMatch)&&(!ap||ap===aMatch)&&hMatch.label!==away.name&&aMatch.label!==home.name,"Reviewed outcome mapping contradicts original labels");
    hp=hMatch;ap=aMatch;
  }
  must(hp&&ap&&id(hp.id)&&id(ap.id)&&hp.id!==ap.id,"Exact outcome identities not found");
  return {hp,ap};
}
function forecastIdentity(anchor,original,review,r,start){
  return {league:review.league,eventId:review.eventId,homeId:review.homeId,awayId:review.awayId,start:new Date(start).toISOString(),
    freezeAt:anchor.deliveredAt,reportedModelVersion:r.modelVersion,rules:RULE,originalEvidenceSha256:original.artifactSha256,
    evidenceKind:original.artifactKind,actualStartVerified:false,sourceAuthenticityVerified:false,productionEnabled:false,status:"private-chain-anchored-candidate-review-required"};
}

/** Separate original score-market identity. No fabricated winner probability. */
export function extractReviewedScoreMarket(anchor,original,review){
  const {r,home,away,m,start}=reviewedMarket(anchor,original,review);
  return {report:r,market:m,homeName:home.name,awayName:away.name,identity:forecastIdentity(anchor,original,review,r,start)};
}
/** Strict original full-game winner extraction, not the Best Pick if that is a different market. */
export function extractOriginalForecast(anchor,original,review){
  const {r,home,away,m,explicit,start}=reviewedMarket(anchor,original,review);
  const period=String(m.period).trim().toLowerCase();
  const accepted=(leaguePeriod[review.league].has(period)&&m.settlement==="Win/loss; normal completion; no push or halves")||legacyTerms[review.league]?.get(period)?.has(m.settlement);
  must(["winner","moneyline"].includes(m.kind)&&m.line==null&&accepted,"Market is not the supported binary full-game contract");
  const {hp,ap}=reviewedSides(m,home,away,review,explicit);
  must(hp&&ap&&id(hp.id)&&id(ap.id)&&hp.id!==ap.id&&probability(hp.p)&&probability(ap.p)&&close(hp.p+ap.p,1)&&binarySettlement(hp)&&binarySettlement(ap),"No coherent original binary probabilities");
  return {...forecastIdentity(anchor,original,review,r,start),homeProbability:hp.p};
}
const nflTieTerms=new Set(["Final game including overtime; selected team wins outright; a final tie pushes.","Higher final score wins. A final tie pushes."]);
const almostExact=(a,b)=>Math.abs(a-b)<=1e-6;
export function pushDistribution(o){
  const s=o?.settle;
  must(probability(o?.p)&&exact(s,["win","loss","push","halfWin","halfLoss"])&&probability(s.win)&&probability(s.loss)&&probability(s.push)&&s.halfWin===0&&s.halfLoss===0&&almostExact(s.win,o.p)&&almostExact(s.win+s.loss+s.push,1),"Original win/push/loss probabilities required");
  return s;
}
/** Three-outcome NFL forecasts are deliberately not admitted to the binary winner ledger. */
export function extractOriginalNFLForecast(anchor,original,review){
  const {r,home,away,m,explicit,start}=reviewedMarket(anchor,original,review);
  must(review.league==="NFL"&&["winner","moneyline"].includes(m.kind)&&m.line==null&&String(m.period).trim().toLowerCase()==="full game including overtime"&&nflTieTerms.has(m.settlement),"Unsupported NFL tie contract");
  const {hp,ap}=reviewedSides(m,home,away,review,explicit);
  const h=pushDistribution(hp),a=pushDistribution(ap);
  must(almostExact(h.push,a.push)&&almostExact(h.win,a.loss)&&almostExact(h.loss,a.win)&&almostExact(h.win+a.win+h.push,1),"Contradictory NFL outcome distribution");
  return {...forecastIdentity(anchor,original,review,r,start),rules:"completed-nfl-full-game-home-away-tie",homeProbability:h.win,awayProbability:a.win,tieProbability:h.push,homeOriginalLabel:hp.label,awayOriginalLabel:ap.label,homeOutcomeId:hp.id,awayOutcomeId:ap.id};
}
/** Real path: no candidate can be produced without a fresh quorum and verified original bytes. */
export async function inspectDelivery(input,rawResult,rawReport,review,fetcher=fetch){
  const anchor=await readFinalDelivery(input,fetcher);
  const original=verifyOriginalArtifact(anchor,rawResult,rawReport);
  return {anchor,forecast:extractOriginalForecast(anchor,original,review),productionEnabled:false};
}


// A bounded, explicit private batch. Do not accept exported candidate objects as proof:
// re-read receipts and revalidate original bytes on every evaluation, then reuse the ledger grader.
export async function evaluateAuthorizedChainCohort(bundle,fetcher=fetch,now=Date.now()){
  must(exact(bundle,["cohort","records","asOf","mode"])&&["synthetic","shadow"].includes(bundle.mode)&&Array.isArray(bundle.cohort)&&Array.isArray(bundle.records)&&bundle.cohort.length<=20&&bundle.records.length<=20&&Number.isFinite(iso(bundle.asOf))&&iso(bundle.asOf)<=now,"Invalid bounded cohort");
  const asOf=iso(bundle.asOf),expected=new Map(),seen=new Set(),scored=[],excluded={};
  for(const e of bundle.cohort){
    must(exact(e,["league","eventId","start"])&&leaguePeriod[e.league]&&reviewedEventId(e.eventId,e.league)&&iso(e.start)<asOf,"Invalid expected event");
    const k=e.league+":"+e.eventId;must(!expected.has(k),"Duplicate cohort event");expected.set(k,e);
  }
  for(const r of bundle.records){
    must(exact(r,["input","rawResult","rawReport","review","result"])&&r.review&&leaguePeriod[r.review.league]&&reviewedEventId(r.review.eventId,r.review.league),"Invalid explicit evidence record");
    const k=r.review.league+":"+r.review.eventId,e=expected.get(k);
    must(e&&!seen.has(k),"Unexpected or duplicate event");seen.add(k);
    let proof;
    try{
      must(iso(r.review.start)===iso(e.start),"Cohort start mismatch");
      proof=await inspectDelivery(r.input,r.rawResult,r.rawReport,r.review,fetcher);
      must(iso(proof.anchor.deliveredAt)<asOf,"Delivery after evaluation cutoff");
    }catch{excluded["chain-or-original-evidence-unverified"]=(excluded["chain-or-original-evidence-unverified"]||0)+1;continue;}
    let y;
    try{y=gradeReviewedForecast({forecast:proof.forecast},r.result,{witnessedAt:proof.anchor.deliveredAt},asOf);}
    catch{excluded["official-result-unverified"]=(excluded["official-result-unverified"]||0)+1;continue;}
    scored.push({p:proof.forecast.homeProbability,y,league:proof.forecast.league});
  }
  excluded["missing-record"]=expected.size-seen.size;
  return {mode:bundle.mode,expected:expected.size,eligible:scored.length,coverage:expected.size?scored.length/expected.size:0,excluded,
    overall:aggregateForecastMetrics(scored),byLeague:Object.fromEntries(Object.keys(leaguePeriod).map(l=>[l,aggregateForecastMetrics(scored.filter(r=>r.league===l))])),
    sourceAuthenticityVerified:false,cohortIndependentlyRegistered:false,realAccuracyValidated:false,productionEnabled:false,status:"independent-review-required"};
}

