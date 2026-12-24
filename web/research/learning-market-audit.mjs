// Isolated, authorized retrospective research only. No payments, app imports, wagers,
// automatic probability changes, uploads, external report discovery or artifact downloads.
import {readFinalDelivery,verifyOriginalArtifact,extractOriginalForecast,extractOriginalNFLForecast,reviewedEventId} from "./learning-chain-evidence.mjs";
import {gradeReviewedForecast,gradeReviewedNFLForecast,aggregateForecastMetrics,reviewedResultSourceKey} from "./learning-ledger.mjs";
import {scoreNFLPrimary,ternaryMetrics} from "./learning-nfl-audit.mjs";
import {scoreOriginalHalfLine} from "./learning-score-only.mjs";
import {exploratoryCalibration} from "./learning-calibration.mjs";
import {reviewedSelection} from "./learning-original-selection.mjs";
const leagues=["NHL","NBA","NFL","MLB"];
const kinds=["moneyline","puck-line","point-spread","total","team-total"];
const must=(c,m)=>{if(!c)throw Error(m);};
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const id=v=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(v)&&!/^0x[0-9a-f]{40,}$/i.test(v);
const utc=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v?Date.parse(v):NaN;
const probability=p=>typeof p==="number"&&Number.isFinite(p)&&p>=0&&p<=1;
const halfLine=n=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=1000&&Number.isInteger(n*2)&&!Number.isInteger(n);
const exactBinary=m=>Array.isArray(m.outcomes)&&m.outcomes.length===2&&m.outcomes.every(o=>id(o?.id)&&probability(o.p)&&o.settle===undefined)&&m.outcomes[0].id!==m.outcomes[1].id&&Math.abs(m.outcomes[0].p+m.outcomes[1].p-1)<=.005;
const scoreTerms={NHL:"OT included, SO +1, no push",NBA:"OT included, no push"};

// First the caller must verify this event's original ML and reviewed final result.
// A primary must be separately reviewed; labels are exact, never inferred by array order.
function primaryScore(original,forecast,result,review,winnerReview,slot="primary"){
  must(exact(review,["marketId","outcomeId","identityAndRulesReviewed"])&&id(review.marketId)&&id(review.outcomeId)&&review.identityAndRulesReviewed===true,"Explicit primary review required");
  const r=original.report.reports.find(r=>r.event.id===forecast.eventId);
  const selected=reviewedSelection(r,review,slot);
  must(selected?.marketId===review.marketId&&selected.outcomeId===review.outcomeId,"Reviewed market differs from original selection");
  const matches=r.markets.filter(m=>m.id===review.marketId);must(matches.length===1,"Ambiguous primary market");
  const m=matches[0],outcomes=m.outcomes,home=r.event.participants.find(p=>p.id===forecast.homeId).name,away=r.event.participants.find(p=>p.id===forecast.awayId).name;
  must(exactBinary(m),"Only coherent two-outcome non-push primaries are supported");
  const pick=outcomes.find(o=>o.id===review.outcomeId);must(pick,"Missing original primary outcome");
  const h=result.homeScore,a=result.awayScore;
  let win,kind=m.kind;
  if(["winner","moneyline"].includes(kind)){
    must(m.id===winnerReview.marketId&&m.line==null,"Primary winner must match reviewed winner contract");
    const selected=winnerReview.outcomeMapping?pick.id===winnerReview.outcomeMapping.homeOutcomeId?home:pick.id===winnerReview.outcomeMapping.awayOutcomeId?away:null:pick.label;
    must(selected===home||selected===away,"Unknown selected winner");
    win=selected===home?h>a:a>h;kind="moneyline";
  }else{
    must(scoreTerms[forecast.league]&&String(m.period).trim().toLowerCase()==="full game"&&m.settlement===scoreTerms[forecast.league]&&m.unit===(forecast.league==="NHL"?"goals":"points")&&halfLine(m.line),"Unreviewed or push-capable primary terms");
    if(kind==="total"||kind==="team-total"){
      must(m.line>0&&outcomes.some(o=>o.label==="Over")&&outcomes.some(o=>o.label==="Under"),"Ambiguous total outcomes");
      let score;
      if(kind==="total"){must(m.label==="Game total","Unrecognized game total label");score=h+a;}
      else {must(m.label===home+" total"||m.label===away+" total","Ambiguous team total");score=m.label===home+" total"?h:a;}
      win=pick.label==="Over"?score>m.line:score<m.line;
    } else if(kind==="puck-line"||kind==="point-spread"){
      must(kind===(forecast.league==="NHL"?"puck-line":"point-spread"),"Wrong league for handicap");
      const sides=outcomes.map(o=>{
        const l=typeof o.label==="string"&&o.label.match(/^(.*) ([+-]\d+(?:\.\d+)?)$/);
        must(l&&(l[1]===home||l[1]===away)&&halfLine(Number(l[2])),"Ambiguous handicap label");
        return {team:l[1],line:Number(l[2]),id:o.id};
      });
      must(sides[0].team!==sides[1].team&&sides[0].line===-sides[1].line&&Math.abs(sides[0].line)===Math.abs(m.line),"Inconsistent handicap sides or line");
      // Existing score-grid documents use the visitor's signed spread as the market line.
      must(sides.find(s=>s.team===away).line===m.line,"Unrecognized signed market-line convention");
      const side=sides.find(s=>s.id===pick.id);win=(side.team===home?h-a:a-h)+side.line>0;
    }else throw Error("Unsupported primary market");
  }
  return {league:forecast.league,kind,p:pick.p,y:Number(win)};
}
function metrics(rows,primary=false){
  if(!rows.length)return null;
  const base=aggregateForecastMetrics(rows);
  const actual=primary?rows.reduce((s,r)=>s+r.y,0):rows.filter(r=>r.p!==.5&&(r.p>.5?1:0)===r.y).length;
  return {...base,correct:actual,decisions:primary?rows.length:rows.filter(r=>r.p!==.5).length,ties:primary?0:rows.filter(r=>r.p===.5).length,
    meanProbability:rows.reduce((s,r)=>s+r.p,0)/rows.length, observedRate:rows.reduce((s,r)=>s+r.y,0)/rows.length,
    neutralBrier:.25,neutralLogLoss:Math.log(2),brierDeltaFromNeutral:base.brier-.25};
}

/** A bounded private cohort, one fresh RPC quorum per authorized delivery.
 * Each fixtureId is an explicitly reviewed official, stable canonical fixture ID.
 * Exact expected list prevents silent exclusions; it is NOT independently preregistered.
 * No caller-provided scores or predictions enter the metrics except after the existing
 * result-review and verified-original gates. Source authenticity remains manual.
 */
export async function evaluateAuthorizedMarketCohort(bundle,fetcher=fetch,now=Date.now(),privateCalibrationSink){
  must(exact(bundle,["mode","asOf","cohort","deliveries"])&&["synthetic","shadow"].includes(bundle.mode)&&Number.isSafeInteger(now)&&utc(bundle.asOf)<=now&&Array.isArray(bundle.cohort)&&bundle.cohort.length<=140&&Array.isArray(bundle.deliveries)&&bundle.deliveries.length<=10,"Invalid bounded market cohort");
  const privateRows=[];
  const asOf=utc(bundle.asOf),expected=new Map(),eventKeys=new Set(),seen=new Set(),requests=new Set(),transactions=new Set(),results=new Set(),winners=[],primaries=[],alternatives=[],nflWinners=[],nflPrimaries=[],nflAlternatives=[],calibrationRows=[],scoreOnlyPrimary=[],scoreOnlyAlternative=[],scoreOnlyExcluded={},scoreOnlyAlternativeExcluded={},excluded={},primaryExcluded={},alternativeExcluded={};
  let scoreOnlyExpected=0;
  const count=(obj,k,n=1)=>{obj[k]=(obj[k]??0)+n;};
  for(const e of bundle.cohort){
    must(exact(e,["fixtureId","league","eventId","start"])&&id(e.fixtureId)&&leagues.includes(e.league)&&reviewedEventId(e.eventId,e.league)&&utc(e.start)<asOf,"Invalid expected fixture");
    const key=e.league+":"+e.fixtureId,eventKey=e.league+":"+e.eventId;
    must(!expected.has(key)&&!eventKeys.has(eventKey),"Duplicate expected fixture");
    expected.set(key,e);eventKeys.add(eventKey);
  }
  for(const d of bundle.deliveries){
    must(exact(d,["input","rawResult","rawReport","records"])&&Array.isArray(d.records)&&d.records.length>0&&d.records.length<=14&&typeof d.input?.requestId==="string"&&typeof d.input?.txHash==="string","Invalid authorized delivery");
    const request=d.input.requestId.toLowerCase(),tx=d.input.txHash.toLowerCase();
    must(!requests.has(request)&&!transactions.has(tx),"Duplicate delivery; batch records by report");
    requests.add(request);transactions.add(tx);
    // Validate identity and duplicate conditions before any network or scoring.
    for(const record of d.records){
      must((exact(record,["fixtureId","review","result","primaryReview"])||exact(record,["fixtureId","review","result","primaryReview","alternativeReview"])||exact(record,["fixtureId","review","result","primaryReview","alternativeReview","scoreOnly"])&&record.scoreOnly===true)&&id(record.fixtureId)&&leagues.includes(record.review?.league),"Invalid record");
      const key=record.review.league+":"+record.fixtureId,e=expected.get(key);
      must(e&&!seen.has(key)&&e.eventId===record.review.eventId&&e.start===record.review.start,"Unexpected, duplicate or mismatched fixture");
      seen.add(key);
      if(record.scoreOnly===true)scoreOnlyExpected++;
      if(typeof record.result?.source==="string"){
        const resultKey=reviewedResultSourceKey(record.result.source,record.review.league);
        must(!results.has(resultKey),"Duplicate result source fixture");
        results.add(resultKey);
      }
    }
    let anchor,original;
    try{
      anchor=await readFinalDelivery(d.input,fetcher,now);
      must(utc(anchor.deliveredAt)<asOf,"Delivery after evaluation cutoff");
      original=verifyOriginalArtifact(anchor,d.rawResult,d.rawReport);
    }catch{count(excluded,"chain-or-original-evidence-unverified",d.records.length);const n=d.records.filter(r=>r.scoreOnly===true).length;if(n){count(scoreOnlyExcluded,"chain-or-original-evidence-unverified",n);count(scoreOnlyAlternativeExcluded,"chain-or-original-evidence-unverified",n);}continue;}
    for(const record of d.records){
      if(record.scoreOnly===true){
        count(excluded,"score-only-not-a-winner-forecast");
        if(record.primaryReview==null)count(scoreOnlyExcluded,"not-reviewed");
        else try{must(record.review.marketId===record.primaryReview.marketId,"Primary identity mismatch");scoreOnlyPrimary.push(scoreOriginalHalfLine(anchor,original,record.review,record.result,record.primaryReview,asOf));}
        catch{count(scoreOnlyExcluded,"unsupported-or-unverified-primary");}
        if(record.alternativeReview==null)count(scoreOnlyAlternativeExcluded,"not-reviewed");
        else try{scoreOnlyAlternative.push(scoreOriginalHalfLine(anchor,original,record.review,record.result,record.alternativeReview,asOf,"alternative"));}
        catch{count(scoreOnlyAlternativeExcluded,"unsupported-or-unverified-alternative");}
        continue;
      }
      let f,y;
      try{f=record.review.league==="NFL"?extractOriginalNFLForecast(anchor,original,record.review):extractOriginalForecast(anchor,original,record.review);}
      catch{count(excluded,"winner-original-unverified");continue;}
      try{y=(f.league==="NFL"?gradeReviewedNFLForecast:gradeReviewedForecast)({forecast:f},record.result,{witnessedAt:anchor.deliveredAt},asOf);}
      catch{count(excluded,"official-result-unverified");continue;}
      if(utc(record.result.finalAt)>utc(f.start)){
        const row={league:f.league,eventId:f.eventId,start:f.start,freezeAt:f.freezeAt,finalAt:record.result.finalAt,p:f.league==="NFL"?[f.homeProbability,f.awayProbability,f.tieProbability]:[f.homeProbability,1-f.homeProbability],y:f.league==="NFL"?["home","away","tie"].indexOf(y):y===1?0:1};
        calibrationRows.push(row);
        privateRows.push({row,fixtureId:record.fixtureId,sourceKey:reviewedResultSourceKey(record.result.source,record.review.league)});
      }
      if(f.league==="NFL"){
        nflWinners.push({probabilities:{home:f.homeProbability,away:f.awayProbability,tie:f.tieProbability},actual:y});
        if(record.alternativeReview==null)count(alternativeExcluded,"not-reviewed");
        else try{nflAlternatives.push(scoreNFLPrimary(original,f,record.result,record.alternativeReview,record.review,"alternative"));}
        catch{count(alternativeExcluded,"unsupported-or-unverified-alternative");}
        if(record.primaryReview===null){count(primaryExcluded,"not-reviewed");continue;}
        try{nflPrimaries.push(scoreNFLPrimary(original,f,record.result,record.primaryReview,record.review));}
        catch{count(primaryExcluded,"unsupported-or-unverified-primary");}
        continue;
      }
      winners.push({league:f.league,p:f.homeProbability,y});
      if(record.alternativeReview==null)count(alternativeExcluded,"not-reviewed");
      else try{alternatives.push(primaryScore(original,f,record.result,record.alternativeReview,record.review,"alternative"));}
      catch{count(alternativeExcluded,"unsupported-or-unverified-alternative");}
      if(record.primaryReview===null){count(primaryExcluded,"not-reviewed");continue;}
      try{primaries.push(primaryScore(original,f,record.result,record.primaryReview,record.review));}
      catch{count(primaryExcluded,"unsupported-or-unverified-primary");}
    }
  }
  count(excluded,"missing-record",expected.size-seen.size);
  const by=(rows,keys,key,primary)=>Object.fromEntries(keys.map(k=>[k,metrics(rows.filter(r=>r[key]===k),primary)]));
  const exploratory=exploratoryCalibration(calibrationRows);
  if(privateCalibrationSink!==undefined){must(typeof privateCalibrationSink==="function","Invalid private calibration sink");privateCalibrationSink(privateRows);}
  return {mode:bundle.mode,expected:expected.size,eligible:winners.length+nflWinners.length,coverage:expected.size?(winners.length+nflWinners.length)/expected.size:0,
    excluded,winner:{binaryEligible:winners.length,overall:metrics(winners),byLeague:by(winners,leagues,"league",false)},
    primary:{eligible:primaries.length+nflPrimaries.length,coverage:expected.size?(primaries.length+nflPrimaries.length)/expected.size:0,excluded:primaryExcluded,binaryEligible:primaries.length,overall:metrics(primaries,true),byLeague:by(primaries,leagues,"league",true),byMarket:by(primaries,kinds,"kind",true)},
    alternative:{eligible:alternatives.length+nflAlternatives.length,coverage:expected.size?(alternatives.length+nflAlternatives.length)/expected.size:0,binaryEligible:alternatives.length,excluded:alternativeExcluded,overall:metrics(alternatives,true),byLeague:by(alternatives,leagues,"league",true),byMarket:by(alternatives,kinds,"kind",true)},
    nfl:{winner:ternaryMetrics(nflWinners,["home","away","tie"]),primary:ternaryMetrics(nflPrimaries,["win","loss","push"]),primaryByMarket:Object.fromEntries(["moneyline","point-spread","total"].map(k=>[k,ternaryMetrics(nflPrimaries.filter(r=>r.kind===k),["win","loss","push"])])),alternative:ternaryMetrics(nflAlternatives,["win","loss","push"]),alternativeByMarket:Object.fromEntries(["moneyline","point-spread","total"].map(k=>[k,ternaryMetrics(nflAlternatives.filter(r=>r.kind===k),["win","loss","push"])])),separateFromBinary:true},
    scoreOnly:{expected:scoreOnlyExpected,primary:{eligible:scoreOnlyPrimary.length,excluded:scoreOnlyExcluded,overall:metrics(scoreOnlyPrimary,true),byLeague:by(scoreOnlyPrimary,leagues,"league",true),byMarket:by(scoreOnlyPrimary,kinds,"kind",true)},alternative:{eligible:scoreOnlyAlternative.length,excluded:scoreOnlyAlternativeExcluded,overall:metrics(scoreOnlyAlternative,true),byLeague:by(scoreOnlyAlternative,leagues,"league",true),byMarket:by(scoreOnlyAlternative,kinds,"kind",true)},separateFromWinner:true,calibrationEnabled:false},
    exploratoryCalibration:exploratory,
    calibration:{status:"descriptive-only",minimumStrictMatchesForPilot:100,stillNeededForPilot:Math.max(0,100-winners.length),nflStillNeededForPilot:Math.max(0,100-nflWinners.length),independentChronologicalHoldoutRequired:true,fitEnabled:false,applyEnabled:false},
    cohortIndependentlyRegistered:false,sourceAuthenticityVerified:false,realAccuracyValidated:false,productionEnabled:false,status:"independent-review-required"};
}
