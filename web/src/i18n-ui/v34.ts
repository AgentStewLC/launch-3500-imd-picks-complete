/**
 * Strings added by V19.2 (forecast-only event caution, historical price snapshot, recovered report opening, short
 * confidence filters on phones). One English key list and one row per language, aligned by index. The worker's own
 * translations, not reviewed by native speakers. Earlier catalogues win.
 */
export const V34_KEYS = [
  "The Swarm did not recommend a wager on this event. These selections are forecasts.",
  "Historical price, observed {d}",
  "Outside the price window. Value not computed.",
  "Recovered Swarm report",
  "Preliminary research recovered. Verification did not run. No wager recommended.",
  "Original title",
  "High",
  "Moderate",
  "Low",
];
const FR = ["Le Swarm n'a pas recommandé de pari sur cet événement. Ces sélections sont des prévisions.", "Prix historique, observé {d}", "Hors de la fenêtre de prix. Valeur non calculée.", "Rapport Swarm récupéré", "Recherche préliminaire récupérée. La vérification n'a pas eu lieu. Aucun pari recommandé.", "Titre d'origine", "Élevée", "Moyenne", "Faible"];
const ES = ["El Swarm no recomendó apostar en este evento. Estas selecciones son pronósticos.", "Precio histórico, observado {d}", "Fuera de la ventana de precios. Valor no calculado.", "Informe Swarm recuperado", "Investigación preliminar recuperada. La verificación no se realizó. No se recomienda apostar.", "Título original", "Alta", "Moderada", "Baja"];
const PT = ["O Swarm não recomendou apostar neste evento. Estas seleções são previsões.", "Preço histórico, observado {d}", "Fora da janela de preços. Valor não calculado.", "Relatório Swarm recuperado", "Pesquisa preliminar recuperada. A verificação não foi executada. Nenhuma aposta recomendada.", "Título original", "Alta", "Moderada", "Baixa"];
const IT = ["Lo Swarm non ha consigliato di scommettere su questo evento. Queste selezioni sono previsioni.", "Prezzo storico, rilevato {d}", "Fuori dalla finestra dei prezzi. Valore non calcolato.", "Report Swarm recuperato", "Ricerca preliminare recuperata. La verifica non è stata eseguita. Nessuna scommessa consigliata.", "Titolo originale", "Alta", "Moderata", "Bassa"];
const RU = ["Swarm не рекомендовал ставку на это событие. Эти выборы являются прогнозами.", "Исторический коэффициент, зафиксирован {d}", "Вне окна цен. Ценность не рассчитана.", "Восстановленный отчёт Swarm", "Предварительное исследование восстановлено. Проверка не проводилась. Ставка не рекомендуется.", "Исходный заголовок", "Высокая", "Средняя", "Низкая"];
const JA = ["Swarm はこのイベントへのベットを推奨しませんでした。これらの選択は予測です。", "過去のオッズ、{d} に記録", "価格の有効期間外です。バリューは計算していません。", "復元された Swarm レポート", "予備調査を復元しました。検証は実行されていません。ベットは推奨しません。", "元のタイトル", "高", "中", "低"];
const ZH = ["Swarm 未建议对此赛事下注。这些选择只是预测。", "历史赔率，记录于 {d}", "超出价格时间窗口。未计算价值。", "已恢复的 Swarm 报告", "已恢复初步研究。验证未运行。不推荐下注。", "原始标题", "高", "中", "低"];
const TH = ["Swarm ไม่ได้แนะนำให้เดิมพันในรายการนี้ ตัวเลือกเหล่านี้เป็นการคาดการณ์", "ราคาย้อนหลัง บันทึกเมื่อ {d}", "อยู่นอกช่วงเวลาราคา ไม่ได้คำนวณมูลค่า", "รายงาน Swarm ที่กู้คืน", "กู้คืนงานวิจัยเบื้องต้นแล้ว ไม่ได้ตรวจสอบ ไม่แนะนำให้เดิมพัน", "ชื่อเดิม", "สูง", "ปานกลาง", "ต่ำ"];
const PCM = ["Swarm no recommend bet for dis event. Dis selections na forecasts.", "Old price, dem see am {d}", "E dey outside di price window. We no calculate value.", "Swarm report wey we recover", "We recover di first research. Dem no check am. We no recommend bet.", "Original title", "High", "Moderate", "Low"];
const HI = ["Swarm ने इस इवेंट पर दांव की सलाह नहीं दी। ये चयन पूर्वानुमान हैं।", "पुराना भाव, {d} को दर्ज", "भाव की समय-सीमा से बाहर। मूल्य की गणना नहीं की गई।", "रिकवर की गई Swarm रिपोर्ट", "प्रारंभिक शोध रिकवर हुआ। सत्यापन नहीं चला। कोई दांव अनुशंसित नहीं।", "मूल शीर्षक", "उच्च", "मध्यम", "निम्न"];
const row = (r: string[]) => Object.fromEntries(V34_KEYS.map((k, i) => [k, r[i]]));
export const V34: Record<string, Record<string, string>> = { fr: row(FR), es: row(ES), pt: row(PT), it: row(IT), ru: row(RU), ja: row(JA), zh: row(ZH), th: row(TH), pcm: row(PCM), hi: row(HI) };
