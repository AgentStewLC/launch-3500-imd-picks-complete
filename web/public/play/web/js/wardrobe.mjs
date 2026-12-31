import {powers} from './powers.mjs'
import {SHOP,inventory,DEV,SINK} from './skin-wallet.mjs'

export const hasSkin=(mask,id)=>id===0||(Number.isInteger(id)&&id>0&&id<=20&&Boolean(mask&(1n<<BigInt(id))))
export const trialAllowed=(origin,id)=>!SHOP&&origin==='https://pepe-casual-powers.launch-3500-imd-picks-complete.pages.dev'&&Number.isInteger(id)&&id>=1&&id<=20
export function wardrobe({doc,win,sprites,tr}){
 const root=doc.getElementById('wardrobe')
 let selected=0,equipped=0,owned=0n,account='',wallet=null,busy=false,epoch=0,action='',notice='',pending=''
 const active=!!SHOP&&win.top===win.self&&win.location.origin==='https://play.imdpicks.com'
 const trial=id=>trialAllowed(win.location.origin,id)
 const provider=win.ethereum
 const find=id=>root.querySelector('#'+id)
 function reset(){
  epoch++;account='';owned=0n;equipped=0;action='';notice='';pending='';render()
 }
 function render(){
  const rows=sprites.meta?.characters?.skins
  if(!sprites.characters||!rows||!powers.every(([name],i)=>rows[i]?.name===name&&rows[i].row===i&&rows[i].tier===(i?'permanent':'free')))return
  root.hidden=false
  const permanent=hasSkin(owned,selected),use=(permanent||trial(selected))&&selected!==equipped
  const button=permanent?(use?tr('Equip','Équiper'):tr('Equipped','Équipé')):
   trial(selected)?(use?tr('Try free','Essayer'):tr('Trial equipped','Essai actif')):
   !active?tr('Sales locked','Ventes fermées'):!provider?tr('Wallet required','Portefeuille requis'):
   !account?tr('Connect wallet','Connecter'):pending?tr('Check transaction','Vérifier la transaction'):
   action==='buy'?tr('Buy · 3 IMD','Acheter · 3 IMD'):action==='approve'?tr('Approve 3 IMD','Autoriser 3 IMD'):tr('Check purchase','Vérifier l’achat')
  root.innerHTML=`<div class="locker-top"><h2>${tr('Power skins','Skins à pouvoir')}</h2><span class="practice-pill">${tr('Casual only','Mode détente')}</span></div>
   <p>${tr('Classic is free. Each purchased skin includes a permanent power for this wallet. Powered scores stay local.','Classic est gratuit. Chaque skin acheté donne un pouvoir permanent à ce portefeuille. Les scores avec pouvoir restent locaux.')}</p>
   <div class="locker-grid">${powers.map(([name],i)=>`<button type="button" data-skin="${i}" aria-pressed="${selected===i}" ${busy?'disabled':''}><canvas width="64" height="64" aria-hidden="true"></canvas><b>${name}</b><span>${i===equipped?tr('Equipped','Équipé'):hasSkin(owned,i)?tr('Owned','Acquis'):'3 IMD'}</span></button>`).join('')}</div>
   <div class="locker-detail"><canvas width="64" height="64" id="skin-demo"></canvas><div><strong>${powers[selected][0]}</strong>
   <p>${tr(...powers[selected].slice(1,3))}</p>
   ${selected?`<small>${powers[selected][4]?tr('Power button or F','Bouton pouvoir ou F'):'Auto'} · ${powers[selected][3]} ${tr('per run','par course')}</small>`:''}</div>
   <button type="button" class="btn small" id="skin-action" ${busy||(!use&&(permanent||!active||!provider))?'disabled':''}>${button}</button></div>
   <p id="skin-note" role="status"></p>
   <details><summary>${tr('3 IMD per skin · 50% burn / 50% developer','3 IMD par skin · 50 % retrait / 50 % développeur')}</summary>
   <p>${tr('Ethereum mainnet. Gas costs extra. Approval alone does not buy a skin. No jackpot or weekly reset. The burn share goes to a dead address and does not reduce token total supply.','Ethereum principal. Frais de réseau en sus. Autoriser ne suffit pas pour acheter. Aucune cagnotte ni expiration. Le retrait envoie les jetons à une adresse morte sans réduire l’offre totale.')}</p>
   <p>1.5 IMD → ${SINK}<br>1.5 IMD → ${DEV}</p></details>`
  for(const c of root.querySelectorAll('canvas')){
   const i=c.id==='skin-demo'?selected:Number(c.parentElement.dataset.skin)
   c.getContext('2d').drawImage(sprites.characters,0,64*i,64,64,0,0,64,64)
  }
  find('skin-note').textContent=notice||(trial(selected)?tr('Free preview only. No wallet, purchase or permanent unlock. Reload to reset.','Essai gratuit sans portefeuille, achat ni déblocage permanent. Recharge pour réinitialiser.'):!SHOP?tr('Preview only. Purchases are not live.','Aperçu seulement. Achats désactivés.'):!active?tr('Open play.imdpicks.com directly to buy.','Ouvre play.imdpicks.com directement pour acheter.'):'')
 }
 async function interact(){
  if(busy)return
  if(hasSkin(owned,selected)||trial(selected)){
   equipped=selected;notice=trial(selected)?'':tr('Equipped for the next run.','Équipé pour la prochaine course.');render();return
  }
  if(!active||!provider)return
  const attempt=epoch
  busy=true;notice='…';render()
  try{
   if(!account){
    const [buyer]=await provider.request({method:'eth_requestAccounts'})
    if(attempt!==epoch)return
    wallet=inventory(provider)
    const mask=await wallet.load(buyer)
    if(attempt!==epoch)return
    account=buyer;owned=mask
    pending=win.localStorage.getItem('pr.tx.'+account.toLowerCase())||''
    notice=tr('Inventory loaded.','Inventaire chargé.')
   }else if(pending){
    const receipt=await provider.request({method:'eth_getTransactionReceipt',params:[pending]})
    if(attempt!==epoch)return
    if(!receipt){notice=tr('Pending. Check again shortly.','En attente. Réessaie bientôt.');return}
    const mask=await wallet.load(account)
    if(attempt!==epoch)return
    owned=mask;win.localStorage.removeItem('pr.tx.'+account.toLowerCase());pending='';action=''
    notice=receipt.status==='0x1'?tr('Confirmed. Inventory refreshed.','Confirmé. Inventaire actualisé.'):tr('Transaction failed.','Transaction échouée.')
   }else if(!action){
    const plan=await wallet.prepare(account,selected)
    if(attempt!==epoch)return
    action=plan.action;notice=action==='buy'?tr('Confirm the purchase in your wallet.','Confirme l’achat dans ton portefeuille.'):tr('First approve exactly 3 IMD. Purchase separately.','Autorise 3 IMD, puis confirme l’achat séparément.')
   }else{
    const buyer=account
    const hash=await wallet.send(buyer,selected,action)
    if(attempt===epoch){pending=hash;action='';notice=tr('Sent. Check transaction before continuing.','Envoyé. Vérifie la transaction avant de continuer.')}
    win.localStorage.setItem('pr.tx.'+buyer.toLowerCase(),hash)
   }
  }catch{action='';notice=tr('Check Ethereum mainnet, balance and wallet activity before retrying.','Vérifie le réseau Ethereum, le solde et les transactions avant de réessayer.')}
  finally{busy=false;render()}
 }
 root.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b||busy)return
  if(b.id==='skin-action'){void interact();return}
  const id=Number(b.dataset.skin)
  if(!powers[id])return
  selected=id;action='';notice='';render()
  root.querySelector('[data-skin="'+id+'"]').focus({preventScroll:true})
 })
 if(active&&provider?.on)for(const event of ['chainChanged','accountsChanged','disconnect'])provider.on(event,()=>{if(account||event!=='accountsChanged')reset()})
 render()
 return {render,current:()=>hasSkin(owned,equipped)||trial(equipped)?equipped:0}
}
