import {supportedStock} from '../public/discover/coverage.js'
import {namesByMarket} from './marketResearch.mjs'
// Only enable additional project identities reviewed here, never a ticker-only match from a user draft.
const projects=new Set(('ADA ATOM FET OCEAN AGIX AUDIO ANKR ACH ACS ACT ACX AERO AEVO AKT AMP ANIME API3 APE ASTR ATH AXL B3 BAL BAND BAT BCH BICO BLUR BLZ BTRST C98 CAKE CELR CGLD CHZ CLV COMP COTI COW CRO CTSI CVC CVX DAI DASH DEXT DIA DIMO DNT DOT DYDX EGLD EIGEN ENA ENS EOS ETC ETHFI FIDA FLOW FLR FORT FORTH GALA GLM GMT GNO GRT GST HFT HNT HOT ICP ICX IMX INDEX IOTX JASMY JTO JUP KAVA KEEP KNC KSM LAYER LPT LQTY LRC LSK MANA MASK MATTER MATIC METIS MINA MKR MLN MOVE MPL NCT NKN NMR OGN OMG OMNI ONT ORCA OSMO OXT PAXG PENDLE PERP POLS POLY PRIME PRO PYTH QI RAD RARE RAY REN REQ RLC RPL RSR S SAND SCRT SHDW SKL SKY SNX SOL SPA STG STORJ STRK STX SUPER SUSHI SWELL SYRUP T TIA TRB TRU UMA USDC USDT VTHO W WAXL WBTC WLD XCN XTZ YFI ZEN ZK ZRO ZRX').split(' '))
const clean=s=>typeof s==='string' && /^[\p{L}\p{N} .,()&'’+/-]{1,98}$/u.test(s)
export function stocksFrom(text,other){
 const lines=text.trim().split(/\r?\n/)
 const columns=lines.shift().split('|')
 if(columns[0]!== (other?'ACT Symbol':'Symbol') || !lines.at(-1)?.startsWith('File Creation Time'))throw Error('Incomplete directory')
 const rows=[]
 for(const line of lines){
  const fields=line.split('|'),get=k=>fields[columns.indexOf(k)]
  const id=fields[0],name=get('Security Name')?.replace(/ - (?:Class [A-Z] )?(?:Common Stock|Ordinary Shares)$/i,'').trim()
  const market=other?({N:'NYSE',A:'NYSE American'})[get('Exchange')]:'Nasdaq'
  if(get('Test Issue')!=='N'||get('ETF')!=='N'||(!other&&get('Financial Status')!=='N'))continue
  if(clean(name)&&supportedStock(id,{name,market})&&!Object.hasOwn(namesByMarket.stocks,id))rows.push([id,name,market])
 }
 return rows
}
export function coinsFrom(pairs,currencies){
 const names=new Map(currencies.filter(c=>c.status==='online'&&clean(c.name)).map(c=>[c.id,c.name]))
 return pairs.flatMap(p=>{
  const id=p.base_currency
  if(!projects.has(id)||Object.hasOwn(namesByMarket.crypto,id)||!names.has(id)||p.id!==id+'-USD'||p.quote_currency!=='USD'||p.status!=='online'||p.trading_disabled!==false||p.cancel_only||p.auction_mode||p.post_only||p.limit_only)return []
  return [[id,names.get(id),'Coinbase '+p.id]]
 })
}
const inflight=new Map()
async function load(key,read){
 async function source(url){
  const signal=AbortSignal.timeout(5000)
  const res=await fetch(url,{signal,redirect:'error',headers:{'Accept':'*/*'},cf:{cacheTtl:900,cacheEverything:true}})
  if(!res.ok)throw Error('Source unavailable')
  return read(res.body,3500000,signal)
 }
 if(key==='crypto'){
  const [pairs,currencies]=await Promise.all(['products','currencies'].map(k=>source('https://api.exchange.coinbase.com/'+k).then(JSON.parse)))
  return coinsFrom(pairs,currencies)
 }
 const results=await Promise.allSettled(['nasdaqlisted','otherlisted'].map(async(file,i)=>stocksFrom(await source('https://www.nasdaqtrader.com/dynamic/SymDir/'+file+'.txt'),i===1)))
 return results.flatMap(r=>r.status==='fulfilled'?r.value:[])
}
export async function directory(request,key,read){
 if(request.method!=='GET'||!['stocks','crypto'].includes(key))return new Response(null,{status:405})
 const cacheKey=new Request(new URL('/api/swarm/markets/listings/'+key,request.url))
 try{const hit=await caches.default.match(cacheKey);if(hit)return hit}catch{}
 if(!inflight.has(key))inflight.set(key,load(key,read).finally(()=>inflight.delete(key)))
 const rows=await inflight.get(key).catch(()=>[])
 if(!rows.length)return Response.json([],{status:503,headers:{'Cache-Control':'no-store'}})
 const response=Response.json(rows,{headers:{'Cache-Control':'public, max-age=900'}})
 try{await caches.default.put(cacheKey,response.clone())}catch{}
 return response
}
