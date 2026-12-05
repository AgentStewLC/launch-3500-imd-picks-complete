/**
 * V17: paid research recovered from a Swarm job that stopped before delivery. The files are the job's own accepted
 * stage output, taken from its hash-verified submission bundle (api.imd.fun/bundles/<sha256>) and bundled with the site
 * under public/recovered/<jobId>/ with a manifest naming every hash. The browser re-hashes the file against the
 * manifest before showing it. Nothing is added: estimates, prices and verdicts are read from the file's own tables, and
 * anything the file does not state stays empty.
 */
import { outcomeKeyOf } from "./bestbet";
import { buildDoc, sameEvent, sentences, splitSides, type CanonPick, type DocEvent, type Known, type Link, type Price, type ReportDoc } from "./reportdoc";

export type RecoveryManifest = {
  schema: "imd-picks.recovery/1"; jobId: string; explorer: string; jobState: string; blockedReason: string; createdAt: string; blockedAt: string; recoveredAt: string;
  stage: { key: string; state: string; attempt: number; verdict: string; agentId: string; seat: string };
  bundle: { url: string; sha256: string; commit: string; treeHash: string }; workRecord: string;
  files: Record<string, { path: string; gitBlob: string; sha256: string }>;
  events: (Known & { league: string; start: string })[]; status: "partial"; note: string;
};
/** Jobs whose paid research this build carries. Looked up by the order page when the job API reports blocked/failed. */
export const RECOVERED: Record<string, { file: string }> = { "2ca87b37-1f36-4fad-a9c5-abc236b42cdf": { file: "research.md" } };
export const recoveredHref = (jobId: string) => (RECOVERED[jobId.toLowerCase()] ? `#/recovered/${jobId.toLowerCase()}` : null);

const num = (s?: string) => { const m = /[-−]?\d*\.?\d+/.exec((s ?? "").replace(/−/g, "-")); return m ? Number(m[0].replace("−", "-")) : undefined; };
const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((x) => x.trim());
function table(lines: string[], headRe: RegExp) {
  const i = lines.findIndex((l) => /^\s*\|/.test(l) && headRe.test(l));
  if (i < 0) return null;
  const head = cells(lines[i]).map((x) => x.toLowerCase());
  const rows: string[][] = [];
  for (let j = i + 2; j < lines.length && /^\s*\|/.test(lines[j]); j++) rows.push(cells(lines[j]));
  return { head, rows, col: (re: RegExp) => head.findIndex((h) => re.test(h)) };
}
/** "FLA" names "Florida Panthers" when its letters appear in order and it starts the name; only a unique match counts. */
export function sideOf(abbr: string, sides: string[]) {
  const a = abbr.toLowerCase();
  const hits = sides.filter((s) => { const x = s.toLowerCase(); if (x[0] !== a[0]) return false; let k = 0; for (const ch of x) if (ch === a[k]) k++; return k === a.length; });
  return hits.length === 1 ? hits[0] : undefined;
}
const bullet = (md: string, label: RegExp) => md.split("\n").map((l) => l.trim()).find((l) => label.test(l))?.replace(/^[-*]\s*\*\*[^*]+\*\*:?\s*/, "");

/** Fills one event card from the stage-1 section: estimates (with the matching observed quote), primary, verdict, notes, links. */
export function enrichStage1(e: DocEvent, day: string, winnerMethod?: string, sourceUrls: Map<string, string> = new Map()): DocEvent {
  const lines = e.md.split("\n");
  const est = table(lines, /my p/i), quotes = table(lines, /\|\s*market\s*\|\s*selection\s*\|\s*book/i);
  const qrows = quotes ? quotes.rows.map((r) => ({ market: r[quotes.col(/^market/)] ?? "", sel: r[quotes.col(/^selection/)] ?? "", book: r[quotes.col(/^book/)], dec: num(r[quotes.col(/^decimal/)]), at: r[quotes.col(/time/)], line: r[quotes.col(/^line/)], period: r[quotes.col(/^period/)], rule: r[quotes.col(/^settlement/)] })) : [];
  const attempts = lines.filter(l => /^\|\s*odds\s*\|/i.test(l)).map(cells).filter(r => r[4]?.toLowerCase() === "found");
  const prices: Price[] = [];
  let mlRange: [number, number] | undefined;
  for (const r of est?.rows ?? []) {
    const sel = r[est!.col(/selection/)] ?? "", pc = r[est!.col(/my p/)] ?? "";
    const p = num(pc); if (p === undefined || p > 1) continue;
    const iv = /\(([\d.]+)\s*(?:to|–|-)\s*([\d.]+)\)/.exec(pc);
    const range = iv ? [Number(iv[1]), Number(iv[2])] as [number, number] : undefined;
    const ml = /^(\w+)\s+ML$/i.exec(sel), tot = /^(Over|Under)\s+([\d.]+)/i.exec(sel), spr = /^(\w+)\s+([+-−]\d+(?:\.\d+)?)/.exec(sel);
    const team = (x: string) => sideOf(x, e.sides) ?? x;
    const market = ml ? "Moneyline" : tot ? "Total" : spr ? "Puck line" : "Other";
    const outcome = ml ? team(ml[1]) : tot ? `${tot[1]} ${tot[2]}` : spr ? `${team(spr[1])} ${spr[2].replace("−", "-")}` : sel;
    const line = tot ? Number(tot[2]) : spr ? Number(spr[2].replace("−", "-")) : undefined;
    const implied = num(r[est!.col(/implied/)]), ev = num(r[est!.col(/^ev/)]);
    // The observed quote is attached only when its break-even equals the implied price this row was computed against.
    const q = implied === undefined ? undefined : qrows.find((x) => x.dec && Math.abs(1 / x.dec - implied) < 0.006 && (ml ? /^ML/i.test(x.market) && x.sel.toUpperCase() === ml[1].toUpperCase() : tot ? /^total/i.test(x.market) && x.sel.toLowerCase() === outcome.toLowerCase() : spr ? /^spread/i.test(x.market) && x.sel.toUpperCase().startsWith(spr[1].toUpperCase()) : false));
    if (ml && team(ml[1]) !== ml[1] && range && /primary forecast is (\w+)/i.exec(e.md)?.[1]?.toUpperCase() === ml[1].toUpperCase()) mlRange = range;
    const sourceRows = q && attempts.filter(r => r[3] === q.at && (r[1] === q.book ||
      r[1] === q.book + (ml ? " ML" : " totals/spread")));
    const ref = sourceRows?.length === 1 ? sourceRows[0][2] : undefined;
    const url = ref && (/^https?:\/\//.test(ref) ? ref : sourceUrls.get(ref));
    prices.push({ market, line, outcome, url, probability: p, range, implied, ev, prop: false, book: q?.book, decimal: q?.dec, at: q?.at ? `${day}T${q.at.replace(/Z?$/, "Z")}` : undefined, period: q?.period, rule: q?.rule });
  }
  const pf = /primary forecast is (\w+) to win at (0?\.\d+)/i.exec(e.md);
  const primary = pf ? { selection: sideOf(pf[1], e.sides) ?? pf[1], market: "Moneyline", probability: Number(pf[2]), range: mlRange, kind: "moneyline" } : e.primary;
  const pv = bullet(e.md, /^[-*]\s*\*\*Preliminary verdict/i);
  const risk = bullet(e.md, /^[-*]\s*\*\*Main risk/i);
  // A stage-one verdict can name a winner and a lean on a different market.
  const declared = pf && prices.find(p => p.market === "Moneyline" && p.outcome === primary?.selection && p.probability === Number(pf[2]));
  const lean = pv?.match(/\blean(?: on)? (Over|Under) (\d+(?:\.\d+)?)/i);
  const alternate = lean && prices.find(p => p.market === "Total" && p.outcome.toLowerCase() === (lean[1] + " " + lean[2]).toLowerCase());
  const candidateAt = lines.findIndex(l => /^- \*\*Best value candidate/i.test(l));
  const candidate = candidateAt >= 0 ? lines[candidateAt] : "";
  const caveat = alternate && candidate.toLowerCase().includes(alternate.outcome.toLowerCase())
    ? lines.slice(candidateAt + 1, candidateAt + 3).filter(l => /^\s+- /.test(l)).map(l => l.trim().replace(/^-\s*/, "")).join(" ") : undefined;
  const fromRow = (row: Price, rank: number, why?: string): CanonPick => ({
    rank, key: outcomeKeyOf(row), market: row.market, selection: row.outcome, line: row.line, period: row.period,
    rule: row.rule, p: row.probability!, range: row.range, book: row.book, decimal: row.decimal, at: row.at, url: row.url,
    implied: row.implied, ev: row.ev, evStated: row.ev !== undefined, why,
  });
  const ranks = lines.filter(l => /^\|\s*opponent quality\s*\|\s*checked\s*\|/i.test(l)).map(cells);
  const context = risk ? "Main risk: " + risk : ranks.length === 1 ? ranks[0][2] : undefined;
  const picks = declared ? [fromRow(declared, 1, [winnerMethod, context].filter(Boolean).join(" ")),
    ...(alternate ? [fromRow(alternate, 2, caveat)] : [])] : [];
  const notes = [
    ...(bullet(e.md, /^[-*]\s*\*\*Highest probability/i) ? [{ label: "Highest probability", text: bullet(e.md, /^[-*]\s*\*\*Highest probability/i)! }] : []),
    ...(bullet(e.md, /^[-*]\s*\*\*Best value/i) ? [{ label: "Best value", text: bullet(e.md, /^[-*]\s*\*\*Best value/i)! }] : []),
    ...(pv ? [{ label: "Stage 1 preliminary verdict (unverified)", text: pv }] : []),
  ];
  const seen = new Set<string>();
  const links: Link[] = [...e.md.matchAll(/https?:\/\/[^\s|)`<>]+/g)].map((m) => m[0]).filter((u) => !seen.has(u) && !!seen.add(u)).map((url) => ({ label: new URL(url).hostname.replace(/^www\./, ""), url, at: day, scope: "event" as const }));
  return {
    ...e, primary, prices: prices.length ? prices : e.prices,
    canon: pf ? { source: "markdown", picks } : e.canon,
    // Stage 1 recommended zero betting legs and stage 2 never verified anything: no wager, forecast still shown.
    verdict: "no-pick", verdictText: `No wager: stage-1 research only, not verified${pv ? `. Preliminary: ${pv}` : ""}`,
    notes: [...notes, ...e.notes], sources: [...e.sources, ...links.filter((l) => !e.sources.some((s) => s.url === l.url))],
    topics: { ...e.topics, risks: [...(risk ? [risk] : []), ...e.topics.risks] },
  };
}

/** The recovered stage-1 research as a report document for the existing dashboard and PDF. */
export function recoveredDoc(md: string, man: Pick<RecoveryManifest, "events" | "recoveredAt">): ReportDoc {
  const doc = buildDoc(md, [], { known: man.events });
  const day = /access times UTC, (\d{4}-\d{2}-\d{2})/.exec(md)?.[1] ?? man.recoveredAt.slice(0, 10);
  const sourceUrls = new Map<string, string>();
  for (const line of md.split("\n").filter(l => /^\| S\d+ \|/.test(l))) {
    const [id, , ref] = cells(line);
    const url = ref?.match(/^`?(https?:\/\/[^\s`|]+)/)?.[1];
    if (url) sourceUrls.set(id, url);
  }
  const method = bullet(md, /^[-*]\s*\*\*Winner:/i);
  const winnerMethod = method && sentences(method)[0];
  const events = doc.events.map((e) => {
    const k = man.events.find((x) => sameEvent(x.label, e.label) || splitSides(x.label).every((s) => e.sides.some((y) => sameEvent(y, s))));
    return enrichStage1({ ...e, league: e.league ?? k?.league, start: e.start ?? k?.start, espnId: e.espnId ?? k?.espnId }, day, winnerMethod, sourceUrls);
  });
  return { ...doc, events, problems: undefined, uncalibrated: true, gaps: [...(doc.gaps ?? []), "Stage 2 (verification and final report) did not run: the job was blocked before it started."] };
}

/** SHA-256 of the fetched text, hex, for the manifest check in the browser. */
export async function sha256Hex(text: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
