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
  if(/\b(?:common stock|common shares|ordinary shares?)$/i.test(get('Security Name'))&&clean(name)&&supportedStock(id,{name,market})&&!Object.hasOwn(namesByMarket.stocks,id))rows.push([id,name,market])
 }
 return rows
}
export function coinsFrom(pairs,currencies){
 const names=new Map(currencies.filter(c=>c.status==='online'&&clean(c.name)).map(c=>[c.id,c.name]))
 return pairs.flatMap(p=>{
  const id=p.base_currency
  if(!projects.has(id)||Object.hasOwn(namesByMarket.crypto,id)||!names.has(id)||p.id!==id+'-USD'||p.quote_currency!=='USD'||p.status!=='online'||p.trading_disabled||p.cancel_only||p.auction_mode||p.post_only||p.limit_only)return []
  return [[id,names.get(id),'Coinbase '+p.id]]
 })
}
const inflight=new Map()
async function load(key,read){
 async function source(url){
  const signal=AbortSignal.timeout(5000)
  const res=await fetch(url,{signal,redirect:'manual',headers:{'Accept':'*/*','User-Agent':'IMD Picks listings https://imdpicks.com'},cf:{cacheTtl:900,cacheEverything:true}})
  if(!res.ok)throw Error('HTTP '+res.status)
  return read(res.body,3500000,signal)
 }
 const issues=[]
 const problem=e=>{issues.push(/^HTTP [0-9]{3}$/.test(e.message)?e.message:e.name)}
 if(key==='crypto'){
  try{
   const [pairs,currencies]=await Promise.all(['products','currencies'].map(k=>source('https://api.exchange.coinbase.com/'+k).then(JSON.parse)))
   const rows=coinsFrom(pairs,currencies)
   if(rows.length)return rows
  }catch(e){problem(e)}
  const rows=await source('https://api.kraken.com/0/public/AssetPairs').then(JSON.parse).then(krakenFrom).catch(e=>{problem(e);return []})
  if(rows.length)return rows
 }else{
  const results=await Promise.allSettled(['nasdaqlisted','otherlisted'].map(async(file,i)=>stocksFrom(await source('https://www.nasdaqtrader.com/dynamic/SymDir/'+file+'.txt'),i===1)))
  const rows=results.flatMap(r=>{if(r.status==='fulfilled')return r.value;problem(r.reason);return []})
  if(results.some(r=>r.status==='rejected')){
   const mirrors=await Promise.allSettled(['nasdaq-listings/main/data/nasdaq-listed.csv','nyse-other-listings/main/data/nyse-listed.csv'].map(async(path,i)=>stockMirror(await source('https://raw.githubusercontent.com/datasets/'+path),i?'NYSE':'Nasdaq')))
   for(const [i,result] of mirrors.entries())if(results[i].status==='rejected'&&result.status==='fulfilled')rows.push(...result.value)
  }
  if(rows.length)return [...new Map(rows.map(r=>[r[0],r])).values()]
 }
 throw Error(issues.join(', ')||'No additions')

}
export async function directory(request,key,read){
 if(request.method!=='GET'||!['stocks','crypto'].includes(key))return new Response(null,{status:405})
 const cacheKey=new Request(new URL('/api/swarm/markets/listings/'+key,request.url))
 try{const hit=await caches.default.match(cacheKey);if(hit)return hit}catch{}
 if(!inflight.has(key))inflight.set(key,load(key,read).finally(()=>inflight.delete(key)))
 let rows
 try{rows=await inflight.get(key)}catch(error){
  return Response.json({issues:/^[A-Za-z0-9 ,]{1,300}$/.test(error.message)?error.message:'Unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})
 }
 if(!rows.length)return Response.json([],{status:503,headers:{'Cache-Control':'no-store'}})
 const response=Response.json(rows,{headers:{'Cache-Control':'public, max-age=900'}})
 try{await caches.default.put(cacheKey,response.clone())}catch{}
 return response
}

export function stockMirror(csv,market){
 const rows=[]
 for(const line of csv.split(/\r?\n/)){
  const pos=line.indexOf(','),id=line.slice(0,pos)
  if(pos<1||Object.hasOwn(namesByMarket.stocks,id))continue
  const full=line.slice(pos+1).replace(/^"|"$/g,'')
  if(!/ (Common Stock|Common Shares|Ordinary Shares?)$/i.test(full)||/depositary|preferred|warrant|acquisition corp|\b(?:test|ETF|fund|unit|trust)\b/i.test(full))continue
  const name=full.replace(/ (?:- )?(Common Stock|Common Shares|Ordinary Shares?)$/i,'').trim()
  if(clean(name)&&supportedStock(id,{name,market}))rows.push([id,name,market])
 }
 return rows
}
const krakenNames={AAVE:'Aave',AKT:'Akash Network',ANKR:'Ankr',APE:'ApeCoin',ARB:'Arbitrum',AXL:'Axelar',BAL:'Balancer',BAND:'Band Protocol',BAT:'Basic Attention Token',COMP:'Compound',COW:'CoW Protocol',DASH:'Dash',EGLD:'MultiversX',EIGEN:'EigenLayer',ENA:'Ethena',ENS:'Ethereum Name Service',ETHFI:'Ether.fi',FET:'Artificial Superintelligence Alliance',FLR:'Flare',FLOW:'Flow',GALA:'Gala',GNO:'Gnosis',IMX:'Immutable',JASMY:'JasmyCoin',JTO:'Jito',JUP:'Jupiter',KAVA:'Kava',KSM:'Kusama',LPT:'Livepeer',LRC:'Loopring',MANA:'Decentraland',MINA:'Mina',MKR:'Maker',NMR:'Numeraire',OSMO:'Osmosis',PENDLE:'Pendle',PYTH:'Pyth Network',RAY:'Raydium',RPL:'Rocket Pool',SAND:'The Sandbox',SKY:'Sky',SNX:'Synthetix',STRK:'Starknet',STX:'Stacks',SUSHI:'Sushi',TIA:'Celestia',WLD:'Worldcoin',XTZ:'Tezos',ZK:'ZKsync',ZRO:'LayerZero',ZRX:'0x'}
export function krakenFrom(data){
 if(!Array.isArray(data.error)||data.error.length)return []
 return Object.values(data.result).flatMap(pair=>{
  const id=pair.wsname?.split('/')[0]
  if(!Object.hasOwn(krakenNames,id)||Object.hasOwn(namesByMarket.crypto,id)||pair.wsname!==id+'/USD'||pair.status!=='online')return []
  return [[id,krakenNames[id],'Kraken '+pair.wsname]]
 })
}
