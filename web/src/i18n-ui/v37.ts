/**
 * Strings added by V20.2 (a recorded price whose observation time the report does not state: shown with the ranked
 * pick as recorded, without a timestamp or value). One English key list and one row per language, aligned by index.
 * The worker's own translations, not reviewed by native speakers. Earlier catalogues win.
 */
export const V37_KEYS = [
  "Recorded odds; observation time not stated",
  "Observation time not stated. Value not computed.",
  "The recorded price states no observation time, so value is not computed.",
];
const FR = ["Cote enregistrée ; heure d'observation non indiquée", "Heure d'observation non indiquée. Valeur non calculée.", "La cote enregistrée n'indique pas d'heure d'observation : la valeur n'est pas calculée."];
const ES = ["Cuota registrada; hora de observación no indicada", "Hora de observación no indicada. Valor no calculado.", "La cuota registrada no indica la hora de observación, así que no se calcula el valor."];
const PT = ["Odd registrada; horário de observação não informado", "Horário de observação não informado. Valor não calculado.", "A odd registrada não informa o horário de observação, então o valor não é calculado."];
const IT = ["Quota registrata; ora di osservazione non indicata", "Ora di osservazione non indicata. Valore non calcolato.", "La quota registrata non indica l'ora di osservazione, quindi il valore non è calcolato."];
const RU = ["Записанный коэффициент; время наблюдения не указано", "Время наблюдения не указано. Ценность не рассчитана.", "Для записанного коэффициента не указано время наблюдения, поэтому ценность не рассчитывается."];
const JA = ["記録されたオッズ（観測時刻の記載なし）", "観測時刻の記載なし。期待値は計算しません。", "記録されたオッズに観測時刻の記載がないため、期待値は計算しません。"];
const ZH = ["已记录赔率；未注明观察时间", "未注明观察时间。不计算价值。", "已记录的赔率未注明观察时间，因此不计算价值。"];
const TH = ["ราคาที่บันทึกไว้ ไม่ระบุเวลาที่สังเกต", "ไม่ระบุเวลาที่สังเกต ไม่คำนวณมูลค่า", "ราคาที่บันทึกไว้ไม่ระบุเวลาที่สังเกต จึงไม่คำนวณมูลค่า"];
const PCM = ["Recorded odds; dem no talk di time wey dem see am", "Dem no talk di time wey dem see am. Value no calculate.", "Di recorded price no get di time wey dem see am, so value no calculate."];
const HI = ["दर्ज ऑड्स; अवलोकन का समय नहीं बताया गया", "अवलोकन का समय नहीं बताया गया। मूल्य की गणना नहीं की गई।", "दर्ज कीमत में अवलोकन का समय नहीं है, इसलिए मूल्य की गणना नहीं की जाती।"];
const row = (r: string[]) => Object.fromEntries(V37_KEYS.map((k, i) => [k, r[i]]));
export const V37: Record<string, Record<string, string>> = { fr: row(FR), es: row(ES), pt: row(PT), it: row(IT), ru: row(RU), ja: row(JA), zh: row(ZH), th: row(TH), pcm: row(PCM), hi: row(HI) };
