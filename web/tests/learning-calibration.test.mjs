import test from "node:test";
import assert from "node:assert/strict";
import {exploratoryCalibration} from "../research/learning-calibration.mjs";
const day=(d,h)=>new Date(Date.UTC(2025,0,d,h)).toISOString();
function cohort(league="NHL"){
 const p=["NFL","UEFA"].includes(league)?[.9,.08,.02]:[.9,.1];
 return Array.from({length:12},(_,i)=>({league,eventId:"e"+i,start:day(i<6?1:3,20),freezeAt:day(i<6?1:3,18),finalAt:day(i<6?1:3,23),p,y:i%2}));
}
test("temperature is selected only on earlier complete events; both losses are scored on later fixtures",()=>{
 const r=cohort(),a=exploratoryCalibration(r).groups.NHL;
 assert.equal(a.status,"retrospective-exploration-only");assert.equal(a.train,6);assert.equal(a.test,6);
 assert.ok(a.temperature>1);assert.ok(a.brierDelta<0);assert.ok(a.logLossDelta<0);
 const changed=r.map((x,i)=>i<6?x:{...x,y:0});
 const b=exploratoryCalibration(changed).groups.NHL;
 assert.equal(a.temperature,b.temperature);assert.notEqual(a.brierDelta,b.brierDelta);
 assert.equal(b.productionEnabled,false);assert.equal(b.realAccuracyValidated,false);
});
test("same day or unresolved earlier outcomes never train; no future outcome leakage",()=>{
 const r=cohort();r[0].finalAt=day(3,19);
 const a=exploratoryCalibration(r).groups.NHL;assert.equal(a.status,"insufficient-exploratory-sample");assert.equal(a.excludedLateTraining,1);
 const same=cohort().map(x=>({...x,start:day(1,20),freezeAt:day(1,18),finalAt:day(1,23)}));
 assert.equal(exploratoryCalibration(same).groups.NHL.status,"insufficient-separated-days");
});
test("separate binary and three-outcome contracts including regulation draws",()=>{
 const all=["NHL","NBA","MLB","NFL","UEFA"].flatMap(cohort);
 const result=exploratoryCalibration(all);
 for(const v of Object.values(result.groups)){assert.equal(v.train,6);assert.equal(v.test,6);assert.equal(v.independentHoldout,false);}
 assert.equal(result.applyEnabled,false);
});
test("invalid vectors and duplicates fail closed",()=>{
 for(const change of [{p:[.8,.8]},{p:[NaN,.1]},{y:2},{freezeAt:day(2,1)},{finalAt:day(1,19)}]){
   const r=cohort();Object.assign(r[0],change);assert.throws(()=>exploratoryCalibration(r));
 }
 const r=cohort();r.push(r[0]);assert.throws(()=>exploratoryCalibration(r),/Duplicate/);
});
test("identity candidate is preferred when training probabilities are accurate",()=>{
 const r=cohort().map(x=>({...x,y:0}));const a=exploratoryCalibration(r).groups.NHL;
 assert.equal(a.temperature,1);assert.equal(a.brierDelta,0);assert.equal(a.logLossDelta,0);
});
