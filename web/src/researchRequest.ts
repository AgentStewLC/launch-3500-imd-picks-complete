import { keccak256, toHex } from "viem";
import type { Game, ResearchRequestData } from "./feed";
import type { Coupon } from "./stakeSlip";
import { leadFor, recheck, type LatencyStats, type PayCheck } from "./engine/deadline";
import { categoryForStakeUrl, findCategory, type SportsCategory } from "./sportsCatalog";

/** A research subject supplied by the customer, never a claim that a schedule feed verified it. */
export type ResearchRequestInput = {
  categoryId: string; competition: string; event: string; start: string; sourceUrl: string;
  market?: string; period?: string; selection?: string; line?: number; unit?: string; settlement?: string;
  decimalOdds?: number; observedAt?: string;
};

const DAY = 86_400_000;
const OPEN_MARKET = "Swarm chooses the best supported market";
const OPEN_PERIOD = "To be verified by the Swarm";
export const RESEARCH_QUESTION = "Independently verify and research these customer-supplied events and requested markets; explain insufficient evidence instead of guessing.";
const TEXT_LIMITS = { competition: 100, event: 240, market: 160, period: 80, selection: 160, unit: 40, settlement: 200 } as const;
const clean = (s: string) => s.normalize("NFC").trim().replace(/\s+/gu, " ");
const hasText = (s: unknown): s is string => typeof s === "string" && !!s.trim();
const unsafeText = /[\u0000-\u001f\u007f\[\]|]|https?:\/\/|[\w.+-]+@[\w.-]+\.\w{2,}|0x[a-f0-9]{40}/i;
const PRIVATE_PARAM = /^(?:access[-_]?token|refresh[-_]?token|token|secret|password|passwd|authorization|auth|api[-_]?key|key|signature|sig|session(?:id)?|jwt|credential|code|sid|betid|iid)$/i;

/** Strict ISO calendar validation: Date.parse alone silently rolls dates such as February 30 into March. */
function isoTime(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(x => Number(x ?? 0));
  if (year < 2000 || month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate() || hour > 23 || minute > 59 || second > 59) return null;
  const offset = m[8];
  if (offset !== "Z" && (offset === "-00:00" || Number(offset.slice(1, 3)) > 14 || Number(offset.slice(4)) > 59 || (Number(offset.slice(1, 3)) === 14 && Number(offset.slice(4)) !== 0))) return null;
  const ms = Date.parse(value.trim());
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** A public source reference only. This function never fetches the URL or asserts its contents were verified. */
function sourceUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length > 600 || /[\u0000-\u0020\u007f]/.test(value.trim())) return null;
  try {
    const u = new URL(value.trim());
    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (u.protocol !== "https:" || u.username || u.password || u.port || !host.includes(".") || /[:\[\]]/.test(host) || /^[\d.]+$/.test(host)
      || /(?:^|\.)(?:localhost|local|internal|intranet|home|lan|test|invalid|onion)$/.test(host)) return null;
    for (const [key] of u.searchParams) if (PRIVATE_PARAM.test(key)) return null;
    if (/(?:^|[?&#])(?:token|auth|session|password|secret|signature|api[-_]?key)=/i.test(u.hash)) return null;
    if (/^(?:www\.)?stake\.com$/.test(host)) {
      let path = u.pathname;
      for (let i = 0; i < 2; i++) path = decodeURIComponent(path);
      if (/(?:^|\/)(?:accounts?|users?|profiles?|settings|login|log-in|signin|sign-in|sign_in|signup|sign-up|register|wallet|transactions?|payments?|deposits?|withdrawals?|withdraw|my-bets|bets?|bet-slip|betslip|receipts?|bet-history)(?:\/|$)/i.test(path)
        || /^(?:bet|login|signin|signup|account|wallet|deposit|withdrawal)$/i.test(u.searchParams.get("modal") ?? "")) return null;
    }
    // Tracking is irrelevant to the event identity and must not reach a public research request.
    for (const key of [...u.searchParams.keys()]) if (/^utm_/i.test(key) || /^(?:fbclid|gclid|msclkid)$/i.test(key)) u.searchParams.delete(key);
    u.hostname = host;
    u.searchParams.sort();
    return u.href;
  } catch { return null; }
}

/** A broad category may contain a narrower source category, but different disciplines must not be conflated. */
function categoryContains(parent: SportsCategory, child: SportsCategory): boolean {
  if (parent.id === child.id) return true;
  if ((parent.kind ?? "sport") !== (child.kind ?? "sport")) return false;
  if (parent.id === "ice-hockey") return child.sportId === "hockey";
  if (parent.id === "motorsports") return child.sportId === "motorsports";
  if (parent.id === "rugby") return child.sportId === "rugby" || child.sportId === "rugby-sevens";
  if (parent.id === "esports") return child.kind === "esport";
  if (parent.id === "simulated-reality") return child.kind === "simulation";
  return false;
}

export function validateResearchRequest(input: ResearchRequestInput, now = Date.now(), stats?: LatencyStats | null): string[] {
  const errors: string[] = [];
  if (!input || typeof input !== "object" || !Number.isFinite(now)) return ["The research request could not be read."];
  const category = typeof input.categoryId === "string" ? findCategory(input.categoryId) : undefined;
  if (!category) errors.push("Choose a sports or esports category.");
  for (const field of ["competition", "event"] as const) {
    const value = input[field];
    if (!hasText(value)) errors.push(`Enter the ${field === "event" ? "event name" : "competition"}.`);
    else if (value.length > TEXT_LIMITS[field] || unsafeText.test(value) || (field === "competition" && /[;=]/.test(value))) errors.push(`The ${field} must be one plain-text line of at most ${TEXT_LIMITS[field]} characters.`);
  }
  const start = isoTime(input.start);
  if (!start) errors.push("Enter a valid event start with an explicit timezone.");
  else {
    const ms = Date.parse(start);
    if (!(ms - now > leadFor(1, stats, now).leadMin * 60_000)) errors.push("The stated event start is outside the pregame research window.");
    if (ms - now > 365 * DAY) errors.push("The stated event start must be within the next 365 days.");
  }
  const source = sourceUrl(input.sourceUrl);
  if (!source) errors.push("Use a public HTTPS event or source URL without credentials, private addresses, or account/access tokens.");
  const sourceCategory = source ? categoryForStakeUrl(source) : undefined;
  if (category && sourceCategory && !categoryContains(category, sourceCategory) && !categoryContains(sourceCategory, category))
    errors.push(`The selected category ${category.name} conflicts with the ${sourceCategory.name} source page. Choose the matching category or correct the event link.`);
  const custom = hasText(input.selection);
  if (custom && !hasText(input.market)) errors.push("Enter the exact market for your selection.");
  if (custom && !hasText(input.period)) errors.push("Enter the market period, such as full match, first set, or map 1.");
  for (const field of ["market", "period", "selection", "unit", "settlement"] as const) {
    const value = input[field];
    if (value !== undefined && (typeof value !== "string" || value.length > TEXT_LIMITS[field] || unsafeText.test(value))) errors.push(`The ${field} must be one plain-text line of at most ${TEXT_LIMITS[field]} characters.`);
  }
  if (input.line !== undefined && (typeof input.line !== "number" || !Number.isFinite(input.line) || Math.abs(input.line) > 1_000_000)) errors.push("Enter a finite numeric market line.");
  if (input.decimalOdds !== undefined && (typeof input.decimalOdds !== "number" || !Number.isFinite(input.decimalOdds) || input.decimalOdds <= 1 || input.decimalOdds > 1_000_000)) errors.push("Copied decimal odds must be greater than 1 and at most 1,000,000.");
  if (input.decimalOdds !== undefined && !input.observedAt) errors.push("Enter when you observed the copied odds.");
  if (input.observedAt !== undefined) {
    const at = isoTime(input.observedAt);
    if (!at || Date.parse(at) > now + 60_000) errors.push("The copied-odds observation time must include a timezone and cannot be in the future.");
    if (input.decimalOdds === undefined) errors.push("An odds observation time needs a copied decimal price.");
  }
  if (!custom && (input.line !== undefined || input.decimalOdds !== undefined || hasText(input.unit) || hasText(input.settlement))) errors.push("Choose a selection before adding a line, settlement rule, or copied price.");
  return errors;
}

function requestGame(input: ResearchRequestInput): Game {
  const category = findCategory(input.categoryId)!;
  const selection = clean(input.selection ?? "");
  const research: ResearchRequestData = {
    categoryId: category.id, categoryName: category.name, categoryKind: category.kind ?? "sport",
    sourceUrl: sourceUrl(input.sourceUrl)!, market: selection ? clean(input.market!) : OPEN_MARKET,
    period: selection ? clean(input.period!) : OPEN_PERIOD, selection,
    ...(input.line !== undefined ? { line: Object.is(input.line, -0) ? 0 : input.line } : {}),
    ...(hasText(input.unit) ? { unit: clean(input.unit) } : {}),
    ...(hasText(input.settlement) ? { settlement: clean(input.settlement) } : {}),
    ...(input.decimalOdds !== undefined ? { decimalOdds: input.decimalOdds, observedAt: isoTime(input.observedAt)! } : {}),
  };
  const competition = clean(input.competition), label = clean(input.event), start = isoTime(input.start)!;
  const path = `research/${category.sportId}`;
  const espnId = "r-" + keccak256(toHex(JSON.stringify({ version: 1, path, competition, label, start, research }))).slice(2);
  return { key: `${path}:${espnId}`, espnId, league: { id: 0, sport: category.sportId, name: competition, path, teams: false },
    label, title: label, start, competitors: [], source: "Customer-supplied research request", research };
}

function pickText(data: ResearchRequestData): string {
  return data.selection ? [data.market, data.selection, data.line !== undefined ? String(data.line) : "", data.unit, data.period, data.settlement].filter(Boolean).join(" · ") : OPEN_MARKET;
}

/** One real event is priced once, even if its source, category alias, requested market or copied price differs. */
export function researchEventIdentity(input: Pick<ResearchRequestInput, "categoryId" | "competition" | "event" | "start">): string | null {
  if (!input || typeof input.categoryId !== "string" || !hasText(input.competition) || !hasText(input.event)) return null;
  const category = findCategory(input.categoryId), start = isoTime(input.start);
  if (!category || !start) return null;
  const label = (s: string) => clean(s).normalize("NFKC").toLowerCase();
  return JSON.stringify([category.sportId, label(input.competition), label(input.event), start]);
}

export function makeResearchCoupon(inputs: ResearchRequestInput[], now = Date.now(), stats?: LatencyStats | null): Coupon | null {
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > 14 || inputs.some(x => validateResearchRequest(x, now, stats).length)) return null;
  if (new Set(inputs.map(researchEventIdentity)).size !== inputs.length) return null;
  const coupon = researchTemplate(inputs);
  const { games } = coupon;
  if (new Set(games.map(g => g.key)).size !== games.length || recheck(games, stats, now).eligible.length !== games.length) return null;
  return coupon;
}

/** Stable metadata for a known listing. A template alone never establishes order eligibility. */
export function researchTemplate(inputs: ResearchRequestInput[]): Coupon {
  const games = inputs.map(requestGame).sort((a, b) => a.key.localeCompare(b.key));
  return { mode: "research", games, question: RESEARCH_QUESTION, picks: Object.fromEntries(games.map(g => [g.key, pickText(g.research!)])) };
}

/** Detect provenance even if a caller drops the Coupon mode. It must never enter the scheduled-payment branch. */
export const isResearchGame = (game: Pick<Game, "league" | "espnId" | "research">): boolean => !!game.research || /^research\//i.test(game.league?.path ?? "") || /^r-[a-f0-9]{64}$/i.test(game.espnId ?? "");

const stableJson = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => v && typeof v === "object" && !Array.isArray(v)
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);

export const sameResearchDetails = (a: Game, b: Game) => stableJson(a) === stableJson(b);

/** Preserve all supplied details when editing or checking a saved event. */
export function researchInputOf(g: Game): ResearchRequestInput | undefined {
  if (!g?.research || !g.league || typeof g.research !== "object") return undefined;
  const d = g.research;
  return { categoryId: d.categoryId, competition: g.league.name, event: g.label, start: g.start, sourceUrl: d.sourceUrl,
    market: d.market, period: d.period, selection: d.selection, line: d.line, unit: d.unit, settlement: d.settlement, decimalOdds: d.decimalOdds, observedAt: d.observedAt };
}

/** Reconstruct the entire coupon from its attributed fields; mutated IDs, prices, sources, or mixed modes fail closed. */
export function validateResearchCoupon(coupon: Coupon, now = Date.now(), stats?: LatencyStats | null): string[] {
  if (!coupon || coupon.mode !== "research" || !Array.isArray(coupon.games) || coupon.games.length < 1 || coupon.games.length > 14) return ["Use a separate unlisted-event research request with 1–14 events."];
  const inputs: ResearchRequestInput[] = [];
  const errors: string[] = [];
  coupon.games.forEach((g, i) => {
    if (!g || !g.research || typeof g.research !== "object" || !g.league || g.odds !== undefined) { errors.push(`Event ${i + 1}: scheduled and customer-supplied events cannot be mixed.`); return; }
    const input = researchInputOf(g)!;
    inputs.push(input);
    errors.push(...validateResearchRequest(input, now, stats).map(e => `Event ${i + 1}: ${e}`));
  });
  if (errors.length) return errors;
  if (new Set(inputs.map(researchEventIdentity)).size !== inputs.length) return ["This event is already in the request. Edit the existing event instead of adding another market or source as a second event."];
  const rebuilt = makeResearchCoupon(inputs, now, stats);
  if (!rebuilt) return ["The request contains a duplicate event or is outside the research window for this selection size."];
  if (stableJson(coupon) !== stableJson(rebuilt)) return ["The research details changed. Rebuild and review the request before paying."];
  return [];
}

/** Pure research-mode equivalent of the scheduled prepayment check; this validates inputs, never a live fixture. */
export function recheckResearchCoupon(coupon: Coupon, now = Date.now(), stats?: LatencyStats | null): PayCheck<Game> {
  const errors = validateResearchCoupon(coupon, now, stats);
  if (errors.length) return { status: "unavailable", unavailable: errors, eligible: [], excluded: [], removed: [], moved: [], changed: true, lead: leadFor(Math.max(1, coupon?.games?.length ?? 1), stats, now) };
  return { ...recheck(coupon.games, stats, now), status: "ok", unavailable: [], removed: [], moved: [], changed: false };
}
