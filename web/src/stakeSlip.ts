import type { Game } from "./feed";

export type SlipLine = { fixture: string; pick: string; started?: boolean; start?: number; key?: string };
export type Coupon = { games: Game[]; question: string; picks: Record<string, string> };

export function stakeLink(text: string): string | null {
  const value = text.trim();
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

// Printed and copied Stake receipts place the outcome, market and decimal price before each fixture.
export function readSlip(text: string): SlipLine[] {
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean);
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
    return [{ fixture: names.length === 2 ? names.join(" vs ") : "", pick: body[i - 1] + " · " + body[i - 2],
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
  return schedule.filter(g => (!line.start || Math.abs(Date.parse(g.start) - line.start) < 60_000) &&
    (fold(line.fixture) === fold(g.label) || g.competitors.length === 2 && g.competitors.every(c => {
      const name = fold(c.name);
      return name && fixture.includes(" " + name + " ");
    })));
}
export function makeCoupon(lines: SlipLine[], schedule: Game[]): Coupon | null {
  if (!lines.length || lines.length > 14) return null;
  const byKey = new Map<string, Game>();
  const picks: Record<string, string> = {};
  for (const row of lines) {
    const game = schedule.find(g => g.key === row.key);
    if (!game || game.unconfirmed || row.started || (row.start && Math.abs(row.start - Date.parse(game.start)) >= 60_000) || !safePick(row.pick)) return null;
    byKey.set(game.key, game);
    const pick = clean(row.pick);
    picks[game.key] = picks[game.key] ? picks[game.key] + " / " + pick : pick;
  }
  const games = [...byKey.values()].sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const choices = games.map((g,i) => (i + 1) + "=" + picks[g.key]).join("; ");
  return {games, picks, question: "Pick independently. Compare each Stake selection with your forecast; explain the weakest leg. Event numbers: " + choices};
}
