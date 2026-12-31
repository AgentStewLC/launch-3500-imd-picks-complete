// These fixtures are deliberately independent of the user's selected tickers.
export function exampleCard(key,code,t){
 const crypto=key==='crypto'
 const calls=['buy','hold','sell']
 const i=calls.indexOf(code)
 const label=[t('Buy','Acheter'),t('Hold','Conserver'),t('Sell','Vendre')][i]
 const direction=[t('Higher','Hausse'),t('Sideways','Stable'),t('Lower','Baisse')][i]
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
 return `<article class="panel sentiment ${code}">
 <div class="row"><small>${t('FICTIONAL EXAMPLE','EXEMPLE FICTIF')} · ${crypto?t('TOKEN','JETON'):t('COMPANY','SOCIÉTÉ')} ${'ABC'[i]}</small><b>${t('30 days','30 jours')} · USD</b></div>
 <div class="lead"><div><span>${t('Swarm sentiment','Avis du Swarm')}</span><h2>${label}</h2></div>
 <div><span>${t('Price outlook','Cours attendu')}</span><strong>${['↗','→','↘'][i]} ${direction}</strong></div>
 <div><span>${t('Risk','Risque')}</span><strong>${risk}</strong></div></div>
 <h3>${t('Why this call?','Pourquoi cet avis?')}</h3><p>${reason}</p>
 <div class="figures">${labels.map((x,j)=>`<div><strong>${values[j]}</strong><span>${x}</span></div>`).join('')}</div>
 <div class="brief"><b>${t('Key news','Actualité clé')}</b> ${news}</div>
 <div class="brief"><b>${t('What could change it','À surveiller')}</b> ${change}</div>
 <footer>${t('Illustration only. Fictional figures and news. No real research or investment advice.','Illustration seulement. Chiffres et actualités fictifs. Aucune recherche réelle ni conseil financier.')}</footer></article>`
}
