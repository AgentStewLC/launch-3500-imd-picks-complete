import test from 'node:test'
import assert from 'node:assert/strict'
import {plan,screen} from '../server/marketResearch.mjs'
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
 const report={...plan(req).order,rows:req.ids.map(id=>({id,referenceUSD:1,observedUTC:'2026-01-01T00:00:00Z',targetUTC:'2026-01-08T00:00:00Z',view:'flat',reason:'example',risk:'example',invalidation:'example',dissent:'example',upside:'example',downside:'example',sources:['https://a.example','https://b.example']}))}
 assert.ok(screen(req,report))
 for(const patch of [{rows:[]},{days:1},{category:'stocks'},{rows:report.rows.slice(1)}])
 assert.throws(()=>screen(req,{...report,...patch}))
 for(const patch of [{id:'SOL'},{referenceUSD:0},{sources:[]},{risk:''},{observedUTC:'unknown'},{sources:['https://a.example','https://a.example/2']}]){
  const copy=structuredClone(report)
  Object.assign(copy.rows[0],patch)
  assert.throws(()=>screen(req,copy))
 }
})
