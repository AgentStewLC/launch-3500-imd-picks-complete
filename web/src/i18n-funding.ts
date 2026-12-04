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
export const FUNDING_STRINGS = Object.fromEntries(Object.entries(rows).map(([lang, row]) =>
  [lang, Object.fromEntries(keys.map((key, i) => [key, row[i]]))]));
