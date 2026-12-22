# IMD PICKS sports visual experience

## Design and scope

The December 21, 2026 redesign applies the black, off-white and electric-green visual language observed on `https://imd.fun/` to the existing IMD PICKS application. It uses the existing sports artwork, a large typographic hero, an adjacent factual upcoming-event panel, photographic sport discovery, a visual explanation of the report, and the three actual checkout pricing tiers.

The presentation continues through sports filters, matchup cards, selection panels, live scores and primary/alternative forecast cards. The main forecast remains visually dominant; probabilities, confidence, ordering, explanations and value calculations continue to come from the existing report components.

Core implementation:

- `web/src/sports-experience.tsx`: presentation components, decorative sport icons and pricing sourced directly from `PRICE_TIERS`.
- `web/src/sports-experience.css`: application shell, Home and Sports masthead; scoped to the actual app root to avoid the PDF frame.
- `web/src/sports-surfaces.css`: event, selection, live-score and report surfaces; report selectors additionally exclude `.pdf-card-layout`.
- `web/src/main.tsx`: composes the new Home, reuses actual upcoming events/team logos, and preserves the existing interactions and checkout trigger.
- `web/src/i18n-sports-experience.ts`: all 23 new phrases in all supported non-English locales.

The fallback sport rail is explicitly labeled as exploration, not current availability. Unknown, empty and failed schedules retain their distinct existing messages and retry controls. The Sports masthead remains generic so in-page filter changes cannot leave a misleading sport name in the heading.

No dependencies, payment logic, runtime gates, contracts, research prompts, report access rules, forecasting arithmetic or backend Worker code were changed. Existing old hashed assets are retained for already-open tabs. No wallet was connected, transaction submitted or paid research started for this redesign.

## Automated validation

`npm run build` passed:

| Check | Result |
| --- | --- |
| Report regression suite | 101 pass |
| Checkout regression suite | 56 pass, 2 existing skips |
| Offline research preview suite | 9 pass |
| TypeScript | Pass |
| Vite production build | Pass; 2,220 modules |

Total: **166 passing checks, two skipped**. The two skipped checks require Foundry and an Anvil mainnet-fork environment. Vite continues to report the existing large-JavaScript-chunk advisory. This design adds no video, image download or UI framework dependency.

Both added stylesheets parse successfully with PostCSS. `git diff --check` passes. Independent review found and resolved a stale sport-heading issue and potential carousel focus-outline clipping. Controls retain keyboard focus treatments, native roles, eligibility/disabled states and reduced-motion support.

## Localization

The actual bundled `hasEntry` and `tr` functions pass **276 checks**: 23 design phrases across 12 locales, including interpolation and the English/Nigerian English source fallbacks.

The full existing translation audit still identifies older missing entries. Comparing exact missing-key sets to base `3b1d7ed2e1adaee7683848cd54b704bd99271d6e` found zero new missing keys and no placeholder/alignment errors. Counts are unchanged: French 11; Spanish and Portuguese 28 each; Russian, Japanese, Chinese, Italian, Thai, Nigerian Pidgin and Hindi 60 each.

## Build identity

- App script: `assets/index-Cc2SG8HS.js`
- App stylesheet: `assets/index-DuWVt6Lu.css`
- Runtime file SHA-256: `241ea565e7283b1c9498b5d348ba469fbc3009e151f89da0ec0081f11cdb06fc` (unchanged)

## Visual and deployment verification

Preview and production observations are recorded in the release pull request. A temporary viewport harness and a clearly labeled synthetic report fixture are used only on the preview branch, then removed before production merge. The synthetic report uses the real `ReportDashboard` / `ForecastCards` renderer with invented event names; it contains no private customer report or payment controls.

### Preview observations

The first preview rendered without horizontal document overflow at a 1348px desktop width and actual iframe content widths of 305px, 375px and 753px. English, French and Japanese Home layouts were inspected. The synthetic two-event report fit 305px, 375px and 1265px widths. Adding one event showed selection count 1 and the selection dock; Compare expanded its matchup, and removing the event returned count 0 and removed the dock.

That review led to four final presentation refinements: the discovery rail keeps the supported sports catalogue even when only one schedule feed answers; the upcoming panel fills its column; mobile pricing/date text is larger; and numerical report percentages stay on one line with a neutral-green report header. The preview showed several unavailable schedule feeds while MLB's public fallback populated; production feed availability requires its own live check. No fake fixtures were substituted into the application.
