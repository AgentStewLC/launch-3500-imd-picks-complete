import {supportedStock} from './coverage.js?v=listed2'
import {bindPurchase,closeReport,reportPage} from './orders.js?v=stocktitle1'
import {saveBasket,removeBasket,hasBasket,readBasket} from './drafts.js'
import {exampleCard,overview,renderBundle} from './sentiment.js?v=stocktitle1'
import {art} from './art.js'
const main=document.querySelector('main')
const language=document.querySelector('#language')
let saved={}
try{saved=JSON.parse(sessionStorage.getItem('imd.discover.v1'))||{}}catch{}
let locale=IMDlocale.current()
const t=(a,b)=>IMDlocale.t(a,b,locale)
const colors={sports:'#58f1bc',crypto:'#ffb545',stocks:'#76c5ff',arcade:'#c294ff'}
import {assets,groups,findAssets,memes} from './catalog.js?v=langs12'
import {buildIndex,lookup,candidate} from './directory.js'
const escapeHTML=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const favorites={}, indexes={}, requests={}, pending={}
const localId=x=>typeof x==='string'&&/^[$A-Za-z0-9][A-Za-z0-9.$_&-]{0,29}$/.test(x)
function hydrate(key){
 const index=indexes[key]
 for(const item of requests[key]){
  const {market,ticker,identity}=item
  index.set('custom:'+requests[key].indexOf(item),{name:ticker+' · '+market+' '+identity,market,symbol:ticker.toLowerCase(),title:market.toLowerCase(),custom:ticker})
 }
 for(const list of [favorites[key],baskets[key]]){
  const valid=list.filter(id=>Object.hasOwn(assets[key],id)||index.has(id))
  list.splice(0,list.length,...valid)
 }
}
const liveRows={},refreshed={}
async function updateListings(key){
 if(refreshed[key]>Date.now()-900000)return
 const res=await fetch('/api/swarm/markets/listings/'+key+'?v=3',{cache:'no-store',signal:AbortSignal.timeout(10000)})
 if(!res.ok)throw Error(String(res.status))
 const rows=await res.json()
 if(!Array.isArray(rows)||!rows.length)throw Error()
 liveRows[key]=buildIndex(rows,assets[key])
 for(const [id,entry] of liveRows[key])indexes[key].set(id,entry)
 refreshed[key]=Date.now()
}
function loadIndex(key){
 if(!pending[key])pending[key]=fetch('./'+key+'.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(rows=>{
  indexes[key]=buildIndex(rows,assets[key]);hydrate(key)
 }).catch(()=>{delete pending[key]})
 return pending[key]
}
async function stockNames(ids){
 await loadIndex('stocks')
 if(indexes.stocks && ids.some(id=>!Object.hasOwn(assets.stocks,id)&&!indexes.stocks.has(id))){
  try{await updateListings('stocks')}catch{}
 }
 return indexes.stocks
}
function display(key,id){return escapeHTML(indexes[key]?.get(id)?.custom||id)}
function description(key,id){
 if(Object.hasOwn(assets[key],id))return assets[key][id]+(key==='stocks'?' · Nasdaq':'')
 const entry=indexes[key].get(id)
 return escapeHTML(entry.name)+(entry.custom?'':entry.market?' · '+escapeHTML(entry.market):'')+' · '+((liveRows[key]?.has(id)||key==='stocks'&&supportedStock(id,entry))?t('Verify listing','Vérifier la cotation'):t('Draft only','Brouillon seulement'))
}
function allowedID(x){return localId(x)||typeof x==='string'&&/^custom:\d+$/.test(x)}
const periods=[1,7,30,90,365]
const baskets={},days={}
for(const key of Object.keys(assets)){
 const stars=saved[key]?.stars
 favorites[key]=Array.isArray(stars)?[...new Set(stars.filter(allowedID))]:[]
 const custom=saved[key]?.requests
 requests[key]=Array.isArray(custom)?custom.filter(x=>x&&['market','ticker','identity'].every(k=>typeof x[k]==='string')).map(x=>candidate(key,x.market,x.ticker,x.identity)).filter(Boolean):[]
 const ids=saved[key]?.ids
 baskets[key]=Array.isArray(ids)?[...new Set(ids.filter(allowedID))].slice(0,3):[]
 days[key]=periods.includes(saved[key]?.days)?saved[key].days:7
}
function save(){
 const data={}
 for(const key of Object.keys(assets))data[key]={ids:baskets[key],days:days[key],stars:favorites[key],requests:requests[key]}
 try{sessionStorage.setItem('imd.discover.v1',JSON.stringify(data))}catch{}
}
const title=k=>k==='sports'?t('Sports Bets','Paris sportifs'):k==='crypto'?t('Crypto','Cryptos'):t('Stocks','Actions')
const duration=d=>d===1?'24 h':d===365?t('1 year','1 an'):d+t(' days',' jours')
function home(){
 const cards=[
  ['sports','../#/sports',title('sports'),t('Explore matchups, betting markets and alternative picks.','Explore les matchs, les paris et les pronostics alternatifs.'),t('1–14 events','1–14 événements'),'1–2 IMD',t('Open sports','Voir les sports')],
  ['crypto','#crypto',title('crypto'),t('Compare token trends, liquidity and network activity.','Compare les tendances, la liquidité et l’activité des réseaux.'),t('1–3 assets','1–3 cryptos'),'1 IMD',t('Choose crypto','Choisir mes cryptos')],
  ['stocks','#stocks',title('stocks'),t('Compare earnings, business outlooks and market risks.','Compare les résultats, les perspectives et les risques.'),t('1–3 stocks','1–3 actions'),'1 IMD',t('Choose stocks','Choisir mes actions')],
  ['arcade','https://play.imdpicks.com/play/','PEPE RUN',t('Dodge obstacles, chase a high score and beat your best run.','Évite les obstacles, accumule les points et bats ton record.'),'Arcade',t('Game','Jeu'),t('Play now','Jouer')]
 ]
 main.innerHTML=`<small>IMD PICKS &nbsp; / &nbsp; ${t('PREDICTIONS + ARCADE','PRÉVISIONS + ARCADE')}</small>
 <h1>Beyond the <em>Odds.</em></h1>
 <p>${t('Choose a category for Swarm research or jump into PEPE RUN.','Choisis une catégorie à analyser avec le Swarm ou lance PEPE RUN.')}</p>
 <div class="cards">${cards.map(([key,link,name,copy,quantity,price,action])=>`<a class="card ${key}" style="--c:${colors[key]}" href="${link}">
 <div class="art">${key==='arcade'?'<img src="./pepe-run.webp" alt="">':art(key)}</div><div class="copy"><h2>${name}</h2>
 <p>${copy}</p><div class="row"><b>${quantity}</b><em>${price}</em></div>
 <span class="cta">${action}</span></div></a>`).join('')}</div>
 <p class="hint" style="margin-top:24px">${t('Paid research is available for supported assets only.','La recherche payante est offerte pour les actifs pris en charge.')}</p>`
}
function builder(key){
 const ids=baskets[key],catalog=assets[key],stars=favorites[key]
 const crypto=key==='crypto'
 let group='all',limit=24
 const index=indexes[key]
 const filters=[['all',t('All','Tout')],['stars',t('★ Favorites','★ Favoris')],...groups[key].map(([en,fr],i)=>[String(i),t(en,fr)])]
 main.innerHTML=`<div class="row"><a href="../#/">← ${t('All categories','Catégories')}</a><small>${'IMD SWARM'}</small></div>
 <div class="market-hero">
 <img alt="" src="./${key}.webp">
 <video aria-hidden="true" muted playsinline loop preload="none"></video>
 <div class="market-intro">
 <h1 class="browse-title">${crypto?t('Choose crypto','Choisis tes cryptos'):t('Choose stocks','Choisis tes actions')}<em>.</em></h1>
 <p>${t('Tap up to 3 for one report. Tap again to remove.','Touche jusqu’à 3 choix pour un rapport. Touche à nouveau pour retirer.')}</p>
 <a class="seeReport" href="#${key}/example">${t('Explore a sample report','Explorer un rapport fictif')} →</a>
 </div><button type="button" id="motion" hidden></button></div>
 <details class="file-tools"><summary>${t('Saved selections & local reports','Sélections enregistrées et rapports locaux')}</summary><div class="draftTools"></div><div id="reader"></div></details>
 <div class="layout"><section class="browse">
 <div class="searchwrap"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg>
 <input id="search" autocomplete="off" type="search" aria-label="${t('Search by name or symbol','Rechercher par nom ou symbole')}" placeholder="${crypto?t('Search by name or symbol','Rechercher par nom ou symbole')+' · BTC, ETH…':t('Search by name or symbol','Rechercher par nom ou symbole')+' · TSLA, Apple…'}"></div>
 <div class="filters">${filters.map(([value,label])=>`<button data-filter="${value}">${label}</button>`).join('')}</div>
 <details class="missing"><summary>${crypto?t('New project or missing token?','Nouveau projet ou jeton absent?'):t('Add by exchange and ticker','Ajouter par bourse et symbole')}</summary>
 <p class="hint">${t('Local draft only. Identity and trading history must be verified before research.','Brouillon local. Identité et historique à vérifier avant toute recherche.')}</p>
 <form><input required maxlength="29" name="market" aria-label="${t('Exchange or chain','Bourse ou chaîne')}" placeholder="${crypto?'Ethereum, Solana…':'TSX, NYSE, LSE…'}">
 <input required name="ticker" maxlength="30" aria-label="Ticker" placeholder="${t('Ticker','Symbole')}">
 ${crypto?`<input required name="identity" maxlength="130" aria-label="Contract" placeholder="${t('Contract address or native','Adresse du contrat ou native')}">`:''}
 <button>${t('Add to draft','Ajouter au brouillon')}</button><span role="status"></span></form></details>
 <div class="hint directoryInfo">${t('Reference snapshot · Listings may be outdated.','Répertoire indicatif · Les inscriptions peuvent avoir changé.')} <a href="./sources.txt" target="_blank" rel="noopener">${t('Sources','Sources')} ↗</a></div>
 <div class="matches hint" role="status"></div>
 <div class="list"></div></section><aside class="panel slip"></aside></div>`

 const video=main.querySelector('video'),motion=main.querySelector('#motion')
 const preference=matchMedia('(prefers-reduced-motion: reduce)')
 let auto=!preference.matches&&!navigator.connection?.saveData
 try{auto=auto&&sessionStorage.getItem('imd.motion')!=='off'}catch{}
 const toggleMotion=async play=>{
  if(play){
   if(!video.src)video.src='./'+key+'.mp4'
   video.muted=true
   try{await video.play()}catch{video.pause()}
  }else video.pause()
  motion.textContent=video.paused?'▶':'Ⅱ'
  motion.setAttribute('aria-label',video.paused?t('Play animation','Lire l’animation'):t('Pause animation','Mettre en pause'))
  motion.hidden=false
 }
 motion.onclick=()=>{const next=video.paused;try{sessionStorage.setItem('imd.motion',next?'on':'off')}catch{};toggleMotion(next)}
 toggleMotion(auto)
 const search=main.querySelector('input'),list=main.querySelector('.list'),aside=main.querySelector('aside')
 const filterBar=main.querySelector('.filters')
 const names={BTC:'B',ETH:'E',SOL:'S',DOGE:'D',LTC:'L',XRP:'X',ADA:'A'}
 function refreshList(){
  const featured=group==='listed'?[]:findAssets(key,search.value,group,stars)
  const extra=group==='listed'?lookup(liveRows[key],search.value):group==='all'?lookup(index,search.value):group==='stars'?stars.filter(x=>index.has(x)):[]
  const matches=[...featured,...extra]
  const exact=matches.findIndex(x=>x.toLowerCase()===search.value.trim().replace(/^\$/,'').toLowerCase())
  if(exact>0)matches.unshift(...matches.splice(exact,1))
  for(const b of filterBar.children)b.setAttribute('aria-pressed',String(b.dataset.filter===group))
  main.querySelector('.matches').textContent=(crypto?t('Crypto','Cryptos'):t('Stocks','Actions'))+' · '+matches.length+' / '+(Object.keys(catalog).length+index.size)
  if(crypto&&group==='0')main.querySelector('.matches').textContent=t('Only DOGE, SHIB and PEPE · High volatility · Drafts require review','DOGE, SHIB et PEPE uniquement · Forte volatilité · Brouillons à vérifier')
  list.innerHTML=matches.slice(0,limit).map((x,i)=>{
   const chosen=ids.includes(x),starred=stars.includes(x)
   return `<div class="asset ${chosen?'chosen':''}">
   <button class="pick" data-id="${x}" aria-pressed="${chosen}" ${ids.length===3&&!chosen?'disabled':''}>
   <i aria-hidden="true" style="--h:${(i*83+(crypto?35:206))%360}">${names[x]||display(key,x).slice(0,2)}</i>
   <b>${display(key,x)}<span class="hint">${description(key,x)}${memes[x]?' · '+(x==='DOGE'?t('Native','Natif'):'Ethereum'):''}</span></b><span aria-hidden="true">${chosen?'✓':'+'}</span></button>
   <button class="star" data-star="${x}" aria-pressed="${starred}" aria-label="${t('Favorite','Favori')} ${display(key,x)}">${starred?'★':'☆'}</button></div>`
  }).join('')||`<div class="empty">${group==='stars'&&!stars.length?t('Tap ☆ beside a name to save it here in this tab.','Touche ☆ à côté du nom pour le garder ici dans cet onglet.'):t('No matches. Try another name or ticker.','Aucun résultat. Essaie un autre nom ou symbole.')}<br><button data-reset>${t('Show all','Tout afficher')}</button></div>`
  if(matches.length>limit)list.insertAdjacentHTML('beforeend',`<button class="more" data-more>${t('Show more','Voir plus')} ↓</button>`)
 }
 const tools=main.querySelector('.draftTools')
 function draftTools(note=''){
  let stored=false
  try{stored=hasBasket(localStorage,key)}catch{}
  tools.innerHTML=`<div class="row"><button data-save ${ids.length?'':'disabled'}>${stored?t('Update device draft','Actualiser le brouillon'):t('Save on this device','Garder sur cet appareil')}</button>
  ${stored?`<button data-restore>${t('Restore','Restaurer')}</button><button data-forget>${t('Delete saved copy','Supprimer la copie')}</button>`:''}
  </div><span class="hint" role="status">${note||t('Optional · One draft per category in this browser.','Facultatif · Un brouillon par catégorie dans ce navigateur.')}</span>`
 }
 tools.onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
  try{
   if(button.hasAttribute('data-save')){
    saveBasket(localStorage,key,days[key],ids,requests[key])
    draftTools(t('Saved here. Changes are not saved automatically.','Enregistré ici. Les modifications ne sont pas sauvegardées automatiquement.'))
   }else if(button.hasAttribute('data-forget')){
    removeBasket(localStorage,key)
    draftTools(t('Saved copy deleted. Current selections stay in this tab.','Copie supprimée. Les choix actifs restent dans cet onglet.'))
   }else if(button.hasAttribute('data-restore')){
    const restored=readBasket(localStorage,key,x=>Object.hasOwn(catalog,x)||index.has(x),requests[key])
    ids.splice(0,ids.length,...restored.ids)
    days[key]=restored.days
    requests[key]=restored.requests
    hydrate(key);save();filter('all');refreshSlip()
    draftTools(t('Restored. Review the selections and timeframe.','Brouillon restauré. Vérifie les choix et la durée.'))
   }
  }catch{draftTools(t('Draft unavailable. Check storage or recreate the draft.','Brouillon indisponible. Vérifie le stockage ou recrée le brouillon.'))}
 }
 function refreshSlip(){
  draftTools()
  aside.classList.toggle('no-assets',!ids.length)
  const eligible=ids.length&&ids.every(id=>Object.hasOwn(assets[key],id)||liveRows[key]?.has(id)||(key==='stocks'&&supportedStock(id,index.get(id))))
  const reader=main.querySelector('#reader')
  reader.innerHTML=eligible?`<details><summary>${t('Open a matching FIN/2 report','Ouvrir un rapport FIN/2 correspondant')}</summary>
   <p class="hint">${t('Same symbols in order, period and language. The file stays on this device.','Même ordre, horizon et langue. Le fichier reste sur cet appareil.')}</p>
   <input type="file" accept=".json,application/json" aria-label="FIN/2 JSON"><section aria-live="polite"></section></details>`:''
  if(eligible)reader.querySelector('input').onchange=async e=>{
   const file=e.target.files[0],target=reader.querySelector('section')
   target.replaceChildren()
   if(!file)return
   const order={format:'FIN/2',category:key,ids:[...ids],language:locale,days:days[key]}
   try{
    if(file.size>131072)throw Error()
    const report=JSON.parse(await file.text())
    if(e.target.files[0]===file)target.innerHTML=renderBundle(order,report,t,0,true,indexes.stocks)
   }catch{if(e.target.files[0]===file)target.textContent=t('Expected a JSON file up to 128 KB.','Fichier JSON de 128 Ko maximum.')}
  }
  aside.innerHTML=`<div class="slipTitle"><b>${t('Your selection','Ta sélection')}</b><span class="mobilePrice">${'Ethereum'} · 1 IMD</span><small role="status">${ids.length} / 3</small></div>
  <div class="tokens">${ids.map(x=>`<button data-id="${x}" aria-label="${t('Remove','Retirer')} ${display(key,x)}">${display(key,x)} ×</button>`).join('')||`<span class="hint">${t('Choose a name to start','Choisis un nom pour commencer')}</span>`}</div>
  ${ids.length===3?`<div class="hint">${t('Remove one to swap.','Retire un choix pour le remplacer.')}</div>`:''}
  ${ids.length?`<label class="ack"><input type="checkbox" id="ack">${t('I understand predictions can be wrong and I could lose money. I decide whether to act.','Je comprends que les prévisions peuvent être erronées et que je peux perdre de l’argent. Je décide de les suivre ou non.')}</label>`:''}
  <div class="checkout-demo"><label for="period">${t('FORECAST PERIOD','HORIZON')}</label>
  <select id="period" aria-label="${t('Forecast period','Horizon')}" >${periods.map(d=>`<option value="${d}" ${days[key]===d?'selected':''}>${duration(d)}</option>`).join('')}</select>
  <div class="row">${t('Per report + gas','Par rapport + frais')}<b>1 IMD</b></div>
  <button class="cta" disabled>${eligible?t('Connect wallet','Connecter le portefeuille'):t('Choose supported assets','Actifs pris en charge requis')}</button></div>
  ${eligible?`<div id="picker"></div><p class="hint">${t('Real Ethereum purchase. Public selections. Payment is final even if the Swarm fails or returns incomplete research. Results are uncertain.','Achat réel sur Ethereum. Choix publics. Paiement définitif même si le Swarm échoue ou fournit une analyse incomplète. Résultats incertains.')}</p><button id="probe" disabled>${t('Check Swarm availability','Vérifier le Swarm')}</button>
  <div role="status" class="hint" id="result">${t('Check availability for free before connecting.','Vérifie la disponibilité gratuitement avant la connexion.')}</div>`:ids.length?`<div class="hint">${t('Choose supported assets for paid research. Other entries are drafts only.','Choisis des actifs pris en charge. Les autres restent en brouillon.')}</div>`:''}`
  const ack=aside.querySelector('#ack'),cta=aside.querySelector('.cta'),probe=aside.querySelector('#probe')
  if(eligible)bindPurchase(aside,{category:key,ids:[...ids],days:days[key],language:locale,ack:true},t)
  if(probe)ack.addEventListener('change',()=>{probe.disabled=!ack.checked})
  if(probe)probe.onclick=async()=>{
   if(probe.disabled||!ack.checked)return
   const result=aside.querySelector('#result')
   probe.disabled=true
   result.textContent=t('Checking the three research stages…','Vérification des trois étapes…')
   try{
    const response=await fetch('/api/swarm/markets/check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({category:key,ids,days:days[key],language:locale,ack:true}),signal:AbortSignal.timeout(16000)})
    if(!response.ok)throw Error()
    const data=await response.json()
    const status=value=>value===true?t('Yes','Oui'):value===false?t('No','Non'):t('Unknown','Inconnu')
    result.textContent=t('Plan accepted · ','Plan accepté · ')+status(data.admission)+t(' / Capacity · ',' / Capacité · ')+status(data.capacity)+t('. No order placed.','. Aucune commande.')
   }catch{result.textContent=t('Check unavailable. No order placed.','Vérification indisponible. Aucune commande.')}
   finally{probe.disabled=false}
  }
  aside.querySelector('select').onchange=e=>{days[key]=Number(e.target.value);save();refreshSlip()}

 }
 function filter(value){
  limit=24;group=value
  search.value=''
  refreshList()
 }
 filterBar.onclick=e=>{if(e.target.dataset.filter)filter(e.target.dataset.filter)}
 list.onclick=aside.onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
  if(button.hasAttribute('data-more')){limit+=24;refreshList();return}
  if(button.hasAttribute('data-reset')){filter('all');search.focus();return}
  const {id,star}=button.dataset
  if(!id&&!star)return
  const items=star?stars:ids,x=star||id
  const adding=!items.includes(x)
  if(!adding)items.splice(items.indexOf(x),1)
  else if(star||ids.length<3)items.push(x)
  else return
  save()
  const searched=adding&&id&&search.value
  if(searched)search.value=''
  refreshList()
  if(id)refreshSlip()
  const target=searched&&ids.length<3?search:
   list.querySelector(star?`[data-star="${star}"]`:`[data-id="${id}"]`)
  if(!searched||ids.length<3)(target||search).focus({preventScroll:true})
  else aside.querySelector('.cta').focus({preventScroll:true})
 }
 const form=main.querySelector('form')
 form.onsubmit=e=>{
  e.preventDefault()
  const data=new FormData(form),status=form.querySelector('span')
  const item=candidate(key,data.get('market'),data.get('ticker'),data.get('identity')||'')
  if(!item){status.textContent=t('Check the symbol, market and token address.','Vérifie le symbole, le marché et le contrat.');return}
  if(ids.length>=3){status.textContent=t('Remove one selection first.','Retire un choix avant de continuer.');return}
  let pos=requests[key].findIndex(r=>r.market===item.market&&(crypto&&item.identity!=='native'?r.identity===item.identity:r.ticker===item.ticker))
  if(pos<0){pos=requests[key].push(item)-1;hydrate(key)}
  const id='custom:'+pos
  if(!ids.includes(id))ids.push(id)
  save();form.reset();status.textContent='';form.closest('details').open=false
  filter('all');refreshSlip()
 }
 search.oninput=()=>{limit=24;group='all';refreshList()}
 const showListings=()=>{
  if(!list.isConnected||!liveRows[key]?.size)return
  const feed=crypto?(liveRows[key].values().next().value.market.split(' ')[0]+' USD'):'NYSE · Nasdaq'
  let btn=filterBar.querySelector('[data-filter="listed"]')
  if(!btn){
   btn=document.createElement('button')
   btn.dataset.filter='listed'
   filterBar.children[1].after(btn)
  }
  btn.textContent='+ '+liveRows[key].size+' · '+feed
  const info=main.querySelector('.directoryInfo')
  info.firstChild.textContent=feed+' · '+new Date(refreshed[key]).toLocaleTimeString(IMDlocale.region(locale))+' · '
  refreshList()
 }
 const retry=document.createElement('button')
 retry.type='button'
 retry.className='chip'
 retry.textContent='↻ '+(crypto?'Crypto':'NYSE · Nasdaq')
 const info=main.querySelector('.directoryInfo')
 info.append(' ',retry)
 const sync=async()=>{
  if(retry.disabled)return
  retry.disabled=true
  try{await updateListings(key);showListings();retry.hidden=true}
  catch(e){
   retry.hidden=false
   retry.textContent='↻ '+t('Retry','Réessayer')+' · '+(crypto?'Crypto':'NYSE · Nasdaq')+(/^\d{3}$/.test(e.message)?' ('+e.message+')':'')
  }finally{retry.disabled=false}
 }
 retry.onclick=sync
 sync()
 const onFocus=()=>{if(list.isConnected)sync();else window.removeEventListener('focus',onFocus)}
 window.addEventListener('focus',onFocus)
 const timer=setInterval(()=>{
  if(!list.isConnected){clearInterval(timer);window.removeEventListener('focus',onFocus)}
  else if(!document.hidden)sync()
 },900000)
 refreshList()
 refreshSlip()
}
function report(key,code='buy',draft=false){
 const crypto=key==='crypto'
 const base='#'+key+(draft?'/sample':'/example')
 main.innerHTML=`<section class="reportSheet">
 <div class="row"><a class="chip" href="#${key}">← ${t('Selections','Sélections')}</a><button id="print">${t('Print all 3 examples','Imprimer les 3 exemples')}</button></div>
 <h1>${crypto?t('Crypto outlook','Perspectives crypto'):t('Stock outlook','Perspectives boursières')}<em>.</em></h1>
 ${draft?`<div class="pending"><small>${t('DRAFT ONLY','BROUILLON')} · ${duration(days[key])}</small>
 ${baskets[key].map(x=>`<div><b>${display(key,x)}</b> · ${description(key,x)}${crypto&&memes[x]?t(' · Very high risk',' · Risque très élevé'):''}</div>`).join('')}
 <p class="hint">${t('No order placed. These selections need verification. The examples below are unrelated.','Aucune commande. Ces choix restent à vérifier. Les exemples ci-dessous sont indépendants.')}</p></div>`:''}
 <div class="row"><b>${t('Compare three fictional examples','Comparer trois exemples fictifs')}</b><span class="hint">${t('Select a card for details','Choisis une fiche pour en savoir plus')}</span></div>
 ${overview(key,base,code,t)}
 ${exampleCard(key,code,t)}
 <div class="row"><a href="#${crypto?'stocks':'crypto'}/example">${crypto?t('View stock example','Exemple boursier'):t('View crypto example','Exemple crypto')} →</a><a href="../#/">${t('All categories','Catégories')}</a></div></section>`
 const expanded=new Set()
 window.onbeforeprint=()=>{
  for(const section of main.querySelectorAll('.evidence')){
   if(!section.open){section.open=true;expanded.add(section)}
  }
 }
 window.onafterprint=()=>{for(const section of expanded)section.open=false;expanded.clear()}
 main.querySelector('#print').onclick=()=>window.print()
}
function render(){
 closeReport()
 main.querySelector('video')?.pause()
 const [,key,mode,code]=location.hash.match(/^#(crypto|stocks)(?:\/(sample|example)(?:\/(buy|hold|sell))?)?$/)||[]
 IMDlocale.select(language,locale)
 document.documentElement.lang=locale
 document.querySelector('.research-link').textContent=({de:'Meine Analysen',fr:'Mes recherches',es:'Mis análisis',it:'Le mie ricerche',ru:'Мои исследования',pt:'Minhas pesquisas',ja:'マイリサーチ',zh:'我的研究',hi:'मेरे शोध',th:'งานวิจัยของฉัน',pcm:'My research'})[locale]||'My Research'
 main.style.setProperty('--c',colors[key]||colors.sports)
 const paid=location.hash.match(/^#(crypto|stocks)\/order\/(0x[a-f0-9]{64})$/i)
 if(paid){reportPage(main,paid[1],paid[2],t,stockNames);return}
 if(mode==='example'){report(key,code);window.scrollTo(0,0);return}
 if(key&&!indexes[key]){
  const start=location.hash
  main.innerHTML=`<a href="../#/">← ${t('All categories','Catégories')}</a><p role="status">${t('Loading directory…','Chargement du répertoire…')}</p>`
  loadIndex(key).then(()=>{
   if(location.hash!==start)return
   if(indexes[key])render()
   else{main.querySelector('p').textContent=t('Directory unavailable.','Répertoire indisponible.');const b=document.createElement('button');b.textContent=t('Retry','Réessayer');b.onclick=render;main.append(b)}
  })
  return
 }
 if(!key)location.replace('../#/')
 else if(mode==='sample'&&baskets[key].length)report(key,code,true)
 else builder(key)
 window.scrollTo(0,0)
}
language.onchange=()=>{locale=language.value;IMDlocale.save(locale);save();render()}
window.onhashchange=render
render()
