/**
 * Strings added by V16.7.1 (the reopened order shares the checkout sheet's exact-request Swarm status: waiting for
 * admission, admitted job, job status unavailable, time since payment). One English key list and one row per language,
 * aligned by index. The worker's own translations, not reviewed by native speakers. Earlier catalogues win.
 */
export const V27_KEYS = [
  "The Swarm admitted job {id}. Job status unavailable.",
  "Job status unavailable",
  "Admitted by the Swarm as job {id}",
  "Admitted by the Swarm",
  "Paid {x} ago. The outcome is written on Ethereum when the Swarm ends the job; this page checks every minute, and you can close it and come back from My Research.",
] as const;
const FR = [
  "Le Swarm a admis la tâche {id}. Statut de la tâche indisponible.",
  "Statut de la tâche indisponible",
  "Admis par le Swarm comme tâche {id}",
  "Admis par le Swarm",
  "Payé il y a {x}. Le résultat est inscrit sur Ethereum quand le Swarm termine la tâche ; cette page vérifie chaque minute, et vous pouvez la fermer et revenir depuis Mes analyses.",
];
const ES = [
  "El Swarm admitió el trabajo {id}. Estado del trabajo no disponible.",
  "Estado del trabajo no disponible",
  "Admitido por el Swarm como trabajo {id}",
  "Admitido por el Swarm",
  "Pagado hace {x}. El resultado se escribe en Ethereum cuando el Swarm termina el trabajo; esta página comprueba cada minuto, y puedes cerrarla y volver desde Mis análisis.",
];
const PT = [
  "O Swarm admitiu o trabalho {id}. Status do trabalho indisponível.",
  "Status do trabalho indisponível",
  "Admitido pelo Swarm como trabalho {id}",
  "Admitido pelo Swarm",
  "Pago há {x}. O resultado é registrado na Ethereum quando o Swarm encerra o trabalho; esta página verifica a cada minuto, e você pode fechá-la e voltar por Minhas análises.",
];
const IT = [
  "Lo Swarm ha ammesso il lavoro {id}. Stato del lavoro non disponibile.",
  "Stato del lavoro non disponibile",
  "Ammesso dallo Swarm come lavoro {id}",
  "Ammesso dallo Swarm",
  "Pagato {x} fa. L'esito viene scritto su Ethereum quando lo Swarm termina il lavoro; questa pagina controlla ogni minuto, e puoi chiuderla e tornare da Le mie analisi.",
];
const RU = [
  "Swarm принял задачу {id}. Статус задачи недоступен.",
  "Статус задачи недоступен",
  "Принято Swarm как задача {id}",
  "Принято Swarm",
  "Оплачено {x} назад. Итог записывается в Ethereum, когда Swarm завершает задачу; эта страница проверяет каждую минуту, её можно закрыть и вернуться через «Мои анализы».",
];
const JA = [
  "Swarm はジョブ {id} を受け付けました。ジョブの状態は取得できません。",
  "ジョブの状態は取得できません",
  "Swarm がジョブ {id} として受付",
  "Swarm が受付",
  "支払いから {x} 経過。Swarm がジョブを終えると結果が Ethereum に書き込まれます。このページは毎分確認します。閉じても「マイリサーチ」から戻れます。",
];
const ZH = [
  "Swarm 已接受任务 {id}。任务状态不可用。",
  "任务状态不可用",
  "已被 Swarm 接受为任务 {id}",
  "已被 Swarm 接受",
  "已于 {x} 前付款。Swarm 结束任务时会把结果写入 Ethereum；本页每分钟检查一次，你可以关闭它，稍后从“我的研究”返回。",
];
const TH = [
  "Swarm รับงาน {id} แล้ว ไม่มีข้อมูลสถานะงาน",
  "ไม่มีข้อมูลสถานะงาน",
  "Swarm รับเป็นงาน {id}",
  "Swarm รับงานแล้ว",
  "ชำระแล้วเมื่อ {x} ที่แล้ว ผลลัพธ์จะถูกบันทึกบน Ethereum เมื่อ Swarm จบงาน หน้านี้ตรวจทุกนาที คุณปิดหน้านี้แล้วกลับมาจาก งานวิเคราะห์ของฉัน ได้",
];
const PCM = [
  "Swarm don accept job {id}. Job status no dey available.",
  "Job status no dey available",
  "Swarm accept am as job {id}",
  "Swarm accept am",
  "You pay {x} ago. Di result go enter Ethereum when Swarm finish di job; dis page dey check every minute, and you fit close am come back from My Research.",
];
const HI = [
  "Swarm ने जॉब {id} स्वीकार किया। जॉब की स्थिति उपलब्ध नहीं है।",
  "जॉब की स्थिति उपलब्ध नहीं है",
  "Swarm ने जॉब {id} के रूप में स्वीकार किया",
  "Swarm ने स्वीकार किया",
  "{x} पहले भुगतान हुआ। जब Swarm जॉब पूरा करता है तो नतीजा Ethereum पर लिखा जाता है; यह पेज हर मिनट जाँच करता है, और आप इसे बंद करके मेरा शोध से लौट सकते हैं।",
];

const row = (r: string[]) => Object.fromEntries(V27_KEYS.map((k, i) => [k, r[i]]));
export const V27: Record<string, Record<string, string>> = { fr: row(FR), es: row(ES), pt: row(PT), it: row(IT), ru: row(RU), ja: row(JA), zh: row(ZH), th: row(TH), pcm: row(PCM), hi: row(HI) };
