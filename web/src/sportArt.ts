/** Existing licensed sports photography; see docs/PHOTO_CREDITS.md and the public photo credits. */
export const SPORT_PHOTOS: Readonly<Record<string, string>> = {
  NBA: "nba", NHL: "nhl", NFL: "nfl", MLB: "mlb", Tennis: "tennis", Football: "football", UFC: "ufc-octagon",
  Cricket: "cricket", Golf: "golf", Motorsports: "motorsports", Rugby: "rugby", Volleyball: "volleyball", Boxing: "boxing", Esports: "esports",
  Floorball: "floorball", "Water polo": "water-polo", Handball: "handball", "Horse racing": "horse-racing", "Table tennis": "table-tennis", Badminton: "badminton", Darts: "darts", Snooker: "snooker",
};

/** Keep the photographed action visible in a wide category banner. */
export const SPORT_BANNER_FOCUS: Readonly<Record<string, string>> = {
  NHL: "70% 30%", UFC: "center 30%", NBA: "35% 35%", NFL: "center 50%", MLB: "70% 50%",
  Football: "75% 30%", Tennis: "52% 50%", Cricket: "65% 45%", Golf: "35% 55%", Motorsports: "center 60%",
  Rugby: "center 50%", Volleyball: "65% 45%", Boxing: "center 35%", Esports: "65% 45%", Floorball: "50% 55%",
  "Water polo": "45% 35%", Handball: "50% 40%", "Horse racing": "50% 50%", "Table tennis": "60% 45%",
  Badminton: "50% 45%", Darts: "62% 40%", Snooker: "40% 65%",
};
