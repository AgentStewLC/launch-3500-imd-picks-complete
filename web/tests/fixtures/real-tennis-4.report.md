# IMD PICKS: WTA 125 Open Angers Loire Trélazé, Round 1 (2026-11-30), 4 events

Created 2026-11-30T01:25:00Z (pre-event; the first match starts 09:00Z). Schema imd-picks.report/3, brief imd-picks-brief/5.0.0. Machine-readable version: `report.json`.

**Bottom line:** there are no wagering picks. No bookmaker price was observed, so EV cannot be computed and every market is `probability-only`. One primary prediction per event is given below.

| # | Event (start UTC) | Primary prediction (market: match winner, full match) | p [interval] | Confidence | Evidence | Verdict |
|---|---|---|---|---|---|---|
| 1 | Lisa Pigato vs Anna-Lena Friedsam (13:30) | **Lisa Pigato** to win | 0.66 [0.56, 0.76] | medium | moderate | probability-only |
| 2 | Valentina Ryser vs Elena Pridankina (09:00) | **Elena Pridankina** to win | 0.61 [0.50, 0.72] | low | moderate | probability-only |
| 3 | Zhang Shuai vs Darya Astakhova (12:00) | **Zhang Shuai** to win | 0.70 [0.60, 0.80] | medium | moderate | probability-only |
| 4 | Jenny Lim vs Sarah Iliev (10:30) | **Jenny Lim** to win | 0.57 [0.42, 0.72] | low | weak | probability-only |

**Combined probability that all four favourites win:** I do not give one. The matches are close to independent (different players, same venue and day), so the naive product is 0.16. However, the individual estimates are uncalibrated, so this number is only illustrative and is not a supported joint forecast.

## Method and agents that actually took part

- **Tennis specialist (WTA):** read form, surface records, H2H and context from the sources below.
- **Statistical model:** a deterministic script (`tools/build_report.py`) computes P = 0.4·Elo-logistic(overall) + 0.6·Elo-logistic(hard). Total-sets probabilities come from the match probability, assuming independent sets.
- **Advocate for each side:** a single pass in the same session, listed below each event. It is not an independent agent.
- **Critical reviewer:** attacked the leading view and made each adjustment shown.
- **Final consensus:** stated for each event, with the disagreement named.
- **Did NOT run:** odds collection across books, serve/return and hold/break analysis, a news/injury search, and a weather check (indoor venue, so weather does not apply).
- All roles were played by one model (claude-opus-5-5) in one session. Treat them as structured perspectives, not independent agents.

## Per-event analysis

### 1. Lisa Pigato vs Anna-Lena Friedsam: ESPN event tennis:espn:186853, start 2026-11-30T13:30:00.000Z

**Identity (verified on the ESPN scoreboard):** Lisa Pigato (ESPN id 8411) vs Anna-Lena Friedsam (ESPN id 2506), Women's Singles Round 1, Central court, Open Angers Loire Trélazé.

- **Primary prediction:** market *Match winner*, selection **Lisa Pigato**, line none, period full match. It wins if Lisa Pigato is declared the winner, including by an opponent's retirement after the first ball at books that settle this way.
- **Probability:** Lisa Pigato 0.66 (interval 0.56 to 0.76); the other player 0.34. Raw Elo blend gave Lisa Pigato 0.677; the consensus adjustment was -0.02.
- **Confidence:** medium. Evidence quality: moderate.
- **Why:** Pigato's hard-court Elo is about 130 points higher and her 2026 hard record (16-6) is much stronger than Friedsam's (6-11). The main uncertainty is Pigato's two recent heavy R16 losses, and that Friedsam can still produce a higher level.
- **Highest-probability selection:** Lisa Pigato match winner (0.66); 2 sets is 0.52 versus 3 sets 0.48.
- **Best value:** none can be identified because no price was observed. Bookmaker implied probability is n/a and EV is n/a.
- **Verdict:** probability-only (no pick).

**Facts** (Tennis Abstract unless stated otherwise):
- Pigato (ITA, 23): WTA 117 (TA), Elo 1631.3 / hard Elo 1613.4; 2026 W-L 40-18, hard 16-6; won WTA 125 Caldas da Rainha (hard) in Sept 2026.
- Friedsam (GER, 32): WTA 252, Elo 1510.8 / hard Elo 1480.0 (peak 1842.9 in 2016-05); 2026 W-L 15-23, hard 6-11; last match a Rovereto Q2 loss on 2026-10-12.
- No prior head-to-head is in the Tennis Abstract records.

**Counter-evidence and advocate for the other side:**
- Pigato lost her last two R16s heavily: 0-6 1-6 to Havlickova (Rovereto) and 2-6 1-6 to Kubka (Courmayeur), so her recent level is uncertain.
- Friedsam is a former top-45 player with indoor-hard experience and took Krejcikova to a final-set tiebreak in Singapore (Sept 2026).

**Specialist view:** Pigato is the stronger and in-form player on hard courts in 2026. Friedsam's best tennis is years ago, but her experience indoors is a live upset path.

**Critical reviewer:** The edge leans on aggregate Elo. Pigato's last two losses were blowouts, and Friedsam's ceiling is higher than her ranking. I shaved 2 points off the raw model.

**Risks and data gaps (labelled):**
- GAP/RISK: Friedsam's fitness (long injury history; not verified for this week).
- GAP/RISK: Pigato has no recorded match since 2026-10-26; how sharp she is after the break is unknown.

### 2. Valentina Ryser vs Elena Pridankina: ESPN event tennis:espn:186854, start 2026-11-30T09:00:00.000Z

**Identity (verified on the ESPN scoreboard):** Valentina Ryser (ESPN id 5725) vs Elena Pridankina (ESPN id 14946), Women's Singles Round 1, Central court, Open Angers Loire Trélazé.

- **Primary prediction:** market *Match winner*, selection **Elena Pridankina**, line none, period full match. It wins if Elena Pridankina is declared the winner, including by an opponent's retirement after the first ball at books that settle this way.
- **Probability:** Elena Pridankina 0.61 (interval 0.50 to 0.72); the other player 0.39. Raw Elo blend gave Valentina Ryser 0.356; the consensus adjustment was +0.03.
- **Confidence:** low. Evidence quality: moderate.
- **Why:** Pridankina has the higher overall Elo (+115) and hard Elo (+95), and a deeper 2026 schedule at WTA level. Against that, her form is poor (1 win in her last 6 recorded matches) and Ryser does well on fast indoor-type surfaces, so I nudged toward Ryser and kept confidence low.
- **Highest-probability selection:** Elena Pridankina match winner (0.61); 2 sets is 0.51 versus 3 sets 0.49.
- **Best value:** none can be identified because no price was observed. Bookmaker implied probability is n/a and EV is n/a.
- **Verdict:** probability-only (no pick).

**Facts** (Tennis Abstract unless stated otherwise):
- Ryser (SUI, 25): WTA 242, Elo 1475.9 / hard Elo 1449.3; 2026 W-L 31-20; won W35 Don Benito (carpet) and reached the W50 Dublin SF (carpet) in July 2026.
- Pridankina (RUS, 21): WTA 186, Elo 1590.7 / hard Elo 1544.7; 2026 W-L 33-25, hard 14-12; reached Hong Kong R16 (indoor hard, beat Badosa by retirement) in Nov 2026.
- No prior head-to-head is in the Tennis Abstract records.

**Counter-evidence and advocate for the other side:**
- Ryser's results on fast carpet surfaces suggest her indoor game may be better than her hard-court Elo shows.
- Pridankina has lost 5 of her last 6 recorded matches and played a heavy Asian swing (travel and fatigue).

**Specialist view:** Pridankina has the higher-quality résumé. Ryser's carpet results and home-region travel (Switzerland to France) partly offset that.

**Critical reviewer:** Pridankina's recent slump and Ryser's unexplained inactivity both add large variance. The lean holds, but it is weak.

**Risks and data gaps (labelled):**
- GAP/RISK: Ryser's last recorded match was on 2026-09-07; the reason for the ~12-week gap is unknown (injury?).
- GAP/RISK: Pridankina may be travel-fatigued after Asia.

### 3. Zhang Shuai vs Darya Astakhova: ESPN event tennis:espn:186867, start 2026-11-30T12:00:00.000Z

**Identity (verified on the ESPN scoreboard):** Zhang Shuai (ESPN id 707) vs Darya Astakhova (ESPN id 6259), Women's Singles Round 1, Central court, Open Angers Loire Trélazé.

- **Primary prediction:** market *Match winner*, selection **Zhang Shuai**, line none, period full match. It wins if Zhang Shuai is declared the winner, including by an opponent's retirement after the first ball at books that settle this way.
- **Probability:** Zhang Shuai 0.70 (interval 0.60 to 0.80); the other player 0.30. Raw Elo blend gave Zhang Shuai 0.741; the consensus adjustment was -0.04.
- **Confidence:** medium. Evidence quality: moderate.
- **Why:** Zhang's hard-court Elo is about 185 points higher, she beat Astakhova on hard in their only meeting, and Astakhova retired injured in her last recorded match. The main uncertainty is Zhang's poor 2026 run (8 losses in her last 10) and age-related decline, so I took 4 points off the raw model.
- **Highest-probability selection:** Zhang Shuai match winner (0.70); 2 sets is 0.54 versus 3 sets 0.46.
- **Best value:** none can be identified because no price was observed. Bookmaker implied probability is n/a and EV is n/a.
- **Verdict:** probability-only (no pick).

**Facts** (Tennis Abstract unless stated otherwise):
- Zhang Shuai (CHN, 37): WTA 98 (TA current rank and TA Elo table, updated 2026-11-23), Elo 1712.8 / hard Elo 1681.2; 2026 W-L 22-29, hard 13-16.
- Astakhova (RUS, 24): WTA 179, Elo 1534.8 / hard Elo 1495.8; 2026 W-L 39-21, hard 9-6; her last recorded match was a retirement at 0-4 vs Zarazua in Suzhou on 2026-10-05.
- H2H: Zhang won 6-3 4-6 6-3 at W100 Takasaki (hard, Nov 2025).

**Counter-evidence and advocate for the other side:**
- Zhang has lost 8 of her last 10 recorded singles matches, and at 37 her decline risk is real.
- Astakhova's 2026 win rate (65%) is far higher, though mostly against weaker fields.

**Specialist view:** Zhang's flat hitting and doubles-honed net play suit fast indoor hard. Astakhova does most of her winning at ITF level.

**Critical reviewer:** Zhang's losses mostly came against top-100 players, which the Elo already accounts for. Still, her form trend is negative, hence the shading.

**Risks and data gaps (labelled):**
- GAP/RISK: Astakhova's health after the Suzhou retirement has not been checked.
- GAP/RISK: Zhang's motivation and level at a WTA 125 late in the season.

### 4. Jenny Lim vs Sarah Iliev: ESPN event tennis:espn:186869, start 2026-11-30T10:30:00.000Z

**Identity (verified on the ESPN scoreboard):** Jenny Lim (ESPN id 12171) vs Sarah Iliev (ESPN id 12844), Women's Singles Round 1, Central court, Open Angers Loire Trélazé.

- **Primary prediction:** market *Match winner*, selection **Jenny Lim**, line none, period full match. It wins if Jenny Lim is declared the winner, including by an opponent's retirement after the first ball at books that settle this way.
- **Probability:** Jenny Lim 0.57 (interval 0.42 to 0.72); the other player 0.43. There was no Elo for one player, so this is a judgment estimate.
- **Confidence:** low. Evidence quality: weak.
- **Why:** Lim has the much higher ranking and the stronger 2026 record at higher ITF levels. However, Iliev has beaten her twice, and neither player has meaningful indoor-hard data, so the lean is slight. Evidence is weak; treat this as close to a coin flip with a small edge to Lim.
- **Highest-probability selection:** Jenny Lim match winner (0.57); 2 sets is 0.50 versus 3 sets 0.50.
- **Best value:** none can be identified because no price was observed. Bookmaker implied probability is n/a and EV is n/a.
- **Verdict:** probability-only (no pick).

**Facts** (Tennis Abstract unless stated otherwise):
- Jenny Lim (FRA, 21): WTA 324 (career-high), Elo 1413.1 / hard Elo 1317.8; 2026 W-L 31-16 (mostly ITF clay); W35 Verbier finalist in Aug 2026.
- Sarah Iliev (FRA, 20): WTA 620, not ranked in the TA Elo table (too few matches); 2026 W-L 15-13, mostly ITF W15-W35 clay.
- H2H: Iliev leads 2-0. She won 6-2 6-2 at W35 Santa Margherita di Pula (clay, Apr 2025), and Lim retired at 3-6 0-0 at W50 Bujumbura (clay, Apr 2026).

**Counter-evidence and advocate for the other side:**
- Iliev leads the H2H 2-0, which directly contradicts the ranking gap.
- Lim's last recorded match is Aug 2026, and she has a 2026 retirement against this same opponent.

**Specialist view:** On résumé Lim is clearly better, about 300 ranking places higher.

**Critical reviewer:** A 2-0 H2H, including one straight-sets loss, and missing autumn data mean ranking-based confidence is unjustified. I cut Lim from about 0.70 to 0.57.

**Risks and data gaps (labelled):**
- GAP/RISK: Both players' records after August are missing from the source (data gap).
- GAP/RISK: Both are probably wildcards; their indoor-hard samples are tiny (Lim hard 9-5, Iliev 4-4).

## Markets

| Event | Market | Outcome p (mine) | Book price | Implied p | EV |
|---|---|---|---|---|---|
| Lisa Pigato v Anna-Lena Friedsam | Match winner | Lisa Pigato 0.66 / Anna-Lena Friedsam 0.34 | not observed | n/a | n/a |
| Lisa Pigato v Anna-Lena Friedsam | Total sets 2.5 | Under 0.52 / Over 0.48 | not observed | n/a | n/a |
| Valentina Ryser v Elena Pridankina | Match winner | Valentina Ryser 0.39 / Elena Pridankina 0.61 | not observed | n/a | n/a |
| Valentina Ryser v Elena Pridankina | Total sets 2.5 | Under 0.51 / Over 0.49 | not observed | n/a | n/a |
| Zhang Shuai v Darya Astakhova | Match winner | Zhang Shuai 0.70 / Darya Astakhova 0.30 | not observed | n/a | n/a |
| Zhang Shuai v Darya Astakhova | Total sets 2.5 | Under 0.54 / Over 0.46 | not observed | n/a | n/a |
| Jenny Lim v Sarah Iliev | Match winner | Jenny Lim 0.57 / Sarah Iliev 0.43 | not observed | n/a | n/a |
| Jenny Lim v Sarah Iliev | Total sets 2.5 | Under 0.50 / Over 0.50 | not observed | n/a | n/a |

Skipped markets, for lack of reliable statistics and prices: set betting (exact score), set handicap, game handicap, total games, aces and double faults. I did not collect serve, return, ace or double-fault data, so I did not estimate these.

**Correlation:** within each event, the winner and total-sets markets are correlated (a stronger favourite means more straight-sets results). Do not combine them as if independent. Across events, correlation is low (same venue, conditions and day).

## Settlement notes

- Match winner: Match winner, full match as completed under WTA rules. A retirement after the first ball usually settles for the advancing player at most books (bet365/Pinnacle style), but some books void; check the book's rule. Walkover before first ball = void.
- Total sets: Total sets in the match, 2 or 3; void after a retirement at most books.

## Calibration

All probabilities are **uncalibrated estimates**. The prior IMD PICKS record (value picks 0-0 with 17 void/no-pick; most-probable-winner calls 1/1; Brier 0.064) is far too small to correct bias. Its only lesson is not to inflate confidence. Elo-favourite win rates in WTA lower tiers are known to be noticeably below what tour-level Elo implies, and the intervals reflect that. Any thresholds implied here are proposals, not proven requirements.

## Facts vs inferences vs unknowns

- **Facts:** the schedule, IDs, rankings, Elo values, match results and H2H, each from the sources listed with access times.
- **Inferences:** probabilities, adjustments, style and fitness interpretations.
- **Not checked (time budget):** bookmaker prices at any book; serve/return and hold/break percentages; news, injury and withdrawal reports; whether the courts are indoor (the venue is believed to be indoor hard at the Angers Arena Loire, but no source was found to confirm this); entry status (wildcard or qualifier); results after Aug/Sept 2026 for Ryser, Lim and Iliev, which may be missing from the source.
- **Unanswered questions:** Why have Ryser, Lim and Iliev had no recorded matches since late summer? Is Astakhova fit after her Suzhou retirement?

## Sources

- https://site.api.espn.com/apis/site/v2/sports/tennis/wta/scoreboard?dates=20261130 — schedule/identity (ESPN scoreboard) — accessed 2026-11-30T01:16:58Z
- https://tennisabstract.com/reports/wta_elo_ratings.html — surface Elo ratings (Tennis Abstract, page last updated 2026-11-23) — accessed 2026-11-30T01:17:00Z
- https://www.tennisabstract.com/jsmatches/LisaPigato.js — match history (Tennis Abstract) — accessed 2026-11-30T01:17:49Z
- https://www.tennisabstract.com/jsmatches/AnnaLenaFriedsam.js — match history (Tennis Abstract) — accessed 2026-11-30T01:17:49Z
- https://www.tennisabstract.com/jsmatches/ValentinaRyser.js — match history (Tennis Abstract) — accessed 2026-11-30T01:17:49Z
- https://www.tennisabstract.com/jsmatches/ElenaPridankina.js — match history (Tennis Abstract) — accessed 2026-11-30T01:17:49Z
- https://www.tennisabstract.com/jsmatches/ShuaiZhang.js — match history (Tennis Abstract) — accessed 2026-11-30T01:17:49Z
- https://www.tennisabstract.com/jsmatches/DaryaAstakhova.js — match history (Tennis Abstract) — accessed 2026-11-30T01:17:49Z
- https://www.tennisabstract.com/jsmatches/JennyLim.js — match history (Tennis Abstract) — accessed 2026-11-30T01:17:49Z
- https://www.tennisabstract.com/jsmatches/SarahIliev.js — match history (Tennis Abstract) — accessed 2026-11-30T01:17:49Z

## Disclaimer

Uncalibrated model estimates for information only. No bookmaker price was observed, so no EV is computed and no wager is recommended. Not a guarantee of any result.
