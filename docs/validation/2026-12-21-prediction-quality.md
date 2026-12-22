# Prediction and price integrity — December 21, 2026

## Scope

This release applies confirmed software findings from the [published IMD PICKS study](https://github.com/Identity-md/research/blob/main/jobs/0625dfe6-d65a-45b9-9728-44996542c3ff/files/artifacts/goal/writeup/report.md). The study audited source commit `be7681e6827fb9d516dc705ed78529ace4890a40`, which was also the current `main` when this repair began.

The goal is to make recorded odds, expected value (EV), and historical performance agree with the actual forecast and evidence. This is a correctness release. It does not establish higher prediction accuracy, better calibration, or a betting advantage.

## Confirmed defects and repairs

### Track Record pricing

The old fallback looked up a price by selection text and broad market family. An isolated reproduction showed that an `Over 6.5` full-game pick could receive the odds for `Over 5.5` or a first-half total. The replacement requires the exact normalized market and selection, IDs when present, line, participant, side, type, unit, period and settlement rule. When the original pick states bookmaker, observation time or source URL, those must also agree. Conflicting matching observations stay unpriced.

A quote already attached to the original forecast remains authoritative. A malformed attached quote does not trigger substitution with another price. Schema-2 and structured-report projections retain the original target, price and provenance. The verified legacy Markdown Track Record projection now retains price rows and units that it previously discarded; no-pick forecasts remain abstentions.

Explicit decimal and American formats are carried through these projections. A stated decimal price of 100 or more is no longer mistaken for American odds. Old scalar quotes that never stated their format retain the previous convention rather than acquiring invented metadata.

Missing or rejected prices do not enter the hypothetical ROI stake or profit. The underlying one-unit ROI arithmetic and forecast settlement rules are unchanged.

### Forecast value and recorded prices

Canonical forecasts now use the same delivery-time quote checks as the other report paths. A quote after the report cutoff or at/after the event start cannot support a current value claim. A quote outside the existing 72-hour window, or superseded by a newer observation of the same outcome at the same bookmaker, remains visible as a recorded historical price. An untimed quote remains visible with its missing observation time identified. A later reader's wall clock does not make an archived report stale.

Value needs a usable dated price, its source link, a known timing reference and valid market settlement probabilities. Push and half-settlement markets cannot use the binary formula when their settlement split is missing. Invalid splits, out-of-range components and a full-win probability that disagrees with the forecast cannot produce EV. JSON-to-Markdown quote recovery also requires matching market details instead of filling a missing period or rule from another quote.

The Swarm's canonical primary, alternatives, ordering, probabilities, confidence and verdicts remain its original conclusions. Display guards withhold unsupported value; they do not replace the selected outcome or raise confidence. The original structured artifact remains available for export. The method disclosure has entries in all ten supported non-English locales.

## Offline research candidate

The published P3c renderer is preserved separately in `web/research/`, with content hashes, a guarded preview API and a reproducible comparison against the actual application parser and selection IDs. No production source imports it and `orders.ts` is unchanged.

All 720 synthetic comparison cases passed payload validation and preserved ordered event identities and stable/legacy selection IDs. P3c was shorter in every tested case; 96 of the fourteen-event cases exceeded its preferred 6,500-character target while satisfying the hard limits. These are compatibility and size measurements, not forecast trials or actual cost measurements.

Known incompatibilities, including coupon mode, duplicate provider IDs across sports, long customer questions and the checkout return shape, are documented in the [prediction study note](../research/2026-12-21-prediction-study.md). Production adoption needs those compatibility decisions and a frozen prospective comparison using outcomes that were unavailable when the forecasts were made.

## Verification and deployment

The final required `npm run build` completed successfully on Node `v24.24.0`. It runs all three test groups before TypeScript and Vite:

| Gate | Result |
|---|---|
| Report access, delivered-report replays, forecast fidelity and price/value regressions | **101 passed**, no failures or skips |
| Checkout, recovery, pricing, wallet and network regression group | **56 passed, 2 skipped**, no failures |
| Offline P3c preview | **9 passed**, including the 720-case compatibility matrix |
| TypeScript and Vite production build | **Passed** |
| Independent review of malformed settlement splits and detailed value tables | Both reproduced defects resolved; valid control retained |
| New method disclosure | Present in all ten non-English locales |

The two checkout skips require Foundry and an Anvil mainnet fork, neither available in this environment. No live payment or end-to-end paid delivery was substituted for them. Vite retained its existing large-chunk warning.

A separate comparison of nine older version-specific test files produced the same **59 tests: 35 passed and 24 failed** on both unchanged `be7681e6` and this release. The failing test names and assertion sites matched, with **zero new failures**. Those historical suites are not claimed to pass; their pre-existing failures are separate from the required build gates above.

The export loads `dist/assets/index-CW897QCK.js`. Previous hashed assets are retained for already-open tabs. The runtime configuration is unchanged; its SHA-256 remains `241ea565e7283b1c9498b5d348ba469fbc3009e151f89da0ec0081f11cdb06fc`.

The release pull request records deployment status and live-page checks separately from these local tests.

## Boundaries

- No paid research job, wallet connection, signature or transaction was executed during this repair.
- Pricing tiers, checkout contracts, payment recipients, runtime payment switches and backend Worker code are unchanged.
- The regression fixtures establish the repaired behavior, not the number of customers affected by the old defects.
- This release cannot establish the cause of the earlier failed wallet interaction without its complete transaction hash.
- The research report does not demonstrate that P3c improves prediction accuracy. It remains an offline candidate.
