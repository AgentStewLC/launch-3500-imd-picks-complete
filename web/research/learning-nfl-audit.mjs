// Three-outcome descriptive evaluation, isolated from binary calibration and production.
import {pushDistribution} from "./learning-chain-evidence.mjs";
import {reviewedSelection} from "./learning-original-selection.mjs";
const must=(c,m)=>{if(!c)throw Error(m);};
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const near=(a,b)=>Math.abs(a-b)<=1e-6;
const validLine=n=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=1000&&Number.isInteger(n*2);
const signed=/^(.*) ([+-]\d+(?:\.\d+)?)$/;
export function scoreNFLPrimary(original,f,result,review,winnerReview,slot="primary"){
  must(f.league==="NFL"&&f.rules==="completed-nfl-full-game-home-away-tie","NFL forecast required");
  must(exact(review,["marketId","outcomeId","identityAndRulesReviewed"])&&review.identityAndRulesReviewed===true,"Explicit primary review required");
  const r=original.report.reports.find(r=>r.event.id===f.eventId);
  const selected=reviewedSelection(r,review,slot);
  must(selected?.marketId===review.marketId&&selected.outcomeId===review.outcomeId,"Original selection mismatch");
  const matching=r.markets.filter(m=>m.id===review.marketId);
  must(matching.length===1,"Ambiguous primary market");
  const m=matching[0],os=m.outcomes;
  must(Array.isArray(os)&&os.length===2&&os.every(o=>typeof o.id==="string"&&o.id.length>0)&&os[0].id!==os[1].id,"Ambiguous primary outcomes");
  const pick=os.find(o=>o.id===review.outcomeId);must(pick,"Missing primary outcome");
  const [p1,p2]=os.map(pushDistribution);
  must(near(p1.win,p2.loss)&&near(p1.loss,p2.win)&&near(p1.push,p2.push),"Contradictory primary probabilities");
  const p=pushDistribution(pick),h=result.homeScore,a=result.awayScore;
  let margin,kind=m.kind;
  if(["winner","moneyline"].includes(kind)){
    must(m.id===winnerReview.marketId&&m.line==null,"Primary winner must be the same reviewed contract");
    must([f.homeOutcomeId,f.awayOutcomeId].includes(pick.id),"Unknown winner");
    margin=pick.id===f.homeOutcomeId?h-a:a-h;kind="moneyline";
  }else{
    must(String(m.period).trim().toLowerCase()==="full game including overtime"&&m.unit==="points"&&validLine(m.line),"Unsupported NFL market");
    if(kind==="spread"||kind==="point-spread"){
      must(m.label==="Spread"&&m.settlement==="Final game including overtime; handicap added to selected team score; equality pushes.","Unverified handicap settlement");
      const sides=os.map(o=>{
        const label=typeof o.label==="string"&&o.label.match(signed);
        must(label&&[f.homeOriginalLabel,f.awayOriginalLabel].includes(label[1])&&validLine(Number(label[2])),"Unverified handicap side");
        return {id:o.id,team:label[1],handicap:Number(label[2])};
      });
      must(sides[0].team!==sides[1].team&&sides[0].handicap===-sides[1].handicap&&Math.abs(sides[0].handicap)===Math.abs(m.line),"Inconsistent handicap");
      if(!Number.isInteger(m.line))must(p.push===0,"Half-point handicap cannot push");
      const s=sides.find(x=>x.id===pick.id);margin=(s.team===f.homeOriginalLabel?h-a:a-h)+s.handicap;kind="point-spread";
    }else if(kind==="total"){
      must(m.label==="Total"&&m.line>0&&!Number.isInteger(m.line)&&m.settlement==="Final game including overtime; over/under combined points; equality pushes (impossible at this half-point line)."&&p.push===0,"Unverified total settlement");
      must(os.some(o=>o.label==="Over "+m.line)&&os.some(o=>o.label==="Under "+m.line),"Unverified total sides");
      margin=pick.label==="Over "+m.line?h+a-m.line:m.line-h-a;
    }else throw Error("Unsupported primary market");
  }
  return {kind,probabilities:{win:p.win,loss:p.loss,push:p.push},actual:margin===0?"push":margin>0?"win":"loss"};
}

export function ternaryMetrics(rows,keys){
  if(!rows.length)return null;
  const counts=Object.fromEntries(keys.map(k=>[k,0]));
  let brier=0,logLoss=0,correct=0,decisions=0;
  for(const {probabilities:p,actual} of rows){
    must(keys.includes(actual)&&keys.every(k=>Number.isFinite(p[k])&&p[k]>=0&&p[k]<=1)&&near(keys.reduce((s,k)=>s+p[k],0),1),"Invalid three-outcome observation");
    counts[actual]++;
    brier+=keys.reduce((s,k)=>s+(p[k]-Number(k===actual))**2,0);
    logLoss-=Math.log(Math.max(1e-6,p[actual]));
    const best=keys.filter(k=>p[k]===Math.max(...keys.map(k=>p[k])));
    if(best.length===1){decisions++;if(best[0]===actual)correct++;}
  }
  return {n:rows.length,counts,brier:brier/rows.length,logLoss:logLoss/rows.length,correct,decisions,uniformBrier:2/3,uniformLogLoss:Math.log(3),brierDefinition:"sum-of-three-squared-errors",calibrationEnabled:false};
}
