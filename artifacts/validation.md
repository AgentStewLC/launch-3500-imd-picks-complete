# V17.1 validation (2026-12-02): review fixes for V17

**Scope.**
- The rebuilt export, the How It Works payment terms, the failed-job Delivery problem row, the recovered report title and translations for the V17 strings.
- Everything else is unchanged.

**Better Interface review (changed surfaces).**
- **Accessibility: checked from source and in Chromium.**
  - The failure note keeps `role="alert"` and the recovered status keeps `role="status"`.
  - The Hindi page sets `lang` through the language selector.
  - Unperformed: screen-reader session.
- **Layout: checked in Chromium.** 0 px overflow at 390 and 1440 on `#/recovered/2ca87b37…`. The long job id and the reason wrap (`.wrap`).
- **Writing: fixed.**
  - `web/src/pages.tsx:391`: the copy promised a free re-open that the site cannot perform. It now names the real path: contact IdentityMD with the full job id and the transaction hash.
  - `web/src/pages.tsx:1361`: the internal payment split was shown publicly. It is removed.
  - `web/src/recoveredpage.tsx:46`: the fallback title said "NHL games" for every recovered job. It now uses the events' leagues.
- **Typography: unchanged.** The probe found no type-size, face or tracking failures.
- **Colors: unchanged.** The probe's contrast check passes.
- **UI: unchanged components.** Existing `.note`, `dl.facts`, `.btn` and `.row-actions` are reused.
- **Multilingual:** the 23 V17 strings had no entries in any language (`i18n-check --list`: 22 per language before the fix). `web/src/i18n-ui/v29.ts` now provides them, and the check passes with 949 × 10.

**Design probe:** 16/16 pass at 320/390/1440 (Playwright Chromium, run outside the repository).

**Commands and results:** see README "V17.1".

# V16.8 validation (2026-12-01): MLB from the MLB Stats API

**Scope and assumptions.** MLB only, on the existing Sports view: the Baseball tab, MLB game cards, the MLB Compare panel and the MLB schedule loader. The other sports, navigation, predictions, reports/PDFs, checkout, contracts, treasury, the Worker and settlement are out of scope and unchanged. The export is `dist/`, built from `web/` with `base: "./"`.

**Coverage (Better Interface, changed surfaces only).**
- **Accessibility: Checked from source.**
  - Native `<details>`/`<summary>` for scores and native buttons for Retry.
  - Loading uses `role="status"`, failures use `role="alert"`, and the board is a named `role="region"`.
  - View-only cards use the existing disabled button and explain why in text, not only by dimming.
  - Unperformed: keyboard walk-through, focus visibility and screen-reader session (no working browser on this machine).
- **Layout: Checked from source.** The board sits under the existing deadline line and only on the Baseball tab. The scores are collapsed by default so the cards stay near the top. Stats reuse the two-column `.center-grid`. Unperformed: rendered 320/390/1440 inspection.
- **Writing: Checked.**
  - Labels say what happens: "View only", "Research opens when ESPN lists this game", "Not announced yet".
  - Errors offer Retry.
  - The MLBAM credit states the usage limit plainly.
  - 32 new strings are in all 10 languages (i18n check PASS).
- **Typography: Checked from source.** No new sizes or weights (`.fine`, `.strong`, `.num`, `.center-h` only). The type scale stays at its existing sizes.
- **Colors: Checked from source.** No new colours. Unperformed: rendered contrast measurement.
- **UI: Checked from source.** No new surfaces, icons or motion. Existing component states are reused (disabled card, `.note`, `.center`).

**Findings and fixes.**
1. HIGH, `web/src/games.tsx` (`loadLeague` for MLB) and the tab rule `tabs = … counts[x] > 0`.
   - Behaviour: off-season, the MLB read covered only the next 7 days, so the Baseball tab vanished.
   - Fix: `loadMlb` (Stats API) lists the next scheduled MLB week, and the tab also shows when MLB lists view-only games.
   - Recheck: live run gives 111 games; `tests/v168-mlb.test.mjs` passes.
2. MEDIUM, `web/src/mlb.ts` `teamStats`.
   - Behaviour: the not-yet-started 2027 season answered 404 and the stats failed (found by the live check).
   - Fix: fall back to the previous season. Spring Training and exhibition games use the previous season directly, so no 404 is requested.
   - Recheck: live 2026 stats load.
3. LOW, `web/src/coverage.ts:51`. The baseball coverage note described the old empty off-season; it is updated.

**Verification.** Commands and results are in README.md "V16.8" and `docs/validation/v16.8/`:
- typecheck exit 0;
- i18n PASS;
- 198 web tests: 197 pass, 1 skipped;
- 35 Worker tests pass;
- build OK;
- live API check.

The design probe (`taste.mjs`) did **not** run: Chromium is missing system libraries such as `libglib-2.0.so.0` and `libnss3.so`, and this machine has no root access. There are no screenshots.

**Completion: Incomplete for the stated scope** (browser-rendered checks unperformed). The MLB data, loader, selection safety and rendering are verified by live API calls, unit tests and server-rendered markup.

---

# Validation record: V16.6 (2026-12-01, this round)

Commands, outputs and evidence: README "V16.6" and `docs/validation/v16.6/` (copies in `artifacts/v16.6/`). Report: `docs/V16_6_SWARM_INTEGRATION.md`.

- Mainnet (read-only):
  - IMD token, Checkout runtime hash, Intake price and `payTo`: PASS.
  - 8 of 8 purchases: IMD only, exact tier, 0.5 IMD to the treasury, no duplicate.
  - 7 jobs delivered and 1 refused by the Swarm.
  - Fren Pet address: no code on chain 1.
- Exact job admission: `api.imd.fun/requests/check` HTTP 200, no blockers. Through the deployed Worker: 405 plus no CORS
  for the preview, which is the root cause. The current Worker source answers 200 with CORS for both origins.
- Typecheck exit 0; i18n PASS; unit 154/154 (2 skipped); Worker 35/35; build OK.
- Not performed:
  - browser rendering and the design probe (no Chromium: disk full);
  - a new paid Mainnet transaction (forbidden during testing, and the Worker is not yet redeployed);
  - the Worker redeploy itself (requester's Cloudflare account).

## Better Interface review (six domains) of this round's changes, without a browser

Coverage: the only interface change is the text of two new fail-closed states. The rest of the interface is unchanged
from V16.5.
- **Accessibility:** both states render inside existing `role="alert"` notes, so screen readers announce them
  (`web/src/atomic.tsx:199` for capacity, `web/src/atomic.tsx:211` for admission). No new controls, focus order or motion.
- **Writing:** each message says what happened, who must act and that nothing was charged. The reason code stays in
  brackets for support (`web/src/atomic.tsx:87`, `web/src/orders.ts:302`).
  - Finding: the first draft said only "unreachable", which was untrue (the Worker is online). Fixed by the opaque probe
    (`web/src/capacity.ts:57`).
  - Remaining limitation: "(CORS)" is technical. It is kept because the operator needs it, and the customer sentence
    around it is plain.
- **Layout, typography, colours:** unchanged. The states reuse `.note.err` and `.fine`, with no new tokens, sizes or
  colours.
- **UI states:** the gate stays fail-closed in all cases (unit tests in `web/tests/v166.test.mjs`).
- Translations: present in all 10 non-English languages (i18n check PASS). They were written by the worker and have not
  been reviewed by native speakers.
- Rendered checks (contrast measurement, screenshots, overflow at 320/390/1440): **not performed this round**. The V16.5
  probe passed 16/16 on the same layout.

# Validation record: V16.5 (2026-12-01, this round)

Commands and results: README "V16.5" and `docs/validation/FINAL_REPORT.md`, with raw files in `docs/validation/v16.5/`.
Identical copies are in `artifacts/FINAL_REPORT.md` and `artifacts/v16.5/`.
- **Build and checks:** build OK; site and Worker typechecks clean; i18n PASS; unit tests 173/174 (1 skipped); Worker
  35/35.
- **Design probe** (Playwright with temporary headless Chromium outside the repo): 16/16 pass at 320/390/1440. The 390
  screenshot shows brand, Connect, nav, "Get Swarm sports forecasts", the one-line description and "Select events" on the
  first screen.
- **Browser interaction:** routes, h1 and overflow checked at 390 and 1440, 0 px overflow. Live feeds were not reachable
  from the sandboxed browser.
- **Payment readiness:** chain 8/8 PASS; runtime 2/2 PASS; Worker 1/6 PASS (outdated deployment, owner must redeploy).
- **Better Interface:** six domains reviewed for the changed parts (README V16.5). Findings are at `web/src/orders.ts:296`
  and `web/src/capacity.ts:30`, both fixed.
- **Not performed:** screen reader, Lighthouse, real wallet, real payment, live Swarm job.

# Validation record: V16.2 (2026-11-30, this round)

Commands and results: `artifacts/v16.2/test-results.txt`. Build exit 0, typecheck clean, unit 53/54 pass (1 skipped),
Worker 32/32, design probe (`node .imd/reads/skills/design-critic/scripts/taste.mjs`, Playwright with a temporary
headless Chromium outside the repository) 17/17 checks pass at 320/390/1440: render, layout (no horizontal scroll),
targets (3 under 44 px), contrast (66 boxes over images not measured), casing, tracking, eyebrows, type sizes (4 in use),
faces, glyphs, slogans, repetition, copy budget (21 prose words on the 390 first screen), chrome, motion (reduced motion
stops all), share metadata. The 390 screenshot shows the brand, Connect, navigation, the hero line and "Select events".

Browser interaction (`artifacts/v16.2/browser-log.json`, real headless Chromium against the built `dist/`): home tiles link
to exact categories; `#/sports/Snooker` opens the 20-row coverage panel focused on Snooker; `#/sports/Tennis` selects the
Tennis filter; 0 px overflow; no page errors; the obsolete seven-sport sentence and the public "Recent research" list are
gone. The bell renders only with a connected wallet, which the capture did not have (not observed rendered).

Better Interface review of the changed parts (six domains):
- Accessibility: bell has an accessible name with the unread count and `aria-expanded`; the wizard is a labelled figure
  with the SVG `aria-hidden`; coverage states are text, not colour only; reduced motion honoured (`styles.css` V16.2 block).
- Layout: coverage grid collapses to one column at 320–390 (screenshot `sports-snooker-390.png`); long notes wrap
  (`overflow-wrap: anywhere`, fix applied after review of `coveragepanel.tsx`).
- Writing: states say what happened ("Feed answered: no events in the next 14 days" vs "Feed failed"); payment guard says
  nothing was charged.
- Typography: no new sizes beyond the existing scale; 13 px pills reuse the `.fine` size.
- Colours: state pill colours are light tints on the dark card; not measured by the probe (inside `details` closed on Home).
- UI: one disclosure for 20 rows keeps the event list first on Sports.
Not performed: screen-reader run, Lighthouse, real wallet connection, notification permission prompt, any payment.
Limitations: listed in README V16.2 "Not done this round".

# Validation record: V15.1 revision — report screenshots and PDF evidence (2026-11-29, this round)

Reviewer finding 9c321b14 reproduced: `artifacts/v15.1/` was not in the tree, so the screenshots the previous answer
named were never delivered. They have now been captured again and committed. Every image below is a real headless
Chromium capture (Playwright 1.x, `chromium_headless_shell-1255`, run from `test/scratch/cap/`, not submitted) of
the committed production export `dist/`, served by a local static server. The real report loads live from Ethereum
Mainnet and IPFS. None of them is a mockup.
Sandbox setup used for the captures (outside the repository): browser libraries unpacked locally, plus a local
fontconfig with DejaVu fonts. Without fontconfig, Skia drew no text at all. The site's own Inter and Space Grotesk
woff2 files ship in `dist/assets/` and are the fonts shown in the captures.

## Screenshots: `artifacts/v15.1/screenshots/`

| File | What it shows |
|---|---|
| `real-report-320-first-screen.png` | Real report `#/r/0x6e8a732a…939734ade/26522806` at 320×844: title "IMD PICKS · Four NHL games", verdict tally, Download PDF / Copy share link / Expand all, match chips, card 1 |
| `real-report-390-first-screen.png` | The same report at 390×844: Vancouver Canucks @ Boston Bruins card, primary prediction Boston Bruins · Moneyline 74.7%, bar with range 65.4%–82.7%, confidence medium, DraftKings 1.336 (−298), implied 74.9%, value −0.2%, verdict "No wager" |
| `real-report-390-boston-card.png` | The whole Boston card at 390: crests (initials, see limitations), prediction, price, verdict, short explanation, 8 closed panels |
| `real-report-390-bookmaker-comparison.png` | The Boston card's "Bookmaker comparison (110)" panel after one click: game markets table (moneyline, total 6.5, puck line, DraftKings) and the closed "Player markets (104)" sub-panel |
| `real-report-1440-first-screen.png` | The real report at 1440×900: all 4 chips with probabilities and verdict dots, cards 1 and 2 side by side |
| `real-report-1440-full.jpg` | The full real report page at 1440 (every panel closed by default), down to the verification/downloads card and footer |
| `case-french-390.png` | The real report with the French UI at 390: labels in French ("Télécharger le PDF", "Pas de pari", "Vainqueur", "Fourchette"); the report text stays as delivered and is marked untranslated |
| `real-report-pdf-page-1.jpg` | Page 1 of the downloaded real-report PDF, extracted byte-for-byte from the PDF's first JPEG page: cover band, tally, overview table, match 1 |
| `fixture-14-events-390-first-screen.png` | **TEST FIXTURE** `web/tests/fixtures/report-14.fixture.md` (invented data, labelled on screen) in the production `ReportDashboard` at 390: 14 events across 8 sports, tally 3/4/7, chips, card 1 |
| `fixture-14-events-390-full.jpg` | **TEST FIXTURE**: the full 14-card page at 390 |
| `fixture-14-events-1440-first-screen.png` | **TEST FIXTURE** at 1440: chips for 14 matches, two-column cards with sport colours |
| `fixture-14-events-pdf-page-1.jpg` | **TEST FIXTURE**: page 1 of its generated 14-page PDF |

The fixture runs in a scratch harness (`test/scratch/harness/`, not submitted). The harness renders the production
`ReportDashboard`, `parseMarkdown`, `downloadReportPdf` and `styles.css`. The CSS file it emits has the same content
hash as the export's (`index-BToNCCzS.css`).

## PDF: `artifacts/v15.1/IMD-PICKS-report-6e8a732a.pdf`

This is the file the **Download PDF** button saved for the real report: `%PDF-1.4`, 13 A4 pages, 4,170,462 bytes.
The 14-event fixture PDF (`IMD-PICKS-report-14-event-TEST-FIXTURE.pdf`, 14 pages, 2,766,035 bytes) was generated the
same way. It is **not committed**: with it, the evidence would exceed the 8 MiB submission budget. Its page 1 is
committed as an image instead.

## Interaction results (`artifacts/v15.1/real-browser-log.txt`, `fixture-browser-log.txt`)

| Check | Real report (live chain + IPFS) | 14-event fixture |
|---|---|---|
| Cards rendered | 4 at 320, 390, 1440 | 14 at 320, 390, 1440 (14 chips) |
| Panels closed by default | 36 | 107 |
| Raw Markdown in cards (`#`, `**`, `|---`) | none | none |
| Horizontal overflow | 0px at 320 / 390 / 1440 | 0px at 320 / 390 / 1440 |
| Chip navigation | chip 3 gets `aria-current`, card 3 scrolls to 290px from the top | chip 14 gets `aria-current`, card 14 scrolls to 439px, focus on `#ev-14` |
| Expand all / Collapse all | — | Expand all opens every top-level panel (the 14 nested "Full section as delivered" sub-panels stay closed on purpose); Collapse all leaves 0 open |
| Panel click | "Bookmaker comparison" opens | — |
| Download PDF | `IMD-PICKS-report-6e8a732a.pdf` saved, 13 pages | `…-TEST-FIXTURE.pdf` saved, 14 pages |
| Page errors | none | none |
| Console errors | only ESPN CORS refusals from `localhost` (scoreboards and NHL summaries) | none |

## Defect found in the captures and fixed

- `web/src/reportdash.tsx:242` (the foreign-language note): the French UI said "Le Swarm a rédigé ce rapport **en en**".
  The raw language code was being inserted. A new `langName` helper (`web/src/reportdash.tsx:67`) uses
  `Intl.DisplayNames` in the reader's locale, falling back to the native label. After a rebuild the browser shows
  "…rédigé ce rapport en anglais…" (`case-french-390.png`, `real-browser-log.txt`).

- `web/src/styles.css:448,503,511,526` (class collision, introduced in the previous V15.1 revision): the report's
  primary-prediction block used the class `.primary`. Its rules (`.primary{display:grid;…}` and the later
  `.primary{padding:0;background:none;border:0;border-radius:0}`) also matched every `.btn.primary` button on the site.
  Measured in Chromium at 390: "Select events" and "Connect" had `padding-left/right: 0px` (their box width equalled
  the text width), and they had square corners. The block is now `.rprimary` (`web/src/reportdash.tsx:131`, styles.css,
  DESIGN.md). After the rebuild both buttons measure 16px padding on each side (133px and 95px wide), and all the
  captures above were re-taken on that build.

## Commands after the last source change

| Check | Command | Result |
|---|---|---|
| Production build + typecheck | `cd web && npm run build` | ok: `tsc --noEmit` clean; Vite wrote `dist/` (`index-Ccx3lrle.js`, `index-BToNCCzS.css`; the existing >500 kB chunk warning) |
| Typecheck | `cd web && npx tsc --noEmit` | clean |
| Report tests | `node --test tests/reportdoc.test.mjs tests/revision-v15-1.test.mjs` | 12/12 pass |
| Whole suite | `node --test worker/test/*.test.mjs tests/*.test.mjs server/indexer.test.mjs` | 120 tests: 118 pass, 1 fail, 1 skipped. The failure ("contract source copies are identical", `web/tests/checkout.test.mjs:38`) reads `../src/ImdPicksCheckout.sol`, and that file does not exist at the repository root. This predates the round; contracts were not touched |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | **16/16 passed** at 320/390/1440 (`artifacts/v15.1/taste-final.json`) |

Better Interface (this revision): Writing — the language note now names a language, not a code. UI/Layout — primary
buttons have their padding and radius back (class collision above). Accessibility,
layout, typography, colours and UI are unchanged from the review below, and the captures re-confirm 0px overflow and
the closed-by-default panels.

Limitations: ESPN refuses cross-origin requests from `localhost`, so team crests show as initials and ESPN-based
settlement was not exercised. On the published preview origin the logos load as they do on the event pages. Firefox,
Safari and real phones were not tested. Contrast was not measured with a tool beyond the probe. At 320 the
narrow team-name column breaks "Vancouver" mid-word (`real-report-320-first-screen.png`; `overflow-wrap:anywhere`),
which is cosmetic and left as is. No payment, contract or Swarm job was run.

# Validation record: V15.1 premium report design fix (2026-11-29, this round)

| Check | Command | Result |
|---|---|---|
| Production build | `cd web && npm run build` | ok: `tsc --noEmit` clean, Vite wrote `dist/` (existing >500 kB chunk warning) |
| Typecheck | `npx tsc --noEmit` | clean |
| Report reader tests | `node --test tests/reportdoc.test.mjs` | 6/6 pass: real report hash, 4 events with exact primary/verdict/price, extracted text exists verbatim in the source, 14-event fixture with all verdict kinds, JSON-only reports, odds conversion |
| Whole suite | `node --test worker/test/*.test.mjs tests/*.test.mjs server/indexer.test.mjs` | 114 tests: 112 pass, 1 fail, 1 skipped. The failure ("contract source copies are identical") opens `../src/ImdPicksCheckout.sol` relative to `web/` and fails identically on the unchanged source |
| Translations | `node scripts/i18n-check.mjs` | every new string has 9 languages; the check still lists pre-existing V14 checkout strings (pages.tsx:978, 1008, 1042 …) that were already untranslated |
| Browser, real report | Chromium (Playwright, libraries unpacked outside the repo) on the production `dist/` at `#/r/0x6e8a…4ade/26522806`, live Ethereum + IPFS + api.imd.fun | renders 4 match cards from the verified Markdown-only report at 320, 390, 1440; 29 panels closed by default; no Markdown syntax in cards; horizontal overflow 0px at all widths (was 614px at 390 before the `min-width:0` fix); chip 3 scrolls card 3 into view and sets `aria-current`; Expand all / Collapse all work; PDF printed (37 A4 pages) |
| Browser, 14-event fixture | same component through a scratch harness | 14 cards, 93 closed panels, overflow 0px at 320/390/1440, navigation, expand/collapse and PDF (38 pages) work |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 16/16 checks passed (home page at 320/390/1440). The 390 screenshot (JPEG copy committed as `artifacts/v15.1/screenshots/home-390-taste.jpg`, re-taken on the final export) shows the brand, "Beyond the Odds.", the one-line description and **Select events** |

Limitations: ESPN requests were refused by CORS through this sandbox's proxy, so crests rendered as initials in the
screenshots (the code requests ESPN logos the same way the event pages already do); ESPN-based settlement on the
report page was not exercised here. The PDF is produced through the browser print dialog (Save as PDF), not a
generated file; Safari/Firefox print output was not checked. Contrast of new sport colours on the card background
was not measured by tool beyond the probe's home-page check. No payment, contract or Swarm job was run.

## Better Interface review (six domains) of the visual report

Coverage: contents, `better-interface` workflow, core principles of all six domains applied while building; rendered
checks done in Chromium as listed above.

| Domain | Finding (file:line) | Fix / status |
|---|---|---|
| Layout | Grid children grew to the chip row, 614px overflow at 390 — web/src/styles.css (rdash grid) | `min-width:0` on report grid children; measured 0px |
| Layout | Long team names squeezed the `vs` row at 320 — web/src/reportdash.tsx:136 | smaller crests and `--t-s` names under 420px, names wrap |
| Accessibility | Probability bars are visual only — web/src/reportdash.tsx:Bar | `role="img"` with an `aria-label` giving probability and range |
| Accessibility | Navigation state — web/src/reportdash.tsx:ReportDashboard nav | real buttons, 44px targets, `aria-current`, card focus after jump, reduced-motion scrolling |
| Writing | "No pick" read as "no prediction" — web/src/reportdash.tsx:VERDICT | verdict label plus one plain sentence; forecast always shown beside it |
| Typography | No new sizes; only the existing six-step scale; tabular numerals for all numbers | — |
| Colors | One colour per sport, verdict colours separate from sport colours; value sign uses mint/red plus a +/− sign, never colour alone | — |
| UI | Raw Markdown or JSON never shown by default; the full section and original text sit in closed panels; empty states say "not stated" | — |

# Validation record: V11 revision (2026-11-29, this round)

| Check | Command (from `web/` unless noted) | Result |
|---|---|---|
| Production build | `npm run build` | ok. `tsc --noEmit` is clean; Vite wrote `dist/` (`index-CoFRcusM.js`; the existing >500 kB chunk warning) |
| Typecheck: Worker, server | `npx tsc --noEmit -p worker`, `npx tsc --noEmit -p server` | clean (server after the `node-shim.d.ts` `listen` fix) |
| Translations | `node scripts/i18n-check.mjs` | PASS, 643 strings in 9 non-English languages |
| Worker bundle | `node worker/build.mjs` | `web/worker/dist/worker.js` 393,983 bytes |
| Unit and simulated tests | `node --test worker/test/*.test.mjs tests/*.test.mjs server/indexer.test.mjs` | **101 passed, 0 failed** (`artifacts/unit-results.txt`) |
| New regressions vs the previous source | `tests/revision-v11.test.mjs` run against `git show HEAD:` copies of `swarm.ts` and `i18n.ts` | 4 of 4 failed before the fix and 4 of 4 pass after it |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` (repo root, Playwright outside the repo) | 16/16 checks passed at 320, 390 and 1440 (`artifacts/taste-results.txt`). The 390 screenshot shows the logo, nav, "Beyond the Odds.", the one-line description and **Select events** on the first screen |
| Browser interactions | Chromium on `dist/` at 390×844 (`test/scratch/browser-check.mjs`, not submitted) | fr-FR and ja-JP first visits give English; a saved `fr` gives French. With ESPN aborted, Select events opens Sports with the outage alert and Retry, no "No upcoming events" claim, every chip shows "–" ("Schedule unavailable"), and there are no page errors |

Better Interface review of the changed UI (six domains):
- Accessibility: the unavailable count has screen-reader text and a `title` (`web/src/games.tsx:398`). The alert stays `role="alert"` and Retry is a real button. `html lang` follows the language used (en by default).
- Layout: chip widths shrink ("–" instead of a number). The probe found no horizontal overflow at 320, 390 or 1440.
- Writing: "Schedule unavailable" states only what is known. The empty-slate sentence is no longer shown when it would be untrue.
- Typography and colours: no new sizes or colours. The "–" reuses `.count`.
- UI: the primary action is unchanged. The language default is English with the explicit choice persisted.
- Remaining limitations: the probe does not measure text over images (28 boxes). The live ESPN feed was unreachable from this sandbox, so a page with real events was not rendered this round. Every Worker and payment result is **simulated**; nothing was run live on Mainnet.

# Validation record: deployed-contract integration (2026-11-29, previous round)

Actual results; logs under `docs/validation/*-integration.txt`, `deployment-verification-mainnet.txt`,
`backend-check-results.txt`.

| Check | Result |
|---|---|
| `contracts/verify-deployment.sh` (read-only, Mainnet) | all checks passed: bytecode identical outside immutables (11,765 / 6,464 bytes), constructor args, token, treasury, recipients, all 14 event counts, block 26,517,914, tx 0x663752c3…1221e |
| `contracts/test.sh` offline | 167 passed, 0 failed, 15 skipped (fork suite) |
| Fork suite on Mainnet block 26,518,027 | 15 passed |
| `node --test tests/*.test.mjs server/indexer.test.mjs` | 65 passed, 0 failed (new `tests/deployed.test.mjs`: 6) |
| `tsc --noEmit` (site and server) | clean |
| `node scripts/i18n-check.mjs` | PASS |
| `npm run build` | ok (existing chunk-size warning) |
| Server-side render of new components + `dist/` checks | 11/11 passed |
| Backend services run locally (indexer read-only on Mainnet, ingest live, learner, monitor, backup + restore), installer `bash -n` + `DRY_RUN=1` | passed; Docker absent, so image build and `compose up` **not run** |
| Design probe `taste.mjs --out test/scratch/taste` | **did not run**: Playwright installed outside the repository, but Chromium cannot start (libnspr4, libnss3, libatk, X11 libraries missing, no root). No screenshots exist for this round |

Interaction validation: no browser could run, so the primary interactions were validated by unit tests of the logic
they call (pricing for every tier, deadline floors for every count, escrow/reserve verification, reserve answers,
indexer gates) and by server-side rendering of the new components. Not performed: clicking through the export,
console/resource checks, overflow and contrast measurement at 320/390/1440. The first screen (hero h1, slogan, one
line, **Select events**) and `index.html` meta tags are unchanged from the V10.1 export that the probe passed 16/16.

## Better Interface review of this round's changes (six domains, without a browser)

Coverage: the guide's contents, its `better-interface` workflow and the core principles of accessibility, layout,
writing, typography, colors and UI were applied to the changed components (`ReserveLine`, `DeploymentCard`,
`EscrowLedger`, the payment terms). Rendered checks are recorded as unperformed above.

| Domain | Finding (file:line) | Fix |
|---|---|---|
| Writing | The reserve disclosure promised a top-up after "an unverifiable report", but the deployed reserve refuses any order whose report was delivered (`report-delivered`) and waits one day after the 3-day outer bound — web/src/tiers.tsx:48, web/src/pages.tsx:991 | Rewritten in 10 languages; also states the balance may be zero (it is 0 now) |
| Accessibility | Reserve answer must be announced without stealing focus — web/src/escrow.tsx:224 | `role="status"` on the sentence, `role="alert"` only for a failed top-up; the button renders only when the action is possible |
| Layout | Inside the flex `.wrap-row` the reserve answer would squeeze beside the badge at 320–390 — web/src/styles.css:406 | `.reserve-line` takes the full row (`flex-basis: 100%`) and wraps |
| Typography / colors | First draft used raw 8px/4px — web/src/styles.css:406 | Replaced with `--s2`/`--s1`; no new sizes or colours; existing `.fine`, `.note`, `.btn` reused |
| UI | Ledger history covered only the last 50,000 blocks and its error had no recovery — web/src/escrow.tsx:379 | Reads from the deployment block; Retry added. `DeploymentCard` (web/src/escrow.tsx:316) shows live verification and "Check again" |
| UI (states) | A deadline the deployed escrow would reject could be offered — web/src/engine/deadline.ts:144 | Offered only at floor + 3 min; tested for every event count |

Remaining limitations: no rendered observation, screenshot or contrast measurement this round; translations are the
worker's own and not native-reviewed.

---

# Validation record: V8 payment security, dynamic deadlines, knowledge engine (2026-11-28, this round)

The commands and their real outputs are listed in README.md ("V8") and in `docs/validation/*-v8.txt`.
- Foundry: 69/69 passed (fork included).
- Indexer tests: 12/12 passed.
- Engine tests: 10/10 passed.
- i18n check: PASS.
- `npm run build` (tsc --noEmit + vite build): passed.
- Live knowledge ingestion: 18/18 runs succeeded.

## Better Interface review (six domains): this round's changes, without a browser
No browser tool was available. The design probe (`taste.mjs`) did not run: Chromium could not start (`libnspr4.so`
missing). The rendered checks (contrast measurement, 320/390/1440 screenshots, overflow, console) are **unperformed**.
The first screen and its meta tags are unchanged from the previous round. `dist/index.html` still has the title,
favicon, description, og:title and og:image, and uses relative `./assets/` URLs.

| Domain | Checked in source | Finding → fix |
|---|---|---|
| Accessibility | Countdown web/src/games.tsx:208 is plain text and not a live region, so screen readers are not interrupted every 15 s. The removed-events notice web/src/games.tsx:438 uses `role="status"`. The late-report alert web/src/escrow.tsx:46 uses `role="alert"` and has a real button. | None open |
| Layout | The countdown sits inline after the local time web/src/games.tsx:267 with `white-space:nowrap` web/src/styles.css:358, so it wraps as a unit on 320-wide screens | Not checked in a browser |
| Writing | The old fixed "3 hours" claims were replaced with deadline text that is true for any measured value web/src/games.tsx:221. Refund terms are stated plainly in checkout web/src/escrow.tsx:134. The estimated delivery is labelled "about" web/src/games.tsx:439. | Fixed: the previous texts promised a fixed cutoff that no longer exists |
| Typography | No new sizes. Existing `.fine` and `.note` classes are reused; the countdown uses tabular numerals | None |
| Colors | The countdown reuses the `--mint` and `--muted` tokens; no new colours | Contrast was not measured this round |
| UI | Each event shows its deadline, a countdown and the reason it is greyed out. Excluded events are named before payment. The checkout shows the deadline as a local time, the estimate and the refund terms. | Finding: countdown units were English in every language → fixed with `Intl.NumberFormat` units web/src/games.tsx:215 |

# Validation record: Payment engine final audit (2026-11-28, this round)

Run on this machine from the repository root. Nothing was deployed, signed or broadcast. The forks are local to the forge process, and the RPC used was a read-only Ethereum Mainnet endpoint (public equivalent: `https://ethereum-rpc.publicnode.com`).

| Check | Result |
|---|---|
| `contracts/test.sh` with `FORK_URL` | 61/61 pass: 41 escrow, 11 reserve, 5 invariants (128×60, 0 reverts), 8 fork tests on the real IMD and Intake |
| `contracts/deploy.sh dry` (reserve on) | pass; 3,113,735 gas estimated; escrow runtime 7,222 bytes |
| `node --test server/indexer.test.mjs` | 11/11 pass |
| `tsc --noEmit` (web), `tsc --noEmit -p server` | clean |
| `npm run build` | pass; `dist/` byte-identical to the committed export (no file changed) |
| `node web/scripts/i18n-check.mjs` | 607 strings × 9 languages pass |
| Design probe `taste.mjs` | **not run**: Chromium headless shell is missing system libraries (libnss3, libnspr4, libatk, X11), and there is no root. The previous round's 16/16 applies to the same bytes, but no new rendered check or screenshot was made. |

## Better Interface review (six domains): this round

This round changed no interface source (`web/src/*.tsx`, `styles.css`, `index.html`), and the export is byte-identical. The review was therefore a without-a-browser source check of the payment surfaces against the six domains:

- **Accessibility:** phase messages use `role="status"`/`role="alert"` (`web/src/escrow.tsx:35-46`). Buttons are disabled while busy (`web/src/escrow.tsx:44,127-128`), and the close control has an `aria-label` (`web/src/escrow.tsx:107`). No finding.
- **Layout:** nothing changed.
- **Writing:** the disclosure copy is accurate for the escrow-only refund. Finding: DESIGN.md still described a "Run again for free" control that the source no longer has. Fixed (`DESIGN.md`, status view).
- **Typography:** nothing changed.
- **Colours:** nothing changed.
- **UI:** nothing changed.

Rendered checks (contrast measurement, overflow, screenshots at 320/390/1440) were **not performed** this round, for the reason above.

---

# Validation record: Payment engine source & security (2026-11-28)

Commands were run from the repository root unless noted. Raw outputs sit next to this file. Nothing was deployed, signed or broadcast; the anvil and Foundry forks are local to this machine.

| Check | Command | Result |
|---|---|---|
| Contract build | `cd contracts && ./test.sh` (forge 1.8.3, solc 0.8.28) | pass. ImdPicksEscrow is 7,728 bytes |
| Unit + fuzz | same | 36 passed. Fuzz runs 1000 per test |
| Invariant | same | 4 invariants, 128 runs × 60 depth, 0 reverts |
| Mainnet fork | `FORK_URL=https://ethereum-rpc.publicnode.com ./test.sh` | 4/4 pass against the real IMD token and Intake v2 (`contracts-test-results.txt`) |
| SDK + indexer end to end | anvil fork, local deploy, `node test/scratch/e2e-engine.ts` | 25/25 pass (`engine-e2e-results.txt`) |
| Escrow UI render | esbuild + react-dom/server | 20/20 pass (`render-escrow-results.txt`) |
| Typecheck + production build | `cd web && npm run build`; `npx tsc --noEmit -p server` | pass (only the existing chunk-size warning) |
| Translation coverage | `node web/scripts/i18n-check.mjs` | pass: 598 strings × 9 languages |
| Design probe | `taste.mjs` (Playwright 1.x headless shell in `$TMPDIR`; the missing libatk/libgbm/libasound/X libraries were extracted from Ubuntu .debs into `$TMPDIR`, with `LD_LIBRARY_PATH`) | first run 15/16: `eyebrows` failed because the "Retry schedules" button sat within 40px above "Seven sports, one analysis". Fixed (`web/src/main.tsx:86`, `web/src/styles.css:72`) and rebuilt. Final run **16/16** (`taste-results.txt`) |
| 390 first screen | `test/scratch/taste/shots/390.png`, opened | The logo, language and Connect controls, "Beyond the Odds.", the one-line description and **Select events** all sit above the fold |

## Better Interface review (six domains), this round's changes

The review was applied while building the escrow checkout. The rendered checks came from the probe above; no manual browser session was run.

- **Accessibility**
  - The dialog has `role="dialog"`, `aria-modal` and `aria-labelledby` (`web/src/escrow.tsx:104`), with the shared focus trap (`web/src/escrow.tsx:68`).
  - Escape closes it, except while a wallet step is in progress (`web/src/escrow.tsx:88`).
  - Phase messages use `role="status"`/`role="alert"`.
  - Stage dots are `aria-hidden`, and each stage has a text label (`web/src/escrow.tsx:26`).
  - The probe reports contrast and target size passing at 390.
- **Layout**
  - Finding: a 14-event selection made the sheet tall enough to push the pay button far below the fold at 390. Fixed with `.sel-list` (max height 12rem, scrolls inside, `overflow-wrap: anywhere`) (`web/src/styles.css:210`).
  - Finding: the probe's eyebrow failure in the schedule error state. Fixed as above.
  - The probe found no horizontal scroll at 320, 390 or 1440.
- **Writing**
  - Actions name their outcome: "Get 0.5 IMD back", "Run again for free", "Allow exactly 1 IMD for this payment".
  - Finding: after a failed retry, a refund button would have reverted (nothing is left in escrow). It is replaced by a plain statement that nothing more can be refunded (`web/src/escrow.tsx:45`).
  - The required refund disclosure is one sentence. The internal split never appears in customer UI (render test).
- **Typography**: no new sizes or families. The probe counts 4 sizes in use at 390 and 2 families. Amounts use `.num` tabular numerals.
- **Colors**: only the existing tokens (`--mint` for ok, `--bad` for alerts, `--muted` for fine print).
- **UI**
  - One primary action at a time (approve, then pay), disabled until every condition holds (`web/src/escrow.tsx:126`).
  - Busy states read "Waiting for your wallet…".
  - Customers never see `settle`.

## Not performed

- No real payment, MetaMask/Rabby prompt or funded-wallet session.
- The escrow checkout was not clicked through in a browser, because it needs a deployed escrow. It was covered by the anvil end-to-end run (SDK) and the render tests (UI).
- In the probe's browser, ESPN was unreachable, so the home page showed its error state.
- No screen reader, forced colours or physical devices.
- The new translations were not reviewed by native speakers.

---

# Validation record: Global Intelligence V5 (2026-11-28)

Commands run from the repository root unless noted. Raw outputs are next to this file.

| Check | Command | Result |
|---|---|---|
| Typecheck and production build | `cd web && npm run build` | pass (chunk-size warning only) |
| Translation coverage | `node web/scripts/i18n-check.mjs` | pass: 564 strings × 9 languages |
| Unit and live tests | esbuild `test/scratch/unit.ts`, then `node` | 49 passed, 0 failed (`unit-results.txt`) |
| Render and export tests | esbuild `test/scratch/render.tsx`, then `node` | 14 passed, 0 failed (`render-results.txt`) |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | **did not run**: Chromium could not start (`libatk-1.0.so.0` missing) (`taste-results.txt`) |
| Browser interaction (Playwright) | — | **not run**, same cause |
| Transactions | — | none sent; no funded wallet or extension |

Verified sample report: `samples/recovered-ufc-report.v2.json`. It is the live, hash-verified on-chain IMD PICKS report (request `0x8d80…ba2c`) converted to schema 2: 14 events, 3 picks, 11 no-picks, 0 calculation errors.

## Better Interface review (six domains), this round's changes

Applied while building. Only the checks that work without a browser were possible; the rendered checks are listed as not performed below.

- **Accessibility**
  - The market table keeps its caption and column headers, and each market name is now a `th scope="rowgroup"` (web/src/pages.tsx:399).
  - The scroll region is focusable and named.
  - The calculation-checks `<details>` summary is at least 44px tall (web/src/styles.css:338).
  - Labels are text tags, not colour only.
- **Layout**
  - Finding: the best-row highlight used `td:first-child`, which a row-group header breaks. Fixed with `td:first-of-type` (web/src/styles.css:333).
  - The wide table scrolls inside `.mkt-wrap`, never the page.
- **Writing**
  - Finding: "Highest probability" was attached to the only listed side (the value side) of each recovered bout (web/src/swarm.ts:118). Fixed, and the label is now withheld on incomplete markets.
  - Finding: "Strongest/Weakest selection" ranked value picks by probability. Replaced by three precise labels (web/src/pages.tsx:299).
  - Finding: the receipt rows "Approval… / Payment n of 3" were never registered for translation, so they showed in English in 8 languages (web/src/pages.tsx:98). They are now detected and translated.
  - Absent values are shown as a dash and explained.
  - Agent participation is stated as not reported rather than guessed.
- **Typography**: no new sizes or families; numbers use tabular numerals.
- **Colors**: only existing tokens (`--mint`, `--mint-soft`, `--line`, `--muted`, `--bad`, `--text`).
- **UI**
  - Highest probability, best value and recommended are separate tags.
  - Checkout shows four labelled steps.
  - Payment stays disabled under its stated release-gate reason.

## Not performed

- The design probe and all rendered checks: screenshots at 320, 390 and 1440, measured contrast, overflow in a real browser, and keyboard and focus walk-through. Chromium could not start on this machine. The first screen is unchanged by this round: no Home or header source was changed.
- Wallet prompts, live payments, wallet switching in an extension, screen readers, forced colours, physical devices, and native-speaker review of translations.


## Revision 2026-11-28 (review findings)
- Better Interface review of the changed views (writing, UI, accessibility; layout, typography and colour are unchanged). Writing: the failure copy now states what happened, what was spent, and the one action available ("Get 0.5 IMD back now; the other 0.5 IMD paid for the Swarm job. To try again, start a new analysis for 1 IMD.", `web/src/escrow.tsx:44`). UI: the action the contract could not honour is gone (the re-run button, `web/src/escrow.tsx:45` before). Accessibility: the failure state keeps `role="alert"`, and the order lookup on the report page uses `role="status"` while loading (`web/src/escrow.tsx`, EscrowAttemptStatus).
- The taste probe and rendered checks were not performed: Chromium could not load libglib-2.0.so.0 on this machine. The previous round's probe result (artifacts/taste-results.txt) applies to the unchanged layout only.

## Revision 2026-11-29: Sports page horizontal scroll during an ESPN outage

Finding `9ea7f753…` (Schedule unavailable label widens the Sports page at 320 and 390).

- **Reproduced** on the committed `dist/` before the fix (served statically, Chromium headless shell 1248, ESPN requests aborted, `#/sports`, 2.5 s wait): `scrollWidth` 724 with `innerWidth` 390 or 320. `scrollTo(900,0)` left `scrollX` at 334 (390) and 404 (320). `#/`, `#/reports` and `#/how` stayed at viewport width. Cause: the `.sr` span (`position:absolute`, web/src/styles.css:25) inside each chip count had no positioned ancestor within the `overflow-x:auto` row `.chips`, so it escaped the scroller.
- **Fix:** `.chips{position:relative;…}` (web/src/styles.css:103). The visible "–", the `title`, the alert and **Retry schedules** are unchanged.
- **After rebuild**, same script: `#/sports` `scrollWidth` is 320 and 390, and `scrollX` stays 0 at both widths. The chips still extend past the row and scroll inside it. At 1440 there was no overflow before or after.
- `tsc --noEmit`: clean. `npm run build`: built (only the existing chunk-size warning). `node --test web/tests/*.mjs`: 47 passed, 0 failed.
- Design probe `taste.mjs --out test/scratch/taste`: **16/16** at 320, 390 and 1440 (`artifacts/taste-results.txt`). The 390 screenshot was opened: the logo, language and Connect controls, "Beyond the Odds.", the one-line description and **Select events** are on the first screen. ESPN was unreachable in the probe's browser too, so the home page showed its outage state.
- Better Interface (layout domain): this fixes the "no horizontal page scroll" check. No other domain is affected by a one-property CSS change.
- Simulated: the ESPN outage is simulated by blocking requests. No live payment or Swarm verification was part of this revision.


## Revision 2026-12-01 (V16.7.1): Swarm status on the reopened order, dock focus

- **Finding `055263b1…` (fixed).** Reproduced in source and unit tests, as described in the README's V16.7.1 section. The checkout sheet and the reopened order now share `swarmStatus`, `useSwarmStatus` and `swarmLine` (web/src/explorer.ts).
  - "Researching" needs a running job state (`isRunning`).
  - A job with no state reads "Job status unavailable".
  - While no job is admitted, both views say "Payment confirmed. Waiting for Swarm admission." and show the time as "Paid {x} ago".
  - A refused order with no admitted job has no research step.
  - `web/tests/v1671-revision.test.mjs`: 7 pass.
- **Finding `3074eb82…` (fixed).** Reproduced in Chromium at 390×844 on the previous `dist/`: focus fell to `BODY` after the second Escape. After the fix it returns to the dock's "Preview checkout" (web/src/main.tsx; web/src/styles.css:177). WebKit could not start here because system libraries are missing.
- **Better Interface review** of the changed parts:
  - Accessibility: focus returns to the control that opened each nested dialog. The status lines keep `role="status"`, and a refusal uses the error note style.
  - Writing: each status line states what is confirmed and nothing more.
  - UI: steps are shown only when confirmed.
  - Layout, typography and colour: no new tokens or sizes. The only CSS change is one `[hidden]` rule.
- **Design probe:** 16/16 at 320, 390 and 1440 (`artifacts/taste-results.txt`). The first screen at 390 was inspected and is unchanged.
- Typecheck exit 0. i18n PASS (892 × 10). 190 tests: 189 pass, 0 fail, 1 skipped. Worker tests 35/35. Production build succeeded.


## Revision 2026-12-01 (V16.8.1): MLB review findings

The README's V16.8.1 section has every command and result, and the before/after browser replay is in `docs/validation/v16.8.1/`. All 10 findings reproduced on the previous export, in Chromium at 390×844 with the reviewer's responses replayed (`replay-before.json`), and all 10 are fixed (`replay-after.json`, `web/tests/v168-revision.test.mjs`).

**Better Interface review of this round's changes.** The rendered checks used Chromium. The design probe passed 16/16 at 320, 390 and 1440.
- **Accessibility**
  - View-only MLB cards no longer apply opacity .55 to readable text and links (`web/src/styles.css:124`).
  - Measured in Chromium with Compare open: card opacity 1. The credit #A9B6CA on #111C2C and the Terms link #40E5AC on #111C2C both pass 4.5:1 (computed in `web/tests/v168-revision.test.mjs`).
  - The new loading lines use `role="status"` (`web/src/games.tsx`, `web/src/mlbpanel.tsx:29`).
  - The disabled card keeps its reason as visible text, not colour alone.
- **Layout**
  - On the first load, the other sports' cards appear while MLB is pending (`web/src/games.tsx:138`), instead of a full skeleton.
  - The probe found no horizontal scroll at 320, 390 or 1440.
- **Writing**
  - Every state says what the feed returned and what happens next: "No upcoming MLB games have been published in the schedule window.", "ESPN's start time does not match the MLB Stats API yet. Research opens when both sources agree.", "Loading the MLB schedule…"
  - The board no longer promises games on an empty schedule (`web/src/mlbpanel.tsx:29`).
- **Typography:** no new sizes or families. The probe found 4 sizes in use at 390.
- **Colours:** only existing tokens (`--muted` for the view-only label).
- **UI**
  - Selection stays disabled whenever the start time is not confirmed by both sources.
  - The Next up shortlist only offers events you can select (`web/src/main.tsx:69`).
  - Compare, statistics and Terms stay available on view-only games.

**Not performed:** physical devices, screen readers, WebKit and Firefox, and native-speaker review of the 3 new strings in 10 languages.


## V16.8.2 revision (2026-12-01)

The three review findings were reproduced in Chromium on the V16.8.1 export (`docs/validation/v16.8.2/replay-before.json`) and fixed (`replay-after.json`):
- 08eef2f2 (stalled ESPN day): `web/src/mlb.ts` `loadMlbBounded` now bounds only the official schedule read. Each ESPN day has its own 8 s deadline and becomes a `timeout` gap. Result: 17 View-only cards and 1 Retry schedules, where there were 0 and 0.
- 9409daee (last final hides next season): `upcomingMlb` now starts discovery after the window it already read and skips windows with no upcoming fixture. Result: 17 cards, where there were 0.
- b7c5e797 (TBD fixtures dropped on their day): `web/src/games.tsx` `summarize` now keeps date-only MLB fixtures through their official date (`mlbDateOnlyOpen`). Result: 17 cards, where there were 15. Both TBD fixtures are View only.

Build and typecheck: exit 0. Full web tests: 211 pass, 0 fail, 1 skipped. Worker tests: 35 pass. i18n: PASS. Design probe: 16/16.

Better Interface review: the six domains were not re-reviewed in a browser beyond the probe and the replay screenshots. This revision changes no markup, CSS, copy or tokens. The coverage-gap note and the View-only and "Time to be confirmed" labels are the existing components, re-checked at 390 wide in the r1 and r3 screenshots (`test/scratch`, not committed). DESIGN.md is unchanged because the design source is unchanged.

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

Better Interface review (V19.4 changes):
- Layout/UI: the first phone screen holds the title, Download PDF and the leading BEST PICK #1 with its selection (reportdash.tsx header, toppicksboard.tsx lead). Measured above.
- Accessibility: the board keeps its h2 as a screen-reader heading. The coverage table has a caption and scope=col headers. Source links open in a new tab with rel=noreferrer.
- Colors: PDF headings are INK on white, with colour carried by a marker bar. The amber note text is darker (#7A4A00).
- Writing: "Forecast only" replaces the legacy NO BET label. "Preliminary, unverified" is the short status, with the full notice in Recovery details.
- Typography: no new sizes. Existing tokens only (.rhead-top reuses --s2 and --t-l).
- Not performed: a screen-reader pass, and contrast measured on the PDF raster (the colours were set from the INK token).
