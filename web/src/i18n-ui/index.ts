import { UI_KEYS } from "./keys";
import { ES } from "./es";
import { PT } from "./pt";
import { IT } from "./it";
import { RU } from "./ru";
import { JA } from "./ja";
import { ZH } from "./zh";
import { TH } from "./th";
import { PCM } from "./pcm";

export { UI_KEYS };
import { FR_UI as FR_BASE } from "./fr";
import { V5 } from "./v5";
import { V6 } from "./v6";
import { V7 } from "./v7";
import { V8 } from "./v8";
import { V9 } from "./v9";
import { V10 } from "./v10";
import { V11 } from "./v11";
import { V12 } from "./v12";
import { V13 } from "./v13";
import { V14 } from "./v14";
import { V15 } from "./v15";
import { V16 } from "./v16";
import { V17 } from "./v17";
import { V18 } from "./v18";
import { V19 } from "./v19";
import { V20 } from "./v20";
import { V21 } from "./v21";
import { V22 } from "./v22";
import { V23 } from "./v23";
import { V24 } from "./v24";
import { V25 } from "./v25";
import { V26 } from "./v26";
import { V27 } from "./v27";
import { V28 } from "./v28";
import { V29 } from "./v29";
import { V30 } from "./v30";
import { V31 } from "./v31";
import { V32 } from "./v32";
import { V33 } from "./v33";
import { V34 } from "./v34";
import { V35 } from "./v35";
import { V36 } from "./v36";
import { V37 } from "./v37";
import { V38 } from "./v38";
import { V38B } from "./v38b";
import { V39 } from "./v39";
/** French: the earlier catalogue wins where both have an entry, so existing wording is unchanged. */
export const FR_UI: Record<string, string> = { ...V39.fr, ...V37.fr, ...V38.fr, ...V36.fr, ...V35.fr, ...V34.fr, ...V33.fr, ...V32.fr, ...V31.fr, ...V30.fr, ...V29.fr, ...V28.fr, ...V27.fr, ...V26.fr, ...V25.fr, ...V24.fr, ...V23.fr, ...V22.fr, ...V21.fr, ...V20.fr, ...V19.fr, ...V18.fr, ...V17.fr, ...V16.fr, ...V15.fr, ...V14.fr, ...V13.fr, ...V12.fr, ...V11.fr, ...V10.fr, ...V9.fr, ...V8.fr, ...V7.fr, ...V6.fr, ...V5.fr, ...FR_BASE };
/** League codes are the same in every language; they still get an entry so the coverage check sees them handled. */
export const SAME: Record<string, string> = Object.fromEntries(["UFC", "NHL", "NFL", "NBA", "MLB"].map((k) => [k, k]));
export const UI_ROWS: Record<string, readonly string[]> = { es: ES, pt: PT, it: IT, ru: RU, ja: JA, zh: ZH, th: TH, pcm: PCM };
/** A row shorter than UI_KEYS leaves the tail without entries (English fallback), which the coverage check reports. */
export const UI_DICTS: Record<string, Record<string, string>> = Object.fromEntries(
  Object.entries(UI_ROWS).map(([l, row]) => [l, { ...SAME, ...V39[l], ...V38B[l], ...V37[l], ...V38[l], ...V36[l], ...V35[l], ...V34[l], ...V33[l], ...V32[l], ...V31[l], ...V30[l], ...V29[l], ...V28[l], ...V27[l], ...V26[l], ...V25[l], ...V24[l], ...V23[l], ...V22[l], ...V21[l], ...V20[l], ...V19[l], ...V18[l], ...V17[l], ...V16[l], ...V15[l], ...V14[l], ...V13[l], ...V12[l], ...V11[l], ...V10[l], ...V9[l], ...V8[l], ...V7[l], ...V6[l], ...V5[l], ...Object.fromEntries(UI_KEYS.flatMap((k, i) => (row[i] === undefined ? [] : [[k, row[i]]]))) }]),
);
