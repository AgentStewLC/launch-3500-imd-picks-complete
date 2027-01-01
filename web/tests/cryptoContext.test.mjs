import test from 'node:test'
import assert from 'node:assert/strict'
import {envelope,trial08Envelope,legacyEnvelope,previousEnvelope} from '../server/marketBridge.mjs'
import {recoverMarket} from '../server/recoverMarket.mjs'
import {exampleBundle,renderBundle} from '../public/discover/sentiment.js'
const request={category:'crypto',ids:['XRP','QNT','BTC'],language:'en',days:30}
test('crypto reviewers reconcile float, institutional evidence and dates and equity jobs audit corporate catalysts',()=>{
 const job=envelope(request)
 assert.match(job.steps[1].objective,/burned, locked, circulating/)
 assert.match(job.steps[1].objective,/ISO 20022/)
 assert.match(job.steps[1].objective,/effective and rollout/)
 assert.match(job.steps[2].objective,/never raw totalSupply/)
 assert.match(job.steps[2].objective,/before setting news null/)
 const stock={...request,category:'stocks',ids:['AAPL']}
 assert.match(envelope(stock).steps[1].objective,/recognized revenue/)
 assert.match(envelope(stock).steps[2].objective,/cash flow per share/)
 assert.deepEqual(previousEnvelope(stock),legacyEnvelope(stock))
})
test('previous receipts remain exact and mismatched crypto orders fail',async()=>{
 const customer='0x'+'c'.repeat(40),requestId='0x'+'d'.repeat(64)
 const read=input=>recoverMarket(requestId,customer,request,{orderById:async()=>({customer,requestId,price:10n**18n,events:3}),orderBody:async()=>JSON.stringify(input),outcomeOf:async()=>null})
 for(const build of [legacyEnvelope,previousEnvelope,trial08Envelope,envelope]){
  assert.equal((await read(build(request))).state,'pending')
  await assert.rejects(read(build({...request,days:90})),/Wrong research plan/)
 }
})
test('legacy QNT context is sourced and original calls stay unchanged on screen and in PDF panels',()=>{
 const en=x=>x,{order,report}=exampleBundle('crypto',en)
 order.ids=['QNT']
 const row={...report.rows[2],id:'QNT',news:null,observedUTC:'2026-12-31T22:15:33Z',targetUTC:'2027-01-30T22:15:33Z'}
 report.rows=[row]
 row.metrics[2]={...row.metrics[2],label:'Contract totalSupply reading',value:'45467000 QNT'}
 row.sources.push('https://www.theclearinghouse.org/payment-systems/Articles/2026/09/The-Clearing-House-Partners-with-Quant-to-Advance-the--On-Chain-Money-Initiative')
 const original=JSON.stringify(report)
 const draw=()=>renderBundle(order,report,en,0,'live')
 const html=draw()
 for(const s of ['14,820,000','45467000','The Clearing House','ISO/TC 307','FedNow','GENIUS','sell current','coindesk.com'])assert.ok(html.includes(s),s)
 assert.doesNotMatch(html,/No material news/)
 assert.equal(JSON.stringify(report),original)
 row.sources.pop()
 assert.doesNotMatch(draw(),/The Clearing House/)
 row.observedUTC='2027-02-01T00:00:00Z'
 row.targetUTC='2027-03-03T00:00:00Z'
 assert.doesNotMatch(draw(),/14,820,000|GENIUS/)
})
