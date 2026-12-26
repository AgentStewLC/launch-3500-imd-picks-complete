// Offline descriptive research only; no live forecasts, artifact export or production fitting.
// Fit one fixed-grid temperature to strictly earlier outcomes, separately by league/contract.
const grids=Object.freeze([1,1.25,1.5,2,3,4]);
export const calibrationLeagues=Object.freeze(["NHL","NBA","MLB","NFL","UEFA"]);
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
export function exploratoryCalibration(rows){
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

