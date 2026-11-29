/**
 * Strings added by the V15.1 revision (verdict wording, PDF download, print, market names, unreadable-report summary).
 * One English key list and one row per language, aligned by index. The worker's own translations, not reviewed by
 * native speakers. English and en-NG use the source.
 */
export const V20_KEYS = [
  "The Swarm's verdict supports a wager on this selection.", "The forecast stands; the Swarm does not recommend a wager.",
  "This report states no written analysis for this event beyond the figures above.", "Preparing PDF…",
  "The PDF could not be prepared in this browser. Use Print report under Verification and downloads.", "Highlights", "Print report",
  "This report has no event sections the visual report can read. The original research is kept unchanged below.", "Page {n}",
  "Moneyline", "Puck line", "Run line", "Point spread", "Spread", "Total", "Totals", "Winner", "Match winner", "Draw no bet",
  "Both teams to score", "Double chance", "Method of victory", "Handicap", "Probability only",
];
const FR = ["Le verdict du Swarm soutient un pari sur cette sélection.", "La prévision reste valable ; le Swarm ne recommande pas de pari.",
  "Ce rapport ne donne aucune analyse écrite pour cet événement au-delà des chiffres ci-dessus.", "Préparation du PDF…",
  "Le PDF n'a pas pu être préparé dans ce navigateur. Utilisez Imprimer le rapport sous Vérification et téléchargements.", "Points clés", "Imprimer le rapport",
  "Ce rapport n'a pas de sections d'événement que le rapport visuel peut lire. La recherche originale est conservée telle quelle ci-dessous.", "Page {n}",
  "Vainqueur", "Écart (puck line)", "Écart (run line)", "Écart de points", "Écart", "Total", "Totaux", "Vainqueur", "Vainqueur du match", "Remboursé si nul",
  "Les deux équipes marquent", "Double chance", "Méthode de victoire", "Handicap", "Probabilité seulement"];
const ES = ["El veredicto del Swarm respalda una apuesta en esta selección.", "El pronóstico se mantiene; el Swarm no recomienda apostar.",
  "Este informe no incluye análisis escrito para este evento más allá de las cifras anteriores.", "Preparando el PDF…",
  "No se pudo preparar el PDF en este navegador. Usa Imprimir informe en Verificación y descargas.", "Destacados", "Imprimir informe",
  "Este informe no tiene secciones de eventos que el informe visual pueda leer. La investigación original se conserva sin cambios abajo.", "Página {n}",
  "Ganador (moneyline)", "Hándicap (puck line)", "Hándicap (run line)", "Diferencial de puntos", "Hándicap", "Total", "Totales", "Ganador", "Ganador del partido", "Empate no apuesta",
  "Ambos equipos marcan", "Doble oportunidad", "Método de victoria", "Hándicap", "Solo probabilidad"];
const PT = ["O veredito do Swarm apoia uma aposta nesta seleção.", "A previsão se mantém; o Swarm não recomenda apostar.",
  "Este relatório não traz análise escrita para este evento além dos números acima.", "Preparando o PDF…",
  "Não foi possível preparar o PDF neste navegador. Use Imprimir relatório em Verificação e downloads.", "Destaques", "Imprimir relatório",
  "Este relatório não tem seções de eventos que o relatório visual consiga ler. A pesquisa original está mantida sem alterações abaixo.", "Página {n}",
  "Vencedor (moneyline)", "Handicap (puck line)", "Handicap (run line)", "Spread de pontos", "Handicap", "Total", "Totais", "Vencedor", "Vencedor da partida", "Empate anula",
  "Ambas marcam", "Dupla chance", "Método de vitória", "Handicap", "Apenas probabilidade"];
const IT = ["Il verdetto dello Swarm sostiene una scommessa su questa selezione.", "La previsione resta valida; lo Swarm non consiglia di scommettere.",
  "Questo report non contiene analisi scritte per questo evento oltre ai numeri sopra.", "Preparazione del PDF…",
  "Impossibile preparare il PDF in questo browser. Usa Stampa report in Verifica e download.", "In evidenza", "Stampa report",
  "Questo report non ha sezioni di eventi leggibili dal report visivo. La ricerca originale è conservata invariata qui sotto.", "Pagina {n}",
  "Vincente (moneyline)", "Handicap (puck line)", "Handicap (run line)", "Spread punti", "Handicap", "Totale", "Totali", "Vincente", "Vincente della partita", "Draw no bet",
  "Entrambe segnano", "Doppia chance", "Metodo di vittoria", "Handicap", "Solo probabilità"];
const RU = ["Вердикт Swarm поддерживает ставку на этот выбор.", "Прогноз остаётся в силе; Swarm не рекомендует ставку.",
  "В отчёте нет письменного анализа этого события, кроме приведённых выше цифр.", "Готовим PDF…",
  "Не удалось подготовить PDF в этом браузере. Используйте «Печать отчёта» в разделе «Проверка и загрузки».", "Главное", "Печать отчёта",
  "В этом отчёте нет разделов событий, которые может прочитать визуальный отчёт. Исходное исследование сохранено ниже без изменений.", "Страница {n}",
  "Победитель (манилайн)", "Фора (пак-лайн)", "Фора (ран-лайн)", "Фора по очкам", "Фора", "Тотал", "Тоталы", "Победитель", "Победитель матча", "Ничья — возврат",
  "Обе забьют", "Двойной шанс", "Способ победы", "Гандикап", "Только вероятность"];
const JA = ["Swarm の判定はこの選択へのベットを支持しています。", "予測は有効ですが、Swarm はベットを推奨していません。",
  "このレポートには、上の数値以外にこのイベントの文章による分析がありません。", "PDF を作成中…",
  "このブラウザでは PDF を作成できませんでした。「検証とダウンロード」の「レポートを印刷」を使ってください。", "ハイライト", "レポートを印刷",
  "このレポートには、ビジュアルレポートが読み取れるイベントのセクションがありません。元の調査は下にそのまま残しています。", "{n} ページ",
  "勝敗（マネーライン）", "パックライン", "ランライン", "ポイントスプレッド", "スプレッド", "合計", "合計", "勝者", "試合の勝者", "ドローノーベット",
  "両チーム得点", "ダブルチャンス", "勝利方法", "ハンディキャップ", "確率のみ"];
const ZH = ["Swarm 的结论支持对该选项下注。", "预测成立；Swarm 不建议下注。",
  "除上方数字外，本报告未给出该赛事的文字分析。", "正在生成 PDF…",
  "此浏览器无法生成 PDF。请使用“验证与下载”中的“打印报告”。", "要点", "打印报告",
  "本报告没有可视化报告能读取的赛事章节。原始研究在下方原样保留。", "第 {n} 页",
  "独赢", "冰球让分", "棒球让分", "让分", "让分", "总分", "总分", "胜者", "比赛胜者", "平局退款",
  "双方进球", "双重机会", "获胜方式", "让分盘", "仅概率"];
const TH = ["คำตัดสินของ Swarm สนับสนุนการเดิมพันตัวเลือกนี้", "การคาดการณ์ยังคงอยู่ แต่ Swarm ไม่แนะนำให้เดิมพัน",
  "รายงานนี้ไม่มีบทวิเคราะห์เป็นข้อความสำหรับรายการนี้นอกจากตัวเลขด้านบน", "กำลังเตรียม PDF…",
  "เบราว์เซอร์นี้เตรียม PDF ไม่ได้ ใช้ พิมพ์รายงาน ในส่วน การยืนยันและดาวน์โหลด", "ไฮไลต์", "พิมพ์รายงาน",
  "รายงานนี้ไม่มีส่วนของรายการที่รายงานแบบภาพอ่านได้ งานวิจัยต้นฉบับเก็บไว้ด้านล่างโดยไม่เปลี่ยนแปลง", "หน้า {n}",
  "ผู้ชนะ (มันนี่ไลน์)", "แต้มต่อ (พัคไลน์)", "แต้มต่อ (รันไลน์)", "แต้มต่อคะแนน", "แต้มต่อ", "รวม", "ยอดรวม", "ผู้ชนะ", "ผู้ชนะการแข่งขัน", "เสมอคืนเงิน",
  "ทั้งสองทีมทำประตู", "ดับเบิลชานซ์", "วิธีชนะ", "แฮนดิแคป", "ความน่าจะเป็นเท่านั้น"];
const PCM = ["Swarm verdict support bet for dis selection.", "Di forecast still stand; Swarm no recommend bet.",
  "Dis report no write any analysis for dis event pass di numbers wey dey up.", "We dey prepare PDF…",
  "PDF no fit prepare for dis browser. Use Print report for Verification and downloads.", "Main tins", "Print report",
  "Dis report no get event sections wey di visual report fit read. Di original research dey below as e be.", "Page {n}",
  "Moneyline", "Puck line", "Run line", "Point spread", "Spread", "Total", "Totals", "Winner", "Match winner", "Draw no bet",
  "Both teams to score", "Double chance", "Method of victory", "Handicap", "Probability only"];
const row = (r: string[]) => Object.fromEntries(V20_KEYS.map((k, i) => [k, r[i]]));
export const V20: Record<string, Record<string, string>> = { fr: row(FR), es: row(ES), pt: row(PT), it: row(IT), ru: row(RU), ja: row(JA), zh: row(ZH), th: row(TH), pcm: row(PCM) };
