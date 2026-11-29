# IMD PICKS · Four NHL games

| Event | Primary forecast | Probability | Confidence | Wagering verdict |
|---|---|---:|---|---|
| Vancouver Canucks at Boston Bruins | Boston Bruins (Moneyline) | 74.7% | Medium | No pick |
| Ottawa Senators at Nashville Predators | Under 6.5 (Total 6.5) | 56.9% | Low | No pick |
| Carolina Hurricanes at New York Rangers | Carolina Hurricanes (Moneyline) | 71.7% | Medium | Lean only |
| Montreal Canadiens at Utah Mammoth | Montreal Canadiens +1.5 (Puck line) | 74.7% | Medium | Lean only |

Prepared 2026-11-29T18:56:08Z. Results cutoff November 28, 2026.

## Method and scope

The NHL review, two side-advocacy passes, statistical modeling, critical review and final consensus were completed in this session. The modeling pass ran a Poisson score model and a separate Elo check. The same assistant handled each editorial role. Separate independent specialist agents were unavailable. Each event gives the disagreements that affected the forecast and wagering verdict.

The model fit 427 completed NHL regular-season games from September 29 through November 28, 2026. It fit separate home and away league scoring rates and multiplicative attack and defense strengths against actual opponent schedules, with 18 prior pseudo-goals per factor and 0.988 per playing-date recency discount. The goals model never reads the odds feed. A tied regulation score adds one team goal and splits the win probability evenly. Scenario ranges use alternate regularization and recency, a ±0.34-goal perturbation on each side and Elo for the moneyline. Elo starts all teams at 1500 with K=22 and a 35-point home advantage. The ranges show sensitivity and are not statistical coverage intervals.

The rolling test refit before each date from October 24 through November 28, covering 260 games with only earlier dates in each fit. Brier scores were .245 for away winner, .204 and .197 for away and home winning by 2+, and .265 for over 6.5. The totals model performed worse than a 50% baseline (.250), so final total estimates give the model and the validation base rate of 49.6% over equal weight. The validation assesses the unadjusted model. Comparable forecasts are within 7.5 percentage points of the raw forecast, with the cohort sizes shown below. The small samples, late-lineup adjustments and same-season test limit calibration. Across-game independence was not validated, so no joint success probability is presented.

The prop model uses official season game logs through November 28, weights the last eight appearances 30% more and shrinks observed frequencies toward a matchup-adjusted Poisson estimate with eight pseudo-games. When at least 12 prior-season games exist, the forecast also takes a small weight from that season’s hit rate. Counts are adjusted conservatively toward opponent shot allowance or modeled team scoring, capped at an 18% change. The save estimate uses shot exposure and DiPietro’s previous starts. The estimates are conditional on participation and are weaker than the game estimates. See the skater calibration check below. Strong-looking prop EVs can arise from noisy role assumptions or stale aggregator quotes. Moneyline and same-side puck line are positively related. Scorer and point props tend to move with team goals, while saves depend on opponent shots, goalie usage and score state.

For each observed price, implied probability is 1 divided by decimal odds and includes margin. EV per unit staked is model probability times decimal odds minus 1. Highest probability and best estimated EV can favor different selections. The board covers observed main lines and event-matched player quotes with an identifiable sportsbook. Partial first/last goalscorer boards, named player quotes without a modelable market, and alternate markets with unverifiable pricing or terms were omitted. Live morning skates, final forward units, Monday starting goalies, detailed shift matchups, independent five-on-five expected goals, personal travel itineraries, local travel weather and private health or motivation information were not verified. The games are indoors and no weather adjustment was applied. Home advantage, recent rest and venue-to-venue travel are considered. Franchise history and individual narrative are secondary to current performance.

All times are UTC. Percentages are estimates. A lean records a directional value view with material uncertainty. No four-leg wager is supported by this evidence.

### Skater calibration on earlier games

For each modeled skater and threshold, forecast prior games using earlier appearances and the same prior-season shrinkage, beginning after eight current-team games. This check omits the matchup multiplier. A game can contribute multiple observations, and this sample is selected from skaters with a price on the current slate. Saves were not included because the goalie had only six starts.

| Stat | Forecasts | Mean over probability | Actual overs | Brier score |
|---|---:|---:|---:|---:|
| Assists | 200 | 33.6% | 34.0% | 0.225 |
| Goals | 264 | 30.0% | 30.3% | 0.217 |
| Points | 239 | 44.0% | 44.4% | 0.243 |
| Shots on goal | 276 | 39.1% | 41.3% | 0.260 |

## 1. Vancouver Canucks at Boston Bruins

Scheduled 2026-11-29 22:00:00 UTC · ESPN 401892824

**Primary forecast** — Boston Bruins (Moneyline), **74.7%** (65.4%–82.7%), medium confidence. **No pick.** The model and Elo agree on Boston. The Boston case is strongest on territorial play and depth, while the Vancouver case puts more weight on the missing Boston finisher and a one-goal game. The price makes Boston's likely win close to break-even, and the estimated cover is more sensitive to lineup and empty-net assumptions.

**Outright winner estimate** — Boston Bruins 74.7% in the contextual model. Elo puts the away team at 27.0%.

- Boston went 15–9–1 (9–6–0 at home), versus Vancouver's 6–21–1 (4–11–1 away). Vancouver was being outshot 31.0 to 22.7 per game and killed only 59.3% of penalties. Boston's 20.0% power play has a plausible path to extra offense even with a reshuffled top unit. NHL.com reported Michael DiPietro would start for Boston (.923 in seven appearances), with Leevi Meriläinen (.883) projected for Vancouver and Thatcher Demko injured.
- Marco Sturm's Bruins scored three goals across home losses to Winnipeg and Toronto. David Pastrnak is out, James Hagens is returning from a back injury if cleared, and DiPietro's sample is small. Vancouver got within one at Philadelphia before losing 5–2 and can make this a one-goal game with a clean penalty sheet, Hronek-led exits and saves from Meriläinen. Forward Elias Pettersson is on IR and Filip Chytil is questionable, limiting that route.
- Both last played Friday. Vancouver went Detroit → Philadelphia → Boston and plays its third game in five calendar days. Boston also plays its third in five but all three are at TD Garden. Vancouver dropped four of its previous five and Boston dropped three. Recent results include Boston beating Washington 7–5 and Vancouver beating Minnesota 4–3.

[event, injuries, goalie statistics and DraftKings odds](https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892824) (2026-11-29T18:49:05Z) · [NHL team statistics through November 28](https://api.nhle.com/stats/rest/en/team/summary?limit=50&cayenneExp=seasonId%3D20262027%20and%20gameTypeId%3D2%20and%20gameDate%3C%3D%222026-11-28%22) (2026-11-29T18:49:37Z) · [NHL standings through November 28](https://api-web.nhle.com/v1/standings/2026-11-28) (2026-11-29T18:49:05Z)

**Model inputs and calibration.** The regulation means are 2.36 away and 4.07 home. Subjective adjustments in goals were −0.17 VAN for depleted forward depth and DiPietro's projected matchup, −0.21 BOS for Pastrnak's absence and Meriläinen versus Vancouver's season goalie mix. Historical winner forecasts near the leading moneyline probability averaged 72.6% and hit 68.8% across 32 comparable games. Historical totals near the raw estimate on the same side averaged 50.0% and hit 48.5% across 136 games.

**Probability and price.** The highest modeled probability across listed outcomes is Under 0.5 (Marco Rossi goals 0.5, 85.5%). The best estimated EV among the three DraftKings game lines is Boston Bruins (Moneyline, -0.2%). Across all listed prices, the largest point-estimate EV is Under 0.5 (Charlie McAvoy points 0.5, +41.0%, weak evidence, no-pick). Weak prop estimates carry extra uncertainty and have no wagering recommendation.

| Market | Outcome | Model (range) | Book | Decimal | Implied | EV |
|---|---|---:|---|---:|---:|---:|
| Moneyline | Vancouver Canucks | 25.3% (17.3%–34.6%) | DraftKings | 3.400 | 29.4% | -14.1% |
| Moneyline | Boston Bruins | 74.7% (65.4%–82.7%) | DraftKings | 1.336 | 74.9% | -0.2% |
| Total 6.5 | Over 6.5 | 49.9% (39.0%–60.5%) | DraftKings | 1.893 | 52.8% | -5.6% |
| Total 6.5 | Under 6.5 | 50.1% (39.5%–61.0%) | DraftKings | 1.926 | 51.9% | -3.5% |
| Puck line | Vancouver Canucks +1.5 | 47.4% (36.8%–58.1%) | DraftKings | 1.980 | 50.5% | -6.1% |
| Puck line | Boston Bruins -1.5 | 52.6% (41.9%–63.2%) | DraftKings | 1.847 | 54.1% | -2.8% |

<details>
<summary>Player markets (52)</summary>

| Market | Outcome | Model (range) | Book | Decimal | Implied | EV |
|---|---|---:|---|---:|---:|---:|
| Brock Boeser assists 0.5 | Over 0.5 | 50.3% (29.3%–61.3%) | DraftKings | 2.200 | 45.5% | +10.6% |
| Brock Boeser assists 0.5 | Under 0.5 | 49.7% (38.7%–70.7%) | DraftKings | 1.621 | 61.7% | -19.4% |
| Brock Boeser goals 0.5 | Over 0.5 | 25.9% (14.9%–37.0%) | FanDuel | 3.400 | 29.4% | -11.9% |
| Brock Boeser goals 0.5 | Under 0.5 | 74.1% (63.0%–85.1%) | FanDuel | 1.290 | 77.5% | -4.4% |
| Brock Boeser points 0.5 | Over 0.5 | 65.8% (45.3%–76.8%) | DraftKings | 1.649 | 60.6% | +8.5% |
| Brock Boeser points 0.5 | Under 0.5 | 34.2% (23.2%–54.7%) | DraftKings | 2.150 | 46.5% | -26.4% |
| Casey Mittelstadt assists 0.5 | Over 0.5 | 24.9% (13.8%–35.9%) | DraftKings | 2.500 | 40.0% | -37.8% |
| Casey Mittelstadt assists 0.5 | Under 0.5 | 75.1% (64.1%–86.2%) | DraftKings | 1.490 | 67.1% | +11.9% |
| Casey Mittelstadt points 0.5 | Over 0.5 | 48.2% (37.1%–59.2%) | DraftKings | 1.709 | 58.5% | -17.7% |
| Casey Mittelstadt points 0.5 | Under 0.5 | 51.8% (40.8%–62.9%) | DraftKings | 2.050 | 48.8% | +6.3% |
| Casey Mittelstadt shots on goal 1.5 | Over 1.5 | 38.3% (27.2%–52.1%) | DraftKings | 2.050 | 48.8% | -21.5% |
| Casey Mittelstadt shots on goal 1.5 | Under 1.5 | 61.7% (47.9%–72.8%) | DraftKings | 1.709 | 58.5% | +5.5% |
| Charlie McAvoy assists 0.5 | Over 0.5 | 35.9% (19.9%–58.0%) | DraftKings | 1.671 | 59.8% | -40.0% |
| Charlie McAvoy assists 0.5 | Under 0.5 | 64.1% (42.0%–80.1%) | DraftKings | 2.100 | 47.6% | +34.6% |
| Charlie McAvoy points 0.5 | Over 0.5 | 41.3% (25.2%–66.7%) | DraftKings | 1.510 | 66.2% | -37.7% |
| Charlie McAvoy points 0.5 | Under 0.5 | 58.7% (33.3%–74.8%) | DraftKings | 2.400 | 41.7% | +41.0% |
| Charlie McAvoy shots on goal 1.5 | Over 1.5 | 40.3% (24.3%–56.9%) | DraftKings | 1.769 | 56.5% | -28.6% |
| Charlie McAvoy shots on goal 1.5 | Under 1.5 | 59.7% (43.1%–75.7%) | DraftKings | 1.952 | 51.2% | +16.5% |
| Drew O'Connor shots on goal 1.5 | Over 1.5 | 34.9% (23.8%–52.5%) | DraftKings | 1.870 | 53.5% | -34.8% |
| Drew O'Connor shots on goal 1.5 | Under 1.5 | 65.1% (47.5%–76.2%) | DraftKings | 1.833 | 54.5% | +19.4% |
| Elias Lindholm assists 0.5 | Over 0.5 | 35.5% (24.5%–46.6%) | DraftKings | 2.150 | 46.5% | -23.6% |
| Elias Lindholm assists 0.5 | Under 0.5 | 64.5% (53.4%–75.5%) | DraftKings | 1.671 | 59.8% | +7.7% |
| Elias Lindholm goals 0.5 | Over 0.5 | 31.1% (20.0%–43.1%) | FanDuel | 2.800 | 35.7% | -13.0% |
| Elias Lindholm goals 0.5 | Under 0.5 | 68.9% (56.9%–80.0%) | FanDuel | 1.400 | 71.4% | -3.5% |
| Elias Lindholm points 0.5 | Over 0.5 | 56.9% (45.9%–68.0%) | DraftKings | 1.469 | 68.1% | -16.4% |
| Elias Lindholm points 0.5 | Under 0.5 | 43.1% (32.0%–54.1%) | DraftKings | 2.550 | 39.2% | +9.9% |
| Elias Lindholm shots on goal 2.5 | Over 2.5 | 35.4% (23.1%–50.5%) | DraftKings | 2.350 | 42.6% | -16.9% |
| Elias Lindholm shots on goal 2.5 | Under 2.5 | 64.6% (49.5%–76.9%) | DraftKings | 1.559 | 64.2% | +0.7% |
| Filip Hronek assists 0.5 | Over 0.5 | 46.7% (32.9%–57.8%) | DraftKings | 2.150 | 46.5% | +0.4% |
| Filip Hronek assists 0.5 | Under 0.5 | 53.3% (42.2%–67.1%) | DraftKings | 1.649 | 60.6% | -12.1% |
| Filip Hronek points 0.5 | Over 0.5 | 51.4% (37.4%–62.4%) | DraftKings | 1.909 | 52.4% | -1.9% |
| Filip Hronek points 0.5 | Under 0.5 | 48.6% (37.6%–62.6%) | DraftKings | 1.800 | 55.6% | -12.5% |
| Filip Hronek shots on goal 1.5 | Over 1.5 | 39.3% (28.3%–50.5%) | DraftKings | 1.909 | 52.4% | -25.0% |
| Filip Hronek shots on goal 1.5 | Under 1.5 | 60.7% (49.5%–71.7%) | DraftKings | 1.800 | 55.6% | +9.3% |
| Fraser Minten points 0.5 | Over 0.5 | 40.7% (29.6%–53.7%) | DraftKings | 2.100 | 47.6% | -14.6% |
| Fraser Minten points 0.5 | Under 0.5 | 59.3% (46.3%–70.4%) | DraftKings | 1.690 | 59.2% | +0.2% |
| Fraser Minten shots on goal 1.5 | Over 1.5 | 51.8% (39.0%–71.8%) | DraftKings | 1.671 | 59.8% | -13.4% |
| Fraser Minten shots on goal 1.5 | Under 1.5 | 48.2% (28.2%–61.0%) | DraftKings | 2.100 | 47.6% | +1.2% |
| JJ Peterka assists 0.5 | Over 0.5 | 25.0% (14.0%–38.3%) | DraftKings | 2.000 | 50.0% | -50.0% |
| JJ Peterka assists 0.5 | Under 0.5 | 75.0% (61.7%–86.0%) | DraftKings | 1.741 | 57.4% | +30.6% |
| JJ Peterka goals 0.5 | Over 0.5 | 24.2% (13.2%–35.3%) | FanDuel | 2.550 | 39.2% | -38.2% |
| JJ Peterka goals 0.5 | Under 0.5 | 75.8% (64.7%–86.8%) | FanDuel | 1.481 | 67.5% | +12.2% |
| JJ Peterka points 0.5 | Over 0.5 | 47.3% (36.3%–58.4%) | DraftKings | 1.469 | 68.1% | -30.4% |
| JJ Peterka points 0.5 | Under 0.5 | 52.7% (41.6%–63.7%) | DraftKings | 2.550 | 39.2% | +34.3% |
| JJ Peterka shots on goal 2.5 | Over 2.5 | 30.9% (19.9%–49.9%) | DraftKings | 2.000 | 50.0% | -38.1% |
| JJ Peterka shots on goal 2.5 | Under 2.5 | 69.1% (50.1%–80.1%) | DraftKings | 1.741 | 57.4% | +20.2% |
| Jake DeBrusk assists 0.5 | Over 0.5 | 19.0% (7.9%–30.0%) | DraftKings | 2.950 | 33.9% | -44.0% |
| Jake DeBrusk assists 0.5 | Under 0.5 | 81.0% (70.0%–92.1%) | DraftKings | 1.380 | 72.5% | +11.8% |
| Jake DeBrusk goals 0.5 | Over 0.5 | 28.3% (17.3%–39.4%) | FanDuel | 3.000 | 33.3% | -15.0% |
| Jake DeBrusk goals 0.5 | Under 0.5 | 71.7% (60.6%–82.7%) | FanDuel | 1.370 | 73.0% | -1.8% |
| Jake DeBrusk points 0.5 | Over 0.5 | 42.9% (31.9%–54.0%) | DraftKings | 1.800 | 55.6% | -22.7% |
| Jake DeBrusk points 0.5 | Under 0.5 | 57.1% (46.0%–68.1%) | DraftKings | 1.952 | 51.2% | +11.4% |
| Jake DeBrusk shots on goal 2.5 | Over 2.5 | 42.6% (27.6%–53.7%) | DraftKings | 2.050 | 48.8% | -12.6% |
| Jake DeBrusk shots on goal 2.5 | Under 2.5 | 57.4% (46.3%–72.4%) | DraftKings | 1.690 | 59.2% | -3.0% |
| James Hagens assists 0.5 | Over 0.5 | 29.4% (9.3%–49.4%) | DraftKings | 2.950 | 33.9% | -13.3% |
| James Hagens assists 0.5 | Under 0.5 | 70.6% (50.6%–90.7%) | DraftKings | 1.380 | 72.5% | -2.5% |
| James Hagens goals 0.5 | Over 0.5 | 35.5% (15.5%–55.6%) | FanDuel | 3.000 | 33.3% | +6.6% |
| James Hagens goals 0.5 | Under 0.5 | 64.5% (44.4%–84.5%) | FanDuel | 1.370 | 73.0% | -11.7% |
| James Hagens shots on goal 2.5 | Over 2.5 | 36.8% (16.7%–56.8%) | DraftKings | 2.100 | 47.6% | -22.8% |
| James Hagens shots on goal 2.5 | Under 2.5 | 63.2% (43.2%–83.3%) | DraftKings | 1.671 | 59.8% | +5.6% |
| Jonathan Lekkerimaki points 0.5 | Over 0.5 | 46.9% (23.0%–58.0%) | DraftKings | 2.100 | 47.6% | -1.5% |
| Jonathan Lekkerimaki points 0.5 | Under 0.5 | 53.1% (42.0%–77.0%) | DraftKings | 1.671 | 59.8% | -11.3% |
| Jonathan Lekkerimäki assists 0.5 | Over 0.5 | 33.4% (7.6%–44.5%) | DraftKings | 3.000 | 33.3% | +0.3% |
| Jonathan Lekkerimäki assists 0.5 | Under 0.5 | 66.6% (55.5%–92.4%) | DraftKings | 1.360 | 73.5% | -9.5% |
| Jonathan Lekkerimäki goals 0.5 | Over 0.5 | 19.1% (8.0%–30.1%) | FanDuel | 4.100 | 24.4% | -21.9% |
| Jonathan Lekkerimäki goals 0.5 | Under 0.5 | 81.0% (69.9%–92.0%) | FanDuel | 1.210 | 82.6% | -2.0% |
| Jonathan Lekkerimäki shots on goal 1.5 | Over 1.5 | 42.3% (23.0%–58.2%) | DraftKings | 1.870 | 53.5% | -20.9% |
| Jonathan Lekkerimäki shots on goal 1.5 | Under 1.5 | 57.7% (41.8%–77.0%) | DraftKings | 1.833 | 54.5% | +5.8% |
| Marco Rossi assists 0.5 | Over 0.5 | 17.3% (6.3%–36.0%) | DraftKings | 2.600 | 38.5% | -54.9% |
| Marco Rossi assists 0.5 | Under 0.5 | 82.7% (64.0%–93.7%) | DraftKings | 1.469 | 68.1% | +21.5% |
| Marco Rossi goals 0.5 | Over 0.5 | 14.5% (3.5%–25.6%) | FanDuel | 4.500 | 22.2% | -34.7% |
| Marco Rossi goals 0.5 | Under 0.5 | 85.5% (74.4%–96.5%) | FanDuel | 1.180 | 84.8% | +0.9% |
| Marco Rossi points 0.5 | Over 0.5 | 27.3% (16.2%–48.0%) | DraftKings | 1.870 | 53.5% | -49.0% |
| Marco Rossi points 0.5 | Under 0.5 | 72.7% (52.0%–83.8%) | DraftKings | 1.833 | 54.5% | +33.3% |
| Marco Rossi shots on goal 1.5 | Over 1.5 | 44.0% (33.0%–62.6%) | DraftKings | 1.909 | 52.4% | -15.9% |
| Marco Rossi shots on goal 1.5 | Under 1.5 | 56.0% (37.4%–67.0%) | DraftKings | 1.800 | 55.6% | +0.7% |
| Matthew Poitras points 0.5 | Over 0.5 | 29.3% (13.2%–45.3%) | BetMGM | 2.550 | 39.2% | -25.4% |
| Matthew Poitras points 0.5 | Under 0.5 | 70.7% (54.7%–86.8%) | BetMGM | 1.481 | 67.5% | +4.7% |
| Morgan Geekie assists 0.5 | Over 0.5 | 39.2% (27.1%–53.1%) | DraftKings | 2.050 | 48.8% | -19.7% |
| Morgan Geekie assists 0.5 | Under 0.5 | 60.8% (46.9%–72.9%) | DraftKings | 1.709 | 58.5% | +4.0% |
| Morgan Geekie goals 0.5 | Over 0.5 | 25.9% (14.8%–37.1%) | FanDuel | 2.550 | 39.2% | -34.0% |
| Morgan Geekie goals 0.5 | Under 0.5 | 74.1% (62.9%–85.2%) | FanDuel | 1.481 | 67.5% | +9.7% |
| Morgan Geekie shots on goal 2.5 | Over 2.5 | 30.9% (18.6%–42.0%) | DraftKings | 2.350 | 42.6% | -27.4% |
| Morgan Geekie shots on goal 2.5 | Under 2.5 | 69.1% (58.0%–81.4%) | DraftKings | 1.559 | 64.2% | +7.7% |
| Pavel Zacha assists 0.5 | Over 0.5 | 39.5% (28.5%–50.6%) | DraftKings | 1.833 | 54.5% | -27.5% |
| Pavel Zacha assists 0.5 | Under 0.5 | 60.5% (49.4%–71.5%) | DraftKings | 1.870 | 53.5% | +13.1% |
| Pavel Zacha goals 0.5 | Over 0.5 | 21.9% (10.9%–33.0%) | FanDuel | 2.700 | 37.0% | -40.8% |
| Pavel Zacha goals 0.5 | Under 0.5 | 78.1% (67.0%–89.1%) | FanDuel | 1.420 | 70.4% | +10.9% |
| Pavel Zacha points 1.5 | Over 1.5 | 20.0% (9.0%–31.1%) | DraftKings | 2.600 | 38.5% | -47.9% |
| Pavel Zacha points 1.5 | Under 1.5 | 80.0% (68.9%–91.0%) | DraftKings | 1.450 | 68.9% | +16.0% |
| Pavel Zacha shots on goal 1.5 | Over 1.5 | 45.5% (34.4%–66.0%) | DraftKings | 1.541 | 64.9% | -29.9% |
| Pavel Zacha shots on goal 1.5 | Under 1.5 | 54.5% (34.0%–65.6%) | DraftKings | 2.350 | 42.6% | +28.1% |
| Zeev Buium points 0.5 | Over 0.5 | 29.6% (18.5%–40.6%) | DraftKings | 2.900 | 34.5% | -14.2% |
| Zeev Buium points 0.5 | Under 0.5 | 70.4% (59.4%–81.5%) | DraftKings | 1.380 | 72.5% | -2.8% |
| Brock Boeser shots on goal 1.5 | Over 1.5 | 49.3% (38.2%–69.4%) | DraftKings | 1.649 | 60.6% | -18.8% |
| Brock Boeser shots on goal 1.5 | Under 1.5 | 50.7% (30.6%–61.8%) | DraftKings | 2.150 | 46.5% | +9.1% |
| Liam Ohgren shots on goal 1.5 | Over 1.5 | 46.0% (34.7%–61.4%) | DraftKings | 2.000 | 50.0% | -8.0% |
| Liam Ohgren shots on goal 1.5 | Under 1.5 | 54.0% (38.6%–65.3%) | DraftKings | 1.741 | 57.4% | -6.0% |
| Linus Karlsson shots on goal 1.5 | Over 1.5 | 55.4% (44.3%–66.5%) | DraftKings | 1.952 | 51.2% | +8.2% |
| Linus Karlsson shots on goal 1.5 | Under 1.5 | 44.6% (33.5%–55.7%) | DraftKings | 1.769 | 56.5% | -21.1% |
| Morgan Geekie points 0.5 | Over 0.5 | 57.1% (46.0%–68.1%) | DraftKings | 1.490 | 67.1% | -15.0% |
| Morgan Geekie points 0.5 | Under 0.5 | 42.9% (31.9%–54.0%) | DraftKings | 2.500 | 40.0% | +7.3% |
| Michael DiPietro saves 20.5 | Over 20.5 | 71.3% (53.2%–89.3%) | BetOnline | 1.952 | 51.2% | +39.2% |
| Michael DiPietro saves 20.5 | Under 20.5 | 28.7% (10.7%–46.8%) | — | — | — | — |

</details>

**Sources and access times**

- [event, injuries, goalie statistics and DraftKings odds](https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892824) (2026-11-29T18:49:05Z)
- [NHL team statistics through November 28](https://api.nhle.com/stats/rest/en/team/summary?limit=50&cayenneExp=seasonId%3D20262027%20and%20gameTypeId%3D2%20and%20gameDate%3C%3D%222026-11-28%22) (2026-11-29T18:49:37Z)
- [NHL standings through November 28](https://api-web.nhle.com/v1/standings/2026-11-28) (2026-11-29T18:49:05Z)
- [DraftKings hockey settlement rules](https://sportsbook.draftkings.com/es/help/sport-rules/hockey) (2026-11-29T18:52:49Z)
- [lineups](https://www.nhl.com/news/vancouver-canucks-boston-bruins-game-preview-november-29-2026) (2026-11-29T18:55:19Z)
- [goalie news](https://www.nhl.com/news/nhl-on-tap-news-and-notes-november-29-2026) (2026-11-29T18:55:19Z)
- [club notes](https://www.nhl.com/canucks/news/game-notes-canucks-at-bruins-112926) (2026-11-29T18:55:19Z)
- [coaching and line changes](https://www.nhl.com/bruins/news/toronto-maple-leafs-boston-bruins-game-preview-november-27-2026) (2026-11-29T18:55:20Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8478444/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8478444/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8479999/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8479999/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8479325/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8479325/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8482055/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8482055/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8477496/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8477496/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8479425/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8479425/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8483489/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8483489/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8482175/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8482175/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8478498/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8478498/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8485395/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8483476/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8483476/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8482079/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8482079/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8483505/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8479987/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8479987/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8478401/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8478401/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8484798/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8484798/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8483499/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8483499/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8481024/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8481024/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [player price aggregation](https://sickfade.com/odds-screen/nhl/props) (2026-11-29T18:51:22Z)
- [FanDuel hockey settlement rules](https://policies.fanduel.com/SB/PA/2026-10-29T12-02-28.html) (2026-11-29T18:52:49Z)
- [BetMGM hockey settlement rules](https://massgaming.com/wp-content/uploads/BetMGM-House-Rules-11.5.26.pdf) (2026-11-29T18:52:49Z)
- [named BetOnline saves quote](https://steezanomics.com/lab/nhl/matchups/vancouver-canucks-vs-boston-bruins-2026-11-29/) (2026-11-29T18:51:38Z)
- [BetOnline hockey rules](https://help.betonline.ag/en/articles/185189-hockey-rules) (2026-11-29T18:52:49Z)
- [NHL goalie game log](https://api-web.nhle.com/v1/player/8480022/game-log/20262027/2) (2026-11-29T18:51:38Z)
## 2. Ottawa Senators at Nashville Predators

Scheduled 2026-11-30 18:00:00 UTC · ESPN 401892825

**Primary forecast** — Under 6.5 (Total 6.5), **56.9%** (50.3%–74.2%), low confidence. **No pick.** The contextual goal model is barely on Ottawa, while Elo prefers Nashville. The Nashville case values special teams and home ice, while the Ottawa case values Ullmark and the quality of its recent opponents. Under 6.5 has the clearer directional case, but similar historical unders did substantially worse than the raw model expected and both starters remain unconfirmed.

**Outright winner estimate** — Ottawa Senators 50.8% in the contextual model. Elo puts the away team at 46.2%.

- Ottawa won 6–2 at Tampa Bay and held a 20-win Carolina club to 3–2 despite a 37–25 shot deficit. Linus Ullmark (.933, 15 appearances) is a plausible starter after Samuel Ersson played Saturday. Nashville's Juuse Saros (.914, 19 appearances) could return after Justus Annunen played Saturday. Either rested first-choice goalie would support a tighter scoring game. Warren Foegele and William Eklund were listed on Ottawa IR.
- Andrew Brunette's team has won 10 of 13, including a 3–1 win in Dallas. Its power play (23.1%) and penalty kill (89.6%) both beat Ottawa's (11.9% and 76.8%), and Ottawa went 0-for-12 on the power play over four games. Nashville allowed 34 shots in Detroit and 29.8 per game for the season, leaving Ottawa a five-on-five path. Forsberg's takeaway and high-slot finish against Detroit illustrates a counter if Ottawa turns pucks over.
- Both played Friday and Saturday. Ottawa goes Raleigh → Nashville for a 1 p.m. ET start after a Florida swing, its fourth road game in six calendar days. Nashville returns from Detroit after Dallas away and Utah at home, also its fourth in six days. Ottawa is 3–2 over five, as is Nashville.

[event, injuries, goalie statistics and DraftKings odds](https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892825) (2026-11-29T18:49:05Z) · [NHL team statistics through November 28](https://api.nhle.com/stats/rest/en/team/summary?limit=50&cayenneExp=seasonId%3D20262027%20and%20gameTypeId%3D2%20and%20gameDate%3C%3D%222026-11-28%22) (2026-11-29T18:49:37Z) · [NHL standings through November 28](https://api-web.nhle.com/v1/standings/2026-11-28) (2026-11-29T18:49:05Z)

**Model inputs and calibration.** The regulation means are 2.78 away and 2.73 home. Subjective adjustments in goals were −0.08 OTT for the possible Saros upgrade against the season mix, −0.17 NSH for the possible Ullmark upgrade, partly offset by Ottawa's compressed road schedule. Historical winner forecasts near the leading moneyline probability averaged 51.0% and hit 51.2% across 246 comparable games. Historical totals near the raw estimate on the same side averaged 61.7% and hit 49.5% across 101 games.

**Probability and price.** The highest modeled probability across listed outcomes is Nashville Predators +1.5 (Puck line, 73.8%). The best estimated EV among the three DraftKings game lines is Nashville Predators +1.5 (Puck line, +5.9%). Across all listed prices, the largest point-estimate EV is Over 0.5 (Steven Stamkos goals 0.5, +19.1%, weak evidence, no-pick). Weak prop estimates carry extra uncertainty and have no wagering recommendation.

| Market | Outcome | Model (range) | Book | Decimal | Implied | EV |
|---|---|---:|---|---:|---:|---:|
| Moneyline | Ottawa Senators | 50.8% (39.6%–61.9%) | DraftKings | 1.741 | 57.4% | -11.6% |
| Moneyline | Nashville Predators | 49.2% (38.1%–60.4%) | DraftKings | 2.140 | 46.7% | +5.3% |
| Total 6.5 | Over 6.5 | 43.1% (25.8%–49.7%) | DraftKings | 2.140 | 46.7% | -7.8% |
| Total 6.5 | Under 6.5 | 56.9% (50.3%–74.2%) | DraftKings | 1.741 | 57.4% | -1.0% |
| Puck line | Ottawa Senators -1.5 | 26.2% (17.6%–36.4%) | DraftKings | 2.900 | 34.5% | -24.0% |
| Puck line | Nashville Predators +1.5 | 73.8% (63.6%–82.4%) | DraftKings | 1.435 | 69.7% | +5.9% |

<details>
<summary>Player markets (4)</summary>

| Market | Outcome | Model (range) | Book | Decimal | Implied | EV |
|---|---|---:|---|---:|---:|---:|
| Drake Batherson goals 0.5 | Over 0.5 | 33.7% (22.6%–44.7%) | FanDuel | 2.800 | 35.7% | -5.8% |
| Drake Batherson goals 0.5 | Under 0.5 | 66.3% (55.3%–77.4%) | FanDuel | 1.400 | 71.4% | -7.1% |
| Filip Forsberg goals 0.5 | Over 0.5 | 36.0% (24.9%–47.0%) | FanDuel | 3.000 | 33.3% | +7.9% |
| Filip Forsberg goals 0.5 | Under 0.5 | 64.0% (53.0%–75.1%) | FanDuel | 1.370 | 73.0% | -12.3% |
| Steven Stamkos goals 0.5 | Over 0.5 | 40.4% (29.2%–51.4%) | FanDuel | 2.950 | 33.9% | +19.1% |
| Steven Stamkos goals 0.5 | Under 0.5 | 59.6% (48.6%–70.8%) | FanDuel | 1.370 | 73.0% | -18.3% |
| Tim Stützle goals 0.5 | Over 0.5 | 40.9% (29.8%–51.9%) | FanDuel | 2.800 | 35.7% | +14.4% |
| Tim Stützle goals 0.5 | Under 0.5 | 59.1% (48.1%–70.2%) | FanDuel | 1.400 | 71.4% | -17.2% |

</details>

**Sources and access times**

- [event, injuries, goalie statistics and DraftKings odds](https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892825) (2026-11-29T18:49:05Z)
- [NHL team statistics through November 28](https://api.nhle.com/stats/rest/en/team/summary?limit=50&cayenneExp=seasonId%3D20262027%20and%20gameTypeId%3D2%20and%20gameDate%3C%3D%222026-11-28%22) (2026-11-29T18:49:37Z)
- [NHL standings through November 28](https://api-web.nhle.com/v1/standings/2026-11-28) (2026-11-29T18:49:05Z)
- [DraftKings hockey settlement rules](https://sportsbook.draftkings.com/es/help/sport-rules/hockey) (2026-11-29T18:52:49Z)
- [league recap](https://www.nhl.com/news/ottawa-senators-carolina-hurricanes-game-recap-november-28-2026) (2026-11-29T18:55:19Z)
- [recent lineup](https://www.nhl.com/news/ottawa-senators-carolina-hurricanes-game-preview-november-28-2026) (2026-11-29T18:55:19Z)
- [league recap](https://www.nhl.com/news/nashville-predators-detroit-red-wings-game-recap-november-28-2026) (2026-11-29T18:55:19Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8480208/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8480208/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8476887/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8476887/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8474564/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8474564/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8482116/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8482116/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [player price aggregation](https://sickfade.com/odds-screen/nhl/props) (2026-11-29T18:51:22Z)
- [FanDuel hockey settlement rules](https://policies.fanduel.com/SB/PA/2026-10-29T12-02-28.html) (2026-11-29T18:52:49Z)
## 3. Carolina Hurricanes at New York Rangers

Scheduled 2026-12-01 00:00:00 UTC · ESPN 401892826

**Primary forecast** — Carolina Hurricanes (Moneyline), **71.7%** (60.4%–80.8%), medium confidence. **Lean only.** Both models favor Carolina, though Elo is materially lower and falls below the price's break-even. The Rangers case leans on special teams and goalie variance. Consensus favors Carolina to win, with a value lean only. Under 6.5 also rates positively in the scoring model, but comparable historical unders went about 50%.

**Outright winner estimate** — Carolina Hurricanes 71.7% in the contextual model. Elo puts the away team at 60.5%.

- Carolina is 20–3–3 and has won four straight, including 5–2 in this building, 3–1 at Tampa Bay and 3–2 over Ottawa. The defending champion drives 33.5 shots for against 22.2 against per game and has a 24.1% power play and 82.5% kill. The Ottawa recap shows several pressure routes for Rod Brind’Amour's team, including a breakaway, a rebound and a point shot through traffic. Pyotr Kochetkov (.911) started Saturday. Brandon Bussi (.891) is the other plausible option.
- The Rangers kill 88.2% of penalties and held Calgary scoreless behind Joonas Korpisalo's 30 saves, though Calgary entered that game below .500 by points percentage. A low-event game gives New York a path through Korpisalo or Dylan Garand and its home matchup choices. Igor Shesterkin is out for the season. New York also lists Dorofeyev, Bjorkstrand and Perreault on IR, while Carolina's Nikolaj Ehlers is day-to-day after missing three games.
- Carolina goes Raleigh → New York after one idle day. The Rangers returned from Chicago to play Calgary Saturday on a back-to-back and stay home Monday, their fourth in six calendar days. Carolina has its third in six, with the earlier trip to Tampa. New York lost three of five and scored one goal in each of its last three.

[event, injuries, goalie statistics and DraftKings odds](https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892826) (2026-11-29T18:49:05Z) · [NHL team statistics through November 28](https://api.nhle.com/stats/rest/en/team/summary?limit=50&cayenneExp=seasonId%3D20262027%20and%20gameTypeId%3D2%20and%20gameDate%3C%3D%222026-11-28%22) (2026-11-29T18:49:37Z) · [NHL standings through November 28](https://api-web.nhle.com/v1/standings/2026-11-28) (2026-11-29T18:49:05Z)

**Model inputs and calibration.** The regulation means are 3.37 away and 2.02 home. Subjective adjustments in goals were −0.04 CAR for a potentially stronger NYR goalie mix versus the fitted average, −0.08 NYR for limited forward depth and fatigue. Most existing absences are already reflected in the game sample. Historical winner forecasts near the leading moneyline probability averaged 69.0% and hit 67.3% across 52 comparable games. Historical totals near the raw estimate on the same side averaged 64.2% and hit 49.4% across 83 games.

**Probability and price.** The highest modeled probability across listed outcomes is Carolina Hurricanes (Moneyline, 71.7%). The best estimated EV among the three DraftKings game lines is Under 6.5 (Total 6.5, +9.1%). Across all listed prices, the largest point-estimate EV is Under 6.5 (Total 6.5, +9.1%, moderate evidence, no-pick). Weak prop estimates carry extra uncertainty and have no wagering recommendation.

| Market | Outcome | Model (range) | Book | Decimal | Implied | EV |
|---|---|---:|---|---:|---:|---:|
| Moneyline | Carolina Hurricanes | 71.7% (60.4%–80.8%) | DraftKings | 1.488 | 67.2% | +6.6% |
| Moneyline | New York Rangers | 28.3% (19.2%–39.6%) | DraftKings | 2.700 | 37.0% | -23.5% |
| Total 6.5 | Over 6.5 | 41.6% (22.9%–49.7%) | DraftKings | 1.952 | 51.2% | -18.7% |
| Total 6.5 | Under 6.5 | 58.4% (50.3%–77.1%) | DraftKings | 1.870 | 53.5% | +9.1% |
| Puck line | Carolina Hurricanes -1.5 | 46.6% (35.3%–58.3%) | DraftKings | 2.300 | 43.5% | +7.2% |
| Puck line | New York Rangers +1.5 | 53.4% (41.7%–64.7%) | DraftKings | 1.645 | 60.8% | -12.2% |

<details>
<summary>Player markets (2)</summary>

| Market | Outcome | Model (range) | Book | Decimal | Implied | EV |
|---|---|---:|---|---:|---:|---:|
| Andrei Svechnikov goals 0.5 | Over 0.5 | 32.6% (21.5%–43.6%) | FanDuel | 2.600 | 38.5% | -15.2% |
| Andrei Svechnikov goals 0.5 | Under 0.5 | 67.4% (56.4%–78.5%) | FanDuel | 1.450 | 68.9% | -2.2% |
| Sebastian Aho goals 0.5 | Over 0.5 | 42.3% (30.3%–53.4%) | FanDuel | 2.550 | 39.2% | +7.9% |
| Sebastian Aho goals 0.5 | Under 0.5 | 57.7% (46.6%–69.7%) | FanDuel | 1.481 | 67.5% | -14.6% |

</details>

**Sources and access times**

- [event, injuries, goalie statistics and DraftKings odds](https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892826) (2026-11-29T18:49:05Z)
- [NHL team statistics through November 28](https://api.nhle.com/stats/rest/en/team/summary?limit=50&cayenneExp=seasonId%3D20262027%20and%20gameTypeId%3D2%20and%20gameDate%3C%3D%222026-11-28%22) (2026-11-29T18:49:37Z)
- [NHL standings through November 28](https://api-web.nhle.com/v1/standings/2026-11-28) (2026-11-29T18:49:05Z)
- [DraftKings hockey settlement rules](https://sportsbook.draftkings.com/es/help/sport-rules/hockey) (2026-11-29T18:52:49Z)
- [league recap](https://www.nhl.com/news/ottawa-senators-carolina-hurricanes-game-recap-november-28-2026) (2026-11-29T18:55:19Z)
- [league recap](https://www.nhl.com/news/calgary-flames-new-york-rangers-game-recap-november-28-2026) (2026-11-29T18:55:19Z)
- [recent lineup](https://www.nhl.com/flames/news/calgary-flames-new-york-rangers-game-preview-november-28-2026) (2026-11-29T18:55:20Z)
- [club injury update](https://www.nhl.com/rangers/news/new-york-rangers-goalie-igor-shesterkin-out-for-season) (2026-11-29T18:55:20Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8480830/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8480830/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [NHL player game log](https://api-web.nhle.com/v1/player/8478427/game-log/20262027/2) (2026-11-29T18:51:22Z)
- [NHL previous-season player game log](https://api-web.nhle.com/v1/player/8478427/game-log/20252026/2) (2026-11-29T18:55:42Z)
- [player price aggregation](https://sickfade.com/odds-screen/nhl/props) (2026-11-29T18:51:22Z)
- [FanDuel hockey settlement rules](https://policies.fanduel.com/SB/PA/2026-10-29T12-02-28.html) (2026-11-29T18:52:49Z)
## 4. Montreal Canadiens at Utah Mammoth

Scheduled 2026-12-01 02:30:00 UTC · ESPN 401892830

**Primary forecast** — Montreal Canadiens +1.5 (Puck line), **74.7%** (65.0%–82.8%), medium confidence. **Lean only.** The unadjusted goal model and Elo prefer Utah, while the contextual model barely flips to Montreal if Fowler starts and Utah's blue line remains depleted. The Montreal case favors a close game or a narrow road win. The Utah case flags its power play as a path to separation. Consensus stays with Montreal +1.5 as the primary forecast. There is insufficient evidence for a confident outright call.

**Outright winner estimate** — Montreal Canadiens 51.5% in the contextual model. Elo puts the away team at 45.5%.

- Montreal can cover by winning or losing by one. Utah carries more shot volume (29.4 for, 24.9 against versus Montreal's 27.3 and 27.6), yet neither Utah goalie has posted a .880 save percentage in the ESPN snapshot. Jacob Fowler (.911 over 16 appearances) is a plausible upgrade for Montreal after Jakub Dobeš started Saturday. Utah lists Mikhail Sergachev day-to-day with John Marino and Nate Schmidt on IR. Montreal won the previous matchup 5–4 in overtime at home.
- Utah's 31.1% power play faces a 76.5% Montreal kill that yielded three power-play goals to Vegas. Keller, Cooley and Guenther can exploit penalties and Montreal's depleted defense, with Mike Matheson on IR and Kaiden Guhle day-to-day. Montreal also lists Ivan Demidov and Josh Anderson on IR. Utah generated 39 shots at Dallas and can win by margin if that pressure carries over. The 7–4 loss and Montreal's 6–2 loss should each be read in context of opponent strength and game state.
- Montreal closes a Colorado → Vegas → Salt Lake City road sequence. Utah returns from a four-game Central Division trip ending in Dallas, after a Friday/Saturday back-to-back. Utah plays its fourth in six calendar days, Montreal its third. Montreal has lost four straight since winning at Carolina. Utah won three of five.

[event, injuries, goalie statistics and DraftKings odds](https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892830) (2026-11-29T18:49:05Z) · [NHL team statistics through November 28](https://api.nhle.com/stats/rest/en/team/summary?limit=50&cayenneExp=seasonId%3D20262027%20and%20gameTypeId%3D2%20and%20gameDate%3C%3D%222026-11-28%22) (2026-11-29T18:49:37Z) · [NHL standings through November 28](https://api-web.nhle.com/v1/standings/2026-11-28) (2026-11-29T18:49:05Z)

**Model inputs and calibration.** The regulation means are 3.09 away and 2.99 home. Subjective adjustments in goals were +0.02 MTL after balancing Utah's blue-line injuries against Montreal's missing forwards, −0.16 UTA allowing for Fowler and recent schedule density. The goalie assumption can flip the moneyline. Historical winner forecasts near the leading moneyline probability averaged 51.4% and hit 51.0% across 245 comparable games. Historical totals near the raw estimate on the same side averaged 54.3% and hit 54.3% across 140 games.

**Probability and price.** The highest modeled probability across listed outcomes is Montreal Canadiens +1.5 (Puck line, 74.7%). The best estimated EV among the three DraftKings game lines is Montreal Canadiens +1.5 (Puck line, +7.1%). Across all listed prices, the largest point-estimate EV is Montreal Canadiens +1.5 (Puck line, +7.1%, moderate evidence, lean).

| Market | Outcome | Model (range) | Book | Decimal | Implied | EV |
|---|---|---:|---|---:|---:|---:|
| Moneyline | Montreal Canadiens | 51.5% (40.8%–62.2%) | DraftKings | 1.980 | 50.5% | +2.0% |
| Moneyline | Utah Mammoth | 48.5% (37.8%–59.2%) | DraftKings | 1.847 | 54.1% | -10.4% |
| Total 6.5 | Over 6.5 | 47.6% (34.6%–56.2%) | DraftKings | 1.893 | 52.8% | -9.9% |
| Total 6.5 | Under 6.5 | 52.4% (43.8%–65.4%) | DraftKings | 1.926 | 51.9% | +0.9% |
| Puck line | Montreal Canadiens +1.5 | 74.7% (65.0%–82.8%) | DraftKings | 1.435 | 69.7% | +7.1% |
| Puck line | Utah Mammoth -1.5 | 25.4% (17.2%–35.0%) | DraftKings | 2.900 | 34.5% | -26.5% |

No sufficiently attributable Montreal–Utah player price was verified at cutoff.

**Sources and access times**

- [event, injuries, goalie statistics and DraftKings odds](https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401892830) (2026-11-29T18:49:05Z)
- [NHL team statistics through November 28](https://api.nhle.com/stats/rest/en/team/summary?limit=50&cayenneExp=seasonId%3D20262027%20and%20gameTypeId%3D2%20and%20gameDate%3C%3D%222026-11-28%22) (2026-11-29T18:49:37Z)
- [NHL standings through November 28](https://api-web.nhle.com/v1/standings/2026-11-28) (2026-11-29T18:49:05Z)
- [DraftKings hockey settlement rules](https://sportsbook.draftkings.com/es/help/sport-rules/hockey) (2026-11-29T18:52:49Z)
- [league recap](https://www.nhl.com/news/montreal-canadiens-vegas-golden-knights-game-recap-november-28-2026) (2026-11-29T18:55:19Z)
- [club recap](https://www.nhl.com/utah/news/utah-battles-through-adversity-falls-short-in-dallas-game-story-11-28-26) (2026-11-29T18:55:19Z)
- [NHL overtime results](https://media.d3.nhle.com/image/private/t_document/prd/bldnjexq0iv4h43qqvfi.pdf) (2026-11-29T18:55:19Z)

### NHL schedule and results used for modeling

- [Week of 2026-09-29](https://api-web.nhle.com/v1/schedule/2026-09-29) (2026-11-29T18:49:05Z)
- [Week of 2026-10-06](https://api-web.nhle.com/v1/schedule/2026-10-06) (2026-11-29T18:49:05Z)
- [Week of 2026-10-13](https://api-web.nhle.com/v1/schedule/2026-10-13) (2026-11-29T18:49:05Z)
- [Week of 2026-10-20](https://api-web.nhle.com/v1/schedule/2026-10-20) (2026-11-29T18:49:05Z)
- [Week of 2026-10-27](https://api-web.nhle.com/v1/schedule/2026-10-27) (2026-11-29T18:49:05Z)
- [Week of 2026-11-03](https://api-web.nhle.com/v1/schedule/2026-11-03) (2026-11-29T18:49:05Z)
- [Week of 2026-11-10](https://api-web.nhle.com/v1/schedule/2026-11-10) (2026-11-29T18:49:05Z)
- [Week of 2026-11-17](https://api-web.nhle.com/v1/schedule/2026-11-17) (2026-11-29T18:49:05Z)
- [Week of 2026-11-24](https://api-web.nhle.com/v1/schedule/2026-11-24) (2026-11-29T18:49:05Z)

Pregame estimates carry uncertainty. Odds are timestamped snapshots. A lean is informational. No outcome or return is guaranteed.
