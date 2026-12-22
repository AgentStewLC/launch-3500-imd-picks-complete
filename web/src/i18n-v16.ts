/**
 * V16 interface strings, one row per language in the order of V16_KEYS. English (and Nigerian English) use the
 * source text. Hindi (hi) was requested in V15 but missing from the V15.1 source; it is recovered here for the V16
 * strings and the core navigation below. V16.1 adds i18n-hi.ts, so every interface string has a Hindi entry (scripts/i18n-check.mjs).
 */
import { WALLET_REPORT_STRINGS } from "./i18n-wallet-reports";
import { SCORE_STRINGS } from "./i18n-scores";
import { SOL_STRINGS } from "./i18n-sol";
import { FUNDING_STRINGS } from "./i18n-funding";
import { HI_ALL } from "./i18n-hi";
import { V161_DICTS } from "./i18n-v161";
import { V1611_DICTS } from "./i18n-v1611";
import { CHECKOUT_RECOVERY_STRINGS } from "./i18n-checkout-recovery";
import { PREDICTION_QUALITY_STRINGS } from "./i18n-prediction-quality";
import { SPORTS_EXPERIENCE_STRINGS } from "./i18n-sports-experience";

export const V16_KEYS = [
  "How it wins", "Why the Swarm chose this", "Wagering verdict", "Observed {d}", "{n} min old",
  "Combined selection", "Approximate combined odds", "Cross-book product: theoretical, not an executable offer.",
  "{n} of {m} selections have no verified price, so the combined total is incomplete.", "Chance all forecasts win",
  "Supported bounds without a joint model: {a}–{b}.", "If the events were independent (an assumption, not a forecast): {p}.",
  "Search teams, players, competitions, countries, dates, bookmakers", "Also researched by the Swarm, no free schedule feed yet: {x}.",
  "Locked: research closes in 30 minutes or less.", "Twenty sports, one analysis", "Probabilities are uncalibrated estimates unless the report cites a settled track record.",
  "Golf", "Motorsports", "Rugby", "Volleyball", "Cricket", "Boxing", "Esports", "Handball", "Horse racing", "Table tennis", "Badminton", "Darts", "Snooker",
] as const;

const ROWS: Record<string, string[]> = {
  fr: ["Condition de gain", "Pourquoi le Swarm a choisi cela", "Verdict de mise", "Observé {d}", "il y a {n} min",
    "Sélection combinée", "Cote combinée approximative", "Produit multi-bookmakers : théorique, pas une offre exécutable.",
    "{n} sélections sur {m} n'ont pas de cote vérifiée : le total combiné est incomplet.", "Chance que toutes les prévisions gagnent",
    "Bornes établies sans modèle conjoint : {a}–{b}.", "Si les événements étaient indépendants (hypothèse, pas une prévision) : {p}.",
    "Rechercher équipes, joueurs, compétitions, pays, dates, bookmakers", "Aussi analysés par le Swarm, sans calendrier gratuit pour l'instant : {x}.",
    "Verrouillé : l'analyse ferme dans 30 minutes ou moins.", "Vingt sports, une analyse", "Les probabilités sont des estimations non calibrées, sauf si le rapport cite un historique réglé.",
    "Golf", "Sports mécaniques", "Rugby", "Volley-ball", "Cricket", "Boxe", "Esport", "Handball", "Courses hippiques", "Tennis de table", "Badminton", "Fléchettes", "Snooker"],
  es: ["Cómo gana", "Por qué el Swarm eligió esto", "Veredicto de apuesta", "Observado {d}", "hace {n} min",
    "Selección combinada", "Cuota combinada aproximada", "Producto entre casas: teórico, no es una oferta ejecutable.",
    "{n} de {m} selecciones no tienen cuota verificada, así que el total combinado está incompleto.", "Probabilidad de que acierten todas",
    "Límites sin modelo conjunto: {a}–{b}.", "Si los eventos fueran independientes (supuesto, no pronóstico): {p}.",
    "Buscar equipos, jugadores, competiciones, países, fechas, casas", "También los investiga el Swarm, aún sin calendario gratuito: {x}.",
    "Bloqueado: la investigación cierra en 30 minutos o menos.", "Veinte deportes, un análisis", "Las probabilidades son estimaciones no calibradas salvo que el informe cite un historial liquidado.",
    "Golf", "Motor", "Rugby", "Voleibol", "Críquet", "Boxeo", "Esports", "Balonmano", "Hípica", "Tenis de mesa", "Bádminton", "Dardos", "Snooker"],
  pt: ["Como vence", "Por que o Swarm escolheu isto", "Veredito de aposta", "Observado {d}", "há {n} min",
    "Seleção combinada", "Odd combinada aproximada", "Produto entre casas: teórico, não é uma oferta executável.",
    "{n} de {m} seleções não têm odd verificada, então o total combinado está incompleto.", "Chance de todas as previsões acertarem",
    "Limites sem modelo conjunto: {a}–{b}.", "Se os eventos fossem independentes (suposição, não previsão): {p}.",
    "Buscar times, jogadores, competições, países, datas, casas", "Também pesquisados pelo Swarm, ainda sem calendário gratuito: {x}.",
    "Bloqueado: a pesquisa fecha em 30 minutos ou menos.", "Vinte esportes, uma análise", "As probabilidades são estimativas não calibradas, salvo se o relatório citar um histórico liquidado.",
    "Golfe", "Automobilismo", "Rúgbi", "Vôlei", "Críquete", "Boxe", "eSports", "Handebol", "Turfe", "Tênis de mesa", "Badminton", "Dardos", "Sinuca"],
  it: ["Come vince", "Perché lo Swarm ha scelto questo", "Verdetto di scommessa", "Rilevato {d}", "{n} min fa",
    "Selezione combinata", "Quota combinata approssimativa", "Prodotto tra bookmaker: teorico, non un'offerta eseguibile.",
    "{n} selezioni su {m} non hanno una quota verificata, quindi il totale combinato è incompleto.", "Probabilità che vincano tutte",
    "Limiti senza un modello congiunto: {a}–{b}.", "Se gli eventi fossero indipendenti (ipotesi, non previsione): {p}.",
    "Cerca squadre, giocatori, competizioni, paesi, date, bookmaker", "Analizzati anche dallo Swarm, ancora senza calendario gratuito: {x}.",
    "Bloccato: la ricerca chiude tra 30 minuti o meno.", "Venti sport, un'analisi", "Le probabilità sono stime non calibrate, salvo che il report citi uno storico regolato.",
    "Golf", "Motori", "Rugby", "Pallavolo", "Cricket", "Pugilato", "Esport", "Pallamano", "Ippica", "Tennistavolo", "Badminton", "Freccette", "Snooker"],
  ru: ["Условие выигрыша", "Почему Swarm выбрал это", "Вердикт по ставке", "Зафиксировано {d}", "{n} мин назад",
    "Комбинированный выбор", "Примерный общий коэффициент", "Произведение коэффициентов разных букмекеров: теоретическое, не исполнимое предложение.",
    "У {n} из {m} выборов нет проверенного коэффициента, поэтому итог неполный.", "Вероятность, что сыграют все прогнозы",
    "Границы без совместной модели: {a}–{b}.", "Если бы события были независимы (допущение, не прогноз): {p}.",
    "Поиск команд, игроков, турниров, стран, дат, букмекеров", "Swarm также исследует, но бесплатного расписания пока нет: {x}.",
    "Заблокировано: исследование закрывается через 30 минут или раньше.", "Двадцать видов спорта, один анализ", "Вероятности — некалиброванные оценки, если отчёт не ссылается на рассчитанную историю.",
    "Гольф", "Автоспорт", "Регби", "Волейбол", "Крикет", "Бокс", "Киберспорт", "Гандбол", "Скачки", "Настольный теннис", "Бадминтон", "Дартс", "Снукер"],
  ja: ["的中条件", "Swarmがこれを選んだ理由", "ベット判定", "{d}に確認", "{n}分前",
    "組み合わせ", "おおよその合成オッズ", "複数ブックメーカーの積：理論値であり、実際に購入できるオファーではありません。",
    "{m}件中{n}件に検証済みオッズがないため、合計は不完全です。", "すべての予測が的中する確率",
    "同時確率モデルなしで言える範囲：{a}–{b}。", "各試合が独立だと仮定した場合（予測ではなく仮定）：{p}。",
    "チーム、選手、大会、国、日付、ブックメーカーを検索", "Swarmの調査対象ですが、無料の日程フィードはまだありません：{x}。",
    "ロック：調査締切まで30分以内です。", "20競技、ひとつの分析", "決済済みの実績を引用しない限り、確率は未較正の推定値です。",
    "ゴルフ", "モータースポーツ", "ラグビー", "バレーボール", "クリケット", "ボクシング", "eスポーツ", "ハンドボール", "競馬", "卓球", "バドミントン", "ダーツ", "スヌーカー"],
  zh: ["获胜条件", "Swarm 选择它的原因", "投注结论", "记录于 {d}", "{n} 分钟前",
    "组合选择", "大致组合赔率", "跨博彩公司的乘积：仅为理论值，不是可执行的报价。",
    "{m} 个选择中有 {n} 个没有经核实的赔率，因此组合总值不完整。", "全部预测命中的概率",
    "无联合模型时可给出的范围：{a}–{b}。", "若各赛事相互独立（是假设，不是预测）：{p}。",
    "搜索球队、球员、赛事、国家、日期、博彩公司", "Swarm 也研究这些项目，但尚无免费赛程来源：{x}。",
    "已锁定：研究将在 30 分钟内截止。", "二十个运动项目，一份分析", "除非报告引用已结算的历史记录，概率均为未校准的估计。",
    "高尔夫", "赛车", "橄榄球", "排球", "板球", "拳击", "电子竞技", "手球", "赛马", "乒乓球", "羽毛球", "飞镖", "斯诺克"],
  th: ["เงื่อนไขการชนะ", "เหตุผลที่ Swarm เลือกสิ่งนี้", "คำตัดสินการเดิมพัน", "บันทึกเมื่อ {d}", "{n} นาทีที่แล้ว",
    "ตัวเลือกรวม", "ราคารวมโดยประมาณ", "ผลคูณข้ามเจ้ามือ: เป็นค่าทางทฤษฎี ไม่ใช่ข้อเสนอที่ซื้อได้จริง",
    "{n} จาก {m} ตัวเลือกไม่มีราคาที่ยืนยันแล้ว ยอดรวมจึงไม่สมบูรณ์", "โอกาสที่ทุกการคาดการณ์ถูก",
    "ขอบเขตโดยไม่มีแบบจำลองร่วม: {a}–{b}", "หากแต่ละรายการเป็นอิสระต่อกัน (เป็นสมมติฐาน ไม่ใช่การคาดการณ์): {p}",
    "ค้นหาทีม ผู้เล่น รายการ ประเทศ วันที่ เจ้ามือ", "Swarm วิเคราะห์ได้ แต่ยังไม่มีตารางแข่งฟรี: {x}",
    "ล็อกแล้ว: การวิจัยปิดภายใน 30 นาทีหรือน้อยกว่า", "ยี่สิบกีฬา หนึ่งการวิเคราะห์", "ความน่าจะเป็นเป็นค่าประมาณที่ยังไม่ปรับเทียบ เว้นแต่รายงานอ้างอิงสถิติที่ตัดสินแล้ว",
    "กอล์ฟ", "มอเตอร์สปอร์ต", "รักบี้", "วอลเลย์บอล", "คริกเก็ต", "มวยสากล", "อีสปอร์ต", "แฮนด์บอล", "แข่งม้า", "เทเบิลเทนนิส", "แบดมินตัน", "ปาเป้า", "สนุกเกอร์"],
  pcm: ["How e go win", "Why Swarm pick am", "Betting verdict", "Dem see am {d}", "{n} min don pass",
    "All the selection together", "Combined odds (rough)", "Odds wey mix different bookies: na theory, you no fit place am like that.",
    "{n} out of {m} selection no get confirmed price, so the total no complete.", "Chance say all the forecast go win",
    "Range wey we fit talk without joint model: {a}–{b}.", "If the games no join each other (na assumption, no be forecast): {p}.",
    "Find team, player, competition, country, date, bookie", "Swarm dey research dem too, but free schedule never dey: {x}.",
    "E don lock: research go close for 30 minutes or less.", "Twenty sports, one analysis", "The chances na estimate wey never calibrate, unless the report show settled record.",
    "Golf", "Motorsports", "Rugby", "Volleyball", "Cricket", "Boxing", "Esports", "Handball", "Horse racing", "Table tennis", "Badminton", "Darts", "Snooker"],
  hi: ["जीत की शर्त", "Swarm ने यह क्यों चुना", "दांव का निर्णय", "{d} को दर्ज", "{n} मिनट पहले",
    "संयुक्त चयन", "अनुमानित संयुक्त ऑड्स", "अलग-अलग बुकमेकर का गुणनफल: सैद्धांतिक है, असली ऑफ़र नहीं।",
    "{m} में से {n} चयनों का सत्यापित भाव नहीं है, इसलिए कुल अधूरा है।", "सभी पूर्वानुमान सही होने की संभावना",
    "संयुक्त मॉडल के बिना सीमा: {a}–{b}।", "यदि इवेंट स्वतंत्र हों (यह मान्यता है, पूर्वानुमान नहीं): {p}।",
    "टीम, खिलाड़ी, प्रतियोगिता, देश, तारीख, बुकमेकर खोजें", "Swarm इन पर भी शोध करता है, पर मुफ़्त शेड्यूल अभी नहीं है: {x}।",
    "लॉक: शोध 30 मिनट या उससे कम में बंद होगा।", "बीस खेल, एक विश्लेषण", "जब तक रिपोर्ट निपटाए गए रिकॉर्ड का हवाला न दे, संभावनाएँ बिना कैलिब्रेशन के अनुमान हैं।",
    "गोल्फ़", "मोटरस्पोर्ट्स", "रग्बी", "वॉलीबॉल", "क्रिकेट", "मुक्केबाज़ी", "ई-स्पोर्ट्स", "हैंडबॉल", "घुड़दौड़", "टेबल टेनिस", "बैडमिंटन", "डार्ट्स", "स्नूकर"],
};

/** Hindi for the core navigation, checkout and report labels (recovered V15 scope; everything else is in i18n-hi.ts). */
const HI_CORE: Record<string, string> = {
  "Home": "होम", "Sports": "खेल", "Research": "शोध", "Track record": "ट्रैक रिकॉर्ड", "How it works": "यह कैसे काम करता है", "Language": "भाषा",
  "Your selection": "आपका चयन", "Clear all": "सब हटाएँ", "Upcoming events": "आगामी इवेंट", "All": "सभी", "Favorites": "पसंदीदा", "League": "लीग", "All leagues": "सभी लीग", "Date": "तारीख",
  "Download PDF": "PDF डाउनलोड करें", "Preparing PDF…": "PDF तैयार हो रहा है…", "Expand all": "सब खोलें", "Collapse all": "सब बंद करें",
  "Primary Swarm prediction": "Swarm का मुख्य पूर्वानुमान", "Confidence": "विश्वास", "Implied": "निहित", "Value": "मूल्य", "Bookmaker": "बुकमेकर",
  "Alternative predictions": "वैकल्पिक पूर्वानुमान", "Bookmaker comparison": "बुकमेकर तुलना", "Sources": "स्रोत", "Complete Swarm analysis": "Swarm का पूरा विश्लेषण",
  "Momentum and previous meetings": "मोमेंटम और पिछली भिड़ंत", "Lineups, injuries and news": "लाइनअप, चोटें और समाचार", "Strengths, weaknesses and risks": "ताकत, कमज़ोरियाँ और जोखिम",
  "Wager supported": "दांव समर्थित", "Lean only": "केवल झुकाव", "No wager": "दांव नहीं", "Swarm report": "Swarm रिपोर्ट", "Strongest forecast": "सबसे मज़बूत पूर्वानुमान", "Least certain forecast": "सबसे कम निश्चित पूर्वानुमान",
  "Closed": "बंद", "Closes in {x}": "{x} में बंद", "Remove {x}": "{x} हटाएँ", "{n} events": "{n} इवेंट", "Not translated": "अनुवाद नहीं हुआ",
  "NHL": "NHL", "NBA": "NBA", "NFL": "NFL", "MLB": "MLB", "UFC": "UFC", "Football": "फ़ुटबॉल", "Tennis": "टेनिस",
};

/** V16.1: Hindi now covers every interface string (HI_ALL), and every language gains the V16.1 rows (V161_DICTS). */
const moreEvents: Record<string, string> = {"fr":"Afficher plus d’événements","es":"Mostrar más eventos","pt":"Mostrar mais eventos","it":"Mostra altri eventi","ru":"Показать ещё события","ja":"さらに試合を表示","zh":"显示更多赛事","th":"แสดงการแข่งขันเพิ่มเติม","pcm":"Show more games","hi":"और इवेंट देखें"};
const galleryLabels: Record<string, [string, string]> = {
  "fr": [
    "Sports précédents",
    "Sports suivants"
  ],
  "es": [
    "Deportes anteriores",
    "Deportes siguientes"
  ],
  "pt": [
    "Esportes anteriores",
    "Próximos esportes"
  ],
  "it": [
    "Sport precedenti",
    "Sport successivi"
  ],
  "ru": [
    "Предыдущие виды спорта",
    "Следующие виды спорта"
  ],
  "ja": [
    "前のスポーツ",
    "次のスポーツ"
  ],
  "zh": [
    "上一组运动",
    "下一组运动"
  ],
  "th": [
    "กีฬาก่อนหน้า",
    "กีฬาถัดไป"
  ],
  "pcm": [
    "Previous sports",
    "Next sports"
  ],
  "hi": [
    "पिछले खेल",
    "अगले खेल"
  ]
};
const quoteCoverage: Record<string, [string, string]> = {
  fr: ["Cote théorique partielle ({n}/{m} sélections ; non exécutable) : {odds}", "Sélections sans cote vérifiée"],
  es: ["Cuota teórica parcial ({n}/{m} selecciones; no ejecutable): {odds}", "Selecciones sin cuota verificada"],
  pt: ["Odd teórica parcial ({n}/{m} seleções; não executável): {odds}", "Seleções sem odd verificada"],
  it: ["Quota teorica parziale ({n}/{m} selezioni; non eseguibile): {odds}", "Selezioni senza quota verificata"],
  ru: ["Частичный теоретический коэффициент ({n}/{m} выборов; недоступен для ставки): {odds}", "Выборы без проверенного коэффициента"],
  ja: ["部分的な理論オッズ（{n}/{m}件、購入不可）：{odds}", "検証済みオッズのない選択"],
  zh: ["部分理论赔率（{n}/{m}项，不可实际投注）：{odds}", "无已验证赔率的选择"],
  th: ["ราคาต่อรองตามทฤษฎีบางส่วน ({n}/{m} ตัวเลือก; ใช้เดิมพันจริงไม่ได้): {odds}", "ตัวเลือกที่ไม่มีราคายืนยัน"],
  pcm: ["Partial odds for theory ({n}/{m} selections; you no fit place am): {odds}", "Selections wey no get confirmed odds"],
  hi: ["आंशिक सैद्धांतिक ऑड्स ({n}/{m} चयन; वास्तविक दांव नहीं): {odds}", "सत्यापित ऑड्स के बिना चयन"],
};
export const V16_DICTS: Record<string, Record<string, string>> = Object.fromEntries(
  Object.entries(ROWS).map(([l, row]) => [l, { ...WALLET_REPORT_STRINGS[l], ...SCORE_STRINGS[l], ...(l === "hi" ? { ...HI_ALL, ...HI_CORE } : {}), ...V161_DICTS[l], ...Object.fromEntries(V16_KEYS.map((k, i) => [k, row[i]])), ...V1611_DICTS[l], ...(galleryLabels[l] && { "Previous sports": galleryLabels[l][0], "Next sports": galleryLabels[l][1] }), ...FUNDING_STRINGS[l], ...SOL_STRINGS[l], ...CHECKOUT_RECOVERY_STRINGS[l], ...PREDICTION_QUALITY_STRINGS[l], ...SPORTS_EXPERIENCE_STRINGS[l], "Show more events": moreEvents[l], ...(quoteCoverage[l] ? { "Partial theoretical odds ({n}/{m} selections; not executable): {odds}": quoteCoverage[l][0], "Selections without verified odds": quoteCoverage[l][1] } : {}) }]),
);
