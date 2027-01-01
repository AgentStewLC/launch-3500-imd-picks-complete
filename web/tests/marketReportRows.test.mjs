import test from 'node:test'
import assert from 'node:assert/strict'
import {paidRows} from '../src/marketReportRows.mjs'
import {exampleBundle,renderBundle} from '../public/discover/sentiment.js'
const t=x=>x
for(const category of ['stocks','crypto']){
 test(category+' paid reports preserve order, horizon and exact calls in all supported languages',()=>{
  for(const days of [1,7,30,90,365])for(const language of ['en','de','fr','es','ru','ja','zh','pt','it','th','en-NG','pcm','hi'])for(let n=1;n<=3;n++){
   const {order,report}=exampleBundle(category,t)
   order.ids=order.ids.slice(0,n)
   Object.assign(order,{days,language})
   Object.assign(report,order)
   report.rows=report.rows.slice(0,n).reverse()
   for(const row of report.rows){
    row.targetUTC=new Date(Date.parse(row.observedUTC)+days*86400000).toISOString()
    row.sentiment=row.sentiment.toLowerCase()
   }
   const result=paidRows(order,report)
   assert.deepEqual(result.report.rows.map(r=>r.id),order.ids)
   assert.deepEqual(result.report.rows.map(r=>r.sentiment),['BUY','HOLD','SELL'].slice(0,n))
   const html=renderBundle(order,result.report,t,0,'live')
   assert.equal((html.match(/<article/g)||[]).length,n)
   assert.doesNotMatch(html,/FICTIONAL EXAMPLE/)
  }
 })
 test(category+' isolates a broken selection and refuses incorrect or duplicate identities',()=>{
  const {order,report}=exampleBundle(category,t)
  report.rows[1].sources=['javascript:bad']
  const result=paidRows(order,report,'original')
  assert.deepEqual(result.partialRows.map(r=>r?.id),[order.ids[0],undefined,order.ids[2]])
  assert.equal(result.summary,'original')
  for(const bad of [{days:365},{language:'ru'},{category:'invalid'},{unavailable:true},{rows:[report.rows[0],report.rows[0]]},{rows:[{id:'foreign'}]}]){
   assert.throws(()=>paidRows(order,{...report,...bad}),/FORMAT-3/)
  }
  assert.deepEqual(paidRows(order,{unavailable:true},'original'),{order,summary:'original'})
 })
}

test('verified manifest accepts an exact JSON fence but rejects altered content',async ctx=>{
 const {build}=await import('esbuild')
 const {createHash}=await import('node:crypto')
 const {fileURLToPath}=await import('node:url')
 const {writeFileSync,mkdtempSync,rmSync}=await import('node:fs')
 const {tmpdir}=await import('node:os')
 const {join}=await import('node:path')
 const dir=mkdtempSync(join(tmpdir(),'imd-delivery-'))
 ctx.after(()=>rmSync(dir,{recursive:true,force:true}))
 const out=join(dir,'delivery.mjs')
 await build({absWorkingDir:fileURLToPath(new URL('../',import.meta.url)),entryPoints:['src/marketDelivery.mjs'],outfile:out,bundle:true,format:'esm',platform:'node'})
 const {fetchReport}=await import((await import('node:url')).pathToFileURL(out))
 const data=new Map()
 const file=(path,body)=>{
  const hash=createHash('sha256').update(body).digest('hex')
  const url='https://api.imd.fun/artifacts/'+hash
  data.set(url,body)
  return {path,url,hash}
 }
 ctx.mock.method(globalThis,'fetch',async url=>new Response(data.get(url)||'',{status:data.has(url)?200:404}))
 for(const category of ['stocks','crypto']){
  const {order,report}=exampleBundle(category,t)
  const json=file('artifacts/report.json','```json\n'+JSON.stringify(report)+'\n```')
  const md=file('artifacts/report.md','Original text')
  const manifest=file('manifest',JSON.stringify({files:[json,md]}))
  const read=()=>fetchReport(manifest.url,manifest.hash)
  const result=await read()
  assert.deepEqual(paidRows(order,result.report,result.summary).report,report)
  data.set(json.url,'{}')
  assert.deepEqual(await read(),{summary:'Original text',report:undefined})
  data.set(md.url,'bad')
  await assert.rejects(read(),/IPFS-2/)
 }
})
