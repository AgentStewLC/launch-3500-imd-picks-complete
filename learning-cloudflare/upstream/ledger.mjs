// Isolated, offline prospective evaluation. No wallet, customer data, trading or app imports.
import {createHash,randomBytes,createPublicKey,verify} from "node:crypto";
const VERSION="imd-picks.learning/1";
const RULE="completed-full-game-winner-including-overtime-if-applicable";
const NFL_RULE="completed-nfl-full-game-home-away-tie";
const UEFA_RULE="completed-soccer-regulation-home-away-draw";
const leagues=new Set(["NHL","NBA","NFL","MLB","UEFA"]);
const officials={NHL:["api-web.nhle.com","www.nhl.com","nhl.com"],NBA:["www.nba.com","nba.com"],NFL:["www.nfl.com","nfl.com","www.nflgsis.com"],MLB:["statsapi.mlb.com","www.mlb.com","mlb.com"]};
const digest=s=>createHash("sha256").update(s).digest("hex");
const hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const id=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/.test(v)&&!/^0x[0-9a-f]{40,}$/i.test(v);
// Match the scheduler's sport/league prefix; do not accept arbitrary slash IDs.
export const ledgerEventId=(v,league)=>id(v)||(typeof v==="string"&&v.length<=160&&({
  NHL:/^hockey\/nhl:espn:[0-9]+$/,NBA:/^basketball\/nba:espn:[0-9]+$/,NFL:/^football\/nfl:espn:[0-9]+$/,MLB:/^baseball\/mlb:espn:[0-9]+$/
}[league]?.test(v)===true));
const p=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1;
const utc=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v?Date.parse(v):NaN;
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join("|")===[...keys].sort().join("|");
const must=(c,m)=>{if(!c)throw Error(m);};
function canonical(v){
  if(Array.isArray(v))return "["+v.map(canonical).join(",")+"]";
  if(v&&typeof v==="object")return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
  return JSON.stringify(v);
}
// Official NFL gamebooks use versioned CDN paths. Restrict the additional host
// to the per-fixture PDF route; different versions of the same UUID are one source.
const nflGsisGamebookPath=/^\/[0-9]{4}\/reg\/[0-9]{1,2}\/[0-9]+\/Gamebook\.pdf$/;
const nflGamebookPath=/^\/image\/upload\/v[0-9]+\/gamecenter\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.pdf$/i;
function minuteOfficialSummary(source,league){
  try{const u=new URL(source);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.search&&((league==="NFL"&&((u.hostname==="static.www.nfl.com"&&nflGamebookPath.test(u.pathname))||(u.hostname==="www.nflgsis.com"&&nflGsisGamebookPath.test(u.pathname))))||(league==="NHL"&&u.hostname==="www.nhl.com"&&/^\/scores\/htmlreports\/[0-9]{8}\/GS[0-9]{6}\.HTM$/i.test(u.pathname)));}catch{return false;}
}
function official(source,league){
  try{const u=new URL(source);if(u.protocol!=="https:"||u.username||u.password||u.port)return false;
    if(league==="NFL"&&u.hostname==="static.www.nfl.com")return !u.search&&nflGamebookPath.test(u.pathname);
    if(league==="UEFA")return u.hostname==="www.uefa.com"&&!u.search&&/^\/(uefachampionsleague|uefaeuropaleague|uefaconferenceleague)\/match\/[0-9]+(?:--[a-z0-9-]+)?\/?$/i.test(u.pathname);
    return officials[league]?.includes(u.hostname)===true;
  }catch{return false;}
}
export function reviewedResultSourceKey(source,league){
  const u=new URL(source);
  const gamebook=league==="NFL"&&u.hostname==="static.www.nfl.com"&&nflGamebookPath.exec(u.pathname);
  return gamebook?league+":gamebook:"+gamebook[1].toLowerCase():league+":"+u.hostname.toLowerCase()+u.pathname.replace(/\/$/,"").toLowerCase();
}
function validateForecast(f){
  const ternary=f?.rules===NFL_RULE||f?.rules===UEFA_RULE;
  const keys=["league","eventId","homeId","awayId","start","freezeAt","modelVersion","rules","homeProbability","originalEvidenceSha256"];
  if(ternary)keys.push("awayProbability","tieProbability");
  if(f?.modelArtifactSha256!==undefined){must(hash(f.modelArtifactSha256),"Invalid model artifact digest");keys.push("modelArtifactSha256");}
  must(exact(f,keys),
    "Invalid forecast fields: no customer, report or wallet identifiers");
  must(leagues.has(f.league)&&ledgerEventId(f.eventId,f.league)&&id(f.homeId)&&id(f.awayId)&&f.homeId!==f.awayId&&id(f.modelVersion),"Invalid event/model identity");
  must(((f.rules===RULE&&f.league!=="UEFA")||f.rules===NFL_RULE&&f.league==="NFL"||f.rules===UEFA_RULE&&f.league==="UEFA")&&p(f.homeProbability)&&hash(f.originalEvidenceSha256),"Only original numerical full-game winner forecasts");
  if(ternary)must(p(f.awayProbability)&&p(f.tieProbability)&&Math.abs(f.homeProbability+f.awayProbability+f.tieProbability-1)<=1e-9,"Invalid three-outcome probability distribution");
  must(Number.isFinite(utc(f.start))&&Number.isFinite(utc(f.freezeAt))&&utc(f.freezeAt)<utc(f.start),"Invalid pregame cutoff");
}
export function sealForecast(f,now=Date.now()){
  validateForecast(f);
  // Cannot backfill a new commitment after the original event has started.
  must(Number.isSafeInteger(now)&&utc(f.freezeAt)<=now&&now<utc(f.start),"Cannot seal after start or before forecast exists");
  const sealedAt=new Date(now).toISOString(), salt=randomBytes(32).toString("hex");
  const payload={version:VERSION,forecast:structuredClone(f),salt,sealedAt};
  return {...payload,commitment:digest(canonical(payload))};
}
export function verifySeal(s){
  must(exact(s,["version","forecast","salt","sealedAt","commitment"])&&s.version===VERSION&&hash(s.salt)&&hash(s.commitment),"Invalid sealed record");
  validateForecast(s.forecast);
  must(utc(s.sealedAt)>=utc(s.forecast.freezeAt)&&utc(s.sealedAt)<utc(s.forecast.start),"Seal chronology invalid");
  const {commitment,...payload}=s;
  must(digest(canonical(payload))===commitment,"Commitment mismatch");
  return true;
}
// The public witness sees only this salted commitment. Never publish the salt or private forecast.
export function witnessRequest(s){verifySeal(s);return {version:VERSION,commitment:s.commitment};}
export function receiptMessage(r){
  must(exact(r,["version","commitment","witnessId","witnessedAt"])&&r.version===VERSION&&hash(r.commitment)&&id(r.witnessId)&&Number.isFinite(utc(r.witnessedAt)),"Invalid witness receipt");
  return Buffer.from(canonical(r),"utf8");
}
export function verifyReceipt(s,r,trust,now=Date.now()){
  verifySeal(s);
  must(exact(r,["version","commitment","witnessId","witnessedAt","signature"])&&r.commitment===s.commitment,"Receipt does not bind forecast");
  const {signature,...message}=r;
  must(exact(trust,["witnessId","publicKeyPem"])&&trust.witnessId===r.witnessId&&typeof trust.publicKeyPem==="string","Witness key must be pinned independently");
  const key=createPublicKey(trust.publicKeyPem);
  must(key.asymmetricKeyType==="ed25519"&&typeof signature==="string"&&/^[A-Za-z0-9+/]{86}==$/.test(signature),"Invalid witness signature format");
  const bytes=Buffer.from(signature,"base64");
  must(bytes.toString("base64")===signature&&verify(null,receiptMessage(message),key,bytes),"Witness signature invalid");
  must(utc(r.witnessedAt)>=utc(s.sealedAt)&&utc(r.witnessedAt)<utc(s.forecast.start)&&utc(r.witnessedAt)<=now,"Witness time must be before start");
  return true;
}
function validateReviewedResult(s,g,receipt,asOf){
  const keys=["league","eventId","homeId","awayId","originalStart","actualStart","scheduleUnchanged","status","finalAt","homeScore","awayScore","winnerId","source","evidenceSha256","reviewed"];
  // For official gamebooks with minute-level kickoff/duration use a conservative
  // earliest-start and latest-finish bound, not invented precise timestamps.
  const bounded=exact(g,[...keys,"timingPrecision"])&&g.timingPrecision==="minute-conservative-bounds"&&
    minuteOfficialSummary(g.source,g.league)&&utc(g.actualStart)%60000===0&&utc(g.finalAt)%60000===0;
  const regulation=exact(g,[...keys,"scoreScope"])&&g.league==="UEFA"&&g.scoreScope==="90-minutes-plus-stoppage-excluding-extra-time-and-penalties";
  must(g.league==="UEFA"?regulation:exact(g,keys)||bounded,"Invalid result fields, timing precision or score scope");
  const f=s.forecast;
  must(g.league===f.league&&g.eventId===f.eventId&&g.homeId===f.homeId&&g.awayId===f.awayId&&g.originalStart===f.start,"Official result identity mismatch");
  must(g.status==="completed"&&g.reviewed===true&&official(g.source,g.league)&&hash(g.evidenceSha256),"Official completed result evidence required");
  must(g.scheduleUnchanged===true&&Number.isFinite(utc(g.actualStart))&&utc(receipt.witnessedAt)<utc(g.actualStart)&&Number.isFinite(utc(g.finalAt))&&utc(g.finalAt)>utc(g.actualStart)&&utc(g.finalAt)<=asOf,"Moved schedule or invalid actual-start/final chronology");
  must(Number.isSafeInteger(g.homeScore)&&Number.isSafeInteger(g.awayScore)&&g.homeScore>=0&&g.awayScore>=0,"Invalid score");
  must(g.winnerId===(g.homeScore===g.awayScore?null:g.homeScore>g.awayScore?f.homeId:f.awayId),"Winner contradicts score");
}
// Score markets can use a completed tied NFL game without fabricating a winner forecast.
export function validateReviewedScoreIdentity(identity,g,deliveredAt,asOf){
  must(["NHL","NBA","NFL","MLB"].includes(identity?.league)&&utc(deliveredAt)<utc(identity.start),"Invalid score market chronology");
  validateReviewedResult({forecast:identity},g,{witnessedAt:deliveredAt},asOf);
  if(identity.league!=="NFL")must(g.homeScore!==g.awayScore,"Unresolved final score");
  return true;
}
export function gradeReviewedForecast(s,g,receipt,asOf){
  validateReviewedResult(s,g,receipt,asOf);
  must(s.forecast.rules===RULE,"Binary winner contract required");
  must(g.homeScore!==g.awayScore,"Undecided score");
  return Number(g.winnerId===s.forecast.homeId);
}
export function gradeReviewedNFLForecast(s,g,receipt,asOf){
  must(s.forecast.league==="NFL"&&s.forecast.rules==="completed-nfl-full-game-home-away-tie","NFL tie contract required");
  validateReviewedResult(s,g,receipt,asOf);
  return g.winnerId===null?"tie":g.winnerId===s.forecast.homeId?"home":"away";
}
export function gradeReviewedUEFAForecast(s,g,receipt,asOf){
  must(s.forecast.league==="UEFA"&&s.forecast.rules===UEFA_RULE,"UEFA regulation contract required");
  validateReviewedResult(s,g,receipt,asOf);
  return g.winnerId===null?"tie":g.winnerId===s.forecast.homeId?"home":"away";
}
export function aggregateForecastMetrics(rows){
  if(!rows.length)return null;
  const brier=rows.reduce((a,r)=>a+(r.p-r.y)**2,0)/rows.length;
  const logLoss=-rows.reduce((a,r)=>{const q=Math.max(1e-6,Math.min(1-1e-6,r.p));return a+Math.log(r.y?q:1-q);},0)/rows.length;
  const bins=Array.from({length:10},(_,i)=>({lower:i/10,upper:(i+1)/10,rows:rows.filter(r=>Math.min(9,Math.floor(r.p*10))===i)}))
    .map(b=>({lower:b.lower,upper:b.upper,n:b.rows.length,
      // Small cells are counted internally, but no rate is exposed.
      meanProbability:b.rows.length>=100?b.rows.reduce((a,r)=>a+r.p,0)/b.rows.length:null,
      observedRate:b.rows.length>=100?b.rows.reduce((a,r)=>a+r.y,0)/b.rows.length:null}));
  return {n:rows.length,brier,logLoss,bins};
}
// Only provided, expected cohort members count; duplicates fail closed.
// A signed receipt proves only commitment existence conditional on an independently
// trusted witness. It does not authenticate forecast origins or official outcome claims.
export function evaluateLedger(bundle,trust,now=Date.now()){
  must(exact(bundle,["mode","asOf","cohort","records"])&&["synthetic","shadow"].includes(bundle.mode)&&Number.isFinite(utc(bundle.asOf))&&utc(bundle.asOf)<=now&&Array.isArray(bundle.cohort)&&Array.isArray(bundle.records),"Invalid evaluation bundle");
  const asOf=utc(bundle.asOf), expected=new Map(), seen=new Set(), rows=[], excluded={};
  for(const e of bundle.cohort){
    must(exact(e,["league","eventId","start"])&&leagues.has(e.league)&&ledgerEventId(e.eventId,e.league)&&utc(e.start)<asOf,"Invalid expected event");
    const k=e.league+":"+e.eventId;must(!expected.has(k),"Duplicate expected event");expected.set(k,e);
  }
  for(const r of bundle.records){
    must(exact(r,["sealed","receipt","result"]),"Invalid evaluation record");
    const f=r.sealed?.forecast;
    must(leagues.has(f?.league)&&ledgerEventId(f?.eventId,f?.league),"Invalid record identity");
    const k=f.league+":"+f.eventId,e=expected.get(k);
    must(e&&!seen.has(k),"Duplicate or unexpected event");seen.add(k);
    let reason;
    try{verifySeal(r.sealed);must(f.start===e.start,"Schedule mismatch");}catch{reason="invalid-seal-or-schedule";}
    if(!reason)try{verifyReceipt(r.sealed,r.receipt,trust,asOf);}catch{reason="missing-or-invalid-independent-receipt";}
    let y;
    if(!reason&&(f.rules===NFL_RULE||f.rules===UEFA_RULE))reason="ternary-use-paired-holdout";
    if(!reason)try{y=gradeReviewedForecast(r.sealed,r.result,r.receipt,asOf);}catch{reason="missing-or-unverified-result";}
    if(reason){excluded[reason]=(excluded[reason]||0)+1;continue;}
    rows.push({league:f.league,modelVersion:f.modelVersion,p:f.homeProbability,y});
  }
  excluded["missing-record"]=expected.size-seen.size;
  // No claim of release eligibility: cohort completeness and source review need independent audit.
  return {version:VERSION,mode:bundle.mode,expected:expected.size,eligible:rows.length,coverage:expected.size?rows.length/expected.size:0,
    excluded,overall:aggregateForecastMetrics(rows),
    byLeague:Object.fromEntries([...leagues].map(l=>[l,{expected:[...expected.values()].filter(e=>e.league===l).length,metrics:aggregateForecastMetrics(rows.filter(r=>r.league===l))}])),
    byModelVersion:Object.fromEntries([...new Set(rows.map(r=>r.modelVersion))].sort().map(v=>[v,aggregateForecastMetrics(rows.filter(r=>r.modelVersion===v))])),
    cohortIndependentlyRegistered:false,sourceAuthenticityVerified:false,productionEnabled:false,realAccuracyValidated:false,status:"independent-review-required"};
}

