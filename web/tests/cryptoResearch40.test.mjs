import test from 'node:test'
import assert from 'node:assert/strict'
import {envelope} from '../server/marketBridge.mjs'
const ids=['XRP','QNT','BTC']
test('40e10a56 covers all ordered assets, only the selected horizon, both artifacts and missing data',()=>{
 const request={category:'crypto',language:'fr',days:30,ids}
 const job=envelope(request)
 assert.match(job.objective,/XRP .*QNT .*BTC Bitcoin/)
 assert.match(job.objective,/Only final reviewer/)
 const [a,b,c]=job.steps.map(x=>x.objective)
 assert.match(a,/CEO\/founder posts/)
 assert.match(a,/both sides or mark unverified/)
 assert.match(b,/only selected window decides/)
 assert.match(c,/FIN\/2-PARTIAL/)
 assert.match(c,/Retain every supported call/)
 assert.match(c,/unavailable/)
 assert.match(c,/T\+days\*86400000/)
 assert.match(c,/in fr:/)
 assert.ok(job.steps.every(step=>step.skill==='research-report'))
 assert.match(envelope({...request,ids:['PEPE']}).objective,/0x69825081/)
})
test('195 expanded orders including long live venue names stay within checkout limits',()=>{
 const ids=['ABCDE','FGHIJ','KLMNO']
 const extra=new Map(ids.map(x=>[x,'Coinbase '+x+'-USD '+'字'.repeat(98)]))
 let max=0
 for(const language of ['en','fr','de','es','ja','ru','zh','hi','pcm','en-NG','it','pt','th'])
 for(const days of [1,7,30,90,365])for(const n of [1,2,3]){
  const data={category:'crypto',ids:ids.slice(0,n),days,language}
  const job=envelope(data,extra),body=JSON.stringify(job)
  max=Math.max(max,body.length)
  assert.ok(body.length<=6999 && Buffer.byteLength(body)<=16384)
  assert.ok(job.steps.every(x=>x.objective.length<=3000))
  assert.deepEqual(JSON.parse(job.objective.match(/\. (\{"format":"FIN\/2",.*?\})\. Treat /)[1]),{format:'FIN/2',...data})
 }
 console.log('Maximum expanded order',max)
})
