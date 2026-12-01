/**
 * Strings added by V16.5 (outdated settlement Worker diagnostics). One English key list and one row per language,
 * aligned by index. The worker's own translations, not reviewed by native speakers. Earlier catalogues win where a key
 * already exists.
 */
export const V24_KEYS = [
  "The settlement Worker runs an outdated build and must be redeployed",
  "The settlement Worker's status answer could not be read",
  "The settlement Worker could not be reached",
  "The settlement Worker has no admission check (outdated Worker build). Nothing was charged.",
] as const;
const FR = ["Le Worker de règlement exécute une version obsolète et doit être redéployé", "La réponse d'état du Worker de règlement est illisible", "Le Worker de règlement est injoignable", "Le Worker de règlement n'a pas de contrôle d'admission (version obsolète). Rien n'a été débité."];
const ES = ["El Worker de liquidación ejecuta una versión obsoleta y debe volver a desplegarse", "No se pudo leer la respuesta de estado del Worker de liquidación", "No se pudo contactar con el Worker de liquidación", "El Worker de liquidación no tiene control de admisión (versión obsoleta). No se cobró nada."];
const PT = ["O Worker de liquidação executa uma versão desatualizada e precisa ser reimplantado", "Não foi possível ler a resposta de estado do Worker de liquidação", "Não foi possível contactar o Worker de liquidação", "O Worker de liquidação não tem verificação de admissão (versão desatualizada). Nada foi cobrado."];
const IT = ["Il Worker di regolamento usa una versione obsoleta e va ridistribuito", "Impossibile leggere la risposta di stato del Worker di regolamento", "Impossibile raggiungere il Worker di regolamento", "Il Worker di regolamento non ha il controllo di ammissione (versione obsoleta). Nessun addebito."];
const RU = ["Расчётный Worker работает на устаревшей сборке и должен быть развёрнут заново", "Не удалось прочитать ответ о состоянии расчётного Worker", "Расчётный Worker недоступен", "У расчётного Worker нет проверки допуска (устаревшая сборка). Ничего не списано."];
const JA = ["決済Workerが古いビルドで動作しているため、再デプロイが必要です", "決済Workerの状態応答を読み取れませんでした", "決済Workerに接続できませんでした", "決済Workerに受付確認がありません（古いビルド）。請求はされていません。"];
const ZH = ["结算 Worker 运行的是旧版本，必须重新部署", "无法读取结算 Worker 的状态响应", "无法连接结算 Worker", "结算 Worker 没有准入检查（旧版本）。未扣任何费用。"];
const TH = ["Worker ชำระบัญชีใช้รุ่นเก่าและต้องติดตั้งใหม่", "อ่านคำตอบสถานะของ Worker ชำระบัญชีไม่ได้", "ติดต่อ Worker ชำระบัญชีไม่ได้", "Worker ชำระบัญชีไม่มีการตรวจสอบการรับงาน (รุ่นเก่า) ยังไม่มีการเรียกเก็บเงิน"];
const PCM = ["Settlement Worker dey run old build, dem must deploy am again", "We no fit read settlement Worker status answer", "We no fit reach settlement Worker", "Settlement Worker no get admission check (old Worker build). Dem no charge you anything."];
const HI = ["सेटलमेंट Worker पुराना बिल्ड चला रहा है और उसे फिर से डिप्लॉय करना होगा", "सेटलमेंट Worker का स्थिति उत्तर पढ़ा नहीं जा सका", "सेटलमेंट Worker तक पहुँचा नहीं जा सका", "सेटलमेंट Worker में प्रवेश जाँच नहीं है (पुराना Worker बिल्ड)। कुछ भी चार्ज नहीं हुआ।"];

const row = (r: string[]) => Object.fromEntries(V24_KEYS.map((k, i) => [k, r[i]]));
export const V24: Record<string, Record<string, string>> = { fr: row(FR), es: row(ES), pt: row(PT), it: row(IT), ru: row(RU), ja: row(JA), zh: row(ZH), th: row(TH), pcm: row(PCM), hi: row(HI) };
