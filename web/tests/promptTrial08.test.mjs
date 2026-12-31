import test from 'node:test'
import assert from 'node:assert/strict'
import {envelope} from '../server/marketBridge.mjs'
import {namesByMarket} from '../server/marketResearch.mjs'
import {build} from 'esbuild'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
const languages=['en','de','fr','es','ru','ja','zh','pt','it','th','en-NG','pcm','hi']
function measure(input){
 const body=JSON.stringify(input)
 assert.ok(body.length<=6999)
 assert.ok(Buffer.byteLength(body)<=16384)
 assert.equal(input.steps.length,3)
 for(const step of input.steps){
  assert.ok(step.objective.length<=3000)
  assert.ok(input.objective.length+step.objective.length+400<=8000)
 }
 assert.deepEqual(input.outputs.map(o=>o.path),['artifacts/report.md','artifacts/report.json'])
 return body.length
}
test('preserve FIN/2 and the order recovery delimiter across sizes, languages and horizons',()=>{
 const longest=Object.keys(namesByMarket.stocks).sort((a,b)=>namesByMarket.stocks[b].length-namesByMarket.stocks[a].length).slice(0,3)
 for(const category of ['crypto','stocks']){
  let max=0,count=0
  for(const language of languages)for(const days of [1,7,30,90,365])for(const n of [1,2,3]){
   const ids=(category==='crypto'?['DOGE','SHIB','PEPE']:longest).slice(0,n)
   const input=envelope({category,ids,days,language})
   const original=input.objective.match(/\. (\{"format":"FIN\/2",.*?\})\. Treat /)?.[1]
   assert.deepEqual(JSON.parse(original),{format:'FIN/2',category,ids,days,language})
   const [a,b,v]=input.steps.map(s=>s.objective)
   assert.ok(input.objective.includes('For '+days+'d prioritize '))
   assert.match(a,/UTC evidence cutoff/)
   assert.match(b,category==='crypto'?/vesting vs demand/:/as-filed margins/)
   assert.match(v,/Keep dissent/)
   assert.match(v,/Never use HOLD for missing evidence/)
   max=Math.max(max,measure(input));count++
  }
  console.log(category,count,max)
 }
})
test('sports trial preserves 1–14 distinct events and report output paths',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'imd08-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),contents:'export {jobBody,validatePayload,eventsOfBody} from "./src/orders"',loader:'ts'},platform:'node',format:'esm',bundle:true,write:false,logLevel:'error',loader:{'.woff2':'empty','.webp':'empty','.jpg':'empty','.css':'empty'}})
 const f=join(dir,'trial.mjs');writeFileSync(f,bundle.outputFiles[0].text)
 const {jobBody,validatePayload,eventsOfBody}=await import(pathToFileURL(f).href)
 let count=0,max=0
 for(const lang of languages)for(let n=1;n<=14;n++){
  const games=Array.from({length:n},(_,i)=>({key:'k'+String(i).padStart(2,'0'),label:'Visitors '+i+' at Hosts '+i,start:'2099-01-01T12:00:00Z',espnId:String(412300000+i),league:i%2?{name:'NHL',sport:'Hockey',path:'hockey/nhl'}:{name:'NBA',sport:'Basketball',path:'basketball/nba'}}))
  const j=jobBody(games,'','',lang)
  assert.ok(j.fits)
  assert.equal(validatePayload(j.body,n),null)
  assert.deepEqual(eventsOfBody(j.body).map(e=>e.espnId),games.map(g=>g.espnId))
  const spec=JSON.parse(j.body)
  assert.match(spec.steps[0].objective,/Before odds/)
  assert.match(spec.steps[0].objective,/official news|late news/)
  assert.match(spec.steps[2].objective,/lower-bound full-win/)
  max=Math.max(max,measure(spec));count++
 }
 console.log('sports',count,max)
})
import {winnerBrier,returnLoss} from '../server/trialScores.mjs'
test('score only coherent distributions, keeping returns separate from sentiment',()=>{
 assert.equal(winnerBrier([0,1,0],1),0)
 assert.equal(winnerBrier([.5,.5],0),.5)
 assert.throws(()=>winnerBrier([.8,.7,.5],0))
 const flat=Array(11).fill(0)
 assert.deepEqual(returnLoss(flat,0,.1),{raw:0,scaled:0})
 assert.ok(Math.abs(returnLoss(flat,-.1,.1).scaled-1)<1e-9)
 assert.throws(()=>returnLoss(flat,null,.1))
 assert.throws(()=>returnLoss([1,...flat.slice(1)],0,.1))
})
