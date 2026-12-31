// Offline evaluation only. Missing observations must be tracked separately by the caller.
const levels=[.025,.05,.10,.25,.40,.50,.60,.75,.90,.95,.975]
export function winnerBrier(probabilities,winner){
 if(!Array.isArray(probabilities)||probabilities.length<2||!Number.isInteger(winner)||winner<0||winner>=probabilities.length)throw RangeError('Invalid outcome')
 let sum=0,score=0
 for(const [i,p] of probabilities.entries()){
  if(!Number.isFinite(p)||p<0||p>1)throw RangeError('Invalid probability')
  sum+=p
  score+=(p-Number(i===winner))**2
 }
 if(Math.abs(sum-1)>1e-8)throw RangeError('Use an exhaustive, mutually exclusive board')
 return score
}
export function returnLoss(quantiles,realized,scale){
 if(!Array.isArray(quantiles)||quantiles.length!==levels.length||!Number.isFinite(realized)||realized< -1||!Number.isFinite(scale)||scale<=0)throw RangeError('Invalid observation')
 let loss=0
 for(const [i,q] of quantiles.entries()){
  if(!Number.isFinite(q)||q< -1||q<quantiles[i-1])throw RangeError('Invalid quantiles')
  loss+=(realized-q)*(levels[i]-Number(realized<q))
 }
 const raw=2*loss/levels.length
 return {raw,scaled:raw/scale}
}
