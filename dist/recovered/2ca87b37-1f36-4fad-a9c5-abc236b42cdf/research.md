# IMD PICKS: Stage 1 research, 4 NHL games starting 2026-12-04T00:00Z (Dec 3, 7 pm ET)

Research window: 2026-12-02T01:16Z to 01:35Z (UTC). That is about 47 hours before puck drop. **No starting goalie was confirmed for any game when this was written.** Everything below is a pre-game snapshot. Stage 2 must re-check goalies, injuries and prices close to the start.

## How to read this report

- **FACT**: a value read directly from the named source at the stated UTC time.
- **INFERENCE**: my own reasoning or model output. It is not a sourced fact.
- **GAP**: something I tried to get and could not, or did not try. The reason is given.
- **RUMOUR**: unconfirmed reporting. None was used to set a probability.

### Sources used for every event (access times UTC, 2026-12-02)

| id | Source | URL | Accessed |
|---|---|---|---|
| S1 | ESPN game summary JSON (records, injuries, last 5, H2H, goalie roster) | `https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=<id>` | 01:16:48Z |
| S2 | NHL official standings | https://api-web.nhle.com/v1/standings/now | 01:17:03Z |
| S3 | NHL official club schedule (rest days, travel) | `https://api-web.nhle.com/v1/club-schedule-season/<TEAM>/now` | 01:17:03Z |
| S4 | NHL official club stats (goalie SV%/GAA, top scorers) | `https://api-web.nhle.com/v1/club-stats/<TEAM>/now` | 01:17:03Z |
| S5 | NHL stats API team summary (PP%, PK%, shots for/against per game) | https://api.nhle.com/stats/rest/en/team/summary?cayenneExp=seasonId=20262027%20and%20gameTypeId=2 | 01:17:27Z |
| S6 | Kalshi moneyline markets, series KXNHLGAME | https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXNHLGAME&status=open | 01:17:27Z |
| S7 | Kalshi totals (KXNHLTOTAL) and spreads (KXNHLSPREAD) | `https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXNHLTOTAL` (same for KXNHLSPREAD) | 01:17:45Z |
| S8 | Polymarket event pages (moneyline, O/U 4.5 to 7.5) | `https://gamma-api.polymarket.com/events?slug=nhl-<a>-<h>-2026-12-03` | 01:18:03Z |
| S9 | FanDuel public NHL page JSON | https://sbapi.nj.sportsbook.fanduel.com/api/content-managed-page?page=CUSTOM&customPageId=nhl | 01:18:03Z |
| S10 | DraftKings public league JSON | https://sportsbook-nash.draftkings.com/api/sportscontent/dkusnj/v1/leagues/42133 | 01:17:27Z |
| S11 | Pinnacle guest API | https://guest.api.arcadia.pinnacle.com/0.1/leagues/1456/matchups | 01:17:27Z |
| S12 | MoneyPuck team and goalie CSVs (xG, GSAx) | https://moneypuck.com/moneypuck/playerData/seasonSummary/2026/regular/teams.csv | 01:17:27Z |
| S13 | Web search, news (each event lists its own query) | various, listed per event | ~01:20Z |

### Results that apply to every event

- **S9 FanDuel:** HTTP 200, but the page listed only the games on 2026-12-01/02 (for example FLA@NYI ML −310/+230). **None of the four Dec 3 games was listed.** Recorded as "not found" for each event.
- **S10 DraftKings:** HTTP 403. **S11 Pinnacle:** HTTP 403. **S12 MoneyPuck:** HTTP 403. I did not try to get around any of these blocks. Their prices are "not observed".
- **bet365, Stake, BET99, BetMGM, Betway:** not tried. They need a geo-located or logged-in browser session, and I do not bypass those. Their prices are "not observed".
- **Prices that were observed** came from two exchange or prediction markets: Kalshi (S6, S7) and Polymarket (S8).
  - These are two-sided order books, so I quote the **ask** (the price you pay to buy).
  - The price of the opposite side is 1 − the best bid.
  - Decimal odds = 1/ask. American odds are converted from decimal. Kalshi trading fees are not included.
- **Settlement rules (FACT, S6/S7 rule text):**
  - Kalshi moneyline: resolves on the game winner, which includes OT and shootout ("If X wins the … game").
  - Kalshi totals: "Goals scored during regulation and overtime count as normal. If the game is decided by a shootout, the shootout result will be recorded as one goal awarded to the winning team."
  - Kalshi spreads: "X wins by over N.5 goals", on the official final result.
  - **GAP:** I did not fetch Polymarket's rule text, so whether its O/U includes OT/SO is unverified there.
- **GSAx and 5v5 xG (required for hockey): GAP for every event.** MoneyPuck returned 403. I did not have time to try Natural Stat Trick or Evolving-Hockey. As substitutes I use goalie SV%/GAA (S4) and shots for/against per game (S5). These are weaker measures.
- **Participant identity check:** every player named below was confirmed on the stated team by two independent feeds: the ESPN roster/injury feed (S1) and the NHL club-stats feed (S4).
  - Several are on different teams than in earlier seasons, and both feeds agree on all of them. Examples: Bobrovsky on TOR, Hellebuyck on NJD, Markstrom on FLA, Brady Tkachuk on FLA, Gibson on DET.
  - Competition: NHL 2026-27 regular season (seasonId 20262027).
- **Note on dates:** S1's "last 5" list shows game dates in UTC, which is one day later than the local date for evening games. S3 shows local dates. The rest calculations below use S3.

### My probability method (INFERENCE, applies to all events)

- **Winner:** I start from each team's goal differential per game, split into home and road records (S2). I then adjust for goaltending (S4), special teams (S5), rest (S3) and confirmed absences (S1). The weights are subjective. **There is no fitted model and no back-test.**
- **Totals:** Poisson with λ = ((home GF/g + away GA/g) + (away GF/g + home GA/g)) / 2, adjusted for absences. A Poisson model **understates late empty-net goals and overdispersion**, so it leans slightly toward the under. My intervals are wide for that reason.
- **Spreads (−1.5):** INFERENCE that P(win by 2+) ≈ 0.62 × P(win) for NHL favourites. This is a heuristic I am asserting, not a sourced statistic.
- **Bias correction:** the record before this request was a 100% hit rate on 73.2% stated probability, but on only 2 value picks. That sample is far too small to show calibration. The Brier score of 0.180 and 4/7 most-probable calls suggest overconfidence is the bigger risk. I therefore keep intervals wide and do not raise stated probabilities.

---

## 1. Florida Panthers vs Toronto Maple Leafs

Florida Panthers (away) at Toronto Maple Leafs (home), Scotiabank Arena. ESPN event 401892843. Start 2026-12-04T00:00Z.

### (a) Attempts

| kind | source | URL | UTC time | result | reason |
|---|---|---|---|---|---|
| odds | Kalshi ML | S6 | 01:17:27Z | found | KXNHLGAME-26DEC03FLATOR |
| odds | Kalshi totals/spread | S7 | 01:17:45Z | found | thin book, open interest 0 on most lines |
| odds | Polymarket | https://gamma-api.polymarket.com/events?slug=nhl-fla-tor-2026-12-03 | 01:18:03Z | found | ML and O/U 4.5 to 7.5 |
| odds | FanDuel | S9 | 01:18:03Z | not found | Dec 3 game not yet listed on public page |
| odds | DraftKings | S10 | 01:17:27Z | blocked | HTTP 403; not bypassed |
| odds | Pinnacle | S11 | 01:17:27Z | blocked | HTTP 403; not bypassed |
| odds | ESPN pickcenter | S1 | 01:16:48Z | not found | `pickcenter` and `odds` arrays empty |
| odds | bet365/Stake/BET99/BetMGM/Betway | n/a | n/a | not permitted | needs geo/login session |
| injuries | ESPN injuries | https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892843 | 01:16:48Z | found | see factors |
| news | Web search "Maple Leafs Panthers December 3 2026 Tanev injury goalie" | https://www.tsn.ca/nhl/mark-masters-he-s-close-maple-leafs-are-missing-pronger-esque-presence-from-chris-tanev-1.2270125 | ~01:20Z | not found | results covered earlier seasons; no Dec 2026 report |
| lineups | ESPN goalie roster | S1 | 01:16:48Z | not found | roster only; no confirmed starter |
| stats | NHL standings/club stats/team summary | S2, S4, S5 | 01:17:03 to 01:17:27Z | found | |
| stats | MoneyPuck xG/GSAx | S12 | 01:17:27Z | blocked | HTTP 403 |
| other | NHL schedule (rest) | https://api-web.nhle.com/v1/club-schedule-season/FLA/now | 01:17:03Z | found | |

### Key facts

**Records and form**
- FLA: 15-9-3, 33 pts, GF 85, GA 78 in 27 GP. Road 8-5-3, last 10 6-3-1, current streak L1 (S2).
- TOR: 11-14-4, 26 pts, GF 90, GA 98 in 29 GP. **Home 5-10-2**, last 10 3-5-2 (S2).
- Last 5 (S1):
  - FLA: L 2-5 EDM, W 4-3 BUF, W 5-3 OTT, W 3-2 @WSH, L 1-2 TB.
  - TOR: L 3-4 CBJ, W 4-2 @NYI, W 3-1 @BOS, L 2-3 OT @PIT, W 3-2 PHI.

**Special teams and shots (S5)**
- FLA: PP 22.9%, PK 85.4%, 28.7 shots for / 25.2 against per game.
- TOR: PP 26.6%, PK 83.0%, 27.3 for / 28.9 against.

**Goalies (S4, season):** no starter confirmed.
- FLA: Markstrom 15 GS, .896, 2.58; Schmid 11 GS, .887.
- TOR: Bobrovsky 15 GS, 3-9, .879, 3.59; Stolarz 14 GS, 8-5, .907, 2.58.

**Injuries (S1, ESPN)**
- TOR: Chris Tanev (IR, lower body, posted 11-30), Cole McWard (IR), Miles Wood (IR), Marshall Rifai (IR), Max Domi (IR, back).
- FLA: Garnet Hathaway (out, lower body), Jonah Gadjovich (IR, neck).

**Schedule and H2H**
- FLA play at NYI on Dec 1 (it was live at 01:18Z), so they have one day of rest and a short NY to Toronto trip.
- TOR last played Nov 30, so they get two days of rest (S3).
- H2H: this is the first meeting of 2026-27 (S1).

### (b) Master factors

| factor | status | finding | reason |
|---|---|---|---|
| playing style | checked | FLA allow the fewer shots (25.2 vs 28.9 against/g). TOR are better at faceoffs (53.1% vs 48.6%) and on the PP. | S5 |
| momentum | checked | TOR 3-2 in last 5, but 3-5-2 in last 10. FLA 3-2 in last 5, 6-3-1 in last 10. | S1, S2 |
| recent form | checked | FLA +0.26 GD/g; TOR −0.28 GD/g. TOR are only 5-10-2 at home. | S2 |
| injuries and health | checked | TOR lose Tanev (top defensive D) plus Domi and Wood. FLA lose Hathaway (depth). Counterevidence: TOR have been 3-2 recently despite the injuries. | S1; no second source for Tanev's Nov 30 status (GAP) |
| opponent quality | checked | FLA are 12th in the league; TOR 22nd | S2 |
| competition level | checked | NHL regular season, Atlantic Division game | S1 |
| experience | checked | Both cores are veteran (Matthews, Nylander / M. Tkachuk, Jones). Neither side has an edge. | S4 |
| tactics | not checked | No coach quotes or line combinations obtained | time and source limits |
| fatigue | checked | FLA play Dec 1 then Dec 3 (1 day of rest). TOR have 2 days of rest. Small edge to TOR. | S3 |
| recovery and schedule density | checked | FLA: 4 games from Nov 27 to Dec 3. TOR: 4 games from Nov 27 to Nov 30, then rest. | S3 |
| coaching | not checked | Coaches not verified in this window | GAP |
| motivation | checked | TOR are 11th in the East and need points. FLA are 6th. A division game. | S2 |
| travel | checked | FLA: Long Island to Toronto, short flight | S3 |
| weather | not applicable | Indoor arena | |
| news | checked | No game-specific Dec 2026 news found | S13 |
| overlooked context | checked | Goalie choice is the swing factor. Bobrovsky (.879) vs Stolarz (.907) is a large gap. If Stolarz starts, TOR's chances improve. | S4 (INFERENCE) |

### (c) Markets with observed prices

| market | selection | book | ask | decimal | American | time UTC | line | period | settlement |
|---|---|---|---|---|---|---|---|---|---|
| ML | FLA | Kalshi | 0.60 | 1.667 | −150 | 01:17:27Z | n/a | full game incl. OT/SO | game winner |
| ML | TOR | Kalshi | 0.43 | 2.326 | +133 | 01:17:27Z | n/a | full game | game winner |
| ML | FLA | Polymarket | 0.59 | 1.695 | −144 | 01:18:03Z | n/a | full game | winner (rules not fetched) |
| ML | TOR | Polymarket | 0.43 (1−bid .57) | 2.326 | +133 | 01:18:03Z | n/a | full game | winner |
| Total | Over 5.5 | Polymarket | 0.58 | 1.724 | −138 | 01:18:03Z | 5.5 | unverified | GAP: rules |
| Total | Under 5.5 | Polymarket | 0.48 | 2.083 | +108 | 01:18:03Z | 5.5 | unverified | |
| Total | Over 6.5 | Polymarket | 0.48 | 2.083 | +108 | 01:18:03Z | 6.5 | unverified | |
| Total | Under 6.5 | Polymarket | 0.57 | 1.754 | −133 | 01:18:03Z | 6.5 | unverified | |
| Total | Over 5.5 | Kalshi | 0.57 | 1.754 | −133 | 01:17:45Z | 5.5 | reg+OT; SO = 1 goal | Kalshi rule |
| Spread | FLA wins by 2+ (−1.5) | Kalshi | 0.38 | 2.632 | +163 | 01:17:45Z | −1.5 | full game | final result |
| Spread | TOR wins by 2+ (−1.5) | Kalshi | 0.26 | 3.846 | +285 | 01:17:45Z | −1.5 | full game | final result |

The bookmaker-style puck line (±1.5), player props and period markets were **not observed** at any book.

### Preliminary estimates (INFERENCE, for stage 2)

| selection | my p (interval) | implied (ask) | EV per 1 unit |
|---|---|---|---|
| FLA ML | 0.56 (0.48 to 0.64) | 0.59 (Poly) | −0.05 |
| TOR ML | 0.44 (0.36 to 0.52) | 0.43 | +0.02 (inside noise) |
| Over 5.5 | 0.57 (0.48 to 0.66), Poisson λ 6.26 | 0.57 (Kalshi) | 0.00 |
| Under 6.5 | 0.56 (0.47 to 0.65) | 0.57 | −0.02 |
| FLA −1.5 | 0.35 (0.28 to 0.42) | 0.38 | −0.08 |

- **Highest probability:** Over 4.5 (Poisson ≈ 0.78; market ≈ 0.79, so no value) or FLA ML among sides.
- **Best value:** none with clear edge.
- **Preliminary verdict:** probability-only. The primary forecast is FLA to win at 0.56.
- **Main risk:** whether Stolarz or Bobrovsky starts in goal.

---

## 2. New Jersey Devils vs Ottawa Senators

New Jersey Devils (away) at Ottawa Senators (home), Canadian Tire Centre. ESPN event 401892844. Start 2026-12-04T00:00Z.

### (a) Attempts

| kind | source | URL | UTC time | result | reason |
|---|---|---|---|---|---|
| odds | Kalshi ML | S6 | 01:17:27Z | found | KXNHLGAME-26DEC03NJOTT |
| odds | Kalshi totals/spread | S7 | 01:17:45Z | found | thin book |
| odds | Polymarket | https://gamma-api.polymarket.com/events?slug=nhl-nj-ott-2026-12-03 | 01:18:03Z | found | O/U liquidity low (~$2.3k per line) |
| odds | FanDuel | S9 | 01:18:03Z | not found | not listed yet |
| odds | DraftKings / Pinnacle | S10/S11 | 01:17:27Z | blocked | HTTP 403 |
| odds | bet365/Stake/BET99/BetMGM/Betway | n/a | n/a | not permitted | geo/login |
| injuries | ESPN | https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892844 | 01:16:48Z | found | |
| news | Web search "Devils Senators Ullmark Hellebuyck December 2026" | https://www.tsn.ca/nhl/article/ullmark-backstops-senators-to-win-over-devils-in-return/ | ~01:20Z | not found | only 2025-26 results; no Dec 2026 preview |
| lineups | ESPN goalie roster | S1 | 01:16:48Z | not found | no confirmed starter |
| stats | NHL API | S2, S4, S5 | 01:17Z | found | |
| stats | MoneyPuck | S12 | 01:17:27Z | blocked | 403 |

### Key facts

**Records and form**
- NJD: 19-8-0, 38 pts, GF 101, GA 81 in 27 GP. Road 7-5-0, last 10 7-3-0, W4 (S2).
- OTT: 18-8-3, 39 pts, GF 95, GA 83 in 29 GP. **Home 9-2-2**, last 10 7-2-1 (S2).

**Special teams (S5)**
- NJD: PP 19.0%, **PK 69.4%** (very weak). 32.6 shots for / 26.0 against per game.
- OTT: **PP 11.7%** (very weak), PK 77.8%. 26.4 for / 26.6 against.

**Goalies (S4):** no starter confirmed.
- OTT: Ullmark 16 GS, 14-2, **.932**, 1.68; Ersson .876.
- NJD: Hellebuyck 12 GS, 10-1, .907; Allen 11 GS, .875.

**Injuries (S1)**
- OTT: Foegele (IR, knee), Eklund (IR, ankle).
- NJD: Brenden Dillon (suspension), Mantha (IR, neck), Kovacevic (IR, ankle).

**Schedule and H2H**
- NJD host SJS on Dec 1 (it was live at 01:18Z), so they get one day of rest.
- OTT last played Nov 30 at NSH, so they get two days of rest (S3).
- H2H 2026-27: OTT beat NJD 4-1 on 2026-10-12 (S1, "OTT leads series 1-0").

### (b) Master factors

| factor | status | finding | reason |
|---|---|---|---|
| playing style | checked | NJD are a high-volume shooting team (32.6 SF/g). OTT are low-event and win faceoffs (53.9%). | S5 |
| momentum | checked | NJD have won 4 straight (S2 streak). OTT 3-2 in last 5. | S1, S2 |
| recent form | checked | NJD +0.74 GD/g; OTT +0.41 GD/g. NJD lost 6-9 at STL on Nov 21 (local date). | S1, S2 |
| injuries and health | checked | NJD are missing D-men Dillon (suspended) and Kovacevic. OTT are missing Eklund and Foegele. Roughly balanced. | S1 only; second source GAP |
| opponent quality | checked | These are the league's 4th (OTT) and 5th (NJD) teams | S2 |
| competition level | checked | NHL regular season, East contenders | |
| experience | checked | Both have proven starters (Ullmark, Hellebuyck) | S4 |
| tactics | not checked | No coach or line information | GAP |
| fatigue | checked | NJD play Dec 1 then Dec 3; OTT have 2 days of rest. Edge to OTT. | S3 |
| recovery and schedule density | checked | NJD: 5 games from Nov 22 to Dec 1 | S3 |
| coaching | not checked | | GAP |
| motivation | checked | Points race at the top of the East; neither side is short of motivation | S2 |
| travel | checked | NJD: Newark to Ottawa, short | S3 |
| weather | not applicable | Indoor | |
| news | checked | Nothing game-specific found | S13 |
| overlooked context | checked | Special-teams mismatch: OTT's poor PP (11.7%) meets NJD's poor PK (69.4%), so the two partly cancel out. If Ullmark starts (.932) that clearly favours OTT, but his .932 is far above typical and likely to regress (INFERENCE). | S4, S5 |

### (c) Markets with observed prices

| market | selection | book | ask | decimal | American | time UTC | line | period | settlement |
|---|---|---|---|---|---|---|---|---|---|
| ML | NJD | Kalshi | 0.53 | 1.887 | −113 | 01:17:27Z | n/a | full game | winner |
| ML | OTT | Kalshi | 0.51 | 1.961 | −104 | 01:17:27Z | n/a | full game | winner |
| ML | NJD | Polymarket | 0.52 | 1.923 | −108 | 01:18:03Z | n/a | full game | winner |
| ML | OTT | Polymarket | 0.51 (1−.49) | 1.961 | −104 | 01:18:03Z | n/a | full game | winner |
| Total | Over 5.5 | Polymarket | 0.57 | 1.754 | −133 | 01:18:03Z | 5.5 | unverified | |
| Total | Under 5.5 | Polymarket | 0.47 | 2.128 | +113 | 01:18:03Z | 5.5 | unverified | |
| Total | Over 6.5 | Polymarket | 0.46 | 2.174 | +117 | 01:18:03Z | 6.5 | unverified | |
| Total | Under 6.5 | Polymarket | 0.57 | 1.754 | −133 | 01:18:03Z | 6.5 | unverified | |
| Total | Over 5.5 | Kalshi | 0.59 | 1.695 | −144 | 01:17:45Z | 5.5 | reg+OT; SO=1 | |
| Spread | NJD wins by 2+ | Kalshi | 0.31 | 3.226 | +223 | 01:17:45Z | −1.5 | full game | last trade 0.32, open interest 79 |
| Spread | OTT wins by 2+ | Kalshi | 0.31 | 3.226 | +223 | 01:17:45Z | −1.5 | full game | |

### Preliminary estimates (INFERENCE)

| selection | my p (interval) | implied | EV |
|---|---|---|---|
| OTT ML | 0.52 (0.44 to 0.60) | 0.51 | +0.02 (noise) |
| NJD ML | 0.48 (0.40 to 0.56) | 0.52 | −0.08 |
| Over 5.5 | 0.62 (0.52 to 0.70), Poisson λ 6.44 | 0.57 (Poly) | +0.09 |
| Under 6.5 | 0.54 (0.45 to 0.63) | 0.57 | −0.05 |

- **Highest probability:** Over 4.5 (≈ 0.80; market ≈ 0.81, no value).
- **Best value candidate:** Over 5.5 at Polymarket 0.57.
  - Caveats: the λ uses NJD's high GF and GA, and the book is thin (≈ $2.3k).
  - **If Ullmark starts, I would revise λ down.** The edge is not robust to that.
- **Preliminary verdict:** lean on Over 5.5, or probability-only. Primary forecast is OTT to win at 0.52, which is close to a coin flip.

---

## 3. Colorado Avalanche vs Detroit Red Wings

Colorado Avalanche (away) at Detroit Red Wings (home), Little Caesars Arena. ESPN event 401892845. Start 2026-12-04T00:00Z.

### (a) Attempts

| kind | source | URL | UTC time | result | reason |
|---|---|---|---|---|---|
| odds | Kalshi ML | S6 | 01:17:27Z | found | KXNHLGAME-26DEC03COLDET |
| odds | Kalshi totals/spread | S7 | 01:17:45Z | found | Over 5.5 has open interest 19, last trade 0.52 |
| odds | Polymarket | https://gamma-api.polymarket.com/events?slug=nhl-col-det-2026-12-03 | 01:18:03Z | found | |
| odds | FanDuel | S9 | 01:18:03Z | not found | not listed |
| odds | DraftKings / Pinnacle | S10/S11 | 01:17:27Z | blocked | 403 |
| odds | bet365/Stake/BET99/BetMGM/Betway | n/a | n/a | not permitted | geo/login |
| injuries | ESPN | https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892845 | 01:16:48Z | found | |
| injuries | NHL.com, MacKinnon/Makar update | https://www.nhl.com/news/nathan-mackinnon-cale-makar-injury-update-colorado-avalanche-november-14-2026 | ~01:20Z (search snippet) | found | ~1 month timeline for MacKinnon from mid-Nov; lower body |
| news | Web search "Avalanche MacKinnon injury Necas upper body December 2026" | https://thehockeynews.com/nhl/colorado-avalanche/latest-news/avalanche-superstars-nathan-mackinnon-cale-makar-both-ruled-out-against-montreal | ~01:20Z | found | second source on MacKinnon; nothing on Necas' Dec 1 upper-body listing |
| news | ESPN headline "Kraken sign Simon Edvinsson to offer sheet; Red Wings can match" | S1 news array | 01:16:48Z | found | headline only; article not read |
| lineups | ESPN goalie roster | S1 | 01:16:48Z | not found | no starter |
| stats | NHL API | S2, S4, S5 | 01:17Z | found | |
| stats | MoneyPuck | S12 | 01:17:27Z | blocked | 403 |

### Key facts

**Records and form**
- COL: 16-7-3, 35 pts, GF 106, GA 74 in 26 GP. Road 6-6-1, last 10 7-1-2, W4 (S2).
- DET: 10-13-3, 23 pts (28th in the league), GF 69, GA 75 in 26 GP. Home 5-8-1, last 10 3-7-0 (S2).

**Absences**
- COL, per S1: Nathan MacKinnon (IR, lower body, posted 11-28), Martin Necas (out, upper body, posted 12-01), Josh Manson (IR, ankle), Zachary L'Heureux (IR).
  - MacKinnon's absence and its ~1-month timeline are confirmed by NHL.com (Nov 14) and The Hockey News: **two sources**.
  - Necas: S1 only.
  - These are COL's #1 and #2 point scorers by season totals (30 and 29 pts, S4).
- DET, per S1: Simon Edvinsson (listed "IR, contract dispute"; an offer sheet from SEA per the ESPN headline), William Wallinder (out, upper body), Mason Appleton (out), Sam Montembeault (IR).
  - Montembeault being on DET is per S1; he is not in S4's DET goalie list, consistent with IR.

**Special teams (S5)**
- COL: PP 22.5%, PK 83.1%.
- DET: PP 20.9%, PK 72.9%.

**Goalies (S4):** no starter confirmed.
- COL: Blackwood 18 GS, .908; Wedgewood .885.
- DET: Gibson 16 GS, .869, 3.27; Tarasov 9 GS, **.930**, 1.88.

**Schedule and H2H**
- Both teams played on Dec 1 (COL at BOS, DET home vs CGY; both were live at 01:18Z), so each gets one day of rest. COL travel Boston to Detroit (S3).
- H2H: COL won 4-0 on 2026-11-08 (S1).

### (b) Master factors

| factor | status | finding | reason |
|---|---|---|---|
| playing style | checked | COL are high-scoring (4.08 GF/g season). DET are low-event (2.65 GF/g). | S2 |
| momentum | checked | COL 4-1 in last 5, all since MacKinnon's injury. DET 2-3. | S1 |
| recent form | checked | COL +1.23 GD/g season-long. Counterevidence: much of that came with MacKinnon. DET −0.23 GD/g. | S2 |
| injuries and health | checked | COL are without MacKinnon and Necas: a large but partly priced-in loss. COL went 4-1 without MacKinnon (W 4-0 ANA, W 6-0 MTL, W 4-3 SO @MIN, W 6-3 SJ). Those opponents were mostly weak (INFERENCE). DET are missing two D (Edvinsson, Wallinder). | S1, NHL.com, THN |
| opponent quality | checked | COL 7th in the league, DET 28th | S2 |
| competition level | checked | NHL regular season, cross-conference | |
| experience | checked | COL still have Makar (22 GP, 27 pts) and Lehkonen (18 G) | S4 |
| tactics | not checked | | GAP |
| fatigue | checked | Both on 1 day of rest; COL have the added travel | S3 |
| recovery and schedule density | checked | COL on a 3-game road trip (BOS, DET, NYR on Dec 5) | S3 |
| coaching | not checked | | GAP |
| motivation | checked | DET are 14th in the East and need points. Possible distraction from the Edvinsson offer-sheet situation (INFERENCE). | S1, S2 |
| travel | checked | COL Boston to Detroit, short | S3 |
| weather | not applicable | Indoor | |
| news | checked | Edvinsson offer sheet. Whether DET match is unknown (GAP). | S1 headline |
| overlooked context | checked | DET's goalie choice matters a lot: Tarasov (.930) vs Gibson (.869). The goalie listed first in ESPN's roster order (Gibson) is not a confirmation. | S4 |

### (c) Markets with observed prices

| market | selection | book | ask | decimal | American | time UTC | line | period | settlement |
|---|---|---|---|---|---|---|---|---|---|
| ML | COL | Kalshi | 0.60 | 1.667 | −150 | 01:17:27Z | n/a | full game | winner |
| ML | DET | Kalshi | 0.42 | 2.381 | +138 | 01:17:27Z | n/a | full game | winner |
| ML | COL | Polymarket | 0.60 | 1.667 | −150 | 01:18:03Z | n/a | full game | winner |
| ML | DET | Polymarket | 0.42 (1−.58) | 2.381 | +138 | 01:18:03Z | n/a | full game | winner |
| Total | Over 5.5 | Polymarket | 0.56 | 1.786 | −127 | 01:18:03Z | 5.5 | unverified | |
| Total | Under 5.5 | Polymarket | 0.47 | 2.128 | +113 | 01:18:03Z | 5.5 | unverified | |
| Total | Over 6.5 | Polymarket | 0.46 | 2.174 | +117 | 01:18:03Z | 6.5 | unverified | |
| Total | Under 6.5 | Polymarket | 0.58 | 1.724 | −138 | 01:18:03Z | 6.5 | unverified | |
| Total | Over 5.5 | Kalshi | 0.55 | 1.818 | −122 | 01:17:45Z | 5.5 | reg+OT; SO=1 | |
| Total | Under 5.5 (1−bid .52) | Kalshi | 0.48 | 2.083 | +108 | 01:17:45Z | 5.5 | reg+OT; SO=1 | |
| Spread | COL wins by 2+ | Kalshi | 0.40 | 2.500 | +150 | 01:17:45Z | −1.5 | full game | |
| Spread | DET wins by 2+ | Kalshi | 0.24 | 4.167 | +317 | 01:17:45Z | −1.5 | full game | |

### Preliminary estimates (INFERENCE)

| selection | my p (interval) | implied | EV |
|---|---|---|---|
| COL ML | 0.57 (0.48 to 0.66) | 0.60 | −0.05 |
| DET ML | 0.43 (0.34 to 0.52) | 0.42 | +0.02 (noise) |
| Under 5.5 | 0.46 (0.37 to 0.55), Poisson λ 5.9 after a COL scoring cut | 0.47 | −0.02 |
| Under 6.5 | 0.62 (0.53 to 0.70) | 0.58 | +0.07 |
| COL −1.5 | 0.35 (0.27 to 0.43) | 0.40 | −0.12 |

- **Highest probability:** Under 6.5 at 0.62 and COL ML at 0.57.
- **Best value candidate:** Under 6.5 at 0.58.
  - This rests on my judgment that COL score less without MacKinnon and Necas.
  - Counterevidence: COL scored 20 goals in 4 wins without MacKinnon.
- **Preliminary verdict:** probability-only, possibly a lean on Under 6.5. Primary forecast is COL to win at 0.57.

---

## 4. San Jose Sharks vs New York Rangers

San Jose Sharks (away) at New York Rangers (home), Madison Square Garden. ESPN event 401892846. Start 2026-12-04T00:00Z.

### (a) Attempts

| kind | source | URL | UTC time | result | reason |
|---|---|---|---|---|---|
| odds | Kalshi ML | S6 | 01:17:27Z | found | KXNHLGAME-26DEC03SJNYR |
| odds | Kalshi totals/spread | S7 | 01:17:45Z | found | NYR −1.5 has open interest 69.6, last trade 0.41 |
| odds | Polymarket | https://gamma-api.polymarket.com/events?slug=nhl-sj-nyr-2026-12-03 | 01:18:03Z | found | |
| odds | FanDuel | S9 | 01:18:03Z | not found | not listed |
| odds | DraftKings / Pinnacle | S10/S11 | 01:17:27Z | blocked | 403 |
| odds | bet365/Stake/BET99/BetMGM/Betway | n/a | n/a | not permitted | geo/login |
| injuries | ESPN | https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892846 | 01:16:48Z | found | |
| injuries | Shesterkin season-ending knee injury | https://www.nbcsports.com/nhl/news/rangers-goalie-igor-shesterkin-out-for-the-season-with-knee-injury-after-fall-against-capitals | ~01:20Z (search snippet) | found | second source: https://www.tsn.ca/nhl/article/rangers-shesterkin-out-for-remainder-of-season/ |
| lineups | ESPN goalie roster | S1 | 01:16:48Z | not found | no starter |
| stats | NHL API | S2, S4, S5 | 01:17Z | found | |
| stats | MoneyPuck | S12 | 01:17:27Z | blocked | 403 |

### Key facts

**Records and form**
- NYR: 14-12-1, 29 pts, GF 72, GA 75 in 27 GP. **Home 10-4-0**, road 4-8-1, last 10 5-5 (S2).
- SJS: 12-15-2, 26 pts, GF 78, **GA 108** in 29 GP (worst defence of the 8 teams here). Road 5-8-1 (S2).
- NYR last 5 (S1): L 2-5 CAR, L 1-5 @BUF, L 1-2 @CHI, W 1-0 CGY, L 0-5 CAR. **That is 5 goals in 5 games.**
- SJS last 5 (S1): W 4-3 SEA, L 2-5 MIN, L 0-7 @ANA, W 4-1 VGK, L 3-6 @COL.

**Special teams (S5)**
- NYR: PP 19.2%, PK 86.4%.
- SJS: PP 19.8%, PK 74.3%. SJS allow 30.4 shots per game.

**Goalies**
- NYR: Igor Shesterkin is out for the season with a right-knee injury (injured Oct 9). Confirmed by NBC Sports and TSN, plus S1 IR.
- NYR alternatives (S4): Dylan Garand 15 GS, .906; Korpisalo 6 GS, .916.
- SJS (S4): Askarov 18 GS, .893; Nedeljkovic 11 GS, .883.
- No starter confirmed.

**Injuries (S1)**
- NYR: Perreault, Bjorkstrand, Smits, Veleno (all IR) and Shesterkin.
- SJS: Sherwood, Chernyshov, Musty, Keyser (all IR).
- SJS top scorer Macklin Celebrini (27 GP, 35 pts) is active (S4).

**Schedule and H2H**
- SJS play at NJD on Dec 1, then NYR on Dec 3, then **at NYI on Dec 4 (a back-to-back after this game)**. This raises the chance of a goalie split across Dec 3 and 4 (INFERENCE).
- NYR last played Nov 30, so they get two days of rest. Their next game is COL on Dec 5 (S3).
- H2H: first meeting of the season (S1).

### (b) Master factors

| factor | status | finding | reason |
|---|---|---|---|
| playing style | checked | NYR are low-event at both ends (2.67 GF/g, 2.78 GA/g). SJS have a leaky defence (3.72 GA/g). | S2, S5 |
| momentum | checked | NYR 1-4 in last 5 and scoring very little. SJS 2-3. | S1 |
| recent form | checked | NYR −0.11 GD/g; SJS −1.03 GD/g | S2 |
| injuries and health | checked | NYR are without Shesterkin (two sources) and four forwards/D on IR. SJS have four on IR, Celebrini active. | S1, NBC, TSN |
| opponent quality | checked | NYR 18th, SJS 23rd in the league | S2 |
| competition level | checked | NHL regular season | |
| experience | checked | SJS are young (Celebrini, Smith, Stenberg). NYR are veteran (Fox, Zibanejad, Miller). Not used as a default edge. | S4 |
| tactics | not checked | | GAP |
| fatigue | checked | SJS are on 1 day of rest in the middle of an Eastern road trip. NYR have 2 days. Edge to NYR. | S3 |
| recovery and schedule density | checked | SJS play Dec 1, 3, 4 and 6 | S3 |
| coaching | not checked | Search snippet names Mike Sullivan as NYR coach. Only one source, so unverified. | GAP |
| motivation | checked | NYR are 9th in the East, just outside a playoff spot. Home-ice record is strong. | S2 |
| travel | checked | SJS Newark to Manhattan, minimal | S3 |
| weather | not applicable | Indoor | |
| news | checked | Shesterkin update (Nov 1): recovering, no return this season | THN via search |
| overlooked context | checked | NYR's very low scoring vs SJS's very poor defence pull the total in opposite directions | S1, S2 |

### (c) Markets with observed prices

| market | selection | book | ask | decimal | American | time UTC | line | period | settlement |
|---|---|---|---|---|---|---|---|---|---|
| ML | NYR | Kalshi | 0.62 | 1.613 | −163 | 01:17:27Z | n/a | full game | winner |
| ML | SJS | Kalshi | 0.41 | 2.439 | +144 | 01:17:27Z | n/a | full game | winner |
| ML | NYR | Polymarket | 0.61 (1−.39) | 1.639 | −156 | 01:18:03Z | n/a | full game | winner |
| ML | SJS | Polymarket | 0.41 | 2.439 | +144 | 01:18:03Z | n/a | full game | winner |
| Total | Over 5.5 | Polymarket | 0.58 | 1.724 | −138 | 01:18:03Z | 5.5 | unverified | |
| Total | Under 5.5 | Polymarket | 0.45 (1−.55) | 2.222 | +122 | 01:18:03Z | 5.5 | unverified | |
| Total | Over 6.5 | Polymarket | 0.48 | 2.083 | +108 | 01:18:03Z | 6.5 | unverified | |
| Total | Under 6.5 | Polymarket | 0.58 (1−.42) | 1.724 | −138 | 01:18:03Z | 6.5 | unverified | |
| Total | Over 5.5 | Kalshi | 0.57 | 1.754 | −133 | 01:17:45Z | 5.5 | reg+OT; SO=1 | |
| Total | Under 5.5 (1−bid .54) | Kalshi | 0.46 | 2.174 | +117 | 01:17:45Z | 5.5 | reg+OT; SO=1 | |
| Spread | NYR wins by 2+ | Kalshi | 0.41 | 2.439 | +144 | 01:17:45Z | −1.5 | full game | |
| Spread | SJS wins by 2+ | Kalshi | 0.23 | 4.348 | +335 | 01:17:45Z | −1.5 | full game | |

### Preliminary estimates (INFERENCE)

| selection | my p (interval) | implied | EV |
|---|---|---|---|
| NYR ML | 0.60 (0.51 to 0.68) | 0.61 | −0.02 |
| SJS ML | 0.40 (0.32 to 0.49) | 0.41 | −0.02 |
| Under 5.5 | 0.48 (0.39 to 0.57), Poisson λ 5.75 | 0.45 (Poly) | +0.07 |
| Under 6.5 | 0.64 (0.55 to 0.72) | 0.58 | +0.10 |
| NYR −1.5 | 0.37 (0.29 to 0.45) | 0.41 | −0.10 |

- **Highest probability:** Under 6.5 at 0.64, then NYR ML at 0.60.
- **Best value candidate:** Under 6.5 at 0.58 (EV ≈ +0.10).
  - Caveats: my Poisson model leans toward the under, and SJS's 3.72 GA/g is the main risk.
  - Correlated within the game: NYR win and Under both benefit if NYR's PK (86.4%) and goaltending hold.
- **Preliminary verdict:** lean Under 6.5. Primary forecast is NYR to win at 0.60.

---

## Slip-level notes (for stage 2)

- **Correlation:**
  - The four games share no participants and all start at the same time. Correlation between legs is low but not zero: a league-wide scoring environment affects every total.
  - Totals legs (NJ-OTT Over vs COL-DET and SJ-NYR Unders) partly offset each other.
  - Within a single game, ML and total selections are correlated, so do not combine them without a joint model.
- **Combined probability:** not computed. Each per-leg estimate is uncertain to about ±0.08, so a multi-leg product would overstate precision.
  - If stage 2 picks k independent legs with central probabilities p_i, a rough range is the product of the interval lower bounds to the product of the upper bounds. I have not calculated it here.
- **Weakest legs:**
  - NJ-OTT ML is close to a coin flip.
  - Any total that depends on an unconfirmed goalie (DET: Tarasov or Gibson; TOR: Stolarz or Bobrovsky).

## Unanswered questions / gaps

1. **Confirmed starting goalies for all 8 teams.** None was announced at the time of research. This is the single biggest factor.
2. **GSAx and 5v5 xG.** Not obtained (MoneyPuck 403; other sources not tried in time).
3. **Traditional sportsbook prices.** FanDuel had not posted these games. DraftKings and Pinnacle returned 403. Other books need geo/login.
4. **Polymarket totals settlement (OT/SO).** Rule text not fetched.
5. **Second-source checks.** Tanev (Nov 30 IR), Necas (Dec 1 out) and the Edvinsson offer sheet rely on ESPN only.
6. **Dec 1 results.** FLA, NJD, COL, DET and SJS games were in progress at research time. Results, and any injuries from those games, are not reflected here.
7. **Coaching, tactics and line combinations.** Not checked.
8. **Accuracy:** none of my probabilities has been validated against outcomes. I make no accuracy claims.

## Participation

- **Role:** Stage 1 researcher. I was a single agent.
- **Model:** Claude Opus 5.5 (`claude-opus-5-5`), running in Claude Code.
- No other agents, reviewers or simulated roles took part. Everything above is the work of this one model session, so it is not independent verification.
- I placed no bets and made no transactions. Prices were only read from public read-only endpoints.
