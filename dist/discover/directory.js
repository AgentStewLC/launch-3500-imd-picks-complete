// Preview references only. Never add these to the server's approved research list.
const symbolPattern=/^[$A-Za-z0-9][A-Za-z0-9.$_&-]{0,29}$/
const normalize=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
export function buildIndex(rows,featured){
 const index=new Map()
 for(const [id,name,market] of rows){
  if(!symbolPattern.test(id)||Object.hasOwn(featured,id)||index.has(id))continue
  index.set(id,{name,market,symbol:normalize(id),title:normalize(name)})
 }
 return index
}
export function lookup(index,input){
 const q=normalize(input),result=[[],[],[],[]]
 if(input.trim()&&!q)return []
 for(const [id,{symbol,title}] of index){
  if(!q||symbol===q||title===q)result[0].push(id)
  else if(symbol.startsWith(q))result[1].push(id)
  else if(title.startsWith(q))result[2].push(id)
  else if(title.includes(q)||symbol.includes(q))result[3].push(id)
 }
 return result.flat()
}
export function candidate(key,venue,symbol,identity=''){
 const market=venue.trim().toUpperCase(),ticker=symbol.trim().toUpperCase()
 if(!/^[A-Z0-9][A-Z0-9 .-]{1,28}$/.test(market)||!symbolPattern.test(ticker))return null
 if(key==='stocks')return {market,ticker,identity:''}
 if(key!=='crypto'||!/^(?:native|0x[\da-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44}|[a-zA-Z0-9:_.-]{16,130})$/.test(identity.trim()))return null
 return {market,ticker,identity:identity.trim()}
}
