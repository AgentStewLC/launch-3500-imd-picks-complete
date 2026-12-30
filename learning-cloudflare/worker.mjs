// IMD PICKS private Cloudflare Free Worker. No production binding nor paid calls.
// Derived from PR #61, commit 666de944da25f45f2e98c41ea9ea241efeba1f37.
const ForecastRules=(()=>{
const RULE="completed-full-game-winner-including-overtime-if-applicable";
const must=(c,m)=>{if(!c)throw Error(m);};
const eq=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();
const iso=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19)?Date.parse(v):NaN;
const id=v=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(v)&&!/^0x[0-9a-f]{40,}$/i.test(v);
// Current scheduler emits sport/league:espn:<numeric event>. Accept only known paired prefixes.
const reviewedEventId=(v,league)=>id(v)||(typeof v==="string"&&v.length<=160&&({
  NHL:/^hockey\/nhl:espn:[0-9]+$/,NBA:/^basketball\/nba:espn:[0-9]+$/,NFL:/^football\/nfl:espn:[0-9]+$/,MLB:/^baseball\/mlb:espn:[0-9]+$/
}[league]?.test(v)===true));
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join("|")===[...keys].sort().join("|");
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
function extractReviewedScoreMarket(anchor,original,review){
  const {r,home,away,m,start}=reviewedMarket(anchor,original,review);
  return {report:r,market:m,homeName:home.name,awayName:away.name,identity:forecastIdentity(anchor,original,review,r,start)};
}
/** Strict original full-game winner extraction, not the Best Pick if that is a different market. */
function extractOriginalForecast(anchor,original,review){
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
function pushDistribution(o){
  const s=o?.settle;
  must(probability(o?.p)&&exact(s,["win","loss","push","halfWin","halfLoss"])&&probability(s.win)&&probability(s.loss)&&probability(s.push)&&s.halfWin===0&&s.halfLoss===0&&almostExact(s.win,o.p)&&almostExact(s.win+s.loss+s.push,1),"Original win/push/loss probabilities required");
  return s;
}
/** Three-outcome NFL forecasts are deliberately not admitted to the binary winner ledger. */
function extractOriginalNFLForecast(anchor,original,review){
  const {r,home,away,m,explicit,start}=reviewedMarket(anchor,original,review);
  must(review.league==="NFL"&&["winner","moneyline"].includes(m.kind)&&m.line==null&&String(m.period).trim().toLowerCase()==="full game including overtime"&&nflTieTerms.has(m.settlement),"Unsupported NFL tie contract");
  const {hp,ap}=reviewedSides(m,home,away,review,explicit);
  const h=pushDistribution(hp),a=pushDistribution(ap);
  must(almostExact(h.push,a.push)&&almostExact(h.win,a.loss)&&almostExact(h.loss,a.win)&&almostExact(h.win+a.win+h.push,1),"Contradictory NFL outcome distribution");
  return {...forecastIdentity(anchor,original,review,r,start),rules:"completed-nfl-full-game-home-away-tie",homeProbability:h.win,awayProbability:a.win,tieProbability:h.push,homeOriginalLabel:hp.label,awayOriginalLabel:ap.label,homeOutcomeId:hp.id,awayOutcomeId:ap.id};
}

return {extractOriginalForecast,extractOriginalNFLForecast,extractReviewedScoreMarket,pushDistribution};
})();
const ResultRules=(()=>{
const VERSION="imd-picks.learning/1";
const RULE="completed-full-game-winner-including-overtime-if-applicable";
const NFL_RULE="completed-nfl-full-game-home-away-tie";
const UEFA_RULE="completed-soccer-regulation-home-away-draw";
const leagues=new Set(["NHL","NBA","NFL","MLB","UEFA"]);
const officials={NHL:["api-web.nhle.com","www.nhl.com","nhl.com"],NBA:["www.nba.com","nba.com"],NFL:["www.nfl.com","nfl.com","www.nflgsis.com"],MLB:["statsapi.mlb.com","www.mlb.com","mlb.com"]};

const hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const id=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/.test(v)&&!/^0x[0-9a-f]{40,}$/i.test(v);
// Match the scheduler's sport/league prefix; do not accept arbitrary slash IDs.
const ledgerEventId=(v,league)=>id(v)||(typeof v==="string"&&v.length<=160&&({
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
function reviewedResultSourceKey(source,league){
  const u=new URL(source);
  const gamebook=league==="NFL"&&u.hostname==="static.www.nfl.com"&&nflGamebookPath.exec(u.pathname);
  return gamebook?league+":gamebook:"+gamebook[1].toLowerCase():league+":"+u.hostname.toLowerCase()+u.pathname.replace(/\/$/,"").toLowerCase();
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
function validateReviewedScoreIdentity(identity,g,deliveredAt,asOf){
  must(["NHL","NBA","NFL","MLB"].includes(identity?.league)&&utc(deliveredAt)<utc(identity.start),"Invalid score market chronology");
  validateReviewedResult({forecast:identity},g,{witnessedAt:deliveredAt},asOf);
  if(identity.league!=="NFL")must(g.homeScore!==g.awayScore,"Unresolved final score");
  return true;
}
function gradeReviewedForecast(s,g,receipt,asOf){
  validateReviewedResult(s,g,receipt,asOf);
  must(s.forecast.rules===RULE,"Binary winner contract required");
  must(g.homeScore!==g.awayScore,"Undecided score");
  return Number(g.winnerId===s.forecast.homeId);
}
function gradeReviewedNFLForecast(s,g,receipt,asOf){
  must(s.forecast.league==="NFL"&&s.forecast.rules==="completed-nfl-full-game-home-away-tie","NFL tie contract required");
  validateReviewedResult(s,g,receipt,asOf);
  return g.winnerId===null?"tie":g.winnerId===s.forecast.homeId?"home":"away";
}
function gradeReviewedUEFAForecast(s,g,receipt,asOf){
  must(s.forecast.league==="UEFA"&&s.forecast.rules===UEFA_RULE,"UEFA regulation contract required");
  validateReviewedResult(s,g,receipt,asOf);
  return g.winnerId===null?"tie":g.winnerId===s.forecast.homeId?"home":"away";
}

return {gradeReviewedForecast,gradeReviewedNFLForecast,reviewedResultSourceKey};
})();
// Offline descriptive research only; no live forecasts, artifact or production fitting.
// Fit one fixed-grid temperature to strictly earlier outcomes, separately by league/contract.
const grids=Object.freeze([1,1.25,1.5,2,3,4]);
const calibrationLeagues=Object.freeze(["NHL","NBA","MLB","NFL","UEFA"]);
const classCount=l=>["NFL","UEFA"].includes(l)?3:2;
const must=(c,m)=>{if(!c)throw Error(m);};
const utc=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x?Date.parse(x):NaN;
const avg=x=>x.reduce((a,b)=>a+b,0)/x.length;
const EPS=1e-6;
function softened(p,t){
  if(t===1)return p.slice();
  const q=p.map(x=>Math.pow(x,1/t)),sum=q.reduce((a,b)=>a+b,0);
  return q.map(x=>x/sum);
}
function scores(rows,t){
  const losses=rows.map(r=>{
    const q=t===null?r.p.map(()=>1/r.p.length):softened(r.p,t);
    return {brier:q.reduce((sum,v,i)=>sum+(v-Number(i===r.y))**2,0)/2,log:-Math.log(Math.max(EPS,Math.min(1-EPS,q[r.y])))};
  });
  return {n:rows.length,brier:avg(losses.map(x=>x.brier)),logLoss:avg(losses.map(x=>x.log))};
}
// Input is private, already reviewed by the calling historical evaluator. This
// pure function does not authenticate input or turn retrospective results into holdout evidence.
function exploratoryCalibration(rows){
  must(Array.isArray(rows)&&rows.length<=5000,"Invalid bounded calibration rows");
  const seen=new Set();
  for(const r of rows){
    must(r&&Object.keys(r).sort().join("|")==="eventId|finalAt|freezeAt|league|p|start|y"&&calibrationLeagues.includes(r.league)&&typeof r.eventId==="string"&&r.eventId.length>0&&r.eventId.length<=160&&Array.isArray(r.p)&&r.p.length===classCount(r.league)&&r.p.every(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1)&&Math.abs(r.p.reduce((a,b)=>a+b,0)-1)<=1e-6&&Number.isInteger(r.y)&&r.y>=0&&r.y<r.p.length&&utc(r.freezeAt)<utc(r.start)&&utc(r.start)<utc(r.finalAt),"Invalid calibration row");
    const key=r.league+":"+r.eventId;must(!seen.has(key),"Duplicate calibration fixture");seen.add(key);
  }
  const groups=Object.fromEntries(calibrationLeagues.map(league=>{
    const group=rows.filter(r=>r.league===league),days=[...new Set(group.map(r=>r.start.slice(0,10)))].sort();
    const base={eligible:group.length,days:days.length,fitEnabled:false,applyEnabled:false,productionEnabled:false,realAccuracyValidated:false};
    if(days.length<2)return [league,{...base,status:"insufficient-separated-days"}];
    // Freeze this split rule before examining results. No shuffling, overlapping
    // UTC scheduled days, or using outcomes after the earliest validation forecast.
    const split=days[Math.max(1,Math.floor(days.length*.6))],test=group.filter(r=>r.start.slice(0,10)>=split);
    const cutoff=Math.min(...test.map(r=>utc(r.freezeAt)));
    const earlier=group.filter(r=>r.start.slice(0,10)<split);
    const train=earlier.filter(r=>utc(r.finalAt)<cutoff);
    const counts={train:train.length,test:test.length,excludedLateTraining:earlier.length-train.length};
    if(train.length<6||test.length<4)return [league,{...base,...counts,status:"insufficient-exploratory-sample"}];
    // Choose using training Brier only, with fixed regularization toward identity.
    // Ties select the smaller temperature; no test score affects model selection.
    const trained=grids.map(t=>({t,objective:scores(train,t).brier+.005*Math.log(t)**2})).sort((a,b)=>a.objective-b.objective||a.t-b.t)[0];
    const baseline=scores(test,1),candidate=scores(test,trained.t),neutral=scores(test,null);
    return [league,{...base,...counts,status:"retrospective-exploration-only",retrospectiveFitPerformed:true,temperature:trained.t,baseline,candidate,neutral,
      brierDelta:candidate.brier-baseline.brier,logLossDelta:candidate.logLoss-baseline.logLoss,
      independentHoldout:false,modelArtifactExported:false}];
  }));
  return {version:"imd-picks.exploratory-calibration/1",groups,realAccuracyValidated:false,productionEnabled:false,fitEnabled:false,applyEnabled:false,status:"descriptive-only",independentProspectiveHoldoutRequired:true};
}


// The only persistent binding is the separate private D1. No HTTP API.
const INTAKE="0xa43e6f75ee006411f79ac1c84120606c2330de82";
const TOPIC="0xd4ad2d2ef4e8ea9995103f34e322dbefb2534f3a52984a308f7db8e257b76fa1";
const RPCS=["https://cloudflare-eth.com","https://gateway.tenderly.co/public/mainnet"];
const H=/^0x[0-9a-f]{64}$/i;
const MAX_OFFICIAL=262144, MAX_RPC=196608, MAX_BYTES=98304;
const guard=(ok)=>{if(!ok)throw new Error("evidence-withheld")};
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const sha=async b=>hex(await crypto.subtle.digest("SHA-256",b));
// Keccak-256 (Ethereum legacy padding, not SHA3-256); restricted to small
// commitments to keep the Free 10 ms CPU budget conservative.
const ROT=[0,1,62,28,27,36,44,6,55,20,3,10,43,25,39,41,45,15,21,8,18,2,61,56,14];
const RC=[0x1n,0x8082n,0x800000000000808an,0x8000000080008000n,0x808bn,0x80000001n,0x8000000080008081n,0x8000000000008009n,0x8an,0x88n,0x80008009n,0x8000000an,0x8000808bn,0x800000000000008bn,0x8000000000008089n,0x8000000000008003n,0x8000000000008002n,0x8000000000000080n,0x800an,0x800000008000000an,0x8000000080008081n,0x8000000000008080n,0x80000001n,0x8000000080008008n];
const ROT_WORD=ROT.map(r=>r%32);
const ROT_SWAP=ROT.map(r=>r>=32);
const PI=ROT.map((_,i)=>2*(Math.floor(i/5)+5*((2*(i%5)+3*Math.floor(i/5))%5)));
const RC_LO=RC.map(r=>Number(r&0xffffffffn)),RC_HI=RC.map(r=>Number(r>>32n));
function keccak256(input){
  guard(input instanceof Uint8Array&&input.length<=4096);
  const rate=136,state=new Uint32Array(50),c=new Uint32Array(10),b=new Uint32Array(50);
  const padded=new Uint8Array((Math.floor(input.length/rate)+1)*rate);
  padded.set(input);padded[input.length]=1;padded[padded.length-1]|=128;
  const view=new DataView(padded.buffer);
  for(let off=0;off<padded.length;off+=rate){
    for(let i=0;i<34;i++)state[i]^=view.getUint32(off+i*4,true);
    for(let round=0;round<24;round++){
      for(let x=0;x<10;x++)c[x]=state[x]^state[x+10]^state[x+20]^state[x+30]^state[x+40];
      for(let x=0;x<10;x+=2){
        const prev=(x+8)%10,next=(x+2)%10;
        const lo=c[prev]^((c[next]<<1)|(c[next+1]>>>31));
        const hi=c[prev+1]^((c[next+1]<<1)|(c[next]>>>31));
        for(let y=x;y<50;y+=10){state[y]^=lo;state[y+1]^=hi}
      }
      for(let i=0;i<25;i++){
        const shift=ROT_WORD[i],dst=PI[i],lo=state[2*i+Number(ROT_SWAP[i])],hi=state[2*i+Number(!ROT_SWAP[i])];
        b[dst]=shift===0?lo:(lo<<shift)|(hi>>>(32-shift));
        b[dst+1]=shift===0?hi:(hi<<shift)|(lo>>>(32-shift));
      }
      for(let y=0;y<50;y+=10)for(let x=0;x<10;x++)state[y+x]=b[y+x]^((~b[y+(x+2)%10])&b[y+(x+4)%10]);
      state[0]^=RC_LO[round];state[1]^=RC_HI[round];
    }
  }
  const out=new Uint8Array(32),v=new DataView(out.buffer);
  for(let i=0;i<8;i++)v.setUint32(i*4,state[i],true);
  return hex(out);
}
async function commitmentMatches(bytes,expected){
  if(typeof expected!=="string")return false;
  const hash=expected.replace(/^0x/i,"").toLowerCase();
  if(!/^[0-9a-f]{64}$/.test(hash)||/^0+$/.test(hash))return false;
  if(await sha(bytes)===hash)return true;
  return bytes.length<=4096&&keccak256(bytes)===hash;
}
const goodHash=x=>typeof x==="string"&&H.test(x)&&!/^0x0{64}$/i.test(x);
const equal=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();
const quantity=x=>{guard(typeof x==="string"&&/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(x));return BigInt(x)};
const readJson=b=>JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(b));
const rawBytes=b=>{guard(b instanceof ArrayBuffer||ArrayBuffer.isView(b)||Array.isArray(b));return Array.isArray(b)?Uint8Array.from(b):new Uint8Array(b.buffer??b,b.byteOffset??0,b.byteLength)};
async function limited(response,max){
  guard(response.ok&&response.body&&!(Number(response.headers.get("content-length"))>max));
  const parts=[];let size=0;const reader=response.body.getReader();
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;guard(size<=max);parts.push(value)}}
  finally{void reader.cancel().catch(()=>{});reader.releaseLock()}
  const result=new Uint8Array(size);let off=0;for(const p of parts){result.set(p,off);off+=p.length}return result;
}
function decodeCompletion(data){
  guard(typeof data==="string"&&/^0x[0-9a-f]+$/i.test(data)&&data.length%64===2&&data.length<=33000);
  const raw=data.slice(2),word=i=>BigInt("0x"+raw.slice(i*64,(i+1)*64));
  guard(raw.length>=320&&word(0)===0n&&word(2)===128n&&(word(3)===0n||word(3)===1n));
  const len=Number(word(4));guard(Number.isSafeInteger(len)&&len>0&&len<=8192&&raw.length===320+Math.ceil(len/32)*64&&/^0*$/.test(raw.slice(320+len*2)));
  const bytes=Uint8Array.from(raw.slice(320,320+2*len).match(/../g),x=>parseInt(x,16));
  const uri=new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(bytes);
  const resultHash="0x"+raw.slice(64,128).toLowerCase();guard(goodHash(resultHash)&&uri.trim().length>0);
  return {resultHash,uri};
}
async function anchorFor(endpoint,input,fetcher,now){
  const rpc=async(method,params)=>{
    const r=await fetcher(endpoint,{method:"POST",redirect:"error",credentials:"omit",headers:{"Content-Type":"application/json",Accept:"application/json"},signal:AbortSignal.timeout(7000),body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
    guard(r.headers.get("content-type")?.toLowerCase().includes("application/json"));
    const j=readJson(await limited(r,MAX_RPC));guard(j.jsonrpc==="2.0"&&j.id===1&&!j.error&&j.result!=null);return j.result;
  };
  const [chain,receipt,finalized]=await Promise.all([rpc("eth_chainId",[]),rpc("eth_getTransactionReceipt",[input.tx]),rpc("eth_getBlockByNumber",["finalized",false])]);
  guard(quantity(chain)===1n&&receipt.status==="0x1"&&equal(receipt.transactionHash,input.tx)&&goodHash(receipt.blockHash)&&Array.isArray(receipt.logs));
  const block=quantity(receipt.blockNumber);guard(block>=26164897n&&block===BigInt(input.block)&&quantity(finalized.number)>=block&&goodHash(finalized.hash));
  const logs=receipt.logs.filter(l=>equal(l.address,INTAKE)&&Array.isArray(l.topics)&&equal(l.topics[0],TOPIC)&&equal(l.topics[1],input.request_id));
  guard(logs.length===1);const l=logs[0];guard(l.topics.length===2&&l.removed===false&&equal(l.transactionHash,input.tx)&&equal(l.blockHash,receipt.blockHash)&&quantity(l.blockNumber)===block);
  const completion=decodeCompletion(l.data);guard(equal(completion.resultHash,input.result_hash));
  const b=await rpc("eth_getBlockByNumber",[receipt.blockNumber,false]);
  guard(quantity(b.number)===block&&equal(b.hash,receipt.blockHash)&&Array.isArray(b.transactions)&&b.transactions.some(t=>equal(t,input.tx)));
  const ts=quantity(b.timestamp)*1000n;guard(ts>0n&&ts<=BigInt(now)&&ts<=BigInt(Number.MAX_SAFE_INTEGER));
  return {blockNumber:String(block),blockHash:b.hash.toLowerCase(),deliveredAt:new Date(Number(ts)).toISOString(),...completion};
}
async function verifiedAnchor(input,fetcher,now){
  guard(goodHash(input.request_id)&&goodHash(input.tx)&&goodHash(input.result_hash)&&Number.isSafeInteger(input.block));
  // Exactly two configured read-only providers. No fallback on unavailable or disagreement.
  const [a,b]=await Promise.all(RPCS.map(r=>anchorFor(r,input,fetcher,now)));guard(JSON.stringify(a)===JSON.stringify(b));
  const {uri:_,...anchor}=a;return {...anchor,chainId:1,requestId:input.request_id.toLowerCase(),txHash:input.tx.toLowerCase(),rpcQuorum:2,proofType:"finalized-intake-completion-rpc-quorum"};
}
async function originalArtifact(anchor,result,report){
  // SHA-256 and bounded Keccak commitments only; archive hash_ok alone is
  // never accepted. No manifest URL downloads.
  guard(result.length>0&&result.length<=16384&&await commitmentMatches(result,anchor.resultHash));
  const root=readJson(result);let original,kind,digest;
  if(root?.schema==="imd-picks.report/5"&&Array.isArray(root.reports)){
    guard(!report);original=root;kind="direct-json";digest=await sha(result);
  }else{
    guard(Array.isArray(root?.files)&&root.files.length<=32);
    const list=root.files.filter(f=>typeof(f?.path??f?.name)==="string"&&/(?:^|\/)report\.json$/.test(f.path??f.name));
    guard(list.length===1&&typeof list[0].hash==="string"&&report&&report.length<=MAX_BYTES);
    digest=await sha(report);guard(await commitmentMatches(report,list[0].hash));
    original=readJson(report);kind="verified-manifest-json";
    guard(original?.schema==="imd-picks.report/5"&&Array.isArray(original.reports));
  }
  guard(original.reports.length>0&&original.reports.length<=14);
  return {report:original,artifactSha256:digest,artifactKind:kind};
}
async function parts(db,input){
  const list=(await db.prepare("SELECT name,idx,body FROM learning_import_part WHERE request_id=? ORDER BY name,idx LIMIT 6").bind(input.request_id).all()).results;
  guard(list.length>0&&list.length<=5);
  const assemble=(name,size)=>{
    const selected=list.filter(r=>r.name===name);if(size===0){guard(!selected.length);return undefined}
    const result=new Uint8Array(size);let offset=0;
    for(let i=0;i<selected.length;i++){const r=selected[i],p=rawBytes(r.body);guard(r.idx===i&&p.length>0&&p.length<=32768&&offset+p.length<=size);result.set(p,offset);offset+=p.length}
    guard(offset===size);return result;
  };
  return {result:assemble("result",input.result_size),report:assemble("report",input.report_size)};
}
const safeHour=ms=>Math.floor(ms/3600000)*3600000;
const writeStatus=(db,kind,summary,at)=>db.prepare("INSERT INTO learning_summary(kind,summary,at) VALUES(?,?,?) ON CONFLICT(kind) DO UPDATE SET summary=excluded.summary,at=excluded.at").bind(kind,JSON.stringify(summary),at).run();
async function markFailure(db,table,keyName,id,attempts,now){
  // Table/column are internal constants; never caller-controlled.
  guard((table==="learning_import"&&keyName==="request_id")||(table==="learning_review_inbox"&&keyName==="fixture_key"));
  await db.prepare("UPDATE "+table+" SET attempts=?, status=?, next_at=? WHERE "+keyName+"=? AND status='pending'").bind(attempts+1,attempts+1>=3?"withheld":"pending",now+6*3600000,id).run();
}
async function collectOne(db,fetcher,now){
  const row=await db.prepare("SELECT request_id,tx,block,result_hash,events,result_size,report_size,attempts FROM learning_import WHERE status='pending' AND next_at<=? ORDER BY next_at,request_id LIMIT 1").bind(now).first();
  if(!row)return null;
  // Record only a fixed stage code. No identifiers, raw RPC responses or customer data.
  let stage="staging";
  try{
    guard(row.result_size>=1&&row.result_size<=16384&&row.report_size>=0&&row.report_size<=MAX_BYTES);
    const bytes=await parts(db,row);
    stage="rpc-quorum";
    const anchor=await verifiedAnchor(row,fetcher,now);
    stage="original-artifact";
    const original=await originalArtifact(anchor,bytes.result,bytes.report);
    guard(original.report.reports.length===row.events);
    stage="delivery-write";
    await db.batch([
      db.prepare("INSERT INTO learning_delivery(request_id,tx,block,result,report,anchor,collected_at) VALUES(?,?,?,?,?,?,?)").bind(row.request_id,row.tx,row.block,bytes.result.buffer,bytes.report?.buffer??null,JSON.stringify(anchor),now),
      db.prepare("UPDATE learning_import SET status='verified' WHERE request_id=? AND status='pending'").bind(row.request_id),
      db.prepare("DELETE FROM learning_import_part WHERE request_id=?").bind(row.request_id)
    ]);
    return "verified-original";
  }catch{
    await markFailure(db,"learning_import","request_id",row.request_id,row.attempts,now);
    await writeStatus(db,"last-import-failure",{stage,attempt:row.attempts+1},now);
    return "unverified-original-withheld";
  }
}
const hosts={NHL:["api-web.nhle.com","www.nhl.com","nhl.com"],NBA:["www.nba.com","nba.com"],NFL:["www.nfl.com","nfl.com","static.www.nfl.com","www.nflgsis.com"],MLB:["statsapi.mlb.com","www.mlb.com","mlb.com"]};
async function officialBytes(league,source,fetcher){
  guard(hosts[league]&&typeof source==="string"&&source.length<=512);
  const u=new URL(source);guard(u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&hosts[league].includes(u.hostname));
  return limited(await fetcher(u.href,{redirect:"error",credentials:"omit",signal:AbortSignal.timeout(7000)}),MAX_OFFICIAL);
}
async function gradeOne(db,fetcher,now){
  const job=await db.prepare("SELECT fixture_key,request_id,review_json,result_json,attempts FROM learning_review_inbox WHERE status='pending' AND next_at<=? ORDER BY next_at,fixture_key LIMIT 1").bind(now).first();
  if(!job)return null;
  try{
    const review=JSON.parse(job.review_json),g=JSON.parse(job.result_json);
    guard(job.fixture_key.startsWith(review.league+":")&&job.fixture_key.length<=170&&g.reviewed===true&&/^[a-f0-9]{64}$/.test(g.evidenceSha256));
    const d=await db.prepare("SELECT tx,block,result,report,anchor FROM learning_delivery WHERE request_id=?").bind(job.request_id).first();guard(d);
    const saved=JSON.parse(d.anchor),anchor=await verifiedAnchor({request_id:job.request_id,tx:d.tx,block:d.block,result_hash:saved.resultHash},fetcher,now);
    const original=await originalArtifact(anchor,rawBytes(d.result),d.report==null?undefined:rawBytes(d.report));
    const bytes=await officialBytes(review.league,g.source,fetcher);guard(await sha(bytes)===g.evidenceSha256);
    let row;
    if(review.league==="NFL"){
      const f=ForecastRules.extractOriginalNFLForecast(anchor,original,review);
      const outcome=ResultRules.gradeReviewedNFLForecast({forecast:f},g,{witnessedAt:anchor.deliveredAt},now);
      row={league:f.league,eventId:f.eventId,start:f.start,freezeAt:f.freezeAt,finalAt:g.finalAt,p:[f.homeProbability,f.awayProbability,f.tieProbability],y:["home","away","tie"].indexOf(outcome)};
    }else{
      const f=ForecastRules.extractOriginalForecast(anchor,original,review);
      const outcome=ResultRules.gradeReviewedForecast({forecast:f},g,{witnessedAt:anchor.deliveredAt},now);
      row={league:f.league,eventId:f.eventId,start:f.start,freezeAt:f.freezeAt,finalAt:g.finalAt,p:[f.homeProbability,1-f.homeProbability],y:outcome===1?0:1};
    }
    // Same validation as PR 61, with no fit on insufficient sample.
    exploratoryCalibration([row]);
    const eventKey=row.league+":"+row.eventId,sourceKey=ResultRules.reviewedResultSourceKey(g.source,row.league);
    // Cap the entire private study at 64 rows per league; don't silently sample.
    const existing=(await db.prepare("SELECT fixture_key FROM learning_calibration WHERE fixture_key>=? AND fixture_key<? LIMIT 65").bind(row.league+":",row.league+";").all()).results;guard(existing.length<64);
    await db.batch([
      db.prepare("INSERT INTO learning_calibration(fixture_key,event_key,source_key,row_json) VALUES(?,?,?,?)").bind(job.fixture_key,eventKey,sourceKey,JSON.stringify(row)),
      db.prepare("INSERT INTO learning_official(fixture_key,source,digest,bytes,fetched_at) VALUES(?,?,?,?,?)").bind(job.fixture_key,g.source,g.evidenceSha256,bytes.buffer,now),
      db.prepare("INSERT INTO learning_evaluation(fixture_key,event_key,source_key,summary,at) VALUES(?,?,?,?,?)").bind(job.fixture_key,eventKey,sourceKey,JSON.stringify({winnerOnly:true,productionEnabled:false,independentHoldout:false}),now),
      db.prepare("UPDATE learning_review_inbox SET status='verified' WHERE fixture_key=? AND status='pending'").bind(job.fixture_key)
    ]);
    return "reviewed-winner-scored";
  }catch{await markFailure(db,"learning_review_inbox","fixture_key",job.fixture_key,job.attempts,now);return "review-withheld"}
}
async function calibrateOne(db,now){
  const league=calibrationLeagues[Math.floor(now/3600000)%calibrationLeagues.length];
  const entries=(await db.prepare("SELECT row_json FROM learning_calibration WHERE fixture_key>=? AND fixture_key<? LIMIT 65").bind(league+":",league+";").all()).results;
  const state=entries.length>64?{status:"capacity-withheld",productionEnabled:false}:exploratoryCalibration(entries.map(e=>JSON.parse(e.row_json))).groups[league];
  await writeStatus(db,"calibration:"+league,state,now);return state.status;
}
async function runScheduled(db,scheduledTime,fetcher=fetch){
  guard(db&&Number.isSafeInteger(scheduledTime));const now=safeHour(scheduledTime);
  // One transaction claim per UTC hour; reject duplicate/old invocations. No
  // growing log table; no external call if disabled or already run.
  const claim=await db.prepare("INSERT INTO learning_summary(kind,summary,at) VALUES('last-hour','{}',?) ON CONFLICT(kind) DO UPDATE SET at=excluded.at,summary=excluded.summary WHERE learning_summary.at<excluded.at").bind(now).run();
  if(claim.meta.changes!==1)return "duplicate-hour";
  const paused=await db.prepare("SELECT summary FROM learning_summary WHERE kind='pause'").first();
  if(paused?.summary==="true"){await writeStatus(db,"last-run",{status:"paused",productionEnabled:false},now);return "paused"}
  // Alternate between import, reviewed official result, and bounded calibration.
  const mode=Math.floor(now/3600000)%3;
  let status=mode===0?await collectOne(db,fetcher,scheduledTime):mode===1?await gradeOne(db,fetcher,scheduledTime):await calibrateOne(db,scheduledTime);
  if(status===null)status="waiting-for-authorized-input";
  await writeStatus(db,"last-run",{status,mode:["collect","grade","calibrate"][mode],productionEnabled:false,independentHoldout:false},now);
  return status;
}
export {runScheduled,originalArtifact,verifiedAnchor,collectOne,gradeOne,calibrateOne,keccak256};
export default {
  fetch(){return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}})},
  async scheduled(event,env,ctx){await runScheduled(env.LEARNING_DB,event.scheduledTime)}
};
