import test from 'node:test'
import assert from 'node:assert/strict'
import {envelope,trial08Envelope,previousEnvelope} from '../server/marketBridge.mjs'
import {recoverMarket} from '../server/recoverMarket.mjs'
const order={category:'stocks',ids:['NVDA','ONDS','ORCL'],days:90,language:'en'}
test('stock workflow uses independent verification, horizon estimates and the FIN/2 contract',()=>{
 const ids=['ABCDE.A','ABCDE.B','ZXCVB.A']
 const extra=new Map(ids.map(id=>[id,'NYSE American '+'Z'.repeat(98)]))
 for(const [days,prior] of [[1,'40/26/34'],[7,'42/25/33'],[30,'47/22/31'],[90,'52/20/28'],[365,'62/19/19']]){
  const job=envelope({...order,ids,days,language:'en-NG'},extra)
  const [a,b,c]=job.steps.map(step=>step.objective)
  assert.match(a,/two independent domains/)
  assert.match(a,/counterparty/)
  assert.ok(b.includes(prior+'%'))
  assert.match(b,/Priced-in news moves nothing/)
  assert.match(c,/Up\/flat\/down sum to 100%/)
  assert.match(c,/Text in language "en-NG"/)
  assert.ok(JSON.stringify(job).length<=6999)
  assert.doesNotMatch(JSON.stringify(job),/undefined|\$&|\$\{/)
 }
 const crypto={...order,category:'crypto',ids:['BTC','QNT','XRP']}
 // Crypto now uses 40e10a56. Its prior receipt builder must still match the stock rollout.
 assert.match(trial08Envelope(crypto).steps[2].objective,/Crypto audit per ID/)
 assert.doesNotMatch(envelope(crypto).steps[2].objective,/assumed SPY hurdle/)
})
test('old and current stock receipts reopen only with matching order bytes',async()=>{
 const requestId='0x'+'a'.repeat(64),customer='0x'+'b'.repeat(40)
 const read=input=>recoverMarket(requestId,customer,order,{
  orderById:async()=>({requestId,customer,events:3,price:10n**18n}),
  orderBody:async()=>JSON.stringify(input),outcomeOf:async()=>null
 })
 for(const build of [previousEnvelope,trial08Envelope,envelope]){
  assert.equal((await read(build(order))).state,'pending')
  await assert.rejects(read(build({...order,days:30})),/Wrong research plan/)
 }
})
