/**
 * Strings added by V19.5 (partial delivery count with a collapsed missing-event list; the confidence filter names the
 * events it filters). One English key list and one row per language, aligned by index. The worker's own translations,
 * not reviewed by native speakers. Earlier catalogues win.
 */
export const V35_KEYS = [
  "Analysis delivered for {d} of {p} purchased events.",
  "Still missing:",
  "Filter other picks by confidence",
  "No other events at this confidence.",
  // Labels of the delivered coverage table and the recovered-report badge (shown in English before V19.5).
  "Status",
  "Reason",
  "Source",
  "Preliminary, unverified",
];
const FR = ["Analyse livrée pour {d} des {p} événements achetés.", "Encore manquants :", "Filtrer les autres choix par confiance", "Aucun autre événement à ce niveau de confiance.", "Statut", "Raison", "Source", "Préliminaire, non vérifié"];
const ES = ["Análisis entregado para {d} de {p} eventos comprados.", "Aún faltan:", "Filtrar las demás selecciones por confianza", "No hay otros eventos con esta confianza.", "Estado", "Motivo", "Fuente", "Preliminar, sin verificar"];
const PT = ["Análise entregue para {d} de {p} eventos comprados.", "Ainda faltam:", "Filtrar as outras escolhas por confiança", "Nenhum outro evento com esta confiança.", "Status", "Motivo", "Fonte", "Preliminar, não verificado"];
const IT = ["Analisi consegnata per {d} di {p} eventi acquistati.", "Ancora mancanti:", "Filtra le altre scelte per fiducia", "Nessun altro evento con questa fiducia.", "Stato", "Motivo", "Fonte", "Preliminare, non verificato"];
const RU = ["Анализ доставлен для {d} из {p} купленных событий.", "Ещё не доставлены:", "Фильтровать остальные выборы по уверенности", "Других событий с такой уверенностью нет.", "Статус", "Причина", "Источник", "Предварительно, не проверено"];
const JA = ["購入した {p} 件のうち {d} 件の分析が届きました。", "未着:", "他のピックを信頼度で絞り込む", "この信頼度の他のイベントはありません。", "状態", "理由", "出典", "暫定・未検証"];
const ZH = ["已购买的 {p} 场赛事中有 {d} 场已交付分析。", "仍缺少：", "按信心筛选其他推荐", "没有其他此信心等级的赛事。", "状态", "原因", "来源", "初步，未验证"];
const TH = ["ส่งการวิเคราะห์แล้ว {d} จาก {p} รายการที่ซื้อ", "ยังขาด:", "กรองตัวเลือกอื่นตามความมั่นใจ", "ไม่มีรายการอื่นที่ระดับความมั่นใจนี้", "สถานะ", "เหตุผล", "แหล่งที่มา", "เบื้องต้น ยังไม่ได้ตรวจสอบ"];
const PCM = ["Analysis don come for {d} out of {p} events wey you buy.", "Still dey miss:", "Filter di other picks by confidence", "No other events for dis confidence.", "Status", "Reason", "Source", "Preliminary, dem never check am"];
const HI = ["खरीदे गए {p} इवेंट में से {d} का विश्लेषण मिला।", "अभी बाकी:", "अन्य चयनों को विश्वास के अनुसार छाँटें", "इस विश्वास स्तर पर कोई अन्य इवेंट नहीं।", "स्थिति", "कारण", "स्रोत", "प्रारंभिक, असत्यापित"];
const row = (r: string[]) => Object.fromEntries(V35_KEYS.map((k, i) => [k, r[i]]));
export const V35: Record<string, Record<string, string>> = { fr: row(FR), es: row(ES), pt: row(PT), it: row(IT), ru: row(RU), ja: row(JA), zh: row(ZH), th: row(TH), pcm: row(PCM), hi: row(HI) };
