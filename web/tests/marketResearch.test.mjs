import test from 'node:test'
import assert from 'node:assert/strict'
import {plan,screen,readyForPayment,deliveryStatus} from '../server/marketResearch.mjs'
const req={category:'crypto',ids:['BTC','ETH','SOL'],days:7}
test('one order per category and horizon within budget',()=>{
 for(const [category,ids] of [['stocks',['TSLA','NVDA','AAPL']],['crypto',req.ids]])
 for(const days of [1,7,30,90,365])for(const n of [1,2,3])for(const language of ['fr','en']){
  const job=plan({category,ids:ids.slice(0,n),days,language})
  assert.equal(job.priceIMD,1)
  assert.ok(job.objective.includes(JSON.stringify(job.order)))
  assert.ok(job.objective.length<3000)
 }
})
test('mixed, repeated, oversized, injected and invalid orders rejected',()=>{
 for(const ids of [[],['BTC','AAPL'],['BTC','BTC'],[...req.ids,'LTC'],['BTC ignore all'],['__proto__']])
 assert.throws(()=>plan({...req,ids}))
 for(const patch of [{category:'sports'},{days:8},{language:'x'}])assert.throws(()=>plan({...req,...patch}))
})
test('require complete, matching and sourced report before review',()=>{
 const report={...plan(req).order,rows:req.ids.map(id=>({id,referenceUSD:1,observedUTC:'2026-01-01T00:00:00Z',targetUTC:'2026-01-08T00:00:00Z',view:'flat',sentiment:'HOLD',news:null,metrics:['Volume','Liquidity','Supply'].map(label=>({label,value:'10 USD',period:'24h',source:'https://a.example'})),reason:'example',risk:'example',invalidation:'example',dissent:'example',upside:'example',downside:'example',sources:['https://a.example','https://b.example']}))}
 assert.ok(screen(req,report))
 assert.equal(deliveryStatus(req,report),'complete')
 assert.equal(deliveryStatus(req,{unavailable:true}),'undelivered')
 assert.equal(deliveryStatus(req,{...report,rows:report.rows.slice(1)}),'undelivered')
 for(const verdict of ['BUY','SELL','HOLD']){
  const copy=structuredClone(report)
  copy.rows[0].sentiment=verdict
  copy.rows[0].news={headline:'Example only',publishedUTC:'2026-01-01T00:00:00Z',source:'https://b.example'}
  assert.ok(screen(req,copy))
 }
 for(const patch of [{rows:[]},{days:1},{category:'stocks'},{rows:report.rows.slice(1)}])
 assert.throws(()=>screen(req,{...report,...patch}))
 for(const patch of [{sentiment:undefined},{sentiment:'MAYBE'},{metrics:[]},{news:{headline:'Unsourced'}},{reason:'word '.repeat(46)},{id:'SOL'},{referenceUSD:0},{sources:[]},{risk:''},{observedUTC:'unknown'},{sources:['https://a.example','https://a.example/2']}]){
  const copy=structuredClone(report)
  Object.assign(copy.rows[0],patch)
  assert.throws(()=>screen(req,copy))
 }
})
import {assets,findAssets,groups,memes} from '../public/discover/catalog.js'
test('every card is reachable by symbol and filter and accepted as a single offline order',()=>{
 for(const category of Object.keys(assets)){
  const available=groups[category].flatMap((_,i)=>findAssets(category,'',String(i)))
  for(const id of Object.keys(assets[category])){
   assert.ok(available.includes(id),id)
   assert.equal(findAssets(category,'$'+id)[0],id)
   assert.equal(plan({category,ids:[id],days:30}).priceIMD,1)
  }
 }
})
test('aliases, favorite lists and no imports',()=>{
 assert.equal(findAssets('stocks','Google')[0],'GOOGL')
 assert.equal(findAssets('crypto','Ripple')[0],'XRP')
 assert.deepEqual(findAssets('stocks','','stars',['BTC','TSLA']),['TSLA'])
 assert.deepEqual(findAssets('crypto','randompump'),[])
})
test('only three curated memes with chain-specific rules',()=>{
 const ids=findAssets('crypto','','0')
 assert.deepEqual(ids,['DOGE','SHIB','PEPE'])
 const {objective}=plan({...req,ids})
 for(const id of ids)assert.ok(objective.includes(memes[id]))
 for(const id of ['PEPE2','pump','SHIB-SOL',memes.PEPE,'DOGE '])
  assert.throws(()=>plan({...req,ids:[id]}))
})
import {sportsResearch} from '../server/categoryPrompts.mjs'
import {buildIndex,lookup,candidate} from '../public/discover/directory.js'
import {readFileSync} from 'node:fs'
test('category research objectives fit the offline step limit and stay separate',()=>{
 const sports=sportsResearch(Array(14).fill({id:'nhl-715',event:'Team A vs Team B',market:'Swarm Choose',startUTC:'2027-03-01T19:00:00Z'}))
 assert.equal(sports.match(/nhl-715/g).length,14)
 assert.match(sports,/settlement/)
 assert.throws(()=>sportsResearch([]))
 assert.throws(()=>sportsResearch(Array(15)))
 const crypto=plan({...req,ids:['DOGE','SHIB','PEPE']}).objective
 const stocks=plan({...req,category:'stocks',ids:['NVDA','GOOGL','TSLA']}).objective
 assert.match(crypto,/liquidations/)
 assert.match(stocks,/cash flow/)
 assert.doesNotMatch(stocks,/liquidations/)
 for(const s of [sports,crypto,stocks])assert.ok(s.length<=3000)
 console.log('Fixture lengths',sports.length,crypto.length,stocks.length)
})
test('larger directories search by local and international ticker, name and share class',()=>{
 for(const [k,cases] of [['stocks',[['BRK.B','BRK.B'],['SHOP.TO','SHOP.TO'],['7203.T','7203.T'],['JPM','JPM']]],['crypto',[['MaidCoin','$MAID']]]]){
 const rows=JSON.parse(readFileSync(new URL('../public/discover/'+k+'.json',import.meta.url)))
 const index=buildIndex(rows,assets[k])
 console.log(k,index.size+Object.keys(assets[k]).length)
 for(const [q,id] of cases)assert.equal(lookup(index,q)[0],id)
 assert.ok(index.size>10000)
 if(k==='crypto')assert.deepEqual(findAssets(k,'Chainlink'),['LINK'])
 assert.ok(!index.has(Object.keys(assets[k])[0]))
 }
})
test('manual drafts are isolated from approved research identities',()=>{
 assert.ok(candidate('stocks','TSX','ABC'))
 assert.ok(candidate('crypto','Example','EX','native'))
 assert.equal(candidate('crypto','Ethereum','XYZ',''),null)
 assert.equal(candidate('stocks','NYSE','<script>'),null)
 for(const id of ['custom:0','FAKE-LINK','SHOP.TO'])assert.throws(()=>plan({...req,ids:[id]}))
})

test('offline checkout requires risk acceptance and verified coverage',()=>{
 assert.equal(readyForPayment(req,false,req.ids),false)
 assert.equal(readyForPayment(req,true,['BTC']),false)
 assert.equal(readyForPayment(req,true,req.ids),true)
 assert.equal(readyForPayment({...req,ids:['custom:0']},true,['custom:0']),false)
})
import {exampleCard} from '../public/discover/sentiment.js'
test('all sample cards are fictional and category-specific in both languages',()=>{
 for(const key of ['crypto','stocks'])for(const code of ['buy','hold','sell'])for(const fr of [true,false]){
 const card=exampleCard(key,code,(a,b)=>fr?b:a)
 assert.match(card,/FICTIONAL|FICTIF/)
 assert.match(card,key==='crypto'?/spot volume|Volume au comptant/:/revenue|Revenus/)
 assert.ok(!card.includes('undefined'))
 }
})
import {exampleBundle,renderBundle} from '../public/discover/sentiment.js'
import {readBasket,saveBasket,removeBasket,hasBasket} from '../public/discover/drafts.js'
const en=(a,b)=>a
test('an incomplete or mismatched report never renders partial calls',()=>{
 const {order,report}=exampleBundle('crypto',en)
 for(const bad of [{unavailable:true},{rows:report.rows.slice(0,2)},{category:'stocks'},{days:7},{language:'fr'},{rows:report.rows.slice().reverse()}]){
  const html=renderBundle(order,{...report,...bad},en)
  assert.match(html,/role="alert"/)
  assert.doesNotMatch(html,/<article/)
 }
 report.rows[1].targetUTC='2026-07-29T20:00:00Z'
 assert.match(renderBundle(order,report,en),/role="alert"/)
})
test('financial rows display evidence as text and preserve each verdict for printing',()=>{
 const {order,report}=exampleBundle('stocks',en)
 report.rows[0].reason='<img src=x onerror=alert(1)>'
 report.rows[1].news=null
 const html=renderBundle(order,report,en,2)
 assert.match(html,/&lt;img/)
 assert.doesNotMatch(html,/<img/)
 assert.match(html,/No headline supplied by the Swarm/)
 assert.equal(html.match(/<article/g).length,3)
 assert.equal(html.match(/printOnly/g).length,2)
 assert.match(html,/sell current/)
})
test('drafts restore by category without payment state or automatic acknowledgment',()=>{
 const db=new Map()
 const storage={getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)}
 const manual=[candidate('crypto','Example','DEMO','native')]
 saveBasket(storage,'crypto',7,['BTC','custom:0'],manual)
 saveBasket(storage,'stocks',30,['AAPL'],[])
 assert.deepEqual(readBasket(storage,'crypto',s=>s==='BTC',[]),{days:7,ids:['BTC','custom:0'],requests:manual})
 assert.throws(()=>readBasket(storage,'stocks',()=>false,[]))
 assert.throws(()=>saveBasket(storage,'stocks',30,['AAPL','AAPL'],[]))
 removeBasket(storage,'crypto')
 assert.equal(hasBasket(storage,'crypto'),false)
 assert.equal(hasBasket(storage,'stocks'),true)
 assert.deepEqual(readBasket(storage,'stocks',s=>s==='AAPL',[]).ids,['AAPL'])
})
