import { SPORTS_CATALOG } from "./sportsCatalog";
import type { SportId } from "./sports";

/** Licensed sports photography and original illustrations; see docs/PHOTO_CREDITS.md and the public photo credits. */
const PHOTOS: Readonly<Record<string, string>> = {
  NBA: "nba", NHL: "nhl", KHL: "khl-arena.png", NFL: "nfl", MLB: "mlb", Tennis: "tennis", Football: "football", UFC: "ufc-octagon",
  Cricket: "cricket", Golf: "golf", Motorsports: "motorsports", Rugby: "rugby", Volleyball: "volleyball", Boxing: "boxing", Esports: "esports",
  Floorball: "floorball", "Water polo": "water-polo", Handball: "handball", "Horse racing": "horse-racing", "Table tennis": "table-tennis", Badminton: "badminton", Darts: "darts", Snooker: "snooker",
};

/** Keep the photographed action visible in a wide category banner. */
const FOCUS: Readonly<Record<string, string>> = {
  NHL: "70% 30%", KHL: "65% 25%", UFC: "center 30%", NBA: "35% 35%", NFL: "center 50%", MLB: "70% 50%",
  Football: "75% 30%", Tennis: "52% 50%", Cricket: "65% 45%", Golf: "35% 55%", Motorsports: "center 60%",
  Rugby: "center 50%", Volleyball: "65% 45%", Boxing: "center 35%", Esports: "65% 45%", Floorball: "50% 55%",
  "Water polo": "45% 35%", Handball: "50% 40%", "Horse racing": "50% 50%", "Table tennis": "60% 45%",
  Badminton: "50% 45%", Darts: "62% 40%", Snooker: "40% 65%",
};

/** Only reuse the same sport's existing image; disciplines without photography use the general sports scene. */
const ART_LABEL: Partial<Record<SportId, string>> = {
  football: "Football", basketball: "NBA", "american-football": "NFL", baseball: "MLB", hockey: "NHL", mma: "UFC",
  tennis: "Tennis", cricket: "Cricket", golf: "Golf", motorsports: "Motorsports", rugby: "Rugby", "rugby-sevens": "Rugby",
  volleyball: "Volleyball", boxing: "Boxing", esports: "Esports", "sports-esports": "Esports", "simulated-sports": "Esports",
  floorball: "Floorball", "water-polo": "Water polo", handball: "Handball", "horse-racing": "Horse racing",
  "table-tennis": "Table tennis", badminton: "Badminton", darts: "Darts", snooker: "Snooker",
};
/** A league may have its own artwork without changing the broader sport or sibling leagues. */
const CATEGORY_ART: Readonly<Record<string, string>> = { khl: "KHL" };
const artLabel = (category: typeof SPORTS_CATALOG[number]) => CATEGORY_ART[category.id] || ART_LABEL[category.sportId] || "";

/** Keep existing WebP asset IDs stable; original illustrations retain their supplied image format. */
export const sportPhotoSrc = (file: string) => `./img/${file}${/\.(?:avif|jpe?g|png|webp)$/i.test(file) ? "" : ".webp"}`;

export const SPORT_PHOTOS: Readonly<Record<string, string>> = Object.freeze({ ...PHOTOS,
  ...Object.fromEntries(SPORTS_CATALOG.flatMap(category => [category.id, category.name, ...category.aliases]
    .map(label => [label, PHOTOS[artLabel(category)] || "hero"]))),
});
export const SPORT_BANNER_FOCUS: Readonly<Record<string, string>> = Object.freeze({ ...FOCUS,
  ...Object.fromEntries(SPORTS_CATALOG.flatMap(category => [category.id, category.name, ...category.aliases]
    .map(label => [label, FOCUS[artLabel(category)] || "center 50%"]))),
});
