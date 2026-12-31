import {drawPowers} from './power-fx.mjs'
import {powers,command} from './powers.mjs?v=keys3'
import {walletPicker} from './game-wallet.mjs'
import {SHOP} from './deterministic.mjs'
import {verifyCode,inventory} from './skin-wallet.mjs'

import {isDeveloper,developerAccess} from './developer-access.mjs'
export const hasSkin=(mask,id)=>id===0||(Number.isInteger(id)&&id>0&&id<=20&&Boolean(mask&(1n<<BigInt(id))))
export const unlocked=mask=>powers.slice(1).reduce((n,_,i)=>n+Number(hasSkin(mask,i+1)),0)
export function wardrobe({doc,win,sprites,tr,onRevoke=()=>{}}){
 const root=doc.getElementById('wardrobe')
 let selected=0,equipped=0,owned=0n,account='',wallet=null,busy=false,epoch=0,action='',notice='',pending=''
 const liveHost=win.top===win.self&&win.location.origin==='https://play.imdpicks.com'
 let active=false,developer=false
 let provider=null,detach=()=>{},timer
 const standalone=liveHost
 const header=doc.querySelector('.top-actions')
 const connect=doc.createElement('button')
 connect.id='game-connect';connect.type='button';connect.className='btn small'
 const open=standalone?walletPicker({win,doc,tr,clear:reset,connected:async(p,buyer)=>{
  reset()
  provider=p;account=buyer
  const changed=()=>{if(provider===p)reset()}
  const events=['chainChanged','accountsChanged','disconnect']
  for(const event of events)p.on?.(event,changed)
  detach=()=>{for(const event of events)p.removeListener?.(event,changed)}
  const serial=epoch
  try{
   if(isDeveloper(buyer)){
    busy=true
    notice=tr('Sign the free game message to unlock all 20 skins.','Signe le message gratuit pour débloquer les 20 skins.')
    render()
    const mask=await developerAccess(p,buyer)
    if(serial!==epoch)return
    owned=mask;developer=true;active=true;busy=false
    notice=tr('All 20 skins unlocked for this session.','Les 20 skins sont débloqués pour cette session.')
    render()
    return
   }
   const code=await p.request({method:'eth_getCode',params:[SHOP,'latest']})
   if(serial!==epoch)return
   verifyCode(code)
   active=true;wallet=inventory(p,SHOP);await interact(true)
  }catch{
   if(serial!==epoch)return
   reset()
   notice=tr('Could not verify access. Reconnect to try again.','Accès non vérifié. Reconnecte-toi pour réessayer.')
   render()
  }
 }}):()=>{}
 if(standalone&&header){header.append(connect);connect.onclick=()=>open(account)}
 win.addEventListener('pagehide',reset)
 const find=id=>root.querySelector('#'+id)
 let animation=0
 function showcase(){
  const canvas=find('preview-scene')
  if(!canvas)return
  win.cancelAnimationFrame(animation)
  const c=canvas.getContext('2d'),id=selected,reduced=win.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const aimed=[3,4,5,7,8,9,11,16,19,20].includes(id)
  const hover=[6,14,20].includes(id)?27:0
  const timed=[1,15,17].includes(id)
  c.imageSmoothingEnabled=false
  let start
  function frame(now){
   if(!canvas.isConnected||id!==selected)return
   start??=now
   const tick=reduced?8:Math.min(39,Math.floor((now-start)/32))
   c.fillStyle='#06141b';c.fillRect(0,0,352,128)
   for(let i=0;i<32;i++){
    c.fillStyle=i%3?'#32545c':'#759d9c'
    c.fillRect((i*79+352-tick*2)%352,8+(i*53)%85,2,2)
   }
   c.fillStyle='#304d42';c.fillRect(0,111,352,17)
   c.fillStyle='#73cb93';c.fillRect(0,110,352,2)
   const front=aimed?103:192
   if([1,17].includes(id))c.globalAlpha=.4
   c.drawImage(sprites.characters,0,64*id,64,64,front-48,52-hover,64,64)
   c.globalAlpha=1
   drawPowers(c,{skinId:id,tick,heightPx:hover,distanceMm:0,powerTicks:timed?60:0,
    bursts:[{tick:0,mm:0,height:hover,x:aimed?157:null,y:id===11?60:28}]},reduced,front,110)
   if(!reduced&&tick<39)animation=win.requestAnimationFrame(frame)
  }
  animation=win.requestAnimationFrame(frame)
 }
 function reset(){
  if(owned)onRevoke()
  detach();active=false;developer=false;busy=false;wallet=null;provider=null;win.clearTimeout(timer);epoch++;account='';owned=0n;equipped=0;action='';notice='';pending='';render()
 }
 function render(){
  connect.textContent=account?account.slice(0,6)+'…'+account.slice(-4):tr('Connect','Connecter')
  connect.disabled=busy
  const rows=sprites.meta?.characters?.skins
  if(!sprites.characters||!rows||!powers.every(([name],i)=>rows[i]?.name===name&&rows[i].row===i&&rows[i].tier===(i?'permanent':'free')))return
  root.hidden=false
  const permanent=hasSkin(owned,selected),use=permanent&&selected!==equipped
  const button=permanent?(use?tr('Equip','Équiper'):tr('Equipped','Équipé')):
   !active&&!liveHost?tr('Sales locked','Ventes fermées'):
   !account?tr('Connect wallet','Connecter'):pending?tr('Check transaction','Vérifier la transaction'):
   action==='buy'?tr('Buy · 2 IMD','Acheter · 2 IMD'):action==='approve'?tr('Approve 2 IMD','Autoriser 2 IMD'):tr('Check purchase','Vérifier l’achat')
  const total=unlocked(owned)
  root.innerHTML=`<div class="locker-top"><h2>${tr('Power skins','Skins à pouvoir')}</h2><span class="practice-pill">${tr('Casual only','Mode détente')}</span></div>
   <p>${tr('Classic is free. Each purchased skin includes a permanent power for this wallet. Powered scores stay local.','Classic est gratuit. Chaque skin acheté donne un pouvoir permanent à ce portefeuille. Les scores avec pouvoir restent locaux.')}</p>
   <div class="locker-top"><strong>${total===20?tr('Collection complete','Collection complète'):tr('Permanent collection','Collection permanente')} · ${total} / 20</strong>
   <progress max="20" value="${total}" aria-label="${tr('Permanent skins','Skins permanents')}"></progress></div>
   <p>${tr('Collect all 20. Unlock once and keep forever with the same wallet. Classic is free.','Collectionne les 20. Chaque achat est permanent pour le même portefeuille. Classic est gratuit.')}</p>
   <div class="wallet-strip"><span>${developer?tr('Developer access · 20 / 20','Accès développeur · 20 / 20'):tr('2 IMD per skin + Ethereum gas','2 IMD par skin + frais Ethereum')}</span>
   ${standalone?`<button type="button" class="btn small" id="open-wallet" ${busy?'disabled':''}>${account?connect.textContent:tr('Connect wallet','Connecter')}</button>`:`<a href="https://play.imdpicks.com/play/" target="_blank" rel="noopener">${tr('Open game','Ouvrir le jeu')}</a>`}
   ${active&&!developer&&account?`<button type="button" class="btn ghost small" id="restore-skins" ${busy?'disabled':''}>${tr('Refresh','Actualiser')}</button>`:''}</div>
   <div class="locker-grid">${powers.map(([name],i)=>`<button type="button" data-skin="${i}" aria-pressed="${selected===i}" ${busy?'disabled':''}><canvas width="64" height="64" aria-hidden="true"></canvas><b>${name}</b><span>${i===equipped?tr('Equipped','Équipé'):hasSkin(owned,i)?tr('Owned','Acquis'):'2 IMD'}</span></button>`).join('')}</div>
   <div class="locker-detail"><canvas width="64" height="64" id="skin-demo"></canvas><div><strong>${powers[selected][0]}</strong>
   <p>${tr(...powers[selected].slice(1,3))}</p>
   ${selected?`<small>⚡ ${tr('Tap power or F','Bouton pouvoir ou F')} · ${command(selected,tr)}${powers[selected][4]?'':tr(' · Shares uses with auto',' · Utilisations partagées avec le mode auto')} · ${powers[selected][3]} ${tr('per run','par course')}</small>`:''}</div>
   <button type="button" class="btn small" id="skin-action" ${busy||(!use&&(permanent||(!active&&!liveHost)))?'disabled':''}>${button}</button></div>
   ${selected?`<button type="button" id="show-fx" class="btn small">${tr('Preview effect','Voir l’effet')}</button><canvas id="preview-scene" width="352" height="128" hidden aria-label="${powers[selected][0]}"></canvas>`:''}
   <p id="skin-note" role="status"></p>`
  for(const c of root.querySelectorAll('canvas:not(#preview-scene)')){
   const i=c.id==='skin-demo'?selected:Number(c.parentElement.dataset.skin)
   c.getContext('2d').drawImage(sprites.characters,0,64*i,64,64,0,0,64,64)
  }
  find('skin-note').textContent=notice||(!active&&liveHost?tr('Connect to check shop availability.','Connecte-toi pour vérifier la boutique.'):!active?tr('Open play.imdpicks.com directly to buy.','Ouvre play.imdpicks.com directement pour acheter.'):'')
 }
 async function interact(restore=false,poll=false){
  if(busy)return
  if(!restore&&!poll&&hasSkin(owned,selected)){
   equipped=selected;notice=tr('Equipped for the next run.','Équipé pour la prochaine course.');render()
   const stage=doc.getElementById('stage')
   stage?.scrollIntoView?.({block:'start'})
   return
  }
  if(developer)return
  if(!active){if(liveHost)open(account);return}
  if(!provider||!account){open('');return}
  const attempt=epoch
  let prepareNext=false
  busy=true;notice='…';render()
  try{
   if(restore){
    const buyer=account
    const mask=await wallet.load(buyer)
    if(attempt!==epoch)return
    account=buyer;owned=mask;action='';if(!hasSkin(mask,equipped))equipped=0
    pending=win.localStorage.getItem('pr.tx.'+account.toLowerCase())||''
    notice=tr('Inventory loaded.','Inventaire chargé.');schedule();prepareNext=!!selected&&!hasSkin(mask,selected)&&!pending
   }else if(pending){
    const receipt=await provider.request({method:'eth_getTransactionReceipt',params:[pending]})
    if(attempt!==epoch)return
    if(!receipt){schedule();notice=tr('Pending. Check again shortly.','En attente. Réessaie bientôt.');return}
    const mask=await wallet.load(account)
    if(attempt!==epoch)return
    owned=mask;win.localStorage.removeItem('pr.tx.'+account.toLowerCase());pending='';action=''
    prepareNext=receipt.status==='0x1'
    notice=receipt.status==='0x1'?tr('Confirmed. Inventory refreshed.','Confirmé. Inventaire actualisé.'):tr('Transaction failed.','Transaction échouée.')
   }else if(!action){
    const plan=await wallet.prepare(account,selected)
    if(attempt!==epoch)return
    action=plan.action;notice=action==='buy'?tr('Confirm the purchase in your wallet.','Confirme l’achat dans ton portefeuille.'):tr('First approve exactly 2 IMD. Purchase separately.','Autorise 2 IMD, puis confirme l’achat séparément.')
   }else{
    const buyer=account
    const hash=await wallet.send(buyer,selected,action)
    if(attempt===epoch){pending=hash;action='';notice=tr('Sent. Check transaction before continuing.','Envoyé. Vérifie la transaction avant de continuer.')}
    win.localStorage.setItem('pr.tx.'+buyer.toLowerCase(),hash)
    if(attempt===epoch)schedule()
   }
  }catch(e){action='';notice=e.code===4001?tr('Cancelled.','Annulé.'):tr('Check Ethereum mainnet, balance and wallet activity before retrying.','Vérifie le réseau Ethereum, le solde et les transactions avant de réessayer.')}
  finally{if(attempt===epoch){busy=false;render();if(prepareNext&&account&&!pending&&!action&&!hasSkin(owned,selected))void interact()}}
 }
 function schedule(){
  win.clearTimeout(timer)
  if(pending)timer=win.setTimeout(()=>{if(!busy&&pending)void interact(false,true)},5000)
 }
 root.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b||busy)return
  if(b.id==='open-wallet'){open(account);return}
  if(b.id==='show-fx'){find('preview-scene').hidden=false;showcase();return}
  if(b.id==='restore-skins'){void interact(true);return}
  if(b.id==='skin-action'){void interact();return}
  const id=Number(b.dataset.skin)
  if(!powers[id])return
  selected=id;action='';notice='';render()
  if(active&&account&&!pending&&!hasSkin(owned,id))void interact()
  root.querySelector('[data-skin="'+id+'"]').focus({preventScroll:true})
 })
 render()
 return {render,current:()=>hasSkin(owned,equipped)?equipped:0}
}
