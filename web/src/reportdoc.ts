/**
 * V15.1 report reader. Turns a delivered Swarm report (report.md, with or without the structured report.json) into
 * the parts the visual report shows: one entry per event with its primary forecast, wagering verdict, verified prices,
 * findings and sources. Every value is copied from the report as written. Nothing is estimated, translated or filled
 * in here; a field the report does not state stays undefined and the view says it is not stated.
 * Sentences are only grouped by topic (injuries, momentum, risks) for navigation; the full section stays available.
 */
import type { ReportGame } from "./swarm";

export type Price = { market: string; outcome: string; probability?: number; range?: [number, number]; book?: string; decimal?: number; implied?: number; ev?: number; prop: boolean };
export type Link = { label: string; url: string; at?: string };
export type Verdict = "pick" | "lean" | "no-pick" | "insufficient" | "unknown";
export type DocEvent = {
  n: number; label: string; sides: string[]; league?: string; start?: string; espnId?: string;
  primary?: { selection: string; market?: string; probability?: number; range?: [number, number]; confidence?: string };
  verdict: Verdict; verdictText?: string; explanation?: string;
  winner?: { name: string; probability?: number; text: string };
  findings: string[]; notes: { label: string; text: string }[];
  prices: Price[]; sources: Link[];
  topics: { injuries: string[]; momentum: string[]; risks: string[]; support: string[]; against: string[] };
  /** The event's whole section as delivered, for the "complete analysis" panel. */
  md: string;
};
export type ReportDoc = { title?: string; prepared?: string; intro: string; tail: string; events: DocEvent[]; disclaimer?: string; structured: boolean };

/** "74.7" → 0.747 without binary rounding noise (0.8270000000000001). */
const p100 = (s: string) => Math.round(Number(s) * 1e4) / 1e6;
const pctOf = (s?: string) => { const m = /(-?\d+(?:\.\d+)?)\s*%/.exec(s ?? ""); return m ? p100(m[1]) : undefined; };
const numOf = (s?: string) => { const m = /^\s*([+-]?\d+(?:\.\d+)?)\s*$/.exec(s ?? ""); return m ? Number(m[1]) : undefined; };
const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim().replace(/\*\*/g, ""));
const plain = (s: string) => s.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/`([^`]+)`/g, "$1").trim();
export const sentences = (s: string) => plain(s).split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/).map((x) => x.trim()).filter(Boolean);
export const splitSides = (label: string) => label.split(/\s+(?:vs\.?|v\.?|at|@)\s+/i).map((x) => x.trim()).filter(Boolean);

/** "Boston Bruins (Moneyline), **74.7%** (65.4%–82.7%), medium confidence. **No pick.** text…" */
export function parsePrimary(p: string) {
  const body = p.replace(/^\*\*[^*]+\*\*\s*[—–:-]\s*/, "");
  const head = /^(.+?)\s*\(([^)]+)\),\s*\*{0,2}(\d+(?:\.\d+)?)%\*{0,2}(?:\s*\((\d+(?:\.\d+)?)%\s*[–-]\s*(\d+(?:\.\d+)?)%\))?(?:,\s*([a-z-]+(?: [a-z-]+)?) confidence)?\.?/i.exec(body);
  const verdictM = /\*\*([^*]{2,40}?)\.?\*\*/.exec(body.slice(head ? head[0].length : 0));
  const rest = body.slice(head ? head[0].length : 0).replace(verdictM ? verdictM[0] : "", "").trim();
  return {
    primary: head ? { selection: head[1].replace(/\*\*/g, "").trim(), market: head[2], probability: p100(head[3]), range: head[4] ? [p100(head[4]), p100(head[5])] as [number, number] : undefined, confidence: head[6]?.toLowerCase() } : undefined,
    verdictText: verdictM?.[1].trim(), explanation: plain(rest) || undefined,
  };
}
export function verdictOf(s?: string): Verdict {
  const v = (s ?? "").toLowerCase();
  if (!v) return "unknown";
  if (/insufficient/.test(v)) return "insufficient";
  if (/no[ -]?(pick|bet|wager)|pass|avoid/.test(v)) return "no-pick";
  if (/lean/.test(v)) return "lean";
  if (/^(pick|bet|yes|play|back)/.test(v) || /recommend/.test(v)) return "pick";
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
  const cm = c(/^market/), co = c(/outcome|selection|side/), cp = c(/model|swarm|probab|estimate/), cb = c(/book/), cd = c(/decimal|odds|price/), ci = c(/implied/), ce = c(/^ev|value|edge/);
  if (co < 0 || cp < 0) return [];
  return t.rows.map((r) => {
    const range = /\((\d+(?:\.\d+)?)%\s*[–-]\s*(\d+(?:\.\d+)?)%\)/.exec(r[cp] ?? "");
    const dash = (s?: string) => (!s || /^[—–-]$/.test(s) ? undefined : s);
    return { market: r[cm] ?? "", outcome: r[co] ?? "", probability: pctOf(r[cp]), range: range ? [p100(range[1]), p100(range[2])] as [number, number] : undefined,
      book: dash(r[cb]), decimal: numOf(dash(r[cd])), implied: pctOf(dash(r[ci])), ev: pctOf(dash(r[ce])), prop };
  }).filter((p) => p.outcome);
}
const linkRe = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)(?:\s*\(([^)]+)\))?/g;
const linksOf = (s: string): Link[] => [...s.matchAll(linkRe)].map((m) => ({ label: m[1], url: m[2], at: m[3] }));

const TOPIC = {
  injuries: /injur|\bout\b|\bIR\b|questionable|doubtful|lineup|line-up|starting|will start|starter|goalie|returning|suspend|absence|missing|scratch|news|reported|confirmed|playing XI|team news/i,
  momentum: /won \d|lost \d|straight|streak|last (played|\d)|previous|recent|form|dropped|beat|beating|head-to-head|h2h|meeting|series|in this building|\d+\s*[–-]\s*\d+\s*[–-]\s*\d+/i,
  risks: /risk|uncertain|sensitiv|limit|small sample|caution|volatil|could|weaker|unverified|not verified|noise|noisy|stale/i,
};

/** Splits report.md into the intro, one section per event ("## 1. A at B") and the tail after the last event. */
export function parseMarkdown(md: string): ReportDoc {
  const text = md.replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  const title = /^#\s+(.+)$/m.exec(text)?.[1]?.trim();
  const prepared = /Prepared\s+([0-9T:\-]+Z?)/.exec(text)?.[1];
  const starts: number[] = [];
  lines.forEach((l, i) => { if (/^##\s+\d+[.)]\s+\S/.test(l)) starts.push(i); });
  // A trailing "###" heading that is not inside an event section belongs to the tail (schedules used, disclaimers).
  const events: DocEvent[] = starts.map((s, k) => {
    let end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    if (k + 1 === starts.length) {
      // After the last event: an unnumbered "##" heading, or a "###" heading after the event's source list, starts the tail.
      const src = lines.findIndex((l, j) => j > s && /^\*\*Sources?\b/i.test(l.trim()));
      for (let j = s + 1; j < end; j++) if (/^##\s+(?!\d)/.test(lines[j]) || (src > 0 && j > src && /^###\s/.test(lines[j]))) { end = j; break; }
    }
    return parseSection(lines.slice(s, end), k + 1);
  });
  const lastEnd = (() => { if (!starts.length) return lines.length; const ev = events[events.length - 1]; return starts[starts.length - 1] + ev.md.split("\n").length; })();
  const tailLines = lines.slice(lastEnd);
  const disclaimer = [...tailLines].reverse().find((l) => l.trim() && !/^[-|#<]/.test(l.trim()));
  const firstTable = lines.findIndex((l) => /^\s*\|/.test(l));
  const introFrom = firstTable >= 0 && firstTable < (starts[0] ?? lines.length) ? tableAt(lines, firstTable).end : 1;
  const intro = lines.slice(introFrom, starts[0] ?? lines.length).join("\n").trim();
  // Overview table: supplies a verdict or a probability when an event section does not state one.
  if (firstTable >= 0 && firstTable < (starts[0] ?? lines.length)) {
    const t = tableAt(lines, firstTable), c = (re: RegExp) => t.head.findIndex((x) => re.test(x));
    const ce = c(/event|match|game|bout|fixture/), cv = c(/verdict/), cf = c(/forecast|pick|selection/), cp = c(/probab|estimate/), cc = c(/confidence/);
    t.rows.forEach((r, i) => {
      const e = events.find((x) => x.label.toLowerCase() === (r[ce] ?? "").toLowerCase()) ?? events[i];
      if (!e) return;
      if (e.verdict === "unknown" && cv >= 0) { e.verdictText = r[cv]; e.verdict = verdictOf(r[cv]); }
      if (!e.primary && cf >= 0 && r[cf] && !/^[—–-]$/.test(r[cf])) { const m = /^(.+?)\s*\(([^)]+)\)$/.exec(r[cf]); e.primary = { selection: m ? m[1] : r[cf], market: m?.[2], probability: pctOf(r[cp]), confidence: cc >= 0 ? r[cc]?.toLowerCase() : undefined }; }
    });
  }
  return { title, prepared, intro, tail: tailLines.join("\n").trim(), events, disclaimer: disclaimer?.trim(), structured: false };
}

function parseSection(sec: string[], n: number): DocEvent {
  const md = sec.join("\n");
  const label = sec[0].replace(/^##\s+\d+[.)]\s+/, "").trim();
  const sched = sec.find((l) => /^(Scheduled|Starts|Kick-?off|First pitch|Puck drop)\b/i.test(l.trim()));
  const espnId = sched ? /ESPN\s+(?:id\s+)?(\d{5,})/i.exec(sched)?.[1] : undefined;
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
    if (bold && /^primary (forecast|prediction)/i.test(bold[1])) { const p = parsePrimary(tl); e.primary = p.primary; e.verdictText = p.verdictText; e.verdict = verdictOf(p.verdictText); e.explanation = p.explanation; inSources = false; continue; }
    if (bold && /^(outright|likely|most probable) winner/i.test(bold[1])) { const m = /^(.+?)\s+(\d+(?:\.\d+)?)%/.exec(plain(bold[2])); e.winner = { name: m ? m[1] : plain(bold[2]).split(/[.,]/)[0], probability: m ? p100(m[2]) : undefined, text: plain(bold[2]) }; continue; }
    if (bold && /^sources?/i.test(bold[1])) { inSources = true; continue; }
    if (/^#{3,}\s/.test(tl)) { inSources = /source/i.test(tl); continue; }
    if (/^[-*]\s+/.test(tl)) {
      const item = tl.replace(/^[-*]\s+/, "");
      const links = linksOf(item);
      if (inSources || (links.length && plain(item).length < links.map((x) => x.label).join(" ").length + 40)) { e.sources.push(...links); continue; }
      e.findings.push(plain(item));
      continue;
    }
    if (bold && bold[2]) { e.notes.push({ label: bold[1].replace(/[.:]\s*$/, ""), text: plain(bold[2]) }); continue; }
    if (tl && !sched?.includes(tl) && !/^<\/?summary/i.test(tl)) {
      const links = linksOf(tl);
      if (links.length && plain(tl).replace(/\([^)]*\)/g, "").replace(/·/g, "").length <= links.map((x) => x.label).join("").length + 20) { links.forEach((x) => { if (!e.sources.some((s) => s.url === x.url)) e.sources.push(x); }); continue; }
      e.notes.push({ label: "", text: plain(tl) });
    }
  }
  const seen = new Set<string>(); e.sources = e.sources.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
  for (const s of [...e.findings, ...e.notes.filter((x) => !x.label || /context|news|injur|lineup|form|momentum|risk/i.test(x.label)).map((x) => x.text)].flatMap(sentences)) {
    if (TOPIC.injuries.test(s)) e.topics.injuries.push(s);
    if (TOPIC.momentum.test(s)) e.topics.momentum.push(s);
    if (TOPIC.risks.test(s)) e.topics.risks.push(s);
  }
  for (const x of e.notes) if (/risk|uncertain/i.test(x.label)) e.topics.risks.push(x.text);
  return e;
}

const pickVerdict = (g: ReportGame): Verdict => (g.verdict === "insufficient-evidence" ? "insufficient" : g.verdict === "no-pick" || !g.pick ? "no-pick" : /lean/i.test(String(g.verdict)) ? "lean" : "pick");
const str = (x: unknown) => (x === undefined || x === null || x === "" ? undefined : String(x));
const asP = (v?: number) => (v === undefined || !Number.isFinite(v) ? undefined : v > 1 ? v / 100 : v);

/**
 * Builds the view from both sources. Structured games (report.json, schema 2/3 flattened by the existing reader)
 * give the numbers; the matching Markdown section adds the prose, prices, findings and sources it states.
 */
export function buildDoc(md: string | undefined, games: ReportGame[] = []): ReportDoc {
  const doc = md ? parseMarkdown(md) : { intro: "", tail: "", events: [], structured: false } as ReportDoc;
  if (!games.length) return doc;
  const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const events = games.map((g, i): DocEvent => {
    const m = doc.events.find((e) => (g.espnId && e.espnId === g.espnId) || norm(e.label) === norm(g.label ?? "")) ?? (doc.events.length === games.length ? doc.events[i] : undefined);
    const sel = g.pick?.selection;
    const base: DocEvent = m ?? { n: i + 1, label: g.label ?? `Event ${i + 1}`, sides: splitSides(g.label ?? ""), verdict: "unknown", findings: [], notes: [], prices: [], sources: [], topics: { injuries: [], momentum: [], risks: [], support: [], against: [] }, md: "" };
    const primary = m?.primary ?? (sel ? { selection: sel, market: g.pick?.market, probability: asP(g.probability), confidence: str(g.confidence) } : g.likelyWinner ? { selection: g.likelyWinner, market: "Winner", probability: asP(g.winnerProbability), confidence: str(g.confidence) } : undefined);
    const prices = base.prices.length ? base.prices : (g.markets ?? []).map((x) => ({ market: x.market ?? "", outcome: x.selection ?? "", probability: asP(x.probability), book: x.sportsbook, decimal: typeof x.odds === "number" ? x.odds : numOf(String(x.odds ?? "")), implied: asP(x.bookmakerProbability), ev: x.value, prop: x.type === "player" }));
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
/** The stated game-line price for the primary selection, when the report lists one. */
export function primaryPrice(e: DocEvent): Price | undefined {
  if (!e.primary) return undefined;
  const sel = e.primary.selection.toLowerCase(), mk = (e.primary.market ?? "").toLowerCase();
  const cands = e.prices.filter((p) => !p.prop && p.outcome.toLowerCase() === sel && p.decimal);
  return cands.find((p) => !mk || p.market.toLowerCase().startsWith(mk.split(" ")[0])) ?? cands[0];
}
/** Other outcomes the Swarm priced, most probable first, excluding the primary one. */
export const alternatives = (e: DocEvent) => e.prices.filter((p) => p.probability !== undefined && p !== primaryPrice(e) && !(e.primary && p.outcome === e.primary.selection && !p.prop)).sort((a, b) => (b.probability ?? 0) - (a.probability ?? 0));
