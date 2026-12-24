import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {sealForecast,verifySeal,witnessRequest,receiptMessage,evaluateLedger} from "../research/learning-ledger.mjs";
import {holdoutCommitment,evaluateHoldout} from "../research/learning-holdout.mjs";
const {publicKey,privateKey}=generateKeyPairSync("ed25519");
const trust={witnessId:"test-witness",publicKeyPem:publicKey.export({type:"spki",format:"pem"})};
const date=(day,hour=0)=>new Date(Date.UTC(2025,0,day,hour)).toISOString();
const BINARY="completed-full-game-winner-including-overtime-if-applicable",NFL="completed-nfl-full-game-home-away-tie",UEFA="completed-soccer-regulation-home-away-draw";
const rules=l=>l==="NFL"?NFL:l==="UEFA"?UEFA:BINARY;
function receipt(req,t){const r={...req,witnessId:trust.witnessId,witnessedAt:t};return {...r,signature:sign(null,receiptMessage(r),privateKey).toString("base64")};}
function make(league="NHL",n=2,days=n){
  const plan={version:"imd-picks.holdout/1",mode:"synthetic",league,rules:rules(league),baselineVersion:"original",candidateVersion:"candidate",baselineModelSha256:"c".repeat(64),candidateModelSha256:"d".repeat(64),trainingEvidenceSha256:"e".repeat(64),trainingCutoff:date(1),
    cohort:Array.from({length:n},(_,i)=>({eventId:"event-"+i,homeId:"home-"+i,awayId:"away-"+i,start:date(3+i%days,20)}))};
  const registration=receipt(holdoutCommitment(plan),date(2));
  const records=plan.cohort.map(e=>{
    function pair(modelVersion,homeProbability){
      const freezeAt=new Date(Date.parse(e.start)-3600000).toISOString();
      const f={league,...e,freezeAt,modelVersion,modelArtifactSha256:plan[modelVersion==="original"?"baselineModelSha256":"candidateModelSha256"],rules:plan.rules,homeProbability,originalEvidenceSha256:"a".repeat(64)};
      if(league==="NFL"||league==="UEFA")Object.assign(f,{awayProbability:1-homeProbability-.1,tieProbability:.1});
      const sealed=sealForecast(f,Date.parse(freezeAt));
      return {sealed,receipt:receipt(witnessRequest(sealed),freezeAt)};
    }
    const result={league,eventId:e.eventId,homeId:e.homeId,awayId:e.awayId,originalStart:e.start,actualStart:e.start,scheduleUnchanged:true,status:"completed",finalAt:new Date(Date.parse(e.start)+3600000).toISOString(),homeScore:4,awayScore:3,winnerId:e.homeId,
      source:"https://"+({NHL:"api-web.nhle.com",NBA:"www.nba.com",NFL:"www.nfl.com",MLB:"statsapi.mlb.com"}[league])+"/game/"+e.eventId,evidenceSha256:"b".repeat(64),reviewed:true};
    if(league==="UEFA"){result.source="https://www.uefa.com/uefachampionsleague/match/"+(100000+Number(e.eventId.split("-")[1]));result.scoreScope="90-minutes-plus-stoppage-excluding-extra-time-and-penalties";}
    return {eventId:e.eventId,baseline:pair("original",.5),candidate:pair("candidate",.8),result};
  });
  return {plan,registration,asOf:date(5+days),records};
}
test("paired scores on identical frozen fixtures and no automatic promotion",()=>{
  for(const l of ["NHL","NBA","MLB","NFL"]){
    const x=evaluateHoldout(make(l),trust);
    assert.equal(x.eligible,2);assert.equal(x.coverage,1);assert.ok(x.pairedBrierDelta<0);assert.ok(x.pairedLogLossDelta<0);
    assert.ok(x.blockers.includes("insufficient-fixtures"));assert.equal(x.productionEnabled,false);
    assert.equal(x.realAccuracyValidated,false);assert.equal(x.registrationSignatureVerified,true);assert.equal(x.cohortIndependentlyRegistered,false);
  }
});
test("NFL seal supports explicit ternary probabilities and tied final scores",()=>{
  const b=make("NFL",1),r=b.records[0];
  assert.equal(verifySeal(r.candidate.sealed),true);
  r.result.homeScore=r.result.awayScore;r.result.winnerId=null;
  const x=evaluateHoldout(b,trust);assert.equal(x.eligible,1);
  assert.ok(Math.abs(x.candidate.logLoss+Math.log(.1))<1e-10);
  const f=r.candidate.sealed.forecast;
  assert.throws(()=>sealForecast({...f,tieProbability:.2},Date.parse(f.freezeAt)),/distribution/);
  assert.throws(()=>sealForecast({...f,league:"NBA"},Date.parse(f.freezeAt)));
  const old=evaluateLedger({mode:"synthetic",asOf:b.asOf,cohort:b.plan.cohort.map(({eventId,start})=>({eventId,start,league:"NFL"})),records:[{...r.candidate,result:r.result}]},trust);
  assert.equal(old.eligible,0);assert.equal(old.excluded["ternary-use-paired-holdout"],1);
});
test("registration binds exact cohort, models and cutoff before all events",()=>{
  const b=make();
  for(const p of [{...b.plan,candidateVersion:"changed"},{...b.plan,trainingCutoff:date(2)},{...b.plan,cohort:b.plan.cohort.slice(1)}]){
    assert.throws(()=>evaluateHoldout({...b,plan:p},trust));
  }
  assert.throws(()=>evaluateHoldout({...b,registration:receipt(holdoutCommitment(b.plan),date(4))},trust),/precede/);
  assert.throws(()=>evaluateHoldout({...b,registration:{...b.registration,signature:"fake"}},trust));
});
test("missing or tampered paired forecast cannot silently shrink denominator",()=>{
  const b=make("NHL",3);b.records.pop();b.records[0].candidate.sealed.forecast.homeProbability=.99;
  const x=evaluateHoldout(b,trust);assert.equal(x.eligible,1);assert.equal(x.expected,3);
  assert.equal(x.excluded["missing-record"],1);assert.equal(x.excluded["missing-or-invalid-paired-forecast"],1);
  assert.ok(x.blockers.includes("incomplete-cohort"));
});
test("reject result after cutoff, changed rules, early actual start, invalid winner and duplicate source",()=>{
  const b=make("NHL",4);b.records[0].result.finalAt=date(30);b.records[1].result.actualStart=date(1);b.records[2].result.winnerId="wrong";
  assert.equal(evaluateHoldout(b,trust).eligible,1);
  const d=make();d.records[1].result.source=d.records[0].result.source;
  assert.throws(()=>evaluateHoldout(d,trust),/Duplicate official/);
  const c=make();c.records[1]=c.records[0];assert.throws(()=>evaluateHoldout(c,trust),/Duplicate/);
});
test("large same-day sample cannot satisfy independent-day pilot; evaluation never turns on calibration",()=>{
  const b=make("NHL",100,1),x=evaluateHoldout(b,trust);
  assert.equal(x.eligible,100);assert.equal(x.uncertainty.days,1);
  assert.ok(x.blockers.includes("insufficient-utc-days"));assert.equal(x.fitEnabled,false);assert.equal(x.applyEnabled,false);
  assert.equal(x.baseline.reliability.home[5].observedRate,1);
});
test("even favorable candidate with shadow label and many days requires independent audit",()=>{
  const b=make("NBA",200,200);b.plan.mode="shadow";b.registration=receipt(holdoutCommitment(b.plan),date(2));
  const x=evaluateHoldout(b,trust);assert.equal(x.eligible,200);assert.ok(x.uncertainty.conditionalUpper95<0);
  assert.deepEqual(x.blockers,["independent-model-data-source-and-witness-audit-required"]);
  assert.equal(x.productionEnabled,false);assert.equal(x.realAccuracyValidated,false);
});
test("identical scores, missing final results and swapped versions do not count as improvement",()=>{
  const b=make();const r=b.records[0],f={...r.baseline.sealed.forecast,modelVersion:"candidate",modelArtifactSha256:b.plan.candidateModelSha256};
  const sealed=sealForecast(f,Date.parse(f.freezeAt));r.candidate={sealed,receipt:receipt(witnessRequest(sealed),f.freezeAt)};
  b.records[1].candidate=b.records[1].baseline;
  const x=evaluateHoldout(b,trust);assert.equal(x.eligible,1);assert.equal(x.pairedBrierDelta,0);
  assert.ok(x.blockers.includes("paired-improvement-not-demonstrated"));
});
test("accept canonical scheduler event ID only for its matching league",()=>{
  const b=make("NFL",1),f=b.records[0].baseline.sealed.forecast;
  assert.doesNotThrow(()=>sealForecast({...f,eventId:"football/nfl:espn:401234567"},Date.parse(f.freezeAt)));
  assert.throws(()=>sealForecast({...f,eventId:"hockey/nhl:espn:401234567"},Date.parse(f.freezeAt)));
  b.plan.cohort[0].eventId="football/nfl:espn:401234567";
  assert.doesNotThrow(()=>holdoutCommitment(b.plan));
  b.plan.cohort[0].eventId="basketball/nba:espn:401234567";
  assert.throws(()=>holdoutCommitment(b.plan));
});
test("NFL minute bounds are admitted only on official gamebook paths and never establish exact timestamps",()=>{
  const b=make("NFL",1),r=b.records[0];
  r.result.source="https://static.www.nfl.com/image/upload/v123/gamecenter/ac016348-4feb-11f1-abca-2c54536568a9.pdf";
  r.result.timingPrecision="minute-conservative-bounds";
  assert.equal(evaluateHoldout(b,trust).eligible,1);
  r.result.actualStart=r.candidate.receipt.witnessedAt;
  assert.equal(evaluateHoldout(b,trust).eligible,0);
  r.result.actualStart=r.result.originalStart;r.result.source="https://www.nfl.com/game";
  assert.equal(evaluateHoldout(b,trust).eligible,0);
});
test("model artifact digest must match the preregistered version even with a valid signature",()=>{
  const b=make(),r=b.records[0],f={...r.candidate.sealed.forecast,modelArtifactSha256:"f".repeat(64)};
  const sealed=sealForecast(f,Date.parse(f.freezeAt));
  r.candidate={sealed,receipt:receipt(witnessRequest(sealed),f.freezeAt)};
  const x=evaluateHoldout(b,trust);assert.equal(x.eligible,1);
  assert.equal(x.excluded["missing-or-invalid-paired-forecast"],1);
});
test("NHL official game summary minute bounds require an exact fixture route",()=>{
  const b=make("NHL",1),r=b.records[0];
  r.result.timingPrecision="minute-conservative-bounds";
  r.result.source="https://www.nhl.com/scores/htmlreports/20262027/GS020551.HTM";
  assert.equal(evaluateHoldout(b,trust).eligible,1);
  for(const source of ["https://www.nhl.com/news/GS020551.HTM","https://www.nhl.com/scores/htmlreports/20262027/GS020551.HTM?x=1","https://www.nhl.com.evil.invalid/scores/htmlreports/20262027/GS020551.HTM"]){
    r.result.source=source;assert.equal(evaluateHoldout(b,trust).eligible,0);
  }
});
test("UEFA regulation draws grade separately from overtime and penalties",()=>{
 const b=make("UEFA",1),r=b.records[0];
 r.result.homeScore=r.result.awayScore;r.result.winnerId=null;
 const x=evaluateHoldout(b,trust);assert.equal(x.eligible,1);assert.ok(Math.abs(x.candidate.logLoss+Math.log(.1))<1e-10);
 for(const bad of [{scoreScope:"including-extra-time"},{source:"https://www.uefa.com/news/not-a-match"},{source:"https://www.uefa.com.evil.invalid/uefachampionsleague/match/100000"}]){
   const c=make("UEFA",1);Object.assign(c.records[0].result,bad);assert.equal(evaluateHoldout(c,trust).eligible,0);
 }
 const c=make("UEFA",1);delete c.records[0].result.scoreScope;assert.equal(evaluateHoldout(c,trust).eligible,0);
 const f=r.candidate.sealed.forecast;
 assert.throws(()=>sealForecast({...f,rules:NFL},Date.parse(f.freezeAt)));
});
test("a candidate cannot clear the sanity gate merely by beating a poor baseline",()=>{
 const b=make("NHL",1),r=b.records[0];
 r.result.homeScore=1;r.result.awayScore=2;r.result.winnerId=r.result.awayId;
 const x=evaluateHoldout(b,trust);assert.equal(x.neutral.brier,.25);assert.equal(x.neutral.logLoss,Math.log(2));
 assert.ok(x.blockers.includes("uniform-comparator-not-beaten"));assert.equal(x.productionEnabled,false);
});
