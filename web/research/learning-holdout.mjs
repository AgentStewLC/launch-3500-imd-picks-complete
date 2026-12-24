// Research only. No model fitting, live forecasts, payments, or deployment.
import {createHash,createPublicKey,verify} from "node:crypto";
import {verifyReceipt,receiptMessage,gradeReviewedForecast,gradeReviewedNFLForecast,gradeReviewedUEFAForecast,reviewedResultSourceKey,ledgerEventId} from "./learning-ledger.mjs";

const BINARY="completed-full-game-winner-including-overtime-if-applicable";
const NFL="completed-nfl-full-game-home-away-tie";
const UEFA="completed-soccer-regulation-home-away-draw";
const must=(condition,message)=>{if(!condition)throw Error(message);};
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const id=x=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(x)&&!/^0x[0-9a-f]{40,}$/i.test(x);
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x)&&!/^0+$/.test(x);
const time=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x?Date.parse(x):NaN;
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":x&&typeof x==="object"?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
const digest=x=>createHash("sha256").update(canonical(x)).digest("hex");
const unique=x=>new Set(x).size===x.length;
const avg=x=>x.reduce((a,b)=>a+b,0)/x.length;
const EPS=1e-6;
const MIN_FIXTURES=100,MIN_DAYS=20;
// One league/contract per registered test. Models must be frozen before the holdout.
export function holdoutCommitment(plan){
  must(exact(plan,["version","mode","league","rules","baselineVersion","candidateVersion","baselineModelSha256","candidateModelSha256","trainingEvidenceSha256","trainingCutoff","cohort"])&&plan.version==="imd-picks.holdout/1"&&["synthetic","shadow"].includes(plan.mode)&&
    (plan.league==="NFL"?plan.rules===NFL:plan.league==="UEFA"?plan.rules===UEFA:["NHL","NBA","MLB"].includes(plan.league)&&plan.rules===BINARY)&&
    id(plan.baselineVersion)&&id(plan.candidateVersion)&&plan.baselineVersion!==plan.candidateVersion&&hash(plan.baselineModelSha256)&&hash(plan.candidateModelSha256)&&plan.baselineModelSha256!==plan.candidateModelSha256&&hash(plan.trainingEvidenceSha256)&&Number.isFinite(time(plan.trainingCutoff))&&
    Array.isArray(plan.cohort)&&plan.cohort.length>0&&plan.cohort.length<=5000,"Invalid holdout plan");
  for(const e of plan.cohort)must(exact(e,["eventId","homeId","awayId","start"])&&ledgerEventId(e.eventId,plan.league)&&id(e.homeId)&&id(e.awayId)&&e.homeId!==e.awayId&&time(e.start)>time(plan.trainingCutoff),"Invalid holdout fixture");
  must(unique(plan.cohort.map(e=>e.eventId))&&unique(plan.cohort.map(e=>canonical([e.homeId,e.awayId,e.start]))),"Duplicate holdout fixture");
  return {version:"imd-picks.learning/1",commitment:digest({domain:"imd-picks.holdout-registration/1",plan})};
}

function verifyRegistration(plan,r,trust,asOf){
  const request=holdoutCommitment(plan);
  must(exact(r,["version","commitment","witnessId","witnessedAt","signature"])&&r.version===request.version&&r.commitment===request.commitment&&exact(trust,["witnessId","publicKeyPem"])&&r.witnessId===trust.witnessId,"Registration does not match pinned witness and exact plan");
  const {signature,...message}=r,key=createPublicKey(trust.publicKeyPem);
  must(key.asymmetricKeyType==="ed25519"&&typeof signature==="string"&&/^[A-Za-z0-9+/]{86}==$/.test(signature),"Invalid registration signature");
  const bytes=Buffer.from(signature,"base64");
  must(bytes.toString("base64")===signature&&verify(null,receiptMessage(message),key,bytes),"Invalid registration signature");
  const registered=time(r.witnessedAt);
  must(registered>=time(plan.trainingCutoff)&&registered<=asOf&&plan.cohort.every(e=>registered<time(e.start)),"Registration must precede every scheduled fixture");
  return registered;
}
function vector(f){return (f.rules===NFL||f.rules===UEFA)?[f.homeProbability,f.awayProbability,f.tieProbability]:[f.homeProbability,1-f.homeProbability];}
function loss(p,y){return {brier:p.reduce((s,v,i)=>s+(v-Number(i===y))**2,0)/2,log:-Math.log(Math.max(EPS,Math.min(1-EPS,p[y])))};}
function metrics(rows,slot){
  const n=rows.length;
  if(!n)return null;
  const labels=rows[0][slot].length===3?["home","away","tie"]:["home","away"];
  return {n,brier:avg(rows.map(r=>loss(r[slot],r.y).brier)),logLoss:avg(rows.map(r=>loss(r[slot],r.y).log)),
    reliability:Object.fromEntries(labels.map((label,i)=>[label,Array.from({length:10},(_,b)=>{
      const selected=rows.filter(r=>Math.min(9,Math.floor(r[slot][i]*10))===b),n=selected.length;
      return {lower:b/10,upper:(b+1)/10,n,meanProbability:n>=100?avg(selected.map(r=>r[slot][i])):null,observedRate:n>=100?avg(selected.map(r=>Number(r.y===i))):null};
    })]))};
}
// A conditional, equal-UTC-day-weighted Hoeffding bound. Dependence BETWEEN days
// is not verified; this is descriptive even when the bound clears zero.
function pairedDays(rows){
  if(!rows.length)return null;
  const days=new Map();
  for(const row of rows){const d=row.day;if(!days.has(d))days.set(d,[]);days.get(d).push(loss(row.candidate,row.y).brier-loss(row.baseline,row.y).brier);}
  const values=[...days.values()].map(avg),mean=avg(values);
  const radius=Math.sqrt(2*Math.log(1/.05)/values.length);
  return {days:values.length,dayWeightedBrierDelta:mean,conditionalUpper95:Math.min(1,mean+radius),assumption:"independent UTC-day blocks; not established",negativeIsBetter:true};
}
export function evaluateHoldout(bundle,trust,now=Date.now()){
  must(exact(bundle,["plan","registration","asOf","records"])&&Number.isSafeInteger(now)&&time(bundle.asOf)<=now&&Array.isArray(bundle.records),"Invalid holdout bundle");
  const {plan}=bundle,asOf=time(bundle.asOf),registered=verifyRegistration(plan,bundle.registration,trust,asOf);
  must(plan.cohort.every(e=>time(e.start)<asOf)&&bundle.records.length<=plan.cohort.length,"Holdout not completed or too many records");
  const expected=new Map(plan.cohort.map(e=>[e.eventId,e])),seen=new Set(),sources=new Set(),rows=[],excluded={};
  const count=k=>excluded[k]=(excluded[k]??0)+1;
  for(const r of bundle.records){
    must(exact(r,["eventId","baseline","candidate","result"])&&expected.has(r.eventId)&&!seen.has(r.eventId),"Duplicate or unexpected holdout record");
    seen.add(r.eventId);
    const e=expected.get(r.eventId);
    try{
      for(const slot of ["baseline","candidate"]){
        const record=r[slot],f=record?.sealed?.forecast;
        must(exact(record,["sealed","receipt"])&&f?.league===plan.league&&f.rules===plan.rules&&f.eventId===e.eventId&&f.homeId===e.homeId&&f.awayId===e.awayId&&f.start===e.start&&f.modelVersion===plan[slot+"Version"]&&f.modelArtifactSha256===plan[slot+"ModelSha256"],"Forecast identity, rules, or model mismatch");
        verifyReceipt(record.sealed,record.receipt,trust,asOf);
        must(time(f.freezeAt)>=registered&&time(record.receipt.witnessedAt)>=registered,"Forecast predates registration");
      }
    }catch{count("missing-or-invalid-paired-forecast");continue;}
    let y,source;
    try{
      must(time(r.result?.actualStart)>registered,"Registration after actual start");
      const grade=plan.rules===NFL?gradeReviewedNFLForecast:plan.rules===UEFA?gradeReviewedUEFAForecast:gradeReviewedForecast;
      const a=grade(r.baseline.sealed,r.result,r.baseline.receipt,asOf),b=grade(r.candidate.sealed,r.result,r.candidate.receipt,asOf);
      must(a===b,"Outcome mismatch");
      y=(plan.rules===NFL||plan.rules===UEFA)?["home","away","tie"].indexOf(a):a===1?0:1;
      source=reviewedResultSourceKey(r.result.source,plan.league);
    }catch{count("missing-or-unverified-result");continue;}
    must(!sources.has(source),"Duplicate official result source");sources.add(source);
    rows.push({baseline:vector(r.baseline.sealed.forecast),candidate:vector(r.candidate.sealed.forecast),y,day:r.result.actualStart.slice(0,10)});
  }
  excluded["missing-record"]=expected.size-seen.size;
  const baseline=metrics(rows,"baseline"),candidate=metrics(rows,"candidate"),uncertainty=pairedDays(rows);
  const neutral=rows.length?{n:rows.length,brier:(1-1/rows[0].candidate.length)/2,logLoss:Math.log(rows[0].candidate.length)}:null;
  const blockers=[];
  if(plan.mode!=="shadow")blockers.push("synthetic-only");
  if(rows.length!==expected.size)blockers.push("incomplete-cohort");
  if(rows.length<MIN_FIXTURES)blockers.push("insufficient-fixtures");
  if((uncertainty?.days??0)<MIN_DAYS)blockers.push("insufficient-utc-days");
  if(!uncertainty||uncertainty.conditionalUpper95>=0||candidate.brier>=baseline.brier||candidate.logLoss>=baseline.logLoss)blockers.push("paired-improvement-not-demonstrated");
  if(!neutral||candidate.brier>=neutral.brier||candidate.logLoss>=neutral.logLoss)blockers.push("uniform-comparator-not-beaten");
  // Even a mathematically favorable cohort must never auto-promote: signed plan
  // does not prove independent key custody, training cutoff, source bytes or no multiple testing.
  blockers.push("independent-model-data-source-and-witness-audit-required");
  return {mode:plan.mode,league:plan.league,rules:plan.rules,expected:expected.size,eligible:rows.length,coverage:rows.length/expected.size,excluded,
    baseline,candidate,neutral,pairedBrierDelta:rows.length?candidate.brier-baseline.brier:null,pairedLogLossDelta:rows.length?candidate.logLoss-baseline.logLoss:null,uncertainty,
    registrationSignatureVerified:true,cohortIndependentlyRegistered:false,sourceAuthenticityVerified:false,realAccuracyValidated:false,productionEnabled:false,fitEnabled:false,applyEnabled:false,blockers};
}
