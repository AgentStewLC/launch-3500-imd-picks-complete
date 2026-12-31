import {renderBundle} from './sentiment.js?v=live5'
const recent='imd.fin.orders.v1'
const hashID=/^0x[0-9a-f]{64}$/i
function saved(){
 try{return JSON.parse(localStorage.getItem(recent)||'[]').filter(x=>hashID.test(x.id)&&['crypto','stocks'].includes(x.category))}catch{return []}
}
export function historyLinks(root,category,t){
 const items=saved().filter(x=>x.category===category)
 if(!items.length)return
 const box=document.createElement('details')
 box.className='file-tools'
 const head=document.createElement('summary')
 head.textContent=t('My market reports','Mes rapports de marché')+' · '+items.length
 box.append(head)
 for(const {id,label} of items){
  const a=document.createElement('a')
  a.href='#'+category+'/order/'+id
  a.textContent=label+' · '+id.slice(0,10)+' ↗'
  a.style.display='block'
  box.append(a)
 }
 root.querySelector('.layout').before(box)
}
export async function reportPage(root,category,id,t){
 if(!hashID.test(id))return
 const here=location.hash
 root.innerHTML='<a href="#'+category+'">← '+t('Back to selections','Retour aux choix')+'</a><h1>IMD Swarm</h1><p class="hint" style="overflow-wrap:anywhere">'+t('Save this order link for later','Garde ce lien de commande')+' · '+id+'</p><div role="status"></div><section style="overflow-wrap:anywhere"></section><button id="refresh">'+t('Refresh report','Actualiser')+'</button>'
 const status=root.querySelector('[role=status]'),out=root.querySelector('section'),refresh=root.querySelector('#refresh')
 let timer
 async function poll(){
  if(!status.isConnected||location.hash!==here)return
  clearTimeout(timer)
  refresh.disabled=true
  status.textContent=t('Checking Ethereum and report files…','Vérification sur Ethereum et lecture du rapport…')
  try{
   const {retrieve}=await import('./live5.js')
   const {order,report}=await retrieve(id,category)
   status.textContent=order.ids.join(' · ')+' / '+order.days+t(' days',' jours')
   if(!report){
    status.textContent+=t(' · Research in progress. Checking every minute.',' · Recherche en cours. Vérification chaque minute.')
    timer=setTimeout(poll,60000)
   }else{
    out.innerHTML=renderBundle(order,report,t,0,'live')
    refresh.hidden=true
   }
  }catch(e){status.textContent=t('Report unavailable. Keep this link and retry. Do not pay again. ','Rapport indisponible. Garde ce lien et réessaie sans repayer. ')+String(e.message).slice(0,155)}
  finally{refresh.disabled=false}
 }
 refresh.onclick=poll
 await poll()
}
export function bindPurchase(root,data,t){
 const cta=root.querySelector('.cta'),ack=root.querySelector('#ack'),note=root.querySelector('#result'),picker=root.querySelector('#picker')
 const valid=()=>cta.isConnected&&ack.checked
 const show=msg=>note.textContent=msg
 const label=data.ids.join(' + ')+' · '+data.days+t(' days',' jours')
 let wallet,offer,busy=false
 const start=()=>{wallet=offer=null;picker.replaceChildren();cta.textContent=t('Connect wallet','Connecter le portefeuille')}
 const open=id=>{
  if(!hashID.test(id))throw Error('Invalid order')
  try{localStorage.setItem(recent,JSON.stringify([{category:data.category,id,label},...saved().filter(o=>o.id!==id)].slice(0,100)))}catch{}
  if(cta.isConnected)location.hash=data.category+'/order/'+id
  else alert(t('Save your order link ','Garde ton lien ')+location.origin+'/discover/#'+data.category+'/order/'+id)
 }
 ack.onchange=()=>{start();cta.disabled=!ack.checked}
 async function run(provider){
  if(busy||!valid())return
  busy=cta.disabled=ack.disabled=true
  picker.replaceChildren()
  try{
   const client=await import('./live5.js')
   if(!valid())return
   if(!wallet){
    const wallets=await client.wallets()
    if(!provider&&wallets.length!==1){
     show(wallets.length?t('Choose your wallet','Choisis ton portefeuille'):t('Open this page in MetaMask or Rabby on Ethereum mainnet.','Ouvre cette page dans MetaMask ou Rabby sur Ethereum.'))
     for(const w of wallets){
      const b=document.createElement('button')
      b.textContent=w.info.name
      b.onclick=()=>run(w.provider)
      picker.append(b)
     }
     return
    }
    wallet=await client.connect(provider||wallets[0].provider)
   }
   if(offer){
    const current=offer
    offer=null
    show(t('Review in your wallet…','Vérifie dans ton portefeuille…'))
    const result=await current.submit()
    if(result.id)return open(result.id)
   }
   show(t('Checking your order and wallet…','Vérification de ta commande et du portefeuille…'))
   const next=await client.review(wallet,data,valid,show)
   if(next.id)return open(next.id)
   if(next.refresh){start();show(t('Approval confirmed. Reconnect to pay.','Autorisation confirmée. Reconnecte-toi pour payer.'));return}
   offer=next
   show(label+' · '+next.addr.slice(0,6)+'…'+next.addr.slice(-4)+' · '+(next.phase==='approval'?t('Approval only. Payment follows separately.','Autorisation seulement. Paiement séparé ensuite.'):t('One research order. Check the gas fee.','Une commande. Vérifie les frais réseau.')))
   cta.textContent=next.phase==='approval'?t('Approve 1 IMD','Autoriser 1 IMD'):t('Pay 1 IMD + gas','Payer 1 IMD + frais')
  }catch(e){start();show(String(e.shortMessage||e.message).slice(0,195))}
  finally{busy=ack.disabled=false;cta.disabled=!ack.checked}
 }
 cta.onclick=()=>run()
}
