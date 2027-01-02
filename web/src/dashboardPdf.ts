import html2canvas from "html2canvas-pro";
import { pdfFrom, type PdfFile } from "./reportpdf";
import { tr } from "./i18n";

const WIDTH = 800, HEIGHT = 1132, MARGIN = 24, SCALE = 2;
const BODY = HEIGHT - 2 * MARGIN - 24;
type Line = { s: string; x: number; top: number; bottom: number; px: number; w: number };
type Box = { top: number; bottom: number };
type Notes = { fileName: string; requestId: string; verify: string; langNote?: string; followUp?: string };

// Use the rendered report as the source, including localized prices, checked results and incomplete-event notices.
// An isolated viewport gives the download the same readable card width on a phone and on a desktop.
async function copyStyles(doc: Document) {
  const base = doc.createElement("base");
  base.href = document.baseURI;
  doc.head.append(base);
  doc.documentElement.lang = document.documentElement.lang;
  doc.documentElement.dir = document.documentElement.dir;
  await Promise.all(Array.from(document.querySelectorAll<HTMLStyleElement | HTMLLinkElement>('style,link[rel="stylesheet"]'), source => {
    const copy = source.cloneNode(true) as HTMLStyleElement | HTMLLinkElement;
    if (source instanceof HTMLLinkElement) {
      (copy as HTMLLinkElement).href = source.href;
      return new Promise<void>((resolve, reject) => {
        copy.onload = () => resolve();
        copy.onerror = () => reject(new Error("The report stylesheet could not be loaded."));
        doc.head.append(copy);
      });
    }
    doc.head.append(copy);
  }));
}

/** Export a recovery notice and its source even when no forecast card could be built. */
export function reportExportSections(root: ParentNode) {
  const header = root.querySelector(".rhead"), cards = root.querySelector(".forecast-cards"), readiness = root.querySelector(".report-readiness");
  if (!header || (!readiness && !cards?.querySelector(".forecast-card"))) throw new Error("The report is not ready to export.");
  return [header, readiness, cards, root.querySelector(".report-consistency")].filter((section): section is Element => section !== null);
}

function copyReport(root: HTMLElement, doc: Document, notes: Notes) {
  const content = doc.createElement("main");
  content.className = "rdash pdf-card-layout";
  for (const section of reportExportSections(root)) content.append(doc.importNode(section, true));
  content.querySelector(".win-ranking ol")?.removeAttribute("data-preview");
  content.querySelectorAll("button,.no-print,.pdf-ready").forEach(el => el.remove());
  // A paper copy cannot expand a disclosure, so include the actual settlement rules and delivery notices.
  content.querySelectorAll("details").forEach(el => el.open = true);
  content.querySelectorAll("progress").forEach(el => {
    const track = doc.createElement("div"), fill = doc.createElement("div");
    track.className = "pdf-prob-track";
    fill.style.width = (100 * el.value / el.max) + "%";
    track.append(fill);
    el.replaceWith(track);
  });
  const note = (text?: string, tag = "p") => {
    if (!text?.trim()) return;
    const el = doc.createElement(tag);
    el.className = "fine";
    el.textContent = text;
    content.append(el);
  };
  if (notes.followUp) {
    note(tr("Answer to the follow-up question"), "h3");
    note(notes.followUp);
  }
  note(notes.verify);
  note(notes.langNote);
  note(root.querySelector(":scope > p:last-child")?.textContent || tr("Research, not advice. No result is guaranteed. 18+ only."));
  doc.body.append(content);
  return content;
}

// Native line rectangles determine both the selectable PDF text and safe cuts for exceptionally tall cards.
function textLines(root: HTMLElement): Line[] {
  const doc = root.ownerDocument, origin = root.getBoundingClientRect(), range = doc.createRange();
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT), lines: Line[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    if (!text.trim()) continue;
    range.selectNodeContents(node);
    if (!range.getBoundingClientRect().height) continue;
    const px = parseFloat(doc.defaultView!.getComputedStyle(node.parentElement!).fontSize);
    let start = 0;
    while (start < text.length) {
      // A range with one client rectangle is a single line in a single writing direction.
      let low = start + 1, high = text.length;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        range.setStart(node, start); range.setEnd(node, mid);
        if (range.getClientRects().length <= 1) low = mid; else high = mid - 1;
      }
      range.setStart(node, start); range.setEnd(node, low);
      const box = range.getBoundingClientRect(), s = text.slice(start, low);
      if (box.width && s.trim()) lines.push({ s, x: box.left - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top, px, w: box.width });
      start = low;
    }
  }
  return lines;
}

function pageCuts(height: number, blocks: Box[], lines: Line[]) {
  const pages: Box[] = [];
  for (let top = 0; top < height;) {
    let bottom = Math.min(height, top + BODY);
    const crossing = blocks.find(b => b.top < bottom && b.bottom > bottom);
    if (crossing && crossing.top > top + 1) bottom = Math.floor(crossing.top);
    else if (bottom < height) {
      let line;
      while ((line = lines.find(l => l.top < bottom && l.bottom > bottom && l.top > top + 1))) bottom = Math.floor(line.top);
    }
    pages.push({ top, bottom });
    top = bottom;
  }
  return pages;
}

export async function dashboardPdf(root: HTMLElement, notes: Notes): Promise<PdfFile> {
  const frame = document.createElement("iframe");
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("inert", "");
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${WIDTH}px;height:${HEIGHT}px;border:0;pointer-events:none`;
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    await copyStyles(doc);
    const content = copyReport(root, doc, notes);
    content.getBoundingClientRect();
    await doc.fonts.ready;
    const rect = content.getBoundingClientRect(), lines = textLines(content);
    const blocks = [...content.querySelectorAll(":scope > header,.win-ranking header,.win-row,.forecast-card,.forecast-total,.report-readiness > h2,.report-readiness > p,.report-readiness li,.report-consistency > summary,.report-consistency li,.report-source p,.report-source h1,.report-source h2,.report-source h3,:scope > p")].map(el => {
      const b = el.getBoundingClientRect();
      return { top: b.top - rect.top, bottom: b.bottom - rect.top };
    });
    const pages = pageCuts(Math.ceil(rect.height), blocks, lines);
    const images: Uint8Array[] = [], runs: NonNullable<Parameters<typeof pdfFrom>[5]> = [], links: Parameters<typeof pdfFrom>[1] = [];
    const page = document.createElement("canvas");
    page.width = WIDTH * SCALE; page.height = HEIGHT * SCALE;
    try {
      const ctx = page.getContext("2d");
      if (!ctx) throw new Error("The PDF drawing surface is unavailable.");
      const background = doc.defaultView!.getComputedStyle(doc.body).backgroundColor;
      for (const [i, { top, bottom }] of pages.entries()) {
        const slice = await html2canvas(content, { y: top, height: bottom - top, width: WIDTH - 2 * MARGIN,
          windowWidth: WIDTH, windowHeight: HEIGHT, scale: SCALE, scrollX: 0, scrollY: 0, backgroundColor: background, logging: false });
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, page.width, page.height);
        ctx.drawImage(slice, MARGIN * SCALE, MARGIN * SCALE);
        slice.width = slice.height = 1;
        for (const line of lines.filter(l => (l.top + l.bottom) / 2 >= top && (l.top + l.bottom) / 2 < bottom)) {
          runs.push({ page: i, s: line.s, x: (MARGIN + line.x) * SCALE, y: (MARGIN + line.bottom - top - line.px * .18) * SCALE, px: line.px * SCALE, w: line.w * SCALE });
        }
        for (const a of content.querySelectorAll("a[href]")) {
          const url = (a as HTMLAnchorElement).href;
          if (!/^https?:\/\//i.test(url)) continue;
          for (const r of a.getClientRects()) {
            const y = r.top - rect.top;
            if (y >= top && y < bottom) links.push({ page: i, url, x: (MARGIN + r.left - rect.left) * SCALE, y: (MARGIN + y - top) * SCALE, w: r.width * SCALE, h: r.height * SCALE });
          }
        }
        ctx.font = `${12 * SCALE}px system-ui`;
        ctx.fillStyle = "#a9b8ce";
        const footer = `IMD PICKS · ${notes.requestId.slice(0, 14)} · ${tr("Page {n} of {m}", { n: i + 1, m: pages.length })}`;
        ctx.fillText(footer, MARGIN * SCALE, (HEIGHT - MARGIN) * SCALE);
        images.push(Uint8Array.from(atob(page.toDataURL("image/jpeg", .92).split(",")[1]), c => c.charCodeAt(0)));
      }
      const bytes = pdfFrom(images, links, content.querySelector("h1")!.textContent || "IMD PICKS", page.width, page.height, runs);
      const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
      return { blob, url: URL.createObjectURL(blob), name: notes.fileName, bytes: blob.size, pages: pages.length };
    } finally { page.width = page.height = 1; }
  } finally { frame.remove(); }
}
