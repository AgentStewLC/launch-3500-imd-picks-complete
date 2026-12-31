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
