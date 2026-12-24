# Market Learning Audit — research branch only

This private, local, retrospective evaluator extends the chain evidence pilot with **separate** full-game winner and original primary-market scoring. It reads one finalized dual-provider receipt per explicitly authorized delivery, verifies the exact original manifest and report bytes once, then applies the existing reviewed-event and official-result gate for every record. It neither discovers nor retrieves reports, submits transactions, places trades or bets, changes reports, fits a model, nor imports production code. The supplied expected cohort is not independently registered and reviewer assertions are not independently authenticated; all release/accuracy flags remain false.

## Supported primary contracts
- The original declared moneyline must match the reviewed full-game winner contract.
- NHL score-grid half-goal puck lines, full-game totals and team totals; NBA full-game half-point spreads and totals/team totals. Score-based terms require exact explicit overtime and (for NHL) shootout treatment; team names/labels are exact. Handicap sides must be complementary and the original signed market line must match the visitor side. Any unsupported settlement, line, push, half outcome, ambiguous identity or contradictory original outcome is excluded rather than guessed.
- All primary markets require a separately reviewed original primary market/outcome ID. They are evaluated only for fixtures that also pass the strict original winner and final-result gates. This is a deliberate pilot limitation: soccer, UFC, boxing, unsupported pushes, quarters and props are not silently scored.
- Private aggregate counts, coverage, Brier, clipped log loss, and neutral 50% comparator are provided. A 50% winner forecast is counted as no directional decision. Primary correctness is the observed win of the original selected outcome, not the highest-probability winner, wager outcome or return. Group samples are explicitly reported and small groups are descriptive, not ranking or wagering advice. No prices or ROI are inferred.

## NFL three-outcome extension
- Only explicit full-game overtime-inclusive moneylines with a final tie as push, exact original win/loss/push probabilities, zero half outcomes and complementary sides are accepted. A final tied score must have a null winner.
- Original primary moneylines, complementary explicitly labeled point spreads and half-point game totals with exact supported settlement are scored separately as win/loss/push. Integer spreads can push; half-point spreads and totals cannot. Mismatches are excluded; no normalization or post-event reconstruction.
- The NFL metrics use the sum of three squared errors and a uniform 1/3 baseline, not the binary Brier score. Binary and ternary counts are distinct; eligible and coverage totals include both. Keep the pilot thresholds separate; neither authorizes fitting.
- Recognize canonical sport/league ESPN event IDs only for the corresponding league, and retain existing exact identity, chronology, receipt and artifact gates.

## Original best alternative
An optional alternativeReview uses the same exact marketId/outcomeId/identityAndRulesReviewed shape as primaryReview. Only the original, uniquely lowest numerical rank in the alternatives array is eligible, and only if its market differs from the primary. No alternative is inferred from other market probabilities. Its scores and coverage are separate from Best Picks, including NFL ternary scores, and an invalid or absent alternative does not disqualify the primary or winner. The same strict evidence and supported settlement gates apply.

## Official NFL gamebook evidence
Versioned gamecenter PDF URLs on the NFL's official static host are admissible only on the fixture UUID PDF route (HTTPS, no query or credentials). Different publication versions and page fragments of a gamebook UUID count as one source. Record the exact source document bytes and SHA-256, observed kickoff, published elapsed duration and the precision of the derived finish; do not invent second-level precision. The actual start must be consistent with the independently reviewed schedule, and the original chain commitment must precede it. Indexed excerpts without downloaded source bytes are observations for review, not strict promotion evidence.

## Running
```sh
node --test web/tests/learning-chain-evidence.test.mjs
node web/research/learning-market-audit-cli.mjs PRIVATE-BUNDLE.json
```
PRIVATE-BUNDLE JSON is supplied locally by an authorized operator, not committed or uploaded. Top-level exact keys: mode (shadow/synthetic), asOf (canonical UTC milliseconds), cohort (up to 140 expected fixtures: fixtureId, league, eventId, start), deliveries (up to 10: input {requestId,txHash}, resultPath for original manifest/direct JSON, reportPath for exact original report or null for direct JSON, records up to 14). Each record has fixtureId (stable official fixture ID, manually mapped and unique), review (existing winner review), result (existing reviewed official score with actual start/final timestamps, official per-game HTTPS source and bytes hash), primaryReview (marketId, outcomeId, identityAndRulesReviewed or null). Paths are local explicit inputs; the program does not fetch manifest/report artifacts. Use one fixture and one delivery per event; duplicate fixture/event IDs, transactions, and official source paths fail closed. Alternate source aliases or mislabeled IDs require independent deduplication review. Missing expected records count in coverage; unknown primary terms count separately.

## Release policy
An initial descriptive pilot requires at least 100 distinct strict matches, not a threshold that proves model improvement. No calibration can be fitted or applied by this module. Before a separate candidate is trained or used, register the cohort and baseline independently before outcomes, split chronologically, keep a sufficiently sized untouched test set per intended league/market, compare on identical fixtures and rules with no look-ahead, report calibration and paired market-reference performance, and review uncertainty, coverage and drift. Do not optimize on the first historical bundle. Production and payments remain untouched.

Synthetic tests cover exact original primaries, complementary handicap/total decisions, push and label rejection, original selection mismatch, one RPC quorum per delivery, duplicates, missing evidence and late results. A separately permissioned local pilot has exercised the real chain-to-result path; no private sample, identifier, result, probability, manifest, or user-specific performance metric is present in this repository.

## Prospective paired calibration gate (separate from retrospective scoring)
The new holdout CLI commits to one exact future cohort, one league/winner contract,
two distinct model versions and artifact SHA-256 digests, a training evidence
digest, and a training cutoff. An independently pinned Ed25519 witness must sign
the commitment before every fixture's scheduled and actual start. Both original
and candidate forecasts must have their own witnessed, salted seal, match the
registered fixture, participants, rules, version and model digest, and precede
actual kickoff. Duplicate event or official result sources fail closed. Missing
or invalid pairs remain in the denominator. The module also supports the NFL
home/away/tie contract and canonical league-specific scheduler IDs; binary
ledger metrics cannot absorb ternary records. The old binary ledger remains
backward compatible.

Evaluate privately:
```sh
node web/research/learning-holdout-cli.mjs commitment PRIVATE-PLAN.json
node web/research/learning-holdout-cli.mjs evaluate PRIVATE-BUNDLE.json PINNED-WITNESS.json
```
Plan fields: version ("imd-picks.holdout/1"), mode ("synthetic" or "shadow"),
league (NHL/NBA/NFL/MLB), rules (existing full-game binary rule, or existing NFL
three-outcome rule), baselineVersion, candidateVersion, baselineModelSha256,
candidateModelSha256, trainingEvidenceSha256, trainingCutoff (UTC milliseconds),
cohort (unique eventId, homeId, awayId, start). Bundle fields: plan, registration
(signed witness receipt over the domain-separated plan commitment), asOf,
records (eventId, baseline and candidate each with sealed/receipt, and reviewed
result). Both forecast seals must include modelArtifactSha256. Keep all of
these private; only opaque commitments may be sent to the witness.

Brier is normalized to half the sum of squared class errors for both binary
and ternary holdout comparisons. Log loss is clipped for finite scores. Class
reliability bins report sample counts and suppress rates below 100 observations.
The pilot requires complete coverage, at least 100 fixtures, at least 20 UTC
days, lower paired event-weighted Brier and log loss, and a negative conditional
one-sided 95% upper bound for equal-day-weighted Brier differences. The bound
uses Hoeffding under an **unverified independence-between-days assumption**;
it does not establish significance if days are dependent, and is not adjusted
for repeated tests across cohorts or models. No automatic promotion, training
or calibration is enabled, even for an excellent synthetic or shadow result.
Real independent model execution, training cutoff, data provenance, source
bytes, cohort selection, witness key custody and multiple-testing review are
still required. A signed plan is not proof that the asserted training and
model bytes were used. Do not fit a candidate to the same historical sample
and then call it a holdout.

For official NFL static/CDN and GSIS gamebook minute-level observations, a
reviewed result may explicitly add timingPrecision "minute-conservative-bounds".
In that case actualStart is a conservative earliest bound (reported kickoff
minute minus one minute), and finalAt a conservative latest bound (reported
kickoff plus published duration plus two minutes); both must be whole-minute
UTC timestamps. Keep the original reported minute, duration, exact PDF bytes,
digest, and identity/score review privately. These bounds only enforce
chronology; they are not second-precision actual times. The evaluator cannot
independently prove the reviewer derived them correctly.

Official NHL Game Summary HTML at the exact per-fixture NHL score-report route
may also use the minute-bounds format. Use reported start minus one minute and
reported end plus one minute, resolving the arena's time zone and local date
against the official schedule. Preserve the complete source bytes and hash.
Exclude unresolved schedule/time-zone discrepancies rather than coercing the
reported time to match the forecast.

## Isolated retrospective temperature experiment and UEFA prospective contract
The historical evaluator now computes an aggregate, descriptive temperature
experiment on the exact rows that passed its original-byte and reviewed-result
gates. Rows are grouped by league; any row without valid chronology for the
experiment cannot be used for fitting. The pure experimental function accepts
only coherent binary or three-outcome probability vectors, unique fixtures,
and explicit start, freeze and final timestamps. It does not itself authenticate
its inputs. A fixed chronological split uses the first 60% of distinct scheduled
UTC days for potential training and the remaining days for evaluation.
Only outcomes finalized strictly before the earliest evaluation forecast freeze
are eligible for training. At least six training and four evaluation fixtures
and two distinct days are required even for this descriptive exercise.
A fixed grid of temperatures (1, 1.25, 1.5, 2, 3, 4) applies a power transform to
the original probability vector followed by normalization; the temperature is
selected only by training mean normalized Brier plus 0.005 times squared log
temperature. Temperature 1 is identity; this experiment can soften but never
sharpen forecasts or invent a positive probability for an originally impossible
outcome. The later sample reports paired Brier/log loss against identity and
uniform probabilities. No held-out scores affect model selection. No model
artifact or event-level outputs are exported. The historical sample was already
examined and is not a preregistered test; this experiment never authorizes a
real candidate model, production fitting, or calibration activation.

The prospective witness/holdout ledger also accepts league UEFA with the
explicit "completed-soccer-regulation-home-away-draw" contract, three class
probabilities, and a reviewed per-match official UEFA competition URL. The
result must explicitly attest score scope "90-minutes-plus-stoppage-excluding-extra-time-and-penalties";
a regulation draw remains a draw even if the match subsequently has a winner.
Other scopes, missing scope, and non-match sources are refused. This support
is tested synthetically, not a historical soccer result import or independent
source authentication. Historical soccer extraction remains disabled until
exact original three-way market mappings and official timing/result evidence
are reviewed.

The prospective evaluator additionally reports the fixed uniform comparator;
both Brier and log loss must be strictly better than uniform before further
review. Better-than-original alone is not sufficient. This is a conservative
sanity gate, not evidence of economic value or a guarantee of accuracy.

## Original score-only selections

Some historical reports contain an original primary score market without any
winner forecast. An explicitly reviewed record can now include `scoreOnly: true`
and a fixture review pointing to its original primary market, with no outcome
mapping for an invented winner. In a single delivery all records still share the
fresh finalized RPC quorum and exact original artifact verification. Official
result identity, timing, completed score, and score scope are required before
grading. For recognized narrow full-game settlement phrases the evaluator admits
half-point/half-goal game totals, team totals, NHL puck lines and NBA/NFL point
spreads. It requires opposing coherent probabilities, an exact original primary
or uniquely highest-ranked alternative, exact opposing team/line labels (or
unambiguous leading participant-name prefixes), and a non-push half line.
Uncertain terms, regulation-only or half-win settlements are not admitted.
Named full-game winner settlement phrases from older reports are recognized
only through an exact league-specific period/terms allowlist; all original-byte,
identity, chronology and probability checks remain in force.

Score-only rows never enter the winner or temperature-fitting ledger. The
separate score-only result gives the number of explicitly submitted score-only
records, exclusions, and descriptive Brier/log loss and reliability summaries
for original primary and alternative selections by league and market. It is not
a completeness assertion for all possible score-only records in the archive.
Primary and alternative are separate, not independent fixtures. Do not combine
a report's outcome with another report for the same fixture in a model test.
A historical audit of the same fixture from a different delivery is a separate
sensitivity review, not another independent match. No prices, ROI, live
calibration, checkout, payment, scheduling or production path is changed.

## Customer-facing prompt and report-fidelity candidate

This follow-up uses the existing three-stage chain, its exact two named
artifacts, and existing quote/identity gates. It adds the omitted alternatives
array to standalone customer-request JSON and clarifies that an alternative
must be distinct and supported or left as a gap. The richer mixed request
includes the selected sports' compact checks, official status/lineup evidence
and independent corroboration; if the payload is too long the bounded compact
fallback still preserves exact customer fields, sources and forecast-only
rules. Scheduled reviews explicitly ask for a distinct runner-up or gap.
Historical aggregate feedback is descriptive only: small samples, percentages
outside 0–100 and ambiguous duplicate group summaries are omitted. No
historical model or probability adjustment is enabled. The report projection
suppresses exact duplicate market/outcome references without substituting an
alternative, and discloses this in a note; the original report remains intact.
These are structural and evidence-handling improvements, not evidence that
the forecasting model has become more accurate. No paid Swarm run was used.
The changes are candidates on the research branch, not a production release.
