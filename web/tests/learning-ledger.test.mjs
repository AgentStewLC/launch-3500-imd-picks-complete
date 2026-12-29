import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {sealForecast,verifySeal,witnessRequest,receiptMessage,verifyReceipt,evaluateLedger} from "../research/learning-ledger.mjs";
const {publicKey,privateKey}=generateKeyPairSync("ed25519");
const trust={witnessId:"synthetic-witness",publicKeyPem:publicKey.export({type:"spki",format:"pem"})};
const start="2025-12-20T23:00:00.000Z",freezeAt="2025-12-20T22:00:00.000Z",sealedAt="2025-12-20T22:01:00.000Z",witnessedAt="2025-12-20T22:02:00.000Z",finalAt="2025-12-21T02:00:00.000Z",asOf="2025-12-21T03:00:00.000Z";
const f=(i=1)=>({league:"NHL",eventId:"game-"+i,homeId:"home",awayId:"away",start,freezeAt,modelVersion:"original-test",rules:"completed-full-game-winner-including-overtime-if-applicable",homeProbability:.7,originalEvidenceSha256:"a".repeat(64)});
function receipt(s,changes={}){
  const r={...witnessRequest(s),witnessId:trust.witnessId,witnessedAt,...changes};
  return {...r,signature:sign(null,receiptMessage(r),privateKey).toString("base64")};
}
function rec(i=1){
  const forecast=f(i),sealed=sealForecast(forecast,Date.parse(sealedAt));
  return {sealed,receipt:receipt(sealed),result:{league:forecast.league,eventId:forecast.eventId,homeId:forecast.homeId,awayId:forecast.awayId,originalStart:start,actualStart:"2025-12-20T23:05:00.000Z",scheduleUnchanged:true,status:"completed",finalAt,homeScore:4,awayScore:3,winnerId:"home",source:"https://api-web.nhle.com/v1/gamecenter/synthetic/boxscore",evidenceSha256:"b".repeat(64),reviewed:true}};
}
const bundle=(records=[],n=records.length)=>({mode:"synthetic",asOf,cohort:Array.from({length:n},(_,i)=>({league:"NHL",eventId:f(i+1).eventId,start})),records});
test("fresh seal is salted and public witness request reveals no forecast or private identifiers",()=>{
  const a=sealForecast(f(),Date.parse(sealedAt)),b=sealForecast(f(),Date.parse(sealedAt));
  assert.notEqual(a.commitment,b.commitment);assert.equal(verifySeal(a),true);
  assert.deepEqual(Object.keys(witnessRequest(a)).sort(),["commitment","version"]);
  assert.throws(()=>sealForecast({...f(),wallet:"0xabc"},Date.parse(sealedAt)));
  assert.throws(()=>sealForecast({...f(),homeId:"0x"+"a".repeat(40)},Date.parse(sealedAt)));
});
test("seal rejects backfill, future forecast, invalid dates and unsupported contracts",()=>{
  assert.throws(()=>sealForecast(f(),Date.parse(start)));
  assert.throws(()=>sealForecast(f(),Date.parse(freezeAt)-1));
  for(const x of [{...f(),start:"2025-02-30T00:00:00.000Z"},{...f(),homeProbability:1.1},{...f(),rules:"regulation-only"},{...f(),awayId:"home"}])assert.throws(()=>sealForecast(x,Date.parse(sealedAt)));
});
test("forecast or timestamp tampering breaks commitment",()=>{
  const r=rec();assert.throws(()=>verifySeal({...r.sealed,forecast:{...r.sealed.forecast,homeProbability:.99}}),/Commitment mismatch/);
  assert.throws(()=>verifySeal({...r.sealed,sealedAt:witnessedAt}),/Commitment mismatch/);
});
test("independent receipt requires pinned key and exact committed record",()=>{
  const r=rec();assert.equal(verifyReceipt(r.sealed,r.receipt,trust,Date.parse(asOf)),true);
  assert.throws(()=>verifyReceipt(r.sealed,{...r.receipt,witnessedAt:"2025-12-20T22:10:00.000Z"},trust,Date.parse(asOf)),/signature invalid/);
  assert.throws(()=>verifyReceipt(rec().sealed,r.receipt,trust,Date.parse(asOf)));
  const other=generateKeyPairSync("ed25519").publicKey.export({type:"spki",format:"pem"});
  assert.throws(()=>verifyReceipt(r.sealed,r.receipt,{...trust,publicKeyPem:other},Date.parse(asOf)));
});
test("even valid signatures after start or before seal are rejected",()=>{
  const r=rec();
  for(const t of [start,freezeAt])assert.throws(()=>verifyReceipt(r.sealed,receipt(r.sealed,{witnessedAt:t}),trust,Date.parse(asOf)),/Witness time/);
});
test("score only matched completed reviewed outcomes; coverage includes missing cohort members",()=>{
  const r=rec(),x=evaluateLedger(bundle([r],2),trust,Date.parse(asOf));
  assert.equal(x.expected,2);assert.equal(x.eligible,1);assert.equal(x.coverage,.5);
  assert.ok(Math.abs(x.overall.brier-.09)<1e-12);
  assert.ok(Math.abs(x.overall.logLoss+Math.log(.7))<1e-12);
  assert.equal(x.excluded["missing-record"],1);assert.equal(x.byLeague.NHL.metrics.n,1);
  assert.equal(x.overall.bins[7].observedRate,null);assert.equal(x.productionEnabled,false);assert.equal(x.realAccuracyValidated,false);
});
test("absent, invalid and tampered witness records never score",()=>{
  const a=rec(1),b=rec(2);a.receipt=null;b.receipt.signature="fake";
  const x=evaluateLedger(bundle([a,b]),trust,Date.parse(asOf));assert.equal(x.eligible,0);assert.equal(x.overall,null);assert.equal(x.excluded["missing-or-invalid-independent-receipt"],2);
});
test("reject ambiguous results and changed schedules instead of guessing or grading ties",()=>{
  const changes=[{status:"void"},{scheduleUnchanged:false},{actualStart:freezeAt},{winnerId:"away"},{homeScore:3},{source:"https://api-web.nhle.com.evil.invalid/x"},{reviewed:false},{eventId:"different"},{finalAt:"2025-12-22T00:00:00.000Z"},{awayId:"other"}];
  const records=changes.map((change,i)=>{const r=rec(i+1);return {...r,result:{...r.result,...change}}});
  const x=evaluateLedger(bundle(records),trust,Date.parse(asOf));assert.equal(x.eligible,0);assert.equal(x.excluded["missing-or-unverified-result"],10);
});
test("duplicate or outside-cohort record fails entire evaluation",()=>{
  assert.throws(()=>evaluateLedger(bundle([rec(),rec()],2),trust,Date.parse(asOf)),/Duplicate/);
  assert.throws(()=>evaluateLedger(bundle([rec(2)],1),trust,Date.parse(asOf)),/unexpected/);
  const b=bundle([rec()],1);b.cohort.push(b.cohort[0]);assert.throws(()=>evaluateLedger(b,trust,Date.parse(asOf)),/Duplicate/);
});
test("synthetic excellent performance never becomes production eligible",()=>{
  const records=Array.from({length:100},(_,i)=>rec(i+1));
  const x=evaluateLedger(bundle(records),trust,Date.parse(asOf));
  assert.equal(x.eligible,100);assert.equal(x.overall.bins[7].observedRate,1);
  assert.equal(x.realAccuracyValidated,false);assert.equal(x.productionEnabled,false);
});
test("future as-of is rejected and empty cohort cannot fabricate scores",()=>{
  assert.throws(()=>evaluateLedger({...bundle(),asOf:"2099-01-01T00:00:00.000Z"},trust,Date.parse(asOf)));
  const r=evaluateLedger(bundle(),trust,Date.parse(asOf));assert.equal(r.coverage,0);assert.equal(r.overall,null);
});
test("aggregate results do not claim independent cohort registration or source authentication",()=>{
  const x=evaluateLedger({...bundle([rec()]),mode:"shadow"},trust,Date.parse(asOf));
  assert.equal(x.byModelVersion["original-test"].n,1);
  assert.equal(x.cohortIndependentlyRegistered,false);
  assert.equal(x.sourceAuthenticityVerified,false);
  assert.equal(x.realAccuracyValidated,false);
});
test("CLI writes a new private seal only once, emitting commitment only",async()=>{
  const {mkdtemp,writeFile,readFile,stat,rm}=await import("node:fs/promises");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const {spawnSync}=await import("node:child_process");
  const {fileURLToPath}=await import("node:url");
  const dir=await mkdtemp(join(tmpdir(),"imd-learning-test-"));
  try{
    const now=Date.now(),input=join(dir,"forecast.json"),output=join(dir,"private.json");
    await writeFile(input,JSON.stringify({...f(),start:new Date(now+3600000).toISOString(),freezeAt:new Date(now-60000).toISOString()}));
    const cli=fileURLToPath(new URL("../research/learning-ledger-cli.mjs",import.meta.url));
    const run=()=>spawnSync(process.execPath,[cli,"seal",input,output],{encoding:"utf8"});
    const a=run();assert.equal(a.status,0,a.stderr);
    const pub=JSON.parse(a.stdout),original=await readFile(output,"utf8");
    assert.deepEqual(Object.keys(pub).sort(),["commitment","version"]);assert.equal(pub.commitment,JSON.parse(original).commitment);
    if(process.platform!=="win32")assert.equal((await stat(output)).mode&0o777,0o600);
    assert.notEqual(run().status,0);assert.equal(await readFile(output,"utf8"),original);
  }finally{await rm(dir,{recursive:true,force:true});}
});
