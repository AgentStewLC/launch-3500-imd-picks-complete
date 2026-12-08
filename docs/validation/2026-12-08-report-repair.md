# Report repair and release checks — 2026-12-08

## Reproduced problem

The customer's six-event report came from Swarm job `09f1c2d9-9770-4a38-99ec-3d366a7f4c81`. Its original JSON and Markdown are now regression fixtures, unchanged and checked against their artifact SHA-256 hashes. Tests use recorded data and never create a paid job.

The earlier source-only branch commits did not update the hosted frontend: production and the branch preview both served the same old `index-CC-m6k89.js`. This release includes the rebuilt `dist/` export. Previously published assets are retained so open browser sessions can still load their lazy chunks.

## Repairs

- Validate the full overlapping double-chance set (1X, X2, 12) against a total of two; retain a total of one for binary markets. Correct the associated proportional no-vig calculation and reject duplicate or unidentified pairs.
- Require the exact purchased ESPN fixture and a matching explicit sport when a legacy report uses the generic `sports` namespace.
- Recover declared forecasts from a display copy when the original contains recognizable internal specialist-file references or incorrect derived price arithmetic. Preserve the original artifact and strict delivery-validation result. Disclose the internal references and recalculation.
- Keep bundle-level duplicate-event rejection before any per-report recovery. Invalid probabilities, unrelated fixtures, malformed external links and malformed source entries remain failures rather than silently accepted data or crashes.
- Recover the Athletic +1.5 quote from its exact selection, market line, period, bookmaker, price, timestamp and URL. Refuse ambiguous rows, different handicap lines and differently qualified markets such as first-half or Asian handicaps.
- Recognize negated settlement language such as “no push” and “sans push”. Asian half-lines use binary EV; integer and quarter lines still need settlement probabilities.
- Keep the original primary and one original alternative on the concise cards and export. Connect canonical Markdown picks to their uniquely matching quotes so combined-price arithmetic works.
- Prefer a valid explicit confidence statement for the exact forecast over its market-wide rating. Show disagreements visibly in the card and PDF, with translations in all ten non-English languages.
- Preserve historical and untimed quotes in the expanded summary instead of incorrectly saying “Odds not recorded”.
- Update the new-research brief to `8.2.1`: request opponent-adjusted form, availability/rest and a bounded official club/league fallback when a source is blocked; reconcile confidence between the two report artifacts; specify double-chance overlap. All existing payload limits and price tiers remain enforced.

## Six-event replay

| Primary forecast | Model probability | Recorded odds | Forecast confidence |
|---|---:|---:|---|
| Draw or VfB Stuttgart | 68.9% | 1.286 | LOW |
| Borussia Dortmund | 57.1% | 1.615 | MODERATE |
| Under 3.5, Parma at AC Milan | 59.3% | 1.571 | MODERATE |
| Juventus | 63.5% | 1.417 | MODERATE |
| Tottenham Hotspur or Arsenal | 71.2% | 1.300 | MODERATE |
| Athletic Club +1.5 | 65.1% | 1.556 | LOW |

All six original alternatives are retained. Stuttgart and Athletic disclose the disagreement with their market-table confidence. The theoretical product of the recorded prices is 9.35; its 10.7% reciprocal is labeled **break-even**, never model win probability.

## Release checks

- `npm run build`: prebuild report gate, TypeScript and Vite pass. The report gate contains 61 passing tests, including the exact six-event replay, recovery boundaries, compact PDF drawing and translations.
- Checkout, pricing, wallet, network, stake-slip and indexer suites: 65 pass, two existing environment-dependent tests skipped.
- Worker suites: 35 pass.
- Independent review reproduced and verified the duplicate, malformed-source and half-time quote fixes. Its focused validator/fidelity run passed 24 tests.
- Read-only production browser check: sports populated, filtering worked, adding an event persisted into My Picks, removing it restored the empty state, and My Research displayed the expected wallet connection prompt. No wallet connection or paid transaction was performed.

The compact PDF regression records text sent to the actual PDF renderer and checks six primary blocks, six alternatives, two confidence disclosures and a six-page upper bound. It is not a mobile-browser or visual screenshot test.

## Historical tests and external limits

The broad historical suite contains assertions from superseded V17–V20 designs: old brief versions, automatic reranking, two forced alternatives, hiding NO BET, full-research content in the concise PDF, and frozen source hashes. Its old MLB mocks also target ESPN directly rather than the current sports proxy. Those baseline failures are tracked separately from the current release gate; they are not represented as a completely green historical suite.

The live atomic Worker was healthy and accepting requests during read-only checks. Some optional external schedule feeds reported rate limits or missing provider configuration; this report repair does not claim to remove those upstream limits. The new branch preview is outside the existing Worker CORS allowlist, while the production origin is allowed.

No contracts, treasury addresses, price tiers or payment activation settings were changed. No paid Swarm job was launched.
