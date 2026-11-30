/**
 * V15.1 report reader. Turns a delivered Swarm report (report.md, with or without the structured report.json) into
 * the parts the visual report shows: one entry per event with its primary forecast, wagering verdict, verified prices,
 * findings and sources. Every value is copied from the report as written. Nothing is estimated, translated or filled
 * in here; a field the report does not state stays undefined and the view says it is not stated.
 * Sentences are only grouped by topic (injuries, momentum, risks) for navigation; the full section stays available.
 * Only call it with verified inputs: the caller passes text whose hash matched and structured data whose hash matched.
 */
import type { ReportGame } from "./swarm";
import type { Bundle } from "./engine/report";

export type Price = { market: string; line?: number; outcome: string; key?: string; probability?: number; range?: [number, number]; book?: string; decimal?: number; at?: string; implied?: number; ev?: number; prop: boolean };
export type Link = { label: string; url: string; at?: string };
export type Verdict = "pick" | "lean" | "no-pick" | "insufficient" | "unknown";
export type Primary = { selection: string; market?: string; line?: number; key?: string; probability?: number; range?: [number, number]; confidence?: string; kind?: string; settlement?: string };
export type DocEvent = {
  n: number; label: string; sides: string[]; league?: string; start?: string; espnId?: string;
  primary?: Primary;
  verdict: Verdict; verdictText?: string; explanation?: string;
  winner?: { name: string; probability?: number; text: string };
  findings: string[]; notes: { label: string; text: string }[];
  prices: Price[]; sources: Link[];
  topics: { injuries: string[]; momentum: string[]; risks: string[]; support: string[]; against: string[] };
  /** The event's whole section as delivered, for the "complete analysis" panel. */
  md: string;
};
export type ReportDoc = { title?: string; prepared?: string; intro: string; tail: string; events: DocEvent[]; disclaimer?: string; structured: boolean };
/** An event the customer sent (from the on-chain brief), used to recognise unnumbered and localized matchup headings. */
export type Known = { label: string; espnId?: string; league?: string; start?: string };

/** "74.7" or "74,7" → 0.747 without binary rounding noise (0.8270000000000001). */
const p100 = (s: string) => Math.round(Number(s.replace(",", ".")) * 1e4) / 1e6;
const NUM = "(-?\\d+(?:[.,]\\d+)?)\\s?%";
const pctOf = (s?: string) => { const m = new RegExp(NUM).exec(s ?? ""); return m ? p100(m[1]) : undefined; };
const numOf = (s?: string) => { const m = /^\s*([+-]?\d+(?:\.\d+)?)\s*$/.exec(s ?? ""); return m ? Number(m[1]) : undefined; };
const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim().replace(/\*\*/g, ""));
const plain = (s: string) => s.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/`([^`]+)`/g, "$1").trim();
export const sentences = (s: string) => plain(s).split(/(?<=[.!?。！？])\s*(?=[A-Z0-9"“(\p{Lu}\p{Lo}])/u).map((x) => x.trim()).filter(Boolean);
export const splitSides = (label: string) => label.split(/\s+(?:vs\.?|v\.?|at|@|contre|contra|против|対|对|พบ|बनाम)\s+/i).map((x) => x.trim()).filter(Boolean);
/** Lower case, accents removed, punctuation to single spaces; letters of every script are kept. */
export const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Two labels name the same matchup when both sides match (in either order, by full name or by the last word of a name). */
export function sameEvent(a: string, b: string) {
  if (norm(a) === norm(b)) return true;
  const sa = splitSides(a.replace(/^\[[^\]]+\]\s*/, "")).map(norm), sb = splitSides(b.replace(/^\[[^\]]+\]\s*/, "")).map(norm);
  if (sa.length !== 2 || sb.length !== 2) return false;
  const one = (x: string, y: string) => x === y || ` ${y} `.includes(` ${x.split(" ").pop()} `) || ` ${x} `.includes(` ${y.split(" ").pop()} `);
  return (one(sa[0], sb[0]) && one(sa[1], sb[1])) || (one(sa[0], sb[1]) && one(sa[1], sb[0]));
}

// Labels the Swarm uses for the primary forecast, the winner estimate and the sources, in every interface language.
const PRIMARY_LABEL = /^(primary (forecast|prediction)|main (forecast|prediction)|prévision principale|pronostic principal|pronóstico principal|predicción principal|previsão principal|prognóstico principal|previsione principale|pronostico principale|основной прогноз|главный прогноз|主要予測|メイン予測|主な予測|主要预测|主预测|首要预测|การคาดการณ์หลัก|मुख्य पूर्वानुमान|प्राथमिक पूर्वानुमान|hauptprognose)/i;
const WINNER_LABEL = /^((outright|likely|most probable) winner|vainqueur (probable|estimé)|ganador probable|vencedor provável|vincitore probabile|вероятный победитель|勝者予想|最有力|最可能获胜|ผู้ชนะที่เป็นไปได้|संभावित विजेता)/i;
const SOURCES_LABEL = /^(sources?|fuentes|fontes|fonti|источники|情報源|出典|来源|แหล่งที่มา|स्रोत)\b/i;
const CONF_WORD = "(?:confiden\\w*|confian\\w*|fiducia|уверенн\\w*|信頼度?|置信度?|ความมั่นใจ|विश्वास)";
const SCHED = /^(Scheduled|Starts|Kick-?off|First pitch|Puck drop|Prévu|Programado|Agendado|Previsto|Начало|開始|开始|เริ่ม|निर्धारित)/i;

/** Maps a stated confidence ("medium confidence", "confiance moyenne") to the interface level, or keeps the words. */
export function confLevel(s?: string) {
  if (!s) return undefined;
  const c = s.replace(new RegExp(CONF_WORD, "i"), "").trim().toLowerCase();
  if (/very/.test(c)) return s.trim();
  if (/high|élev|alta|alto|hoch|высок|高|สูง|उच्च/.test(c)) return "high";
  if (/medium|moderate|moyen|media|médi|medio|mittel|средн|中|ปานกลาง|मध्यम/.test(c)) return "medium";
  if (/low|faible|baja|baixa|bassa|niedrig|низк|低|ต่ำ|निम्न|कम/.test(c)) return "low";
  return s.trim();
}

/** "Boston Bruins (Moneyline), **74.7%** (65.4%–82.7%), medium confidence. **No pick.** text…" (any interface language). */
export function parsePrimary(p: string) {
  const body = p.replace(/^\*\*[^*]+\*\*\s*[—–:-]\s*/, "");
  const head = new RegExp(`^(.+?)\\s*\\(([^)]+)\\),\\s*\\*{0,2}${NUM}\\*{0,2}(?:\\s*\\(${NUM}\\s*[–-]\\s*${NUM}\\))?(?:,\\s*([^.,*]*${CONF_WORD}[^.,*]*))?\\.?`, "iu").exec(body);
  const verdictM = /\*\*([^*]{2,40}?)\.?\*\*/.exec(body.slice(head ? head[0].length : 0));
  const rest = body.slice(head ? head[0].length : 0).replace(verdictM ? verdictM[0] : "", "").trim();
  return {
    primary: head ? { selection: head[1].replace(/\*\*/g, "").trim(), market: head[2], probability: p100(head[3]), range: head[4] ? [p100(head[4]), p100(head[5])] as [number, number] : undefined, confidence: confLevel(head[6]) } : undefined,
    verdictText: verdictM?.[1].trim(), explanation: plain(rest) || undefined,
  };
}

// Negated and "no bet" verdicts are recognised first; only an explicit affirmative verdict counts as a pick.
const NO_BET = /\bno[ -]?(pick|bet|wager|play|value)\b|\bnot (recommended|advised|a (pick|bet|wager))\b|\b(do not|don't|dont) (bet|wager|play)\b|^(pass|avoid|skip)\b|probability[- ]only|forecast only|pas de pari|aucun pari|ne pas parier|non recommandé|sin apuesta|no apostar|no recomendad|sem aposta|não apostar|não recomendad|nessuna scommessa|non consigliat|non scommettere|без ставки|не рекомендуется|не ставить|ベットなし|見送り|推奨しない|不下注|不推荐|ไม่แนะนำ|ไม่เดิมพัน|दांव नहीं|अनुशंसित नहीं|no bet/i;
const LEAN = /\blean\b|léger penchant|légère préférence|inclinación|ligera preferencia|tendência|leve preferência|propensione|leggera preferenza|склонность|やや|倾向|เอนเอียง|झुकाव/i;
const PICK = /^(pick|bet|wager|play|back|value (pick|bet)|best bet|recommended|recommended (pick|bet|wager)|wager supported|bet recommended|pari recommandé|apuesta recomendada|aposta recomendada|scommessa consigliata|рекомендуемая ставка|ставка рекомендуется|推奨ベット|推荐下注|แนะนำให้เดิมพัน|अनुशंसित दांव)$/i;
export function verdictOf(s?: string): Verdict {
  const v = (s ?? "").trim().replace(/[.!。]+$/, "").trim();
  if (!v) return "unknown";
  if (/insufficient|insuffisant|insuficiente|insufficiente|недостаточно|不十分|不足|ไม่เพียงพอ|अपर्याप्त/i.test(v)) return "insufficient";
  if (NO_BET.test(v)) return "no-pick";
  if (LEAN.test(v)) return "lean";
  if (PICK.test(v)) return "pick";
  return "unknown";
}

function tableAt(lines: string[], i: number) {
  const head = cells(lines[i]).map((x) => x.toLowerCase());
  const rows: string[][] = [];
  let j = i + 2;
  for (; j < lines.length && /^\s*\|/.test(lines[j]); j++) rows.push(cells(lines[j]));
  return { head, rows, end: j };
}
function pricesOf(t: { head: string[]; rows: string[][] }, prop: boolean): Price[] {
  const c = (re: RegExp) => t.head.findIndex((x) => re.test(x));
  const cm = c(/^market|^marché|^mercado|^mercato|^рынок|^市場|^市场|^ตลาด|^बाज़ार/), co = c(/outcome|selection|side|résultat|sélection|resultado|selección|esito|исход|結果|结果|ผล|परिणाम/), cp = c(/model|swarm|probab|estimate|modèle|modelo|modello|модель|モデル|模型|โมเดล|मॉडल/), cb = c(/book/), cd = c(/decimal|odds|price|cote|cuota|quota|odd|коэф|オッズ|赔率|ราคา|ऑड्स/), ci = c(/implied|impl/), ce = c(/^ev|value|edge|valeur|valor|valore|ценность|期待値|价值|มูลค่า|मूल्य/);
  if (co < 0 || cp < 0) return [];
  return t.rows.map((r) => {
    const range = new RegExp(`\\(${NUM}\\s*[–-]\\s*${NUM}\\)`).exec(r[cp] ?? "");
    const dash = (s?: string) => (!s || /^[—–-]$/.test(s) ? undefined : s);
    return { market: r[cm] ?? "", outcome: r[co] ?? "", probability: pctOf(r[cp]), range: range ? [p100(range[1]), p100(range[2])] as [number, number] : undefined,
      book: dash(r[cb]), decimal: numOf(dash(r[cd])), implied: pctOf(dash(r[ci])), ev: pctOf(dash(r[ce])), prop };
  }).filter((p) => p.outcome);
}
const linkRe = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)(?:\s*\(([^)]+)\))?/g;
const linksOf = (s: string): Link[] => [...s.matchAll(linkRe)].map((m) => ({ label: m[1], url: m[2], at: m[3] }));

const TOPIC = {
  injuries: /injur|\bout\b|\bIR\b|questionable|doubtful|lineup|line-up|starting|will start|starter|goalie|returning|suspend|absence|missing|scratch|news|reported|confirmed|playing XI|team news|bless|gardien|titulaire|lesion|portero|infortun|травм|怪我|伤|บาดเจ็บ|चोट/i,
  momentum: /won \d|lost \d|straight|streak|last (played|\d)|previous|recent|form|dropped|beat|beating|head-to-head|h2h|meeting|series|in this building|\d+\s*[–-]\s*\d+\s*[–-]\s*\d+|victoire|défaite|série|racha|victoria|vitória|serie|vittori|побед|連勝|连胜|ชนะ|जीत/i,
  risks: /risk|uncertain|sensitiv|limit|small sample|caution|volatil|could|weaker|unverified|not verified|noise|noisy|stale|risque|incertain|riesgo|incierto|risco|rischio|incert|риск|リスク|风险|ความเสี่ยง|जोखिम/i,
};
/** Section headings that describe the report rather than an event. */
const NOT_EVENT = /^(method|scope|summary|overview|sources?|disclaimer|schedule|notes?|appendix|calibration|track record|parlay|résumé|méthode|resumen|método|metodolog|sommario|riepilogo|обзор|метод|方法|概要|总结|摘要|สรุป|วิธี|सारांश|पद्धति)/i;

/**
 * Splits report.md into the intro, one section per event and the tail after the last event. An event section is a
 * numbered "## 1. A at B" heading, an unnumbered "## A at B" heading naming an event the customer sent, or an
 * unnumbered matchup heading whose section states a primary forecast. A one-event report without such a heading is
 * read as a single section when it states a primary forecast.
 */
export function parseMarkdown(md: string, known: Known[] = []): ReportDoc {
  const text = md.replace(/\r\n/g, "\n");
  let lines = text.split("\n");
  // Fenced code (JSON or other machine output) is never prose: it stays in the full delivered text only.
  let fence = false;
  const prose = lines.map((l) => { if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return ""; } return fence ? "" : l; });
  const title = /^#\s+(.+)$/m.exec(text)?.[1]?.trim();
  const prepared = /Prepared\s+([0-9T:\-]+Z?)/.exec(text)?.[1];
  const h2 = (l: string) => /^##\s+(?!#)\S/.test(l);
  const headText = (l: string) => l.replace(/^##\s+/, "").replace(/^\d+[.)]\s+/, "").replace(/^\[[^\]]+\]\s*/, "").trim();
  const sectionHasPrimary = (i: number) => { for (let j = i + 1; j < prose.length && !h2(prose[j]); j++) { const b = /^\*\*([^*]+?)\*\*/.exec(prose[j].trim()); if (b && PRIMARY_LABEL.test(b[1])) return true; } return false; };
  const isStart = (i: number) => {
    const l = prose[i];
    if (!h2(l)) return false;
    if (/^##\s+\d+[.)]\s+\S/.test(l)) return true;
    const h = headText(l);
    if (NOT_EVENT.test(h)) return false;
    if (known.some((k) => sameEvent(h, k.label))) return true;
    return splitSides(h).length === 2 && sectionHasPrimary(i);
  };
  let starts: number[] = [];
  prose.forEach((_, i) => { if (isStart(i)) starts.push(i); });
  let single = false;
  if (!starts.length && prose.some((l) => { const b = /^\*\*([^*]+?)\*\*/.exec(l.trim()); return !!b && PRIMARY_LABEL.test(b[1]); })) {
    // One event, no matchup heading: the whole body after the title is its section.
    const ti = lines.findIndex((l) => /^#\s+/.test(l));
    const label = known.length === 1 ? known[0].label : (title ?? "").replace(/^IMD PICKS\s*[·:|-]\s*/i, "") || "Event";
    lines = [...lines.slice(0, ti + 1), `## ${label}`, ...lines.slice(ti + 1)];
    prose.splice(ti + 1, 0, `## ${label}`);
    starts = [ti + 1]; single = true;
  }
  const events: DocEvent[] = starts.map((s, k) => {
    let end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    if (k + 1 === starts.length && !single) {
      // After the last event: an unnumbered non-event "##" heading, or a "###" heading after the event's source list, starts the tail.
      const src = prose.findIndex((l, j) => j > s && /^\*\*Sources?\b/i.test(l.trim()));
      for (let j = s + 1; j < end; j++) if (h2(prose[j]) || (src > 0 && j > src && /^###\s/.test(prose[j]))) { end = j; break; }
    }
    return { ...parseSection(prose.slice(s, end), k + 1), md: lines.slice(s, end).join("\n") };
  });
  const lastEnd = (() => { if (!starts.length) return lines.length; const ev = events[events.length - 1]; return starts[starts.length - 1] + ev.md.split("\n").length; })();
  const tailLines = lines.slice(lastEnd);
  const disclaimer = [...prose.slice(lastEnd)].reverse().find((l) => l.trim() && !/^[-|#<{}\[\]"]/.test(l.trim()));
  const firstTable = prose.findIndex((l) => /^\s*\|/.test(l));
  const introFrom = firstTable >= 0 && firstTable < (starts[0] ?? lines.length) ? tableAt(prose, firstTable).end : 1;
  const intro = lines.slice(introFrom, starts[0] ?? lines.length).join("\n").trim();
  // Overview table: supplies a verdict or a probability when an event section does not state one.
  if (firstTable >= 0 && firstTable < (starts[0] ?? lines.length)) {
    const t = tableAt(prose, firstTable), c = (re: RegExp) => t.head.findIndex((x) => re.test(x));
    const ce = c(/event|match|game|bout|fixture/), cv = c(/verdict/), cf = c(/forecast|pick|selection/), cp = c(/probab|estimate/), cc = c(/confidence/);
    t.rows.forEach((r, i) => {
      const e = events.find((x) => sameEvent(x.label, r[ce] ?? "")) ?? (events.length === t.rows.length ? events[i] : undefined);
      if (!e) return;
      if (e.verdict === "unknown" && cv >= 0) { e.verdictText = r[cv]; e.verdict = verdictOf(r[cv]); }
      if (!e.primary && cf >= 0 && r[cf] && !/^[—–-]$/.test(r[cf])) { const m = /^(.+?)\s*\(([^)]+)\)$/.exec(r[cf]); e.primary = { selection: m ? m[1] : r[cf], market: m?.[2], probability: pctOf(r[cp]), confidence: cc >= 0 ? confLevel(r[cc]) : undefined }; }
    });
  }
  // Facts the customer's own order states (ESPN id, league, start) fill what a heading leaves out.
  for (const e of events) {
    const k = known.find((x) => (e.espnId && x.espnId === e.espnId) || sameEvent(e.label, x.label));
    if (k) { e.espnId ??= k.espnId; e.league ??= k.league; e.start ??= k.start; }
  }
  return { title, prepared, intro, tail: tailLines.join("\n").trim(), events, disclaimer: disclaimer?.trim(), structured: false };
}

function parseSection(sec: string[], n: number): DocEvent {
  const md = sec.join("\n");
  const label = sec[0].replace(/^##\s+/, "").replace(/^\d+[.)]\s+/, "").trim();
  const sched = sec.find((l) => SCHED.test(l.trim()));
  const espnLine = sec.slice(0, 8).find((l) => /ESPN\s+(?:id\s+)?\d{5,}/i.test(l));
  const espnId = espnLine ? /ESPN\s+(?:id\s+)?(\d{5,})/i.exec(espnLine)?.[1] : undefined;
  const start = sched ? /(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?(?:\s*UTC|Z)?)/.exec(sched)?.[1] : undefined;
  const league = /^\[([^\]]+)\]/.exec(label)?.[1] ?? (sched ? /\b(NHL|NBA|NFL|MLB|UFC|ATP|WTA|MLS|EPL|IPL)\b/.exec(sched)?.[1] : undefined);
  const e: DocEvent = { n, label: label.replace(/^\[[^\]]+\]\s*/, ""), sides: [], league, start: start?.replace(" UTC", "Z").replace(" ", "T"), espnId, verdict: "unknown", findings: [], notes: [], prices: [], sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md };
  e.sides = splitSides(e.label);
  let inDetails = false, inSources = false;
  for (let i = 1; i < sec.length; i++) {
    const l = sec[i], tl = l.trim();
    if (/^<details/i.test(tl)) { inDetails = true; continue; }
    if (/^<\/details>/i.test(tl)) { inDetails = false; continue; }
    if (/^\|/.test(tl) && i + 1 < sec.length && /^\|?\s*:?-{2,}/.test(sec[i + 1].trim())) { const t = tableAt(sec, i); e.prices.push(...pricesOf(t, inDetails || t.rows.some((r) => /assists|goals|points|shots|saves|rebounds|yards|strikeouts|hits|player/i.test(r[0] ?? "")) && inDetails)); i = t.end - 1; continue; }
    const bold = /^\*\*([^*]+?)\*\*\s*(?:[—–:-]\s*)?(.*)$/.exec(tl);
    if (bold && PRIMARY_LABEL.test(bold[1].trim())) { const p = parsePrimary(tl); e.primary = p.primary; e.verdictText = p.verdictText; e.verdict = verdictOf(p.verdictText); e.explanation = p.explanation; inSources = false; continue; }
    if (bold && WINNER_LABEL.test(bold[1].trim())) { const m = new RegExp(`^(.+?)\\s+${NUM}`).exec(plain(bold[2])); e.winner = { name: m ? m[1] : plain(bold[2]).split(/[.,]/)[0], probability: m ? p100(m[2]) : undefined, text: plain(bold[2]) }; continue; }
    if (bold && SOURCES_LABEL.test(bold[1].trim())) { inSources = true; continue; }
    if (/^#{3,}\s/.test(tl)) { inSources = SOURCES_LABEL.test(tl.replace(/^#+\s*/, "")); continue; }
    if (/^[-*]\s+/.test(tl)) {
      const item = tl.replace(/^[-*]\s+/, "");
      const links = linksOf(item);
      if (inSources || (links.length && plain(item).length < links.map((x) => x.label).join(" ").length + 40)) { e.sources.push(...links); continue; }
      e.findings.push(plain(item));
      continue;
    }
    if (bold && bold[2]) { e.notes.push({ label: bold[1].replace(/[.:]\s*$/, ""), text: plain(bold[2]) }); continue; }
    if (tl && !sched?.includes(tl) && !/^<\/?summary/i.test(tl) && !/^#\s/.test(tl)) {
      const links = linksOf(tl);
      if (links.length && plain(tl).replace(/\([^)]*\)/g, "").replace(/·/g, "").length <= links.map((x) => x.label).join("").length + 20) { links.forEach((x) => { if (!e.sources.some((s) => s.url === x.url)) e.sources.push(x); }); continue; }
      if (espnLine && tl === espnLine.trim()) continue;
      e.notes.push({ label: "", text: plain(tl) });
    }
  }
  const seen = new Set<string>(); e.sources = e.sources.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
  for (const s of [...e.findings, ...e.notes.filter((x) => !x.label || /context|news|injur|lineup|form|momentum|risk/i.test(x.label)).map((x) => x.text)].flatMap(sentences)) {
    if (TOPIC.injuries.test(s)) e.topics.injuries.push(s);
    if (TOPIC.momentum.test(s)) e.topics.momentum.push(s);
    if (TOPIC.risks.test(s)) e.topics.risks.push(s);
  }
  for (const x of e.notes) if (/risk|uncertain|risque|riesgo|risco|rischio|риск|リスク|风险|ความเสี่ยง|जोखिम/i.test(x.label)) e.topics.risks.push(x.text);
  return e;
}

const pickVerdict = (g: ReportGame): Verdict => (g.verdict === "insufficient-evidence" ? "insufficient" : g.verdict === "no-pick" || !g.pick ? "no-pick" : /lean/i.test(String(g.verdict)) ? "lean" : "pick");
const str = (x: unknown) => (x === undefined || x === null || x === "" ? undefined : String(x));
const asP = (v?: number) => (v === undefined || !Number.isFinite(v) ? undefined : v > 1 ? v / 100 : v);
const lineOf = (x: unknown) => { const n = typeof x === "number" ? x : typeof x === "string" ? Number(x) : NaN; return Number.isFinite(n) ? n : undefined; };
const blank = (n: number, label: string): DocEvent => ({ n, label, sides: splitSides(label), verdict: "unknown", findings: [], notes: [], prices: [], sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md: "" });
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

/**
 * Schema 3 (imd-picks.report/3): one report per event, every market with its outcomes. The primary forecast is the
 * Swarm's designated outcome: the best-value outcome of a "pick" market, then of a "lean" market, otherwise the most
 * likely outcome of the winner market. Its interval, confidence, price and verdict are the market's own.
 */
function fromV3(b: Bundle, mdDoc: ReportDoc): DocEvent[] {
  return b.reports.map((r, i) => {
    const label = r.event.name;
    const md = mdDoc.events.find((e) => sameEvent(e.label, label)) ?? (mdDoc.events.length === b.reports.length ? mdDoc.events[i] : undefined);
    const base = md ?? blank(i + 1, label);
    const designated = r.markets.find((m) => m.verdict === "pick") ?? r.markets.find((m) => m.verdict === "lean") ?? r.markets.find((m) => ["moneyline", "1x2", "winner"].includes(m.kind)) ?? r.markets[0];
    const oid = designated && (designated.verdict === "pick" || designated.verdict === "lean") ? designated.bestValue ?? designated.mostLikely : designated?.mostLikely;
    const o = designated?.outcomes.find((x) => x.id === oid);
    // One row per verified observation: the outcome's price plus any further comparable observations (prices[]).
    // A price is attached only when it is usable (finite decimal above 1, named book, parseable observation time).
    const prices: Price[] = r.markets.flatMap((m) => m.outcomes.flatMap((x) => {
      const obs = [x.price, ...(((x as { prices?: unknown }).prices as typeof x.price[] | undefined) ?? [])].filter((q, k, a) => q && usablePrice(q) && a.findIndex((y) => y && y.book === q.book && y.decimal === q.decimal && y.observedAt === q.observedAt) === k);
      const row = (pr?: typeof x.price): Price => ({ market: m.label, line: lineOf(m.line), outcome: x.label, key: `${m.id}/${x.id}`, probability: x.p, range: x.interval, book: pr?.book, decimal: pr?.decimal, at: pr?.observedAt,
        implied: pr ? 1 / pr.decimal : undefined, ev: pr ? x.p * pr.decimal - 1 : undefined, prop: /player|prop/i.test(m.kind) });
      return obs.length ? obs.map(row) : [row(undefined)];
    }));
    const winM = r.markets.find((m) => ["moneyline", "1x2", "winner"].includes(m.kind));
    const winO = winM?.outcomes.find((x) => x.id === winM.mostLikely);
    const verdict: Verdict = !designated ? "unknown" : designated.verdict === "probability-only" ? "no-pick" : designated.verdict;
    const others = r.markets.filter((m) => m !== designated && (m.supporting.length || m.opposing.length || m.risks.length));
    return {
      ...base, n: i + 1, label: base.label || label, sides: r.event.participants?.length === 2 ? r.event.participants.map((p) => p.name) : base.sides.length ? base.sides : splitSides(label),
      league: base.league ?? r.event.sport, start: base.start ?? r.event.start, espnId: base.espnId ?? r.event.id.split(":").pop(),
      primary: designated && o ? { selection: o.label, market: designated.label, line: lineOf(designated.line), key: `${designated.id}/${o.id}`, probability: o.p, range: o.interval, confidence: designated.confidence, kind: designated.kind, settlement: designated.settlement || undefined } : base.primary,
      verdict, verdictText: designated?.verdict === "probability-only" ? "Probability only" : base.verdictText,
      winner: winO ? { name: winO.label, probability: winO.p, text: base.winner?.text ?? "" } : base.winner,
      prices,
      sources: [...(r.sources ?? []).map((s) => ({ label: `${host(s.url)}${s.kind ? ` · ${s.kind}` : ""}`, url: s.url, at: s.fetchedAt })), ...base.sources].filter((s, k, a) => /^https?:/.test(s.url) && a.findIndex((x) => x.url === s.url) === k),
      notes: [...base.notes, ...others.map((m) => ({ label: m.label, text: [...m.supporting, ...m.opposing, ...m.risks].join(" ") })), ...(r.agents ?? []).filter((a) => a.participated && a.summary).map((a) => ({ label: a.role, text: a.summary! }))],
      topics: { ...base.topics, support: designated?.supporting.length ? designated.supporting : base.topics.support, against: designated?.opposing.length ? designated.opposing : base.topics.against,
        risks: [...new Set([...(designated?.risks ?? []), ...base.topics.risks])] },
    };
  });
}

/**
 * Builds the view from verified sources only. Schema 3 bundles are projected directly (fromV3); legacy structured
 * games (report.json, schema 2 flattened by the existing reader) give the numbers, and the matching Markdown section
 * adds the prose, prices, findings and sources it states. Markdown alone is read as written.
 */
export function buildDoc(md: string | undefined, games: ReportGame[] = [], opts: { v3?: Bundle; known?: Known[] } = {}): ReportDoc {
  const doc = md ? parseMarkdown(md, opts.known) : { intro: "", tail: "", events: [], structured: false } as ReportDoc;
  if (opts.v3?.reports?.length) return { ...doc, events: fromV3(opts.v3, doc), structured: true };
  if (!games.length) return doc;
  const events = games.map((g, i): DocEvent => {
    const m = doc.events.find((e) => (g.espnId && e.espnId === g.espnId) || sameEvent(e.label, g.label ?? "")) ?? (doc.events.length === games.length ? doc.events[i] : undefined);
    const sel = g.pick?.selection;
    const base: DocEvent = m ?? blank(i + 1, g.label ?? `Event ${i + 1}`);
    const primary = m?.primary ?? (sel ? { selection: sel, market: g.pick?.market, line: lineOf(g.pick?.line), probability: asP(g.probability), confidence: confLevel(str(g.confidence)) } : g.likelyWinner ? { selection: g.likelyWinner, market: "Winner", probability: asP(g.winnerProbability), confidence: confLevel(str(g.confidence)) } : undefined);
    const prices = base.prices.length ? base.prices : (g.markets ?? []).map((x) => ({ market: x.market ?? "", line: lineOf((x as { line?: unknown }).line), outcome: x.selection ?? "", probability: asP(x.probability), book: x.sportsbook, decimal: typeof x.odds === "number" ? x.odds : numOf(String(x.odds ?? "")), implied: asP(x.bookmakerProbability), ev: x.value, prop: x.type === "player" }));
    const sources = base.sources.length ? base.sources : (g.sources ?? []).map((s) => (typeof s === "string" ? { label: s, url: s } : { label: s.title ?? s.url ?? "", url: s.url ?? "", at: s.accessedAt })).filter((s) => /^https?:/.test(s.url));
    return { ...base, n: i + 1, league: base.league ?? g.league, start: base.start ?? g.start, espnId: base.espnId ?? g.espnId, primary,
      verdict: base.verdict !== "unknown" ? base.verdict : pickVerdict(g), verdictText: base.verdictText,
      winner: base.winner ?? (g.likelyWinner ? { name: g.likelyWinner, probability: asP(g.winnerProbability), text: "" } : undefined),
      prices, sources,
      topics: { ...base.topics, support: base.topics.support.length ? base.topics.support : g.supporting ?? [], against: base.topics.against.length ? base.topics.against : g.opposing ?? [], risks: base.topics.risks.length ? base.topics.risks : [...(g.risks ?? []), ...(g.upsetRisk !== undefined && typeof g.upsetRisk === "string" ? [g.upsetRisk] : [])] } };
  });
  return { ...doc, events, structured: true };
}

/** American odds from a decimal price (a conversion of the stated price, not a new quote). */
export const american = (d?: number) => (d === undefined || d <= 1 ? undefined : d >= 2 ? `+${Math.round((d - 1) * 100)}` : `${Math.round(-100 / (d - 1))}`);
/** A decimal price at the precision it was delivered (1.336 stays 1.336), with at least two places. */
export const decText = (d?: number) => (d === undefined ? undefined : (String(d).split(".")[1] ?? "").length >= 2 ? String(d) : d.toFixed(2));
/** Market and selection compared as written: case, accents, spacing and punctuation aside ("Puck line" = "puck-line"). */
const mkey = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}.+-]+/gu, "");
/** Lines match only when both are stated and equal, or both absent; a missing line never matches a stated one. */
const sameLine = (a?: number, b?: number) => a === b;
/** A usable verified quote: finite decimal above 1, a named book and a parseable observation time. */
export const usablePrice = (q: { decimal?: number; book?: string; observedAt?: string }) =>
  typeof q.decimal === "number" && Number.isFinite(q.decimal) && q.decimal > 1 && !!q.book?.trim() && !!q.observedAt && !Number.isNaN(Date.parse(q.observedAt));
/**
 * The stated game-line price for the primary selection: the same market (with its line) and the same selection, or
 * the same structured market and outcome ids. A price from another market (regulation time, another total) never counts.
 */
export function primaryPrice(e: DocEvent): Price | undefined {
  const P = e.primary;
  if (!P) return undefined;
  // Props count when they are the exact same market and outcome (structured ids, or market + selection + line).
  const cands = e.prices.filter((p) => typeof p.decimal === "number" && p.decimal > 1);
  if (P.key) return cands.find((p) => p.key === P.key);
  if (!P.market) return undefined;
  return cands.find((p) => mkey(p.outcome) === mkey(P.selection) && mkey(p.market) === mkey(P.market!) && sameLine(p.line, P.line));
}
const isPrimaryRow = (e: DocEvent, p: Price) => !!e.primary && (p.key && e.primary.key ? p.key === e.primary.key : mkey(p.outcome) === mkey(e.primary.selection) && (!e.primary.market || mkey(p.market) === mkey(e.primary.market)));
/** Other outcomes the Swarm priced, most probable first, excluding the primary one. */
export const alternatives = (e: DocEvent) => e.prices.filter((p) => p.probability !== undefined && !isPrimaryRow(e, p)).sort((a, b) => (b.probability ?? 0) - (a.probability ?? 0));
