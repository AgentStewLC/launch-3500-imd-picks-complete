// Strictly descriptive original score-only selection evaluation; no odds, trading, or live use.
import {extractReviewedScoreMarket,pushDistribution} from "./learning-chain-evidence.mjs";
import {validateReviewedScoreIdentity} from "./learning-ledger.mjs";
import {reviewedSelection} from "./learning-original-selection.mjs";
const must=(c,m)=>{if(!c)throw Error(m);};
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const near=(x,y)=>Math.abs(x-y)<=1e-6;
const half=x=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x)<=1000&&Number.isInteger(x*2)&&!Number.isInteger(x);
const terms={
  NHL:new Set(["OT included, SO +1, no push","Full game including OT and shootout. Credit the shootout winner one goal. Win/loss on completion."]),
  NBA:new Set(["OT included, no push","Full game including OT. Win/loss on completion."]),
  NFL:new Set(["Full game including OT. Win/loss on completion."])
};
// Only the explicit full participant name or unambiguous leading city/name
// substring is admitted. Never fuzzy match, infer from outcome order or map a
// line against a different event. For "St. Louis under" exact prefix is valid.
function teamSide(label,home,away){
  const matches=[["home",home],["away",away]].filter(([,name])=>label===name||name.startsWith(label+" "));
  must(label.length>=2&&matches.length===1,"Ambiguous team label");return matches[0][0];
}
function probabilities(o){
  if(o.settle!==undefined){
    const s=pushDistribution(o);must(s.push===0,"Half point/goal cannot push");return s.win;
  }
  must(typeof o.p==="number"&&Number.isFinite(o.p)&&o.p>=0&&o.p<=1,"Invalid binary probability");return o.p;
}
export function scoreOriginalHalfLine(anchor,original,fixtureReview,result,selection,asOf,slot="primary"){
  must(exact(selection,["marketId","outcomeId","identityAndRulesReviewed"])&&typeof selection.marketId==="string"&&typeof selection.outcomeId==="string"&&selection.identityAndRulesReviewed===true,"Explicit score selection review required");
  // The supplied fixture review selects a primary identity, not a hypothetical winner.
  must(exact(fixtureReview,["league","eventId","homeId","awayId","start","marketId","identityAndRulesReviewed"])&&fixtureReview.identityAndRulesReviewed===true,"Explicit fixture identity required");
  const {report,market:m,homeName,awayName,identity}=extractReviewedScoreMarket(anchor,original,{...fixtureReview,marketId:selection.marketId});
  const selected=reviewedSelection(report,selection,slot);
  must(selected?.marketId===selection.marketId&&selected.outcomeId===selection.outcomeId,"Original score selection mismatch");
  validateReviewedScoreIdentity(identity,result,anchor.deliveredAt,asOf);
  const league=identity.league,kind=m.kind==="spread"?"point-spread":m.kind;
  must(terms[league]?.has(m.settlement)&&String(m.period).trim().toLowerCase()==="full game"&&m.unit===(league==="NHL"?"goals":"points")&&half(m.line),"Unsupported full-game non-push score contract");
  const os=m.outcomes;
  must(Array.isArray(os)&&os.length===2&&os.every(o=>typeof o?.id==="string"&&o.id.length>0&&typeof o.label==="string")&&os[0].id!==os[1].id&&os[0].label!==os[1].label,"Ambiguous score outcomes");
  const ps=os.map(probabilities);must(near(ps[0]+ps[1],1),"Inconsistent binary probabilities");
  const index=os.findIndex(o=>o.id===selection.outcomeId);must(index>=0,"Missing original outcome");
  const h=result.homeScore,a=result.awayScore;
  let margin;
  if(kind==="total"||kind==="team-total"){
    must(m.line>0,"Invalid total line");
    const teamLabel=kind==="team-total"&&typeof m.label==="string"&&m.label.match(/^(.*?)(?: team)? total$/i);
    const expectedSide=kind==="team-total"?(must(teamLabel,"Missing team-total market label"),teamSide(teamLabel[1],homeName,awayName)):null;
    if(kind==="total")must(["Game total","Total"].includes(m.label),"Unrecognized game total label");
    const sides=os.map(o=>{
      // Old score-grid syntax: Over/Under, or "Under 6.5", or "St. Louis under 3.5".
      const x=o.label.match(/^(?:(.*?) )?(Over|Under)(?: (\d+(?:\.\d+)?))?$/i);
      must(x&&(!x[3]||Number(x[3])===m.line),"Invalid or mismatched total label");
      let side=null;
      if(kind==="total"){must(!x[1],"Unexpected team in game total");}
      else if(x[1])side=teamSide(x[1],homeName,awayName);
      else {
        side=expectedSide;
      }
      return {side,direction:x[2].toLowerCase()};
    });
    must(sides[0].side===expectedSide&&sides[1].side===expectedSide&&sides[0].direction!==sides[1].direction,"Inconsistent total sides");
    const s=sides[index],score=kind==="total"?h+a:s.side==="home"?h:a;
    margin=s.direction==="over"?score-m.line:m.line-score;
  }else if(kind==="puck-line"||kind==="point-spread"){
    must(kind===(league==="NHL"?"puck-line":"point-spread")&&(kind==="puck-line"?m.label==="Puck line":["Point spread","Spread"].includes(m.label)),"Wrong sport or label for handicap");
    const sides=os.map(o=>{
      const x=o.label.match(/^(.*) ([+−-]\d+(?:\.\d+)?)$/);
      must(x,"Invalid signed handicap label");const line=Number(x[2].replace("−","-"));
      must(half(line),"Unsupported handicap line");return {side:teamSide(x[1],homeName,awayName),line};
    });
    must(sides[0].side!==sides[1].side&&sides[0].line===-sides[1].line&&Math.abs(sides[0].line)===Math.abs(m.line),"Contradictory handicap contract");
    const s=sides[index];margin=(s.side==="home"?h-a:a-h)+s.line;
  }else throw Error("Unsupported score-only market");
  must(margin!==0,"Unexpected push");
  return {league,kind,p:ps[index],y:Number(margin>0)};
}
