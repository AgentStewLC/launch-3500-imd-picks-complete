const keys = ["Reports linked to your wallet", "Open My Research with the wallet you used to order to find your reports and picks.", "Report delivery target: within one hour. Queue and verification times can vary.", "The current delivery estimate exceeds one hour. Try again when the queue is shorter."];
const rows: Record<string, string[]> = {
  fr: ["Tes rapports sont liés à ton portefeuille","Ouvre Mes analyses avec le portefeuille utilisé pour la commande pour retrouver tes rapports et tes pronostics.", "Objectif de livraison : moins d’une heure. Le temps d’attente et de vérification peut varier.", "Le délai estimé dépasse une heure. Réessaie lorsque la file d’attente sera plus courte."],
  es: ["Informes vinculados a tu cartera","Abre Mis análisis con la cartera que usaste para hacer el pedido y consulta tus informes y pronósticos.", "Objetivo de entrega: una hora. La espera y la verificación pueden variar.", "La entrega estimada supera una hora. Vuelve a intentarlo cuando haya menos pedidos."],
  pt: ["Relatórios vinculados à sua carteira","Abra Minhas análises com a carteira usada no pedido para encontrar seus relatórios e palpites.", "Meta de entrega: até uma hora. A fila e a verificação podem variar.", "A estimativa de entrega supera uma hora. Tente novamente quando a fila diminuir."],
  it: ["Rapporti collegati al tuo wallet","Apri Le mie ricerche con il wallet usato per l’ordine per ritrovare i tuoi rapporti e pronostici.", "Obiettivo di consegna: entro un’ora. Attesa e verifica possono variare.", "La consegna stimata supera un’ora. Riprova quando la coda sarà più breve."],
  ru: ["Отчёты привязаны к кошельку","Откройте раздел своих исследований с кошельком, которым оплатили заказ, чтобы найти отчёты и прогнозы.", "Цель — доставить отчёт в течение часа. Время ожидания и проверки может меняться.", "Расчётное время превышает час. Попробуйте позже, когда очередь станет короче."],
  ja: ["レポートはウォレットに紐づいています","注文時のウォレットを接続し、マイリサーチでレポートと予測を確認できます。", "配信は1時間以内を目標としています。待ち時間や検証時間は変動します。", "現在の予想配信時間は1時間を超えています。待ち行列が短くなってからお試しください。"],
  zh: ["报告与你的钱包关联","连接下单时使用的钱包，打开「我的研究」即可查看报告和预测。", "目标为一小时内交付。排队和核验时间可能会变化。", "预计交付时间超过一小时。请在队列缩短后重试。"],
  th: ["รายงานเชื่อมโยงกับวอลเล็ตของคุณ","เชื่อมต่อวอลเล็ตที่ใช้สั่งซื้อ แล้วเปิดงานวิจัยของฉันเพื่อดูรายงานและผลการคาดการณ์", "เป้าหมายคือส่งรายงานภายในหนึ่งชั่วโมง เวลารอคิวและตรวจสอบอาจเปลี่ยนแปลงได้", "ขณะนี้คาดว่าจะใช้เวลาเกินหนึ่งชั่วโมง โปรดลองอีกครั้งเมื่อคิวสั้นลง"],
  pcm: ["Your reports dey linked to your wallet","Open My Research with the wallet wey you use order to see your reports and picks.", "We aim to deliver within one hour. Queue and check time fit change.", "The report fit take pass one hour now. Try again when the queue short."],
  hi: ["रिपोर्ट आपके वॉलेट से जुड़ी हैं","जिस वॉलेट से ऑर्डर दिया था, उसे कनेक्ट करके मेरी रिसर्च खोलें। वहाँ अपनी रिपोर्ट और अनुमान देखें।", "रिपोर्ट एक घंटे के भीतर देने का लक्ष्य है। कतार और जाँच का समय बदल सकता है।", "अभी रिपोर्ट आने में एक घंटे से ज़्यादा लग सकता है। कतार छोटी होने पर फिर कोशिश करें।"],
};
const walletKeys = ["Installed wallets","More wallets","QR code","WalletConnect QR code","Scan with your wallet to connect.","Open wallet","Get wallet","Preparing wallet connection…","WalletConnect could not connect. Try again or choose an installed wallet."];
const walletRows: Record<string, string[]> = {
  fr: ["Portefeuilles installés","Autres portefeuilles","Code QR","Code QR WalletConnect","Scanne ce code avec ton portefeuille pour te connecter.","Ouvrir","Télécharger","Préparation de la connexion…","La connexion WalletConnect a échoué. Réessaie ou choisis un portefeuille installé."],
  es: ["Carteras instaladas","Más carteras","Código QR","Código QR de WalletConnect","Escanea el código con tu cartera para conectarte.","Abrir cartera","Descargar","Preparando la conexión…","No se pudo conectar con WalletConnect. Inténtalo de nuevo o elige una cartera instalada."],
  pt: ["Carteiras instaladas","Outras carteiras","Código QR","Código QR do WalletConnect","Leia o código com sua carteira para conectar.","Abrir carteira","Baixar","Preparando a conexão…","Falha na conexão com WalletConnect. Tente novamente ou escolha uma carteira instalada."],
  it: ["Wallet installati","Altri wallet","Codice QR","Codice QR WalletConnect","Scansiona il codice con il wallet per connetterti.","Apri wallet","Scarica","Preparazione della connessione…","WalletConnect non è riuscito a connettersi. Riprova o scegli un wallet installato."],
  ru: ["Установленные кошельки","Другие кошельки","QR-код","QR-код WalletConnect","Отсканируйте код в кошельке, чтобы подключиться.","Открыть","Скачать","Подготовка подключения…","Не удалось подключиться через WalletConnect. Повторите попытку или выберите установленный кошелёк."],
  ja: ["インストール済みのウォレット","その他のウォレット","QRコード","WalletConnectのQRコード","ウォレットでスキャンして接続してください。","開く","入手","接続を準備中…","WalletConnectで接続できませんでした。再試行するか、インストール済みのウォレットを選んでください。"],
  zh: ["已安装的钱包","更多钱包","二维码","WalletConnect 二维码","请使用钱包扫码连接。","打开钱包","下载钱包","正在准备连接…","WalletConnect 连接失败。请重试或选择已安装的钱包。"],
  th: ["กระเป๋าที่ติดตั้ง","กระเป๋าอื่น","คิวอาร์โค้ด","คิวอาร์โค้ด WalletConnect","สแกนด้วยกระเป๋าของคุณเพื่อเชื่อมต่อ","เปิดกระเป๋า","ดาวน์โหลด","กำลังเตรียมการเชื่อมต่อ…","เชื่อมต่อ WalletConnect ไม่สำเร็จ ลองอีกครั้งหรือเลือกกระเป๋าที่ติดตั้งไว้"],
  pcm: ["Wallet wey you install","More wallet","QR code","WalletConnect QR code","Scan am with your wallet to connect.","Open wallet","Download wallet","Wallet dey prepare to connect…","WalletConnect no fit connect. Try again or choose wallet wey you don install."],
  hi: ["इंस्टॉल किए गए वॉलेट","अन्य वॉलेट","QR कोड","WalletConnect QR कोड","कनेक्ट करने के लिए अपने वॉलेट से स्कैन करें।","वॉलेट खोलें","डाउनलोड करें","कनेक्शन तैयार हो रहा है…","WalletConnect कनेक्ट नहीं हो सका। फिर कोशिश करें या इंस्टॉल किया हुआ वॉलेट चुनें।"],
};
const confidenceNote = "Forecast confidence: {forecast}; market table confidence: {market}.";
const confidenceNotes: Record<string, string> = {
  fr: "Confiance du pronostic : {forecast} ; confiance du tableau de marché : {market}.",
  es: "Confianza del pronóstico: {forecast}; confianza de la tabla de mercado: {market}.",
  pt: "Confiança da previsão: {forecast}; confiança da tabela de mercado: {market}.",
  it: "Fiducia nel pronostico: {forecast}; fiducia nella tabella del mercato: {market}.",
  ru: "Уверенность в прогнозе: {forecast}; в таблице рынка: {market}.",
  ja: "予測の信頼度：{forecast}。市場表の信頼度：{market}。",
  zh: "预测置信度：{forecast}；市场表置信度：{market}。",
  th: "ความมั่นใจของการคาดการณ์: {forecast}; ความมั่นใจในตารางตลาด: {market}",
  pcm: "Forecast confidence: {forecast}; market table confidence: {market}.",
  hi: "पूर्वानुमान का विश्वास स्तर: {forecast}; बाज़ार तालिका का विश्वास स्तर: {market}।",
};
export const WALLET_REPORT_STRINGS = Object.fromEntries(Object.entries(rows).map(([lang, row]) => [lang, {
  ...Object.fromEntries(keys.map((key, i) => [key, row[i]])),
  ...Object.fromEntries(walletKeys.map((key, i) => [key, walletRows[lang][i]])),
  [confidenceNote]: confidenceNotes[lang],
}]));
