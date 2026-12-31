import {candidate} from './directory.js'
const storageKey=k=>'imd.preview.basket.v1.'+k
function check(ok){if(!ok)throw Error('Invalid draft')}
function checkHeader(key,days,rows){
 check(['crypto','stocks'].includes(key)&&[1,7,30,90,365].includes(days))
 check(Array.isArray(rows)&&rows.length>0&&rows.length<=3)
}
function customRow(key,row){
 check(row&&['market','ticker','identity'].every(k=>typeof row[k]==='string'))
 const item=candidate(key,row.market,row.ticker,row.identity)
 check(item)
 return item
}
export function saveBasket(storage,key,days,ids,manual){
 checkHeader(key,days,ids)
 check(new Set(ids).size===ids.length)
 const rows=ids.map(id=>id.startsWith('custom:')?customRow(key,manual[Number(id.slice(7))]):id)
 storage.setItem(storageKey(key),JSON.stringify({key,days,rows}))
}
export function removeBasket(storage,key){storage.removeItem(storageKey(key))}
export function hasBasket(storage,key){return storage.getItem(storageKey(key))!==null}
export function readBasket(storage,key,available,manual){
 const data=JSON.parse(storage.getItem(storageKey(key)))
 check(data?.key===key)
 checkHeader(key,data.days,data.rows)
 const requests=manual.slice()
 const ids=data.rows.map(row=>{
  if(typeof row==='string'){
   check(!row.startsWith('custom:')&&available(row))
   return row
  }
  const item=customRow(key,row)
  let index=requests.findIndex(x=>x.ticker===item.ticker&&x.market===item.market&&x.identity===item.identity)
  if(index<0)index=requests.push(item)-1
  return 'custom:'+index
 })
 check(new Set(ids).size===ids.length)
 return {ids,days:data.days,requests}
}
