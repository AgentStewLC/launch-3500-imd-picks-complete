import {validateReportHeader,validateForecast,readableForecast} from '../public/discover/reportShape.js'

// Called only after payer, completion receipt and content hash verification.
// Match by exact unique ID; never assign a row by position or infer a missing call.
export function paidRows(order,report,summary){
 const fallback=()=>{if(summary?.trim())return {order,summary};throw Error('FORMAT-3')}
 if(!report||report.unavailable||!['format','category','days','language'].every(k=>order[k]===report[k])
   ||!Array.isArray(order.ids)||!order.ids.length||order.ids.length>3||new Set(order.ids).size!==order.ids.length
   ||!Array.isArray(report.rows)||report.rows.length>order.ids.length)return fallback()
 const byId=new Map()
 for(const row of report.rows){
  if(!order.ids.includes(row?.id)||byId.has(row.id))return fallback()
  byId.set(row.id,row)
 }
 const rows=order.ids.map(id=>{
  const row=byId.get(id)
  if(!row)return null
  const copy={...row}
  // Only normalize representation, never forecasts, prices, dates or evidence.
  if(typeof copy.view==='string')copy.view=copy.view.trim().toLowerCase()
  if(typeof copy.sentiment==='string')copy.sentiment=copy.sentiment.trim().toUpperCase()
  try{validateReportHeader({...order,ids:[id]},{...report,rows:[copy]});validateForecast(order,copy,id);return copy}catch{return null}
 })
 if(rows.every(Boolean)){
  const full={...report,rows}
  validateReportHeader(order,full)
  const needsReview=rows.some(row=>readableForecast(order,row,row.id).evidenceIncomplete)
  return {order,report:full,...(needsReview&&summary?.trim()?{originalResearch:summary}:{})}
 }
 if(!rows.some(Boolean))return fallback()
 return {order,partialRows:rows,summary}
}
