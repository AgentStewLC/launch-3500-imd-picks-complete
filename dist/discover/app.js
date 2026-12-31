import {art} from './art.js'
const main=document.querySelector('main')
const language=document.querySelector('#language')
let saved={}
try{saved=JSON.parse(sessionStorage.getItem('imd.discover.v1'))||{}}catch{}
let fr=saved.fr??navigator.language.startsWith('fr')
const t=(a,b)=>fr?b:a
const colors={sports:'#58f1bc',crypto:'#ffb545',stocks:'#76c5ff'}
const assets={
 crypto:{BTC:'Bitcoin',ETH:'Ethereum',SOL:'Solana',XRP:'XRP Ledger',ADA:'Cardano',DOGE:'Dogecoin',AVAX:'Avalanche',LTC:'Litecoin',DOT:'Polkadot',BNB:'BNB Chain',TRX:'TRON',BCH:'Bitcoin Cash'},
 stocks:{NVDA:'NVIDIA',AAPL:'Apple',TSLA:'Tesla',MSFT:'Microsoft',GOOGL:'Alphabet A',AMZN:'Amazon',META:'Meta Platforms',AMD:'Advanced Micro Devices',NFLX:'Netflix',COIN:'Coinbase',INTC:'Intel',PLTR:'Palantir'}
}
const periods=[1,7,30,90,365]
const baskets={},days={}
for(const key of Object.keys(assets)){
 const ids=saved[key]?.ids
 baskets[key]=Array.isArray(ids)?[...new Set(ids.filter(x=>typeof x==='string'&&Object.hasOwn(assets[key],x)))].slice(0,3):[]
 days[key]=periods.includes(saved[key]?.days)?saved[key].days:7
}
function save(){
 const data={fr}
 for(const key of Object.keys(assets))data[key]={ids:baskets[key],days:days[key]}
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
 const ids=baskets[key],catalog=assets[key]
 main.innerHTML=`<a href="#">← ${t('All categories','Catégories')}</a>
 <h1>${title(key)} <em>/</em></h1><p>${t('Select up to three for one report. Your choices stay in this tab.','Choisis jusqu’à trois titres ou cryptos par rapport. Tes choix restent dans cet onglet.')}</p>
 <div class="layout"><section><label for="search">${key==='crypto'?t('NATIVE ASSETS','CRYPTOS NATIVES'):'NASDAQ'} · ${t('DEMO CATALOG','CATALOGUE DÉMO')}</label>
 <input id="search" type="search" placeholder="${t('Search by name or symbol','Rechercher par nom ou symbole')}">
 <div class="list"></div></section><aside class="panel"></aside></div>`
 const search=main.querySelector('input'),list=main.querySelector('.list'),aside=main.querySelector('aside')
 function refresh(){
 const matches=Object.keys(catalog).filter(x=>(x+' '+catalog[x]).toLowerCase().includes(search.value.trim().toLowerCase()))
 list.innerHTML=matches.map(x=>`<button class="pick" data-id="${x}" aria-pressed="${ids.includes(x)}" ${ids.length===3&&!ids.includes(x)?'disabled':''}><b>${x}<span class="hint">${catalog[x]}</span></b><span aria-hidden="true">${ids.includes(x)?'✓':'+'}</span></button>`).join('')||t('No matches in this demo. Try another symbol.','Aucun résultat dans la démo. Essaie un autre symbole.')
 aside.innerHTML=`<small aria-live="polite">${title(key)} · ${ids.length} / 3</small><h3>${t('Your selection','Ta sélection')}</h3>
 ${ids.map(x=>`<div class="row"><b>${x}</b><button data-id="${x}" aria-label="${t('Remove','Retirer')} ${x}">×</button></div>`).join('')||`<p>${t('Tap + to add your first selection.','Appuie sur + pour commencer.')}</p>`}
 ${ids.length===3?`<p class="hint">${t('Limit reached. Remove one to swap.','Limite atteinte. Retire un choix pour le remplacer.')}</p>`:''}
 <label for="period">${t('FORECAST PERIOD','HORIZON')}</label><select id="period">${periods.map(d=>`<option value="${d}" ${days[key]===d?'selected':''}>${duration(d)}</option>`).join('')}</select>
 <div class="row">${t('Planned price','Prix prévu')}<b>1 IMD</b></div>
 <button class="cta" ${ids.length?'':'disabled'}>${t('View sample report','Voir le rapport fictif')}</button>
 <p class="hint">${t('Free preview · No payment or Swarm request','Démo gratuite · Aucun paiement ni requête au Swarm')}</p>`
 aside.querySelector('select').onchange=e=>{days[key]=Number(e.target.value);save()}
 aside.querySelector('.cta').onclick=()=>location.hash=key+'/sample'
 }
 list.onclick=aside.onclick=e=>{
 const id=e.target.closest('[data-id]')?.dataset.id
 if(!id)return
 if(ids.includes(id))ids.splice(ids.indexOf(id),1)
 else if(ids.length<3)ids.push(id)
 save();refresh();list.querySelector('[data-id="'+id+'"]')?.focus({preventScroll:true})
 }
 search.oninput=refresh
 refresh()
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
 return `<article class="panel"><div class="row"><small>${t('FICTIONAL','FICTIF')} · ${x} / ${assets[key][x]}</small><b>${t('Risk','Risque')} · ${risk}</b></div>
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
