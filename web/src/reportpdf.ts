/**
 * V15.1 branded PDF download. Draws the visual report (match cards, primary forecast, probability bar, verified price,
 * verdict, explanation, every price table, findings and sources) onto A4 canvas pages, encodes each page as JPEG and
 * writes a PDF file (application/pdf) with clickable source links. No library, no server: the file is made in the
 * browser from the same verified report the page shows. Text is drawn with the page's fonts, so every script renders.
 */
import { tr } from "./i18n";
import { pct, timeFmt } from "./games";
import { alternatives, american, decText, marketLabel, primaryPrice, type DocEvent, type Link, type Price, type ReportDoc } from "./reportdoc";
import { combine, condText, jointBounds, winningCondition } from "./conditions";
import { VERDICT, colorOf, evText, lineCell, marketText, specRest } from "./reportdash";
import { RULES, board, finalVerdict, pickLabel, type EventBet, type Risk, type Tier } from "./bestbet";

const W = 1190, H = 1684, M = 64, PW = 595.28, PH = 841.89, FOOT = 70;
const INK = "#0B1220", MUTED = "#4A5970", LINE = "#D5DEEA", NAVY = "#080E19", MINT = "#40E5AC";
const VC: Record<string, string> = { "v-pick": "#12B886", "v-lean": "#F59F00", "v-none": "#7A879B" };
const font = (w: number, px: number) => `${w} ${px}px Inter, "Noto Sans", "Noto Sans Devanagari", "Noto Sans JP", "Noto Sans SC", "Noto Sans Thai", system-ui, sans-serif`;
type LinkBox = { page: number; x: number; y: number; w: number; h: number; url: string };

class Pager {
  c = document.createElement("canvas"); x = this.c.getContext("2d")!; y = M; page = 0;
  jpegs: Uint8Array[] = []; links: LinkBox[] = [];
  constructor(private head: string, private foot: string) { this.c.width = W; this.c.height = H; this.fresh(); }
  private fresh() {
    const x = this.x; x.fillStyle = "#FFFFFF"; x.fillRect(0, 0, W, H);
    if (this.page > 0) { x.fillStyle = NAVY; x.fillRect(0, 0, W, 56); this.brand(M, 38, 24); x.fillStyle = "#C9D4E5"; x.font = font(400, 18); x.textAlign = "right"; x.fillText(clip(x, this.head, 700), W - M, 36); x.textAlign = "left"; this.y = 56 + 36; }
    else this.y = M;
  }
  brand(px: number, py: number, size: number) { const x = this.x; x.font = font(700, size); x.fillStyle = "#FFFFFF"; x.fillText("IMD", px, py); x.fillStyle = MINT; x.fillText("PICKS", px + x.measureText("IMD ").width, py); }
  private finish() {
    const x = this.x; x.strokeStyle = LINE; x.lineWidth = 1; x.beginPath(); x.moveTo(M, H - FOOT + 10); x.lineTo(W - M, H - FOOT + 10); x.stroke();
    x.fillStyle = MUTED; x.font = font(400, 16); x.fillText(clip(x, this.foot, W - 2 * M - 120), M, H - 30);
    x.textAlign = "right"; x.fillText(tr("Page {n}", { n: this.page + 1 }), W - M, H - 30); x.textAlign = "left";
    this.jpegs.push(dataBytes(this.c.toDataURL("image/jpeg", 0.86)));
  }
  next() { this.finish(); this.page++; this.fresh(); }
  need(h: number) { if (this.y + h > H - FOOT - 10) this.next(); }
  done() { this.finish(); return this.jpegs; }
  /** Wrapped text; returns the lines drawn. Words wider than the column (or scripts without spaces) break by character. */
  text(s: string, o: { size?: number; weight?: number; color?: string; x?: number; w?: number; lh?: number; gap?: number } = {}) {
    const size = o.size ?? 21, lh = o.lh ?? Math.round(size * 1.45), x0 = o.x ?? M, w = o.w ?? W - 2 * M - (x0 - M);
    this.x.font = font(o.weight ?? 400, size);
    for (const l of wrap(this.x, s, w)) { this.need(lh); this.x.font = font(o.weight ?? 400, size); this.x.fillStyle = o.color ?? INK; this.x.fillText(l, x0, this.y + size); this.y += lh; }
    this.y += o.gap ?? 6;
  }
  heading(s: string, color = INK) { this.need(60); this.y += 10; this.text(s, { size: 23, weight: 700, color, gap: 4 }); }
  bullets(list: string[], color: string) { for (const s of [...new Set(list)]) { this.need(30); this.x.fillStyle = color; this.x.beginPath(); this.x.arc(M + 6, this.y + 14, 4, 0, 7); this.x.fill(); this.text(s, { x: M + 22, size: 19, color: INK, gap: 4 }); } }
  /** Table with wrapped cells: each row is as tall as its tallest wrapped cell; the header repeats after a page break. */
  /** V18.2: `links.urls[k]` (optional) makes column `links.col` of row k a clickable PDF link annotation. */
  table(head: string[], rows: string[][], widths: number[], color: string, links?: { col: number; urls: (string | undefined)[] }) {
    const x = this.x, lh = 21, pad = 9, tw = W - 2 * M, sum = widths.reduce((a, b) => a + b, 0), cw = widths.map((v) => (v / sum) * tw);
    const cells = (r: string[], weight: number) => { x.font = font(weight, 16); return r.map((v, i) => wrap(x, v, cw[i] - 12)); };
    const hc = cells(head, 600), hh = Math.max(...hc.map((c) => c.length || 1)) * lh + pad;
    const drawHead = () => { x.fillStyle = color + "26"; x.fillRect(M, this.y, tw, hh); x.fillStyle = INK; x.font = font(600, 16); let cx = M + 8; hc.forEach((c, i) => { c.forEach((l, k) => x.fillText(l, cx, this.y + 17 + k * lh)); cx += cw[i]; }); this.y += hh; };
    const first = rows[0] ? Math.max(...cells(rows[0], 400).map((c) => c.length || 1)) * lh + pad : 0;
    this.need(hh + first); drawHead();
    rows.forEach((r, k) => {
      const rc = cells(r, 400), rh = Math.max(...rc.map((c) => c.length || 1)) * lh + pad;
      if (this.y + rh > H - FOOT - 10) { this.next(); drawHead(); }
      if (k % 2) { x.fillStyle = "#F3F6FA"; x.fillRect(M, this.y, tw, rh); }
      x.font = font(400, 16); let cx = M + 8;
      rc.forEach((c, i) => { const v = r[i]; x.fillStyle = /^\+/.test(v) && i === r.length - 1 ? "#0B8A5E" : /^[-−]/.test(v) && i === r.length - 1 ? "#C92A2A" : INK; c.forEach((l, q) => x.fillText(l, cx, this.y + 17 + q * lh)); cx += cw[i]; });
      const url = links?.urls[k];
      if (links && url) this.links.push({ page: this.page, x: M + cw.slice(0, links.col).reduce((a, b) => a + b, 0), y: this.y, w: cw[links.col], h: rh, url });
      this.y += rh;
    });
    this.y += 10;
  }
}
const dataBytes = (u: string) => { const b = atob(u.slice(u.indexOf(",") + 1)); const out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; };
function clip(x: CanvasRenderingContext2D, s: string, w: number) { if (x.measureText(s).width <= w) return s; let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (x.measureText(s.slice(0, m) + "…").width <= w) lo = m; else hi = m - 1; } return s.slice(0, lo) + "…"; }
function wrap(x: CanvasRenderingContext2D, s: string, w: number) {
  const out: string[] = [];
  for (const para of s.split("\n")) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      const tryL = line + word;
      if (x.measureText(tryL).width <= w) { line = tryL; continue; }
      if (line.trim()) out.push(line.trimEnd());
      line = word.trimStart();
      while (x.measureText(line).width > w) { let k = line.length; while (k > 1 && x.measureText(line.slice(0, k)).width > w) k--; out.push(line.slice(0, k)); line = line.slice(k); }
    }
    if (line.trim()) out.push(line.trimEnd());
  }
  return out;
}
const mlab = (p: Parameters<typeof marketLabel>[0]) => marketLabel(p, (m) => marketText(tr, m));
const priceRows = (list: Price[]) => list.map((p) => [`${mlab(p)}\n${specRest(tr, p)}`, p.outcome, p.probability !== undefined ? pct(p.probability, 1) : "–", p.book ? `${p.book}${p.at && !Number.isNaN(Date.parse(p.at)) ? `\n${new Date(p.at).toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}` : "–", decText(p.decimal) ?? "–", american(p.decimal) ?? "–", p.implied !== undefined ? pct(p.implied, 1) : "–", evText(p.ev)]);
const PRICE_HEAD = () => [tr("Market"), tr("Outcome"), tr("Swarm"), tr("Bookmaker"), tr("Decimal"), tr("American"), tr("Implied"), tr("Value")];

function eventBlock(pg: Pager, e: DocEvent, league?: string, startIso?: string, unc?: boolean, gaps?: string[], wide: Link[] = [], bet?: EventBet) {
  // V18.1: the verdict pill is the board's final decision (same as the web card); the Swarm's own words follow it.
  const x = pg.x, color = colorOf(league), v = VERDICT[finalVerdict(bet)], price = primaryPrice(e);
  pg.need(470);
  // Card header in the sport colour.
  const top = pg.y; x.fillStyle = color + "2E"; x.fillRect(M, top, W - 2 * M, 112); x.fillStyle = color; x.fillRect(M, top, 10, 112);
  x.beginPath(); x.arc(M + 52, top + 56, 24, 0, 7); x.fill(); x.fillStyle = NAVY; x.font = font(700, 22); x.textAlign = "center"; x.fillText(String(e.n), M + 52, top + 64); x.textAlign = "left";
  x.fillStyle = MUTED; x.font = font(600, 17); x.fillText(clip(x, [league, startIso ? (Number.isNaN(Date.parse(startIso)) ? startIso : timeFmt(startIso)) : ""].filter(Boolean).join(" · "), W - 2 * M - 120), M + 96, top + 38);
  x.fillStyle = INK; x.font = font(700, 30); x.fillText(clip(x, e.label, W - 2 * M - 120), M + 96, top + 80);
  pg.y = top + 112 + 22;
  pg.text(tr("Primary Swarm prediction"), { size: 18, color: MUTED, gap: 0 });
  if (e.primary) {
    const pTxt = e.primary.probability !== undefined ? pct(e.primary.probability, 1) : tr("Probability not stated");
    x.font = font(700, 44); const pw = x.measureText(pTxt).width;
    pg.need(60); x.fillStyle = INK; x.fillText(pTxt, W - M - pw, pg.y + 42);
    pg.text(`${e.primary.selection}${e.primary.market ? ` · ${mlab(e.primary)}` : ""}`, { size: 28, weight: 700, w: W - 2 * M - pw - 30, gap: 8 });
    if (e.primary.probability !== undefined) {
      pg.need(40); const bw = W - 2 * M, by = pg.y; x.fillStyle = "#E6ECF3"; x.fillRect(M, by, bw, 18);
      if (e.primary.range) { x.fillStyle = color + "55"; x.fillRect(M + bw * e.primary.range[0], by, bw * (e.primary.range[1] - e.primary.range[0]), 18); }
      x.fillStyle = color; x.fillRect(M, by + 4, bw * e.primary.probability, 10); pg.y += 30;
    }
    pg.text([e.primary.range ? tr("Range {a}–{b}", { a: pct(e.primary.range[0], 1), b: pct(e.primary.range[1], 1) }) : "", tr("Confidence: {c}", { c: e.primary.confidence ? tr(e.primary.confidence) : tr("not stated") }), e.primary.evidence ? tr("Evidence: {e}", { e: tr(e.primary.evidence) }) : "", unc ? tr("Uncalibrated estimate") : ""].filter(Boolean).join(" · "), { size: 18, color: MUTED });
    pg.text(`${tr("Market")}: ${marketText(tr, e.primary.market) ?? tr("not stated")} · ${tr("Selection")}: ${e.primary.selection} · ${tr("Line")}: ${lineCell(tr, e.primary)} · ${tr("Period")}: ${e.primary.period ?? tr("not stated")} · ${tr("Rule")}: ${e.primary.settlement ?? tr("not stated")}`, { size: 18, color: INK });
    // V16: the winning condition, in the same words as the web card.
    if (e.primary.settlement) pg.text(`${tr("How it wins")}: ${e.primary.settlement}`, { size: 18, color: INK }); else pg.text(`${tr("How it wins")}: ${condText(winningCondition(e.primary.market, e.primary.selection, { line: e.primary.line, sport: league, kind: e.primary.kind, settlement: e.primary.settlement }), tr)}`, { size: 18, color: INK });
  } else pg.text(tr("No primary prediction is stated for this event."), { color: MUTED });
  pg.text(price ? `${price.book ?? tr("Bookmaker")} ${decText(price.decimal)} (${american(price.decimal)}) · ${tr("Implied")} ${price.implied !== undefined ? pct(price.implied, 1) : "–"} · ${tr("Value")} ${evText(price.ev)}` : `${tr("Bookmaker odds unavailable")} · ${e.prices.some((p) => p.unavailable) ? tr("The report observed no price for this selection ({w}).", { w: e.prices.find((p) => p.unavailable)!.unavailable! }) : tr("No verified price for this selection in the report.")}`, { size: 20, weight: price ? 600 : 400, color: price ? INK : MUTED });
  // Verdict pill.
  pg.need(56); x.font = font(700, 20); const lab = tr(v.label) + (bet?.best ? ` · ${pickLabel(bet.best)}` : "") + (e.verdictText && finalVerdict(bet) !== (e.verdict === "pick" ? "pick" : "no-pick") ? ` · ${tr("Swarm's stated verdict")}: ${e.verdictText}` : ""); const lw = Math.min(W - 2 * M, x.measureText(lab).width + 32);
  x.fillStyle = VC[v.cls] + "33"; x.fillRect(M, pg.y, lw, 40); x.fillStyle = VC[v.cls]; x.fillRect(M, pg.y, 6, 40); x.fillStyle = INK; x.fillText(clip(x, lab, lw - 28), M + 18, pg.y + 27); pg.y += 52;
  // V18.2: the recommended quote's source, clickable, in the event detail too.
  if (bet?.best?.url) { const p0 = pg.page, y0 = pg.y; pg.text(`${tr("Odds source")}: ${bet.best.book} ${decText(bet.best.decimal)} · ${bet.best.url}`, { size: 17, color: "#1C64D8", gap: 8 }); if (pg.page === p0) pg.links.push({ page: p0, x: M, y: y0, w: W - 2 * M, h: pg.y - y0, url: bet.best.url }); }
  // V16.4 revision: text taken from the English report.json because the localized report had none is labelled in the
  // export too ("En anglais" in French), next to the text it covers. Picks, probabilities, lines and rules are unchanged.
  const en = (f: NonNullable<DocEvent["enFields"]>[number]) => !!e.enFields?.includes(f);
  const enTag = (f: NonNullable<DocEvent["enFields"]>[number]) => (en(f) ? ` (${tr("In English")})` : "");
  if (e.explanation) { pg.text(e.explanation, { size: 20, gap: en("explanation") ? 0 : 6 }); if (en("explanation")) pg.text(tr("In English: the report has no translation of this text"), { size: 16, weight: 600, color: "#B26A00" }); }
  else if (e.topics.support[0]) { pg.text(e.topics.support[0], { size: 20, gap: en("support") ? 0 : 6 }); if (en("support")) pg.text(tr("In English: the report has no translation of this text"), { size: 16, weight: 600, color: "#B26A00" }); }
  const alts = alternatives(e).slice(0, 8);
  if (alts.length) { pg.heading(tr("Alternative predictions")); pg.table([tr("Outcome"), tr("Market"), tr("Swarm")], alts.map((p) => [p.outcome, `${mlab(p)}\n${specRest(tr, p)}${p.book ? `\n${p.book}${p.at ? ` ${p.at}` : ""}` : ""}`, pct(p.probability, 1)]), [3, 3, 1], color); }
  const games = e.prices.filter((p) => !p.prop), props = e.prices.filter((p) => p.prop);
  if (games.length) { pg.heading(tr("Game markets")); pg.table(PRICE_HEAD(), priceRows(games), [2.2, 2.6, 1.1, 1.4, 1, 1, 1, 1], color); }
  if (props.length) { pg.heading(tr("Player markets ({n})", { n: props.length })); pg.table(PRICE_HEAD(), priceRows(props), [2.6, 1.6, 1.1, 1.3, 1, 1, 1, 1], color); }
  if (e.topics.support.length) { pg.heading(tr("Supporting evidence") + enTag("support"), "#0B8A5E"); pg.bullets(e.topics.support, "#12B886"); }
  if (e.topics.against.length) { pg.heading(tr("Evidence against") + enTag("against"), "#B26A00"); pg.bullets(e.topics.against, "#F59F00"); }
  if (e.findings.length) { pg.heading(tr("Key findings")); pg.bullets(e.findings, color); }
  if (e.topics.momentum.length) { pg.heading(tr("Momentum and previous meetings")); pg.bullets(e.topics.momentum, color); }
  if (e.topics.injuries.length) { pg.heading(tr("Lineups, injuries and news")); pg.bullets(e.topics.injuries, color); }
  if (e.topics.risks.length) { pg.heading(tr("Risks and uncertainty") + enTag("risks"), "#C92A2A"); pg.bullets(e.topics.risks, "#E03131"); }
  const notes = e.notes.filter((n) => n.label);
  if (notes.length) { pg.heading(tr("Complete Swarm analysis")); for (const n of notes) { pg.text(n.label, { size: 19, weight: 700, gap: 0 }); pg.text(n.text, { size: 19 }); } }
  if (gaps?.length) { pg.heading(tr("Research gaps stated by the Swarm"), "#B26A00"); pg.bullets(gaps, "#F59F00"); }
  if (e.sources.length || wide.length) {
    pg.heading(tr("Sources"));
    for (const s of [...e.sources, ...wide]) {
      pg.need(52); const y0 = pg.y, p0 = pg.page;
      pg.text(`${s.label}${s.at ? ` · ${s.at}` : ""}${s.scope === "report" ? ` · ${tr("Report-wide source")}` : ""}`, { size: 18, color: "#1C64D8", gap: 0 }); pg.text(s.url, { size: 15, color: MUTED, gap: 6 });
      if (pg.page === p0) pg.links.push({ page: p0, x: M, y: y0, w: W - 2 * M, h: pg.y - y0, url: s.url });
    }
  }
  pg.y += 24;
}

const enc = new TextEncoder();
const pdfText = (s: string) => { let h = "FEFF"; for (const ch of s) { const c = ch.codePointAt(0)!; if (c > 0xffff) { const v = c - 0x10000; h += ((0xd800 + (v >> 10)).toString(16) + (0xdc00 + (v & 0x3ff)).toString(16)).toUpperCase().padStart(8, "0"); } else h += c.toString(16).toUpperCase().padStart(4, "0"); } return `<${h}>`; };
const pdfUri = (u: string) => `(${u.replace(/[^\x20-\x7e]/g, (c) => encodeURIComponent(c)).replace(/([\\()])/g, "\\$1")})`;
/** A minimal PDF 1.4 file: one full-page JPEG per page plus URI link annotations. */
export function pdfFrom(jpegs: Uint8Array[], links: LinkBox[], title: string, w = W, h = H): Uint8Array {
  const parts: Uint8Array[] = [], offs: number[] = []; let len = 0;
  const push = (d: Uint8Array | string) => { const b = typeof d === "string" ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const obj = (n: number, ...body: (Uint8Array | string)[]) => { offs[n] = len; push(`${n} 0 obj\n`); body.forEach(push); push("\nendobj\n"); };
  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const n = jpegs.length, info = 3 + n * 3, sx = PW / w, sy = PH / h;
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  jpegs.forEach((j, i) => {
    const pn = 3 + i * 3, cn = pn + 1, im = pn + 2;
    const annots = links.filter((l) => l.page === i).map((l) => `<< /Type /Annot /Subtype /Link /Rect [${(l.x * sx).toFixed(2)} ${(PH - (l.y + l.h) * sy).toFixed(2)} ${((l.x + l.w) * sx).toFixed(2)} ${(PH - l.y * sy).toFixed(2)}] /Border [0 0 0] /A << /S /URI /URI ${pdfUri(l.url)} >> >>`).join(" ");
    obj(pn, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${cn} 0 R${annots ? ` /Annots [${annots}]` : ""} >>`);
    const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
    obj(cn, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(im, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.length} >>\nstream\n`, j, "\nendstream");
  });
  obj(info, `<< /Title ${pdfText(title)} /Producer (IMD PICKS) /Creator (IMD PICKS report) >>`);
  const xref = len;
  push(`xref\n0 ${info + 1}\n0000000000 65535 f \n${offs.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  push(`trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len); let k = 0; for (const p of parts) { out.set(p, k); k += p.length; } return out;
}

/** Builds the branded PDF of a verified report and saves it as a file. */
/**
 * V16.1.2: the canvas only draws with faces that are already loaded, and a glyph drawn as a box is permanent in the
 * page image. Every face whose unicode-range covers the text about to be drawn (interface labels in the reader's
 * language, dates and the delivered report text) is loaded first, at each weight the pages use.
 */
export async function loadPdfFonts(text: string) {
  const fs = typeof document !== "undefined" ? document.fonts : undefined;
  if (!fs?.load) return;
  const sample = [...new Set([...text])].join("");
  await Promise.all([400, 600, 700].map((w) => fs.load(font(w, 20), sample).catch(() => [])));
  await fs.ready;
}

export async function downloadReportPdf(doc: ReportDoc, o: { fileName: string; requestId: string; title: string; verify: string; leagues: (string | undefined)[]; starts: (string | undefined)[]; langNote?: string }) {
  await loadPdfFonts([JSON.stringify(doc), o.title, o.verify, o.langNote ?? "", ...o.starts.map((s) => (s && !Number.isNaN(Date.parse(s)) ? timeFmt(s) : "")),
    ...["Research, not advice. No result is guaranteed. 18+ only.", "In English", "In English: the report has no translation of this text", "Wager supported", "Lean only", "No wager", "Primary Swarm prediction", "Market", "Selection", "Line", "Period", "Rule", "How it wins", "Alternative predictions", "Game markets", "Sources", "Page {n} of {m}", "not stated", "No line", "Outcome", "Swarm", "Verdict", "Event", "Bookmaker", "Implied", "Value", "Confidence", "Why the Swarm chose this", "Risks and uncertainty", "Bookmaker odds unavailable", "Uncalibrated estimate", "Download PDF", "Best bets ranked", "Best bet", "Odds", "Expected value", "Risk", "HIGH PROBABILITY", "BEST VALUE", "NO BET", "Low risk", "Moderate risk", "High risk", "Important warnings", "Risk mix", "{b} of {n} events have a qualifying bet.", "{n} markets analysed"].map((k) => tr(k, { n: 1, m: 2 }))].join(" "));
  const title = doc.title ?? o.title;
  const pg = new Pager(title, `${tr("Research, not advice. No result is guaranteed. 18+ only.")} · ${o.requestId.slice(0, 14)}…`);
  const x = pg.x;
  // Cover band.
  x.fillStyle = NAVY; x.fillRect(0, 0, W, 300); x.fillStyle = MINT; x.fillRect(0, 296, W, 4);
  pg.brand(M, 96, 44);
  x.fillStyle = "#FFFFFF"; x.font = font(700, 40); wrap(x, title, W - 2 * M).slice(0, 2).forEach((l, i) => x.fillText(l, M, 168 + i * 50));
  x.fillStyle = "#C9D4E5"; x.font = font(400, 20);
  x.fillText(clip(x, [tr("{n} events", { n: doc.events.length }), doc.prepared ? tr("Prepared {d}", { d: Number.isNaN(Date.parse(doc.prepared)) ? doc.prepared : timeFmt(doc.prepared) }) : ""].filter(Boolean).join(" · "), W - 2 * M), M, 268);
  pg.y = 330;
  const bd = board(doc), betOf = (e: DocEvent) => bd.all.find((b) => b.e.n === e.n);
  const by = (k: string) => (k === "v-pick" ? bd.bets.length : bd.none);
  let cx = M;
  for (const [cls, label] of [["v-pick", "Wager supported"], ["v-none", "No wager"]] as const) {
    const s = `${by(cls)} ${tr(label)}`; x.font = font(700, 20); const w = x.measureText(s).width + 40;
    x.fillStyle = VC[cls] + "33"; x.fillRect(cx, pg.y, w, 42); x.fillStyle = VC[cls]; x.fillRect(cx, pg.y, 6, 42); x.fillStyle = INK; x.fillText(s, cx + 20, pg.y + 28); cx += w + 14;
  }
  pg.y += 62;
  pg.text(o.verify, { size: 17, color: MUTED, gap: 18 });
  // V16.1.2: the page's source-language notice travels with the export.
  if (o.langNote) pg.text(o.langNote, { size: 17, weight: 600, color: INK, gap: 18 });
  // Overview of every match on the cover.
  pg.table(["#", tr("Event"), tr("Primary Swarm prediction"), tr("Swarm"), tr("Verdict")], doc.events.map((e) => [String(e.n), e.label, e.primary ? `${e.primary.selection}${e.primary.market ? ` · ${mlab(e.primary)}` : ""}` : "–", e.primary?.probability !== undefined ? pct(e.primary.probability, 1) : "–", tr(VERDICT[finalVerdict(betOf(e))].label)]), [0.4, 3, 3.2, 1, 1.6], MINT);
  // V16: combined odds and supported bounds, same rules as the web overview.
  if (doc.events.length > 1) {
    const legs = doc.events.map((e) => { const p = primaryPrice(e); return { decimal: p?.decimal ?? null, book: p?.book ?? null, probability: e.primary?.probability ?? null }; });
    const c = combine(legs), j = jointBounds(legs.map((l) => l.probability));
    pg.text(`${tr("Approximate combined odds")}: ${c.decimal !== null ? `${c.decimal.toFixed(2)} (${c.american})` : "–"} · ${tr("Chance all forecasts win")}: ${j ? `${pct(j.lower, 1)}–${pct(j.upper, 1)}` : "–"}`, { size: 18, weight: 600, color: INK });
    pg.text([c.missing > 0 ? tr("{n} of {m} selections have no verified price, so the combined total is incomplete.", { n: c.missing, m: legs.length }) : "", c.crossBook ? tr("Cross-book product: theoretical, not an executable offer.") : "", j && j.independent !== null ? tr("If the events were independent (an assumption, not a forecast): {p}.", { p: pct(j.independent, 1) }) : "", tr("Probabilities are uncalibrated estimates unless the report cites a settled track record.")].filter(Boolean).join(" "), { size: 16, color: MUTED });
  }
  // V18: best bets ranked strongest first, HIGH PROBABILITY / BEST VALUE / NO BET, with the warnings (same rules as the page).
  bestBetsSection(pg, doc);
  doc.events.forEach((e, i) => { if (i === 0) pg.y += 10; eventBlock(pg, e, e.league ?? o.leagues[i], e.start ?? o.starts[i], doc.uncalibrated, doc.gaps, doc.sources, betOf(e)); });
  if (doc.disclaimer) pg.text(doc.disclaimer, { size: 16, color: MUTED });
  const bytes = pdfFrom(pg.done(), pg.links, title);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a"); a.href = url; a.download = o.fileName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return bytes.length;
}

const hostOf = (u: string) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return u; } };
/** V18.2: the ranked table rows and, per row, the recommended quote's source URL (a link annotation on the Odds cell). */
export function rankedRows(s: ReturnType<typeof board>) {
  const tierTr = (k: Tier) => tr(k === "high-probability" ? "HIGH PROBABILITY" : k === "best-value" ? "BEST VALUE" : "NO BET");
  const riskTr = (r: Risk) => tr(r === "low" ? "Low risk" : r === "moderate" ? "Moderate risk" : "High risk");
  return {
    head: ["#", tr("Event"), tr("Best bet"), tr("Odds"), tr("Swarm"), tr("Implied"), tr("Risk"), tr("Expected value")],
    rows: s.all.map((b) => { const c = b.best; return [b.rank ? String(b.rank) : "–", `${b.e.label} · ${tierTr(b.tier)}`, c ? `${pickLabel(c)}${c.confidence ? ` · ${tr("Confidence")} ${tr(c.confidence)}` : ""}${b.swarmPrimary ? `\n${tr("Swarm primary forecast (not the recommendation)")}: ${pickLabel(b.swarmPrimary)} ${sgn(b.swarmPrimary.ev)}` : ""}` : tr(b.reason, b.reasonVars), c ? `${decText(c.decimal)} ${c.book} · ${Number.isNaN(Date.parse(c.at)) ? c.at : timeFmt(c.at)}${c.url ? `\n${tr("Odds source")}: ${hostOf(c.url)}` : ""}` : "–", c ? pct(c.p, 1) : "–", c ? pct(c.implied, 1) : "–", c ? riskTr(c.risk) : "–", c ? sgn(c.ev) : "–"]; }),
    urls: s.all.map((b) => b.best?.url),
  };
}
const sgn = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
/** V18: the best-bet ranking, the overall summary and the warnings, drawn after the cover overview. */
function bestBetsSection(pg: Pager, doc: ReportDoc) {
  const s = board(doc);
  const tierTr = (k: Tier) => tr(k === "high-probability" ? "HIGH PROBABILITY" : k === "best-value" ? "BEST VALUE" : "NO BET");
  const riskTr = (r: Risk) => tr(r === "low" ? "Low risk" : r === "moderate" ? "Moderate risk" : "High risk");
  pg.heading(tr("Best bets ranked"), INK);
  if (s.purchased !== undefined && s.delivered !== undefined && s.delivered < s.purchased) pg.text(tr("Partial report: {d} of {p} purchased events have a delivered analysis; the rest are listed as NO BET.", { d: s.delivered, p: s.purchased }), { size: 17, weight: 600, color: INK });
  pg.text(`${tr("{b} of {n} events have a qualifying bet.", { b: s.bets.length, n: s.all.length })} ${tr("{n} markets analysed", { n: s.marketsAnalysed })} · ${tierTr("high-probability")} ${s.high} · ${tierTr("best-value")} ${s.value} · ${tierTr("no-bet")} ${s.none}`, { size: 17, color: MUTED });
  const r = rankedRows(s);
  pg.table(r.head, r.rows, [0.4, 2.4, 2.8, 1.7, 0.9, 0.9, 1.1, 1.1], MINT, { col: 3, urls: r.urls });
  // V18.2: each ranked quote's source in full, clickable, identified as the odds source.
  for (const b of s.bets.filter((x) => x.best?.url)) { pg.need(50); const p0 = pg.page, y0 = pg.y; pg.text(`${tr("Odds source")} #${b.rank} · ${b.e.label} · ${b.best!.book}: ${b.best!.url}`, { size: 16, color: "#1C64D8", gap: 4 }); if (pg.page === p0) pg.links.push({ page: p0, x: M, y: y0, w: W - 2 * M, h: pg.y - y0, url: b.best!.url! }); }
  if (s.all.length > 1) pg.text(`${tr("Average estimated probability of the bets")}: ${s.averageP !== null ? pct(s.averageP, 1) : "–"} · ${tr("Average expected value of the bets")}: ${s.averageEv !== null ? sgn(s.averageEv) : "–"} · ${tr("Risk mix")}: ${(["low", "moderate", "high"] as const).map((r) => `${riskTr(r)} ${s.riskMix[r]}`).join(" · ")}`, { size: 17, weight: 600 });
  pg.heading(tr("Important warnings"), INK);
  pg.bullets([
    tr("Probabilities are the Swarm's estimates, not certainties. No pick is guaranteed and losses are possible."),
    tr("Odds are recorded snapshots from the report. Check the live price before betting: expected value changes with the price."),
    ...(s.bets.length > 1 ? [tr("Selections on the same day or league can be correlated; combining them raises risk.")] : []),
    tr("Bet only what you can afford to lose. 18+ only."),
  ], "#F59F00");
  pg.text(tr("Rules: HIGH PROBABILITY needs at least {hp} and EV of {he} or more; BEST VALUE needs EV of {ve} or more and at least {vp}; high risk is never a bet. The site recomputes implied probability and EV from the Swarm's figures; it does not make its own predictions.", { hp: pct(RULES.highProbability), he: sgn(RULES.highProbabilityMinEv).replace(".0", ""), ve: sgn(RULES.valueMinEv).replace(".0", ""), vp: pct(RULES.valueMinProbability) }), { size: 16, color: MUTED, gap: 14 });
}
