import {useEffect,useState} from 'react'
import {useLang,useT} from './i18n'
import {historyClient} from './config'
import {orderBody,type CheckoutOrder} from './engine/checkout'
import {eventsOfBody} from './orders'
import type {Analysis} from './swarm'
import './researchShelf.css'

const categories=['sports','crypto','stocks'] as const
type Area=typeof categories[number]
type Info={area:Area,title:string,days?:number}
type Entry=Info & {id:string}
const words:Record<string,string[]>={
 en:['All','Sports','Crypto','Stocks','This browser','No reports yet','New prediction','days'],
 de:['Alle','Sport','Krypto','Aktien','Dieser Browser','Noch keine Berichte','Neue Prognose','Tage'],
 fr:['Tout','Sports','Crypto','Actions','Ce navigateur','Aucun rapport','Nouvelle prédiction','jours'],
 es:['Todo','Deportes','Cripto','Acciones','Este navegador','Sin informes','Nueva predicción','días'],
 pt:['Tudo','Esportes','Cripto','Ações','Este navegador','Sem relatórios','Nova previsão','dias'],
 it:['Tutti','Sport','Cripto','Azioni','Questo browser','Nessun rapporto','Nuova previsione','giorni'],
 ru:['Все','Спорт','Крипто','Акции','Этот браузер','Нет отчётов','Новый прогноз','дн.'],
 zh:['全部','体育','加密货币','股票','此浏览器','暂无报告','新预测','天'],
 ja:['すべて','スポーツ','暗号資産','株式','このブラウザ','レポートなし','新規予測','日'],
 th:['ทั้งหมด','กีฬา','คริปโต','หุ้น','เบราว์เซอร์นี้','ยังไม่มีรายงาน','คาดการณ์ใหม่','วัน'],
 hi:['सभी','खेल','क्रिप्टो','शेयर','यह ब्राउज़र','कोई रिपोर्ट नहीं','नई भविष्यवाणी','दिन'],
 pcm:['All','Sports','Crypto','Stocks','Dis browser','No report yet','New prediction','days']
}
export function describeOrder(body:string):Info|undefined{
 try{
  const raw=JSON.parse(body).objective?.match(/\. (\{"format":"FIN\/2",.*?\})\. Treat /)?.[1]
  if(raw){
   const {category,ids,days}=JSON.parse(raw)
   if(['crypto','stocks'].includes(category)&&Array.isArray(ids)&&ids.length&&ids.length<=3&&ids.every(x=>typeof x==='string')&&Number.isInteger(days))
    return {area:category,title:ids.join(' · '),days}
   return
  }
 }catch{}
 if(body.includes('FIN/2'))return
 try{const games=eventsOfBody(body);if(games.length)return {area:'sports',title:games.slice(0,2).map(g=>g.label).join(' · ')+(games.length>2?' +'+(games.length-2):'')}}catch{}
}
function recent():Entry[]{
 try{
  const seen=new Set<string>()
  const rows:Entry[]=[]
  for(const r of JSON.parse(localStorage.getItem('imd.fin.orders.v1')||'[]')){
   if(!r||typeof r.id!=='string'||!/^0x[a-f0-9]{64}$/i.test(r.id)||!['crypto','stocks'].includes(r.category)||typeof r.label!=='string'||seen.has(r.id.toLowerCase()))continue
   seen.add(r.id.toLowerCase())
   rows.push({area:r.category,id:r.id.toLowerCase(),title:r.label.slice(0,160)})
  }
  return rows
 }catch{return []}
}
export function useShelf(orders:CheckoutOrder[],history?:Analysis[]){
 const [local]=useState(recent)
 const [known,setKnown]=useState<Record<string,Info>>({})
 const [filter,select]=useState<Area|'all'>('all')
 const lang=useLang(),t=useT(),w=words[lang]||words.en
 const details=new Map<string,Info>(local.map(r=>[r.id,r]))
 const wallet=new Set(orders.map(o=>o.requestId.toLowerCase()))
 for(const row of history||[]){
  const id=row.requestId.toLowerCase()
  if(!wallet.has(id))continue
  const info=describeOrder(row.body)
  if(info)details.set(id,info)
 }
 const missing=orders.filter(o=>!details.has(o.requestId.toLowerCase())&&!known[o.requestId])
 const key=orders.map(o=>o.requestId).join(':')
 useEffect(()=>{
  let stopped=false
  async function load(){
   if(!missing.length)return
   const head=await historyClient.getBlock().catch(()=>undefined)
   for(const o of missing){
    if(stopped)return
    try{
     const body=await orderBody(historyClient as never,o,head)
     const info=body&&describeOrder(body)
     if(info&&!stopped)setKnown(prev=>({...prev,[o.requestId]:info}))
    }catch{/* Keep original receipt available. */}
   }
  }
  void load()
  return ()=>{stopped=true}
 },[key,!!history])
 for(const o of orders)if(known[o.requestId])details.set(o.requestId.toLowerCase(),known[o.requestId])
 const get=(id:string)=>details.get(id.toLowerCase())
 const matches=(id:string)=>filter==='all'||get(id)?.area===filter
 const device=local.filter(o=>!wallet.has(o.id))
 const count=(a:Area)=>[...details.values()].filter(x=>x.area===a).length
 const name=(a:Area)=>w[1+categories.indexOf(a)]
 const href=(a:Area)=>a==='sports'?'#/sports':'./discover/#'+a
 function market(id:string,info:Info,meta:string,status?:string){
  return <a className={'rs-report rs-'+info.area} key={id} href={href(info.area)+'/order/'+id}>
   <img src={'./discover/'+info.area+'.webp'} alt=""/>
   <span><small>{name(info.area)} · {meta}</small><strong>{info.title}{info.days?' · '+info.days+' '+w[7]:''}</strong><span>{id.slice(0,9)}…{id.slice(-5)}{status?' · '+status:''}</span></span>
   <b>{t('Open')} ↗</b></a>
 }
 const header=<section className="rs">
  <div className="rs-grid">{categories.map((a,i)=><button type="button" className={'rs-'+a} key={a} aria-pressed={filter===a} onClick={()=>select(filter===a?'all':a)}>
   <img alt="" src={'./discover/'+a+'.webp'}/><span>{['01','02','03'][i]} / IMD</span><strong>{name(a)}</strong><b>{count(a)}</b>
  </button>)}</div>
  <div className="rs-actions"><button type="button" aria-pressed={filter==='all'} onClick={()=>select('all')}>{w[0]} · {new Set([...wallet,...device.map(x=>x.id)]).size}</button>
  {filter!=='all'&&<><strong>{name(filter)}</strong><a href={href(filter)}>＋ {w[6]}</a></>}</div>
  {filter!=='all'&&!count(filter)&&<p role="status">{missing.length?t('Reading Ethereum…'):w[5]}</p>}
 </section>
 return {header,get,matches,market,filter,name,device:device.filter(x=>matches(x.id)).map(r=>market(r.id,r,w[4]))}
}
