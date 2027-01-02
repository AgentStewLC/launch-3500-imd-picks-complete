// Shape and order consistency only. Does not establish source authenticity.
function check(ok){if(!ok)throw Error('Invalid financial report')}
export function validateReportHeader(order,report){
 check(order.format==='FIN/2'&&['stocks','crypto'].includes(order.category))
 check(["en", "de", "fr", "es", "ru", "ja", "zh", "pt", "it", "th", "en-NG", "pcm", "hi"].includes(order.language)&&[1,7,30,90,365].includes(order.days))
 check(Array.isArray(order.ids)&&order.ids.length>0&&order.ids.length<=3)
 check(order.ids.every(id=>typeof id==='string'&&id.trim())&&new Set(order.ids).size===order.ids.length)
 check(!report.unavailable)
 for(const k of ['format','category','days','language'])check(order[k]===report[k])
 check(Array.isArray(report.rows)&&report.rows.length===order.ids.length)
 return true
}
// Forecast identity and horizon are non-negotiable; supplemental evidence is not a forecast.
export function validateForecast(order,row,id){
  check(row?.id===id&&['up','flat','down'].includes(row.view))
  check(['BUY','HOLD','SELL'].includes(row.sentiment))
  check(Number.isFinite(row.referenceUSD)&&row.referenceUSD>0)
  for(const k of ['observedUTC','targetUTC'])check(typeof row[k]==='string'&&row[k].endsWith('Z')&&Number.isFinite(Date.parse(row[k])))
  const elapsed=Date.parse(row.targetUTC)-Date.parse(row.observedUTC)
  check(elapsed>0)
  if(order.category==='crypto')check(elapsed===order.days*86400000)
  return true
}
export function validateReport(order,report){
 validateReportHeader(order,report)
 for(const [i,row] of report.rows.entries()){
  validateForecast(order,row,order.ids[i])
  for(const k of ['reason','upside','downside','invalidation','risk','dissent'])check(typeof row[k]==='string'&&row[k].trim().length>0&&row[k].length<=512)
  check(Array.isArray(row.sources)&&new Set(row.sources.map(raw=>{
   check(typeof raw==='string')
   const u=new URL(raw)
   check(u.protocol==='https:'&&!u.username&&!u.password)
   return u.hostname.toLowerCase().replace(/^www\./,'').replace(/\.$/,'')
  })).size>=2)
  check(row.reason.trim().split(/\s+/).length<=45)
  const short=s=>typeof s==='string'&&s.trim().length>0&&s.length<=200
  check(Array.isArray(row.metrics)&&row.metrics.length===3)
  const labels=new Set()
  for(const m of row.metrics){
   check(short(m.label)&&short(m.value)&&/\d/.test(m.value)&&short(m.period)&&row.sources.includes(m.source))
   labels.add(m.label.trim().toLowerCase())
  }
  check(labels.size===3)
  if(row.news!==null){
   check(short(row.news?.headline)&&row.sources.includes(row.news.source))
   check(typeof row.news.publishedUTC==='string'&&row.news.publishedUTC.endsWith('Z')&&Number.isFinite(Date.parse(row.news.publishedUTC)))
  }
 }
 return true
}

// Render only after the paid delivery's identity and artifact hashes have been checked.
// A missing/bad secondary field does not erase an explicit, valid forecast.
// Never manufacture a source, metric, news item, price, or prediction.
export function readableForecast(order,row,id){
 validateForecast(order,row,id)
 let evidenceIncomplete=false
 try{validateReport({...order,ids:[id]},{...order,rows:[row]})}catch{evidenceIncomplete=true}
 const text=s=>typeof s==='string'&&s.trim()&&s.length<=4096?s:undefined
 const short=s=>typeof s==='string'&&s.trim()&&s.length<=200
 const validURL=s=>{try{const u=new URL(s);return typeof s==='string'&&u.protocol==='https:'&&!u.username&&!u.password}catch{return false}}
 const sources=Array.isArray(row.sources)?[...new Set(row.sources.filter(validURL))]:[]
 const labels=new Set()
 const metrics=(Array.isArray(row.metrics)?row.metrics:[]).filter(m=>{
  if(!m||!short(m.label)||!short(m.value)||!/[0-9]/.test(m.value)||!short(m.period)||!sources.includes(m.source))return false
  const key=m.label.trim().toLowerCase()
  if(labels.has(key))return false
  labels.add(key);return true
 })
 const validNews=row.news&&short(row.news.headline)&&sources.includes(row.news.source)&&typeof row.news.publishedUTC==='string'&&row.news.publishedUTC.endsWith('Z')&&Number.isFinite(Date.parse(row.news.publishedUTC))
 return {row:{...row,...Object.fromEntries(['reason','risk','upside','downside','invalidation','dissent'].map(k=>[k,text(row[k])])),sources,metrics,news:validNews?row.news:null},evidenceIncomplete}
}
