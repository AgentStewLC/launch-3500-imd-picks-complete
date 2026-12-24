# IMD PICKS — Kalshi / Polymarket research pilot

## Decision

Keep this candidate off the production forecast, schedule, payment and delivery paths. Public data can be a useful comparison baseline; it has not yet demonstrated an actual improvement in IMD PICKS forecast accuracy. No trading API, wallet or paid research job is called.

The working branch is based on the deployed schedule repair, commit `7e2d461de05021980800217c178f7c11004ce083`. It adds a standalone research preview and does not replace the production JavaScript bundle or change production routes. The preview page is deliberately part of the unmerged branch, with no link from the main site.

## Verified public documentation

- Kalshi [public market data guide](https://docs.kalshi.com/getting_started/quick_start_market_data) documents an unauthenticated read host and [specific market metadata](https://docs.kalshi.com/api-reference/market/get-market), including the rules and ticker. Its [historical candlestick documentation](https://docs.kalshi.com/api-reference/market/get-market-candlesticks) describes timestamped intervals; recent and archived markets use different endpoints.
- Polymarket [market discovery](https://docs.polymarket.com/market-data/discover-markets) documents public Gamma events by slug, sports metadata and game identifiers. [Market details](https://docs.polymarket.com/market-data/market-details) explains outcome labels and identifiers. Its [v2 migration guide](https://docs.polymarket.com/migrate/data-api-v1-to-v2) documents the retirement of legacy Data API v1 and the v2 endpoint family. Do not rely on a legacy history client. Its [no-result resolution explanation](https://docs.polymarket.com/concepts/last-fair-market-price) illustrates why market rules matter.

The public Polymarket sports metadata document was accessible during the investigation. Both platforms' public historical game pages were found. The exact API game responses/strictly dated historical price archive were not retrievable through the available research access. The CLI's public GET metadata adapters have therefore been tested against realistic synthetic responses, rather than claimed to have completed a live API fetch. No access restrictions were bypassed.

## First genuine identity-screening example

Oklahoma City Thunder at Atlanta Hawks, December 20, 2026:

- [Kalshi historical event](https://kalshi.com/markets/kxnbagame/thunder-vs-hawks/kxnbagame-26dec20okcatl): series `KXNBAGAME`, market `KXNBAGAME-26DEC20OKCATL-OKC`. The public recap identifies a completed professional basketball game and winner; the rules describe a 48-hour postponement window and exceptional fair-price settlement.
- [Polymarket historical event](https://polymarket.com/sports/nba/nba-okc-atl-2026-12-20?marketSlug=nba-okc-atl-2026-12-20-assists-aday-mara-1pt5): main event slug `nba-okc-atl-2026-12-20`. The page identifies the same matchup, date and whole-game result including extra periods; its market rules specify a different deadline and a 50/50 exception. The URL's selected submarket is a player prop, so the event page alone is not proof that a particular outcome ID is the correct winner market.

This example is a plausible event match, **not a scored historical comparison**. Exact provider contract/side identities, independently verified official result, preserved original IMD forecast for the same event, and archived probabilities observed at or before the forecast freeze are not all present. A retrospective recap or current price is not a dated pre-event snapshot. Do not use the displayed odds as if they were simultaneous or fill gaps by inference.

## Files and execution

Run these from the repository root with Node 22 or later:

```sh
node --test web/tests/market-data-preview.test.mjs
node web/research/market-data-cli.mjs evaluate web/research/market-data-empty.json
```

The empty JSON file is just a schema/usage template, not a registered trial. It returns zero eligible paired events and no scores.

In an environment permitted to access the public data hosts, the following **metadata-only** commands fetch identity, outcome labels and rules:

```sh
node web/research/market-data-cli.mjs metadata kalshi KXNBAGAME-26DEC20OKCATL-OKC
node web/research/market-data-cli.mjs metadata polymarket nba-okc-atl-2026-12-20
```

Only fixed HTTPS public GET paths are available; IDs are validated, redirects are refused, credentials omitted, and the response/body is bounded by size and timeout. Live prices and settlement results are not projected by this collector. The response digest is an audit reference, not proof of truth or a replacement for keeping the original archive bytes. Historical price and result records are imported only after separate source review. A separate one-off archive collector and offline integrity audit are now implemented below; there is no recurring collector.

Schema and synthetic example generator: [market-data-fixtures.mjs](../../web/research/market-data-fixtures.mjs). Core: [market-data-preview.mjs](../../web/research/market-data-preview.mjs). CLI: [market-data-cli.mjs](../../web/research/market-data-cli.mjs). Test: [market-data-preview.test.mjs](../../web/tests/market-data-preview.test.mjs).

## Historical archive collection (second phase)

The read-only [archive adapter](../../web/research/market-history-archive.mjs) implements the documented Kalshi [recent](https://docs.kalshi.com/api-reference/market/get-market-candlesticks) and [historical](https://docs.kalshi.com/api-reference/historical/get-historical-market-candlesticks) one-minute candles, which have different field names, and the Polymarket [v2 price history](https://docs.polymarket.com/market-data/prices-order-books) explicit time-range endpoint. It requests only the 30 minutes before a supplied original forecast freeze, on already-started events. It accepts no arbitrary URL, credentials or redirects. Kalshi zero-volume and missing close prices are excluded. For Polymarket the exact asset ID must come from independently reviewed outcome mapping and remain a string; coarse-resolution, ambiguous, boundary-crossing and incomplete responses are not accepted. Prices are observations, not calibrated probabilities.

To capture an individually reviewed request (in an environment with authorized public provider access), create a request JSON with these fields:

- Kalshi: `provider: "kalshi"`, `marketId`, `route: "recent" | "historical"`, `series` (recent route only), `freezeAt`, `eventStart`.
- Polymarket: `provider: "polymarket"`, `marketId`, `assetId` (string), `freezeAt`, `eventStart`.
- Both timestamps are original UTC times with whole-second resolution. Do not substitute kickoff or the collection time for the actual forecast freeze.

```sh
node web/research/market-history-cli.mjs capture REVIEWED-REQUEST.json NEW-EVIDENCE.json
node web/research/market-history-cli.mjs audit NEW-EVIDENCE.json
node --test web/tests/market-history-archive.test.mjs
```

Capture writes a new, non-overwriting local file with raw response bytes in base64, request parameters, source URL, SHA-256 and the selected candidate. Audit reconstructs the requested URL and recalculates the candidate from the preserved bytes. Neither audit nor digest proves source authenticity, outcome identity, or whether the event was actually completed. The output is explicitly review-required, not linked into production or automatically accepted into the historical dataset. Keep raw evidence private and outside the repository; include only reviewed derived records in the evaluation. The original baseline and official completion evidence are still required.

The 11 new archive tests are synthetic; overall research regression suite: 34 passing (25 market-lab tests plus 9 P3c tests). The actual known public Kalshi game archive request was inaccessible through the available research web access; Polymarket's specific winner asset ID was not independently verified. Checked-in report examples lack the necessary independently verified freeze/result/paired archive evidence; public track record aggregates are not individual original predictions. Customer report access has not been bypassed. No actual historical archive response is claimed, and the real matched sample remains zero.

## Evaluation protocol

Freeze a cohort list and model version before examining holdout results. Start with completed binary whole-game winner markets in NHL, NBA, NFL and MLB; no drawn, void, postponed, abandoned or exceptional settlements. No UFC, tennis, regulation-only hockey, spreads or props until their settlement definitions have separate validation.

For every event, retain the canonical event ID, exact participant IDs and names, league, original kickoff UTC, selected participant, exact full-game rules, immutable pre-start IMD forecast and forecast freeze, and the later official completed result. For both external observations retain the exact provider market ID, verified identity and side, market rules link, observation time, source link and SHA-256 of the preserved source capture. Record human review of both archived timestamp and rules. Those flags are assertions from a reviewer; the module does not independently authenticate provenance.

Only score rows with the same event, same outcome, same effective settlement, and both external observations in the 30-minute interval ending at the original forecast freeze. Reject duplicates, reused market IDs, missing times, results known before the game, and noncomparable forecasts. Keep all eligible baseline rows in the coverage denominator; paired scores compare all methods on exactly the same subset. Report rejected input reasons, baseline coverage, paired coverage and per-league results.

Research hypothesis: compare the original Swarm forecast, the two market-derived estimates, and a fixed, exploratory mixture (50% baseline, 25% each additional source). The weights are a local research choice, not tuned or validated. Score against the official later result using Brier score and logarithmic loss (smaller is better). This is a retrospective statistical evaluation, not a system for selecting or placing wagers.

Preliminary review gate: at least 100 paired complete events, 80% baseline coverage and paired coverage, frozen plan timestamp before holdout, historical rather than synthetic data, and improvement against all three individual baselines on both scores. The thresholds are provisional engineering requirements, not a statistical significance claim; an independent audit must verify timestamp provenance, sampling, rule identity, calibration, uncertainty intervals, outcomes and stability by league on a later untouched sample. Even passing this mechanical gate cannot enable production; `productionEnabled` is always false.

The synthetic test fixture has 120 rows and proves arithmetic, date validation, identity matching, missingness and reporting; it proves **no real forecasting benefit**. Tests also ensure invalid/oversized responses, rate limiting, wrong sides, stale observations, invalid dates, voids, shifted starts, wrong model versions, duplicated events and incomplete source review fail closed. As of 24 December there are zero fully matched real historical rows supplied to this pilot. No claim of a measured accuracy gain is made.

## Before production

1. Build a prospectively frozen, permissioned evaluation cohort with public source captures and immutable original Swarm predictions (no paid jobs triggered by this pilot).
2. Validate the historical price archive adapters with actual responses and retain original evidence. Confirm applicable data usage terms and coverage for the intended deployment.
3. Perform the paired evaluation and independent review, including sample uncertainty and ambiguous/missing data. Only consider production after a defensible improvement on unseen events.
4. Keep the current production site unchanged until then. A later separately reviewed change would integrate research context and report presentation while preserving the native payable flow and forecast provenance.

## Follow-up: published Swarm study (24 December)

[Full report](https://github.com/Identity-md/research/blob/main/jobs/9a690dbd-958f-4639-9b5c-62b73f375d59/files/artifacts/goal/writeup/report.md) (Git blob `1602fe19316aed079f0683b0aef5eab33c2eb461`). The study reports 704 lag-tier games, 356 holdout, zero strict matched games, and zero independent original IMD predictions in its bounded search. No reliable incremental improvement was demonstrated for any tested signal. NFL model results are quarantined for a failed freeze; injury/lineup inputs were not tested. The fixed mixture in this pilot is a synthetic research hypothesis only, not a validated model.

A worker-reported issue with Polymarket price history suggests resolved prices may appear stamped pre-event. This has not been independently reproduced here. Out of caution, the existing historical Polymarket capture and legacy archive audit are disabled; known price-history sources are excluded from the comparison even if review flags were supplied. Metadata discovery is unchanged. Trade evidence or prospective observations require a separately reviewed method; do not treat previous archive tests as live evidence. The Kalshi path remains research-only.

Next engineering milestone: permissioned prospective shadow records, with exact original probability, model version, event ID, market terms and cutoff, observation/receipt times and raw evidence hash; retain private report material privately and timestamp only non-identifying salted commitments independently. Join official grades after completion. Collect matched, contemporaneous two-sided market references; separate the market baseline from IMD probabilities. Do not change the production payer flow or deploy market-derived predictions until independent holdout evidence supports the change. Proposed gates are not a claim of validity.
