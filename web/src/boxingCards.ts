import type { ResearchRequestInput } from "./researchRequest";
import type { Searchable } from "./search";
import { fold } from "./sports.ts";

// Programme opening times published by the broadcaster or venue. Reconfirm the named bout and date in the live feed.
const goldCoast = "https://cbussuperstadium.com.au/events/wba-middleweight-world-title-fight--tszyu-vs-lara-1";
const cards = [
  { id: "boxing:openboxing:7280", names: ["Tyson Fury", "Anthony Joshua"], start: "2026-12-11T20:00:00.000Z", source: "https://www.netflix.com/tudum/features/tyson-fury-anthony-joshua-live-on-netflix" },
  { id: "boxing:openboxing:7281", names: ["Erislandy Lara", "Tim Tszyu"], start: "2026-12-13T00:00:00.000Z", source: goldCoast },
  { id: "boxing:openboxing:7282", names: ["Elnur Samedov", "Liam Wilson"], start: "2026-12-13T00:00:00.000Z", source: goldCoast },
];
const namesKey = (names: string[]) => names.map(n => n.trim().toLowerCase()).sort().join("|");
export function officialBoxingCard(id: string, participants: string[], sourceDay: string) {
  return cards.find(card => card.id === id && card.start.slice(0, 10) === sourceDay && namesKey(card.names) === namesKey(participants));
}

// Promoter listing without a feed ID. Keep its research identity even in a multi-event selection.
// The advertised main card is the conservative cutoff anchor, never a ring-walk estimate.
const fighters = ["Jake Paul", "Cédric Doumbé"];
export const featuredFight: ResearchRequestInput = {
  categoryId: "boxing", competition: "MVP Dubai (8-round cruiserweight, main card start)",
  event: fighters.join(" vs "), start: "2026-12-24T19:00:00.000Z",
  sourceUrl: "https://www.mostvaluablepromotions.com/jake-paul-vs-cedric-doumbe-prime-video-dazn-pay-per-view/",
};
export const fightListing: Searchable = {
  key: "mvp-dubai-20261224", label: featuredFight.event, title: "MVP Christmas Eve",
  league: { sport: "Boxing", name: "MVP Dubai", path: "research/boxing" },
  start: featuredFight.start, country: "United Arab Emirates", venue: "Coca-Cola Arena, Dubai, UAE",
  competitors: fighters.map(name => ({ name })),
};
export function sameFight(g: Searchable) {
  return g.league?.sport?.toLowerCase() === "boxing" && Array.isArray(g.competitors) && (g.startDate || g.start.slice(0, 10)) === featuredFight.start.slice(0, 10)
    && namesKey(g.competitors.map(c => fold(c.name))) === namesKey(fighters.map(fold));
}
export function isFeaturedRequest(g: { label: string; start: string; research?: { sourceUrl: string; categoryId: string; selection: string } }) {
  return g.label === featuredFight.event && g.start === featuredFight.start && g.research?.sourceUrl === featuredFight.sourceUrl
    && g.research.categoryId === "boxing" && !g.research.selection;
}
