/**
 * Strings added by V20 (final verdict on every event, statistical analysis heading, the PDF save/open/share controls
 * that replace the one-shot download). One English key list and one row per language, aligned by index. The worker's
 * own translations, not reviewed by native speakers. Earlier catalogues win.
 */
export const V36_KEYS = [
  "Final verdict",
  "Best supported pick: {pick}",
  "Main risks",
  "The report names no specific risk for this pick. Treat it as {r}.",
  "Evidence is limited, so this is the best supported pick with low confidence. Keep stakes small.",
  "No result is guaranteed. Check the live price before betting.",
  "Statistical analysis",
  "PDF ready: {n} pages, {s} KB.",
  "Save PDF",
  "Open PDF",
  "Share PDF",
  "Error detail: {e}",
];
const FR = ["Verdict final", "Meilleur choix étayé : {pick}", "Principaux risques", "Le rapport ne cite aucun risque précis pour ce choix. Considérez-le comme {r}.", "Les preuves sont limitées : c'est le meilleur choix étayé, avec une confiance faible. Misez peu.", "Aucun résultat n'est garanti. Vérifiez la cote en direct avant de parier.", "Analyse statistique", "PDF prêt : {n} pages, {s} Ko.", "Enregistrer le PDF", "Ouvrir le PDF", "Partager le PDF", "Détail de l'erreur : {e}"];
const ES = ["Veredicto final", "Mejor selección respaldada: {pick}", "Riesgos principales", "El informe no señala ningún riesgo concreto para esta selección. Trátela como {r}.", "La evidencia es limitada: es la mejor selección respaldada, con confianza baja. Apueste poco.", "Ningún resultado está garantizado. Compruebe la cuota en vivo antes de apostar.", "Análisis estadístico", "PDF listo: {n} páginas, {s} KB.", "Guardar PDF", "Abrir PDF", "Compartir PDF", "Detalle del error: {e}"];
const PT = ["Veredito final", "Melhor escolha fundamentada: {pick}", "Principais riscos", "O relatório não cita nenhum risco específico para esta escolha. Trate-a como {r}.", "As evidências são limitadas: esta é a melhor escolha fundamentada, com confiança baixa. Aposte pouco.", "Nenhum resultado é garantido. Confira a odd ao vivo antes de apostar.", "Análise estatística", "PDF pronto: {n} páginas, {s} KB.", "Salvar PDF", "Abrir PDF", "Compartilhar PDF", "Detalhe do erro: {e}"];
const IT = ["Verdetto finale", "Migliore scelta supportata: {pick}", "Rischi principali", "Il report non indica rischi specifici per questa scelta. Consideratela come {r}.", "Le prove sono limitate: è la migliore scelta supportata, con fiducia bassa. Puntate poco.", "Nessun risultato è garantito. Controllate la quota live prima di scommettere.", "Analisi statistica", "PDF pronto: {n} pagine, {s} KB.", "Salva PDF", "Apri PDF", "Condividi PDF", "Dettaglio errore: {e}"];
const RU = ["Итоговый вердикт", "Лучший обоснованный выбор: {pick}", "Главные риски", "В отчёте не названы конкретные риски для этого выбора. Считайте его так: {r}.", "Данных мало: это лучший обоснованный выбор с низкой уверенностью. Ставьте немного.", "Результат не гарантирован. Проверьте текущий коэффициент перед ставкой.", "Статистический анализ", "PDF готов: {n} стр., {s} КБ.", "Сохранить PDF", "Открыть PDF", "Поделиться PDF", "Подробности ошибки: {e}"];
const JA = ["最終判断", "最も根拠のあるピック: {pick}", "主なリスク", "このピックについてレポートは具体的なリスクを挙げていません。{r}として扱ってください。", "根拠が限られているため、信頼度の低い最善のピックです。賭け金は少なめに。", "結果は保証されません。賭ける前に最新のオッズを確認してください。", "統計分析", "PDFの準備ができました: {n}ページ、{s} KB。", "PDFを保存", "PDFを開く", "PDFを共有", "エラーの詳細: {e}"];
const ZH = ["最终结论", "最有依据的推荐：{pick}", "主要风险", "报告未列出此推荐的具体风险。请按{r}看待。", "证据有限：这是信心较低的最佳有据推荐。请少量投注。", "任何结果都无法保证。投注前请核对实时赔率。", "统计分析", "PDF 已就绪：{n} 页，{s} KB。", "保存 PDF", "打开 PDF", "分享 PDF", "错误详情：{e}"];
const TH = ["คำตัดสินสุดท้าย", "ตัวเลือกที่มีหลักฐานดีที่สุด: {pick}", "ความเสี่ยงหลัก", "รายงานไม่ได้ระบุความเสี่ยงเฉพาะของตัวเลือกนี้ ให้ถือว่าเป็น{r}", "หลักฐานมีจำกัด นี่คือตัวเลือกที่ดีที่สุดแต่ความมั่นใจต่ำ ควรวางเดิมพันน้อย", "ไม่มีผลลัพธ์ใดรับประกันได้ ตรวจสอบราคาล่าสุดก่อนเดิมพัน", "การวิเคราะห์สถิติ", "PDF พร้อมแล้ว: {n} หน้า, {s} KB", "บันทึก PDF", "เปิด PDF", "แชร์ PDF", "รายละเอียดข้อผิดพลาด: {e}"];
const PCM = ["Final verdict", "Best pick wey get support: {pick}", "Main risks", "Di report no name any special risk for dis pick. Take am as {r}.", "Evidence no plenty, so dis na di best pick wey get support but confidence low. Stake small.", "No result dey guaranteed. Check di live price before you bet.", "Statistics analysis", "PDF don ready: {n} pages, {s} KB.", "Save PDF", "Open PDF", "Share PDF", "Error detail: {e}"];
const HI = ["अंतिम निर्णय", "सबसे समर्थित चयन: {pick}", "मुख्य जोखिम", "रिपोर्ट इस चयन के लिए कोई विशेष जोखिम नहीं बताती। इसे {r} मानें।", "प्रमाण सीमित हैं, इसलिए यह कम विश्वास वाला सबसे समर्थित चयन है। दांव छोटा रखें।", "कोई परिणाम गारंटीड नहीं है। दांव से पहले लाइव भाव जाँचें।", "सांख्यिकीय विश्लेषण", "PDF तैयार: {n} पेज, {s} KB।", "PDF सहेजें", "PDF खोलें", "PDF साझा करें", "त्रुटि विवरण: {e}"];
const row = (r: string[]) => Object.fromEntries(V36_KEYS.map((k, i) => [k, r[i]]));
export const V36: Record<string, Record<string, string>> = { fr: row(FR), es: row(ES), pt: row(PT), it: row(IT), ru: row(RU), ja: row(JA), zh: row(ZH), th: row(TH), pcm: row(PCM), hi: row(HI) };
