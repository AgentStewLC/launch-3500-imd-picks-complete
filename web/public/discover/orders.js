import {renderBundle} from './sentiment.js?v=delivery7'
const hashID=/^0x[0-9a-f]{64}$/i
const walletKey='imd-picks:wallet'
let checkoutWallet,stop=()=>{}
export function closeReport(){
 stop()
 stop=()=>{}
}
export function reportPage(root,category,id,t,stockNames){
 if(!hashID.test(id))return
 const here=location.hash
 let ended=false,version=0,unsubscribe=()=>{}
 const active=()=>!ended&&location.hash===here
 const leave=()=>{
  ended=true
  version++
  unsubscribe()
  window.removeEventListener('pagehide',hide)
  window.removeEventListener('pageshow',resume)
  window.removeEventListener('storage',changed)
 }
 const hide=()=>{if(active())lock()}
 const resume=e=>{if(e.persisted&&active())lock()}
 const changed=e=>{if(e.key===walletKey||e.key===null)hide()}
 stop=leave
 window.addEventListener('pagehide',hide)
 window.addEventListener('pageshow',resume)
 window.addEventListener('storage',changed)
 function lock(){
  if(!active())return
  version++
  unsubscribe()
  unsubscribe=()=>{}
  root.replaceChildren()
  const link=document.createElement('a')
  link.href='../#/mine'
  link.textContent='← '+t('My Research','Mes recherches')
  const box=document.createElement('section')
  box.className='panel'
  const title=document.createElement('h1')
  title.textContent=t('Private research','Recherche privée')
  const message=document.createElement('p')
  message.setAttribute('role','status')
  message.textContent=t('Connect the wallet that paid for this analysis to open it.','Connecte le portefeuille qui a payé cette analyse pour y accéder.')
  const buttons=document.createElement('div')
  buttons.className='row'
  const button=(name,action)=>{
   const b=document.createElement('button')
   b.textContent=name
   b.onclick=action
   buttons.append(b)
  }
  box.append(title,message,buttons)
  root.append(link,box)
  button(t('Connect wallet','Connecter le portefeuille'),async()=>{
   const attempt=++version
   try{
    const choices=await (await import('./live5.js?v=delivery7')).wallets()
    if(!active()||version!==attempt)return
    if(choices.length===1)return begin(choices[0],true)
    if(!choices.length){
     message.textContent=t('Open this page in MetaMask or Rabby on Ethereum mainnet.','Ouvre cette page dans MetaMask ou Rabby sur Ethereum.')
     return
    }
    buttons.replaceChildren()
    for(const w of choices)button(w.info.name,()=>begin(w,true))
   }catch{if(version===attempt)lock()}
  })
 }
 async function begin(w,ask){
  const attempt=++version
  const valid=()=>active()&&version===attempt
  const provider=w.provider
  const revoke=()=>{if(valid())lock()}
  try{
   if(ask)await provider.request({method:'eth_requestAccounts'})
   if(!valid())return
   const [account]=await provider.request({method:'eth_accounts'})
   if(!valid())return
   if(!/^0x[a-f0-9]{40}$/i.test(account)||/^0x0+$/i.test(account))return revoke()
   const address=account.toLowerCase()
   if(ask)localStorage.setItem(walletKey,w.info.rdns)
   const session={address,valid,revoke,async current(){
    if(!valid())return false
    try{
     const [now]=await provider.request({method:'eth_accounts'})
     if(valid()&&now?.toLowerCase()===address)return true
    }catch{}
    revoke()
    return false
   }}
   const verify=()=>{void session.current()}
   const timer=setInterval(verify,5000)
   unsubscribe=()=>{
    clearInterval(timer)
    window.removeEventListener('focus',verify)
    document.removeEventListener('visibilitychange',verify)
    for(const type of ['accountsChanged','chainChanged','disconnect'])provider.removeListener?.(type,revoke)
   }
   for(const type of ['accountsChanged','chainChanged','disconnect'])provider.on?.(type,revoke)
   window.addEventListener('focus',verify)
   document.addEventListener('visibilitychange',verify)
   if(await session.current())await showReport(root,category,id,t,session,stockNames)
  }catch{revoke()}
 }
 lock()
 const paid=checkoutWallet
 checkoutWallet=null
 if(paid?.id===id)void begin(paid.wallet,false)
}
async function showReport(root,category,id,t,session,stockNames){
 const here=location.hash
 root.style.setProperty('--c',category==='crypto'?'#ffc064':'#79c8ff')
 root.innerHTML=`<a href="#${category}">← ${t('Back to selections','Retour aux choix')}</a>
 <div class="jobPanel">
 <div class="jobHero"><div class="wizard wz-waiting"><svg viewBox="0 0 240 200" width="240" height="200" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="wz-screen" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0B3B2E" /><stop offset="1" stop-color="#052018" /></linearGradient>
          <linearGradient id="wz-skin" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#6FCF5A" /><stop offset="1" stop-color="#3E9A3A" /></linearGradient>
        </defs>
        
        <rect x="6" y="150" width="228" height="12" rx="4" fill="#0E2A22" />
        <g class="wz-screens">
          <rect x="12" y="78" width="70" height="56" rx="6" fill="url(#wz-screen)" stroke="#40E5AC" stroke-width="2" />
          <polyline class="wz-chart" points="18,122 30,112 42,116 54,100 66,104 76,90" fill="none" stroke="#40E5AC" stroke-width="2.5" stroke-linecap="round" />
          <rect x="158" y="78" width="70" height="56" rx="6" fill="url(#wz-screen)" stroke="#40E5AC" stroke-width="2" />
          <circle class="wz-ball" cx="193" cy="106" r="11" fill="none" stroke="#B9F6DC" stroke-width="2" />
          <path d="M182 106h22M193 95v22" stroke="#B9F6DC" stroke-width="1.5" />
          <rect x="40" y="134" width="14" height="16" fill="#0E2A22" /><rect x="186" y="134" width="14" height="16" fill="#0E2A22" />
        </g>
        
        <path d="M84 150 Q90 104 120 100 Q150 104 156 150 Z" fill="#1E3A8A" />
        <path d="M96 150 L104 118 M144 150 L136 118" stroke="#FACC15" stroke-width="2" opacity=".7" />
        
        <g class="wz-head">
          <ellipse cx="120" cy="80" rx="34" ry="26" fill="url(#wz-skin)" />
          <circle cx="104" cy="60" r="12" fill="url(#wz-skin)" /><circle cx="136" cy="60" r="12" fill="url(#wz-skin)" />
          <circle cx="104" cy="60" r="8" fill="#fff" /><circle cx="136" cy="60" r="8" fill="#fff" />
          <circle class="wz-eye" cx="106" cy="61" r="4" fill="#111" /><circle class="wz-eye" cx="138" cy="61" r="4" fill="#111" />
          <path d="M100 86 Q120 94 140 86" stroke="#2C6B2A" stroke-width="3" fill="none" stroke-linecap="round" />
          
          <path class="wz-beard" d="M98 88 Q100 132 120 146 Q140 132 142 88 Q120 100 98 88 Z" fill="#F4F4F0" />
          
          <path d="M86 52 L120 6 L154 52 Z" fill="#1E3A8A" /><ellipse cx="120" cy="52" rx="40" ry="7" fill="#172E6E" />
          <path d="M112 28 l3 6 6 1 -5 4 1 6 -5 -3 -5 3 1 -6 -5 -4 6 -1 z" fill="#FACC15" />
        </g>
        
        <ellipse class="wz-hand l" cx="98" cy="146" rx="9" ry="5" fill="#4FAE45" />
        <ellipse class="wz-hand r" cx="142" cy="146" rx="9" ry="5" fill="#4FAE45" />
        <g class="wz-sparks" fill="#40E5AC"><circle cx="70" cy="40" r="3" /><circle cx="176" cy="34" r="2.5" /><circle cx="196" cy="58" r="2" /></g>
      </svg></div>
 <div><small>IMD SWARM · ${category==='crypto'?t('Crypto','Cryptos'):t('Stocks','Actions')}</small>
 <h1 role="status">${t('Checking Ethereum…','Lecture d’Ethereum…')}</h1>
 <strong class="assets"></strong><p class="hint jobNote"></p>
 <div class="exportActions"><a class="explorerLink" target="_blank" rel="noopener noreferrer" hidden>${t('Follow on IMD Explorer','Suivre sur IMD Explorer')} ↗</a>
 <button hidden type="button" id="savePDF"></button><button hidden type="button" id="paper"></button></div></div></div>
 <ol class="nodes"></ol>
 <div class="row"><time class="hint"></time><button id="refresh">${t('Refresh report','Actualiser')}</button></div>
 <details><summary>${t('Save this order link for later','Garde ce lien de commande')}</summary><a class="orderURL"></a></details></div>
 <section class="paidRows"></section>`
 const get=s=>root.querySelector(s)
 const hero=get('.wizard'),status=get('[role=status]'),out=get('.paidRows'),refresh=get('#refresh'),note=get('.jobNote'),link=get('.explorerLink'),nodes=get('.nodes'),clock=get('time'),assets=get('.assets')
 get('.orderURL').href=location.href
 get('.orderURL').textContent=location.href
 const save=get('#savePDF'),paper=get('#paper')
 const labelsPDF={
  en:['Save PDF','Print'],de:['PDF speichern','Drucken'],fr:['Enregistrer le PDF','Imprimer'],
  es:['Guardar PDF','Imprimir'],ru:['Сохранить PDF','Печать'],ja:['PDFを保存','印刷'],
  zh:['保存 PDF','打印'],pt:['Salvar PDF','Imprimir'],it:['Salva PDF','Stampa'],
  th:['บันทึก PDF','พิมพ์'],hi:['PDF सहेजें','प्रिंट करें'],pcm:['Save PDF','Print']
 }
 const [downloadLabel,printLabel]=labelsPDF[document.documentElement.lang]||labelsPDF.en
 save.textContent='↓ '+downloadLabel
 paper.textContent=printLabel
 paper.onclick=async()=>{if(await session.current()&&visible())window.print()}
 function enableExport(order){
  save.hidden=paper.hidden=false
  save.onclick=async()=>{
   save.disabled=true
   try{
    const {downloadPDF}=await import('./marketPDF.js?v=delivery7')
    if(await session.current()&&visible())downloadPDF(out,get('.jobHero small').textContent,category,order.ids,id)
   }catch{if(visible())window.print()}
   finally{save.disabled=false}
  }
 }
 let timer,loaded=false,issue=false
 const visible=()=>session.valid()&&status.isConnected&&location.hash===here
 const waiting=t('Waiting for Swarm','En attente du Swarm'),running=t('Research in progress','Recherche en cours'),failed=t('Report unavailable. Keep this link and retry. Do not pay again. ','Rapport indisponible. Garde ce lien et réessaie sans repayer. ')
 const labels=[t('Gathering evidence','Collecte des données'),t('Forecast and risks','Prévision et risques'),t('Final review','Révision finale')]
 const done=/^(completed|complete|succeeded|finished|built|verified|done|accepted|published)$/i
 const active=/^(running|building|executing|working|in_progress|assigned|claimed|processing|researching)$/i
 const stopped=/^(failed|refused|cancell?ed|blocked|rejected)$/i
 function update(title,style='waiting'){
  status.textContent=title
  hero.className='wizard wz-'+style
 }
 function progress(order,jobId,info){
  if(!visible())return
  assets.textContent=order.ids.join(' · ')+' / '+order.days+t(' days',' jours')
  if(jobId){
   link.href='https://explorer.imd.fun/jobs/'+jobId
   link.hidden=false
  }
  if(loaded||issue)return
  if(!info){update(waiting);return}
  const rows=info.nodes||[]
  const working=active.test(info.state)||rows.some(n=>active.test(n.state))
  const state=info.state||''
  if(stopped.test(state)){update(failed,'refused')}
  else if(done.test(state))update(t('Verifying report','Vérification du rapport'))
  else if(working)update(running,'researching')
  else update(waiting)
  nodes.replaceChildren(...rows.map((n,i)=>{
   const li=document.createElement('li'),title=document.createElement('b'),line=document.createElement('span')
   li.className=done.test(n.state)?'done':active.test(n.state)?'working':''
   title.textContent=(done.test(n.state)?'✓ ':String(i+1).padStart(2,'0')+' · ')+(rows.length===3?labels[i]:n.key)
   const stateText=done.test(n.state)?t('Complete','Terminé'):active.test(n.state)?t('In progress','En cours'):/^(queued|waiting|pending|ready|planned|locked|open)$/i.test(n.state)?t('Waiting','En attente'):n.state
   line.textContent=[stateText,n.agent?'#'+n.agent:n.seat?'#'+n.seat:'',n.model].filter(Boolean).join(' · ')
   li.append(title,line)
   return li
  }))
 }
 async function poll(){
  if(!visible()||loaded||refresh.disabled)return
  clearTimeout(timer)
  if(document.hidden){timer=setTimeout(poll,15000);return}
  refresh.disabled=true
  issue=false
  let job
  try{
   const {retrieve,track}=await import('./live5.js?v=delivery7')
   const {order,report,summary,partialRows,originalResearch}=await retrieve(id,category,(o,tx)=>{
    if(!visible())return
    progress(o,null,null)
    job=track(tx,id,(key,data)=>progress(o,key,data)).catch(()=>{if(!loaded&&!issue)update(t('Status unavailable','État indisponible'))})
   },session)
   if(!visible())return
   if(partialRows||summary){
    const partial=!!partialRows||/^FIN\/2-PARTIAL\r?\n\s*\S/.test(summary)
    const title=t('Partial report','Rapport partiel')
    const fragment=document.createDocumentFragment()
    if(partialRows){
     order.ids.forEach((symbol,i)=>{
      const row=partialRows[i]
      if(row){
       const host=document.createElement('div')
       host.innerHTML=renderBundle({...order,ids:[symbol]},{...order,rows:[row]},t,0,'live')
       const card=host.querySelector('article')
       if(card){card.dataset.symbol=symbol;fragment.append(card);return}
      }
      const gap=document.createElement('article')
      gap.className='panel'
      gap.dataset.symbol=symbol
      const label=document.createElement('h2')
      label.textContent=symbol
      const message=document.createElement('p')
      message.textContent=t('No verified forecast for this selection. Keep this order link. Do not pay again.','Aucune prévision vérifiée pour cette sélection. Garde le lien de commande. Ne repaie pas.')
      gap.append(label,message)
      fragment.append(gap)
     })
    }
    if(summary?.trim()){
     const plain=document.createElement('article')
     plain.className='panel'
     plain.style.cssText='overflow-wrap:anywhere;line-height:1.65'
     const heading=document.createElement('h2')
     heading.textContent=partial?title:t('Original research','Recherche originale')
     plain.append(heading)
     const body=summary.replace(/^FIN\/2-PARTIAL\r?\n/,'').trim()
     for(const part of body.split(/\n\s*\n|\n(?=#{1,4} )/).slice(0,1001)){
      const label=/^#{1,4} [^\n]+$/.test(part)
      const el=document.createElement(label?'h3':'p')
      el.style.whiteSpace='pre-wrap'
      if(label)el.style.color=category==='stocks'?'#82caff':'#ffbf58'
      el.textContent=part.replace(/^#{1,4} /,'')+'\n'
      plain.append(el)
     }
     if(plain.childElementCount>1001)plain.textContent=body
     fragment.append(plain)
    }
    out.replaceChildren(fragment)
    enableExport(order)
    issue=true
    update('IMD Swarm · '+(partial?title:'report.md'),'waiting')
    note.textContent=t('Keep your order link. Do not pay again.','Garde ton lien de commande. Ne repaie pas.')
    if(partial){loaded=true;nodes.replaceChildren();return}
    note.textContent+=' · '+t('Auto-refresh every 30 seconds','Actualisation toutes les 30 secondes')
   }
   if(report){
    const markup=renderBundle(order,report,t,0,'live')
    loaded=true
    update(t('Report delivered','Rapport livré'),'delivered')
    nodes.replaceChildren()
    out.innerHTML=markup
    if(originalResearch?.trim()){
     const details=document.createElement('details'),heading=document.createElement('summary'),body=document.createElement('p')
     details.className='panel'
     heading.textContent=t('Original research','Recherche originale')
     body.style.whiteSpace='pre-wrap'
     body.textContent=originalResearch
     details.append(heading,body)
     out.append(details)
    }
    if(category==='stocks' && stockNames){
     const titles=[...out.querySelectorAll('.stock-identity')]
     if(titles.some(h=>!h.querySelector('span')))stockNames(order.ids).then(index=>{
      if(!visible())return
      titles.forEach((h,i)=>{
       if(h.querySelector('span'))return
       const name=index?.get(order.ids[i])?.name
       if(name){
        const span=document.createElement('span')
        span.textContent=name
        h.append(' ',span)
       }
      })
     }).catch(()=>{})
    }
    if(out.querySelector("article"))enableExport(order)
    else save.hidden=paper.hidden=true
    refresh.hidden=true
   }
  }catch(e){
   if(!visible())return
   if(e.message==='LOCKED'){session.revoke();return}
   issue=true
   const code=/^(?:IPFS-[12]|FORMAT-[123]|MANIFEST)$/.test(e.message)?e.message:
    e.message?.startsWith('Swarm did not')?'SWARM':assets.textContent?'DELIVERY':'ORDER'
   update(code.startsWith('IPFS')?t('Verifying report','Vérification du rapport'):t('Status unavailable','État indisponible'),'waiting')
   note.textContent=failed+' · '+code+' · '+t('Auto-refresh every 30 seconds','Actualisation toutes les 30 secondes')
  }
  finally{
   await job
   if(visible()){
    clock.textContent=t('Checked','Vérifié')+' · '+new Date().toLocaleTimeString(IMDlocale.region(document.documentElement.lang))
    if(!issue)note.textContent=loaded?'':t('Auto-refresh every 30 seconds','Actualisation toutes les 30 secondes')
    refresh.disabled=false
    if(!loaded)timer=setTimeout(poll,30000)
   }
  }
 }
 refresh.onclick=()=>{loaded=false;return poll()}
 await poll()
}
export function bindPurchase(root,data,t){
 const cta=root.querySelector('.cta'),ack=root.querySelector('#ack'),note=root.querySelector('#result'),picker=root.querySelector('#picker')
 const valid=()=>cta.isConnected&&ack.checked
 const show=msg=>note.textContent=msg
 const label=data.ids.join(' + ')+' · '+data.days+t(' days',' jours')
 let chosen
 let wallet,offer,busy=false
 const start=()=>{wallet=offer=null;picker.replaceChildren();cta.textContent=t('Connect wallet','Connecter le portefeuille')}
 const open=id=>{
  if(!hashID.test(id))throw Error('Invalid order')
  if(cta.isConnected)checkoutWallet={wallet:chosen,id}
  if(cta.isConnected)location.hash=data.category+'/order/'+id
  else alert(t('Save your order link ','Garde ton lien ')+location.origin+'/discover/#'+data.category+'/order/'+id)
 }
 ack.onchange=()=>{start();cta.disabled=!ack.checked}
 async function run(provider){
  if(busy||!valid())return
  busy=cta.disabled=ack.disabled=true
  picker.replaceChildren()
  try{
   const client=await import('./live5.js?v=delivery7')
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
    chosen=provider?wallets.find(w=>w.provider===provider):wallets[0]
    wallet=await client.connect(chosen.provider)
    localStorage.setItem(walletKey,chosen.info.rdns)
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

// Expand evidence for native print, then restore the reader's choices.
if(typeof window!=='undefined'){
 const opened=new Set()
 window.addEventListener('beforeprint',()=>{
  for(const el of document.querySelectorAll('.paidRows details:not([open])')){
   opened.add(el)
   el.open=true
  }
 })
 window.addEventListener('afterprint',()=>{
  for(const el of opened)el.open=false
  opened.clear()
 })
}
