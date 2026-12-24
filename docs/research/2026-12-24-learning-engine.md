# IMD PICKS Learning Engine — private shadow ledger prototype

## Scope and status

A separate Node research module records original full-game binary home-win probabilities for NHL, NBA, NFL and MLB, preserving exact event/participant IDs, scheduled start, original freeze, model version, rules and a digest of original evidence. It does not alter the public app, reports, checkout, forecasts, odds, wallets, or matchmaking. No live collector, external timestamp provider, production key, private customer reading or automatic grading is installed. Zero real independently witnessed forecasts have been collected. The 13 tests use synthetic results and locally generated test-only signing keys.

The public Swarm study reported 704 lag-tier events, 356 held-out, but zero strict matched observations and no independently timestamped original IMD forecasts. It did not validate incremental predictive weights. This prototype addresses record integrity, not prediction accuracy. [Study](https://github.com/Identity-md/research/blob/main/jobs/9a690dbd-958f-4639-9b5c-62b73f375d59/files/artifacts/goal/writeup/report.md). The quarantined Polymarket retrospective price history remains disabled.

## Private record and witness interface

Use Node 22+. From repo root:

```sh
node --test web/tests/learning-ledger.test.mjs
node web/research/learning-ledger-cli.mjs seal FORECAST.json NEW-PRIVATE-SEAL.json
node web/research/learning-ledger-cli.mjs commitment PRIVATE-SEAL.json
node web/research/learning-ledger-cli.mjs evaluate BUNDLE.json PINNED-WITNESS.json
```

FORECAST fields: league, eventId, homeId, awayId (canonical sport-provider IDs, not customer IDs), start, freezeAt (canonical UTC milliseconds), modelVersion, rules (exact completed-full-game-winner-including-overtime-if-applicable), homeProbability (original value 0–1), originalEvidenceSha256. No customer identifiers or private report contents in the schema. Adapt only from a permissioned original forecast, never reconstruct missing probabilities or derive a supposed original from a later report. Sealing refuses times at/after scheduled start and refuses future original forecast dates. New files are written exclusively, mode 0600; files can still be edited by their owner, so local storage is not a trusted timestamp or append-only database.

A seal retains a 256-bit per-record random salt and SHA-256 of canonical sorted-key JSON. Only version and commitment leave the private environment. Never publish the salt, raw report, user data, or individual forecast. A witness must be separate from IMD, use its own accurate clock, sign canonical sorted-key JSON UTF-8 of {version, commitment, witnessId, witnessedAt} with Ed25519, and return those fields plus standard base64 signature. No witness signing service or key is included. The verifier accepts only an operator-pinned witness ID and public PEM from a separately trusted configuration, not an arbitrary receipt-supplied key. Signing a commitment attests to possession of it by the witnessed time only; it does not prove the source made an accurate forecast. Review witness independence, clock discipline, key rotation/revocation, uptime, and data policy before selecting a real service. Existing blockchain report delivery evidence may be investigated with authorized access to determine whether it independently binds exact original report bytes before play; it is not presumed to do so.

BUNDLE fields: mode (synthetic or shadow), asOf, cohort (expected {league,eventId,start} for each event), records (objects {sealed,receipt,result}). Results require exact identity, originalStart, actualStart, scheduleUnchanged, completed status, finalAt, integer homeScore/awayScore, winnerId, official source URL, raw evidence SHA-256, reviewer assertion. Grade only completed compatible binary outcomes, after actual start, with receipt before actual and original scheduled start. Exclude voids, ties, changed schedules, contradictory scores, mismatched teams, missing evidence and duplicate events. Schedule and official source authenticity remain manual review requirements; host allowlist and digest alone are not proof. Coverage denominator is the supplied expected cohort, NOT independently registered by this prototype. A future separate pre-event cohort receipt is necessary for confirmatory evaluation.

The evaluator reports aggregate Brier, clipped log loss, reliability bins (rates withheld below 100 records), missingness and by-league/by-model-version summaries. Pooled metrics are descriptive; do not compare model versions on different populations. No per-event data shown on the public preview. It returns false for production activation, actual accuracy validation, independently registered cohort and source authenticity even if mechanical checks pass. No training, adjustment to probabilities, or wagering actions. Exact market comparison is not implemented here: prospectively capture time-aligned two-sided market references on identical rules and preserve receipt and source timestamps, then compare paired rows using an independently frozen cohort, chronological holdout and review.

## Next integration steps (not deployed)

1. Review current authorized report/settlement path and define the earliest immutable original prediction event. Do not bypass report privacy. A consented shadow job must emit a minimal event record and preserve original report bytes separately in protected storage.
2. Select an independent witness or equivalent audited public timestamp mechanism with verifiable receipts and known costs. Run a dry capture/replay drill before activation; protect private data and keep commitments opaque. Do not create credentials or start paid work as part of this module.
3. Provide independent pre-event cohort registration, authorized durable append-only storage and automatic official score joins with verified identity, rule version, start/finish and corrections. Track missingness, receipt failures and feed errors.
4. Measure 100 or more distinct strictly matched events with coverage and independent evidence; compare against the fixed market benchmark on the same events. Longer time-block and independent holdout requirements in the study remain necessary. Do not advertise precision gains until validated.
5. Integrate only independently validated improvements after regression testing production payments and report delivery. Keep safe fallback and rollback.
