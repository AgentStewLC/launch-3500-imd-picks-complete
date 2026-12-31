import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../public/_worker.js'
import {envelope} from '../server/marketBridge.mjs'
import {assets} from '../public/discover/catalog.js'
const url='https://test.example/api/swarm/markets/check'
const ask=data=>worker.fetch(new Request(url,{method:'POST',headers:{origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify(data)}))
const data={category:'crypto',ids:['DOGE','SHIB','PEPE'],language:'en',days:365,ack:true}
test('bounded plans for all featured assets',()=>{
 for(const category of Object.keys(assets))for(const id of Object.keys(assets[category]))assert.equal(envelope({...data,category,ids:[id]}).steps.length,3)
})
test('worker only runs preflight and discloses no prompts',async t=>{
 // Unknown tickers consult the live directory before rejection. Supply a deterministic listing snapshot.
 const original=globalThis.caches
 globalThis.caches={default:{match:async req=>req.url.endsWith('/listings/crypto')?Response.json([['XYZ','Example','Venue']]):undefined}}
 t.after(()=>{if(original===undefined)delete globalThis.caches;else globalThis.caches=original})
 const calls=[]
 t.mock.method(globalThis,'fetch',async (url,opt)=>{
 calls.push(url.split('/').at(-1))
 if(url.endsWith('/capacity'))return Response.json({mode:'atomic',accepting:true,queue:0,maxOpen:5,reasons:[],at:Date.now()})
 assert.equal(JSON.parse(opt.body).input.steps.length,3)
 return Response.json({action:'job.open',kind:'chain',blockers:[],plan:[1,2,3].map(stage=>({stage,skill:'research-report',title:'secret'}))})
 })
 for(const change of [{ack:false},{ids:['BTC','AAPL']},{ids:['BTC','BTC']},{objective:'inject'},{ids:['custom:1']}])assert.equal((await ask({...data,...change})).status,422)
 assert.deepEqual(calls,[])
 for(const request of [data,{...data,category:'stocks',ids:['AAPL'],language:'fr'}])assert.deepEqual(await (await ask(request)).json(),{admission:true,capacity:true,checkout:false})
 assert.deepEqual(calls.sort(),['capacity','capacity','check','check'])
})
import {exampleBundle,renderBundle} from '../public/discover/sentiment.js'
test('local reports must match draft and cannot claim verified status',()=>{
 const t=en=>en
 const {order,report}=exampleBundle('stocks',t)
 report.rows[0].reason='<script>alert(1)</script>'
 const html=renderBundle(order,report,t,0,true)
 assert.equal(html.match(/LOCAL FILE · UNVERIFIED/g).length,3)
 assert.doesNotMatch(html,/Swarm sentiment|<script>|printOnly/)
 for(const change of [{category:'crypto'},{language:'fr'},{days:7},{ids:order.ids.slice().reverse()}])assert.match(renderBundle({...order,...change},report,t,0,true),/Incomplete report/)
})
import {recoverMarket} from '../server/recoverMarket.mjs'
test('recover a committed market order without repaying or using unverified sibling JSON',async()=>{
 const customer='0x'+'a'.repeat(40),requestId='0x'+'b'.repeat(64)
 const selection={category:'stocks',ids:['AAPL'],days:30,language:'en'}
 const {report}=exampleBundle('stocks',en=>en)
 report.rows=[{...report.rows[0],id:'AAPL'}]
 delete report.ids
 const outcome={status:0,resultHash:requestId,uri:'ipfs://test'}
 const name='artifacts/report.json'
 const delivery={hashOk:true,manifest:[{path:name}],artifacts:[{name,ok:true}],bodies:{[name]:JSON.stringify(report)}}
 const run=(override={})=>recoverMarket(requestId,customer,selection,{
  orderById:async()=>({customer,requestId,price:10n**18n,events:1}),
  orderBody:async()=>JSON.stringify(envelope(selection)),outcomeOf:async()=>outcome,
  fetchReport:async()=>delivery,...override
 })
 assert.equal((await run()).state,'awaiting-evidence-review')
 assert.equal((await run({outcomeOf:async()=>null})).state,'pending')
 await assert.rejects(run({orderBody:async()=>'{}'}))
 await assert.rejects(run({orderById:async()=>({customer:'0x'+'c'.repeat(40)})}))
 for(const change of [{hashOk:false},{missing:[name]},{artifacts:[]},{artifacts:[{name,ok:false}]},{bodies:{[name]:'{}'}}])
  assert.deepEqual(await run({fetchReport:async()=>({...delivery,...change})}),{state:'undelivered'})
})
test('live preparation requires accepting atomic checkout and an admitted three-stage job',async t=>{
 const request={category:'stocks',ids:['JPM','NVDA','BRK.B'],days:30,language:'en',ack:true}
 const call=()=>worker.fetch(new Request(url.replace('/check','/prepare'),{method:'POST',headers:{origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify(request)}))
 let mode='atomic',accepting=true
 t.mock.method(globalThis,'fetch',async u=>Response.json(u.endsWith('/capacity')?{mode,accepting,queue:0,maxOpen:5,reasons:[],at:Date.now()}:{action:'job.open',kind:'chain',blockers:[],plan:[1,2,3].map(stage=>({stage,skill:'research-report',title:'stage'}))}))
 assert.deepEqual(JSON.parse((await (await call()).json()).body),envelope(request))
 accepting=false
 assert.equal((await call()).status,503)
 mode='escrow';accepting=true
 assert.equal((await call()).status,503)
})
