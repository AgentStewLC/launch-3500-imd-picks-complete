import { useSyncExternalStore } from "react";
import { FR_FLOW } from "./i18n-flow";
import { DICTS, FR_NEW } from "./i18n-langs";
import { FR_PAY, PAY_DICTS } from "./i18n-pay";
import { FR_UI, SAME, UI_DICTS } from "./i18n-ui";
import { V16_DICTS } from "./i18n-v16";
import { REPORT_READINESS_I18N } from "./i18n-report-readiness";

/**
 * Thirteen languages (V16 recovers Hindi, requested in V15). Strings are written in English in the source and looked up by that text, so a missing entry
 * falls back (Nigerian Pidgin → English, others → English) instead of showing a key. Every language has an entry for every
 * interface string: i18n-langs.ts (core), i18n-pay.ts (checkout, wallet, tutorial) and i18n-ui/ (everything else);
 * scripts/i18n-check.mjs fails the moment a t()/tr() string lacks one. `{n}` placeholders are filled from the second argument.
 */
export const LANGS = [
  { id: "en", label: "English", short: "EN" }, { id: "de", label: "Deutsch", short: "DE" }, { id: "fr", label: "Français", short: "FR" }, { id: "es", label: "Español", short: "ES" },
  { id: "ru", label: "Русский", short: "RU" }, { id: "ja", label: "日本語", short: "JA" }, { id: "zh", label: "中文", short: "ZH" },
  { id: "pt", label: "Português", short: "PT" }, { id: "it", label: "Italiano", short: "IT" }, { id: "th", label: "ไทย", short: "TH" },
  { id: "en-NG", label: "English (Nigeria)", short: "EN-NG" }, { id: "pcm", label: "Naijá (Pidgin)", short: "PCM" }, { id: "hi", label: "हिन्दी", short: "HI" },
] as const;
export type Lang = (typeof LANGS)[number]["id"];
/** Intl locale per language, used for dates and numbers. */
export const LOCALES: Record<Lang, string> = { de: "de-DE", en: "en-US", fr: "fr-FR", es: "es-ES", ru: "ru-RU", ja: "ja-JP", zh: "zh-CN", pt: "pt-BR", it: "it-IT", th: "th-TH", "en-NG": "en-NG", pcm: "en-NG", hi: "hi-IN" };
import { DE } from "./i18n-de";
const KEY = "imd-picks:lang";
const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.id === v);
/**
 * The stored language (an explicit choice in the selector, kept in localStorage), else English. The brief requires
 * English for every new visitor, so the browser's language is deliberately not used; `nav` is accepted and ignored.
 */
export const detect = (stored: string | null, _nav?: string): Lang => (isLang(stored) ? stored : "en");
const initial = (): Lang => {
  let v: string | null = null;
  try { v = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  return detect((globalThis as typeof globalThis & {IMDlocale?: {current:()=>string}}).IMDlocale?.current?.()??v, typeof navigator !== "undefined" ? navigator.language : "");
};
let lang: Lang = initial();
const subs = new Set<() => void>();
export const setLang = (l: Lang) => {
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* storage blocked */ }
  document.documentElement.lang = l;
  subs.forEach((f) => f());
};
export const getLang = () => lang;
if (typeof document !== "undefined") document.documentElement.lang = lang;

const FR: Record<string, string> = {
  "The delivery service did not answer the capacity check in time": "Le service de livraison n’a pas répondu à temps au contrôle de capacité",
  "The delivery service responded, but its capacity status could not be read": "Le service de livraison a répondu, mais son état de capacité n’a pas pu être lu",
  "The delivery service could not return a valid capacity status": "Le service de livraison n’a pas pu fournir un état de capacité valide",
  "The delivery service is temporarily unavailable": "Le service de livraison est temporairement indisponible",
  "The admission check timed out. Nothing was charged.": "Le contrôle d’admission a dépassé le délai prévu. Aucun montant n’a été débité.",
  "The delivery service responded, but its admission answer could not be read. Nothing was charged.": "Le service de livraison a répondu, mais sa réponse d’admission n’a pas pu être lue. Aucun montant n’a été débité.",
  "All sports, leagues & esports": "Tous les sports, ligues et esports",
  "All scheduled sports": "Tous les sports du calendrier",
  "Explore all sports & esports": "Explorer tous les sports et esports",
  "Research an unlisted event": "Analyser un événement absent",
  "Bring an event for research": "Ajouter un événement à analyser",
  "Live schedules cover selected competitions. Bring an event and its market for research in any category.": "Les calendriers couvrent certaines compétitions. Ajoutez un événement et son marché à analyser dans n’importe quelle catégorie.",
  "No verified fixtures are listed here for {s} right now.": "Aucun événement vérifié de {s} n’est affiché ici pour le moment.",
  "Racing": "Courses", "Specials": "Événements spéciaux",
  "Unlisted-event research": "Recherche sur un événement absent du calendrier",
  "Customer-supplied events need a separate unlisted-event research request.": "Les événements fournis par le client nécessitent une demande de recherche distincte.",
  "The research request could not be validated. Nothing was charged.": "La demande de recherche n’a pas pu être validée. Aucun montant n’a été débité.",
  "You supplied these event details, start times, sources and selections. They have not been verified by a schedule feed. You are paying for the Swarm to verify and research them; it may return insufficient evidence without a prediction.": "Vous avez fourni ces détails, heures, sources et choix. Ils n’ont pas été vérifiés par un calendrier. Vous payez pour que le Swarm les vérifie et les analyse; il peut conclure que les preuves sont insuffisantes et ne pas proposer de pronostic.",
  "The research deadline uses your stated start time. Copied odds are customer observations, not live prices. These events are not automatically graded or included in the verified performance record.": "Le délai de recherche repose sur l’heure que vous avez indiquée. Les cotes copiées sont vos observations, pas des prix en direct. Ces événements ne sont ni évalués automatiquement ni inclus dans le bilan de performance vérifié.",
  "Stake slip": "Coupon Stake",
  // navigation and chrome
  "Home": "Accueil", "Sports": "Sports", "My Picks": "Mes choix", "My Research": "Mes analyses", "Track Record": "Historique", "Swap": "Échange", "How It Works": "Fonctionnement",
  "Skip to content": "Aller au contenu", "Picks": "Choix", "Language": "Langue",
  "Research, not betting advice. No profit is guaranteed. 18+ or the legal age where you live. Help: 1-800-GAMBLER.": "Recherche, pas un conseil de pari. Aucun gain garanti. 18 ans et plus, ou l'âge légal chez vous. Aide : 1-800-GAMBLER.",
  "1 IMD per analysis plus Ethereum gas, paid in the IMD token {token} on Ethereum Mainnet. Every payment is public on Etherscan.": "1 IMD par analyse plus le gaz Ethereum, payé avec le jeton IMD {token} sur Ethereum Mainnet. Chaque paiement est public sur Etherscan.",
  "Payment terms and disclosures": "Conditions et divulgations de paiement",
  // home
  "Beyond the Odds.": "Au-delà des cotes.",
  "You select the games. The Swarm does the thinking.": "Vous choisissez les matchs. Le Swarm réfléchit.",
  "Pick 1 to 14 events. For 1 IMD, AI agents form their own probabilities and test them against the bookmaker's.": "Choisissez 1 à 14 événements. Pour 1 IMD, des agents IA établissent leurs propres probabilités et les confrontent à celles du bookmaker.",
  "Select events": "Choisir des événements", "Research {n} for 1 IMD": "Analyser {n} pour 1 IMD",
  "Upcoming events": "Événements à venir", "All {n} events": "Les {n} événements", "Browse sports": "Parcourir les sports",
  "Percentages beside each name are the bookmaker's no-vig probabilities from the ESPN line, not the Swarm's.": "Les pourcentages à côté des noms sont les probabilités sans marge du bookmaker (ligne ESPN), pas celles du Swarm.",
  "Seven sports, one analysis": "Sept sports, une analyse",
  "You select": "Vous choisissez", "Up to 14 events across UFC, NHL, NFL, NBA, MLB, tennis and football.": "Jusqu'à 14 événements en UFC, NHL, NFL, NBA, MLB, tennis et football.",
  "The Swarm researches": "Le Swarm analyse", "Specialists, a model, both sides argued and a critic. No pick when there is no edge.": "Des spécialistes, un modèle, les deux camps défendus et un critique. Aucun choix sans avantage.",
  "Results stay public": "Les résultats restent publics", "Timestamped on Ethereum before kick-off and settled from ESPN finals, wins and losses alike.": "Horodaté sur Ethereum avant le début et réglé à partir des résultats ESPN, victoires comme défaites.",
  "Recent research": "Analyses récentes", "Open": "Ouvrir", "Reading Ethereum…": "Lecture d'Ethereum…",
  "No paid analyses yet. Yours could be the first.": "Aucune analyse payée pour l'instant. La vôtre pourrait être la première.",
  "Analyses paid on Ethereum": "Analyses payées sur Ethereum", "Reports delivered": "Rapports livrés", "Delivered": "Livré", "Ended": "Terminé", "Researching": "En cours d'analyse",
  "Verified performance": "Performance vérifiée", "No verified results yet": "Aucun résultat vérifié pour l'instant",
  // sports
  "Date": "Date", "Any day": "Tous les jours", "Today": "Aujourd'hui", "Tomorrow": "Demain", "Next 7 days": "7 prochains jours", "Later": "Plus tard",
  "League": "Ligue", "All leagues": "Toutes les ligues", "All": "Tous", "Favorites": "Favoris",
  "Search teams, fighters, players": "Rechercher équipes, combattants, joueurs", "Search teams, fighters or players": "Rechercher équipes, combattants ou joueurs",
  "Tap an event to add it. Select 1 to {n} events from any sports.": "Touchez un événement pour l'ajouter. Choisissez 1 à {n} événements de tous les sports.",
  "Research closes 3 hours before the start, so the Swarm has time to work. Events inside that window are greyed out.": "L'analyse ferme 3 heures avant le début pour laisser le temps au Swarm. Les événements dans ce délai sont grisés.",
  "Add": "Ajouter", "Added": "Ajouté", "Compare": "Comparer", "Hide": "Masquer", "Starts too soon to research": "Commence trop tôt pour être analysé", "No bookmaker line yet": "Pas encore de cote",
  "Added {x}.": "{x} ajouté.", "Removed {x}.": "{x} retiré.", "You can select at most {n} events. Remove one to add this.": "Vous pouvez choisir au plus {n} événements. Retirez-en un pour ajouter celui-ci.",
  "This event starts in under 3 hours, too soon for the Swarm to research it.": "Cet événement commence dans moins de 3 heures, trop tôt pour que le Swarm l'analyse.",
  "Bookmaker no-vig": "Bookmaker sans marge", "Record": "Bilan", "Venue": "Lieu", "Spread": "Écart", "Total": "Total", "Local time": "Heure locale", "Research closes": "Fin des analyses",
  "Favorite team": "Équipe favorite", "Add {x} to favorites": "Ajouter {x} aux favoris", "Remove {x} from favorites": "Retirer {x} des favoris",
  "No favorites yet. Tap the star beside a team or athlete in a matchup.": "Pas encore de favoris. Touchez l'étoile à côté d'une équipe ou d'un athlète.",
  // slip
  "Your selection": "Votre sélection", "{n} of {m}": "{n} sur {m}", "One analysis": "Une analyse", "plus Ethereum gas": "plus le gaz Ethereum",
  "Add 1 to {n} upcoming events from any sports. The Swarm chooses the markets and may recommend no pick.": "Ajoutez 1 à {n} événements à venir. Le Swarm choisit les marchés et peut ne recommander aucun choix.",
  "Research {n} events for 1 IMD": "Analyser {n} événements pour 1 IMD", "Research 1 event for 1 IMD": "Analyser 1 événement pour 1 IMD", "Add an event to continue": "Ajoutez un événement pour continuer",
  "Starts too soon, will be left out": "Commence trop tôt, sera exclu", "Name this selection": "Nommer cette sélection", "Save": "Enregistrer", "Saved to My Research.": "Enregistré dans Mes analyses.",
  "Saved automatically in this browser.": "Enregistré automatiquement dans ce navigateur.", "Remove {x}": "Retirer {x}", "Clear all": "Tout effacer",
  "Follow-up question for the Swarm (optional)": "Question complémentaire pour le Swarm (facultatif)",
  "Included in the next analysis of this selection. It is part of the same 1 IMD analysis; asking about a selection already researched starts a new analysis at 1 IMD.": "Incluse dans la prochaine analyse de cette sélection. Elle fait partie de la même analyse à 1 IMD ; une question sur une sélection déjà analysée lance une nouvelle analyse à 1 IMD.",
  "{n} selected · review": "{n} choisis · voir", "{n} selected · save": "{n} choisis · enregistrer", "Research for 1 IMD": "Analyser pour 1 IMD",
  "No events selected yet.": "Aucun événement choisi.", "Remove": "Retirer", "Draw": "Nul", "Bookmaker margin": "Marge du bookmaker", "no line": "pas de cote",
  // dashboard
  "Connect MetaMask or Rabby to see balances, research and transactions. Saved selections below work without a wallet.": "Connectez MetaMask ou Rabby pour voir soldes, analyses et transactions. Les sélections enregistrées fonctionnent sans portefeuille.",
  "Connect wallet": "Connecter le portefeuille", "Saved selections": "Sélections enregistrées", "Load": "Charger", "Delete": "Supprimer",
  "Research": "Analyses", "Transactions": "Transactions", "Notifications": "Notifications", "Total IMD spent here, confirmed": "IMD dépensés ici, confirmés",
  "Notify me when a report is ready": "Me prévenir quand un rapport est prêt", "Notifications are on for this browser.": "Les notifications sont activées pour ce navigateur.",
  "Notifications are blocked in this browser's settings.": "Les notifications sont bloquées dans les réglages du navigateur.",
  "Recovered from Ethereum": "Récupéré depuis Ethereum", "All public analyses": "Toutes les analyses publiques",
  // how
  "Interactive tutorial": "Tutoriel interactif", "Play responsibly": "Jouez de façon responsable", "What the Swarm does": "Ce que fait le Swarm", "Not available": "Non disponible",
  "Get a wallet": "Obtenir un portefeuille", "Connect it": "Le connecter", "Switch to Ethereum": "Passer sur Ethereum", "Add some ETH": "Ajouter de l'ETH", "Get 1 IMD": "Obtenir 1 IMD", "Request research": "Demander l'analyse",
  "Next up": "À suivre", "Closed": "Fermé", "Done": "Fait", "To do": "À faire", "Next step": "Étape suivante",
};

const forecastLabels: Partial<Record<Lang, string>> = {
  fr: "Pronostic seulement", es: "Solo pronóstico", pt: "Apenas previsão", it: "Solo pronostico",
  ru: "Только прогноз", ja: "予測のみ", zh: "仅供预测", th: "การคาดการณ์เท่านั้น", hi: "केवल पूर्वानुमान", pcm: "Na forecast only",
};
const sampleKey = "First pre-event forecast per game, settled binary outcomes only.";
const sampleLabels: Partial<Record<Lang, string>> = {
  fr: "Premier pronostic avant chaque match, uniquement les résultats gagnés ou perdus sans possibilité de remboursement.",
  es: "Primer pronóstico previo por partido, solo resultados binarios resueltos.",
  pt: "Primeiro prognóstico pré-jogo por partida, apenas resultados binários definidos.",
  it: "Primo pronostico prima della partita, solo esiti binari definitivi.",
  ru: "Первый прогноз до начала матча. Только завершённые события с двумя исходами.",
  ja: "各試合の開始前の最初の予測。勝敗が確定した二択の結果のみ。",
  zh: "每场比赛的首次赛前预测，仅计入已结算的二元结果。",
  th: "ใช้คำทำนายแรกก่อนเริ่มแต่ละเกม เฉพาะผลสองทางที่ตัดสินแล้ว",
  hi: "हर मैच से पहले का पहला अनुमान। केवल तय हो चुके दो संभावित नतीजों वाले चयन।",
  pcm: "First prediction before each game. Only settled picks wey fit win or lose.",
};
const dictsFor = (l: Lang): Record<string, string>[] =>
  l === "fr" ? [V16_DICTS.fr, FR, FR_FLOW, FR_NEW, FR_PAY, FR_UI, SAME] : [V16_DICTS[l], (DICTS as Record<string, Record<string, string>>)[l], (PAY_DICTS as Record<string, Record<string, string>>)[l], (UI_DICTS as Record<string, Record<string, string>>)[l]].filter(Boolean);
const scheduleKeys = ["Loading more schedules…", "Showing recently loaded fixtures while their schedule is unavailable. Old odds are hidden. Events are checked again before payment.", "Partial schedule. Some events may be missing.", "Some leagues only provide the first 7 days in this view."];
const scheduleRows: Partial<Record<Lang, string[]>> = {
  fr: ["Chargement des autres calendriers…", "Les derniers matchs chargés restent affichés pendant l’indisponibilité de leur calendrier. Les anciennes cotes sont masquées. Les événements seront revérifiés avant le paiement.", "Calendrier partiel. Certains événements peuvent manquer.", "Pour certaines ligues, seuls les 7 premiers jours sont affichés."],
  es: ["Cargando más calendarios…", "Se muestran los eventos cargados recientemente mientras su calendario no está disponible. Las cuotas antiguas se ocultan. Los eventos se vuelven a comprobar antes del pago.", "Calendario parcial. Pueden faltar eventos.", "Algunas ligas solo muestran los primeros 7 días."],
  ru: ["Загружаются другие расписания…", "Пока расписание недоступно, показаны недавно загруженные события. Старые коэффициенты скрыты. Перед оплатой события будут проверены снова.", "Расписание неполное. Некоторые события могут отсутствовать.", "Для некоторых лиг показаны только первые 7 дней."],
  ja: ["他の日程を読み込み中…", "日程を取得できないため、最近読み込んだ試合を表示しています。古いオッズは非表示です。支払い前にイベントを再確認します。", "日程は一部のみです。表示されない試合があります。", "一部のリーグでは最初の7日間のみ表示されます。"],
  zh: ["正在加载更多赛程…", "赛程暂不可用，当前显示最近加载的赛事。旧赔率已隐藏。付款前会再次核实赛事。", "赛程不完整，部分赛事可能缺失。", "部分联赛只显示前7天的赛程。"],
  pt: ["Carregando mais calendários…", "Exibimos os eventos carregados recentemente enquanto o calendário está indisponível. As odds antigas estão ocultas. Os eventos serão verificados novamente antes do pagamento.", "Calendário parcial. Alguns eventos podem faltar.", "Algumas ligas mostram apenas os primeiros 7 dias."],
  it: ["Caricamento di altri calendari…", "Mostriamo gli eventi caricati di recente mentre il calendario non è disponibile. Le vecchie quote sono nascoste. Gli eventi saranno ricontrollati prima del pagamento.", "Calendario parziale. Alcuni eventi potrebbero mancare.", "Per alcuni campionati sono visibili solo i primi 7 giorni."],
  th: ["กำลังโหลดตารางการแข่งขันเพิ่มเติม…", "แสดงการแข่งขันที่โหลดล่าสุดขณะที่ตารางไม่พร้อมใช้งาน โดยซ่อนอัตราต่อรองเก่า และจะตรวจสอบการแข่งขันอีกครั้งก่อนชำระเงิน", "ตารางไม่ครบ อาจขาดบางรายการ", "บางลีกแสดงเฉพาะ 7 วันแรก"],
  hi: ["और कार्यक्रम लोड हो रहे हैं…", "कार्यक्रम उपलब्ध न होने पर हाल में लोड किए गए मुकाबले दिखाए जा रहे हैं। पुराने ऑड्स छिपाए गए हैं। भुगतान से पहले मुकाबलों की फिर से जाँच होगी।", "कार्यक्रम अधूरा है। कुछ मैच छूट सकते हैं।", "कुछ लीग के केवल पहले 7 दिन दिखाए गए हैं।"],
  pcm: ["We dey load more schedules…", "We dey show matches wey load recently while their schedule no dey available. Old odds dey hidden. We go check the events again before payment.", "Schedule no complete. Some games fit no show.", "Some leagues show only di first 7 days."],
};
const scheduleText = (l: Lang, s: string) => scheduleRows[l]?.[scheduleKeys.indexOf(s)];
/** True when `l` has its own entry for the English source string `s` (English and en-NG use the source text). */
export const hasEntry = (l: Lang, s: string) => (l==="de") ? Object.hasOwn(DE,s) : l === "en" || l === "en-NG" || !!scheduleText(l, s) || (s === "Forecast only" && !!forecastLabels[l]) || (s === sampleKey && !!sampleLabels[l]) || !!REPORT_READINESS_I18N[l]?.[s] || dictsFor(l).some((d) => s in d);

export function tr(s: string, v?: Record<string, string | number>) {
  if(lang==="de"){
    let text=DE[s]??s
    if(v)for(const k in v)text=text.split('{'+k+'}').join(String(v[k]))
    return text
  }
  if (s === sampleKey) return sampleLabels[lang] ?? s;
  if (s === "Forecast only") return forecastLabels[lang] ?? s;
  let out = lang === "en" || lang === "en-NG" ? s : V16_DICTS[lang]?.[s] !== undefined ? V16_DICTS[lang][s] : lang === "fr" ? FR[s] ?? FR_FLOW[s] ?? FR_NEW[s] ?? FR_PAY[s] ?? FR_UI[s] ?? SAME[s] ?? s : (DICTS as Record<string, Record<string, string>>)[lang]?.[s] ?? (PAY_DICTS as Record<string, Record<string, string>>)[lang]?.[s] ?? (UI_DICTS as Record<string, Record<string, string>>)[lang]?.[s] ?? s;
  out = scheduleText(lang, s) ?? REPORT_READINESS_I18N[lang]?.[s] ?? out;
  if (v) for (const k in v) out = out.split(`{${k}}`).join(String(v[k]));
  return out;
}
/** Re-renders the caller when the language changes. */
export function useT() {
  // The third argument is the server snapshot, so components also render in server-side render tests.
  useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => lang, () => lang);
  return tr;
}
export const useLang = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => lang, () => lang);
