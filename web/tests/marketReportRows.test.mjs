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
 test(category+' preserves all original forecasts when supplemental evidence is incomplete',()=>{
  for(const language of ['en','de','fr','es','ru','ja','zh','pt','it','th','en-NG','pcm','hi'])for(let n=1;n<=3;n++){
   const {order,report}=exampleBundle(category,t)
   order.ids=order.ids.slice(0,n);order.language=report.language=language
   report.rows=report.rows.slice(0,n).reverse()
   const corrupt=report.rows[0]
   corrupt.sources=['javascript:bad','https://valid.example/source']
   corrupt.metrics=[{label:'Invalid metric',value:'500',period:'2026',source:'javascript:bad'},null]
   corrupt.news={headline:'Invalid headline',source:'javascript:bad',publishedUTC:corrupt.observedUTC}
   delete corrupt.risk
   corrupt.reason='Original reason '+('extended '.repeat(50))
   const original=JSON.stringify(report)
   const result=paidRows(order,report,'Original research')
   assert.equal(result.report.rows.length,n)
   assert.equal(result.originalResearch,'Original research')
   assert.deepEqual(result.report.rows.map(r=>r.sentiment),['BUY','HOLD','SELL'].slice(0,n))
   assert.deepEqual(result.report.rows.map(r=>r.view),['up','flat','down'].slice(0,n))
   assert.equal(JSON.stringify(report),original)
   const html=renderBundle(order,result.report,t,0,'live')
   assert.equal((html.match(/<article/g)||[]).length,n)
   assert.match(html,/Evidence needs review/)
   assert.match(html,/Original reason extended/)
   assert.match(html,/Not supplied or invalid in original research/)
   assert.doesNotMatch(html,/javascript:bad|Invalid metric|Invalid headline|Incomplete report/)
   assert.match(html,/https:\/\/valid.example\/source/)
   assert.equal(JSON.stringify(report),original)
   assert.match(renderBundle(order,result.report,t,0,true),/Incomplete report/)
  }
 })
 test(category+' isolates a broken selection and refuses incorrect or duplicate identities',()=>{
  const {order,report}=exampleBundle(category,t)
  report.rows[1].view='invalid'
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

// Exercise the real finance canvas PDF writer with DOM/canvas stand-ins. The
// report card fields are extracted from the exact HTML generated by the reader.
test('both finance PDFs retain every original forecast and the evidence warning with zero metrics',async ctx=>{
 const {downloadPDF}=await import('../public/discover/marketPDF.js')
 const draws=[]
 const textContent=s=>s.replace(/<[^>]*>/g,'').replaceAll('&amp;','&')
 const one=s=>({textContent:textContent(s)})
 const tag=(s,name)=>s.match(new RegExp('<'+name+'[^>]*>([\\s\\S]*?)</'+name+'>'))?.[1]||''
 const brief=s=>({querySelector:()=>one(tag(s,'b')),lastChild:one(s.replace(/<b>[\s\S]*?<\/b>/,'')),textContent:textContent(s)})
 const element=s=>({querySelector:q=>one(tag(s,q==='h2,strong'?(s.includes('<h2>')?'h2':'strong'):q))})
 const card=s=>{
  const lead=(s.match(/<div class="lead">([\s\S]*?)<\/div><\/div>/)?.[1]||'').split('</div>').filter(x=>x.includes('<span>')).map(element)
  const evidence=tag(s,'details'),ps=[...evidence.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(m=>({cloneNode:()=>({textContent:textContent(m[1]),querySelectorAll:()=>[]})}))
  const briefs=x=>[...x.matchAll(/<div class="brief"[^>]*>([\s\S]*?)<\/div>/g)].map(m=>brief(m[1]))
  return {dataset:{},matches:q=>q==='.sentiment'||q==='.sell'&&s.includes('>Sell<')||q==='.hold'&&s.includes('>Hold<'),
   querySelector:q=>q==='details'?{querySelector:()=>one(tag(evidence,'summary')),querySelectorAll:q=>q==='p'?ps:briefs(evidence)}:q==='.stock-identity span'?null:q==='h3+p'?one(s.match(/<h3>.*?<\/h3><p>(.*?)<\/p>/)?.[1]||''):one(tag(s,q==='.row b'?'b':q)),
   querySelectorAll:q=>q==='.lead>div'?lead:q==='.figures>div'?[]:briefs(s.split('<details')[0])}
 }
 const canvas={getContext:()=>({measureText:s=>({width:s.length*5}),scale(){},beginPath(){},roundRect(){},fill(){},fillText:s=>draws.push(String(s))}),toDataURL:()=> 'data:image/jpeg;base64,AAAA'}
 ctx.mock.method(globalThis,'setTimeout',()=>0)
 ctx.mock.method(URL,'createObjectURL',()=> 'blob:test')
 ctx.mock.method(URL,'revokeObjectURL',()=>{})
 const former=globalThis.document
 globalThis.document={createElement:tag=>tag==='canvas'?canvas:{click(){},remove(){}},body:{append(){}}}
 ctx.after(()=>{globalThis.document=former})
 for(const category of ['stocks','crypto']){
  const {order,report}=exampleBundle(category,t)
  for(const row of report.rows){row.metrics=[];row.sources=[];row.news=null}
  const html=renderBundle(order,paidRows(order,report).report,t,0,'live')
  const articles=[...html.matchAll(/<article[^>]*>([\s\S]*?)<\/article>/g)].map(m=>card(m[1]))
  draws.length=0
  downloadPDF({querySelectorAll:()=>articles},'IMD SWARM',category,order.ids,'0x1234')
  for(const call of ['Buy','Hold','Sell','Evidence needs review',...order.ids])assert.ok(draws.includes(call),call)
 }
})
