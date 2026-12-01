/**
 * Strings added by V16.6 (settlement Worker origin diagnosis). One English key list and one row per language, aligned by
 * index. The worker's own translations, not reviewed by native speakers. Earlier catalogues win where a key already exists.
 */
export const V25_KEYS = [
  "The settlement Worker is online but does not allow this site's address (CORS); the operator must redeploy it",
  "The settlement Worker is online but refused this site's admission check (CORS). Nothing was charged.",
] as const;
const FR = ["Le Worker de règlement est en ligne mais n'autorise pas l'adresse de ce site (CORS) ; l'opérateur doit le redéployer", "Le Worker de règlement est en ligne mais a refusé le contrôle d'admission de ce site (CORS). Rien n'a été débité."];
const ES = ["El Worker de liquidación está en línea pero no permite la dirección de este sitio (CORS); el operador debe volver a desplegarlo", "El Worker de liquidación está en línea pero rechazó el control de admisión de este sitio (CORS). No se cobró nada."];
const PT = ["O Worker de liquidação está online mas não permite o endereço deste site (CORS); o operador precisa reimplantá-lo", "O Worker de liquidação está online mas recusou a verificação de admissão deste site (CORS). Nada foi cobrado."];
const IT = ["Il Worker di regolamento è online ma non consente l'indirizzo di questo sito (CORS); l'operatore deve ridistribuirlo", "Il Worker di regolamento è online ma ha rifiutato il controllo di ammissione di questo sito (CORS). Nessun addebito."];
const RU = ["Расчётный Worker работает, но не разрешает адрес этого сайта (CORS); оператор должен развернуть его заново", "Расчётный Worker работает, но отклонил проверку допуска этого сайта (CORS). Ничего не списано."];
const JA = ["決済Workerは稼働中ですが、このサイトのアドレスを許可していません（CORS）。運営者による再デプロイが必要です", "決済Workerは稼働中ですが、このサイトの受付確認を拒否しました（CORS）。請求はされていません。"];
const ZH = ["结算 Worker 在线，但不允许本站地址（CORS）；运营方必须重新部署", "结算 Worker 在线，但拒绝了本站的准入检查（CORS）。未扣任何费用。"];
const TH = ["Worker ชำระบัญชีออนไลน์อยู่แต่ไม่อนุญาตที่อยู่ของเว็บไซต์นี้ (CORS) ผู้ดูแลต้องติดตั้งใหม่", "Worker ชำระบัญชีออนไลน์อยู่แต่ปฏิเสธการตรวจสอบการรับงานของเว็บไซต์นี้ (CORS) ยังไม่มีการเรียกเก็บเงิน"];
const PCM = ["Settlement Worker dey online but e no allow dis site address (CORS); operator must deploy am again", "Settlement Worker dey online but e refuse dis site admission check (CORS). Dem no charge you anything."];
const HI = ["सेटलमेंट Worker ऑनलाइन है पर इस साइट के पते की अनुमति नहीं देता (CORS); ऑपरेटर को इसे फिर से डिप्लॉय करना होगा", "सेटलमेंट Worker ऑनलाइन है पर उसने इस साइट की प्रवेश जाँच अस्वीकार कर दी (CORS)। कुछ भी चार्ज नहीं हुआ।"];

const row = (r: string[]) => Object.fromEntries(V25_KEYS.map((k, i) => [k, r[i]]));
export const V25: Record<string, Record<string, string>> = { fr: row(FR), es: row(ES), pt: row(PT), it: row(IT), ru: row(RU), ja: row(JA), zh: row(ZH), th: row(TH), pcm: row(PCM), hi: row(HI) };
