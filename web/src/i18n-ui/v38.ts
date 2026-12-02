/**
 * Strings added by V21 (original Swarm forecasts: executive summary, verdict chips, Swarm vs bookmaker bars, filters,
 * parlay disclosure, simplified selection copy and payment terms). One English key list and one row per language,
 * aligned by index. The worker's own translations, not reviewed by native speakers. Languages without a row fall back
 * to English for these strings. Earlier catalogues win only where this one has no entry.
 */
export const V38_KEYS = [
"Your forecasts at a glance",
"Swarm verdict",
"NO BET",
"BET",
"Swarm warning",
"Swarm",
"Bookmaker implied",
"Swarm versus bookmaker probability",
"Filter events",
"Sport",
"Confidence",
"Risk",
"Market",
"{a} of {n} events shown",
"No events match these filters.",
"Combining picks (parlay)",
"All win, if independent",
"Possible range with correlation",
"Theoretical combined odds (not executable)",
"Cross-book prices are illustrations only and cannot be placed as one bet. A parlay is never required.",
"How to read these forecasts",
"Probability is how likely the Swarm thinks a pick wins. Confidence is how strong its evidence is. Risk is how much could go wrong. Value (EV) compares probability with the price: a likely pick can still be poor value.",
"The numbers behind it",
"The Swarm named no supported alternative for this event.",
"The Swarm's original primary forecast, chosen from {n} outcomes across {m} markets.",
"The Swarm's original alternative #{n}.",
"Forecasts, alternatives, probabilities, odds, EV, confidence and verdicts are the Swarm's original conclusions, shown unchanged and in the Swarm's own order. Implied probability is 1 ÷ decimal odds.",
"Download original JSON (unchanged)",
"Select 1–14 events across your favorite sports.",
"Measured delivery: about {m} min for 1–4 events.",
"Research cutoff details",
"Payment terms",
"Price for this selection: {p} IMD (1–4 events 1 IMD, 5–9 events 1.5 IMD, 10–14 events 2 IMD). Gas is extra and goes to the Ethereum network, not to IMD PICKS.",
"The same selection cannot be paid twice from your wallet: an existing order is recovered instead of charged again.",
"Forecasts are research, not advice. No outcome is guaranteed.",
"Statistics and form",
"Goaltending",
"Injuries and availability",
"Counter-evidence",
"Price movement",
"Reviewer challenges"
] as const;
const row = (xs: readonly string[]) => Object.fromEntries(V38_KEYS.map((k, i) => [k, xs[i]]).filter(([, v]) => !!v));
const FR: readonly string[] = ["Vos prévisions en un coup d'œil", "Verdict du Swarm", "PAS DE PARI", "PARI", "Avertissement du Swarm", "Swarm", "Implicite bookmaker", "Probabilité Swarm contre bookmaker", "Filtrer les événements", "Sport", "Confiance", "Risque", "Marché", "{a} événements affichés sur {n}", "Aucun événement ne correspond à ces filtres.", "Combiner les pronostics (combiné)", "Tous gagnants, si indépendants", "Plage possible avec corrélation", "Cote combinée théorique (non exécutable)", "Les cotes de bookmakers différents sont illustratives et ne peuvent pas être jouées en un seul pari. Un combiné n'est jamais requis.", "Comment lire ces prévisions", "La probabilité indique les chances de gain estimées par le Swarm. La confiance mesure la solidité des preuves. Le risque indique ce qui peut mal tourner. La valeur (EV) compare la probabilité au prix : un pronostic probable peut rester de faible valeur.", "Les chiffres derrière", "Le Swarm n'a désigné aucune alternative étayée pour cet événement.", "Prévision principale originale du Swarm, choisie parmi {n} issues sur {m} marchés.", "Alternative originale n° {n} du Swarm.", "Prévisions, alternatives, probabilités, cotes, EV, confiance et verdicts sont les conclusions originales du Swarm, inchangées et dans son propre ordre. Probabilité implicite = 1 ÷ cote décimale.", "Télécharger le JSON original (inchangé)", "Choisissez 1 à 14 événements parmi vos sports préférés.", "Livraison mesurée : environ {m} min pour 1 à 4 événements.", "Détails de clôture de la recherche", "Conditions de paiement", "Prix de cette sélection : {p} IMD (1–4 événements 1 IMD, 5–9 événements 1,5 IMD, 10–14 événements 2 IMD). Le gaz est en plus et va au réseau Ethereum, pas à IMD PICKS.", "La même sélection ne peut pas être payée deux fois depuis votre portefeuille : la commande existante est récupérée au lieu d'être facturée à nouveau.", "Les prévisions sont de la recherche, pas un conseil. Aucun résultat n'est garanti.", "Statistiques et forme", "Gardiens de but", "Blessures et disponibilité", "Contre-arguments", "Évolution des cotes", "Objections du réviseur"];
const ES: readonly string[] = ["Tus pronósticos de un vistazo", "Veredicto del Swarm", "NO APOSTAR", "APOSTAR", "Aviso del Swarm", "Swarm", "Implícita de la casa", "Probabilidad Swarm frente a la casa", "Filtrar eventos", "Deporte", "Confianza", "Riesgo", "Mercado", "{a} de {n} eventos", "Ningún evento coincide con estos filtros.", "Combinar selecciones (parlay)", "Todas ganan, si son independientes", "Rango posible con correlación", "Cuota combinada teórica (no ejecutable)", "Las cuotas de distintas casas son ilustrativas y no se pueden apostar juntas. Nunca se requiere un parlay.", "Cómo leer estos pronósticos", "La probabilidad es cuán probable cree el Swarm que gane una selección. La confianza es la solidez de sus pruebas. El riesgo es cuánto puede salir mal. El valor (EV) compara la probabilidad con la cuota: una selección probable puede tener poco valor.", "Los números detrás", "El Swarm no indicó ninguna alternativa respaldada para este evento.", "Pronóstico principal original del Swarm, elegido entre {n} resultados en {m} mercados.", "Alternativa original n.º {n} del Swarm.", "Pronósticos, alternativas, probabilidades, cuotas, EV, confianza y veredictos son las conclusiones originales del Swarm, sin cambios y en su propio orden. Probabilidad implícita = 1 ÷ cuota decimal.", "Descargar JSON original (sin cambios)", "Selecciona de 1 a 14 eventos de tus deportes favoritos.", "Entrega medida: unos {m} min para 1–4 eventos.", "Detalles del cierre de la investigación", "Condiciones de pago", "Precio de esta selección: {p} IMD (1–4 eventos 1 IMD, 5–9 eventos 1,5 IMD, 10–14 eventos 2 IMD). El gas es aparte y va a la red Ethereum, no a IMD PICKS.", "La misma selección no se puede pagar dos veces desde tu billetera: se recupera el pedido existente en lugar de cobrarlo de nuevo.", "Los pronósticos son investigación, no asesoramiento. Ningún resultado está garantizado.", "Estadísticas y forma", "Porteros", "Lesiones y disponibilidad", "Contraargumentos", "Movimiento de cuotas", "Objeciones del revisor"];
const PT: readonly string[] = ["Suas previsões num relance", "Veredito do Swarm", "NÃO APOSTAR", "APOSTAR", "Aviso do Swarm", "Swarm", "Implícita da casa", "Probabilidade Swarm vs. casa", "Filtrar eventos", "Esporte", "Confiança", "Risco", "Mercado", "{a} de {n} eventos", "Nenhum evento corresponde a estes filtros.", "Combinar palpites (múltipla)", "Todos vencem, se independentes", "Faixa possível com correlação", "Odd combinada teórica (não executável)", "Odds de casas diferentes são ilustrativas e não podem ser apostadas juntas. Uma múltipla nunca é obrigatória.", "Como ler estas previsões", "Probabilidade é a chance que o Swarm atribui à vitória. Confiança é a força das evidências. Risco é o quanto pode dar errado. Valor (EV) compara a probabilidade com a odd: um palpite provável pode ter pouco valor.", "Os números por trás", "O Swarm não indicou alternativa sustentada para este evento.", "Previsão principal original do Swarm, escolhida entre {n} resultados em {m} mercados.", "Alternativa original nº {n} do Swarm.", "Previsões, alternativas, probabilidades, odds, EV, confiança e veredictos são as conclusões originais do Swarm, inalteradas e na ordem dele. Probabilidade implícita = 1 ÷ odd decimal.", "Baixar JSON original (inalterado)", "Selecione de 1 a 14 eventos dos seus esportes favoritos.", "Entrega medida: cerca de {m} min para 1–4 eventos.", "Detalhes do encerramento da pesquisa", "Condições de pagamento", "Preço desta seleção: {p} IMD (1–4 eventos 1 IMD, 5–9 eventos 1,5 IMD, 10–14 eventos 2 IMD). O gás é à parte e vai para a rede Ethereum, não para a IMD PICKS.", "A mesma seleção não pode ser paga duas vezes pela sua carteira: o pedido existente é recuperado em vez de cobrado de novo.", "Previsões são pesquisa, não conselho. Nenhum resultado é garantido.", "Estatísticas e forma", "Goleiros", "Lesões e disponibilidade", "Contra-argumentos", "Movimento das odds", "Objeções do revisor"];
const IT: readonly string[] = ["Le tue previsioni in breve", "Verdetto dello Swarm", "NESSUNA SCOMMESSA", "SCOMMESSA", "Avviso dello Swarm", "Swarm", "Implicita del bookmaker", "Probabilità Swarm contro bookmaker", "Filtra eventi", "Sport", "Fiducia", "Rischio", "Mercato", "{a} di {n} eventi", "Nessun evento corrisponde a questi filtri.", "Combinare i pronostici (multipla)", "Tutti vincenti, se indipendenti", "Intervallo possibile con correlazione", "Quota combinata teorica (non eseguibile)", "Le quote di bookmaker diversi sono illustrative e non giocabili come un'unica scommessa. Una multipla non è mai richiesta.", "Come leggere queste previsioni", "La probabilità indica quanto lo Swarm ritiene probabile la vittoria. La fiducia indica la solidità delle prove. Il rischio indica cosa può andare storto. Il valore (EV) confronta probabilità e quota: un pronostico probabile può avere poco valore.", "I numeri dietro", "Lo Swarm non ha indicato alternative supportate per questo evento.", "Previsione principale originale dello Swarm, scelta tra {n} esiti su {m} mercati.", "Alternativa originale n. {n} dello Swarm.", "Previsioni, alternative, probabilità, quote, EV, fiducia e verdetti sono le conclusioni originali dello Swarm, invariate e nel suo ordine. Probabilità implicita = 1 ÷ quota decimale.", "Scarica il JSON originale (invariato)", "Seleziona da 1 a 14 eventi dei tuoi sport preferiti.", "Consegna misurata: circa {m} min per 1–4 eventi.", "Dettagli sulla chiusura della ricerca", "Condizioni di pagamento", "Prezzo di questa selezione: {p} IMD (1–4 eventi 1 IMD, 5–9 eventi 1,5 IMD, 10–14 eventi 2 IMD). Il gas è a parte e va alla rete Ethereum, non a IMD PICKS.", "La stessa selezione non può essere pagata due volte dal tuo wallet: l'ordine esistente viene recuperato invece di essere addebitato di nuovo.", "Le previsioni sono ricerca, non consulenza. Nessun risultato è garantito.", "Statistiche e forma", "Portieri", "Infortuni e disponibilità", "Controargomenti", "Movimento delle quote", "Obiezioni del revisore"];
export const V38: Record<string, Record<string, string>> = { fr: row(FR), es: row(ES), pt: row(PT), it: row(IT) };
