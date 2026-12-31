import {art} from './art.js'
const main=document.querySelector('main')
const language=document.querySelector('#language')
let saved={}
try{saved=JSON.parse(sessionStorage.getItem('imd.discover.v1'))||{}}catch{}
let fr=saved.fr??navigator.language.startsWith('fr')
const t=(a,b)=>fr?b:a
const colors={sports:'#58f1bc',crypto:'#ffb545',stocks:'#76c5ff'}
import {assets,groups,findAssets,memes} from './catalog.js'
const favorites={}
const periods=[1,7,30,90,365]
const baskets={},days={}
for(const key of Object.keys(assets)){
 const stars=saved[key]?.stars
 favorites[key]=Object.keys(assets[key]).filter(x=>Array.isArray(stars)&&stars.includes(x))
 const ids=saved[key]?.ids
 baskets[key]=Array.isArray(ids)?[...new Set(ids.filter(x=>typeof x==='string'&&Object.hasOwn(assets[key],x)))].slice(0,3):[]
 days[key]=periods.includes(saved[key]?.days)?saved[key].days:7
}
function save(){
 const data={fr}
 for(const key of Object.keys(assets))data[key]={ids:baskets[key],days:days[key],stars:favorites[key]}
 try{sessionStorage.setItem('imd.discover.v1',JSON.stringify(data))}catch{}
}
const title=k=>k==='sports'?t('Sports Bets','Paris sportifs'):k==='crypto'?'Crypto':t('Stocks','Actions')
const duration=d=>d===1?'24 h':d===365?t('1 year','1 an'):d+t(' days',' jours')
function home(){
 main.innerHTML=`<small>IMD SWARM &nbsp; / &nbsp; ${t('PREDICTIONS','PRÉVISIONS')}</small>
 <h1>Beyond the <em>Odds.</em></h1>
 <p>${t('Choose a category. Pick what you want the Swarm to investigate.','Choisis une catégorie et indique au Swarm ce que tu veux analyser.')}</p>
 <div class="cards">${Object.keys(colors).map((k,i)=>`<a class="card" style="--c:${colors[k]}" href="${i?'#'+k:'../#/sports'}">
 <div class="art">${art(k)}</div><div class="copy"><h2>${title(k)}</h2>
 <p>${[t('Explore matchups, betting markets and alternative picks.','Explore les matchs, les paris et les pronostics alternatifs.'),t('Compare token trends, liquidity and network activity.','Compare les tendances, la liquidité et l’activité des réseaux.'),t('Compare earnings, business outlooks and market risks.','Compare les résultats, les perspectives et les risques.')][i]}</p>
 <div class="row"><b>${[t('1–14 events','1–14 événements'),t('1–3 assets','1–3 cryptos'),t('1–3 stocks','1–3 actions')][i]}</b><em>${i?'1':'1–2'} IMD</em></div>
 <span class="cta">${[t('Open sports','Voir les sports'),t('Choose crypto','Choisir mes cryptos'),t('Choose stocks','Choisir mes actions')][i]}</span></div></a>`).join('')}</div>
 <p class="hint" style="margin-top:24px">${t('Sports opens the existing site. Crypto and Stocks are free demos with sample reports. Each category has its own order.','Sports ouvre le site existant. Crypto et Actions sont des démos gratuites avec rapports fictifs. Chaque catégorie a sa propre commande.')}</p>`
}
function builder(key){
 const ids=baskets[key],catalog=assets[key],stars=favorites[key]
 const crypto=key==='crypto'
 let group='all'
 const filters=[['all',t('All','Tout')],['stars',t('★ Favorites','★ Favoris')],...groups[key].map(([en,fr],i)=>[String(i),t(en,fr)])]
 main.innerHTML=`<div class="row"><a href="#">← ${t('All categories','Catégories')}</a><small>${t('FREE DEMO','DÉMO GRATUITE')}</small></div>
 <h1 class="browse-title">${crypto?t('Choose crypto','Choisis tes cryptos'):t('Choose stocks','Choisis tes actions')}<em>.</em></h1>
 <p>${t('Tap up to 3 for one report. Tap again to remove.','Touche jusqu’à 3 choix pour un rapport. Touche à nouveau pour retirer.')}</p>
 <div class="layout"><section class="browse">
 <div class="searchwrap"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg>
 <input id="search" autocomplete="off" type="search" aria-label="${t('Search by name or symbol','Rechercher par nom ou symbole')}" placeholder="${crypto?t('Search Bitcoin, ETH, Ripple…','Cherche Bitcoin, ETH, Ripple…'):t('Search Apple, TSLA, Google…','Cherche Apple, TSLA, Google…')}"></div>
 <div class="filters">${filters.map(([value,label])=>`<button data-filter="${value}">${label}</button>`).join('')}</div>
 <div class="matches hint" role="status"></div>
 <div class="list"></div></section><aside class="panel slip"></aside></div>`
 const search=main.querySelector('input'),list=main.querySelector('.list'),aside=main.querySelector('aside')
 const filterBar=main.querySelector('.filters')
 const names={BTC:'₿',ETH:'Ξ',SOL:'◎',DOGE:'Ð',LTC:'Ł',XRP:'X',ADA:'A'}
 function refreshList(){
  const matches=findAssets(key,search.value,group,stars)
  for(const b of filterBar.children)b.setAttribute('aria-pressed',String(b.dataset.filter===group))
  main.querySelector('.matches').textContent=(crypto?t('Crypto','Cryptos'):'NASDAQ')+' · '+matches.length+' / '+Object.keys(catalog).length
  if(crypto&&group==='0')main.querySelector('.matches').textContent=t('Only DOGE, SHIB and PEPE · High volatility · No token imports','DOGE, SHIB et PEPE uniquement · Forte volatilité · Aucun ajout externe')
  list.innerHTML=matches.map(x=>{
   const chosen=ids.includes(x),starred=stars.includes(x)
   return `<div class="asset ${chosen?'chosen':''}">
   <button class="pick" data-id="${x}" aria-pressed="${chosen}" ${ids.length===3&&!chosen?'disabled':''}>
   <i aria-hidden="true" style="--h:${(Object.keys(catalog).indexOf(x)*83+(crypto?35:206))%360}">${names[x]||x.slice(0,2)}</i>
   <b>${x}<span class="hint">${catalog[x]}${memes[x]?' · '+(x==='DOGE'?t('Native','Natif'):'Ethereum'):''}</span></b><span aria-hidden="true">${chosen?'✓':'+'}</span></button>
   <button class="star" data-star="${x}" aria-pressed="${starred}" aria-label="${t('Favorite','Favori')} ${x}">${starred?'★':'☆'}</button></div>`
  }).join('')||`<div class="empty">${group==='stars'&&!stars.length?t('Tap ☆ beside a name to save it here in this tab.','Touche ☆ à côté du nom pour le garder ici dans cet onglet.'):t('No matches in this demo. Try another name or ticker.','Aucun résultat dans la démo. Essaie un autre nom ou symbole.')}<br><button data-reset>${t('Show all','Tout afficher')}</button></div>`
 }
 function refreshSlip(){
  aside.innerHTML=`<div class="slipTitle"><b>${t('Your selection','Ta sélection')}</b><span class="mobilePrice">${t('Planned','Prévu')} · 1 IMD</span><small role="status">${ids.length} / 3</small></div>
  <div class="tokens">${ids.map(x=>`<button data-id="${x}" aria-label="${t('Remove','Retirer')} ${x}">${x} ×</button>`).join('')||`<span class="hint">${t('Choose a name to start','Choisis un nom pour commencer')}</span>`}</div>
  ${ids.length===3?`<div class="hint">${t('Remove one to swap.','Retire un choix pour le remplacer.')}</div>`:''}
  <div class="checkout-demo"><label for="period">${t('FORECAST PERIOD','HORIZON')}</label>
  <select id="period" aria-label="${t('Forecast period','Horizon')}" >${periods.map(d=>`<option value="${d}" ${days[key]===d?'selected':''}>${duration(d)}</option>`).join('')}</select>
  <div class="row">${t('Planned price','Prix prévu')}<b>1 IMD</b></div>
  <button class="cta" ${ids.length?'':'disabled'}>${t('View sample report','Rapport fictif')}</button></div>
  <div class="hint demoNote">${t('Free demo · No payment or Swarm request','Démo gratuite · Aucun paiement ni requête au Swarm')}</div>`
  aside.querySelector('select').onchange=e=>{days[key]=Number(e.target.value);save()}
  aside.querySelector('.cta').onclick=()=>location.hash=key+'/sample'
 }
 function filter(value){
  group=value
  search.value=''
  refreshList()
 }
 filterBar.onclick=e=>{if(e.target.dataset.filter)filter(e.target.dataset.filter)}
 list.onclick=aside.onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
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
 search.oninput=()=>{group='all';refreshList()}
 refreshList()
 refreshSlip()
}
function report(key){
 const crypto=key==='crypto'
 const cases=[
 [t('Upward bias','Tendance haussière'),t('Moderate','Modéré'),crypto?t('Network activity rises while trading stays liquid.','L’activité du réseau augmente et les échanges restent liquides.'):t('Revenue grows faster than costs.','Les revenus progressent plus vite que les coûts.'),crypto?t('A drop in liquidity could reverse the move.','Une baisse de liquidité pourrait inverser la tendance.'):t('Lower guidance could erase the gains.','Des prévisions revues à la baisse pourraient effacer les gains.')],
 [t('Range-bound','Stable'),t('Elevated','Élevé'),crypto?t('New supply offsets stronger demand.','La nouvelle offre compense la hausse de la demande.'):t('Higher sales offset shrinking margins.','La hausse des ventes compense la baisse des marges.'),t('A surge in volume could break the range.','Un pic de volume pourrait changer la tendance.')],
 [t('Downward bias','Tendance baissière'),t('High','Fort'),crypto?t('Selling accelerates as market depth falls.','Les ventes accélèrent et le carnet d’ordres se dégarnit.'):t('Rising debt costs put pressure on profits.','Le coût de la dette pèse sur les profits.'),t('Stronger demand could support a rebound.','Une demande accrue pourrait soutenir une reprise.')]
 ]
 main.innerHTML=`<div class="row"><a class="chip" href="#${key}">← ${t('Edit selection','Modifier')}</a><button id="print">${t('Print / Save PDF','Imprimer / PDF')}</button></div>
 <h1>${t('Sample report','Rapport fictif')}</h1>
 <small>${title(key)} · ${duration(days[key])}</small>
 <p>${t('Fictional examples in selection order. Changing the symbol or period only changes the labels. No live data, Swarm research or investment advice.','Exemples fictifs dans l’ordre de sélection. Seuls les libellés changent selon le symbole et la durée. Aucune donnée réelle, recherche Swarm ou recommandation financière.')}</p>
 ${baskets[key].map((x,i)=>{
 const [view,risk,reason,alt]=cases[i]
 const meme=crypto&&memes[x]
 return `<article class="panel"><div class="row"><small>${t('FICTIONAL','FICTIF')} · ${x} / ${assets[key][x]}</small><b>${t('Risk','Risque')} · ${meme?t('Very high','Très élevé'):risk}</b></div>
 ${meme?`<p>${t('Memecoin · Liquidity can vanish quickly. Social activity alone is unreliable.','Memecoin · La liquidité peut disparaître rapidement. Les réseaux sociaux seuls sont peu fiables.')}</p>`:''}
 <h2>${view}</h2><p>${reason}</p>
 <div class="line"><b>${t('What could change this?','Ce qui pourrait changer la tendance')}</b><br>${alt}</div>
 <details><summary>${t('Evidence to check','Éléments à vérifier')}</summary><p>${crypto?t('Compare on-chain transactions with exchange volumes and order book depth.','Comparer les transactions sur la chaîne, les volumes et la profondeur du carnet.'):t('Check the latest filings, earnings guidance and sector benchmarks.','Vérifier les derniers états financiers, les prévisions et le secteur.')}</p>
 <span class="hint">${t('Sources and probability unavailable in this demo.','Sources et probabilité indisponibles dans la démo.')}</span></details></article>`
 }).join('')}<a href="#">← ${t('All categories','Catégories')}</a>`
 main.querySelector('#print').onclick=()=>window.print()
}
function render(){
 const [,key,sample]=location.hash.match(/^#(crypto|stocks)(\/sample)?$/)||[]
 language.textContent=fr?'EN':'FR'
 document.documentElement.lang=fr?'fr':'en'
 main.style.setProperty('--c',colors[key]||colors.sports)
 if(!key)home()
 else if(sample&&baskets[key].length)report(key)
 else builder(key)
 window.scrollTo(0,0)
}
language.onclick=()=>{fr=!fr;save();render()}
window.onhashchange=render
render()
