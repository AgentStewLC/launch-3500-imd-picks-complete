# IMD PICKS

## V17.1 (2026-12-02, this round): review fixes for V17

This revision answers the five review findings on V17 (commit c4dc3cc). V17 itself (single-stage native research brief `imd-picks-brief/6.0.0`, report schema 5, recovered job 2ca87b37 at `#/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf`, Delivery problem panel) is unchanged in behaviour. Payment, wallets, swap, contracts, the Worker and the report design are untouched.

**What changed**
- **The export is rebuilt from the V17 source.** In V17, `dist/` was stale: it was last written in 231429d and still sent the two-stage `imd-picks-brief/5.1.0` body that lost job 2ca87b37. `npm run build` now regenerates it. `dist/assets/index-DcSkXwZ0.js` carries `imd-picks-brief/6.0.0`, `imd-picks.report/5` and the `#/recovered` route. `dist/recovered/2ca87b37-…/manifest.json` and `research.md` ship with it, and the research file's SHA-256 matches its manifest.
- **The internal payment split is hidden.** The How It Works sentence "0.5 IMD funds Swarm research; the remaining amount is distributed to the burn address and developer wallets…" is removed (`web/src/pages.tsx:1361`). Its entries are also deleted from `web/src/i18n-v161.ts` (key plus 10 rows) and `web/src/i18n-hi.ts`. The contract link, the tier prices and the checkout code are unchanged.
- **The failed-job panel states only a real path** (`web/src/pages.tsx:391`). It now reads: "This job stopped before delivering a report and is not shown as complete. Contact IdentityMD with job {full job id} and your transaction hash to ask for a retry of the unfinished stage." The promise of a free operator re-open is gone, because no code backs it and it contradicted "Payment is final".
- **Recovered report fallback title** (`web/src/recoveredpage.tsx:46`) now says "Recovered research · {n} events · {leagues}", with the leagues taken from the events instead of a fixed "NHL games".
- **Translations:** the 23 V17 strings now have entries in all 10 non-English languages (`web/src/i18n-ui/v29.ts`, merged in `i18n-ui/index.ts` and `i18n-hi.ts`). These are the worker's own translations and have not been reviewed by native speakers.
- **Tests:** `web/tests/v162.test.mjs` asserted that `dist/` still carried the pre-V17 two-stage builder. It had passed only because `dist/` was stale. It now asserts the V17 single-stage builder. New `web/tests/v171-revision.test.mjs` (5 tests) covers the five findings against the built export.

**Checks run this round (after the last source change)**

| Command | Result |
|---|---|
| `cd web && npm ci && npm run build` (`tsc --noEmit && vite build` into `../dist`) | built, with only the existing chunk-size warning |
| `cd web && npx tsc --noEmit` | exit 0 |
| `cd web && node scripts/i18n-check.mjs` | PASS, 949 strings × 10 languages (before the fix, `--list` reported 22 missing keys per language) |
| `cd web && node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/*.test.mjs server/indexer.test.mjs` | 222 tests: 221 pass, 0 fail, 1 skipped (the same skip as before) |
| `cd web && node --test tests/v17.test.mjs tests/v171-revision.test.mjs` | 10 pass |
| `cd web && node --test --experimental-strip-types worker/test/*.test.mjs` | 35 pass (Worker untouched) |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` (Playwright Chromium; system libraries and fonts unpacked outside the repo) | 16/16 checks pass (render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion, share). The 390 screenshot shows the logo, the headline "Get Swarm sports forecasts", the one-line price and **Select events** on the first screen. |
| Chromium render of `dist/` served locally: `#/how` and `#/recovered/2ca87b37…` in English at 390 and 1440, and in Hindi at 390 | `#/how` payment terms: no split text, checkout link present. The recovered page shows the Hindi heading and status note when Hindi is selected. 0 px horizontal overflow and 0 page errors at every width. |

**Limitations.**
- The Delivery problem row for a job *without* bundled recovery was not rendered, because that needs a live IMD job API answer of `blocked` or `failed` for another job. It is checked from source and by the unit test.
- ESPN and other cross-origin feeds are blocked by CORS when served from `127.0.0.1`, so the local render shows "ESPN schedules could not be loaded". That comes from the local origin, not from this change.
- No real Swarm job or payment was run in this round.

## V16.8.2 (2026-12-01, this round): MLB review fixes

This revision answers the three review findings on V16.8.1. It changes MLB only (`web/src/mlb.ts`, one filter in `web/src/games.tsx`). Other sports, navigation, design, predictions, PDF reports, IMD Checkout, contracts, treasury addresses, the Cloudflare Worker and IMD Swarm settlement are unchanged. Nothing was deployed.

**What changed**
- **A stalled ESPN day no longer discards the official schedule** (`loadMlbBounded`, `espnMlbDays`).
  - The 10 s bound (`MLB_TIMEOUT_MS`) now covers the official MLB Stats API schedule read only. If that read fails or stalls, MLB still falls back to ESPN only, as before.
  - Once the schedule has arrived, its fixtures are kept. Each ESPN scoreboard day has its own 8 s deadline (`ESPN_DAY_TIMEOUT_MS`). A day that does not answer is aborted and becomes a dated `timeout` coverage gap with **Retry schedules**. Its fixtures stay View only.
- **The season's last final no longer hides next season** (`upcomingMlb`).
  - The first request still starts on the previous official date, so evening games after UTC midnight stay listed.
  - The off-season search now starts the day after that window. If a window it finds holds only completed, cancelled or past fixtures, it moves to the next listed date. It reads at most `MLB_DISCOVERY_WINDOWS` = 4 windows.
- **Date-only MLB fixtures stay listed on their published day** (`mlbDateOnlyOpen`, used in `summarize`).
  - A fixture whose start time is to be confirmed (`startTimeTBD`) stays in the calendar through its official date, even after the API's placeholder time has passed. This is the same rule `upcomingMlb` already used.
  - Its card still reads "Time to be confirmed" and View only. Confirmed starts keep the existing rule: they are listed only while their start is in the future.

**Live MLB Stats API read** (2026-12-01 19:10 UTC, `docs/validation/v16.8.2/mlb-live-check.txt`): **111 upcoming MLB games retrieved**, 19–25 Feb 2027. 84 are selectable and 0 ESPN days are gaps. The off-season search now starts on 2026-12-09, not on the already-read 2026-11-30. The latest final is still read: Brewers 4 at Rays 1, 28 Oct (World Series).

**Checks run this round**

| Command | Result |
|---|---|
| `cd web && npm ci && npm run build` (runs `tsc --noEmit`, then `vite build` into `dist/`) | built (only the existing chunk-size warning) |
| `cd web && npx tsc --noEmit` | exit 0 |
| `cd web && node scripts/i18n-check.mjs` | PASS, 927 strings × 10 languages (no new strings) |
| `cd web && node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/*.test.mjs server/indexer.test.mjs` | 212 tests: 211 pass, 0 fail, 1 skipped (the same skip as before) |
| `cd web && node --test tests/v1682-revision.test.mjs tests/v168-revision.test.mjs tests/v168-mlb.test.mjs` | 22 pass. There is one new test per finding in `v1682-revision` (`docs/validation/v16.8.2/unit-tests-mlb.txt`). |
| `cd web && node --test --experimental-strip-types worker/test/*.test.mjs` | 35 pass (Worker untouched) |
| `PW=<playwright index.mjs> SHOTS=<dir> node web/scripts/mlb-revision-replay.mjs dist r1 r2 r3 f1 f2 f3 f8` | Chromium at 390×844 (1440×900 for Home). See below. |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 16/16 at 320, 390 and 1440 (`artifacts/taste-results.txt`) |

**Browser replay** (`docs/validation/v16.8.2/replay-before.json` on the V16.8.1 export, `replay-after.json` on this one):
- **r1: ESPN 19 Feb left pending, 17 official fixtures, 1 Dec.** Before: "MLB Stats API unavailable: showing ESPN's MLB schedule", 0 cards, 0 retry buttons. After: the off-season board, 17 View-only cards, the coverage-gap note for 2/19/2027 and 1 **Retry schedules**.
- **r2: 29 Oct, with the Oct 28 final and the 17 Feb 19 fixtures.** Before: the app read Oct 28–Nov 3 again, showed 0 cards and "No upcoming MLB games have been published…". After: discovery starts on 2026-11-06, the app reads Feb 19–25 and shows 17 cards.
- **r3: 19 Feb at 8:00 AM in Los Angeles; Guardians at Reds and Northeastern at Red Sox are TBD with a placeholder of 08:33Z.** Before: 15 cards. After: 17 cards. Both TBD games read "Friday, February 19 · Time to be confirmed", are disabled and are View only.
- The V16.8.1 regression scenarios still give the same results: f1 (invalid JSON, 17 View-only cards and the gap note), f2 (placeholder ESPN time held), f5 (date search), f10 (Home Next up empty), f3 (evening game after UTC midnight) and f8 (empty schedule message).

**Limitations.** The replays use recorded or synthetic API responses at fixed clocks. Live ESPN and MLB reads were made only by `mlb-live-check.mjs`. The preview at imdpicks-v15-preview.imd.site is published from this commit's `dist/` by IMD, not by this job.

## V16.8.1 (2026-12-01): MLB review fixes

This revision fixes the 10 review findings on the V16.8 MLB feed. It changes MLB only. Other sports, navigation, predictions, PDF reports, IMD Checkout, contracts, treasury addresses, the Cloudflare Worker and Swarm settlement are unchanged.

**What changed**
- **An ESPN day with bad data is a gap, not a failure** (`web/src/mlb.ts`, `espnMlbDays`).
  - Each ESPN day is read on its own. An HTTP error, a network error, a body that is not JSON, or an unreadable payload becomes a dated coverage gap for that day.
  - The official MLB schedule stays listed. Games on that day are View only, and the existing "Coverage gap" note with **Retry schedules** names the day.
- **MLB's confirmed start time wins** (`toGames`).
  - A matched game is selectable only when ESPN's own time is confirmed (`timeValid` is not false) and is within one minute of MLB's.
  - Otherwise the card and Compare show MLB's start time. The card reads View only: "ESPN's start time does not match the MLB Stats API yet. Research opens when both sources agree." ESPN's id is kept for research.
  - When the two times agree, ESPN's start string is kept, so the payment recheck and job line read exactly what they read before.
- **Evening games after UTC midnight stay listed** (`upcomingMlb`). The schedule request starts on the previous official date. Confirmed games must still start in the future. Date-only (TBD) games keep their previous rule.
- **Other sports never wait for MLB** (`web/src/games.tsx`, `loadGames`/`loadAll`/`refreshSchedule`).
  - On the first load, the other leagues are shown as soon as their reads settle. The Baseball tab says "Loading the MLB schedule…" meanwhile.
  - The MLB read is limited to 10 s (`MLB_TIMEOUT_MS`, `loadMlbBounded`). After that, MLB falls back to the existing ESPN-only read.
  - A background refresh still keeps the last full schedule on screen until the new one is complete.
- **`VITE_MLB_STATSAPI=off` turns off every Stats API read.** The Baseball board (scores and credit) and the MLB statistics panel are not rendered, so no request goes to statsapi.mlb.com.
- **View-only MLB cards stay at full opacity.** Only the "View only" / "Time unconfirmed" label is muted (`.game.off.view`, `.game.view .add` in `web/src/styles.css`). Other sports keep the existing `.game.off` style.
- **Empty schedule message.** When the Stats API returns no games, the board says "No upcoming MLB games have been published in the schedule window." and shows the read time.
- **Latest final score.** The scores fallback walks back through the last 5 dates with fixtures until it finds a completed game with both scores. A postponed game no longer hides the latest final.
- **Search by date.** A date-only MLB fixture matches a date search and the date filter by its published date, not ESPN's placeholder time (`eventDay`, `web/src/search.ts`; `inDay`, `web/src/games.tsx`). Confirmed starts still match the viewer's local day.
- **Next up.** The Home "Next up" list and "Upcoming events" leave out MLB fixtures that cannot be selected (TBD, not on ESPN, or start times that disagree). They stay in the Baseball calendar.
- **Translations.** 3 new strings, in all 10 languages (`web/src/i18n-ui/v28.ts`).

**Live MLB Stats API read** (2026-12-01 18:38 UTC, `docs/validation/v16.8.1/mlb-live-check.txt`): **111 upcoming MLB games retrieved**, 19–25 Feb 2027:
- 84 selectable;
- 27 date-only (start time to be announced);
- 1 not on ESPN;
- 0 held by the new time-agreement rule.

The endpoints and the earlier sample responses are unchanged (see the V16.8 section below and `docs/validation/v16.8/api-responses.json`).

**Checks run this round**

| Command | Result |
|---|---|
| `cd web && npm ci && npm run build` (runs `tsc --noEmit`, then `vite build` into `dist/`) | built (only the existing chunk-size warning) |
| `cd web && npx tsc --noEmit` | exit 0 |
| `cd web && node scripts/i18n-check.mjs` | PASS, 927 strings × 10 languages |
| `cd web && node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/*.test.mjs server/indexer.test.mjs` | 209 tests: 208 pass, 0 fail, 1 skipped (the same skip as before) |
| `cd web && node --test tests/v168-mlb.test.mjs tests/v168-revision.test.mjs` | 19 pass. `v168-revision` has one test per finding. In `v168-mlb`, one assertion was updated: the first request now starts on 2026-11-30. |
| `cd web && node --test --experimental-strip-types worker/test/*.test.mjs` | 35 pass (Worker untouched) |
| `node web/scripts/mlb-revision-replay.mjs <dist>`: Chromium at 390×844 (1440×900 for Home) with the reviewer's responses replayed | see below |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 16/16 at 320, 390 and 1440 (`artifacts/taste-results.txt`) |

**Browser replay** (`docs/validation/v16.8.1/replay-before.json` on the previous export, `replay-after.json` on this one):
- **Invalid ESPN JSON for 19 Feb, 17 official fixtures:** before, 0 MLB cards and no gap note. After, 17 View-only cards, the coverage-gap note and a retry.
- **Blue Jays at Pirates, ESPN time is a placeholder** (New York): before, 12:00 AM and selectable. After, 1:05 PM, disabled, View only.
- **Opacity of the Northeastern at Red Sox card with Compare open:** before 0.55, after 1.
- **Search "2027-02-19" for Guardians at Reds** (Los Angeles): before 0 matches (it matched 2027-02-18). After, 1 match, and 0 for 2027-02-18.
- **Home "Next up" at 1440:** before, it listed three MLB fixtures that cannot be selected. After, it lists none.
- **2027-07-01T00:15Z in Los Angeles:** before, only the 1 Jul game. After, the 30 Jun 7:10 PM game is listed too.
- **MLB request left pending, 9 NHL + 8 NBA:** before, 4 skeletons and 0 cards at 3 s and at 12.5 s. After, 17 cards and the NHL chip at 3 s, and still 17 cards (no skeletons) after the 10 s MLB timeout.
- **Empty schedule on 1 Dec:** before, "these are the next scheduled MLB games, Tue, Dec 1 to Tue, Dec 8". After, "No upcoming MLB games have been published in the schedule window."
- **Build with `VITE_MLB_STATSAPI=off`, `#/sports/MLB`:** 0 Stats API requests and no board (`replay-after-statsapi-off.json`). The previous build made 4 requests.

**How the browser ran.** Chromium is the Playwright headless shell, installed outside the repository. This machine lacks system libraries, so it ran with `LD_LIBRARY_PATH` and `FONTCONFIG_FILE` pointing at extracted copies in `/tmp`. The replay script imports Playwright from `$HOME/.imd-taste`. The MLB and ESPN responses are replayed; no live payment or Swarm job was part of this round.

**Limitations**
- The replayed fixtures are synthetic captures shaped like the reviewer's. They do not cover every real ESPN payload.
- The 10 s MLB limit was checked in the browser (17 cards both while MLB was pending and after the timeout). The step from timeout to the ESPN-only read is covered by a unit test.
- Not performed: physical devices, screen readers, WebKit and Firefox.

**Preview.** Nothing was deployed or published from this machine, and production (imdpicks.com) was not touched. The committed `dist/` is the export the publisher pins for https://imdpicks-v15-preview.imd.site. Production deployment waits for the owner's approval.

## V16.8 (2026-12-01): MLB games restored (MLB Stats API)

**What was wrong.** Every team sport, MLB included, read ESPN's scoreboard for the next 7 days. It is the MLB off-season, so that window has no MLB games. A sport tab only appears when it has at least one selectable event, so the Baseball tab disappeared and no MLB game appeared anywhere. ESPN also refuses MLB date ranges (HTTP 400), so MLB was already being read day by day.

**What changed (MLB only).**
- `web/src/mlb.ts` (new): an adapter for the MLB Stats API, which is the primary MLB source.
  - It reads the next 7 days. When those days hold no MLB game, it finds the next date with games and lists the 7 days from there. Today that is Spring Training, 19 to 25 Feb 2027.
  - Each Stats API game is matched to the same game on ESPN's MLB scoreboard: same away and home club, nearest start within 18 h. A matched game keeps ESPN's key, id, start and odds. Its job line (`espn baseball/mlb <id>`), payment recheck and Swarm research are therefore exactly what they were before this round.
  - A game ESPN does not list yet is shown as **View only**: it cannot be selected and it skips ESPN's form panel.
  - A Stats API game whose time is "to be announced" is date-only and cannot be selected, as before.
  - If the Stats API cannot be read, MLB falls back to the previous ESPN-only read.
- `web/src/mlbpanel.tsx` (new), built only from existing classes:
  - The Baseball tab gets a source line: the off-season window, the read time, and a note about view-only games.
  - Live scores and the latest final scores, refreshed every minute.
  - The matchup panel (Compare) for an MLB game shows season hitting and pitching for both clubs, team leaders and probable pitchers, with the MLBAM credit.
- `web/src/games.tsx`:
  - MLB goes through `loadMlb`.
  - The Baseball tab is also shown while it lists only view-only games.
  - Cards show the series ("MLB · Spring Training").
  - The Compare panel adds `MlbStats`.
  - The view-only copy is new.
  - No other league's code path changed.
- `web/src/feed.ts`: the `Game` type has two new optional fields, `mlb` and `mlbOnly`.
- `web/src/coverage.ts`: the baseball coverage note is updated.
- `docs/FREE_API_SETUP.md`: a new MLB Stats API row.
- `web/src/i18n-ui/v28.ts`: 32 new strings, translated in all 10 languages.
- **Not changed:** other sports, the ESPN and Worker feeds, navigation, predictions, reports and PDFs, IMD checkout, contracts, treasury addresses, `web/worker/` (Cloudflare Worker), Swarm settlement, `web/public/imd-runtime.json`, and `web/src/styles.css` (the CSS bundle hash is unchanged).

**Endpoints used** (base `https://statsapi.mlb.com/api/v1/`, community reference https://github.com/pseudo-r/Public-MLB-API):

| Purpose | Endpoint |
|---|---|
| Upcoming games, teams, venue, start (UTC), status, probable pitchers, line score | `schedule?sportId=1&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&hydrate=team,probablePitcher,linescore` |
| Next date with games (off-season) and last date with finals | `schedule?sportId=1&startDate=…&endDate=…&fields=dates,date,totalGames` |
| Live and final scores | `schedule?sportId=1&startDate=yesterday&endDate=today&hydrate=team,linescore` |
| Team season stats | `teams/{teamId}/stats?stats=season&group=hitting,pitching&season=YYYY` |
| Team leaders (player stats) | `teams/{teamId}/leaders?leaderCategories=homeRuns,battingAverage,runsBattedIn,earnedRunAverage,strikeouts&season=YYYY&limit=1` |
| Probable pitcher's season line | `people/{personId}/stats?stats=season&group=pitching&season=YYYY` |
| Join to ESPN (unchanged ESPN source) | `https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard?dates=YYYYMMDD` |

The API sends `access-control-allow-origin: *`, so the static site reads it straight from the visitor's browser. No key, Worker or server is involved.

**Live results (read 2026-12-01 ~17:55 UTC; full log `docs/validation/v16.8/mlb-live-check.txt`, trimmed responses `docs/validation/v16.8/api-responses.json`):**
- **Upcoming MLB games retrieved: 111.** These are 19–25 Feb 2027 (110 Spring Training games and 1 exhibition). The next 7 days (1–8 Dec 2026) have none.
- 110 of the 111 were matched to an ESPN game:
  - 84 are selectable for research;
  - 26 have a start time MLB still lists as "to be announced", so they are date-only.
- 1 game (an exhibition against a college team) is not on ESPN and is View only.
- The whole published schedule from now to 31 Oct 2027 has 2,905 games.
- Examples:
  - `868573` Toronto Blue Jays at Pittsburgh Pirates, 2027-02-19T18:05Z, LECOM Park, ESPN 401917883. That is 1:05 PM in New York and 3:05 AM on 20 Feb in Tokyo.
  - `868345` Chicago Cubs at Athletics, 20:05Z, Hohokam Stadium.
- Latest final: World Series, 28 Oct 2026, Milwaukee Brewers 4 at Tampa Bay Rays 1. No live games (off-season).
- Statistics: team season stats load for 2026. Example, Blue Jays: AVG .247, OPS .691, ERA 3.90, WHIP 1.29, 79-83. Team leaders load too (Okamoto, 33 HR). The 2027 season answers 404 until it starts. The site then uses 2026, and Spring Training games always use the previous season.
- No probable pitchers are announced yet for February; the panel says "Not announced yet". A pitcher's season line loads when one is (verified with person 592332: 2026 ERA 4.51).

**Local times.** Start times are stored as the API's UTC instant and shown with the existing `timeFmt` (`toLocaleString`) in the visitor's own time zone and language. "To be announced" games show the source date unchanged, with "Time to be confirmed".

**Usage permission (needs the owner's decision before production).** Every Stats API response refers to MLBAM's terms (http://gdx.mlb.com/components/copyright.txt). They say: "Only individual, non-commercial, non-bulk use of the Materials is permitted and any other use … is prohibited without prior written authorization from MLBAM."
- IMD PICKS sells research, so these terms do **not** grant commercial use.
- In this build, each visitor's browser reads the data directly. Nothing is stored or resold, and the MLBAM credit and a link to the terms are shown beside the data.
- Commercial clearance still needs MLBAM's written authorization or the owner's legal review.
- To remove the Stats API, build with `VITE_MLB_STATSAPI=off`. MLB then goes back to the ESPN-only read, which is subject to ESPN's own unlicensed status, noted in V16.2.

### Install, preview, rebuild (V16.8)

```
cd web
npm ci                 # install from web/package-lock.json
npm run dev            # local dev server
npm run build          # tsc --noEmit + vite build → ../dist (relative ./assets URLs)
npm run preview        # serve the built dist/ locally
node scripts/mlb-live-check.mjs src/mlb.ts   # live MLB Stats API + ESPN check (network)
```

### Commands run in this round (after the last source change), and results

| Command | Result |
|---|---|
| `cd web && npx tsc --noEmit` | exit 0 |
| `cd web && node scripts/i18n-check.mjs` | PASS: 924 strings × 10 languages (was 892) |
| `cd web && node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/*.test.mjs server/indexer.test.mjs` | 198 tests: 197 pass, 0 fail, 1 skipped. The baseline before this round was 190: 189 pass, 1 skipped, the same skip. |
| `cd web && node --test tests/v168-mlb.test.mjs` (new) | 8 pass. Covers: the off-season search finds 19 Feb 2027; Red Sox and White Sox stay apart; matched games keep the ESPN key, id and job line; unmatched games are view-only; TBD games are date-only; a doubleheader matches by nearest start; `loadGames` with the Stats API up and with it down (ESPN fallback), with NHL unchanged in both; the scores fallback; the stats season fallback; server-rendered cards (a matched card is enabled, a view-only card is disabled with its reason), the matchup with MLB statistics and the Baseball tab's source line |
| `cd web && node --test --experimental-strip-types worker/test/*.test.mjs` | 35 pass, 0 fail (Worker untouched) |
| `cd web && npm run build` | built `../dist` (only the existing chunk-size warning); relative `./assets/…` URLs; CSS bundle unchanged |
| `cd web && node scripts/mlb-live-check.mjs src/mlb.ts` | real APIs; results above |
| design probe `taste.mjs --out test/scratch/taste` | **did not run.** Playwright's Chromium cannot start on this machine because of missing system libraries (`libglib-2.0.so.0`, `libnss3.so` and others). There is no root access, and `apt-get download` could not fetch them. |

**Limitations of this round.**
- No browser rendered the export this round, so there are no screenshots and no 390/1440 visual check of the new Baseball panel. The panel reuses existing classes only (`note`, `center`, `center-grid`, `facts`, `dots`, `fine`). Mobile and desktop layout follow those existing rules, but that was not observed.
- The other sports are covered by the unit and regression suites and a source diff. They were not re-checked live in a browser.
- The preview at https://imdpicks-v15-preview.imd.site is republished by IMD's publisher from this commit's `dist/` after the job. This round did not publish it and did not touch production (imdpicks.com).


## V16.7.1 revision (2026-12-01, this round): reviewer findings

Two findings from another contributor's review were checked against this code before anything was changed.

**`055263b1…` (high): the reopened order showed research when no job was confirmed.** Reproduced in source and unit tests:
- `Waiting` (web/src/pages.tsx) always said "Researching for {x}" whenever Ethereum had no outcome yet.
- The step "Swarm researching" was marked done whenever any outcome existed, including a refusal.
- `jobInfo` (web/src/explorer.ts:47) turned a missing job state into `"unknown"`. The sheet's `!terminal("unknown")` test then read that as researching.

What changed:
- **One shared status.** `swarmStatus()` and `useSwarmStatus()` (web/src/explorer.ts) read the Intake entry for this exact request, then the job state for the job it names. `swarmLine()` turns that into one line of copy. The checkout sheet (`JobProgress`, web/src/atomic.tsx) and the reopened order (`ResearchView` / `Waiting`, web/src/pages.tsx) now both use them.
- **Waiting for admission.** If the Intake names no job yet, both views say "Payment confirmed. Waiting for Swarm admission." The time is shown as "Paid {x} ago", not as research time.
- **Researching.** This now needs a running state from the job API (`isRunning`, which matches `executing` as the live API reports it, and similar states).
- **Missing state.** If the job API gives no state (HTTP 200 `{}`), the copy says "Job status unavailable". Any other state is shown under its own name.
- **Steps.** A delivered report keeps "Swarm researching" as done. Otherwise the step reads "Admitted by the Swarm as job {id}" once the Intake names the job. A refused or failed order with no confirmed job has no research step.

**`3074eb82…` (medium): closing checkout opened from the dock lost keyboard focus.** Reproduced in Chromium at 390×844 on the previous committed `dist/`. After the second Escape, `document.activeElement` was `BODY`.
- Fix: the dock now stays mounted while checkout is open, hidden with `hidden={pay}` and `.dock[hidden]{display:none}` (web/src/main.tsx, web/src/styles.css:177).
- `App` remembers which control opened checkout and gives it focus again when checkout closes. This runs after the wallet chooser has returned focus to its own opener.
- After the fix, the same script ends with focus on the dock's "Preview checkout" button.

New strings are translated in all 10 languages (`web/src/i18n-ui/v27.ts`).

### Commands run in this round (after the last source change), and results

| Command | Result |
|---|---|
| `cd web && npx tsc --noEmit` | exit 0 |
| `cd web && node scripts/i18n-check.mjs` | PASS: 892 strings × 10 languages |
| `cd web && node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/*.test.mjs server/indexer.test.mjs` | 190 tests: 189 pass, 0 fail, 1 skipped |
| `cd web && node --test tests/v1671-revision.test.mjs` (new) | 7 pass. Covers the reviewer's cases through the real `swarmStatus` and `swarmLine` with a stub fetcher: Intake `received` with `admission: null` gives the waiting copy; `refused` with `admission: null` gives the refusal; job HTTP 200 `{}` gives "Job status unavailable"; only `executing` reads as research. Also checks the shared wiring, the step rules and the dock focus code. |
| `cd web && node --test --experimental-strip-types worker/test/*.test.mjs` | 35 pass, 0 fail |
| `cd web && npm run build` | built `../dist` (only the existing chunk-size warning); relative `./assets/…` URLs |
| Chromium 390×844 focus script on the previous and the new `dist/` (real ESPN schedule passed through a test-only CORS route) | previous: dialogs 2→1→0, focus after the 2nd Escape `BODY`. New: dialogs 2→1→0, focus after the 1st Escape "Connect a wallet to pay", after the 2nd the dock's "Preview checkout" |
| design probe `taste.mjs --out test/scratch/taste` | 16/16 at 320, 390 and 1440. The 390 screenshot was opened: the logo, Connect, the headline, the one-line description and **Select events** are on the first screen. |

Limitations:
- WebKit could not start on this machine because system libraries such as libgtk-4 are missing, so the focus check ran in Chromium only.
- The reopened-order page was not rendered in a browser against a replayed Mainnet receipt, because that needs a paying wallet and an RPC replay. Its copy and steps are covered by the unit tests above and by a source review.
- The Worker deployment and `PAYMENTS_OPEN` remain owner actions; see V16.6 below.

## V16.7 revision (2026-12-01, previous round): reviewer findings

The design is unchanged. This round fixes integration behaviour only. Nothing was deployed, signed or charged.

- **Checkout status follows Swarm admission** (`web/src/atomic.tsx:44`).
  - Payment success no longer reads as research. The payment transaction hash is passed to `JobProgress`.
  - Each 20 s poll first reads the Intake `Completed` event on Ethereum, which settles delivered or refused.
  - Until that event appears, the exact-request lookup decides the copy. This is `intakeStatus` (`web/src/explorer.ts:18`), the same Intake API lookup `explorer.ts` already used.
  - The copy shows:
    - "Payment confirmed. Waiting for Swarm admission." until the Intake API names a job;
    - "researching" only while `api.imd.fun/jobs/<id>` reports that job in a non-terminal state;
    - separate messages when the Ethereum read or the Intake API read fails;
    - an "Intake reports the Swarm did not admit this job" message when the API reports a refusal.
  - Reopened orders recover the payment transaction from the `Purchased` log (`purchaseOf`, `web/src/engine/checkout.ts`).
- **Atomic checkout needs atomic mode** (`web/src/capacity.ts:38,66`). An `accepting` answer in `escrow` mode adds the reason `worker-escrow-mode` ("The settlement Worker is in legacy escrow mode. New orders are paused"). `capacityOpen` also requires `mode === "atomic"`. The same gate runs in `preflight()` before the approval and before the payment wallet prompt.
- **Report keyed per request** (`web/src/pages.tsx:113,184,240`).
  - `ResearchView` is keyed by wallet, request ID and payment block.
  - A retried artifact download is stored with its request, block, result hash and URI. It is never shown for another request.
- **Only verified bytes are rendered** (`web/src/pages.tsx:469,517`).
  - `ReportView` reads predictions, follow-up answers, summaries, calculation checks and JSON exports only when `f.jsonOk` is true.
  - The original text appears only when its own hash (or its manifest entry) verified.
  - When no bytes verify, the page shows the verification failure and a "Retry the download (no new payment)" button.
- **Escape order** (`web/src/atomic.tsx:180`). While the wallet chooser is open, Escape closes only that chooser, and `useDialog` returns focus to "Connect a wallet to pay". A second Escape closes checkout.
- **Declined network switch** (`web/src/atomic.tsx:272`, `web/src/wallet.tsx:119`).
  - `switchChain` now returns the error it recorded.
  - Checkout shows "Request declined in the wallet. Switch to Ethereum to continue." as an alert under "Switch to Ethereum". Other errors show their own text.
  - The alert clears on retry or once the wallet reports chain 1.
- New strings are translated in all 10 languages (`web/src/i18n-ui/v26.ts`).

### Commands run in this round (after the last source change), and results

| Command (from `web/`) | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `node scripts/i18n-check.mjs` | PASS: 888 strings × 10 languages |
| `node --import ./tests/ts-resolve.mjs --test tests/*.test.mjs` | 161 tests: 160 pass, 0 fail, 1 skipped |
| `node --test tests/v167-revision.test.mjs` | 5 pass. Covers: escrow-mode capacity is closed; Intake status shapes, including the real refused entry for `0x55a96d…8152`; server-rendered `ReportView` with the reviewer's wrong-hash fixture shows no 93.0 %, no follow-up answer and no JSON exports. The render test fails on the previous `pages.tsx`. |
| `npm run build` | built `../dist`; `dist/index.html` uses relative `./assets/…` URLs |
| design probe `taste.mjs` on `dist/` (Playwright/Chromium from `/opt/imd-tools`) | all 16 checks pass: render, layout at 320/390/1440, targets, contrast, type sizes, faces, share tags, among others |

Limitations:
- The Escape order and the declined-switch alert are checked in source (unit tests) and by the build. No browser session with an injected wallet provider was run this round.
- The Worker deployment and `PAYMENTS_OPEN` remain owner actions; see V16.6 below.

## V16.6 (2026-12-01, this round): IMD payments and IMD Swarm integration

Full report: `docs/V16_6_SWARM_INTEGRATION.md` (copy: `artifacts/v16.6/FINAL_REPORT.md`). Raw outputs are in
`docs/validation/v16.6/` (identical copies in `artifacts/v16.6/`). Nothing was deployed, signed or charged.

- **Payment token, verified on Mainnet.** All 8 Checkout purchases moved IMD `0xD34a…63B7` only, and 0.5 IMD of each
  reached the Swarm treasury `0x4e0f…ADbc` (= Intake `payTo`). The Fren Pet address `0xFF0C…E105` has no contract code
  on Ethereum Mainnet. The Checkout's token is a compile-time constant, so no replacement contract or migration is needed.
- **Swarm, verified.** 7 of the 8 jobs were admitted and delivered (Intake `Completed` status 0). One 14-event job was
  refused by the Swarm. The site's exact job body for a real NBA game passes `api.imd.fun/requests/check` (HTTP 200, no
  blockers, 2 stages).
- **"Settlement Worker could not be reached": root cause.**
  - The deployed Worker is a pre-V16.4 build. It sends no CORS header for the preview origin, allows only GET elsewhere,
    has no `/admission/check` (405) and has `PAYMENTS_OPEN` off.
  - The committed Worker source passes the same exact-body check from both site origins.
  - **Owner action:** redeploy `web/worker/dist/worker.js` with `PAYMENTS_OPEN=true` (steps in the report).
- **Code changes:**
  - The site now names a CORS refusal (`worker-origin-blocked`) instead of "unreachable", still fail-closed.
  - New `web/scripts/mainnet-evidence.mjs` verifies the whole chain read-only.
  - New tests: `web/tests/v166.test.mjs`.
- **Design:** unchanged.

### Install, preview, rebuild (V16.6)

```bash
cd web
npm ci                       # Node 20+; installs from package-lock.json
npm run dev                  # local dev server
npm run build                # tsc --noEmit + vite build -> ../dist (relative ./ asset URLs)
npm run preview              # serve the built ../dist
node worker/build.mjs        # Worker bundle -> web/worker/dist/worker.js (paste into Cloudflare)
node scripts/payment-readiness.mjs                 # chain + runtime + Worker readiness (exit 0 = ready)
node scripts/mainnet-evidence.mjs --body ../docs/validation/v16.6/exact-job-body.nba-401910076.json
                             # every purchase's tokens, treasury share, duplicates, Swarm delivery, Worker CORS, exact admission
```

### Commands run in this round (after the last source change), and results

| Command (from `web/`) | Result |
|---|---|
| `npx tsc --noEmit` | exit 0 (`artifacts/v16.6/typecheck.txt`) |
| `node scripts/i18n-check.mjs` | PASS: 877 strings × 10 languages |
| `node --import ./tests/ts-resolve.mjs --test tests/*.test.mjs` | 156 tests: 154 pass, 0 fail, 2 skipped (`unit-tests.txt`) |
| `node --import ./tests/ts-resolve.mjs --test worker/test/*.test.mjs` | 35 pass, 0 fail (`worker-tests.txt`) |
| `npm run build`, `node worker/build.mjs` | built; `dist/index.html` uses `./assets/…`; worker.js 441,972 bytes, identical to the committed bundle |
| `node scripts/mainnet-evidence.mjs --body …` | chain, payment and delivery checks PASS. 7 FAIL lines, all the deployed Worker (outdated build, CORS, 405, not accepting, admission via Worker). See `mainnet-evidence.txt`. |
| current Worker source on the exact body (`worker-source-exact-admission.txt`) | preflight allows POST; `/admission/check` 200 with `allow-origin` for both site origins, no blockers |
| design probe `taste.mjs` | **not run**: Chromium could not be installed (the machine's disk was full, ENOSPC). No screenshots or rendered checks were made in this round. |

Interaction checks were made with unit tests, not a browser:
- the capacity gate stays closed for the deployed Worker's answer;
- the CORS refusal and the unreachable case are told apart;
- an outdated Worker's admission 405 is reported as unavailable, never as a refusal of the selection;
- the payment path contains only the IMD token.

## V16.5 (2026-12-01, this round): final fix: payments, API audit, rebuild

Full report: `docs/validation/FINAL_REPORT.md`, with raw outputs in `docs/validation/v16.5/`. Identical copies are in
`artifacts/FINAL_REPORT.md` and `artifacts/v16.5/`.

**Payment root cause:** the contracts are correct. Checkout code hash, tier prices, Intake price and payTo, and the IMD token
were all verified read-only today. Two things block payment. The preview's `imd-runtime.json` had no Worker URL, and the
deployed settlement Worker runs a pre-V16.4 build: no `/admission/check` (405), no atomic mode, and escrow-only capacity
reasons. This round:
- sets the Worker URL and `paidResearchOpen: true` in the runtime file (preview);
- makes the site name an outdated Worker (`worker-outdated`; admission 404/405 = unavailable, not a refusal);
- adds `web/scripts/payment-readiness.mjs`;
- rebuilds `dist/` and `web/worker/dist/worker.js` from current source (both were stale after the last V16.4 commits).

**Owner action:** paste `web/worker/dist/worker.js` into the Worker, set `PAYMENTS_OPEN=true`, then run the readiness check
until every line says PASS. Nothing else is needed for new orders: no verifier key, no keeper gas.

**APIs:**
- Kept: ESPN, TheSportsDB (now also volleyball pro leagues), OpenBoxing, The Odds API (dormant without key).
- Removed: Big Balls Data (unused, terms unverified) and SportStatsAPI (non-commercial free plan; now HTTP 402 pay-per-call).
- Backup of the removed code: `docs/api-backup/`.
- Not integrated (nothing to remove): BoxerBook, SportsEvents24.

### Install, preview, rebuild (V16.5)

```bash
cd web
npm ci                       # Node 20+; installs from package-lock.json
npm run dev                  # local dev server
npm run build                # tsc --noEmit + vite build -> ../dist (relative ./ asset URLs)
npm run preview              # serve the built ../dist
node worker/build.mjs        # Worker bundle -> web/worker/dist/worker.js (paste into Cloudflare)
node scripts/payment-readiness.mjs   # read-only chain + runtime + Worker readiness (exit 0 = ready)
```

### Commands run in this round, and results

| Command (from `web/`) | Result |
|---|---|
| `npm run build` | OK (vite 5, 1.58 MB JS / 48 KB CSS; size warning only) |
| `npx tsc --noEmit` / `npx tsc --noEmit -p worker` | clean / clean |
| `node scripts/i18n-check.mjs` | PASS, 875 strings × 10 languages |
| `node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/*.test.mjs server/indexer.test.mjs` | 174 tests: 173 pass, 0 fail, 1 skipped |
| `node --test --experimental-strip-types worker/test/*.test.mjs` | 35 pass, 0 fail |
| `node scripts/payment-readiness.mjs` | 11 PASS (chain + runtime), 5 FAIL (all: deployed Worker outdated) |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` (repo root, temporary Playwright outside the repo) | 16/16 checks pass at 320/390/1440 |
| headless Chromium interaction run on `dist/` | 7 routes × 390/1440: h1 renders, 0 px overflow; `#/sports/Volleyball` opens; runtime file + Worker `/capacity` requested |

Not performed: real wallet connection or payment (forbidden and no wallet here), a live Swarm job, Worker deployment, and
live data in the browser. The sandboxed Chromium had no internet: it ignores the proxy, so ESPN/Worker fetches failed
there, while the same URLs answered through curl. Because of that, event selection and the checkout sheet were not
observed rendered.

### Better Interface review (six domains, changed parts)

- **Accessibility:** the new reasons are text, with the code beside them (`web/src/atomic.tsx:84`); no colour-only state.
  Screen reader not run.
- **Layout:** no layout changes; 0 px overflow at 390/1440 on all routes (browser run).
- **Writing:** finding `web/src/orders.ts:296`: an outdated Worker's 405 read as a refusal of the customer's selection.
  Fixed: it now says the check is unavailable, why, and that nothing was charged. Finding `web/src/capacity.ts:30`: a
  generic "malformed" reason. Fixed: it names the outdated build.
- **Typography:** no new sizes (probe: type-sizes pass).
- **Colours:** unchanged tokens; the probe's contrast check passes. Contrast over photos was not measured.
- **UI:** Volleyball pro leagues join the existing Volleyball filter (`web/src/games.tsx:135`); no new controls.

## V16.2 (2026-11-30, this round): delivery fix, 20-sport coverage, Live Swarm wizard, notifications

**Critical delivery fix.** The refused 14-event request 0x2e341e…0c77 (block 26530964) was refused by Swarm admission:
`body_invalid`, "objective: Too big: expected string to have <=8000 characters" (10,969 characters). Root cause: the V16.1
size-limited two-stage job builder existed in source, but the committed `dist/` was last built at commit 9454ed1 and still
shipped the old builder. `dist/` is rebuilt; a regression test fails on a stale export; a stale-tab guard blocks payment
when a newer release is served. Full evidence: `docs/V16_2_DELIVERY_FIX.md`.

What changed:
- `web/src/coverage.ts`, `web/src/coveragepanel.tsx`: all 20 sports with their feed, measured counts and a state that
  separates events / empty / failed / not activated / unsupported. Home sport images open their exact category
  (`#/sports/<Sport>`); research-only sports open their coverage card.
- `web/worker/src/schedule.ts` + `GET /schedule` (Worker, Cloudflare free tier): bounded cron sync of TheSportsDB and
  PandaScore into D1 with stable ids, UTC, league, participants, dedup and per-sport status. Setup: `docs/FREE_API_SETUP.md`.
- `web/src/wizard.tsx`: original frog wizard with a long white beard at emerald sports computers on the paid-job progress
  view; its state follows the verified Intake outcome only; stops under reduced motion.
- `web/src/notify.tsx`: opt-in bell with unread count per wallet (wallet switch shows that wallet's list), triggered only by
  the Intake `Completed` event, dedup per request; browser notification only while a tab is open (Web Push not activated).
- Home: obsolete seven-sport text replaced; the public list of individual recent research removed (anonymous totals only).
- `web/src/i18n-ui/v21.ts`: the 29 new strings in all 10 non-English languages including Hindi.

Not done this round (stated, not hidden): The Odds API client and bookmaker expansion in the UI; automatic result grading
colours on reports/PDFs; server-side signature-gated dashboards and admin-only analytics; Explorer job resolution and
agent activity; post-report change warnings; error-analysis feedback loop changes; Web Push after leaving; purchasable
Worker-listed events (the payment-time recheck verifies against ESPN only). The existing V16.1 behaviour for these stays.

Install, preview, rebuild (Node 20+):

```
cd web
npm ci
npm run build                     # tsc --noEmit + vite build -> ../dist (relative ./ asset URLs)
npm run preview                   # or serve ../dist with any static server
node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/v162.test.mjs
node --test --experimental-strip-types worker/test/*.test.mjs
node worker/build.mjs             # Worker bundle for the Cloudflare dashboard (worker/dist/worker.js)
```

Results this round (`artifacts/v16.2/test-results.txt`): build exit 0; typecheck clean; unit tests 54 (53 pass, 1 skipped,
0 fail); Worker tests 32/32; design probe 17/17 checks pass (`artifacts/v16.2/taste-results.json`); browser check of the
export (`artifacts/v16.2/browser-log.json`, screenshots in `artifacts/v16.2/`): 0 px overflow at 390 and 1440, no page
errors, tiles link to `#/sports/UFC` etc., `#/sports/Snooker` opens the coverage card focused on Snooker,
`#/sports/Tennis` presses the Tennis chip. ESPN was not reachable from the local capture server, so the schedule shows
"Schedule unavailable" in those captures. i18n check: 38 strings per language still missing; they predate this round
(53 before), and the new strings are complete. Do not deploy imdpicks.com; the preview is published from `dist/`.


## V15.1 premium report design fix (2026-11-29, this round)

Source note: the hosted V15 preview (imdpicks-v15-preview.imd.site) serves the same bundle as the `dist/` handed
to this job (`assets/index-GI_zC3mX.js`), so that source was the base. It contains no cricket or Hindi code;
those features from the V15 brief are not in the delivered V15 source and were not part of this round.

What changed (presentation only; contracts, checkout, pricing, rewards, burns, wallets, swap, accounting,
verification and the Swarm brief are untouched):
- `web/src/reportdoc.ts`: report reader for Markdown-only and structured reports (verbatim extraction).
- `web/src/reportdash.tsx`: visual report: overview, 1–14 match navigation, sport-coloured match cards with crests,
  primary prediction with animated probability bar, confidence, verified price, verdict, short explanation; every
  other part of the research in closed panels; branded PDF file download (web/src/reportpdf.ts) and a separate Print report action.
- `web/src/pages.tsx`: `ReportView` shows the visual report first; verification/downloads stay; structured cards and
  the original text move into closed panels. Hash-failed text is never parsed into cards.
- `web/src/styles.css`, `web/src/i18n-ui/v19.ts` (55 strings × 9 languages), `DESIGN.md`.
- Tests: `web/tests/reportdoc.test.mjs` with `web/tests/fixtures/real-nhl-4.report.md` (the delivered artifact,
  sha256 `ce596c4e…943d` as in the on-chain manifest) and `web/tests/fixtures/report-14.fixture.md` (labelled test data).
- Evidence: `artifacts/v15.1/`: 13 real Chromium captures in `screenshots/` (the real report 0x6e8a…734ade at 320, 390
  and 1440, French UI, the 14-event TEST FIXTURE at 390 and 1440, page 1 of each generated PDF), the real report's
  downloaded PDF `IMD-PICKS-report-6e8a732a.pdf` (13 pages), browser logs and the final probe result `taste-final.json`.
  The 14-event fixture PDF (14 pages, 2.77 MB) was generated and checked but is not committed, to stay within the
  8 MiB submission budget; its page 1 is `screenshots/fixture-14-events-pdf-page-1.jpg`. Each file is listed in
  `artifacts/validation.md` (V15.1 revision section).

Language: labels follow the selected language. The brief for new reports already asks for report.md in the customer's
language plus report.en.md (`web/src/orders.ts`); historical reports in another language are marked "Not translated".

Install, preview, rebuild (Node 20+):

```
cd web
npm ci
npm run build        # tsc --noEmit + vite build → ../dist (relative ./ asset URLs)
npm run preview      # or serve ../dist with any static server
node --test tests/reportdoc.test.mjs
```

Open `#/r/0x6e8a732a747f7d75a6df723b4742aa6b094bbe228f7671d71258e1e939734ade/26522806` to see the real report.
Do not deploy to imdpicks.com; the preview is published from the committed `dist/` by the platform.

# IMD PICKS · Beyond the Odds

You select the games. The Swarm does the thinking. Pick 1 to 14 upcoming UFC, NHL, NFL, NBA, MLB, tennis and football events. For **1 IMD (1–4 events), 1.5 IMD (5–9) or 2 IMD (10–14), plus Ethereum gas**, the IMD Swarm forms its own probabilities and tests them against the bookmaker's. Every analysis and result stays public on Ethereum.

This is the existing IMD PICKS site, upgraded in place. Payment, wallet, swap, duplicate-payment, report retrieval and settlement logic from the earlier rounds is kept. Orders saved under `imd-picks:orders` still open, and on-chain bodies in both older formats still parse. The current domain, **imd-picks-you-select-the-ga-e617.imd.site**, is preserved: `canonical`, `og:url` and `og:image` point at it. The `imdpicksai.imd.site` alias is not configured, because hosting and naming are done by the IMD publisher after this job, not from this repository.

## V11 revision (2026-11-29, this round): reviewer findings

Seven findings were reported, plus two advisory ones. Each was reproduced first. The regression tests fail on the
previous source and pass now (the four frontend tests were run against both versions). The Worker findings were
reproduced by reading the code and are covered by the new Worker tests. **Payments stay closed.** Nothing was
deployed, signed or sent. Every result below is **simulated** (local escrow, Intake, gateway and D1 models), not live.

| Finding | Fix | Evidence |
| --- | --- | --- |
| RPC credentials in public order, recovery and health JSON | `safeError` (`web/worker/src/keeper.ts:52`): any viem HTTP/RPC transport error becomes `rpc-unavailable (HTTP n)`. Other messages keep one line, with URLs, host/path strings and the configured secrets removed. `publicOrder` (`web/worker/src/index.ts:35`) is an explicit allow-list and re-sanitizes stored errors. `/health` `lastErrors` are sanitized too | `worker/test/revision.test.mjs`: a real viem `HttpRequestError` with `REVIEW_DUMMY_SECRET`; none of the three endpoints contains it |
| Report with `markets: []` settled | `validate` (`web/src/engine/report.ts:58`) requires at least one market, each with at least two outcomes, a valid verdict (`no-pick` included), confidence and a risks list. The keeper rejects such a report as `report-incomplete` | metadata-only bundle: `rejectDelivery` + `refund`, no burn and no developer transfer |
| Interrupted ingestion lost a paid order | `Store.ingest` (`web/worker/src/store.ts:69`) writes the seen marker and the order in one D1 `batch` (one transaction). The cursor only advances after the range commits. A failing pass records `pass: …` and the next pass replays | an injected D1 failure on the order write leaves 0 seen rows and no cursor; the replay rebuilds the order and refunds it after the deadline |
| Reports over 1.5 MB settled without an archive | `putArtifact` (`store.ts:103`) stores bodies over 1,000,000 bytes as ordered chunks (`artifact_chunks`), and the keeper re-reads the stored bytes before an order counts as retrieved. Files over `ARCHIVE_MAX_BYTES` (20 MB) are never settled: they are retried, then refunded | a 1,500,979-byte report settles and `GET /reports/<id>/result` returns the identical bytes; above the limit, nothing is sent, then a refund |
| Viewer dropped manifest files after the eighth | `fromManifest` (`web/src/swarm.ts:245`) reads `report.json`, then `report.md`, then the rest, up to 32 files (`MANIFEST_MAX_FILES`, the same bound and order in the Worker). Hashed files beyond the bound, and hashed entries without a URL, are listed as missing | `tests/revision-v11.test.mjs`: the reviewer's 8+2 manifest gives 10 artifacts, the structured report and the report.md text; a dropped report.json stays missing until `retryMissing` |
| `docs/CLOUDFLARE.md` missing | written: D1, Worker paste, binding, variables, secrets, cron, Pages build flags, both switches, CORS, free-tier limits and cost, live checklist, simulated checks, the 0.5 IMD funding limit. README now links it as the current guide | [`docs/CLOUDFLARE.md`](docs/CLOUDFLARE.md) |
| First visit used the browser language | `detect` (`web/src/i18n.ts:28`) returns the saved choice, else `en`. The selector still offers all 11 languages and saves the choice | Chromium on `dist/` at 390×844: fr-FR and ja-JP give `lang="en"` and "Beyond the Odds."; a saved `fr` gives "Au-delà des cotes." |
| (advisory) `.dev.vars` not ignored | `.gitignore` ignores `.dev.vars` and `.dev.vars.*` and keeps `.dev.vars.example`. The template says `chmod 600` | `git check-ignore --no-index web/worker/.dev.vars` matches `.gitignore:8` |
| (advisory) outage shown as an empty slate | an unanswered league shows "–" ("Schedule unavailable" for screen readers and as the tooltip, in 10 languages) instead of 0. The "No upcoming events" sentence is hidden while a league in view has failed (`web/src/games.tsx:397`, `:432`) | Chromium with every ESPN request aborted: the alert and Retry show, no empty-slate claim, every chip shows "–" |

Also fixed: `web/server/node-shim.d.ts` typed `listen(port)` with one argument, so `tsc -p server` failed on
`indexer.ts:460`. That was a pre-existing error.

Checks run this round (from `web/`): `npm ci`; `npm run build` (tsc and Vite; the existing >500 kB chunk warning);
`npx tsc --noEmit -p worker` and `-p server` (clean); `node scripts/i18n-check.mjs` (PASS, 643 strings);
`node worker/build.mjs` (`web/worker/dist/worker.js`, 393,983 bytes);
`node --test worker/test/*.test.mjs tests/*.test.mjs server/indexer.test.mjs` (**101 passed, 0 failed**,
`artifacts/unit-results.txt`). The design probe passed 16/16 checks (`artifacts/taste-results.txt`).

## Deployed-contract integration (2026-11-29, previous round)

The escrow and refund reserve deployed by launch job `0be50153-c313-4f1a-a2ad-ae2051dd66d9` are verified on Ethereum
Mainnet and integrated into checkout, refunds, report recovery, accounting, the developer dashboard and the keeper.
**Customer payments stay closed** (`PAID_RESEARCH_OPEN = false`) until the backend runs and a real end-to-end research
delivery is verified. Nothing was deployed, signed, funded or sent, and no private key was requested.

- Escrow `0xa1988b43DaFB75f25aDFaa6752BdC5d966038E98`, reserve `0xC93f2CBc2E3C9EF3772aF8A6160ef36422772584`, verifier
  `0x3322e6dd06ade8377f1f1bcb766f6133d7b64d69`, both created at block 26,517,914 in tx `0x663752c3…1221e`.
  Verification, integration and **refund limitations**: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).
- `contracts/src`, `contracts/test`, `contracts/script` are the deployed source (launch repository, unchanged).
  `contracts/verify-deployment.sh` rebuilds it and checks bytecode, constructor arguments, recipients, every tier and
  window, deployment block and tx on chain. `contracts/deploy.sh` keeps only a fork rehearsal (no broadcast).
- Self-hosted backend (keeper, indexer, SQLite database, sports ingestion, learning engine, report archive,
  monitoring, HTTPS, backups, automatic restarts) and one-command Ubuntu installer: [`docs/BACKEND.md`](docs/BACKEND.md), `deploy/`.
- Prices and distribution are unchanged (1 / 1.5 / 2 IMD; Swarm 0.5; burn 0.25 / 0.5 / 0.75; each developer
  0.125 / 0.25 / 0.375). Deadlines stay dynamic and never undercut the deployed 15 / 25 / 40-minute floors.

### Commands run in this round, and results

| Check | Command | Result |
|---|---|---|
| On-chain verification | `contracts/verify-deployment.sh` | **all checks passed** (`docs/validation/deployment-verification-mainnet.txt`) |
| Contracts, offline | `contracts/test.sh` (fuzz 1000, invariant 128×60) | **167 passed, 0 failed, 15 skipped** (fork suite) (`docs/validation/contracts-test-results-integration.txt`) |
| Contracts, Mainnet fork | `FORK_URL=https://ethereum-rpc.publicnode.com FORK_BLOCK=26518027 contracts/test.sh --match-path test/ImdPicksEscrow.fork.t.sol` | **15 passed** on the real IMD token and Intake (`docs/validation/contracts-fork-results-integration.txt`) |
| Web, SDK, keeper tests | `cd web && node --test tests/*.test.mjs server/indexer.test.mjs` | **65 passed, 0 failed**, incl. new `tests/deployed.test.mjs` (all tiers, every event count's deadline floor, verifier mismatch refused) (`docs/validation/web-tests-integration.txt`) |
| Typecheck | `npx tsc --noEmit`, `npx tsc --noEmit -p server/tsconfig.json` | clean |
| Translations | `node scripts/i18n-check.mjs` | PASS, every string in 9 languages (new strings `web/src/i18n-ui/v16.ts`, worker translations, not native-reviewed) |
| Production build | `npm run build` | ok (the existing >500 kB chunk warning) |
| Render + export | server-side render of the new components and checks of `dist/` | **11/11 passed** (`docs/validation/render-export-integration.txt`) |
| Backend | services run locally, read-only on Mainnet; installer dry run | passed; **Docker not available here, `compose up` not run** (`docs/validation/backend-check-results.txt`) |
| Design probe | `taste.mjs` | **did not run**: Chromium cannot start on this machine (libnspr4, libnss3, libatk, X11 missing; no root). No screenshot or rendered measurement was made this round |

Details and the Better Interface review: `artifacts/validation.md`.

## Install, preview, rebuild

```bash
cd web
npm ci            # installs from web/package-lock.json
npm run dev       # local dev server
npm run typecheck # tsc --noEmit
npm run build     # tsc --noEmit, then vite build into ../dist
npm run preview   # serves the built export
```

Payment engine (optional, needs Foundry; the contracts are already deployed, see docs/DEPLOYMENT.md):

```bash
cd contracts && ./test.sh                                                # unit, fuzz, invariant tests; refreshes abi/
cd contracts && FORK_URL=https://ethereum-rpc.publicnode.com FORK_BLOCK=26516781 ./test.sh   # plus the mainnet-fork tests (pinned block)
(cd contracts && VERIFIER_ADDRESS="<keeper address>" ./deploy.sh dry)    # deployment simulation on a fork (no key, no broadcast); VERIFIER_ADDRESS is required
cd web && node --test tests/*.test.mjs server/indexer.test.mjs           # engine, pricing, knowledge, revision, indexer/keeper tests
cd web && node scripts/gen-abi.mjs && npx tsc --noEmit -p server         # TS ABI and indexer typecheck
```

Production setup and activation (current): [`docs/CLOUDFLARE.md`](docs/CLOUDFLARE.md). It covers the settlement Worker (D1, cron, secrets, CORS), the Pages build, both activation switches (`PAYMENTS_OPEN` on the Worker, `VITE_PAID_RESEARCH_OPEN` at build time), free-tier limits and costs, and the owner's live checklist. `docs/ACTIVATION.md` (the always-on VM in `deploy/`) is the older alternative. Its contract constants still hold, but its keeper setup is superseded by the Worker. The deployment notes in `docs/OPERATIONS.md` and `docs/PAYMENT_ENGINE.md` are superseded.

`dist/` is the committed static export. Vite uses `base: "./"`, so every asset URL is relative. Fonts and photos are bundled locally, and the export works at an IPFS gateway subpath or an ENS name. Nothing was published from here.

## V9.1 revision (2026-11-28, this round): reviewer findings

The previous V9 round changed the source but did not rebuild `dist/`, so the committed export (and the live site) still served the V8 frontend: flat 1 IMD for every count and Next Up stacked below the hero. This round rebuilt `dist/` from the V9 source and fixed the reviewed defects. Paid research stays paused (`PAID_RESEARCH_OPEN` is false) and nothing was deployed or sent on chain.

| Finding | Fix | Evidence |
| --- | --- | --- |
| Share/search descriptions quoted a flat 1 IMD | `web/index.html` description, `og:description` and a new `twitter:description` say "1 IMD for 1–4 events, 1.5 IMD for 5–9, or 2 IMD for 10–14, plus Ethereum gas" and that paid research is paused | `dist/index.html` |
| Export was V8 | `npm run build` regenerated `dist/` (assets `index-Bn0HmdN4.js`, `index-CDJavY--.css`) | browser check below: 1/4/5/9/10/14 events preview at 1/1/1.5/1.5/2/2 IMD; at 1440 the hero copy is at x=56 (640px wide) and Next Up at x=984 (352px) |
| Late report always said "0.5 IMD is refundable" | the report timeline uses the archived order's price (`escrowRefundOf` in `web/src/engine/pricing.ts`: 0.5 / 0.75 / 1 IMD, legacy 0.5) and says "was refunded" for a refunded order | `tests/revision.test.mjs` |
| Checkout stripped non-Latin names | `cleanLabel` (`web/src/engine/labels.ts`) keeps Unicode in full; only control characters, line separators and the job format's `|` are replaced | browser check: checkout shows "Félix Auger-Aliassime vs Даниил Медведев"; the job-body line still parses |
| Final eligibility check accepted removed events and failed refreshes | `recheckAgainstFeed` (`web/src/engine/deadline.ts`) needs a schedule loaded after Pay was pressed in which every selected league answered. A league that did not answer returns "unavailable" (nothing charged, retry). An event missing after a successful load is excluded as removed. Start times and odds come only from the fresh feed, and the tier is recomputed | `tests/revision.test.mjs` (the reviewer's NHL id 7 cases) |
| Focus trap skipped the terms disclosure | `summary` added to the dialog's focusable list (`web/src/wallet.tsx`) | browser check: Close → Tab → terms → Tab → Close, Shift+Tab wraps back; Enter opens the terms |
| Artifact gate accepted a partial bundle | the keeper reads the Intake `Requested` body, checks keccak256 against the order's committed `bodyHash` and takes the purchased ESPN ids from it. `validateBundle(..., { requireComplete })` then requires exactly one report per purchased event, and missing, duplicate or unrelated events are errors. If the body is unreadable or its hash does not match, the keeper waits and decides nothing | `server/indexer.test.mjs` "V9.1 gate" tests |
| Model promotion compared different samples | `evaluateModels` (`web/server/knowledge/track.ts`) scores the candidate, the bookmaker and the prior promoted model on the same frozen, chronological paired rows (same event, market and outcome, priced, and predicted by the prior). It records the paired n and withholds promotion below 50 | `tests/knowledge.test.mjs` (the reviewer's 50/50 case: kept, n=50, Brier 0.49 vs 0.25) |
| Schema-3 report crashed while block time was loading | timing is validated only against a finite on-chain time. Until then the report and downloads render, with a status line, and a failed read shows Retry | `npx tsc --noEmit`. Not rendered in a browser this round (no live report to load) |
| V9.2: completeness gate rejected every checkout-generated body | checkout's `jobBody()` submits `JSON.stringify({ skill, objective })`, so the event lines' newlines are escaped and the old raw-text scan found no events, which got every complete delivery rejected and refunded. `purchasedEventIds` (`web/src/engine/report.ts`) now parses the hash-verified body's JSON `objective` (`objectiveText`) before reading event lines. Legacy plain-text bodies still parse | `tests/revision.test.mjs` bundles the unmodified `src/orders.ts` with esbuild and feeds its real `jobBody()` output in. The `server/indexer.test.mjs` fixture now uses the JSON envelope: complete → `verifyDelivery, settle`; partial → `rejectDelivery, refund`; legacy text → settle. Without the fix, 5 of these tests fail |
| Refund keeper test (advisory) | the assertion matches the current tier message. New 5- and 10-event cases assert the exact half-price top-up, a retry after funding and a single payout | `server/indexer.test.mjs` |
| Fork gas test approved 1 IMD (advisory) | approves `esc.priceFor(14)` = 2 IMD | `docs/validation/contracts-fork-results-v9.1.txt`: 9/9 on mainnet block 26,516,781, gas approve 2 IMD 55,657, pay (14 events) 607,893, verifyDelivery 81,676, settle 200,678, refund 127,385 |
| Next Up said "no events" during an outage (advisory) | Next Up shows "Could not load upcoming events." with **Retry schedules** when the load failed. The empty-slate text appears only after a successful check | probe screenshot at 1440 (ESPN unreachable in the probe) |

### Commands run in this round, and results

- `cd web && npm ci && npm run build`: typecheck clean, Vite build OK (one >500 kB chunk warning, as before).
- `npx tsc --noEmit -p server/tsconfig.json`: clean.
- `node scripts/i18n-check.mjs`: PASS, 643 strings in 9 non-English languages. The new strings are in `web/src/i18n-ui/v13.ts` and were translated by the worker, not by native speakers.
- `node --test tests/*.test.mjs server/indexer.test.mjs`: **50 passed, 0 failed** (`docs/validation/web-tests-v9.1.txt`).
- V9.2 re-run after the body-format fix: `node --test tests/*.test.mjs server/indexer.test.mjs` **52 passed, 0 failed** (`docs/validation/web-tests-v9.2.txt`); `npm run build` (typecheck + Vite) and `npx tsc --noEmit -p server/tsconfig.json` clean. The rebuilt `dist/` was byte-identical: the parser is used only by the keeper and indexer.
- `bash contracts/test.sh` (solc 0.8.28): **87 passed, 0 failed**. With `FORK_URL` (a read-only mainnet archive RPC) and `FORK_BLOCK=26516781`, the fork suite passed **9/9** (`docs/validation/contracts-fork-results-v9.1.txt`).
- Browser interaction check: Playwright drove headless Chromium over the committed `dist/`, with ESPN schedules mocked and every other host refused (`docs/validation/web-interaction-v9.1.json`). It covered tier prices at 1/4/5/9/10/14, the Unicode names in checkout, keyboard focus in the paused checkout, and the desktop Next Up position. No page errors.
- Design probe `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste`: **16/16 checks pass** (`docs/validation/taste-results-v9.1.txt`). The 390 screenshot shows the h1, slogan, one plain line and **Select events** on the first screen.

### Better Interface review of the changed parts

- Accessibility: the checkout dialog's Tab order now includes the native `<summary>` (`web/src/wallet.tsx:143`), confirmed in Chromium. The Next Up outage message is `role="alert"`, and the report's delivery-time line is `role="status"`.
- Writing: the outage text says what happened ("Could not load upcoming events.") and offers one action. The refund line states the amount and whether it is refundable or already refunded.
- Layout and typography: names are no longer cut at 120 characters. Rows already wrap (no `text-overflow` on names), and the probe found no overflow at 320, 390 or 1440.
- Colors and UI: no new tokens. Existing `.load-fail`, `.note.err`, `.fine` and `.btn.ghost.small` are reused.
- Limitations: the ReportView pending/failed block-time states were checked by typecheck only, not in a browser. The new translations are not native-reviewed.

### Still open (needs the requester or IMD)

- Renaming the domain to `imdpicksai.imd.site` and checking that the live asset hashes match this export happen in the IMD publisher after this job. This repository can only commit `dist/`.
- Contract deployment, opening payments and the end-to-end paid delivery need the requester's authorization. This round sent no transactions.

## V8 (2026-11-28, this round): payment security, dynamic deadlines, knowledge engine

Full report, requirement status (completed / partial / blocked) and activation checklist: [`docs/V8_REPORT.md`](docs/V8_REPORT.md).
Knowledge engine: [`docs/KNOWLEDGE_ENGINE.md`](docs/KNOWLEDGE_ENGINE.md). No contract was deployed, no transaction was sent,
and payments stay paused.

**Commands run in this round, with actual results:**

| Command | Result |
|---|---|
| `FORK_URL=<chain-1 RPC> bash contracts/test.sh` | 69 passed, 0 failed (unit, fuzz 1,000 runs, invariant, 8 mainnet-fork tests); `docs/validation/contracts-test-results-v8.txt` |
| `cd web && node --test server/indexer.test.mjs` | 12/12 passed; `docs/validation/indexer-test-results-v8.txt` |
| `cd web && node --test tests/engine.test.mjs` | 10/10 passed (deadlines for 1/5/14 events, report v3 validation, no-vig/EV, combined probability, scoring, leakage guard, knowledge store dedupe/conflicts/immutability/retry/outage); `docs/validation/engine-tests-v8.txt` |
| `cd web && node scripts/i18n-check.mjs` | PASS: 613 strings × 9 non-English languages, placeholders kept |
| `cd web && npm run build` (runs `tsc --noEmit`, then `vite build` to `../dist`) | Typecheck clean; built. The main JS chunk is 1.03 MB (360 kB gzip): same size warning as before. |
| `node server/knowledge/ingest.ts --once` × 2 (live) | 18/18 runs OK, 61 events across 6 sports with fixtures, 0 duplicates on pass 2; `docs/validation/knowledge-ingest-results.txt` |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs` | **Did not run.** Playwright was installed, but Chromium cannot start here (`libnspr4.so` missing, and system packages cannot be installed). No screenshots or rendered measurements exist for this round. |

**Limitations:**
- Nothing was checked in a browser this round: no viewport, console or contrast check.
- The deadline targets are not validated yet, because no V8 escrow is live to measure Swarm latency.
- No new Swarm sample reports were made (that needs a live paid job).

## Payment engine final audit (2026-11-28, this round)

The V6 payment engine was audited and finalized as source. **Nothing was deployed, signed or sent. The website is unchanged:** `npm run build` reproduces the committed `dist/` byte for byte, and paid research stays paused (`PAID_RESEARCH_OPEN = false`, `ESCROW = null`).

- **Contract fix V-1** (`contracts/src/ImdPicksEscrow.sol`). The real Intake forwards status-0 callback args unchecked. `onResult`/`onFailure` now act only for a request the Intake records as opened by this escrow and already completed (`_completedByIntake`). The ABI is unchanged.
- **Keeper fix V-2** (`web/server/indexer.ts`). Orders the Swarm reports Failed are now refunded automatically, not only timed-out ones.
- **Full-refund option** (`contracts/src/ImdPicksRefundReserve.sol`, `web/src/engine/reserve.ts`). An optional, separately funded reserve with no owner and no withdraw. It tops refunded failed or timed-out orders up to the full 1 IMD, once, paid only to the payer. It never uses escrow, burn or developer funds.
- **Monitoring:** `/health` answers 503 when stale and reports the backlog counts a monitor alerts on.
- **Deployment:** `contracts/deploy.sh dry|broadcast`. `Deploy.s.sol` pre-checks the chain, decimals, Intake price and stipend, deploys, then reads every constant back.
- **Documents:**
  - final security report: `docs/SECURITY_AUDIT.md`, round V (copy: `artifacts/final-security-report.md`)
  - deployment, environment variables, hosting, archive, monitoring, recovery and the **production activation checklist**: `docs/OPERATIONS.md` (copy: `artifacts/production-activation-checklist.md`)

### Commands run in this round, and results

| Check | Command | Result |
|---|---|---|
| Foundry, all suites | `FORK_URL=<mainnet rpc> contracts/test.sh` (forge 1.9.0, solc 0.8.28 official binary via `FOUNDRY_SOLC`) | **61/61 pass**: 41 escrow unit and fuzz tests (1000 runs), 11 reserve tests, 5 invariants (128×60, 7,680 calls, 0 reverts), 8 mainnet-fork tests on the real IMD and Intake (`docs/validation/contracts-test-results.txt`) |
| Deployment dry run | `DEPLOY_REFUND_RESERVE=1 contracts/deploy.sh dry` (fork, no key) | pre-checks pass, constants read back, 3,113,735 gas estimated (`docs/validation/deploy-dry-run.txt`) |
| Indexer and keeper | `cd web && node --test server/indexer.test.mjs` | **11/11 pass**, including 3 new: V-2 auto-refund, reserve top-up once (refusals never, empty reserve retried), stale health (`docs/validation/indexer-test-results.txt`) |
| Typecheck | `cd web && npx tsc --noEmit && npx tsc --noEmit -p server` | clean |
| Production build | `cd web && npm run build` | pass (the existing chunk-size warning only). The output is identical to the committed `dist/` |
| Translations | `node web/scripts/i18n-check.mjs` | 607 strings × 9 languages pass |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | **Did not run on this machine.** Playwright installed in `$TMPDIR`, but the Chromium headless shell cannot start: the system lacks libnss3, libnspr4, libatk and the X11 libraries, and there is no root to install them. The export is byte-identical to the one the previous round probed at **16/16** (`docs/validation/taste-results.txt`), but this round made no rendered observation or new screenshot. |

**Limitations:**
- No browser session and no screenshot was made this round.
- No wallet, live payment or deployed escrow exists, so the live end-to-end path (payment → Swarm → report → settle) is not verified. It is the release gate in `docs/OPERATIONS.md` §9.
- The audit is the worker's own, not an external one.

## Payment engine source & security (2026-11-28, previous round)

Source for a conditional-escrow payment engine. **Nothing was deployed, signed or sent.** The live site is unchanged for customers: `ESCROW` is `null` in this export, so the existing checkout stays in place, and paid research stays paused (`PAID_RESEARCH_OPEN = false`).

- **Contract** `contracts/src/ImdPicksEscrow.sol`. It has no owner, no admin and only constants.
  - In one transaction, `pay` takes exactly 1 IMD and opens the real Swarm job (`Intake.requestWithFailure`, 0.5 IMD).
  - The other 0.5 IMD is escrowed until the Swarm reports.
  - When the Swarm delivers, `settle` sends 0.25 IMD to the burn address and 0.125 IMD to each developer wallet.
  - If the Swarm fails, or sends no report within 3 days, the customer gets 0.5 IMD back. There is no paid or free re-run: every order costs exactly 1 IMD once, and new research is a new order.
- **SDK** `web/src/engine/sdk.ts` (viem). **ABI**: `contracts/abi/ImdPicksEscrow.json` and `web/src/engine/abi.ts`.
- **React**: `web/src/escrow.tsx` (escrow checkout, status view, admin ledger).
- **Backend**: `web/server/indexer.ts`, a durable idempotent indexer that also retrieves and verifies reports and can run as a keeper.
- **Deployment script for future authorized use**: `contracts/script/Deploy.s.sol`.
- **Integration guide, verified facts and exact missing pieces**: [`docs/PAYMENT_ENGINE.md`](docs/PAYMENT_ENGINE.md). **Security review**: [`docs/SECURITY_AUDIT.md`](docs/SECURITY_AUDIT.md) (also `artifacts/audit-report.md`); raw test outputs in `docs/validation/`.

### Validation this round (actual results)

| Check | Command | Result |
|---|---|---|
| Contracts: unit, fuzz, invariant | `cd contracts && ./test.sh` | 36 unit/fuzz tests (fuzz 1000 runs each) + 4 invariants (128 runs × 60 calls, 7,680 calls, 0 reverts): **all pass** |
| Contracts: mainnet fork | `FORK_URL=<mainnet RPC> ./test.sh` | **4/4 pass** against the real IMD and Intake: settle, failure refund, refused order refund only with no second charge, token facts. 42 tests in total in that run (`docs/validation/contracts-test-results.txt`). |
| SDK + indexer end to end | anvil mainnet fork, local deploy, `test/scratch/e2e-engine.ts` | **25/25 pass** (`artifacts/engine-e2e-results.txt`), including the real IPFS report downloaded and verified against its on-chain hash, keeper settle with exact 0.125/0.125/0.25, failure, free retry, timeout refund, and duplicate refusal | Superseded for the re-run rows: the re-run no longer exists. Current SDK/indexer evidence: `node --test web/server/indexer.test.mjs` (8/8, see the revision section below).
| Escrow UI render tests | esbuild + `react-dom/server`, `test/scratch/render-escrow.tsx` | **20/20 pass** (`artifacts/render-escrow-results.txt`): every phase, 6 languages, no internal split in customer UI, `index.html` metadata and relative URLs |
| Typecheck + build | `cd web && npm run build`; `npx tsc --noEmit -p server` | **pass** (only the existing viem chunk-size warning) |
| Escrow-enabled build | `VITE_IMD_ESCROW=0x… npx vite build --outDir <scratch>` | **pass**: the address is compiled in; the committed `dist/` has none |
| Translations | `node web/scripts/i18n-check.mjs` | **pass**: 598 strings × 9 languages (24 new strings) |
| Design probe | `taste.mjs` with Playwright and locally supplied Chromium libraries (outside the repo) | **16/16 pass** after one fix (`artifacts/taste-results.txt`). The 390 screenshot was opened: the headline and "Select events" are on the first screen |

Not performed:
- No real payment from a funded wallet.
- No MetaMask or Rabby prompt flow: there is no extension on this machine.
- No click-through of the escrow checkout in a browser. It needs a deployed escrow, so it was covered by the fork end-to-end run and the render tests instead.
- In the probe's browser, ESPN could not be reached, so the home page showed its schedule error state.

## Global Intelligence V5 (2026-11-28, previous round)

The same site, upgraded in place: same domain, design, routes, saved orders, on-chain history and the recovered report. Nothing was deployed, sent or signed.

| Area | Change | Where |
|---|---|---|
| **Payment split** | 1 IMD per analysis of 1–14 events, plus gas: 0.50 IMD Swarm research (`Intake.request`), 0.25 IMD burned (dead address), **0.125 IMD to wallet 1** `0x83027AD9d0D5374335086c539dADD1db983441B0` and **0.125 IMD to wallet 2** `0xA02c46e76283677Ca4cB7cf152474477C0f40A88`. Recipients and amounts are frozen compile-time constants; `checkSplit` proves in integer wei that the parts sum to exactly 1 IMD, that the two wallets get equal amounts, and that the recipients are distinct. If the check fails, the site refuses to load and checkout stays closed. Each leg carries the request id in its calldata. Orders saved before this round that had already sent the old 0.25 IMD leg keep split v1, so they are never charged twice. | `web/src/config.ts:56`, `web/src/config.ts:70`, `web/src/checkout.tsx:161`, `web/src/orders.ts` |
| **Checkout** | Four payments (Swarm, wallet 1, wallet 2, burn), each verified from its receipt before the next is sent. The reconciliation, duplicate refusal, pending, unseen and dropped handling is unchanged and now covers the wallet-2 leg. Customers see 1 IMD plus gas; the internal split appears only on `#/admin`. | `web/src/checkout.tsx` |
| **Developer accounting** | `#/admin` opens for either wallet after a signed one-time message. It shows totals for wallet 1, wallet 2, the burn and Swarm research, each bound on chain to an IMD PICKS request; unattributed transfers are listed separately. | `web/src/pages.tsx:711`, `web/src/swarm.ts` (`scanLegs`) |
| **Structured output, schema 2** | `imd-picks.prediction/2.0.0`: event and participant ids, every market outcome, probability with interval, odds (decimal and American, sportsbook, timestamp), break-even, no-vig, EV, edge with its basis, overround, completeness, highest-probability, best-value and recommended labels, settlement rule, verdict, confidence, evidence quality, arguments for and against, risks, sources, brief, model and converter versions, stated agent participation, and the original prediction verbatim. | `web/src/predict.ts` |
| **Label fix (recovered UFC report)** | The recovered table gave each bout only the side with the higher EV, so that side, often the underdog, was tagged "Highest probability". Both fighters now keep their own win estimates; only the priced side carries odds and EV. The label goes to the higher probability, and only when the market is complete. "Strongest/weakest selection", which ranked value picks by their probability, is replaced by "Highest-probability call", "Least certain call" and "Best estimated value". | `web/src/swarm.ts:118`, `web/src/predict.ts:167`, `web/src/pages.tsx:299` |
| **Validation and settlement** | Each report runs calculation checks: probability and odds ranges, interval, sum to 100%, stated vs recomputed EV, recommended without value, and most probable winner vs probabilities. Settlement rules: moneyline (a draw or no contest voids it), 1X2, spread and total with push, BTTS. Method, round, distance and props stay manual, never guessed. | `web/src/predict.ts:284`, `web/src/predict.ts:125` |
| **Research brief v5** | Lists every market per sport from the request, asks for schema 2 with every outcome so each market sums to 1, at most one positive-EV recommendation, and the agents that actually ran. Bodies are 5.1, 5.7 and 7.1 KB for 1, 5 and 14 events. The duplicate key is unchanged. | `web/src/orders.ts:82` |
| **Learning** | The chronological holdout adds a bookmaker baseline (Brier on the same picks), holdout log loss, and a promotion gate: the recalibrated version is adopted only if it lowers both Brier and log loss out of sample. Each evaluation is appended to an auditable history (`imd-picks:learning:v1`) that is never edited. | `web/src/backtest.ts:114` |
| **Report UI** | Per-event market comparison table, a "Download structured report (schema 2)" button, a collapsible calculation-checks list, and "Agent participation is not stated in this report." when the report doesn't state it. 53 new strings are translated into all 9 non-English languages. | `web/src/pages.tsx:399`, `web/src/i18n-ui/v5.ts` |

### Validation this round (actual results)

- `cd web && npm run build` (runs `tsc --noEmit`, then `vite build`): **pass**. Only the existing chunk-size warning (viem).
- `node web/scripts/i18n-check.mjs`: **pass**. 564 strings in 9 non-English languages, placeholders kept.
- Unit tests (`test/scratch/unit.ts`, esbuild, then node): **49 passed, 0 failed** (`artifacts/unit-results.txt`). They cover:
  - split arithmetic in wei, refusing a changed recipient or an unequal split, v1/v2 order compatibility, and the wallet-2 calldata binding
  - odds conversion, no-vig, EV, break-even
  - the recovered-table labels
  - validation errors, incomplete-market label withholding, all settlement rules including pushes
  - the schema-2 round trip
  - the chronological freeze and leakage guard, bookmaker baseline, promotion gate, history append
  - 1/5/14-event brief sizes and the duplicate key
  - **live**: the one paid IMD PICKS analysis was read from Ethereum, its report hash verified, and it converted to 14 schema-2 events with 0 errors and 0 mislabeled highest-probability tags, 3 picks and 11 no-picks preserved. That output is the verified sample `artifacts/samples/recovered-ufc-report.v2.json`.
- Render tests (`test/scratch/render.tsx`, the real `ReportView` server-rendered from that live sample): **14 passed, 0 failed** (`artifacts/render-results.txt`). They cover:
  - 14 market tables with exactly one Highest-probability tag each
  - the new columns and labels, and the schema-2 download
  - Japanese, French, Pidgin and Thai strings
  - the export carrying the 4-payment checkout and wallet 2
  - `index.html` metadata and relative asset URLs
- **Not run this round**: the design probe and the Playwright browser tests. Chromium could not start on this machine (`libatk-1.0.so.0` missing; no root to install it). Nothing was checked in a browser this round: no 390/1440 screenshots, real-browser overflow or contrast measurements, or click-through of checkout on mobile or desktop. The previous round's 16/16 probe and 35 browser checks covered the pages before this change. The new table scrolls inside the existing `.mkt-wrap`, and no new type sizes were added.

### Blockers and what is still needed (precise)

- **Paid research stays paused** (`PAID_RESEARCH_OPEN = false`). The brief allows payments only after successful end-to-end verification. That needs real 1-, 5- and 14-event payments from a funded wallet in a MetaMask or Rabby browser session, and neither exists here. No transaction was sent, so there is **no payment evidence for the new split**. The first live payment should be checked on `#/admin` and Etherscan: 0.5, 0.25, 0.125 and 0.125 IMD, all bound to one request id.
- **Atomic payment** needs a router contract that pulls 1 IMD once and pays the Intake, burn and both wallets in one transaction. This job may not deploy contracts, so the payment stays sequential with idempotent, request-bound recovery.
- **Refunds** cannot be automatic or secure without an escrow contract, which the requester would have to deploy; the burn is irreversible. **Server-side scheduled updates and push notifications** need backend infrastructure, which a static IPFS export cannot hold. Updates run in the open tab: the schedule refreshes on a timer, and settlement and backtests run on view.
- **Licensed data**: there is no odds, injury, lineup or player-stat feed and no key. ESPN's public API is the only source, so prop markets settle manually.
- Agent counts and roles are shown only when the Swarm's own report states them. The one delivered report does not.
- The translations are the worker's own and were not reviewed by native speakers.

## Global Intelligence & Production upgrade (2026-11-28, previous round)

What this round changed (source in `web/src`):

| Area | Change | Files |
|---|---|---|
| **Languages** | An 11-language select replaces the EN/FR toggle: English, French, Spanish, Russian, Japanese, Chinese, Portuguese, Italian, Thai, Nigerian English, Nigerian Pidgin. The choice is stored under `imd-picks:lang`, defaults from the browser language (`pcm*` gives Pidgin, `en-NG` gives Nigerian English), sets `<html lang>` and picks the date locale. | `i18n.ts`, `i18n-langs.ts`, `i18n-pay.ts`, `i18n-ui/`, `main.tsx`, `games.tsx` |
| **Report retrieval (production fix)** | On 2026-11-28, ipfs.io and dweb.link answered HTTP 429 with a "switching to a service worker gateway" notice. The gateway order is now filebase, pinata, dweb, ipfs.io. `download()` skips any gateway whose bytes do not match the expected on-chain or manifest hash. | `swarm.ts` |
| **Recovering previous reports** | The one paid IMD PICKS analysis on chain (request `0x8d80…ba2c`, block 26,510,890, delivered at block 26,510,925) has a hash-verified `report.md` but no `report.json`. Its "Combined slip" table is now parsed into 14 structured predictions: 3 Bet, 11 No bet, plus the most probable winner and its probability for each bout. They enter the Track Record as recorded before the start (Dec 5). | `swarm.ts` (`fromSummaryTable`, `attachEvents`) |
| **Multiple markets** | The brief asks the Swarm to evaluate every available market (moneyline/1X2, spreads, handicaps, puck and run lines, totals, team totals, scorers, touchdowns, player stats, UFC method and round, tennis sets and games). It must give its own probability, the bookmaker's, and the EV for each, and name the highest-probability and best-value selections separately. Each report card shows a market table with **Highest probability**, **Best value** and **Recommended** tags. | `orders.ts`, `pages.tsx` (`Markets`) |
| **Sport-specific reasoning** | The brief now covers NHL goalies and special teams; NFL quarterback health, line matchups and weather; NBA rest and rotation; MLB starters, bullpen and park; tennis surface, serve/return and fatigue; and football lineups, xG and congestion. The UFC and no-automatic-favourite rules are unchanged. Event lines now carry ESPN's line and total. | `orders.ts` |
| **Learning mechanism (real, limited)** | Once the Track Record has loaded in the session, the next brief carries one line with the verified record settled before the request: value-pick results, mean stated probability vs hit rate, most-probable-winner record, and Brier score. The Swarm is told to correct bias with it, never to copy it. No model weights are trained, and the site makes no claim that they are. Only results settled before the request are used, so there is no look-ahead. | `pages.tsx` (`feedbackLine`), `swarm.ts`, `checkout.tsx` |
| **Settlement** | Team-sport totals (over/under) and spreads, handicaps, puck lines and run lines now settle automatically from ESPN finals. A push is void. UFC method/round, props and anything unreadable stay "manual", never guessed. The most probable winner is settled separately from the value pick. | `swarm.ts` (`lineSettle`), `pages.tsx` |
| **Track Record** | Adds accuracy by market, most-probable-winner accuracy, and Brier scores for value picks and for most-probable winners. Wins, losses, voids, by-sport accuracy, calibration, ROI, parlays and ineligible picks stay as before. | `pages.tsx` |
| **Matchup Center** | Compare now loads ESPN's game summary: last-five form pips with a momentum share, the injury report per team, and the head-to-head or season series. Individual sports state that ESPN publishes no summary. Expected lineups are stated as not in the public feed. | `insight.ts`, `games.tsx` |
| **Market labels and names** | ESPN's `details` was always labelled "Spread". It is now Point spread (NBA/NFL), Puck line (NHL), Run line (MLB) or Handicap, and **Favourite's price** when it is a moneyline (football, UFC, tennis). Totals read Total points, goals, runs, games or rounds. Team and matchup names wrap instead of being cut off with an ellipsis. | `insight.ts` (`lineLabels`), `games.tsx`, `styles.css` |

### On-chain verification this round (read-only, block 26,514,533)

- IMD `0xD34a…63B7`: `decimals()` 18, `symbol()` IMD, `name()` Identity.md, `totalSupply()` 4,214,952.958533 IMD. The dead address holds 875.58 IMD, the public burn ledger.
- Intake `0xa43e…de82`: `priceOf(job.open@job-1, IMD)` = 0.5 IMD, so the 0.50 IMD Swarm share exactly covers one job. `payTo()` is `0x4e0f…ADbc`.
- Intake logs since the deployment block: 1,102 `Requested`, 1,076 `Completed`. One is an IMD PICKS analysis, paid by the developer wallet for 0.5 IMD: tx `0xe881…a267`. It completed with status 0, and its manifest and `report.md` hashes both verify.
- Nothing was sent, signed or deployed.

### Validation this round

- `cd web && npm run build` (runs `tsc --noEmit`, then `vite build`): **pass**. Only the existing chunk-size warning (viem).
- **Unit tests** (`test/scratch/unit.ts`, bundled with esbuild, run in Node): **43 passed, 0 failed** (`artifacts/unit-results.txt`). They cover:
  - the real report table: 14 events, 3 Bets, probability kept apart from value
  - for 1, 5 and 14 events: body sizes (4.2 to 6.2 KB with a 280-character question and feedback, under 16 KiB), the duplicate key unchanged by feedback, events parsing back, and the brief's content
  - totals and spread settlement, including a push
  - market labels
  - highest-probability vs best-value
  - all 8 dictionaries aligned at 84 strings
  - language detection
  - a live ESPN NFL summary parse
  - **live retrieval of the on-chain report with both hashes verified and 14 structured predictions**
- **Browser interaction tests** (`test/scratch/e2e.mjs`): Playwright Chromium headless against the built `dist/`. All network goes through Node to the live ESPN, public Ethereum RPCs and IPFS. Result: **35 passed, 0 failed** (`artifacts/e2e-results.txt`). They cover:
  - the 390 first screen: h1, plus Select events, whose bottom edge is at 462px
  - 11 languages in the select. Each of the 9 non-English languages shows its translated main action, sets `html lang` and has no overflow at 390. Japanese survives a reload.
  - 156 live events
  - the Matchup Center with form, H2H and injuries on a football card. Its price is labelled Favourite's price, not Spread. The UFC note.
  - **1, 5 and 14 selections**: My Picks and the mobile checkout at 390 show 1 IMD, Connect and no internal split, with no overflow
  - the 15th selection refused
  - no overflow on Track Record, My Research, How, Swap and Research at 390
  - the **Track Record loaded from Ethereum, with 14 prediction rows**
  - the **recovered report** renders 14 pick cards with the market table and most probable winner, and Download report works
  - no page errors

  The first run found a test-timing defect: the check ran while "Loading…" was still showing. The wait was fixed and the run repeated.
- **Design probe** (`taste.mjs`, Playwright outside the repository): **16/16 pass** on the final export (`artifacts/taste-results.txt`).
  - The first run failed layout at 320: the header was 324px, because the language select was wider than the old toggle. Fixed with `.lang-sel` max-widths under 480 and 360px, rebuilt and re-probed.
  - The 390 screenshot was produced but not opened this round. The first screen was confirmed by the measured positions above.

### Release gate and integration blockers (unchanged facts, stated precisely)

- **Paid research stays paused** (`PAID_RESEARCH_OPEN = false`). The brief says to enable it only after end-to-end verification. That needs real 1-, 5- and 14-event payments from a funded wallet in a real browser extension, and neither exists on this machine.
  - What *is* verified end to end: Swarm submission and delivery for one real paid job (recorded above), task id, completion status, report retrieval with hash checks, permanent storage on IPFS plus the on-chain hash, and recovery from chain logs without a second charge.
  - Not verified here: new payments, wallet-prompt flows and on-chain duplicate refusal.
- **Refunds** cannot be automatic without an escrow contract the requester deploys. The burn is irreversible. Nothing was deployed.
- **Atomic payment**: the Intake takes one asset amount per request, so the developer and burn legs are separate transfers sent only after the Swarm request confirms. Each carries the request id, and reconciliation recovers them after an interruption. A single atomic 1 IMD split would need a requester-deployed router contract.
- **Data providers**: ESPN's public API only, with no licensed odds, injury or lineup feed and no key provided. Expected lineups and push notifications without an open tab are not available in a static export.
- **Translations**: every string the interface passes to `t()`/`tr()` (515 English source strings, including label tables such as tutorial steps, market labels and payment-verification notes) has an entry in all 9 non-English languages. Catalogues: `i18n.ts`/`i18n-flow.ts` (French), `i18n-langs.ts` (core), `i18n-pay.ts` (checkout, wallet, tutorial) and `i18n-ui/` (everything else, revision round 5). `node web/scripts/i18n-check.mjs` enforces it. Nigerian English uses the English copy with `en-NG` dates. None was reviewed by a native speaker. Reports themselves cannot be translated client-side: they are the Swarm's own text, though every label around them is translated.
- **Not verified**: screen-reader sessions, forced colours, physical devices, WalletConnect.

## Pages (hash routing)

| Page | Route |
|---|---|
| Home | `#/` |
| Sports | `#/sports` |
| My Picks | `#/picks` |
| My Research (dashboard) | `#/mine` (old `#/dashboard` and `#/history` redirect) |
| Track Record | `#/record` |
| Swap | `#/swap` |
| How It Works (tutorial, payment terms, responsible gambling) | `#/how` |
| All public analyses | `#/research` (linked from My Research and Home) |
| One analysis, shareable | `#/r/<requestId>/<block>` and `#/research/<selectionId>` |
| Restricted internal accounting | `#/admin`, rendered only for the developer wallet |

The public Token Economy page is removed. `#/economy` now lands on Home.

## What this upgrade added

- **Design.**
  - Desktop width goes from 1200 to 1360px.
  - The full header nav now starts at 1280px.
  - Cards are larger: a 320px minimum and a lift on hover.
  - The desktop hero gains a live "Next up" column.
  - Closed events read "Closed".
  - See `DESIGN.md`.
- **Navigation.** The seven requested pages, plus an **EN/FR** toggle (`i18n.ts`). The choice persists, sets `<html lang>`, and defaults from the browser language.
  - French covers navigation, Home, Sports, the selection panel, checkout (titles, steps, every error, the age confirmation and the payment terms), the wallet sheet and account menu, Swap, the research and report pages, Track Record, My Research, How It Works with the tutorial and disclosures, landmark names and the footer (`i18n.ts`, `i18n-flow.ts`).
  - Still English: messages the wallet or an RPC returns verbatim (for example viem's "HTTP request failed."), league names, and the operator-only accounting on `#/admin`.
- **Sports.**
  - Compare opens a matchup panel under each card: logos, records, a bookmaker no-vig bar, spread, total, margin, venue, local time and the research deadline.
  - Favourite teams and athletes (star) feed a Favorites filter.
  - A League select appears for multi-league sports.
  - A plain statement of the 3-hour research deadline.
  - The selection saves automatically, and Clear all empties it.
- **Payments shown to customers.**
  - The selection panel, checkout, receipts, dashboard and footer show **1 IMD plus gas**, with steps labelled as approval and payment 1–3 of 3.
  - The revenue split appears only on the restricted `#/admin`.
  - The required disclosure (three public transfers, part of each payment burned, refund limits) is under How It Works › Payment terms and disclosures.
  - The on-chain mechanics are unchanged: 0.50 IMD to the Swarm through the Intake, 0.25 IMD to the developer, 0.25 IMD burned, each bound to its request id.
- **Swarm brief** (`orders.ts`).
  - The brief now asks for independent specialists, a statistical model, both sides argued, a critical reviewer and a **mandatory final consensus**, with depth scaled to the budget.
  - It lists the full set of contextual factors and the UFC evaluation dimensions, with no automatic favouring of veterans or prospects, plus calibration without hindsight.
  - It asks for the most probable winner separately from value, and an `insufficient-evidence` verdict.
  - New `report.json` fields: `likelyWinner`, `strongest`, `weakest`, `followUp`.
  - The duplicate key is unchanged for analyses without a question.
- **Follow-up questions.** These are not free.
  - A question typed in the selection panel goes into that analysis's brief at no extra cost.
  - From a finished report, "Ask a follow-up" reloads the events that are still open, together with your question. That is a **new 1 IMD analysis**, and the cost is stated before checkout.
  - A question becomes part of the duplicate key, so a follow-up on an already-researched selection is not mistaken for a duplicate.
- **Report delivery.**
  - My Research recovers every analysis the connected wallet paid for from Intake logs. This works after a cleared browser, on another device and after a wallet reconnect, and re-checks every 2 minutes.
  - The research page shows elapsed time, a longer-than-usual note after 6 hours and an overdue note after 48 hours.
  - A failed report download offers Retry without a new payment.
  - The checkout's Ethereum price check is bounded at 25 seconds.
  - Browser notifications fire when a watched or paid report finishes; the user opts in.
- **Report view.**
  - Download the report (.md), the predictions (.json), or a 1200×630 PNG share card.
  - Strongest and weakest selection.
  - The most probable winner per event, and an "Insufficient evidence" badge.
  - Parlay legs can be removed and both parlay probabilities recalculate.
- **How It Works.** An **interactive tutorial** that reads the wallet, network, ETH and IMD balances and the selection live, then shows the next action: install, connect, switch, add ETH, swap for IMD, select, request.

## Source map (`web/src`)

| File | What it does |
|---|---|
| `main.tsx` | Shell, navigation, language toggle, Home (hero with Next up), My Picks, routing, dock, footer. |
| `i18n.ts` | Language state, `tr()`/`hasEntry()`, and the first French table. Strings are keyed by the English text. |
| `i18n-flow.ts`, `i18n-langs.ts`, `i18n-pay.ts`, `i18n-ui/` | The other catalogues (French flow; core, payment and remaining strings for es, pt, it, ru, ja, zh, th, pcm as arrays aligned with their key lists). |
| `prefs.ts` | Favourites, the follow-up question, and report-ready notifications, all in localStorage. |
| `games.tsx` | ESPN schedules for 11 leagues in 7 sports, odds parsing, no-vig, the 14-event selection, filters, event card, matchup, selection panel. |
| `orders.ts` | Job body (the Swarm brief), duplicate key (with optional question), receipt verification, reconciliation. |
| `checkout.tsx` | Payment: bounded live Intake price check, duplicate guard, exact approval, `Intake.request`, then the two remaining transfers, each verified from its receipt. |
| `swarm.ts` | On-chain scans, report download and hash verification over several IPFS gateways, parlay correlation model, ESPN settlement. |
| `pages.tsx` | Research list and view, Waiting, FollowUp, downloads and share card, Track Record, restricted Admin, My Research, Notifications, How It Works with Tutorial, responsible gambling. |
| `charts.tsx`, `markdown.tsx`, `wallet.tsx`, `swap.tsx` | Charts, the Markdown reader, EIP-6963 MetaMask/Rabby on Ethereum Mainnet, KyberSwap swaps (ETH, IMD, USDC, USDT). |

## Validation of this upgrade (2026-11-28)

Commands, from the repository root. The full record is in `artifacts/validation.md`.

- `cd web && npm run typecheck`: **pass**.
- `npm run build`: **pass**. Vite warns that the main chunk is 596 kB (190 kB gzip), mostly viem.
- **Unit tests** (`test/scratch/unit.ts`, bundled with esbuild, run in Node): **26 passed, 0 failed.** For 1, 5 and 14 events:
  - the duplicate key recomputed from the on-chain body equals checkout's key
  - the key is order-independent, and a moved line is the same analysis
  - bodies stay under 16 KiB, with or without a 280-character question
  - a question changes the key and parses back from the body
  - the older body format still parses, and the brief carries the consensus, UFC and insufficient-evidence instructions

  The tests found a real defect: a question cut at 280 characters could end in a space, so the key recomputed from the chain would differ. Fixed in `prefs.ts` (`cleanQuestion` trims after slicing) and retested.
- **Browser interaction tests** (`test/scratch/e2e.mjs`: Playwright Chromium against the built `dist/`; live ESPN passed through Node, Ethereum RPC forced to HTTP 503): **54 passed, 0 failed.**
  - Home h1, and Select events within the 390 first screen.
  - Navigation is exactly the seven pages, and `#/economy` lands on Home.
  - FR toggle: the h1, `lang=fr`, French nav, and the choice survives reload.
  - 156 researchable live events.
  - Select, the dock, Compare, local time and deadline, and the favourite star feeding the Favorites filter.
  - 14 selected, the 15th refused with a message, and the selection persists through reload.
  - For **1 and 5 events at 390 and 14 events at 1440**:
    - the panel shows 1 IMD plus gas and no split
    - the follow-up question persists through reload
    - checkout is titled for n and lists the question at no extra cost, with no split
    - without a wallet, the only action is Connect, and Escape closes checkout
  - No horizontal overflow on Sports, My Picks, How, My Research, Track Record, Swap, Admin and Research at 390.
  - `#/admin` is restricted without the developer wallet.
  - The tutorial has 7 steps with one current, and the disclosures and age rule are present.
  - No page errors.

  The run found that Swap overflowed at 390 (page 479px wide). Fixed by `main.wrap{grid-template-columns:minmax(0,1fr)}` and `min-width:0` on the swap card's children, then remeasured at 390px.
- **Design probe** (`node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste`, Playwright 1.64 outside the repository): **16/16 pass** on the final export.
  - 5 type sizes per width.
  - Contrast passes for all measured text (22 boxes over images were not measured).
  - 58 prose words on the 390 first screen.
  - 390, 1440 and live-data Sports screenshots were viewed.

### Not performed, and integration blockers

- **No real-money transaction was sent.** There was no funded wallet or browser extension on this machine.
  - The end-to-end tests stop at checkout without a wallet.
  - Not exercised in a live browser this round: payment confirmation, duplicate-payment prevention on chain, wallet reconnection with a paid order, and refunds.
  - What covers them: the earlier rounds' mocked-RPC replays (recorded below), the unit tests above for the duplicate key, and source that is unchanged except for labels.
- **Refunds** cannot be automatic. Once a job is open, the Intake has forwarded its share and the burn is irreversible. Automatic refunds would need an escrow contract the requester deploys. None exists, and nothing was deployed.
- **Result settlement** is automatic for winner and moneyline markets only. The only delivered live report has no structured predictions, so the Track Record has no verified results yet, and it says so.
- **Licensed sports data, injury and lineup feeds.** Schedules, logos, records and odds come from ESPN's public site API, usually one DraftKings line. No licensed feed or key was provided, so injury and lineup notifications are not offered. Athlete photos appear only where ESPN supplies them.
- **Notifications** work only while a tab is open. There is no push server in a static export.
- **Private admin.** A static site cannot hold secrets. `#/admin` opens only after the developer key signs a one-time message that verifies against `0x8302…41B0`. The figures it shows are public chain data, and anyone who reads the bundle can reproduce them.
- **Not verified:**
  - French copy reviewed by a native speaker (the translations are this worker's own)
  - screen-reader session, forced colours, and native 200% zoom
  - physical-device tests (mobile checkout was emulated at 390px)
  - WalletConnect and Coinbase Smart Wallet (not wired)
- **Alias** `imdpicksai.imd.site` was not configured, because naming is the publisher's step.

## Release gate for paid research

Paid checkout opens only when `PAID_RESEARCH_OPEN` in `web/src/config.ts` is set to `true` and the site is rebuilt. Before that, record here, for real runs with **1, 5 and 14** events on Ethereum Mainnet:

1. the approval, `Intake.request`, developer and burn transactions confirmed, and the request id;
2. the Swarm job delivered, the report fetched, its hash verified and the predictions parsed;
3. the report reopened after a reload and after disconnecting and reconnecting the wallet, without a second charge;
4. a duplicate attempt of the same selection refused on chain;
5. the failure paths: a rejected or reverted Swarm request (nothing else sent), a job that ends without a report (shown as ended, never pending forever), and the refund route the requester chooses for paid jobs that fail. The burn is irreversible, so any refund of it must come from the developer's share or a requester-funded escrow.

None of these were recorded in this run (no funded wallet or browser extension on this machine), so the gate stays closed. The token check (18 decimals, symbol IMD) and the live Intake price check still run and are shown, as separate prerequisites.

## Revision round 5 (2026-11-28): the whole interface translated in every language

Finding `ad1e1b4f…` (high): outside checkout and the tutorial, Spanish, Japanese and Pidgin showed English for most of the interface. **Reproduced.** I wrote an extractor (TypeScript compiler API) for every literal passed to `t()`/`tr()` in `web/src`, plus the tables passed indirectly (`NAV`, `DAYS`, `LABEL`, `DISCARD`, `STATUS`, `RESULT`, `SPORTS`, `verifyNote`, `lineLabels`, `errText`, tutorial `k`/`body`/`act`, backtest `reason`, the swarm `why`). Of 515 strings, 376 had no entry in es, pt, it, ru, ja, zh, th and pcm, and 29 had none in French. The extractor counts more than the reviewer's 391 because it includes the indirect tables.

What changed:
- `web/src/i18n-ui/` is a third aligned catalogue. `keys.ts` holds 371 English keys, and `es.ts`, `pt.ts`, `it.ts`, `ru.ts`, `ja.ts`, `zh.ts`, `th.ts` and `pcm.ts` hold one row each. `fr.ts` adds the 29 French gaps. The five league codes (UFC, NHL, NFL, NBA, MLB) map to themselves. The checkout and payment errors come first in source order (keys 0–13).
- `i18n.ts`: `tr()` also looks in `i18n-ui`, and the new `hasEntry(lang, key)` reports whether a language has its own entry.
- `web/scripts/i18n-check.mjs` is a persistent test, unlike the earlier one in `test/scratch/`. It extracts the keys as above, bundles `i18n.ts` with esbuild, and fails when any of the following holds:
  - a key has no entry in a non-English language;
  - an entry drops a `{placeholder}`;
  - a row of `i18n-langs`, `i18n-pay` or `i18n-ui` has the wrong length;
  - an `i18n-ui` row's `// N` index marker is out of place.
- Pidgin: I rewrote about 60 headings and sentences that I had first left identical to English (e.g. "No pick don settle yet.", "Our Track Record"). Technical nouns that Pidgin borrows (Balance, Network fee, Moneyline) stay as they are.
- `main.tsx`: the bookmaker-percentages note on Home now shows only when event cards are listed. With ESPN unreachable it was explaining percentages that weren't on screen, and it pushed the 390 first screen over the probe's 60-word copy budget (62).

### Validation this round
- `cd web && npx tsc --noEmit`: pass. `npm run build`: pass (chunk-size warning only).
- `node web/scripts/i18n-check.mjs` (run from `web/`): **PASS**, 515 strings × 9 languages, placeholders kept. Mutation check: deleting the last Spanish row made it fail with `FAIL es: 1 missing` and `FAIL i18n-ui es: 370 entries for 371 keys`. Restored afterwards.
- The reviewer's spot checks via `tr()` with `setLang('es')`:
  - "Search teams, fighters, players" → "Buscar equipos, luchadores, jugadores"
  - "Remove {x}" → "Quitar {x}"
  - "These selections cannot both win. Remove one to recalculate." → "Estas selecciones no pueden ganar ambas. Quita una para recalcular."
  - "Earlier payments could not be checked, so nothing was charged. {e}" → "No se pudieron comprobar los pagos anteriores, así que no se cobró nada. {e}"
  - Japanese and Pidgin give their own strings for the same keys.
- Browser test (`test/scratch/es-ui.mjs`, Playwright Chromium headless, built `dist/` on a local server, all non-local requests aborted, 390×844). It ran for each of the 9 non-English languages on the Sports, Track Record, My Research, Swap, How It Works, My Picks and Home pages. Checks:
  - the Sports search placeholder is translated;
  - `<html lang>` matches the language;
  - no catalogue string longer than 12 characters appears in English in the page text;
  - no horizontal overflow at 390;
  - no page errors.
  - Result: **145 passed, 0 failed**. The first run, on es/ja/pcm only, found 4 Pidgin pages showing English-identical entries. Fixed as described above.
- Design probe: see `artifacts/taste-results.txt`. Before the Home note fix it was 15/16 (copy budget at 390 was 62 words against a bar of 60, because ESPN is unreachable from this sandbox's browser).
- Limitations:
  - ESPN data was not loaded in these browser runs, so the matchup panel, report view and parlay calculator were checked through `tr()` and the coverage test, not rendered with data.
  - Translations are the worker's own, not reviewed by native speakers.

### Better Interface review of the changed parts
- **Writing:** every visible label, error and disclosure now reads in the chosen language. Payment errors still say what was and wasn't charged.
- **Accessibility:** `aria-label`s go through the same catalogues (e.g. "Filter by sport", "Selection panel", "Swap direction"), so screen-reader names are translated too.
- **Layout:** no overflow at 390 in any of the 9 languages on 7 pages (measured).
- **Typography, colors, UI:** unchanged (no new sizes, tokens or components).

## Revision round 4 (2026-11-28): release gate, share card, Home eligibility, header switch, schedule retry, French dates

Each finding was reproduced (from source or in Chromium) before it was changed. Answers are in `.imd-responses.json`.

| Finding | Reproduced | Fix |
|---|---|---|
| [high] Share card says "Verified on Ethereum" for an unverified report | Yes, from source: the button rendered whenever `games.length > 0`, regardless of `f.jsonOk` (`pages.tsx`) | **Download share card** renders only when `f.jsonOk` and at least one prediction row exists. The on-page verification warning is unchanged. |
| [high] French network switch widens the 320 page | Yes: the header button carried the full "Passer sur Ethereum" | Under 640px the visible label is "Ethereum", the accessible name stays "Passer sur Ethereum" / "Switch to Ethereum" (`wallet.tsx`, `.acct-short`/`.acct-long`). Under 360px the header gap is 8px. Checkout and Swap keep the full label. Measured: scrollWidth 320 at 320 (right edge 304), 390 at 390 (right edge 374). |
| [high] Home promotes closed events | Yes: Home ranked by odds without the 3-hour rule | Home filters to events open for research first, odds first, then eligible events without odds; "No events open for research right now" when none (`main.tsx`). |
| [high] Payment opens on a price check alone | Yes: `blocked` had no workflow condition | Release gate `PAID_RESEARCH_OPEN = false` (`config.ts`), checked in `blocked` and in `run()`; checkout shows the paused alert. The price note no longer says "payment is open". |
| [medium] Failed schedule stays cached | Yes: a resolved load with failed leagues was kept for the session | `useSchedule()` returns `retry`; `retrySchedule()` drops the shared load and every view reloads. **Retry schedules** on Home and Sports (EN/FR). A view mounted over a failed load older than 60s reloads by itself. |
| [medium] Nested Ethereum alerts on Home | Yes: `ReadFailed` used a filled `.note.err` with the raw error inside Home cards | `ReadFailed inline` on Home: plain "Could not load from Ethereum. Totals are unavailable." with Retry below, no surface, no request details. Other pages keep the full note. |
| [medium] French dates in English | Yes: `toLocale*String(undefined, …)` | All event, deadline and timestamp formatting uses the selected language's locale in the browser's time zone (`locale()`, `timeFmt`, `dayFmt`, `stampFmt`, `dateFmt` in `games.tsx`). |

### Validation this round

- `npm run build` (runs `tsc --noEmit`, then `vite build`): passes. Only the existing >500 kB chunk warning.
- **Interaction test** (Playwright 1.64 Chromium headless outside the repository, built `dist/` on a local server; ESPN, Ethereum RPC and an EIP-6963 wallet mocked; clock fixed at 2026-11-28T14:27Z, UTC, en-US): **22/22 pass**.
  - Home at 390, 4 NBA events with odds at +90/105/120/135 min and one without odds at +8 h: Upcoming and Next up show only the eligible fifth event. With only closed events: "No events open for research", zero cards.
  - All ESPN calls 503 (11 requests), then restored: Home shows "ESPN schedules could not be loaded." and Retry; in FR on Sports, **Recharger les calendriers** made 11 new requests and showed 16 cards, route unchanged. Home's Retry shows the recovered events.
  - FR at 390: day group "samedi 28 novembre", Heure locale "sam. 28 nov., 22:27", Fin des analyses "sam. 28 nov., 19:27"; back in EN "Saturday, November 28".
  - FR, wallet on chain 137: header switch named "Passer sur Ethereum", scrollWidth 320 at 320 (right 304) and 390 at 390 (right 374).
  - Wallet on chain 1 with 2 IMD, token IMD/18, Intake price 0.5 IMD, age box checked: for 1, 5 and 14 events the title matches the count, the paused alert shows, and **Pay 1 IMD and start the Swarm** is disabled. No page errors.
  - Ethereum RPC failing at 1440: both Home cards show the inline error with Retry, zero nested `.note`/`.card` surfaces, and no request body or library version.
- **Design probe** (`taste.mjs`): **16/16 pass** on the final export (51 prose words on the 390 first screen, cards inside cards 0). The 390 screenshot was viewed: logo, FR, Connect, hero with Select events, then Upcoming events.
- **Not performed:** a browser reproduction of the share-card finding. It needs an on-chain request with a failing report hash, and that was not mocked. The fix was checked in source and by typecheck. No real transaction was sent, and paid research stays closed (see Release gate).

### Better Interface review of the changed parts

- **Accessibility:** the narrow switch keeps a full accessible name that contains its visible word. Load failures use `role="alert"` with a real button. The paused checkout notice is `role="alert"`.
- **Layout:** the header fits inside its padding at 320. No new surface nests inside a card.
- **Writing:** errors state the cause, the status of the totals and the action ("Could not load from Ethereum. Totals are unavailable." · Retry). Raw RPC dumps are gone from Home.
- **Typography:** no new sizes (the probe counts 5 per width). Dates follow the chosen language.
- **Colors:** the error text uses the existing `--bad` on navy. The probe's contrast check passes.
- **UI:** a disabled pay button sits under a stated reason. The share card is offered only when its "Verified" claim is true.
- **Not checked:** screen-reader session and forced colours.

## Revision round 3 (2026-11-28): French through the paid flow, admin signature, home grid

Each finding was reproduced before it was changed. Answers are in `.imd-responses.json`.

| Finding | Reproduced | Fix |
|---|---|---|
| [high] French stops at checkout, wallet sheet, swap and report pages | Yes. `checkout.tsx`, `wallet.tsx` and `swap.tsx` had no `useT`, and `pages.tsx` research, report and How text was raw English | Every visible string in those files and in `pages.tsx` (research index, receipts, research view, waiting and overdue notes, follow-up, report, pick cards, parlay, Track Record, My Research, notifications, How It Works, tutorial, responsible gambling, admin gate) now goes through `t()`. Thrown and status messages use `tr()`. The French entries are in the new `web/src/i18n-flow.ts`, merged by `tr()` after `i18n.ts`. |
| [medium] Home rows leave empty columns at 1440 | Yes: `auto-fill` kept empty tracks | `.steps` and `.chart-grid` use `auto-fit` (`styles.css`). Measured at 1440: both rows span 56–1384. |
| [medium] Admin gated only by the reported address | Yes: `Admin()` compared addresses only | A `personal_sign` of a one-time message (address, origin, time, nonce) must verify against `DEVELOPER` (viem `verifyMessage`, then `publicClient.verifyMessage` for ERC-1271). Until then the card stays "Restricted". |
| [low] Landmark names English under FR | Yes | `aria-label={t(...)}` for "How it works", "Selection", "Selection panel", and also "Main", "Sections", the brand link, the sport filter, the swap selects and the close buttons. |

Commands, from the repository root:

- `cd web && npm run typecheck`: **pass**. `npm run build`: **pass**, with the same chunk-size warning (638 kB, 205 kB gzip, mostly viem).
- **Browser checks** (`test/scratch/fr.mjs`: Playwright Chromium against the built `dist/`, Ethereum RPCs forced to HTTP 503, live ESPN passed through Node): **45 passed, 0 failed.**
  - FR, 390 wide, no wallet: the home region is named "Fonctionnement". One of 155 live events added: dock "Sélection", aside "Panneau de sélection". The checkout heading reads "Payer 1 IMD pour 1 événement". The price-check failure is in French ("Le prix du Swarm n'a pas pu être lu : …"). The four steps, gas row, Connect button and terms link are French, with none of the old English left. The wallet sheet and its no-extension note are French.
  - FR with a stub EIP-6963 wallet connected: "J'ai l'âge légal là où je vis…", "Paiement depuis Stub Wallet 0x1111…1111", "Payer 1 IMD et lancer le Swarm".
  - FR: the Swap lede, labels, connect button and disclosure; a research page whose RPC read fails ("Demande 0xabab…abab : lecture impossible sur Ethereum…", "Réessayer"); How It Works (Swarm text, payment terms, refunds, tutorial, responsible gambling) with no English disclosure left; Track Record. Switching back to EN restores English.
  - Admin, 1440: a stub wallet reporting the developer address shows "Restricted" and **Sign in to open accounting**, not the accounting. `personal_sign` is requested once, for a message naming the operator, origin, time and a 32-hex nonce. A signature from another key leaves the page closed with "The signature did not come from the operator key". The accounting was not opened with the real key: no developer key is on this machine.
  - Home, 1440: the steps and the research/performance rows each span 56–1384px.
  - No page errors.
- **Design probe** (`taste.mjs --out test/scratch/taste`, Playwright 1.64 outside the repository): **16/16 pass**. The 390 screenshot shows the logo, FR, Connect, the section nav, "Beyond the Odds.", the slogan, one line and **Select events**. The 1440 full-page shot shows both home rows full width.

Better Interface review of this round's changes:

- **Accessibility:** landmark names follow the language (WCAG 3.1.2); `<html lang>` already switches. The admin sign-in error uses `role="alert"`.
- **Writing:** French copy keeps the English structure: what happened, that nothing was charged, what to do next. Placeholders replace string concatenation, so word order can change.
- **Layout:** `auto-fit` removes the empty tracks; no new overflow (the probe's layout check passes at 320, 390 and 1440).
- **Typography and colours:** no new sizes or colours. **UI:** the new admin button reuses `.btn.primary` with its disabled state.
- Not performed: a screen-reader session in French, native-speaker review, and French text length at 320 inside checkout (390 was checked).

---

## Earlier rounds (historical record)

The sections below describe the previous rounds as they were delivered. References there to the Token Economy page and the visible split describe the earlier interface, which this upgrade replaced.

## Verified contracts (Ethereum Mainnet, chain id 1)

Verified by the previous job with on-chain reads. The checkout re-verifies decimals, symbol and Intake price live before every payment.

| | Address | Notes |
|---|---|---|
| IMD token | `0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7` | `decimals()` 18, `symbol()` IMD |
| IdentityMD Intake v2 | `0xa43e6f75ee006411f79ac1c84120606c2330de82` | Sourcify-verified. `priceOf("job.open@job-1", IMD)` = 0.5 IMD |
| Developer wallet | `0x83027AD9d0D5374335086c539dADD1db983441B0` | receives 0.25 IMD |
| Burn address | `0x000000000000000000000000000000000000dEaD` | receives 0.25 IMD. The token has no `burn()`, and `transfer(address(0))` reverts, so this is the only permanent burn open to a holder |
| KyberSwap router | `0x6131B5fae19EA4f9D964eAc0408E4408b66337b5` | a swap route is refused unless it targets this router |

Nothing was deployed on chain by this job.

## How payment works (internal; customers see 1 IMD plus gas)

1 IMD per analysis of up to 14 events, split three ways:

- 0.50 IMD funds Swarm research through `Intake.request`.
- 0.25 IMD goes to the developer.
- 0.25 IMD is burned.

Safeguards:

- **Release gate: paid research is closed in this export.** `PAID_RESEARCH_OPEN` in `web/src/config.ts` is `false`, so checkout shows "Paid research is paused while we verify report delivery and recovery." and the pay button stays disabled for every selection size, and `run()` refuses to send anything. See "Release gate" below for what must be recorded before it is set to `true`.
- The Intake price is read live, and payment stays closed unless 0.50 IMD covers it. This is a separate prerequisite: passing it does not open payment.
- The approval is for exactly 0.50 IMD, never unlimited.
- **Duplicate key.** A selection is identified by payer plus its sorted event identities (league path, ESPN id, start time). Bookmaker odds and brief wording are not part of the key, so a moved line is still the same analysis (`selectionId` in `orders.ts`).
- **Duplicate check.** It runs locally and against every `Requested` log this payer sent since the Intake's deployment block (26,164,897). On-chain bodies are compared by their parsed events. If any log range cannot be read, checkout refuses to pay rather than risk a second charge. When an on-chain duplicate is found, the developer and burn legs already sent for it are recovered from IMD `Transfer` logs, so they are not sent again.
- **Hashes are not payments.** A saved transaction hash is never treated as proof. Before anything else is sent, `reconcileOrder` re-reads every saved hash (`txState` in `orders.ts`):
  - Confirmed with the expected `Requested` event or IMD `Transfer`: the step is marked paid.
  - Still pending: payment stops until it confirms. Its nonce is saved.
  - Ethereum cannot be read (RPC error, HTTP 5xx, timeout): the hash is kept and payment stops. "Finish the remaining payment" retries the check.
  - Unknown to the chain: the hash is kept and payment stops, unless the nonce it used has already been taken by another confirmed transaction. That is a proven drop or replacement, and only then is the hash cleared. A visitor who cancelled the transaction in their wallet can discard a never-seen hash with an explicit button.
  - Reverted (a mined receipt with status failed, or without the expected effect): the step is cleared, so it can be retried.
- **Each leg names its request.** The developer and burn transfers are `IMD.transfer(to, 0.25 IMD)` with the 32-byte request id appended to the calldata. The token ignores trailing bytes; an `eth_call` of a transfer with the suffix returned `true` on 2026-11-28. Token Economy counts a developer or burn transfer only when its transaction input carries a request id from the same payer, at the checkout amount, after that request. Any other transfer is listed as unattributed and left out of the totals.
- The developer and burn transfers are sent only after the Swarm request is confirmed from its receipt. A failed request therefore costs nothing more.

## Revision round 2 (2026-11-28): six reviewer findings

Each finding was reproduced in source before it was changed. Answers are in `.imd-responses.json`.

| Finding | Cause found | Fix |
|---|---|---|
| Receipt outage cleared the payment hash | `txState` turned RPC errors into "not found" (`.catch(() => null)`), and "not found" cleared the hash | Errors are kept apart from viem's `TransactionReceiptNotFoundError`/`TransactionNotFoundError`. Unreadable and never-seen hashes are kept and block sends. A hash is cleared only on a mined revert, a nonce proven taken by another transaction, or the visitor's explicit discard. |
| Finished WTA matches and UFC fights stayed unsettled | ESPN's `summary` route returns 400/404 for a competition inside a tournament or card | `competitionOf` reads the scoreboard of the scheduled day (and one day either side) and picks the competition by its id. Unreadable stays pending. |
| A selection paid with the first build's body was not recognised | The parser ignored the `(ESPN id L:E:C)` suffix | It now maps league id to path and takes the competition id, giving the same canonical id as the current body. |
| Token Economy counted unrelated transfers | Every payer transfer to the developer or burn address was summed | Only legs whose calldata names a request count. Others are listed under "Unattributed transfers". |
| The share page showed the delivery manifest | `fetchReport` did not follow the manifest's `files` | Once the manifest matches the on-chain hash, each listed file is downloaded and checked against its declared SHA-256; verified Markdown is rendered. IPFS gateways fall back from ipfs.io to Filebase, Pinata and dweb.link. |
| Home's performance panel showed activity counts | Counts were labelled as performance | Activity counts moved to Recent research. Verified performance shows the Track Record's eligible wins, losses and single-pick accuracy, or "No verified results yet". |

Commands, from the repository root:

- `cd web && npm run typecheck`: **pass**. `npm run build` (`tsc --noEmit && vite build`): **pass**. Vite warns the main chunk is 567 kB (180 kB gzip), mostly viem.
- **Source replay** (`test/scratch/replay.ts`, bundled with esbuild, run in Node). The JSON-RPC is mocked with ABI-encoded logs. ESPN, IPFS gateways and api.imd.fun are live, and ipfs.io is forced to 429. **21 passed, 0 failed.**
  - Pending request hash: kept, nonce 7 saved.
  - JSON-RPC errors on both lookups: kept, reported as unverified.
  - HTTP 503 from every RPC: request, developer and burn hashes all kept.
  - Not found with the nonce unused: kept. Not found with the nonce taken: cleared. Not found with no saved nonce: kept.
  - WTA 186822: Won ("Martina Trevisan def. Ayana Akli 6-1, 6-2"). UFC 401935762: John Mitchell Won, Shoaib Yousaf Lost. An unknown fight id stays pending.
  - The legacy body `… — starts 2026-12-05T18:00:00.000Z (ESPN id 2:401:401)` parses to `football/nfl` / `401`. Its selection id equals the current one (`0xa1984e83…`), and `findOnchainDuplicate` returns the earlier request.
  - Separate 10 IMD and 7 IMD transfers: 0 attributed. A request-bound 0.25 + 0.25: counted. An exact 0.25 without the id: unattributed.
  - The live manifest `bafybeiaaw2f…/result.json` came through Filebase after the ipfs.io 429 and matches `0x3369…da11`. `artifacts/report.md` (44,037 bytes) matches SHA-256 `c46e9a75…2380` and is the report text. A wrong on-chain hash stops the manifest from being followed.
  - The Home summary counts an on-time loss (W 0, L 1, 0%) and excludes a late win.
- **Browser replay** (`test/scratch/browser.mjs`: Playwright 1.64 Chromium headless shell against the built `dist/`, RPC mocked, ipfs.io 429). **10 passed, 0 failed.**
  - The share page `#/r/0x8d80…2c/26510890` renders the report (heading "IMD PICKS · UFC Fight Night Riyadh", the "Combined slip" table), not the manifest JSON, with "artifacts/report.md · hash verified · 44,037 bytes". No page errors. No overflow at 1440 or 390; the wide table scrolls inside its own box.
  - Home at 390: Recent research shows "Analyses paid on Ethereum 1 · Reports delivered 1". Verified performance shows "No verified results yet": the only delivered report is Markdown with no structured predictions.
  - Token Economy at 1440: Swarm 0.5, developer 0, burned 0. The 10 and 7 IMD transfers are listed as unattributed.
- **Design probe** (`taste.mjs` on the final export, Playwright 1.64 installed outside the repository): **16/16 checks pass**. The 390 screenshot was inspected: logo, Connect, section nav, "Beyond the Odds.", the slogan, one line and **Select events**.

Better Interface review of this round's changes (`markdown.tsx`, the report card, `HomePerformance`, Unattributed transfers, the checkout messages and discard button):

- **Accessibility:** report tables sit in a focusable, labelled scroll region; headings keep one `h1` per page; checkout outage messages use `role="alert"`; the discard button names the step it discards.
- **Layout:** wide tables scroll inside `.md-table`, and the page does not scroll sideways at 390 or 1440 (measured in the browser replay).
- **Writing:** each blocked state says what happened, that nothing was sent, and what to do next ("Retry the check in a minute").
- **Typography:** only existing scale tokens (`--t-xs`, `--t-m`, `--t-l`); the probe still counts at most six sizes.
- **Colors:** only existing role tokens.
- **UI:** new buttons reuse `.btn.ghost.small` with its hover, focus and disabled states.
- No finding was open after the final build. Not performed: screen reader session, forced colours, measured contrast on the new report card (it uses the same text/card pair the probe measured elsewhere).

Limitations of this round:

- The checkout's click path for the outage case was not replayed in a browser this round. `run()` calls the same `reconcileOrder` and returns before any send when it reports pending or unverified steps. That function is what the replay tests. The earlier round's browser checkout tests are not in this tree.
- **Request-bound legs.** Developer and burn legs paid before this round carry no request id, so Token Economy lists them as unattributed. They are not counted.
- **The one delivered report has no structured predictions.** The live report.md has tables but no JSON block, so the Track Record lists it under "Delivered but not verified" ("no structured predictions"), and Home shows "No verified results yet". Reading probabilities out of free-form Markdown tables would be a guess.

## Revision round 1 (2026-11-28): reviewer findings

Each of the nine high findings and three advisories was reproduced before it was fixed. Answers are in `.imd-responses.json`. Commands run, from the repository root:

- `cd web && npm run typecheck` and `npm run build`: **pass**. Same chunk-size warning as before.
- **Source tests** (`test/scratch/unit/t.ts`, bundled with esbuild, chain and fetch mocked, no funds): **24 passed, 0 failed.**
  - The same NFL event priced at +110/-130 and at +120/-140 gives one selection id. A body already on-chain with the old line is found as a duplicate.
  - The JSON envelope body parses to 1 event, and the old plain-text body still parses.
  - When `getLogs` fails, `scanAnalyses`, `analysisById` and the duplicate check all reject instead of returning `[]`.
  - The scan starts at block 26,164,897 and covers block 26,874,000 and the head with no gaps.
  - A report.md that verifies does not verify a sibling report.json. A hashed report.json verifies, a mismatching hash does not, and a JSON block inside the hashed report.md does.
  - A `match handicap -20.5` pick goes to manual settlement; moneyline and match-winner picks settle.
  - A saved request hash with no receipt stays pending. A dropped one is cleared. A reverted request or developer transfer is cleared.
- **Browser tests** (`test/scratch/e2e/run.mjs`, Playwright Chromium against the built `dist/`): **35 passed, 0 failed.** Schedules are live ESPN bytes passed through a Node-side route, because ESPN's edge returns 403 to this headless browser's fingerprint. The JSON-RPC is mocked with ABI-encoded `Requested`/`Completed` logs and SHA-256-hashed reports; the wallet is an EIP-6963 test provider.
  - **320, 390, 768 and 1099 px:**
    - The dock appears on Sports and opens checkout.
    - My Picks shows the selection panel with "Research 1 event for 1 IMD" and Save, and saving "Weekend" works.
    - There is no horizontal overflow.
  - **Header:** no overflow at 1100, 1200, 1280, 1366, 1439 and 1440 px with Connect. Connected, there is no overflow at 1200, 1440 and 1600 px; at 1440 px the account control ends at x=1416.
  - **Share page at 320, 390 and 1440 px:** the page width equals the viewport. The badge shows the full "Guiomar Maristany Zuleta De Reales · match winner". The heading reads "Analysis of 1 event" and lists 1 event.
  - **Track Record**, with three cases:
    - A correctly hashed but late WTA pick (recorded 03:00, start 01:00) is listed as "recorded after start, not counted".
    - An on-time losing NFL pick is counted. Result: Wins 0, Losses 1, accuracy 0.0%, ROI -1.00 u, Ineligible 1.
    - A forged sibling report.json is listed under "Delivered but not verified" and left out of every number.
  - **Failing `eth_getLogs`:** Home, Swarm Research, Track Record and Token Economy show "could not be read… unknown, not zero" with Retry, and no zero totals.
  - **Focus:** checkout moves focus into its dialog. The wallet sheet traps Tab and Shift+Tab over 11 presses. Escape closes only the top sheet and returns focus to "Connect a wallet to pay".
  - **Checkout resume:** `Intake.request` returns a hash with every receipt null. After a reload, "Finish the remaining payment" sends **no** transaction, the Swarm stage is not marked done, and the pending message is shown.
- **Design probe** (`taste.mjs`, rerun on the final export): **16/16 checks pass**. The 390 first screen was inspected. It shows the logo, Connect, section nav, "Beyond the Odds.", the slogan, one line and **Select events**.

## Validation from the previous round (worker side, 2026-11-28)

Commands, from the repository root unless noted:

- `cd web && npm run build` (`tsc --noEmit && vite build`): **passes**, no type errors. Vite warns the main JS chunk is 545 kB (173 kB gzip), mostly viem.
- **Unit tests**: `test/scratch/unit.ts`, bundled with esbuild and run in Node against live ESPN. **15 passed, 0 failed.**
  - American odds to implied probability.
  - Two-way and three-way no-vig probabilities each sum to 1, and an incomplete line gives none.
  - Independent parlay legs multiply.
  - A same-event correlation raises the joint probability (0.60 × 0.70 legs give 0.5115 instead of 0.42), and the result is deterministic.
  - ESPN parsing gave UFC 22 events, NHL 21 (13 with moneylines), NFL 11 (11), NBA 22 (4) and Premier League 9 (9).
  - Records are parsed.
  - A 14-event job body is 2,559 bytes, under the 16 KiB Intake limit, and is order-independent.
  - Events parse back from the body with ESPN ids, and the previous job's body format still parses.
- **Design probe**: `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` passes **16/16 checks**: render, layout (no horizontal scroll at 320, 390 or 1440), targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion and share.
  - 390: four sizes in use plus one one-off.
  - 2 families and 2 weights.
  - 45 words of prose on the 390 first screen.
  - I looked at the 390 screenshot: header with logo and Connect, section nav, then "Beyond the Odds.", the secondary slogan, one plain line and the **Select events** button, all on the first screen.
- **Browser checks** (Playwright Chromium headless shell, `test/scratch/dbg.mjs`): the Sports page at 390 renders the sport chips, date filter, search, hint and footer. Screenshot inspected.

### Not performed / limitations

- **Browser network (previous round; superseded by the revision tests above).** The headless Chromium's own outbound HTTPS failed ("Failed to fetch") even though curl and Node reach ESPN, which serves `access-control-allow-origin: *`. Routing through Playwright did not fix it. So the scripted browser walk-through could not get past the schedule load:
  - Not exercised in a browser: adding events, the 14 cap, search/date filtering, My Picks, checkout opening from the dock, Escape to close, and the connect sheet.
  - Covered instead: the same logic in the Node unit tests, plus source review.
  - The probe's screenshots therefore show the "schedules could not be loaded" state, not live event cards.
- **Fonts in the test browser.** The machine has no system fonts. The first probe run painted no text and crashed on the Sports page. Adding DejaVu under `/tmp` for testing fixed both; this is not a site defect (the site bundles Inter and Space Grotesk).
- **No real-money transactions** were sent: there was no funded wallet and no browser extension. Payments, burns, swaps and Swarm execution rely on the previous job's `eth_call` simulations and the unchanged checkout code.
- **Delivered analyses (updated in revision round 2).** The Swarm has since delivered at least one report, a manifest pointing to report.md (see above). The previous round tested the report view only on synthetic inputs.
- **Agent count** is set by the Swarm and its budget, not by this site. It is shown only when the report states it. "200+ agents" cannot be promised by a 0.50 IMD job and is not claimed.
- **Refunds.** A Swarm request that reverts charges nothing more. Once a job is open the Intake has already forwarded 0.50 IMD, and burned IMD cannot return. Automatic refunds would need an escrow contract the requester deploys; none exists.
- **Bookmaker odds** are what ESPN publishes, usually one DraftKings line. **Settlement** is automatic for winner/moneyline picks only; other markets are marked for manual settlement.
- **Wallets.** WalletConnect and Coinbase Smart Wallet are not wired, as in the previous build. Phones use "Open in MetaMask / Coinbase Wallet".
- **Archive scans** start at the Intake's deployment block, 26,164,897. It was found by bisecting `eth_getCode` on an archive RPC: there is no code at 26,164,896. Scans read about 39 ranges of 9,000 blocks. publicnode refuses ranges older than about 50,000 blocks, so the RPC list falls back to tenderly's and mevblocker's public endpoints, which serve older logs with CORS (checked 2026-11-28). If every endpoint fails a range, the page says so and offers Retry.
- **Reports with a separate report.json.** The on-chain hash covers one file. Predictions count as verified only when they are that file, or a fenced JSON block inside it. A report.json beside a hashed report.md is shown as unverified and is left out of the Track Record.
- **UFC photo.** No mixed-martial-arts photo was available among the sourced images, so the UFC tile uses a combat-conditioning training photo.

### Better Interface review (six domains)

Scope: all nine pages, the selection panel, checkout, the connect sheet and swap, in `web/src`. Rendered evidence comes from the probe at 320/390/1440 for Home, and a 390 screenshot of Sports.

- **Accessibility, checked.**
  - Covered: skip link; `main` gets focus on route change (`main.tsx` useHash); one `h1` per page; `aria-pressed` on event cards and chips; `role="status"` on the selection hint and loading lines; `role="alert"` on payment errors; dialogs with `aria-modal`, Escape and a labelled heading; native `select`/`input` with labels.
  - Reduced motion stops the hero drift, shimmer and pulse (`styles.css` media query); the probe confirms none keep running.
  - Not performed: screen reader session, forced colors.
- **Layout, checked.** Mobile first; the selection panel becomes a sticky sidebar from 1100px. On smaller screens a fixed dock ("n selected · Research for 1 IMD") keeps the main action reachable, with footer padding so it never covers text (probe: no floating control over text).
- **Writing, checked.**
  - Verb-first buttons: "Select events", "Research 3 events for 1 IMD", "Copy share link", "Connect wallet".
  - Errors say what failed and what happens next.
  - Finding (MEDIUM, `web/src/main.tsx` Home section): an empty schedule showed "All 0 events" with no explanation. Fixed: a status note and a "Browse sports" link. Rebuilt.
- **Typography, checked.**
  - Six-step scale, 13/15/17/22/28/40, with 40 becoming 56 from 900px. The probe found at most 5 per width.
  - Space Grotesk 600 for display, Inter 400/600 for text, tabular figures for numbers, `text-wrap: balance` on headings and `pretty` on paragraphs.
- **Colors, checked.**
  - Brief palette as role tokens (`--bg`, `--card`, `--mint`, `--text`, `--muted`).
  - The probe measured every solid text pair at 4.5:1 or more.
  - Not measured: 22 text boxes over the photos and gradients. The hero and tiles use a dark scrim under the text.
- **UI, checked.**
  - Buttons have rest, hover (gated by `hover: hover`), active, focus-visible and disabled states.
  - No `transition: all`; no border plus shadow on one surface; no cards in cards (probe).
  - Charts use the stated empty states.

Completion: complete for the stated scope, except for the browser interaction walk-through listed above.

Photos: Unsplash, under the Unsplash License. Schedules, records, logos and odds: ESPN's public site API, which remains its owners' property.


## Revision (2026-11-28): reviewer findings on the payment engine

What changed:
- `contracts/src/ImdPicksEscrow.sol`: `retry` removed. One order is one Swarm job and one charge of exactly 1 IMD. Failure or timeout refunds 0.5 IMD.
- `web/src/engine/sdk.ts`: `windowed` bounded log reads; `ordersByPayer` keeps progress per payer; `requestBlockOf` is used by checkout; `orderOfRequest`.
- `web/server/indexer.ts`: digest normalisation (bare SHA-256), `index.json` per archived request, `/reports/<requestId>[/<artifact>]`, `/accounting` 403, `--accounting` CLI.
- `web/src/swarm.ts`, `web/src/pages.tsx`, `web/src/escrow.tsx`: archive fallback (`VITE_IMD_ARCHIVE_URL`) with hash checks, an automatic download retry each minute, failure page from the linked order, rerun UI removed. New strings are translated in `web/src/i18n-ui/v9.ts`.

Build variables after an authorized deployment: `VITE_IMD_ESCROW=<address> VITE_IMD_ESCROW_BLOCK=<deployment block> [VITE_IMD_ARCHIVE_URL=https://<indexer host>] npm run build` (from `web/`). None is set in this export, which keeps the existing checkout.

Commands run on the final source and their results:
- `cd contracts && FORK_URL=<mainnet RPC> ./test.sh` (solc 0.8.28): **42/42 pass** (37 unit and fuzz at 1,000 runs, 1 invariant suite with 4 invariants, 4 fork). Output: `docs/validation/contracts-test-results.txt`.
- The reviewer's proof `Proof_10ae7931f627.t.sol`, copied to test/scratch with forge-std remapped: FAIL on the previous tree (`1500000000000000000 != 1000000000000000000`), PASS now.
- `cd web && node --test server/indexer.test.mjs`: **8/8 pass**.
- `npx tsc --noEmit` and `npx tsc --noEmit -p server/tsconfig.json`: no errors. `node scripts/i18n-check.mjs`: PASS, 607 strings in 9 languages.
- `npm run build`: OK. `dist/` was rebuilt after the last source change.
- Not run this round: the taste probe and browser rendering. Playwright installed, but Chromium could not start on this machine (`libglib-2.0.so.0` missing), so no screenshot or rendered observation is claimed. Layout and CSS are unchanged from the accepted round; only status text and buttons in the escrow views changed.

## V19.4 revision (10 review findings)

| Command | Result |
|---|---|
| `cd web && npm run build` (tsc --noEmit + vite build) | pass. dist/index.html → `./assets/index-qTIGQaE2.js`, `./assets/index-B_nyfFeM.css`, one entry JS and one CSS, no stale copies |
| `cd web && node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/*.test.mjs server/indexer.test.mjs` | 284 tests: 283 pass, 0 fail, 1 skipped (the same skip as before) |
| `cd web && node --test tests/v17.test.mjs tests/v171-revision.test.mjs` | 10 pass |
| `cd web && node --test --experimental-strip-types worker/test/*.test.mjs` | 35 pass (Worker untouched) |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` (Playwright 1.60 with the cached Chromium headless shell) | all 16 checks pass (render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion, share) |
| Chromium on the built dist, `/#/recovered/2ca87b37…`, scroll 0 | 320×700: Download PDF y=144–180, BEST PICK #1 y=373–397, selection y=401–480. 390×844: selection y=401–453. No horizontal overflow, no console errors. Download PDF gives a 25-page, 6.9 MB `%PDF-1.4` file |

`web/tests/v194-revision.test.mjs` has one test per finding: mobile order, PDF heading ink, 14-event prompt cap (EN/HI, follow-up, repeat order), outcome-only reasons, tall-row PDF pagination, structured coverage, historical primary price, Forecast only, DNB/quarter-line grading and the analysed-market count. The answers are in `.imd-responses.json`.

Payment, wallet, checkout, pricing and Worker files are byte-identical to V19.2 (`tests/frozen-v192.json`). `web/src/swarm.ts` is now pinned up to its result grader (`#transport`), and only the grader changed: draw no bet and quarter lines.

Limitations:
- Quarter lines settle as Manual, not half-won or half-lost: the Settlement format has no half states.
- 14 events with 84-character names, all in one long-named league, plus a follow-up of 200+ characters can still exceed 6,999. Checkout keeps the cap and asks the customer to remove an event.
- This job does not publish. The publisher pins the committed dist/ to the existing preview name after the job, so the hosted preview was not opened from here. Real payment testing is out of scope.
