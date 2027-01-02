/**
 * V15.1 branded PDF download. Draws the visual report (match cards, primary forecast, probability bar, verified price,
 * verdict, explanation, every price table, findings and sources) onto A4 canvas pages, encodes each page as JPEG and
 * writes a PDF file (application/pdf) with clickable source links. No library, no server: the file is made in the
 * browser from the same verified report the page shows. Text is drawn with the page's fonts, so every script renders.
 */
import { getLang, tr } from "./i18n";
import { rankingLabels, winRanking } from "./forecastRanking";
import { forecastCards } from "./forecastCards";
import { originalResearchText, reportReadiness, REPORT_READINESS_KEYS } from "./reportReadiness";
import { pct, timeFmt } from "./games";
import { alternatives, american, customerNote, decText, marketLabel, methodText, analysisBlocks, type DocEvent, type Link, type ReportDoc } from "./reportdoc";
import { condText, jointBounds, winningCondition } from "./conditions";
import { colorOf, eventMeta, evText, lineCell, marketText, specRest, sportOf } from "./reportdash";
import { V38_KEYS } from "./i18n-ui/v38";
import { CANON_RULE, evText as pickEv, RANK_RULE, HISTORICAL_NOTE, primaryQuote, displayPrices, utcText, isStamp, calcText, confNote, confText, label as pickText, oddsText, pctText, pickPct, rankTitle, forecastStatus, forecastTitle, settlementText, reasonText, reportPicks, riskText, riskWord, valueText, type Conf, type EventPicks, type PicksSummary, type TopPick } from "./toppicks";
import type { Risk } from "./bestbet";
import { V32_KEYS } from "./i18n-ui/v32";
import { V33_KEYS } from "./i18n-ui/v33";
import { V36_KEYS } from "./i18n-ui/v36";
import { V37_KEYS } from "./i18n-ui/v37";
import { verdictOf, type FinalVerdict } from "./verdict";

const W = 1190, H = 1684, M = 64, PW = 595.28, PH = 841.89, FOOT = 70;
/**
 * V20: the PDF uses the online report's premium dark navy palette (blue, cyan and green accents) so the file matches
 * the page. Text colours are light on navy; every pair keeps the contrast the web tokens use (see DESIGN.md).
 */
const PAGE = "#060B14", INK = "#F6FAFF", MUTED = "#B8C8DC", LINE = "#344761", NAVY = "#0F1A2B", MINT = "#40E5AC";
const BLUE = "#6CB4FF", CYAN = "#8FD3FF", CARD = "#0F1A2B", STRIPE = "#182740", TRACK = "#344761", LINK = "#8FD3FF", NEG = "#FF8A8A", AMBER = "#F2C14E", BEST_GOLD = "#F5B83D";
/** V19: confidence and risk colours (the web badges use the same hues). */
const CC: Record<Conf, string> = { HIGH: "#12B886", MODERATE: "#F59F00", LOW: "#E8590C" };
const RC: Record<Risk, string> = { low: "#0B8A5E", moderate: "#B26A00", high: "#C92A2A" };
const font = (w: number, px: number) => `${w} ${px}px Inter, "Noto Sans", "Noto Sans Devanagari", "Noto Sans JP", "Noto Sans SC", "Noto Sans Thai", system-ui, sans-serif`;
type LinkBox = { page: number; x: number; y: number; w: number; h: number; url: string };
/** V20.1: one drawn text run (canvas pixels, left edge and baseline), written as real PDF text over the page image. */
type TextRun = { page: number; s: string; x: number; y: number; px: number; w: number };
/**
 * V19.5: the web addresses printed in a wrapped text, located line by line, so each printed destination (including one
 * that wraps onto the next line, in a paragraph or a table cell) becomes a clickable PDF link where it is drawn.
 */
const URL_RE = /https?:\/\/[^\s<>()[\]]+[^\s<>()[\].,;:!?'"]/g;
type Seg = { line: number; from: number; to: number; url: string };
function urlSegs(full: string, lines: string[]): Seg[] {
  const urls = [...full.matchAll(URL_RE)].map((m) => m[0]), out: Seg[] = [];
  let open: { url: string; rest: string } | undefined;
  lines.forEach((l, k) => {
    let pos = 0;
    if (open) {
      let n = 0; while (n < l.length && n < open.rest.length && l[n] === open.rest[n]) n++;
      if (n) { out.push({ line: k, from: 0, to: n, url: open.url }); open.rest = open.rest.slice(n); pos = n; }
      if (!n || !open.rest) open = undefined;
    }
    for (const m of l.slice(pos).matchAll(/https?:\/\/\S*/g)) {
      const at = pos + m.index!, tok = m[0], url = urls.find((u) => u.startsWith(tok) || tok.startsWith(u));
      if (!url) continue;
      const len = Math.min(tok.length, url.length);
      out.push({ line: k, from: at, to: at + len, url });
      if (url.length > tok.length && at + tok.length === l.length) open = { url, rest: url.slice(tok.length) };
    }
  });
  return out;
}

/**
 * V20 (PDF error root cause): every PDF used to allocate a new 1190 × 1684 canvas and never release it. iOS Safari
 * caps total canvas memory per tab, so after a few exports getContext("2d") returned null and the next export failed
 * with a TypeError. One canvas is now reused, shrunk to 1 × 1 when a file is finished, and a null context is reported.
 */
let shared: HTMLCanvasElement | undefined;
const pdfCanvas = () => (shared ??= document.createElement("canvas"));
function ctx2d(c: HTMLCanvasElement) { c.width = W; c.height = H; const x = c.getContext("2d"); if (!x) throw new Error("canvas unavailable (browser memory limit)"); return x; }
class Pager {
  c = pdfCanvas(); x = ctx2d(this.c); y = M; page = 0;
  jpegs: Uint8Array[] = []; links: LinkBox[] = []; runs: TextRun[] = [];
  /** V19.1: drawn at the top of a continuation page (a pick card that runs over repeats its labels and tint). */
  cont?: () => void;
  constructor(private head: string, private foot: string) {
    this.c.width = W; this.c.height = H;
    // V20.1: every string drawn on a page is also recorded, so the file carries selectable, searchable text in drawing
    // (reading) order. The canvas is shared, so the original fillText is kept once and wrapped per export.
    const x = this.x as CanvasRenderingContext2D & { imdFill?: CanvasRenderingContext2D["fillText"] }, orig = (x.imdFill ??= x.fillText);
    x.fillText = (s: string, px: number, py: number, mw?: number) => {
      if (mw === undefined) orig.call(x, s, px, py); else orig.call(x, s, px, py, mw);
      const w = x.measureText(s).width, left = x.textAlign === "right" || x.textAlign === "end" ? px - w : x.textAlign === "center" ? px - w / 2 : px;
      if (s.trim()) this.runs.push({ page: this.page, s, x: left, y: py, px: Number(/(\d+(?:\.\d+)?)px/.exec(x.font)?.[1] ?? 20), w });
    };
    this.fresh();
  }
  private fresh() {
    const x = this.x; x.fillStyle = PAGE; x.fillRect(0, 0, W, H);
    if (this.page > 0) { x.fillStyle = NAVY; x.fillRect(0, 0, W, 56); x.fillStyle = CYAN; x.fillRect(0, 56, W, 2); this.brand(M, 38, 24); x.fillStyle = "#C9D4E5"; x.font = font(400, 18); x.textAlign = "right"; x.fillText(clip(x, this.head, 700), W - M, 36); x.textAlign = "left"; this.y = 56 + 36; }
    else this.y = M;
  }
  brand(px: number, py: number, size: number) { const x = this.x; x.font = font(700, size); x.fillStyle = "#FFFFFF"; x.fillText("IMD", px, py); x.fillStyle = MINT; x.fillText("PICKS", px + x.measureText("IMD ").width, py); }
  private finish() {
    const x = this.x; x.strokeStyle = LINE; x.lineWidth = 1; x.beginPath(); x.moveTo(M, H - FOOT + 10); x.lineTo(W - M, H - FOOT + 10); x.stroke();
    x.fillStyle = MUTED; x.font = font(400, 16); x.fillText(clip(x, this.foot, W - 2 * M - 120), M, H - 30);
    x.textAlign = "right"; x.fillText(tr("Page {n}", { n: this.page + 1 }), W - M, H - 30); x.textAlign = "left";
    this.jpegs.push(dataBytes(this.c.toDataURL("image/jpeg", 0.86)));
  }
  next() { this.finish(); this.page++; this.fresh(); this.cont?.(); }
  need(h: number) { if (this.y + h > H - FOOT - 10) this.next(); }
  /** V20: the canvas backing store is released as soon as the last page is encoded (iOS caps total canvas memory). */
  done() { this.finish(); this.c.width = 1; this.c.height = 1; return this.jpegs; }
  /** Wrapped text; returns the lines drawn. Words wider than the column (or scripts without spaces) break by character. */
  text(s: string, o: { size?: number; weight?: number; color?: string; x?: number; w?: number; lh?: number; gap?: number } = {}) {
    const size = o.size ?? 21, lh = o.lh ?? Math.round(size * 1.45), x0 = o.x ?? M, w = o.w ?? W - 2 * M - (x0 - M);
    this.x.font = font(o.weight ?? 400, size);
    const lines = wrap(this.x, s, w), segs = urlSegs(s, lines);
    lines.forEach((l, k) => { this.need(lh); this.x.font = font(o.weight ?? 400, size); this.x.fillStyle = o.color ?? INK; this.x.fillText(l, x0, this.y + size); this.linkSegs(segs, k, l, x0, this.y, lh, size + 3); this.y += lh; });
    this.y += o.gap ?? 6;
  }
  /** V19.5: underlines each printed address on line k and adds its PDF link annotation over the drawn text. */
  linkSegs(segs: Seg[], k: number, l: string, x0: number, top: number, h: number, base: number) {
    for (const g of segs) if (g.line === k) {
      const gx = x0 + this.x.measureText(l.slice(0, g.from)).width, gw = this.x.measureText(l.slice(g.from, g.to)).width;
      this.x.fillRect(gx, top + base, gw, 1.5);
      this.links.push({ page: this.page, x: gx, y: top, w: gw, h, url: g.url });
    }
  }
  /** V19.4: heading text is always INK on white (contrast); the sport or semantic colour is a marker bar beside it. */
  heading(s: string, color = INK) { this.need(60); this.y += 10; this.marked(s, 23, color, 4); }
  marked(s: string, size: number, color: string, gap: number) {
    const x0 = this.y; const p0 = this.page;
    this.text(s, { size, weight: 700, color: INK, x: M + 16, gap });
    if (color !== INK && this.page === p0) { this.x.fillStyle = color; this.x.fillRect(M, x0 + 2, 6, Math.max(size, this.y - x0 - gap - 4)); }
  }
  /** `all` keeps repeated items (a delivered list is drawn exactly as written); topic lists are de-duplicated. */
  bullets(list: string[], color: string, all = false) { for (const s of all ? list : [...new Set(list)]) { this.need(30); this.x.fillStyle = color; this.x.beginPath(); this.x.arc(M + 6, this.y + 14, 4, 0, 7); this.x.fill(); this.text(s, { x: M + 22, size: 19, color: INK, gap: 4 }); } }
  /** Table with wrapped cells: each row is as tall as its tallest wrapped cell; the header repeats after a page break. */
  /** V18.2: `links.urls[k]` (optional) makes column `links.col` of row k a clickable PDF link annotation. */
  table(head: string[], rows: string[][], widths: number[], color: string, links?: { col: number; urls: (string | undefined)[] }) {
    const x = this.x, lh = 21, pad = 9, tw = W - 2 * M, sum = widths.reduce((a, b) => a + b, 0), cw = widths.map((v) => (v / sum) * tw);
    const cells = (r: string[], weight: number) => { x.font = font(weight, 16); return r.map((v, i) => wrap(x, v, cw[i] - 12)); };
    const hc = cells(head, 600), hh = Math.max(...hc.map((c) => c.length || 1)) * lh + pad;
    const drawHead = () => { x.fillStyle = CARD; x.fillRect(M, this.y, tw, hh); x.fillStyle = color + "40"; x.fillRect(M, this.y, tw, hh); x.fillStyle = color; x.fillRect(M, this.y + hh - 2, tw, 2); x.fillStyle = INK; x.font = font(600, 16); let cx = M + 8; hc.forEach((c, i) => { c.forEach((l, k) => x.fillText(l, cx, this.y + 17 + k * lh)); cx += cw[i]; }); this.y += hh; };
    const first = rows[0] ? Math.max(...cells(rows[0], 400).map((c) => c.length || 1)) * lh + pad : 0;
    this.need(hh + first); drawHead();
    const limit = H - FOOT - 10;
    rows.forEach((r, k) => {
      const rc = cells(r, 400), nl = Math.max(...rc.map((c) => c.length || 1)), rh = nl * lh + pad;
      // A row that fits on a fresh page moves there whole; a taller row is split by wrapped lines across pages, each
      // segment under a repeated header, with its cells aligned and its source link on every segment.
      if (this.y + rh > limit && hh + rh <= limit - (56 + 36)) { this.next(); drawHead(); }
      let from = 0;
      while (from < nl) {
        let fit = Math.floor((limit - this.y - pad) / lh);
        if (fit < 1) { this.next(); drawHead(); fit = Math.floor((limit - this.y - pad) / lh); }
        const take = Math.min(fit, nl - from), sh = take * lh + pad;
        if (k % 2) { x.fillStyle = STRIPE; x.fillRect(M, this.y, tw, sh); }
        x.font = font(400, 16); let cx = M + 8;
        rc.forEach((c, i) => { const v = r[i] ?? "", segs = v.includes("http") ? urlSegs(v, c) : []; x.fillStyle = /^[-−]/.test(v) && i === r.length - 1 ? NEG : INK; c.slice(from, from + take).forEach((l, q) => { x.fillText(l, cx, this.y + 17 + q * lh); if (segs.length && !(links && links.col === i && links.urls[k])) this.linkSegs(segs, from + q, l, cx, this.y + 1 + q * lh, lh, 19); }); cx += cw[i]; });
        const url = links?.urls[k];
        if (links && url) this.links.push({ page: this.page, x: M + cw.slice(0, links.col).reduce((a, b) => a + b, 0), y: this.y, w: cw[links.col], h: sh, url });
        this.y += sh; from += take;
        if (from < nl) { this.next(); drawHead(); }
      }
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
      if (x.measureText(line).width > w) {
        // Long URLs and scripts without spaces must wrap without repeatedly measuring the entire remaining paragraph.
        let piece = "";
        for (const char of line) {
          if (piece && x.measureText(piece + char).width > w) { out.push(piece); piece = ""; }
          piece += char;
        }
        line = piece;
      }
    }
    if (line.trim()) out.push(line.trimEnd());
  }
  return out;
}
const mlab = (p: Parameters<typeof marketLabel>[0]) => marketLabel(p, (m) => marketText(tr, m));
/** A delivered Markdown table with aligned columns, repeated headers and page breaks (event and report-wide text). */
function mdTable(pg: Pager, head: string[], rows: string[][], color: string) {
  const n = Math.max(head.length, ...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: n }, (_, k) => r[k] ?? "");
  const widths = Array.from({ length: n }, (_, k) => Math.min(6, Math.max(1, ...[head, ...rows].map((r) => Math.sqrt((r[k] ?? "").length) / 2))));
  pg.table(pad(head), rows.map(pad), widths, color);
}
/** The PDF detail table uses the same quote/value projection as the online comparison table. */
export const priceRows = (e: DocEvent, prop = false, cutoff?: string) => displayPrices(e, cutoff).filter(p => p.prop === prop).map((p) => [`${mlab(p)}\n${specRest(tr, p)}`, p.outcome, p.probability !== undefined ? pct(p.probability, 1) : "–", p.book ? `${p.book}${isStamp(p.at) ? `\n${utcText(p.at!)}` : ""}` : "–", decText(p.decimal) ?? "–", american(p.decimal) ?? "–", p.implied !== undefined ? pct(p.implied, 1) : "–", p.valueNote ? tr(p.valueNote) : evText(p.ev)]);
const PRICE_HEAD = () => [tr("Market"), tr("Outcome"), tr("Swarm"), tr("Bookmaker"), tr("Decimal"), tr("American"), tr("Implied"), tr("Value")];

/** The Swarm may also state a winner when the best pick is a different market. */
function drawWinner(pg: Pager, e: DocEvent) {
  if (e.winner && e.winner.name !== e.primary?.selection) pg.text(`${tr("Most probable winner")}: ${e.winner.name}${e.winner.probability !== undefined ? ` · ${pct(e.winner.probability, 1)}` : ""}`, { size: 19, weight: 600 });
  if (e.winner?.text) pg.text(e.winner.text, { size: 17, color: MUTED });
}

function eventBlock(pg: Pager, e: DocEvent, league?: string, startIso?: string, unc?: boolean, gaps?: string[], wide: Link[] = [], picks?: EventPicks, cutoff?: string, preliminary?: boolean) {
  const x = pg.x, color = colorOf(league), pq = primaryQuote(e, cutoff), price = pq.price, hist = pq.historical;
  pg.need(470);
  // Card header in the sport colour: event information (sport, competition, teams, date). V20: the league line and the
  // event name wrap onto as many lines as they need; nothing is cut with an ellipsis.
  // V20.1: the same fields as the online card: sport and competition ("Tennis · WTA 125"), then the date.
  const meta = [eventMeta(tr, league), startIso ? (Number.isNaN(Date.parse(startIso)) ? startIso : timeFmt(startIso)) : ""].filter(Boolean).join(" · ");
  x.font = font(600, 17); const ml = meta ? wrap(x, meta, W - 2 * M - 120) : [];
  x.font = font(700, 30); const tl = wrap(x, e.label, W - 2 * M - 120);
  const hh = Math.max(112, 28 + ml.length * 24 + tl.length * 38 + 14);
  const top = pg.y; x.fillStyle = CARD; x.fillRect(M, top, W - 2 * M, hh); x.fillStyle = color + "2E"; x.fillRect(M, top, W - 2 * M, hh); x.fillStyle = color; x.fillRect(M, top, 10, hh);
  x.beginPath(); x.arc(M + 52, top + 56, 24, 0, 7); x.fill(); x.fillStyle = NAVY; x.font = font(700, 22); x.textAlign = "center"; x.fillText(String(e.n), M + 52, top + 64); x.textAlign = "left";
  x.fillStyle = MUTED; x.font = font(600, 17); ml.forEach((l, i) => x.fillText(l, M + 96, top + 38 + i * 24));
  x.fillStyle = INK; x.font = font(700, 30); tl.forEach((l, i) => x.fillText(l, M + 96, top + 38 + ml.length * 24 + 12 + i * 38));
  pg.y = top + hh + 22;
  // V19: BEST PICK #1 and the ranked alternatives first, drawn from the same reportPicks result as the web report.
  if (picks) drawPicks(pg, picks, color);
  // V21.1: the Premium PDF is concise whenever the Swarm's forecasts are drawn above: verdict, decision factors, risks
  // and key sources only. Full research blocks, market tables, coverage and methodology belong to the Full Research PDF.
  if (picks && (picks.picks.length || picks.noBet)) {
    drawVerdict(pg, verdictOf(tr, picks, { preliminary }), color);
    if (e.winner && picks.picks.length && !picks.noBet && !picks.gap && picks.status === "ok") drawWinner(pg, e);
    const top = (xs: string[], n: number) => [...new Set(xs.map((s) => s.trim()).filter(Boolean))].slice(0, n);
    const sup = top(e.topics.support, 4), ag = top(e.topics.against, 3), rk = top(e.topics.risks, 4);
    if (sup.length) { pg.heading(tr("Supporting evidence"), "#0B8A5E"); pg.bullets(sup, "#12B886", true); }
    if (ag.length) { pg.heading(tr("Counter-evidence"), "#B26A00"); pg.bullets(ag, "#F59F00", true); }
    if (rk.length) { pg.heading(tr("Risks and uncertainty"), "#C92A2A"); pg.bullets(rk, "#E03131", true); }
    const src = e.sources.slice(0, 5);
    if (src.length) {
      pg.heading(tr("Sources"));
      for (const s of src) { pg.need(30); const y0 = pg.y, p0 = pg.page; pg.text(`${s.label}${s.at ? ` · ${utcText(s.at)}` : ""}`, { size: 16, color: LINK, gap: 4 }); if (pg.page === p0) pg.links.push({ page: p0, x: M, y: y0, w: W - 2 * M, h: pg.y - y0, url: s.url }); }
    }
    pg.text(tr("Complete research, statistics, market tables, methodology and every source are in the Full Research PDF."), { size: 15, color: MUTED, gap: 10 });
    pg.y += 16;
    return;
  }
  const sport = sportOf(league);
  pg.heading(`${tr("Primary Swarm prediction")}${sport ? ` · ${tr(sport)}` : ""}`, MUTED);
  if (e.primary) {
    const pTxt = e.primary.probability !== undefined ? pct(e.primary.probability, 1) : tr("Probability not stated");
    x.font = font(700, 44); const pw = x.measureText(pTxt).width;
    pg.need(60); x.fillStyle = INK; x.fillText(pTxt, W - M - pw, pg.y + 42);
    pg.text(`${e.primary.selection}${e.primary.market ? ` · ${mlab(e.primary)}` : ""}`, { size: 28, weight: 700, w: W - 2 * M - pw - 30, gap: 8 });
    if (e.primary.probability !== undefined) {
      pg.need(40); const bw = W - 2 * M, by = pg.y; x.fillStyle = TRACK; x.fillRect(M, by, bw, 18);
      if (e.primary.range) { x.fillStyle = color + "55"; x.fillRect(M + bw * e.primary.range[0], by, bw * (e.primary.range[1] - e.primary.range[0]), 18); }
      x.fillStyle = color; x.fillRect(M, by + 4, bw * e.primary.probability, 10); pg.y += 30;
    }
    pg.text([e.primary.range ? tr("Range {a}–{b}", { a: pct(e.primary.range[0], 1), b: pct(e.primary.range[1], 1) }) : "", tr("Confidence: {c}", { c: e.primary.confidence ? tr(e.primary.confidence) : tr("not stated") }), e.primary.evidence ? tr("Evidence: {e}", { e: tr(e.primary.evidence) }) : "", unc ? tr("Uncalibrated estimate") : ""].filter(Boolean).join(" · "), { size: 18, color: MUTED });
    pg.text(`${tr("Market")}: ${marketText(tr, e.primary.market) ?? tr("not stated")} · ${tr("Selection")}: ${e.primary.selection} · ${tr("Line")}: ${lineCell(tr, e.primary)} · ${tr("Period")}: ${e.primary.period ?? tr("not stated")} · ${tr("Rule")}: ${e.primary.settlement ?? tr("not stated")}`, { size: 18, color: INK });
    // V16: the winning condition, in the same words as the web card.
    if (e.primary.settlement) pg.text(`${tr("How it wins")}: ${e.primary.settlement}`, { size: 18, color: INK }); else pg.text(`${tr("How it wins")}: ${condText(winningCondition(e.primary.market, e.primary.selection, { line: e.primary.line, sport: league, kind: e.primary.kind, settlement: e.primary.settlement }), tr)}`, { size: 18, color: INK });
  } else pg.text(tr("No primary prediction is stated for this event."), { color: MUTED });
  if (!price && hist) pg.text(`${hist.book ?? tr("Bookmaker")} ${decText(hist.decimal)} (${american(hist.decimal)}) · ${tr("Historical price, observed {d}", { d: utcText(hist.at!) })} · ${tr(HISTORICAL_NOTE)}`, { size: 19, weight: 600, color: INK });
  else pg.text(price ? `${price.book ?? tr("Bookmaker")} ${decText(price.decimal)} (${american(price.decimal)}) · ${tr("Implied")} ${price.implied !== undefined ? pct(price.implied, 1) : "–"} · ${tr("Value")} ${evText(price.ev)}` : `${tr("Bookmaker odds unavailable")} · ${e.prices.some((p) => p.unavailable) ? tr("The report observed no price for this selection ({w}).", { w: e.prices.find((p) => p.unavailable)!.unavailable! }) : tr("No verified price for this selection in the report.")}`, { size: 20, weight: price ? 600 : 400, color: price ? INK : MUTED });
  // V16.4 revision: text taken from the English report.json because the localized report had none is labelled in the
  // export too ("En anglais" in French), next to the text it covers. Picks, probabilities, lines and rules are unchanged.
  const en = (f: NonNullable<DocEvent["enFields"]>[number]) => !!e.enFields?.includes(f);
  const enTag = (f: NonNullable<DocEvent["enFields"]>[number]) => (en(f) ? ` (${tr("In English")})` : "");
  if (e.explanation) { pg.text(e.explanation, { size: 20, gap: en("explanation") ? 0 : 6 }); if (en("explanation")) pg.text(tr("In English: the report has no translation of this text"), { size: 16, weight: 600, color: AMBER }); }
  else if (e.topics.support[0]) { pg.text(e.topics.support[0], { size: 20, gap: en("support") ? 0 : 6 }); if (en("support")) pg.text(tr("In English: the report has no translation of this text"), { size: 16, weight: 600, color: AMBER }); }
  // V20: every alternative outcome is listed (the web card lists the first 12 and the rest sit in its price tables).
  const alts = alternatives(e);
  // V20.1: the separate most-probable-winner forecast and its explanation, as in the online Alternative predictions panel.
  if (alts.length || e.winner) pg.heading(tr("Alternative predictions"));
  drawWinner(pg, e);
  if (alts.length) { pg.table([tr("Outcome"), tr("Market"), tr("Swarm")], alts.map((p) => [p.outcome, `${mlab(p)}\n${specRest(tr, p)}${p.book ? `\n${p.book}${p.at ? ` ${p.at}` : ""}` : ""}`, pct(p.probability, 1)]), [3, 3, 1], color); }
  const games = e.prices.filter((p) => !p.prop), props = e.prices.filter((p) => p.prop);
  // V20: the statistics, prices, form, head-to-head and evidence sit under one "Statistical analysis" title, as online.
  if (games.length || props.length || e.topics.momentum.length || e.topics.injuries.length || e.findings.length || e.topics.support.length) { pg.need(90); pg.y += 8; pg.marked(tr("Statistical analysis"), 26, CYAN, 8); }
  if (games.length) { pg.heading(tr("Game markets")); pg.table(PRICE_HEAD(), priceRows(e, false, cutoff), [2.2, 2.6, 1.1, 1.4, 1, 1, 1, 1], color); }
  if (props.length) { pg.heading(tr("Player markets ({n})", { n: props.length })); pg.table(PRICE_HEAD(), priceRows(e, true, cutoff), [2.6, 1.6, 1.1, 1.3, 1, 1, 1, 1], color); }
  if (e.topics.support.length) { pg.heading(tr("Supporting evidence") + enTag("support"), "#0B8A5E"); pg.bullets(e.topics.support, "#12B886"); }
  if (e.topics.against.length) { pg.heading(tr("Evidence against") + enTag("against"), "#B26A00"); pg.bullets(e.topics.against, "#F59F00"); }
  if (e.findings.length) { pg.heading(tr("Key findings")); pg.bullets(e.findings, color); }
  if (e.topics.momentum.length) { pg.heading(tr("Momentum and previous meetings")); pg.bullets(e.topics.momentum, color); }
  if (e.topics.injuries.length) { pg.heading(tr("Lineups, injuries and news")); pg.bullets(e.topics.injuries, color); }
  if (e.topics.risks.length) { pg.heading(tr("Risks and uncertainty") + enTag("risks"), "#C92A2A"); pg.bullets(e.topics.risks, "#E03131"); }
  // V19.3: the same "Complete Swarm analysis" the web card shows, in the same order: the labelled notes (web `extra`),
  // then the whole delivered event section as ordered blocks (headings, paragraphs, lists, tables), the projection the
  // online "Full section as delivered" renders. Standalone paragraphs are no longer dropped.
  const notes = e.notes.filter((n) => n.label && !/^probability and price$/i.test(n.label)).map(customerNote);
  const blocks = analysisBlocks(e);
  if (notes.length || blocks.length) pg.heading(tr("Complete Swarm analysis"));
  for (const n of notes) { pg.need(56); pg.text(n.label, { size: 19, weight: 700, gap: 0 }); pg.text(n.text, { size: 19 }); }
  // V19.4: structured coverage as delivered (unavailable and excluded markets with reasons and sources), as online.
  const cov = e.coverage ?? [];
  if (cov.length) {
    if (!notes.length && !blocks.length) pg.heading(tr("Complete Swarm analysis"));
    pg.need(80); pg.marked(tr("Markets checked"), 20, color, 6);
    pg.table([tr("Market"), tr("Status"), tr("Reason"), tr("Source")], cov.map((c) => [c.market, tr(c.status || "not stated"), c.reason ?? "–", c.url ?? "–"]), [2, 1.2, 3.4, 2.4], color, { col: 3, urls: cov.map((c) => c.url) });
  }
  if (blocks.length) { pg.need(80); pg.marked(tr("Full section as delivered"), 20, color, 6); }
  for (const b of blocks) {
    if (b.kind === "heading") { pg.need(90); pg.y += 4; pg.text(b.text, { size: 20, weight: 700, gap: 4 }); }
    else if (b.kind === "para") { if (b.label) { pg.need(56); pg.text(b.label, { size: 18, weight: 700, color: MUTED, gap: 0 }); } pg.text(b.text, { size: 18 }); }
    else if (b.kind === "list") pg.bullets(b.ordered ? b.items.map((t, k) => `${k + 1}. ${t}`) : b.items, color, true);
    else if (b.kind === "code") pg.text(b.text, { size: 16, color: MUTED });
    else if (b.rows.length) mdTable(pg, b.head, b.rows, color);
  }
  if (gaps?.length) { pg.heading(tr("Research gaps stated by the Swarm"), "#B26A00"); pg.bullets(gaps, "#F59F00"); }
  drawVerdict(pg, verdictOf(tr, picks, { preliminary }), color);
  if (e.sources.length || wide.length) {
    pg.heading(tr("Sources"));
    for (const s of [...e.sources, ...wide]) {
      pg.need(52); const y0 = pg.y, p0 = pg.page;
      pg.text(`${s.label}${s.at ? ` · ${s.at}` : ""}${s.scope === "report" ? ` · ${tr("Report-wide source")}` : ""}`, { size: 18, color: LINK, gap: 0 }); pg.text(s.url, { size: 15, color: MUTED, gap: 6 });
      if (pg.page === p0) pg.links.push({ page: p0, x: M, y: y0, w: W - 2 * M, h: pg.y - y0, url: s.url });
    }
  }
  pg.y += 24;
}

const enc = new TextEncoder();
const pdfText = (s: string) => { let h = "FEFF"; for (const ch of s) { const c = ch.codePointAt(0)!; if (c > 0xffff) { const v = c - 0x10000; h += ((0xd800 + (v >> 10)).toString(16) + (0xdc00 + (v & 0x3ff)).toString(16)).toUpperCase().padStart(8, "0"); } else h += c.toString(16).toUpperCase().padStart(4, "0"); } return `<${h}>`; };
/** WinAnsi bytes as an ASCII-only PDF string (Helvetica text layer). Runs with characters outside WinAnsi use `pdfUnicode`. */
const WIN: Record<string, number> = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99 };
// V21.1: every byte written is ASCII (printable characters or octal escapes), so the declared /Length always equals the
// stream's bytes. Characters outside WinAnsi (the true minus U+2212 among them) never enter this path: see winAnsi.
const pdfLatin = (s: string) => `(${[...s].map((ch) => { const c = WIN[ch] ?? ch.codePointAt(0)!; return c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : c >= 32 && c < 127 ? String.fromCharCode(c) : (c >= 160 && c < 256) || WIN[ch] ? `\\${c.toString(8).padStart(3, "0")}` : "?"; }).join("")})`;
/** V20.2: whether every character of a run has a WinAnsi code (else the run is written with the Unicode text font). */
const winAnsi = (s: string) => [...s].every((ch) => { const c = ch.codePointAt(0)!; return WIN[ch] !== undefined || (c >= 32 && c < 127) || (c >= 160 && c < 256); });
/** V20.2: a run as UTF-16BE code units (Identity-H codes); the font's ToUnicode CMap maps each code to itself. */
const pdfUnicode = (s: string) => `<${[...s].map((ch) => { const c = ch.codePointAt(0)!; if (c <= 0xffff) return c.toString(16).padStart(4, "0"); const v = c - 0x10000; return (0xd800 + (v >> 10)).toString(16) + (0xdc00 + (v & 0x3ff)).toString(16); }).join("").toUpperCase()}>`;
/** V20.2: ToUnicode CMap for the text font: every two-byte code is the UTF-16BE unit of the same value. */
const TO_UNICODE = (() => {
  const hx = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
  const blocks: string[] = [];
  for (let b = 0; b < 256; b += 100) blocks.push(`${Math.min(100, 256 - b)} beginbfrange\n${Array.from({ length: Math.min(100, 256 - b) }, (_, i) => `<${hx(b + i)}00> <${hx(b + i)}FF> <${hx(b + i)}00>`).join("\n")}\nendbfrange`);
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /IMD-UTF16 def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocks.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
})();
const pdfUri = (u: string) => `(${u.replace(/[^\x20-\x7e]/g, (c) => encodeURIComponent(c)).replace(/([\\()])/g, "\\$1")})`;
/** A minimal PDF 1.4 file: one full-page JPEG per page plus URI link annotations. */
export function pdfFrom(jpegs: Uint8Array[], links: LinkBox[], title: string, w = W, h = H, runs: TextRun[] = []): Uint8Array {
  const parts: Uint8Array[] = [], offs: number[] = []; let len = 0;
  const push = (d: Uint8Array | string) => { const b = typeof d === "string" ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const obj = (n: number, ...body: (Uint8Array | string)[]) => { offs[n] = len; push(`${n} 0 obj\n`); body.forEach(push); push("\nendobj\n"); };
  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const n = jpegs.length, info = 3 + n * 3, fontObj = info + 1, uniObj = info + 2, cidObj = info + 3, descObj = info + 4, cmapObj = info + 5, sx = PW / w, sy = PH / h;
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  jpegs.forEach((j, i) => {
    const pn = 3 + i * 3, cn = pn + 1, im = pn + 2;
    const annots = links.filter((l) => l.page === i).map((l) => `<< /Type /Annot /Subtype /Link /Rect [${(l.x * sx).toFixed(2)} ${(PH - (l.y + l.h) * sy).toFixed(2)} ${((l.x + l.w) * sx).toFixed(2)} ${(PH - l.y * sy).toFixed(2)}] /Border [0 0 0] /A << /S /URI /URI ${pdfUri(l.url)} >> >>`).join(" ");
    obj(pn, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${im} 0 R >> /Font << /F1 ${fontObj} 0 R /F2 ${uniObj} 0 R >> >> /Contents ${cn} 0 R${annots ? ` /Annots [${annots}]` : ""} >>`);
    // V20.1: the page image, then the page's text as invisible (render mode 3) text placed over the drawn words.
    const text = runs.filter((r) => r.page === i).map((r) => {
      const size = r.px * sy, chars = [...r.s].length, tz = Math.max(10, Math.min(400, ((r.w * sx) / Math.max(1, chars * 0.5 * size)) * 100));
      const latin = winAnsi(r.s);
      return `/${latin ? "F1" : "F2"} ${size.toFixed(2)} Tf ${tz.toFixed(1)} Tz 1 0 0 1 ${(r.x * sx).toFixed(2)} ${(PH - r.y * sy).toFixed(2)} Tm ${latin ? pdfLatin(r.s) : pdfUnicode(r.s)} Tj`;
    }).join("\n");
    const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q${text ? `\nBT 3 Tr\n${text}\nET` : ""}`;
    // V21.1: /Length is the encoded byte count of the stream, never the JavaScript string length.
    const bytes = enc.encode(content);
    obj(cn, `<< /Length ${bytes.length} >>\nstream\n`, bytes, "\nendstream");
    obj(im, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.length} >>\nstream\n`, j, "\nendstream");
  });
  obj(info, `<< /Title ${pdfText(title)} /Producer (IMD PICKS) /Creator (IMD PICKS report) >>`);
  obj(fontObj, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  // V20.2: the text font for runs outside WinAnsi (Japanese, Chinese, Thai, Hindi, Cyrillic …). The text layer is
  // invisible (render mode 3: the page image shows the glyphs), so no glyph program is needed; the ToUnicode CMap
  // gives search, copy and screen readers every original character. Width 500/1000 matches the Tz fit above.
  obj(uniObj, `<< /Type /Font /Subtype /Type0 /BaseFont /IMDText /Encoding /Identity-H /DescendantFonts [${cidObj} 0 R] /ToUnicode ${cmapObj} 0 R >>`);
  obj(cidObj, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /IMDText /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descObj} 0 R /DW 500 /CIDToGIDMap /Identity >>`);
  obj(descObj, "<< /Type /FontDescriptor /FontName /IMDText /Flags 4 /FontBBox [0 -250 1000 950] /ItalicAngle 0 /Ascent 950 /Descent -250 /CapHeight 700 /StemV 80 >>");
  obj(cmapObj, `<< /Length ${enc.encode(TO_UNICODE).length} >>\nstream\n${TO_UNICODE}\nendstream`);
  const last = cmapObj;
  const xref = len;
  push(`xref\n0 ${last + 1}\n0000000000 65535 f \n${offs.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  push(`trailer\n<< /Size ${last + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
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
  // V20 (timeout root cause): on a slow phone connection a script face could take minutes, and the export waited on it
  // with no limit. Loading now has an 8 s deadline; faces that arrive later are used by the next export.
  const deadline = new Promise((r) => setTimeout(r, 8000));
  await Promise.race([Promise.all([400, 600, 700].map((w) => fs.load(font(w, 20), sample).catch(() => []))).then(() => fs.ready), deadline]);
}

/** V20: a finished PDF. The page keeps `url` alive (Save / Open / Share) until it is replaced or the page closes. */
export type PdfFile = { url: string; name: string; pages: number; bytes: number; blob: Blob };
/** iPhone / iPad (including iPadOS that reports a Mac): a download needs a fresh tap there, so no automatic save. */
export const isIOS = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
/** Starts a browser download of a finished file (desktop, Android). On iOS the visible Save PDF link is used instead. */
export function savePdf(f: PdfFile) { const a = document.createElement("a"); a.href = f.url; a.download = f.name; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove(); }
/** The system share sheet with the PDF file attached, where the browser supports sharing files (iOS, Android). */
export const canSharePdf = (f: PdfFile) => { try { return typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [new File([f.blob], f.name, { type: "application/pdf" })] }); } catch { return false; } };
export const sharePdf = (f: PdfFile) => navigator.share({ files: [new File([f.blob], f.name, { type: "application/pdf" })], title: f.name });
/** Builds the PDF of exactly the report the page shows; returns the file (the caller saves, opens or shares it). */
export async function downloadReportPdf(doc: ReportDoc, o: { fileName: string; requestId: string; title: string; verify: string; leagues: (string | undefined)[]; starts: (string | undefined)[]; langNote?: string;
  /** V20.1: the follow-up answer the page shows under Verification and downloads. */ followUp?: string;
  /** V20.1: recovered research whose verification stage did not run. */ preliminary?: boolean; compact?: boolean; dashboardId?: string; originalText?: string }) {
  if (o.dashboardId) {
    const root = document.getElementById(o.dashboardId);
    if (!root) throw new Error("The report is no longer open.");
    const { dashboardPdf } = await import("./dashboardPdf");
    return dashboardPdf(root, o);
  }
  await loadPdfFonts([JSON.stringify(doc), o.originalText ?? "", o.title, o.verify, o.langNote ?? "", o.followUp ?? "", ...REPORT_READINESS_KEYS.map(k => tr(k, { n: 1, m: 2 })), ...o.starts.map((s) => (s && !Number.isNaN(Date.parse(s)) ? timeFmt(s) : "")),
    ...["Research, not advice. No result is guaranteed. 18+ only.", "In English", "In English: the report has no translation of this text", "Wager supported", "Lean only", "No wager", "Primary Swarm prediction", "Market", "Selection", "Line", "Period", "Rule", "How it wins", "Alternative predictions", "Game markets", "Sources", "Page {n} of {m}", "not stated", "No line", "Outcome", "Swarm", "Verdict", "Event", "Bookmaker", "Implied", "Value", "Confidence", "Why the Swarm chose this", "Risks and uncertainty", "Bookmaker odds unavailable", "Uncalibrated estimate", "Download PDF", "Best bets ranked", "Best bet", "Odds", "Expected value", "Risk", "HIGH PROBABILITY", "BEST VALUE", "Forecast only", "Low risk", "Moderate risk", "High risk", "Important warnings", "Risk mix", "{n} markets analysed", "Most probable winner", "Answer to the follow-up question", "Probability not stated", ...V32_KEYS, ...V33_KEYS, ...V36_KEYS, ...V37_KEYS].map((k) => tr(k, { n: 1, m: 2 }))].join(" "));
  const title = doc.title ?? o.title;
  const pg = new Pager(title, `${tr("Research, not advice. No result is guaranteed. 18+ only.")} · ${o.requestId.slice(0, 14)}…`);
  const x = pg.x;
  // Cover band. V20: the whole title is printed (it wraps; the band grows with it) and the band uses the report's
  // navy-to-blue gradient with the cyan and green rule.
  x.font = font(700, 40); const tls = wrap(x, title, W - 2 * M);
  x.font = font(400, 20); const metaL = wrap(x, [tr("{n} events", { n: doc.events.length }), doc.prepared ? tr("Prepared {d}", { d: Number.isNaN(Date.parse(doc.prepared)) ? doc.prepared : timeFmt(doc.prepared) }) : ""].filter(Boolean).join(" · "), W - 2 * M);
  const band = 168 + (tls.length - 1) * 50 + 30 + metaL.length * 28 + 22;
  const g = x.createLinearGradient(0, 0, W, band); g.addColorStop(0, NAVY); g.addColorStop(1, "#10284F"); x.fillStyle = g; x.fillRect(0, 0, W, band);
  x.fillStyle = BLUE; x.fillRect(0, band - 4, W / 3, 4); x.fillStyle = CYAN; x.fillRect(W / 3, band - 4, W / 3, 4); x.fillStyle = MINT; x.fillRect((2 * W) / 3, band - 4, W / 3, 4);
  pg.brand(M, 96, 44);
  x.fillStyle = "#FFFFFF"; x.font = font(700, 40); tls.forEach((l, i) => x.fillText(l, M, 168 + i * 50));
  x.fillStyle = "#C9D4E5"; x.font = font(400, 20); metaL.forEach((l, i) => x.fillText(l, M, 168 + (tls.length - 1) * 50 + 44 + i * 28));
  pg.y = band + 30;
  // V19: the same picks as the web report (toppicks.ts).
  const pk = reportPicks(doc), picksOf = (e: DocEvent) => pk.events.find((x) => x.e.n === e.n);
  const readiness = drawReadiness(pg, pk, doc.problems);
  if (readiness.state === "unavailable") {
    const source = originalResearchText(doc, o.originalText);
    pg.text(o.verify, { size: 17, color: MUTED });
    if (o.langNote) pg.text(o.langNote, { size: 17, color: MUTED });
    if (source) { pg.heading(tr("Original report (verified text)"), CYAN); markdownBlocks(pg, source); }
    else pg.text(tr("Original research is unavailable in this view. Use the original file downloads."), { size: 18, color: MUTED });
    followUp(pg, o.followUp);
    if (doc.disclaimer) pg.text(doc.disclaimer, { size: 16, color: MUTED });
    return finishPdf(pg, title, o.fileName);
  }
  if (o.compact) {
    pg.text(o.verify, { size: 17, color: MUTED });
    if (o.langNote) pg.text(o.langNote, { size: 17, color: MUTED });
    if (doc.purchased !== undefined && doc.delivered !== undefined && doc.delivered < doc.purchased)
      pg.text(tr("Analysis delivered for {d} of {p} purchased events.", { d: doc.delivered, p: doc.purchased }), { size: 18, color: AMBER });

    const cards = forecastCards(tr, pk, doc.cutoff);
    if (!o.preliminary) winTable(pg, pk);
    for (const leg of cards.legs) {
      if (!readiness.available.some(event => event.e.n === leg.id)) continue;
      pg.need(340);
      pg.heading([leg.league, leg.event].filter(Boolean).join(" · "), MINT);
      const p = leg.primary;
      if (p) {
        pg.text(tr("BEST PICK #1"), { size: 17, weight: 700, color: BEST_GOLD });
        pg.text(p.choice, { size: 32, weight: 700, color: INK });
        pg.text([p.market, p.rules].filter(Boolean).join(" · "), { size: 17, color: MUTED });
        pg.text(tr("Swarm probability") + " · " + p.percent, { size: 21, weight: 700, color: BLUE });
        if (p.probability !== undefined) {
          pg.need(18);
          x.fillStyle = LINE; x.fillRect(M, pg.y, W - 2 * M, 7);
          x.fillStyle = BLUE; x.fillRect(M, pg.y, (W - 2 * M) * p.probability, 7);
          pg.y += 17;
        }
        pg.text([p.confidence, p.risk, p.price, p.range, p.status].filter(Boolean).join(" · "), { size: 17, color: AMBER });
        if (p.confidenceConflict && p.confidenceNote) pg.text(p.confidenceNote, { size: 16, color: MUTED });
        pg.text(tr("Why the Swarm chose this"), { size: 17, weight: 700, color: CYAN });
        pg.text(p.why, { size: 20 });
        if (leg.riskNote) pg.text(tr("Risks and uncertainty") + " · " + leg.riskNote, { size: 17, color: AMBER });
      } else pg.text(leg.missing, { size: 18, color: AMBER });
      const alt = leg.alternative;
      if (alt) {
        pg.text([tr("Alternative #{n}", { n: 1 }), alt.label, alt.rules, alt.percent, alt.price, alt.status].filter(Boolean).join(" · "), { size: 19, weight: 600, color: "#CEC0FF" });
        pg.text(alt.why, { size: 18, color: MUTED });
      } else if (p) pg.text(tr("The Swarm named no supported alternative for this event."), { size: 17, color: MUTED });
      pg.y += 16;
    }
    if (readiness.showCombined) {
      pg.need(110);
      pg.heading(tr("Approximate combined odds"), MINT);
      pg.text([cards.total, cards.breakEven && tr("Break-even") + " " + cards.breakEven, cards.note, cards.partial].filter(Boolean).join(" · "), { size: 19 });
      if (cards.missingEvents.length) pg.text(tr("Selections without verified odds") + ": " + cards.missingEvents.join("; "), { size: 16, color: MUTED });
    }
    if (!readiness.hasIssues) drawReadingDetails(pg, readiness, doc.problems);
    if (readiness.hasIssues) {
      const source = originalResearchText(doc, o.originalText);
      if (source) { pg.heading(tr("Original report (verified text)"), CYAN); markdownBlocks(pg, source); }
    }
    followUp(pg, o.followUp);
    if (doc.disclaimer) pg.text(doc.disclaimer, { size: 16, color: MUTED });
    return finishPdf(pg, title, o.fileName);
  }
  let cx = M;
  for (const c of ["HIGH", "MODERATE", "LOW"] as const) {
    const s = `${pk.conf[c]} ${confText(tr, c)}`; x.font = font(700, 20); const w = x.measureText(s).width + 40;
    x.fillStyle = CC[c] + "33"; x.fillRect(cx, pg.y, w, 42); x.fillStyle = CC[c]; x.fillRect(cx, pg.y, 6, 42); x.fillStyle = INK; x.fillText(s, cx + 20, pg.y + 28); cx += w + 14;
  }
  pg.y += 62;
  pg.text(o.verify, { size: 17, color: MUTED, gap: 18 });
  // V16.1.2: the page's source-language notice travels with the export.
  if (o.langNote) pg.text(o.langNote, { size: 17, weight: 600, color: INK, gap: 18 });
  followUp(pg, o.followUp);
  if (!o.preliminary) winTable(pg, pk);
  // Overview of every match on the cover.
  pg.heading(tr("Swarm picks"), INK);
  pg.text(`${tr("{b} of {n} events have a BEST PICK #1.", { b: pk.withPick, n: pk.events.length })} ${tr("{n} markets analysed", { n: pk.marketsAnalysed })} · ${tr("Average BEST PICK #1 probability")}: ${pk.averageP !== null ? pctText(pk.averageP) : "–"}`, { size: 17, color: MUTED });
  forecastTable(pg, { ...pk, events: readiness.available });
  probabilityChart(pg, pk, o.preliminary);
  // V16: combined odds and supported bounds, same rules as the web overview.
  if (readiness.showCombined) {
    const cards = forecastCards(tr, pk, doc.cutoff), c = cards.combined;
    const j = jointBounds(cards.legs.map(l => l.primary?.probability));
    pg.text(`${tr("Approximate combined odds")}: ${c.decimal !== null ? `${c.decimal.toFixed(2)} (${c.american})` : "–"} · ${tr("Chance all forecasts win")}: ${j ? `${pct(j.lower, 1)}–${pct(j.upper, 1)}` : "–"}`, { size: 18, weight: 600, color: INK });
    pg.text([c.missing > 0 ? tr("{n} of {m} selections have no verified price, so the combined total is incomplete.", { n: c.missing, m: cards.legs.length }) : "", cards.partial, cards.missingEvents.length ? tr("Selections without verified odds") + ": " + cards.missingEvents.join("; ") : "", c.crossBook ? tr("Cross-book product: theoretical, not an executable offer.") : "", j && j.independent !== null ? tr("If the events were independent (an assumption, not a forecast): {p}.", { p: pct(j.independent, 1) }) : "", tr("Probabilities are uncalibrated estimates unless the report cites a settled track record.")].filter(Boolean).join(" "), { size: 16, color: MUTED });
  }
  // V18: best bets ranked strongest first, HIGH PROBABILITY / BEST VALUE / NO BET, with the warnings (same rules as the page).
  warnings(pg, pk);
  doc.events.forEach((e, i) => { if (!readiness.available.some(event => event.e.n === e.n)) return; if (i === 0) pg.y += 10; eventBlock(pg, e, e.league ?? o.leagues[i], e.start ?? o.starts[i], doc.uncalibrated, doc.gaps, doc.sources, picksOf(e), doc.cutoff, o.preliminary); });
  if (!readiness.hasIssues) drawReadingDetails(pg, readiness, doc.problems);
  if (readiness.hasIssues) {
    const source = originalResearchText(doc, o.originalText);
    if (source) { pg.heading(tr("Original report (verified text)"), CYAN); markdownBlocks(pg, source); }
  }
  // V19.1: the report-wide research method and closing analysis, the same text as the web panel (methodText).
  const method = methodText(doc), concise = pk.events.some((x) => !!x.e.canon);
  if (method && !concise) { pg.need(160); pg.heading(tr("How the Swarm researched this report"), INK); markdownBlocks(pg, method); }
  if (doc.disclaimer) pg.text(doc.disclaimer, { size: 16, color: MUTED });
  return finishPdf(pg, title, o.fileName);
}
/** V20.1: the answer to the reader's follow-up question, once, under its online heading. */
function followUp(pg: Pager, text?: string) {
  if (!text?.trim()) return;
  pg.heading(tr("Answer to the follow-up question"), CYAN);
  pg.text(text.trim(), { size: 18, gap: 14 });
}
/**
 * V20.1: a verified report the visual parser cannot split into events: the original research, in order (headings,
 * paragraphs, lists and real tables), under the same cover, verification note and follow-up answer as the page.
 */
export async function downloadTextPdf(md: string, o: { fileName: string; requestId: string; title: string; verify: string; langNote?: string; followUp?: string;
  /** V21.1: the canonical forecasts (the same reportPicks result as the web report and Premium PDF), printed before the research. */ summary?: PicksSummary; preliminary?: boolean }) {
  await loadPdfFonts([md, o.title, o.verify, o.langNote ?? "", o.followUp ?? "", JSON.stringify(o.summary?.events.map((x) => [x.e.label, x.noBet, x.picks.map((p) => [p.market, p.selection, p.why])]) ?? ""), ...REPORT_READINESS_KEYS.map(k => tr(k, { n: 1, m: 2 })), ...V38_KEYS.map((k) => tr(k, { n: 1, m: 2, a: 1, p: 1 })), ...["Research, not advice. No result is guaranteed. 18+ only.", "Page {n}", "Original report (verified text)", "Answer to the follow-up question", "Swarm report"].map((k) => tr(k, { n: 1 }))].join(" "));
  const pg = new Pager(o.title, `${tr("Research, not advice. No result is guaranteed. 18+ only.")} · ${o.requestId.slice(0, 14)}…`), x = pg.x;
  x.font = font(700, 40); const tls = wrap(x, o.title, W - 2 * M);
  const band = 168 + (tls.length - 1) * 50 + 30 + 28 + 22;
  const g = x.createLinearGradient(0, 0, W, band); g.addColorStop(0, NAVY); g.addColorStop(1, "#10284F"); x.fillStyle = g; x.fillRect(0, 0, W, band);
  x.fillStyle = BLUE; x.fillRect(0, band - 4, W / 3, 4); x.fillStyle = CYAN; x.fillRect(W / 3, band - 4, W / 3, 4); x.fillStyle = MINT; x.fillRect((2 * W) / 3, band - 4, W / 3, 4);
  pg.brand(M, 96, 44);
  x.fillStyle = "#FFFFFF"; x.font = font(700, 40); tls.forEach((l, i) => x.fillText(l, M, 168 + i * 50));
  x.fillStyle = "#C9D4E5"; x.font = font(400, 20); x.fillText(tr("Original report (verified text)"), M, 168 + (tls.length - 1) * 50 + 44);
  pg.y = band + 30;
  pg.text(o.verify, { size: 17, color: MUTED, gap: 18 });
  if (o.langNote) pg.text(o.langNote, { size: 17, weight: 600, color: INK, gap: 18 });
  followUp(pg, o.followUp);
  if (o.summary?.events.length) {
    const readiness = drawReadiness(pg, o.summary);
    if (readiness.readable) {
      if (!o.preliminary) winTable(pg, o.summary);
      pg.heading(tr("Your forecasts at a glance"), INK);
      forecastTable(pg, { ...o.summary, events: readiness.available });
      for (const x of readiness.available) { const v = verdictOf(tr, x); if (v) { pg.text(`${x.e.label}: ${v.pick}`, { size: 17, weight: 700, gap: 0 }); pg.text(v.figures, { size: 16, color: MUTED, gap: 8 }); for (const n of v.notes.slice(0, -1)) pg.text(n, { size: 15, color: AMBER, gap: 4 }); } }
      pg.text(tr(CANON_RULE), { size: 15, color: MUTED, gap: 14 });
    }
    pg.heading(tr("Full Research PDF"), INK);
  }
  markdownBlocks(pg, md);
  return finishPdf(pg, o.title, o.fileName);
}
function finishPdf(pg: Pager, title: string, name: string): PdfFile {
  const pages = pg.done();
  const bytes = pdfFrom(pages, pg.links, title, W, H, pg.runs);
  // V20 (download root cause): the blob URL used to be revoked 4 s after a scripted click. iOS Safari and in-wallet
  // browsers read the blob after that (preview sheet, "Download" confirmation), so the file failed or came out empty,
  // and a click made after the async build had no user gesture left on iOS. The URL now lives until the page replaces
  // it, and the page shows real Save / Open / Share controls the reader taps.
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  return { url: URL.createObjectURL(blob), name, pages: pages.length, bytes: bytes.length, blob };
}

/** V21.1: the Swarm's stated event verdict as printed (BET / NO BET / as written), or a dash when none is stated. */
const verdictWord = (x: EventPicks) => { const v = x.e.canon?.eventVerdict ?? (x.e.tier === "no-bet" ? "NO BET" : undefined); return !v ? "–" : /no[ -_]?bet|no[ -_]?pick|forecast[ _-]only/i.test(v) ? tr("Forecast only") : /^bet$/i.test(v.trim()) ? tr("BET") : v; };
/** A probability index ahead of the original analysis. No odds or value scores in the sort. */
function winTable(pg: Pager, summary: PicksSummary) {
  const ranked = winRanking(summary).filter(row => row.rank !== undefined);
  if (ranked.length < 2) return;
  const text = rankingLabels(getLang());
  pg.need(185);
  pg.heading(text.title, MINT);
  pg.text(text.note, { size: 16, color: MUTED });
  pg.table(["#", tr("Event"), tr("Selection"), tr("Winning probability")], ranked.map(({ index, rank, probability }) => {
    const event = summary.events[index], pick = event.picks.find(p => p.rank === 1);
    return [rank ? String(rank) : "–", event.e.label, rank && pick ? pickText(pick) : "–",
      probability === undefined ? text.unranked : pctText(probability)];
  }), [.5, 4, 4.5, 2], MINT);
}

/** A file can pass its integrity checks while its forecast content needs repair. */
function drawReadiness(pg: Pager, summary: PicksSummary, problems: string[] = []) {
  const readiness = reportReadiness(summary);
  if (!readiness.hasIssues) return readiness;
  pg.heading(tr(readiness.state === "unavailable" ? "Report needs attention" : "Partial report"), AMBER);
  pg.text(tr("Research is readable for {n} of {m} events.", { n: readiness.readable, m: readiness.total }), { size: 19, weight: 700 });
  pg.text(tr(readiness.state === "unavailable" ? "No forecast cards could be displayed. Read the original research below." : "Some forecasts could not be displayed. Read the available forecasts and the original research below."), { size: 18 });
  pg.text(tr("Affected events"), { size: 17, weight: 700, gap: 2 });
  pg.bullets(readiness.affected.map(event => event.e.label), AMBER);
  if (problems.length) {
    pg.text(tr("Report reading details"), { size: 17, weight: 700, gap: 2 });
    for (const problem of problems) pg.text(problem, { size: 15, color: MUTED });
  }
  return readiness;
}

/** A complete set of cards can still have source notes; disclose them without implying missing forecasts. */
function drawReadingDetails(pg: Pager, readiness: ReturnType<typeof reportReadiness>, problems: string[] = []) {
  if (!problems.length) return;
  pg.need(120);
  pg.heading(tr("Report reading details"), AMBER);
  pg.text(tr("Research is readable for {n} of {m} events.", { n: readiness.readable, m: readiness.total }), { size: 17, weight: 700 });
  for (const problem of problems) pg.text(problem, { size: 15, color: MUTED });
}

/** The canonical forecast summary retains the original rows and words. */
function forecastTable(pg: Pager, s: PicksSummary) {
  const ov = picksRows(s);
  pg.table(ov.head, ov.rows, [0.4, 2.4, 2.8, 1.1, 1.8, 1.1, 1.2, 1.1], MINT);
}
/** V19: the cover overview, one row per event in the board's order (rank, event, BEST PICK #1 and its figures). */
export function picksRows(s: PicksSummary) {
  return {
    head: ["#", tr("Event"), tr("BEST PICK #1"), tr("Winning probability"), tr("Odds"), tr("Expected value"), tr("Confidence"), tr("Swarm verdict")],
    // V21.1: one canonical row per event for both PDFs: the original primary, its odds, EV at the report's precision,
    // confidence and the Swarm's own event verdict (forecast and price assessment kept separate).
    rows: s.events.map((x) => { const b = x.noBet ? undefined : x.picks[0]; const v = x.noBet ? tr("Insufficient evidence") : verdictWord(x);
      return [x.rank ? String(x.rank) : "–", `${x.e.label}${x.e.league ? `\n${x.e.league}` : ""}`, x.noBet ? `${tr("Insufficient evidence")}${x.noBet.reason ? `\n${x.noBet.reason}` : ""}` : b ? pickText(b) : x.gap ? tr("Original forecast could not be recovered") : tr("Analysis unavailable"), b ? pickPct(tr, b) : "–", b ? oddsText(tr, b) : "–", b?.ev !== undefined ? pickEv(b) : "–", b ? confText(tr, b.confidence) : "–", v]; }),
  };
}
/** V19: a bar chart of every event's three picks (BEST PICK #1 thick, alternatives thin), in the sport colour. */
function probabilityChart(pg: Pager, s: PicksSummary, preliminary = false) {
  // Preliminary reports retain their event order but never receive a probability ranking.
  const rows = preliminary
    ? s.events.filter(ev => ev.picks.length && !ev.picks[0].noP).map(ev => ({ ev, rank: undefined }))
    : winRanking(s).filter(row => row.rank !== undefined).map(({ index, rank }) => ({ ev: s.events[index], rank }));
  if (!rows.length) return;
  const x = pg.x;
  pg.heading(tr("Statistical analysis") + " · " + tr("Winning probability by pick"), INK);
  const lw = 330, bx = M + lw + 16, bw = W - M - bx - 90;
  for (const { ev, rank } of rows) {
    x.font = font(600, 17); const ll = wrap(x, rank ? `#${rank}  ${ev.e.label}` : ev.e.label, lw);
    const h = Math.max(26 + (ev.picks.length - 1) * 16 + 14, ll.length * 22 + 12);
    pg.need(h); const y = pg.y, c = colorOf(ev.e.league);
    x.font = font(600, 17); x.fillStyle = INK; ll.forEach((l, i) => x.fillText(l, M, y + 19 + i * 22));
    ev.picks.forEach((p, i) => {
      const yy = i === 0 ? y + 4 : y + 26 + (i - 1) * 16, hh = i === 0 ? 20 : 10;
      x.fillStyle = TRACK; x.fillRect(bx, yy, bw, hh); x.fillStyle = i === 0 ? c : c + "99"; x.fillRect(bx, yy, bw * p.p, hh);
      x.font = font(i === 0 ? 700 : 400, i === 0 ? 18 : 14); x.fillStyle = i === 0 ? INK : MUTED; x.fillText(`#${p.rank} ${pctText(p.p)}`, bx + bw + 10, yy + hh - (i === 0 ? 3 : 0));
    });
    pg.y = y + h;
  }
  pg.text(tr("Thick bar: BEST PICK #1. Thin bars: the ranked alternatives."), { size: 15, color: MUTED, gap: 10 });
}
/**
 * V19: one pick card (BEST PICK #1 large with a probability ring; alternatives compact with a bar), same text as the web.
 * V19.1: the card is measured with the same wrap, sizes and line heights it is drawn with (label, bar, pills, figures,
 * the Swarm's reasons, the ranking calculation, the source line and padding), so the tint holds every line. A card taller
 * than a page continues with its tint and repeats the event and rank labels. Text on tints is INK (contrast).
 */
function drawPick(pg: Pager, p: TopPick, ev: EventPicks, color: string) {
  const x = pg.x, best = p.rank === 1, cc = CC[p.confidence], bottom = H - FOOT - 10;
  const pad = 18, ring = best ? 62 : 0, tx = M + pad + (best ? ring * 2 + 24 : 0), tw = W - M - pad - tx;
  const lh = (size: number) => Math.round(size * 1.45);
  const tall = (s: string, size: number, weight: number, w: number, gap: number) => { x.font = font(weight, size); return wrap(x, s, w).length * lh(size) + gap; };
  const reasons = reasonText(tr, p), calc = calcText(tr, p, ev);
  const fig = `${tr("Winning probability")}: ${pickPct(tr, p)}${p.range ? ` (${pctText(p.range[0])}–${pctText(p.range[1])})` : ""} · ${tr("Odds")}: ${oddsText(tr, p)} · ${valueText(tr, p)}`;
  const riskLine = `${tr("Risk")}: ${riskText(tr, p)} · ${confNote(tr, p)}`;
  const srcUrl = (p.odds ?? p.historical ?? p.untimed)?.url;
  const src = srcUrl ? `${tr("Odds source")}: ${srcUrl}` : undefined;
  const labelW = tw - (best ? 0 : 120);
  const settlement = settlementText(p);
  const title = best ? forecastTitle(tr, p) : rankTitle(tr, p.rank);
  const status = forecastStatus(tr, ev, p);
  const h0 = pad + 24 + tall(pickText(p), best ? 28 : 22, 700, labelW, 6) + (settlement ? tall(settlement, 15, 400, labelW, 6) : 0) + (best ? 0 : 20) + 36 + tall(fig, 18, 600, tw, 2) + tall(riskLine, 16, 400, tw, 6) + (status ? tall(status, 16, 600, tw, 6) : 0)
    + tall(tr("Why the Swarm selected this pick"), 17, 700, tw, 2) + reasons.reduce((n, w) => n + tall(w, 17, 400, tw - 18, 2), 0)
    + tall(tr("Ranking calculation"), 17, 700, tw, 2) + calc.reduce((n, w) => n + tall(w, 17, 400, tw - 18, 2), 0)
    + (src ? tall(src, 15, 400, tw, 2) : 0) + pad;
  const h = best ? Math.max(h0, pad + ring * 2 + 12 + pad) : h0;
  const usable = bottom - (56 + 36);
  if (pg.y + Math.min(h, usable) > bottom) pg.next();
  const top = pg.y, page0 = pg.page;
  const tint = (y: number, hh: number) => { x.fillStyle = CARD; x.fillRect(M, y, W - 2 * M, hh); if (best) { x.fillStyle = color + "1F"; x.fillRect(M, y, W - 2 * M, hh); } x.fillStyle = best ? BEST_GOLD : cc; x.fillRect(M, y, best ? 8 : 5, hh); };
  let left = h - (bottom - top);
  tint(top, Math.min(h, bottom - top));
  // Continuation: tint for the rest of the card and the event and rank labels repeated.
  pg.cont = () => {
    const y = pg.y, hh = Math.min(left + 40, bottom - y); left -= hh - 40; tint(y, hh);
    x.font = font(700, 16); x.fillStyle = INK; x.fillText(clip(x, `${ev.e.label} · ${title} (${tr("continued")})`, W - 2 * M - 2 * pad), tx, y + 24); pg.y = y + 40;
  };
  if (best) {
    const cxr = M + pad + ring + 6, cyr = top + pad + ring + 6;
    x.lineWidth = 16; x.strokeStyle = TRACK; x.beginPath(); x.arc(cxr, cyr, ring - 8, 0, Math.PI * 2); x.stroke();
    if (!p.noP) { x.strokeStyle = color; x.beginPath(); x.arc(cxr, cyr, ring - 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.p); x.stroke(); }
    x.lineWidth = 1;
    x.fillStyle = INK; x.font = font(700, 24); x.textAlign = "center"; x.fillText(p.noP ? "–" : pctText(p.p), cxr, cyr + 9); x.textAlign = "left";
  }
  pg.y = top + pad;
  x.font = font(700, 17); x.fillStyle = best ? BEST_GOLD : INK; x.fillText(title, tx, pg.y + 16);
  if (!best) { x.font = font(700, 22); x.fillStyle = INK; x.textAlign = "right"; x.fillText(pctText(p.p), W - M - pad, pg.y + 20); x.textAlign = "left"; }
  pg.y += 24;
  pg.text(pickText(p), { size: best ? 28 : 22, weight: 700, x: tx, w: labelW, gap: 6 });
  if (settlement) pg.text(settlement, { size: 15, color: MUTED, x: tx, w: labelW, gap: 6 });
  if (!best) { pg.need(20); x.fillStyle = TRACK; x.fillRect(tx, pg.y, tw, 10); x.fillStyle = color; x.fillRect(tx, pg.y, tw * p.p, 10); pg.y += 20; }
  // Confidence and risk pills: tinted fill with a coloured edge, INK text.
  pg.need(36); let px = tx;
  for (const [txt, col] of [[confText(tr, p.confidence), cc], [riskWord(tr, p.risk), RC[p.risk]]] as const) {
    x.font = font(700, 16); const w = x.measureText(txt).width + 28; x.fillStyle = col + "26"; x.fillRect(px, pg.y, w, 28); x.fillStyle = col; x.fillRect(px, pg.y, 5, 28); x.fillStyle = INK; x.fillText(txt, px + 15, pg.y + 19); px += w + 10;
  }
  pg.y += 36;
  pg.text(fig, { size: 18, weight: 600, x: tx, w: tw, gap: 2 });
  if (status) pg.text(status, { size: 16, weight: 600, color: MUTED, x: tx, w: tw, gap: 6 });
  pg.text(riskLine, { size: 16, color: MUTED, x: tx, w: tw, gap: 6 });
  const list = (items: string[], muted: boolean) => { for (const w of items) { pg.need(lh(17)); x.fillStyle = muted ? MUTED : color; x.beginPath(); x.arc(tx + 5, pg.y + 12, 3.5, 0, 7); x.fill(); pg.text(w, { size: 17, x: tx + 18, w: tw - 18, gap: 2, color: muted ? MUTED : INK }); } };
  pg.text(tr("Why the Swarm selected this pick"), { size: 17, weight: 700, x: tx, w: tw, gap: 2 });
  list(reasons, !p.why.length);
  pg.text(tr("Ranking calculation"), { size: 17, weight: 700, x: tx, w: tw, gap: 2 });
  list(calc, true);
  if (src) { const p0 = pg.page, yy = pg.y; pg.text(src, { size: 15, color: LINK, x: tx, w: tw, gap: 2 }); if (pg.page === p0) pg.links.push({ page: p0, x: tx, y: yy, w: tw, h: pg.y - yy, url: srcUrl! }); }
  pg.cont = undefined;
  pg.y = (pg.page === page0 ? Math.max(pg.y + pad, top + h) : pg.y + pad) + 12;
}
/** V19.1: report-wide Markdown (method, closing analysis) as PDF blocks: headings, bullets, table rows and paragraphs. */
function markdownBlocks(pg: Pager, md: string) {
  const inline = (s: string) => s.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1 ($2)").trim();
  let para: string[] = [], fence = false, tbl: string[][] = [];
  // V20.1: a Markdown table is drawn as a real table (aligned columns, repeated header), as online.
  const flushT = () => { if (tbl.length) { const [head, ...rows] = tbl; if (rows.length) mdTable(pg, head, rows, MINT); else pg.text(head.join(" · "), { size: 16, gap: 2 }); } tbl = []; };
  const flush = () => { flushT(); if (para.length) pg.text(inline(para.join(" ")), { size: 18, gap: 10 }); para = []; };
  for (const raw of md.split("\n")) {
    const l = raw.trim();
    if (/^\|/.test(l) && !fence) {
      if (para.length) { const p = para; para = []; pg.text(inline(p.join(" ")), { size: 18, gap: 10 }); }
      if (!/^\|?[\s:|-]+$/.test(l) || !l.includes("-")) tbl.push(l.replace(/^\||\|$/g, "").split("|").map((c) => inline(c)));
      continue;
    }
    flushT();
    if (/^(```|~~~)/.test(l)) { flush(); fence = !fence; continue; }
    if (fence) { pg.text(raw, { size: 15, color: MUTED, gap: 0 }); continue; }
    if (!l || /^-{3,}$/.test(l) || /^\|?\s*:?-{2,}/.test(l)) { flush(); continue; }
    const hm = /^#{1,6}\s+(.*)$/.exec(l);
    if (hm) { flush(); pg.need(60); pg.y += 6; pg.text(inline(hm[1]), { size: 21, weight: 700, gap: 4 }); continue; }
    const li = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(l);
    if (li) { flush(); pg.bullets([inline(li[1])], MINT); continue; }
    para.push(l);
  }
  flush();
}
function drawPicks(pg: Pager, ev: EventPicks, color: string) {
  if (ev.noBet) {
    pg.text(`${tr("Swarm verdict")}: ${tr("Insufficient evidence")}`, { size: 24, weight: 700, color: "#C92A2A", gap: 2 });
    pg.text(tr("The Swarm found insufficient evidence for a primary forecast on this event."), { size: 18, weight: 600, color: INK, gap: 2 });
    if (ev.noBet.reason) pg.text(tr("Reason given by the Swarm: {r}", { r: ev.noBet.reason }), { size: 17, color: MUTED, gap: 10 });
    for (const p of ev.picks) drawPick(pg, p, ev, color);
    return;
  }
  if (!ev.picks.length && ev.gap) { pg.text(`${tr("Original forecast could not be recovered")} · ${tr("The Swarm declared a forecast for this event that could not be read from the verified report, so nothing is shown in its place. Download the original report to read it.")}`, { size: 19, weight: 600, color: INK }); return; }
  if (!ev.picks.length) { pg.text(`${tr("Analysis unavailable")} · ${ev.e.missing ? tr("No analysis was delivered for this purchased event.") : tr("The delivered report has no Swarm probability for this event, so no pick is shown rather than an invented one.")}`, { size: 19, weight: 600, color: INK, gap: 14 }); return; }
  for (const p of ev.picks) drawPick(pg, p, ev, color);
  if (ev.picks.length === 1) pg.text(tr(ev.picks[0].canonical ? "The Swarm named no supported alternative for this event." : "No other market reached the 40% Swarm probability needed for a supported alternative."), { size: 16, color: MUTED, gap: 12 });
}
/** V19: the ranking rule and the warnings, after the cover overview (same words as the web report). */
function warnings(pg: Pager, s: PicksSummary) {
  pg.heading(tr("Important warnings"), INK);
  pg.bullets([
    tr("Probabilities are the Swarm's estimates, not certainties. No pick is guaranteed and losses are possible."),
    tr("Odds are recorded snapshots from the report. Check the live price before betting: expected value changes with the price."),
    ...(s.withPick > 1 ? [tr("Selections on the same day or league can be correlated; combining them raises risk.")] : []),
    tr("Bet only what you can afford to lose. 18+ only."),
  ], "#F59F00");
  pg.text(tr(RANK_RULE), { size: 16, color: MUTED, gap: 14 });
  pg.next();
}

/** V20: the final verdict box (same object as the web card, verdict.ts): pick, figures, the Swarm's reason, risks. */
function drawVerdict(pg: Pager, v: FinalVerdict | undefined, color: string) {
  if (!v) return;
  pg.need(160); pg.y += 8;
  const x = pg.x, top = pg.y, p0 = pg.page;
  pg.marked(tr("Final verdict"), 24, MINT, 6);
  pg.text(v.pick, { size: 22, weight: 700, gap: 4 });
  pg.text(v.figures, { size: 18, weight: 600, color: INK, gap: 6 });
  if (v.why) { pg.text(tr("Why the Swarm selected this pick"), { size: 17, weight: 700, gap: 2 }); pg.text(v.why, { size: 18, gap: 6 }); }
  pg.text(tr("Main risks"), { size: 17, weight: 700, gap: 2 }); pg.bullets(v.risks, "#E03131", true);
  for (const n of v.notes) pg.text(n, { size: 17, color: MUTED, gap: 4 });
  // A rule in the sport colour under the verdict closes the event (drawn on the page it ends on).
  if (pg.page === p0) { x.fillStyle = color; x.fillRect(M, top - 4, W - 2 * M, 2); }
  pg.y += 10;
}
