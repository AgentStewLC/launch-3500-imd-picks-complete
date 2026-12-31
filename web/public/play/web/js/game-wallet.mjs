export function walletChoices(host,announced){
 const result=[]
 function add(provider,name){
  if(typeof provider?.request!=='function'||result.some(w=>w.provider===provider))return
  result.push({provider,name:String(name||'Browser wallet').slice(0,42)})
 }
 for(const row of announced)add(row.provider,row.info?.name)
 const injected=host.ethereum
 for(const p of injected?.providers||[injected]){
  const name=p?.isRabby?'Rabby':p?.isMetaMask?'MetaMask':null
  if(name&&result.some(w=>w.name.toLowerCase().startsWith(name.toLowerCase())))continue
  if(!name&&result.length)continue
  add(p,name)
 }
 return result
}
export async function connectEthereum(provider){
 const request=(method,params=[])=>provider.request({method,params})
 const [who]=await request('eth_requestAccounts')
 if(!/^0x[0-9a-f]{40}$/i.test(who))throw Error('account')
 if(await request('eth_chainId')!=='0x1'){
  await request('wallet_switchEthereumChain',[{chainId:'0x1'}])
 }
 if(await request('eth_chainId')!=='0x1'||(await request('eth_accounts'))[0]?.toLowerCase()!==who.toLowerCase())throw Error('changed')
 return who
}
export function walletPicker({win,doc,tr,connected,clear}){
 const rows=[],dialog=doc.createElement('dialog')
 dialog.className='game-wallet'
 doc.body.append(dialog)
 let waiting=false
 const list=()=>{
  if(waiting)return
  const options=dialog.querySelector('.choices')
  if(!options)return
  options.replaceChildren()
  for(const {provider,name} of walletChoices(win,rows)){
   const btn=doc.createElement('button')
   btn.type='button';btn.className='btn wide';btn.textContent=name
   btn.onclick=async()=>{
    if(waiting)return
    waiting=true
    const note=dialog.querySelector('output')
    note.textContent=tr('Confirm in your wallet. Use Ethereum mainnet.','Confirme dans ton portefeuille sur Ethereum.')
    for(const b of options.children)b.disabled=true
    try{
     const buyer=await connectEthereum(provider)
     if(dialog.open){dialog.close();await connected(provider,buyer)}
    }catch(e){
     note.textContent=e.code===4001?tr('Connection cancelled.','Connexion annulée.'):tr('Unlock your wallet and choose Ethereum mainnet. Try again.','Déverrouille ton portefeuille et choisis Ethereum. Réessaie.')
    }finally{waiting=false;list()}
   }
   options.append(btn)
  }
  dialog.querySelector('.missing').hidden=!!options.children.length
 }
 win.addEventListener('eip6963:announceProvider',({detail})=>{
  if(!detail?.provider?.request||rows.some(r=>r.provider===detail.provider))return
  rows.push(detail);list()
 })
 return account=>{
  if(waiting||dialog.open)return
  dialog.innerHTML=`<button type="button" class="close btn ghost small" aria-label="${tr('Close','Fermer')}">×</button>
   <h2 id="game-wallet-title">${account?tr('Your wallet','Ton portefeuille'):tr('Connect wallet','Connecter un portefeuille')}</h2>
   <p>${tr('Ethereum · Connecting is free. No payment or approval.','Ethereum · Connexion gratuite, sans paiement ni autorisation de dépense.')}</p>
   <code></code><div class="choices"></div>
   <div class="missing"><p>${tr('No wallet detected. Open this game in the MetaMask or Rabby browser, or use their desktop extension.','Aucun portefeuille détecté. Ouvre ce jeu dans le navigateur MetaMask ou Rabby ou avec leur extension sur ordinateur.')}</p>
   <a class="btn wide" href="https://link.metamask.io/dapp/${win.location.host}/play/">${tr('Open in MetaMask','Ouvrir dans MetaMask')}</a>
   <button type="button" class="btn ghost wide copy">${tr('Copy game link for Rabby','Copier le lien pour Rabby')}</button></div>
   <output role="status"></output>
   ${account?`<button type="button" class="btn ghost wide disconnect">${tr('Disconnect','Déconnecter')}</button>`:''}`
  dialog.setAttribute('aria-labelledby','game-wallet-title')
  dialog.querySelector('code').textContent=account
  dialog.querySelector('.close').onclick=()=>dialog.close()
  if(account)dialog.querySelector('.disconnect').onclick=()=>{dialog.close();clear()}
  dialog.querySelector('.copy').onclick=async()=>{
   const url=win.location.origin+'/play/'
   try{await win.navigator.clipboard.writeText(url);dialog.querySelector('output').textContent=tr('Link copied.','Lien copié.')}
   catch{dialog.querySelector('output').textContent=url}
  }
  win.dispatchEvent(new win.Event('eip6963:requestProvider'))
  list();dialog.showModal()
 }
}
