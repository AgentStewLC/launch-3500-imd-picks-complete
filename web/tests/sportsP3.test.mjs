import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {CUES,expandP3} from '../src/sportsP3.mjs'
const dir=mkdtempSync(join(tmpdir(),'p3-'))
const moduleFile=join(dir,'test.mjs')
const out=await build({stdin:{resolveDir:fileURLToPath(new URL('../src/',import.meta.url)),contents:'export * from "./orders";export {researchTemplate} from "./researchRequest";export {purchasedEvents,outcomeEv} from "./engine/report"',loader:'ts'},bundle:true,write:false,platform:'node',format:'esm',logLevel:'error',loader:{'.woff2':'empty','.webp':'empty','.jpg':'empty','.css':'empty'}})
writeFileSync(moduleFile,out.outputFiles[0].text)
const {jobBody,researchTemplate,purchasedEvents,eventsOfBody,selectionIdOfBody,validatePayload,outcomeEv}=await import(pathToFileURL(moduleFile))
rmSync(dir,{recursive:true,force:true})
const start=new Date(Date.now()+7*86400000).toISOString()
const customers=unique=>researchTemplate(Array.from({length:14},(_,i)=>({categoryId:'football',competition:'Test',event:'Test '+i,start,sourceUrl:'https://example.org/'+(unique?i:1),market:'Total',period:'90 min',selection:'Over',line:2.25,unit:'goals',settlement:'regulation'}))).games
const scheduled=Array.from({length:14},(_,i)=>{
 const [name,path,sport]=[['NHL','hockey/nhl','Hockey'],['NBA','basketball/nba','Basketball'],['Premier League','soccer/eng.1','Soccer']][i%3]
 const espnId=String(400000001+i)
 return {key:path+':'+espnId,league:{path,name,sport},espnId,label:'Visitors '+i+' at Hosts '+i,start}
})
for(const [name,games] of [['scheduled',scheduled],['custom',customers(false)],['unique',customers(true)],['mixed',scheduled.slice(0,7).concat(customers(false).slice(0,7))]]){
 test(name+' P3: 182 size/locale combinations retain all paid terms',()=>{
 let max=0
 for(const locale of ['en','de','fr','es','ru','ja','zh','pt','it','th','en-NG','pcm','hi'])for(let n=1;n<=14;n++){
  const selected=games.slice(0,n).sort((a,b)=>a.key<b.key?-1:1)
  const j=jobBody(selected,name==='unique'?'':'Q'.repeat(280),name==='unique'?'':'football 60 54/51; football/winner 51 50/47; hockey 30 65/60',locale,2)
  const payload=JSON.parse(j.body)
  assert.match(payload.steps[0].objective,/write \.\/specialist-stats\.md/i)
  assert.match(payload.steps[1].objective,/write \.\/specialist-markets\.md/i)
  assert.match(payload.steps[1].objective,/read \.\/specialist-stats\.md/i)
  for(const name of ["stats","markets"]) assert.ok(payload.steps[2].objective.includes("./specialist-"+name+".md"))
  assert.doesNotMatch(j.body,/artifacts\/specialist-/)
  assert.deepEqual(payload.outputs.map(o=>o.path),["artifacts/report.md","artifacts/report.json"])
  for(const o of payload.outputs) assert.ok(payload.steps[2].objective.includes(o.path))
  assert.ok(j.fits&&payload.steps[0].objective.startsWith('Sports Intelligence'),[name,n,locale,j.limits.chars,j.fits].join('/'))
  assert.equal(validatePayload(j.body,n),null)
  assert.equal(selectionIdOfBody(j.body),j.slipId)
  assert.equal(eventsOfBody(j.body).length,n)
  assert.deepEqual(purchasedEvents(j.body).map(e=>[e.path,e.id,e.start,e.label,e.research]),selected.map(g=>[g.league.path,g.espnId,g.start,g.label,g.research]))
  assert.ok(payload.objective.includes('('+locale+')'))
  assert.ok(payload.objective.includes('('+(n<=4?1:n<=9?1.5:2)+' IMD plus gas)'))
  assert.match(payload.steps[2].objective,/rankedEventIds/)
  max=Math.max(max,j.limits.chars)
 }
 console.log(name,max)
 })
}
test('reject corrupt compact payloads, keep old rows and score refunds',()=>{
 assert.equal(Object.keys(CUES).length,92)
 const job=jobBody(customers(false))
 const p=JSON.parse(job.body)
 assert.match(p.objective,/Wire P3:/)
 assert.equal(expandP3(p.objective.replace(/"e":\[\[/,'"e":[[9999,')),'')
 assert.ok(validatePayload(job.body.replace('14 events.','13 events.'),14))
 assert.equal(eventsOfBody('1. [NHL] X at Y | starts '+start+' | espn hockey/nhl 401').length,1)
 assert.ok(Math.abs(outcomeEv({kind:'total',label:'Total',line:2},{p:.4,settle:{win:.4,push:.3,loss:.3}},2)-.1)<1e-8)
})
