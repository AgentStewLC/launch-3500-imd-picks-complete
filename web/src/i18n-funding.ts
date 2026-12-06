// Checkout funding copy, in the same language order as the site's other catalogues.
const keys = [
  "Fund the remaining {amount} IMD",
  "Use the same wallet. Review the conversion and fees on Uniswap, then return here to confirm your Swarm order.",
  "Get a quote on Uniswap",
  "Refresh balance"
];
const rows: Record<string, string[]> = {
  fr: ["Compléter le solde de {amount} IMD","Utilisez le même portefeuille. Vérifiez le taux et les frais sur Uniswap, puis revenez ici confirmer votre commande Swarm.","Voir le taux sur Uniswap","Actualiser le solde"],
  es: ["Completa los {amount} IMD restantes","Usa la misma cartera. Revisa el cambio y las comisiones en Uniswap y vuelve aquí para confirmar tu pedido de Swarm.","Ver cotización en Uniswap","Actualizar saldo"],
  pt: ["Complete os {amount} IMD restantes","Use a mesma carteira. Confira a conversão e as taxas na Uniswap e volte aqui para confirmar seu pedido ao Swarm.","Ver cotação na Uniswap","Atualizar saldo"],
  it: ["Aggiungi i {amount} IMD mancanti","Usa lo stesso wallet. Controlla il cambio e le commissioni su Uniswap, poi torna qui per confermare l’ordine Swarm.","Vedi il preventivo su Uniswap","Aggiorna saldo"],
  ru: ["Пополните баланс на недостающие {amount} IMD","Используйте тот же кошелёк. Проверьте курс и комиссии в Uniswap, затем вернитесь сюда и подтвердите заказ Swarm.","Посмотреть курс в Uniswap","Обновить баланс"],
  ja: ["不足分の {amount} IMD を用意","同じウォレットを使用してください。Uniswap で交換レートと手数料を確認し、ここに戻って Swarm への注文を確定してください。","Uniswap で見積もりを見る","残高を更新"],
  zh: ["补足剩余的 {amount} IMD","请使用同一个钱包。在 Uniswap 上查看兑换汇率和费用，再回到这里确认 Swarm 订单。","在 Uniswap 上查看报价","刷新余额"],
  th: ["เติมอีก {amount} IMD","ใช้กระเป๋าเดิม ตรวจสอบอัตราแลกเปลี่ยนและค่าธรรมเนียมบน Uniswap แล้วกลับมายืนยันคำสั่งซื้อ Swarm ที่นี่","ดูราคาบน Uniswap","รีเฟรชยอดคงเหลือ"],
  pcm: ["Add the {amount} IMD wey remain","Use the same wallet. Check the exchange rate and fees for Uniswap, then come back here to confirm your Swarm order.","Check rate for Uniswap","Check balance again"],
  hi: ["बाकी {amount} IMD जोड़ें","उसी वॉलेट का इस्तेमाल करें। Uniswap पर विनिमय दर और शुल्क देखें, फिर अपना Swarm ऑर्डर पक्का करने के लिए यहाँ लौटें।","Uniswap पर दर देखें","बैलेंस रीफ़्रेश करें"],
};
// The wallet shows network fees separately from the maximum token input.
const directKeys = ["Estimated cost: {n} {token}", "Maximum {n} {token}, plus Ethereum network fees. Your wallet confirms the conversion and the report together.", "Convert and start the Swarm", "Checking the Uniswap price.", "Uniswap could not quote this conversion.", "Refresh quote", "Reconnect the same wallet on Ethereum to continue.", "Your order or quote changed. Refresh the quote and review it again.", "Check My Research for this order before trying again."];
const direct: Record<string, string[]> = {
  fr: ["Coût estimé de {n} {token}", "Maximum de {n} {token}, plus les frais du réseau Ethereum. Confirmez la conversion et la commande du rapport ensemble dans votre portefeuille.", "Convertir et lancer le Swarm", "Vérification du prix sur Uniswap.", "Aucun prix disponible pour cette conversion sur Uniswap.", "Actualiser le prix", "Reconnectez le même portefeuille sur Ethereum pour continuer.", "La commande ou le prix a changé. Actualisez et vérifiez le prix.", "Vérifiez cette commande dans Mes recherches avant de réessayer."],
  es: ["Costo estimado de {n} {token}", "Máximo de {n} {token}, más la comisión de Ethereum. Tu cartera confirma la conversión y el informe juntos.", "Convertir e iniciar el Swarm", "Consultando el precio en Uniswap.", "Uniswap no pudo cotizar esta conversión.", "Actualizar precio", "Vuelve a conectar la misma cartera en Ethereum.", "El pedido o el precio cambió. Actualiza y revisa el precio.", "Revisa Mis investigaciones antes de volver a intentarlo."],
  pt: ["Custo estimado de {n} {token}", "Máximo de {n} {token}, mais as taxas da rede Ethereum. Confirme a conversão e o relatório juntos na carteira.", "Converter e iniciar o Swarm", "Consultando o preço no Uniswap.", "Não há cotação para esta conversão no Uniswap.", "Atualizar cotação", "Reconecte a mesma carteira na Ethereum.", "O pedido ou a cotação mudou. Atualize e confira a cotação.", "Confira o pedido em Minhas pesquisas antes de tentar novamente."],
  it: ["Costo stimato di {n} {token}", "Massimo {n} {token}, più le commissioni Ethereum. Conferma la conversione e il rapporto insieme nel portafoglio.", "Converti e avvia lo Swarm", "Verifica del prezzo su Uniswap.", "Quotazione non disponibile su Uniswap.", "Aggiorna quotazione", "Ricollega lo stesso portafoglio su Ethereum.", "Ordine o prezzo cambiato. Aggiorna e controlla la quotazione.", "Controlla l’ordine nelle tue ricerche prima di riprovare."],
  ru: ["Примерная стоимость {n} {token}", "Максимум {n} {token} плюс комиссия сети Ethereum. Подтвердите обмен и заказ отчёта вместе в кошельке.", "Обменять и запустить Swarm", "Проверяем цену Uniswap.", "Не удалось получить цену обмена на Uniswap.", "Обновить цену", "Подключите тот же кошелёк в сети Ethereum.", "Заказ или цена изменились. Обновите и проверьте цену.", "Перед повторной попыткой проверьте заказ в разделе ваших исследований."],
  ja: ["概算 {n} {token}", "上限は {n} {token} です。別途 Ethereum のネットワーク手数料がかかります。ウォレットで交換とレポート注文をまとめて承認します。", "交換して Swarm を開始", "Uniswap の価格を確認中です。", "Uniswap で見積もりを取得できませんでした。", "見積もりを更新", "Ethereum で同じウォレットを再接続してください。", "注文または価格が変わりました。見積もりを更新して確認してください。", "再試行する前にマイリサーチで注文を確認してください。"],
  zh: ["预计花费 {n} {token}", "最多 {n} {token}，另加以太坊网络费。请在钱包中一并确认兑换和报告订单。", "兑换并启动 Swarm", "正在查询 Uniswap 报价。", "Uniswap 暂无此兑换的报价。", "刷新报价", "请在以太坊上重新连接同一钱包。", "订单或报价已更改，请刷新并核对。", "重试前请在我的研究中查看订单。"],
  th: ["ค่าใช้จ่ายโดยประมาณ {n} {token}", "สูงสุด {n} {token} บวกค่าธรรมเนียมเครือข่าย Ethereum ยืนยันการแลกและสั่งรายงานพร้อมกันในกระเป๋าเงิน", "แลกและเริ่ม Swarm", "กำลังตรวจสอบราคาบน Uniswap", "ไม่พบราคาแลกเปลี่ยนบน Uniswap", "อัปเดตราคา", "เชื่อมต่อกระเป๋าเงินเดิมบน Ethereum อีกครั้ง", "คำสั่งซื้อหรือราคาเปลี่ยนไป โปรดอัปเดตและตรวจสอบราคา", "ตรวจสอบคำสั่งซื้อในงานวิจัยของฉันก่อนลองอีกครั้ง"],
  hi: ["अनुमानित खर्च {n} {token}", "अधिकतम {n} {token}, साथ में Ethereum नेटवर्क शुल्क। वॉलेट में स्वैप और रिपोर्ट का ऑर्डर एक साथ मंज़ूर करें।", "स्वैप करें और Swarm शुरू करें", "Uniswap का भाव जाँचा जा रहा है।", "इस स्वैप का भाव उपलब्ध नहीं है।", "भाव अपडेट करें", "Ethereum पर वही वॉलेट फिर जोड़ें।", "ऑर्डर या भाव बदल गया है। भाव अपडेट करके देखें।", "दोबारा कोशिश करने से पहले अपने शोध में ऑर्डर देखें।"],
  pcm: ["E fit cost {n} {token}", "Na {n} {token} be the most, plus Ethereum network fee. Confirm the swap and report together for your wallet.", "Swap and start the Swarm", "We dey check Uniswap price.", "Uniswap no get price for this swap now.", "Check price again", "Connect the same wallet for Ethereum again.", "Order or price don change. Check the new price.", "Check My Research for this order before you try again."],
};
export const FUNDING_STRINGS = Object.fromEntries(Object.entries(rows).map(([lang, row]) =>
  [lang, { ...Object.fromEntries(keys.map((key, i) => [key, row[i]])),
    ...Object.fromEntries(directKeys.map((key, i) => [key, direct[lang][i]])) }]));
