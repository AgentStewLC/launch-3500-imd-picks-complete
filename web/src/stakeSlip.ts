import type { Game } from "./feed";

export type SlipLine = {
  fixture: string; pick: string; started?: boolean; start?: number; key?: string;
  day?: string; receipt?: boolean; excluded?: boolean; swarmPick?: boolean; manual?: boolean;
};
export type Coupon = { mode?: "scheduled" | "research"; games: Game[]; question: string; picks: Record<string, string> };

export function stakeLink(text: string): string | null {
  const raw = text.trim().replace(/^(?:sports?\s+bet\s+id|bet\s+id|id\s+du\s+pari)\s*[:#]?\s*/i, "");
  const digits = raw.replace(/[\s\u202f]/g, "");
  const value = /^\d{6,20}$/.test(digits) ? "sport:" + digits : raw;
  let iid: string | null = value;
  let betId: string | null = null;
  if (!/^sport:\d{1,20}$/.test(value)) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || !["stake.com", "www.stake.com"].includes(url.hostname) ||
          url.username || url.password || url.port || !/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?sports(?:\/home)?\/?$/i.test(url.pathname)) return null;
      iid = url.searchParams.get("iid");
      betId = url.searchParams.get("betId");
      if ((iid && !/^sport:\d{1,20}$/.test(iid)) || (betId && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(betId)) || (!iid && !betId)) return null;
    } catch { return null; }
  }
  const params = new URLSearchParams({ modal: "bet" });
  if (iid) params.set("iid", iid);
  if (betId) params.set("betId", betId);
  return "https://stake.com/sports/home?" + params;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const numeric = /^[-+]?\d+(?:[.,]\d+)?$/;
const odds = /^(?:\d+[.,]\d{1,3}|[+-]\d{3,4})$/;
const started = /^(?:en direct|live|gagné|perdu|won|lost|settled|réglé|terminé|final|ended|annulé|void)$/i;
const footer = /^(?:mise|stake|payout|paiement|add to betslip|ajouter au bulletin de pari)$/i;
const header = /^(?:copier|copy|sports|pari|bet|caché|hidden)$/i;
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
export const safePick = (s: string) => !!s.trim() && s.length <= 140 && !/(?:https?:|www\.|sport:\d|[\r\n|]|[$€£]|0x[a-f0-9]{40}|[\w.+-]+@[\w.-]+\.\w{2,})/i.test(s);
const eventText = (s: string) => /\p{L}/u.test(s) && !header.test(s) && !footer.test(s);

const months = [["jan","janv"],["feb","fev","fevr"],["mar","mars"],["apr","avr"],["may","mai"],["jun","juin"],["jul","juil"],["aug","aout"],["sep","sept"],["oct"],["nov"],["dec"]];
function receiptDay(lines: string[]) {
  for (const s of lines) {
    const words = fold(s).split(" ");
    const month = months.findIndex(names => words.some(w => names.includes(w)));
    const day = words.find(w => /^\d{1,2}$/.test(w) && +w >= 1 && +w <= 31);
    if (month >= 0 && day) return (month + 1) + "-" + Number(day);
  }
}

// Printed and copied Stake receipts place the outcome, market and decimal price before each fixture.
export function readSlip(text: string): SlipLine[] {
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean);
  if (/^stake\.?$/i.test(lines[0] ?? "")) lines.shift();
  const stop = lines.findIndex(s => footer.test(s));
  const body = stop < 0 ? lines : lines.slice(0, stop);
  if (body.some(s => s.includes("|"))) {
    return body.map(s => {
      const separator = s.indexOf("|");
      return separator < 0 ? { fixture: s, pick: "" } : { fixture: s.slice(0, separator).trim(), pick: s.slice(separator + 1).trim() };
    });
  }
  const heads: number[] = [];
  for (let i = 2; i < body.length; i++) {
    if (odds.test(body[i]) && eventText(body[i - 1]) && eventText(body[i - 2]) &&
        !/sélections?|leg multi|parlay|combiné/i.test(body[i - 1]) && !/^\d/.test(body[i - 2])) heads.push(i);
  }
  return heads.flatMap((i, n) => {
    const block = body.slice(i + 1, n + 1 < heads.length ? heads[n + 1] - 2 : body.length);
    const teams = block.filter(s => eventText(s) && !started.test(s) && !numeric.test(s) && !/^\d+[ :/.-]/.test(s));
    const names = teams.slice(-2);
    return [{ fixture: names.length === 2 ? names.join(" vs ") : "", pick: body[i - 1] + " · " + body[i - 2], receipt: true, day: receiptDay(block),
      started: block.some(s => started.test(s)) || block.slice(-2).length === 2 && block.slice(-2).every(s => /^\d+$/.test(s)) }];
  });
}

export function statedLegCount(text: string): number | undefined {
  const count = /(?:combiné à\s+(\d+)\s+sélections?|\b(\d+)[ -]leg(?:s)?\s+(?:same game )?multi)/i.exec(text);
  return count ? Number(count[1] || count[2]) : undefined;
}

export function receiptLinks(html: string): Map<string, number> {
  const result = new Map<string, number>();
  // Template contents stay inert and never load the clipboard's embedded resources.
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const a of template.content.querySelectorAll("a[href]")) {
    try {
      const url = new URL(a.getAttribute("href")!, "https://stake.com");
      const timestamp = /\/(\d{13})-[^/]+\/?$/.exec(url.pathname)?.[1];
      const name = fold(a.textContent || "");
      if (url.origin === "https://stake.com" && timestamp && name) result.set(name, result.has(name) && result.get(name) !== +timestamp ? 0 : +timestamp);
    } catch { /* Not a fixture link. */ }
  }
  return result;
}
export function receiptTime(fixture: string, refs: Map<string, number>) {
  const times = fixture.split(" vs ").map(s => refs.get(fold(s)));
  return times.length === 2 && times[0] && times[0] === times[1] ? times[0] : undefined;
}
export function matchingGames(line: SlipLine, schedule: Game[]) {
  if (line.started) return [];
  const fixture = " " + fold(line.fixture) + " ";
  return schedule.filter(g => matchesDate(line, g) &&
    (fold(line.fixture) === fold(g.label) || g.competitors.length === 2 && g.competitors.every(c => {
      const name = fold(c.name);
      return name && fixture.includes(" " + name + " ");
    })));
}

export function matchesDate(line: SlipLine, game: Game) {
  const date = new Date(game.start);
  if (line.start) return Math.abs(date.getTime() - line.start) < 60_000;
  return !line.day || line.day === (date.getMonth() + 1) + "-" + date.getDate();
}

/** A partial team name suggests fixtures. Only the user may choose one of them. */
export function suggestedGames(text: string, schedule: Game[]) {
  const words = new Set(fold(text).split(" ").filter(w => w.length >= 3 && !/^(the|city|united|total|over|under|plus|moins|win|and|les|des|real|club)$/.test(w)));
  const score = (g: Game) => g.competitors.reduce((n,c) => n + fold(c.name).split(" ").filter(w => words.has(w)).length,0);
  return schedule.map(g=>({g, n:score(g)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n || Date.parse(a.g.start)-Date.parse(b.g.start)).map(x=>x.g);
}

export function readIdeas(text: string): SlipLine[] {
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean);
  if (!lines.length || lines.length > 14 || lines.some(l => !safePick(l) || !/\p{L}{2}/u.test(l) || footer.test(l) || header.test(l) || /\b(?:payout|username|stake:|receipt|bet id|mise:|sélections?|selections?)\b/i.test(l))) return [];
  return lines.map(l => {
    const pairOnly = /\s(?:vs\.?|at|contre|@)\s/i.test(l) && !/(?:[+\-\d]|\b(?:over|under|win|gagne|handicap|total|moneyline|draw|nul)\b)/i.test(l);
    return {fixture:l, pick:pairOnly ? "" : l, swarmPick:pairOnly};
  });
}

export type ReviewRow = { line: SlipLine; game?: Game; state: "ready" | "excluded" | "closed" | "match" | "pick" };
export function reviewSlip(lines: SlipLine[], schedule: Game[], locked: (g: Game, count: number) => boolean): ReviewRow[] {
  const rows: ReviewRow[] = lines.map(line => {
    if (line.started || (line.start && line.start <= Date.now())) return {line, state:"closed"};
    const exact = line.key || line.manual ? [] : matchingGames(line, schedule);
    const game = line.key ? schedule.find(g => g.key === line.key && matchesDate(line,g)) :
      exact.length === 1 && (!line.receipt || line.start || line.day) ? exact[0] : undefined;
    if (!game) return {line, state:line.excluded ? "excluded" : "match"};
    if (game.unconfirmed || game.mlbOnly || locked(game,1)) return {line,game,state:"closed"};
    if (line.excluded) return {line,game,state:"excluded"};
    return {line,game,state:line.swarmPick || safePick(line.pick) ? "ready" : "pick"};
  });
  // Start with the latest fixtures so adding a nearly locked game never closes the rest of the slip.
  const games = [...new Map(rows.filter(r => r.state==="ready" && r.game).map(r=>[r.game!.key,r.game!])).values()]
    .sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
  const selected = new Set<string>();
  for (const game of games) if (!locked(game,selected.size+1)) selected.add(game.key);
  for (const row of rows) if (row.state==="ready" && !selected.has(row.game!.key)) row.state="closed";
  return rows;
}
export function makeCoupon(lines: SlipLine[], schedule: Game[], update = ""): Coupon | null {
  if (!lines.length || lines.length > 14) return null;
  const byKey = new Map<string, Game>();
  const picks: Record<string, string> = {};
  for (const row of lines) {
    const game = schedule.find(g => g.key === row.key);
    if (!game || game.unconfirmed || row.started || row.excluded || !matchesDate(row,game) || (!row.swarmPick && !safePick(row.pick))) return null;
    byKey.set(game.key, game);
    const pick = row.swarmPick ? "Swarm's best pick requested" : clean(row.pick);
    picks[game.key] = picks[game.key] ? picks[game.key] + " / " + pick : pick;
  }
  const games = [...byKey.values()].sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const choices = games.map((g,i) => (i + 1) + "=" + picks[g.key]).join("; ");
  const note = clean(update).slice(0,180);
  return {games, picks, question: "Pick independently. Compare each Stake selection with your forecast; explain the weakest leg. Event numbers: " + choices + (note ? ". Verify this customer observation independently: " + note : "")};
}

export function shareSelection(rows: ReviewRow[], page: string) {
  const picks = rows.flatMap(r => r.state === "ready" && r.game ? [[r.game.key, Date.parse(r.game.start), r.game.label, r.line.swarmPick ? "" : r.line.pick]] : []);
  const url = new URL(page);
  url.hash = "/stake?" + new URLSearchParams({ picks: JSON.stringify(picks) });
  return url.href;
}

export function sharedSelection(hash: string): SlipLine[] {
  if (!hash.startsWith("#/stake?") || hash.length > 32000) return [];
  try {
    const data: unknown = JSON.parse(new URLSearchParams(hash.split("?")[1]).get("picks") || "null");
    if (!Array.isArray(data) || !data.length || data.length > 14) return [];
    const rows: SlipLine[] = [];
    for (const row of data) {
      if (!Array.isArray(row) || row.length !== 4) return [];
      const [key,start,fixture,pick] = row;
      if (typeof key !== "string" || !key.length || key.length > 160 || !Number.isSafeInteger(start) || start <= 0 ||
          typeof fixture !== "string" || !fixture.trim() || fixture.length > 240 || typeof pick !== "string" || (pick && !safePick(pick))) return [];
      rows.push({key,start,fixture,pick,swarmPick:!pick});
    }
    return rows;
  } catch { return []; }
}
