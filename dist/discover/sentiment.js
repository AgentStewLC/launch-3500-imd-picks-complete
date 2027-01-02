import {assets} from './catalog.js?v=langs12'
import {validateReport,validateReportHeader,readableForecast} from './reportShape.js?v=delivery7'
// These fixtures are deliberately independent of the user's selected tickers.
function fixture(key,code,t){
 const crypto=key==='crypto'
 const calls=['buy','hold','sell']
 const i=calls.indexOf(code)
 const risk=crypto?t('High','Élevé'):[t('Moderate','Modéré'),t('Moderate','Modéré'),t('High','Élevé')][i]
 const labels=crypto?[t('24h spot volume','Volume au comptant sur 24 h'),t('Active wallets · 7d','Portefeuilles actifs · 7 j'),t('Supply growth · next 30d','Hausse de l’offre · 30 j')]:
 [t('Q2 revenue','Revenus du T2'),t('Annual growth','Croissance annuelle'),t('Operating margin','Marge opérationnelle')]
 const values=(crypto?[['$83M','+22%','+0.2%'],['$61M','+8%','+4%'],['$19M','−21%','+9%']]:
 [['$840M','+18%','24%'],['$640M','+7%','15%'],['$490M','−12%','6%']])[i]
 const [news,reason,change]=crypto?[
 [t('A payments app enabled transfers on the network.','Une appli de paiement accepte les transferts sur le réseau.'),
 t('More wallets are active and little new supply is due. If users keep transacting, demand could grow faster than supply over the next month.','L’activité augmente et peu de jetons seront émis. Si les utilisateurs restent actifs, la demande pourrait croître plus vite que l’offre ce mois-ci.'),
 t('If activity fades after the launch, the case for buying weakens.','Si l’activité retombe après le lancement, l’achat devient moins attrayant.')],
 [t('The project confirmed a token release in two weeks.','Le projet confirme une émission de jetons dans deux semaines.'),
 t('Usage is growing, but early holders may sell newly released tokens. We expect those forces to balance out. Existing holders can wait for clearer demand.','L’utilisation progresse, mais les premiers détenteurs pourraient vendre les jetons débloqués. Ces forces devraient se compenser. Mieux vaut attendre une demande plus nette.'),
 t('A sustained rise in buying after the release would favor a more positive view.','Des achats soutenus après le déblocage favoriseraient une hausse.')],
 [t('The team moved a large token release forward by one month.','L’équipe a avancé d’un mois un déblocage important.'),
 t('Fewer wallets are active just as more tokens are becoming available. With fewer buyers, fresh selling could push prices down even if activity stabilizes.','Moins de portefeuilles sont actifs alors que l’offre augmente. Les ventes pourraient faire baisser le prix même si l’activité se stabilise.'),
 t('A delayed release or a strong recovery in demand would weaken this view.','Un report ou une reprise de la demande affaiblirait ce scénario.')]
 ][i]:[
 [t('Management raised its sales outlook after two large contract renewals.','La direction relève ses prévisions de ventes après deux renouvellements majeurs.'),
 t('Sales rose 18% and operating margin improved from 20% to 24%. The renewals make that growth more credible. We expect stronger earnings estimates to support the share price.','Les ventes ont progressé de 18 % et la marge est passée de 20 % à 24 %. Les renouvellements renforcent cette tendance. Une révision des bénéfices à la hausse pourrait soutenir le cours.'),
 t('A margin below 20% would suggest the new contracts are less profitable.','Une marge sous 20 % indiquerait des contrats moins rentables.')],
 [t('The company kept its profit outlook unchanged despite higher sales.','La société maintient ses prévisions de bénéfices malgré la hausse des ventes.'),
 t('Sales grew, but operating margin slipped from 18% to 15%. Costs are absorbing the gains. We expect little price movement until profit growth catches up.','Les ventes progressent, mais la marge passe de 18 % à 15 %. Les coûts absorbent les gains. On prévoit peu de mouvement avant une reprise des bénéfices.'),
 t('A return to an 18% margin would make the outlook more positive.','Un retour à une marge de 18 % améliorerait les perspectives.')],
 [t('The largest customer postponed its next order.','Le premier client a reporté sa prochaine commande.'),
 t('Revenue fell 12% and operating margin halved from 12% to 6%. The delay leaves less room to cover fixed costs. We expect weaker earnings to weigh on the stock.','Les revenus reculent de 12 % et la marge passe de 12 % à 6 %. Le report complique la couverture des frais fixes. Le recul des bénéfices pourrait peser sur le cours.'),
 t('A confirmed replacement order could stabilize sales.','Une commande de remplacement confirmée pourrait stabiliser les ventes.')]
 ][i]
 const sources=['https://primary.example/fixture','https://market.example/fixture']
 const [upside,downside,dissent]=crypto?[
  t('More repeat users could sustain demand.','Des utilisateurs réguliers pourraient soutenir la demande.'),
  t('Thin order books could magnify selling.','Une faible liquidité pourrait amplifier les ventes.'),
  t('Wallet counts can rise without new buyers.','Plus de portefeuilles ne signifie pas plus d’acheteurs.')
 ]:[
  t('Higher sales could spread fixed costs across more orders.','Une hausse des ventes pourrait répartir les frais fixes sur plus de commandes.'),
  t('Higher costs could erase the profit on new sales.','La hausse des coûts pourrait annuler les profits supplémentaires.'),
  t('The share price may already reflect the announcement.','Le cours pourrait déjà refléter cette annonce.')
 ]
 return {
  id:(crypto?'TOKEN':'COMPANY')+'-'+('ABC'[i]),sentiment:code.toUpperCase(),
  view:['up','flat','down'][i],risk,reason,invalidation:change,upside,downside,dissent,
  referenceUSD:(crypto?[2.75,0.62,1.04]:[84,64,49])[i],
  observedUTC:'2026-07-20T20:00:00Z',targetUTC:'2026-08-19T20:00:00Z',
  news:{headline:news,publishedUTC:'2026-07-20T12:00:00Z',source:sources[0]},
  metrics:labels.map((label,j)=>({label,value:values[j],period:crypto?['24h','7d','30d'][j]:'Q2 2026',source:sources[crypto?1:0]})),
  sources
 }
}
const calls=['buy','hold','sell']
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function exampleBundle(key,t){
 const order={format:'FIN/2',category:key,language:t('en','fr'),days:30,
  ids:['A','B','C'].map(letter=>(key==='crypto'?'TOKEN-':'COMPANY-')+letter)}
 const report={...order,rows:calls.map(code=>fixture(key,code,t))}
 return {order,report}
}
function verdict(sentiment,t){
 return [t('Buy','Acheter'),t('Hold','Conserver'),t('Sell','Vendre')][calls.indexOf(sentiment.toLowerCase())]
}
function direction(view,t){
 return {up:t('↗ Higher','↗ Hausse'),flat:t('→ Sideways','→ Stable'),down:t('↘ Lower','↘ Baisse')}[view]
}
// This preview always labels reports as examples. No external links or prompt contents.
// Editorial context is separate from signed research. The PDF exports these same cards.
const cryptoNotes={
 en:['No headline supplied by the Swarm.','Contract count ≠ circulating supply.','Partnership announced'],
 fr:['Le Swarm ne fournit aucun titre.','Total du contrat ≠ offre en circulation.','Partenariat annoncé'],
 de:['Keine Schlagzeile vom Swarm.','Vertragswert ≠ Umlaufmenge.','Partnerschaft angekündigt'],
 es:['El Swarm no incluyó un titular.','Total del contrato ≠ oferta circulante.','Alianza anunciada'],
 pt:['O Swarm não incluiu manchete.','Total do contrato ≠ oferta em circulação.','Parceria anunciada'],
 it:['Nessun titolo fornito dallo Swarm.','Totale del contratto ≠ offerta circolante.','Partnership annunciata'],
 ru:['Swarm не указал заголовок.','Объём в контракте ≠ объём в обращении.','Объявлено партнёрство'],
 zh:['Swarm 未提供新闻标题。','合约总量 ≠ 流通量。','合作公告'],
 ja:['Swarmからの見出しなし。','コントラクトの総量 ≠ 流通量。','提携発表'],
 th:['Swarm ไม่ได้ระบุพาดหัวข่าว','ยอดในสัญญา ≠ ปริมาณหมุนเวียน','ประกาศความร่วมมือ'],
 hi:['Swarm ने कोई शीर्षक नहीं दिया।','अनुबंध की कुल संख्या ≠ परिसंचारी आपूर्ति।','साझेदारी की घोषणा'],
 pcm:['Swarm no give news headline.','Contract total no be circulating supply.','Partnership announcement']
}
function cryptoContext(row,language){
 const [empty,warning,partner]=cryptoNotes[language]||cryptoNotes.en
 const raw=row.metrics.some(m=>/totalSupply|contract (count|supply)|contract total supply/i.test(m.label))
 const qnt=row.id==='QNT'
 const cited=qnt && row.observedUTC.slice(0,10)>='2026-09-24' && row.sources.some(s=>{
  const u=new URL(s)
  return /^(www\.)?theclearinghouse\.org$/i.test(u.hostname)&&u.pathname.toLowerCase().startsWith('/payment-systems/articles/2026/09/the-clearing-house-partners-with-quant-to-advance')
 })
 const headline=row.news?row.news.headline:cited?partner+' · Quant × The Clearing House · 2026-09-24 · On-Chain Money Initiative':empty
 const snapshot=qnt&&raw&&row.observedUTC.startsWith('2026-12-31')&&row.metrics.some(m=>m.value.replace(/[,\s]/g,'').includes('45467000'))
 const supply=snapshot?warning+' '+(language==='en'?'Estimated circulating supply · ':'')+'≈ '+(14820000).toLocaleString(language==='pcm'?'en':language)+' QNT · CoinDesk · 2026-12-31':raw?warning:''
 const sources=snapshot?['https://www.coindesk.com/price/quant']:[]
 let note=''
 if(snapshot&&language==='en'&&row.observedUTC.startsWith('2026-12-31T22:15')&&row.targetUTC.startsWith('2027-01-30')){
  note='QuantNet supports ISO 20022. Quant helped establish ISO/TC 307. Watch Jan 4 (FedNow cross-border changes) and Jan 18, 2027 (OCC GENIUS Act rule). Neither establishes a FedNow partnership or required QNT purchases.'
  sources.push('https://quant.network/quant-net/','https://quant.network/principles/','https://www.frbservices.org/news/press-releases/fednow-enables-cross-border-capabilities/','https://www.occ.gov/news-issuances/bulletins/2026/bulletin-2026-50.html')
 }
 return {headline,supply,sources,note}
}
export function renderBundle(order,report,t,active=0,local=false,index){
 let rows
 try{
  if(local==='live'){validateReportHeader(order,report);rows=report.rows.map((row,i)=>readableForecast(order,row,order.ids[i]))}
  else{validateReport(order,report);rows=report.rows.map(row=>({row,evidenceIncomplete:false}))}
 }catch{
  return `<p role="alert">${t('Incomplete report. No results released.','Rapport incomplet. Aucun résultat publié.')}</p>`
 }
 const stamp=s=>esc(s.slice(0,16).replace('T',' '))+' UTC'
 const missing=t('Not supplied or invalid in original research','Absent ou invalide dans la recherche originale')
 const value=s=>esc(s??missing)
 return rows.map(({row,evidenceIncomplete},i)=>{
  const context=order.category==='crypto'?cryptoContext(row,order.language):null
  const title=esc(row.id)
  const stock=order.category==='stocks'
  const company=stock && (Object.hasOwn(assets.stocks,row.id)?assets.stocks[row.id]:index?.get(row.id)?.name)
  const identity=!stock&&local==='live'?`<h2 class="asset-identity" style="font-size:clamp(1.55rem,5vw,2.1rem);margin:0 0 .6rem;overflow-wrap:anywhere">${title}</h2>`:stock?`<h2 class="stock-identity">${title}${company?` <span>${esc(company)}</span>`:''}</h2>`:''
  const label=verdict(row.sentiment,t)
  return `<article class="panel sentiment ${row.sentiment.toLowerCase()} ${local||i===active?'current':'printOnly'}">
  <div class="row"><small>${local==='live'?'IMD SWARM':local?t('LOCAL FILE · UNVERIFIED','FICHIER LOCAL · NON VÉRIFIÉ'):t('FICTIONAL EXAMPLE','EXEMPLE FICTIF')}${stock?'':' · '+title}</small><b>${order.days} ${t('days','jours')} · USD</b></div>
  ${identity}
  <div class="lead"><div><span>${local===true?t('Sentiment','Avis'):t('Swarm sentiment','Avis du Swarm')}</span><h2>${label}</h2></div>
  <div><span>${t('Price outlook','Cours attendu')}</span><strong>${direction(row.view,t)}</strong></div>
  <div><span>${t('Risk','Risque')}</span><strong>${value(row.risk)}</strong></div></div>
  <h3>${t('Why this call?','Pourquoi cet avis?')}</h3><p>${value(row.reason)}</p>
  <div class="figures">${row.metrics.map(m=>`<div><strong>${esc(m.value)}</strong><span>${esc(m.label)}</span></div>`).join('')}</div>
  ${context?.supply?`<div class="brief"><b>IMD PICKS · ${title}</b> ${esc(context.supply)}</div>`:''}
  <div class="brief"><b>${t('Key news','Actualité clé')}</b> ${context?esc(context.headline):row.news?esc(row.news.headline):esc((cryptoNotes[order.language]||cryptoNotes.en)[0])}</div>
  <div class="brief"><b>${t('What could change it','À surveiller')}</b> ${value(row.invalidation)}</div>
  ${context?.note?`<div class="brief"><b>IMD PICKS · Context added after publication</b> ${esc(context.note)}</div>`:''}
  ${evidenceIncomplete?`<div class="brief" role="note"><b>${t('Evidence needs review','Données complémentaires à vérifier')}</b> ${t('The original forecast is retained. Some supporting fields are missing or do not meet the report format.','La prévision originale est conservée. Certaines données complémentaires sont absentes ou ne respectent pas le format du rapport.')}</div>`:''}
  <details class="evidence"><summary>${t('Scenarios & evidence','Scénarios et sources')}</summary>
  <p>${t('Reference','Référence')} · $${row.referenceUSD} · ${stamp(row.observedUTC)}<br>${t('Target','Échéance')} · ${stamp(row.targetUTC)}</p>
  ${[[t('Upside','Hausse'),row.upside],[t('Downside','Baisse'),row.downside],[t('Counterpoint','Objection'),row.dissent]].map(([name,body])=>`<div class="brief"><b>${name}</b> ${value(body)}</div>`).join('')}
  <p>${context?.sources.map(url=>'IMD PICKS · '+esc(url)+'<br>').join('')||''}${local?row.sources.map(esc).join('<br>'):t('Fictional source labels','Sources simulées')}<br>
  ${row.metrics.map(m=>`${esc(m.label)} · ${esc(m.period)} · ${esc(new URL(m.source).hostname)}`).join('<br>')}
  ${row.news?`<br>${stamp(row.news.publishedUTC)} · ${esc(new URL(row.news.source).hostname)}`:''}</p></details>
  <footer>${local==='live'?t('Swarm research · Verify facts independently. No guarantee or personalized advice.','Recherche Swarm · Vérifie les faits. Aucune garantie ni conseil personnalisé.'):local?t('Unverified import. No proof of origin or accuracy.','Import non vérifié. Origine et exactitude inconnues.'):t('Illustration only. Fictional figures and news. No real research or investment advice.','Illustration seulement. Chiffres et actualités fictifs. Aucune recherche réelle ni conseil financier.')}</footer></article>`
 }).join('')
}
export function exampleCard(key,code,t){
 const {order,report}=exampleBundle(key,t)
 return renderBundle(order,report,t,calls.indexOf(code))
}
export function overview(key,base,code,t){
 const {order,report}=exampleBundle(key,t)
 validateReport(order,report)
 return `<div class="overview">${report.rows.map(row=>{
  const call=row.sentiment.toLowerCase()
  return `<a class="${call}" href="${base}/${call}" aria-current="${code===call?'page':'false'}"><span>${esc(row.id)}</span><strong>${verdict(row.sentiment,t)}</strong><span>${direction(row.view,t)}</span></a>`
 }).join('')}</div>`
}
