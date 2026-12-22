# Prediction grading and calibration integrity

The reliability release repairs two reproduced measurement defects without changing the Swarm's original selections, alternatives, probabilities or confidence.

## Draw-refund moneylines

Previously, a completed team-sport tie could be graded as a loss even when the delivered rule explicitly refunded a draw. Final-result and regulation-only winner grading now honors an unambiguous draw-refund rule and records a void. A regulation tie remains a void even if overtime produces a winner. Ordinary three-way team/draw selections retain their existing grades. Conditional, conflicting or unsupported refund rules require manual review.

This concerns prediction statistics only. It neither settles bookmaker wagers nor sends blockchain transactions.

## Binary calibration

Track Record and report cards now use the same `isBinaryPick` classifier. It reads the original canonical forecast and exact matching outcome's settlement distribution, independently of whether its quote is current, stale, unsourced or absent. Outcomes with positive push, half-win or half-loss probabilities are excluded from win/loss-only calibration. A pure win/loss forecast remains eligible; a different outcome's settlement cannot be borrowed.

## Verification

`web/tests/settlement-integrity.test.mjs` adds seven offline behavioral regressions, including 12 combinations of nonbinary settlement splits and quote availability. The report gate passes 108 tests. The complete website release build passes 248 tests, with two pre-existing skips, followed by TypeScript and Vite.

These repairs improve the correctness of published performance and the feedback used by research. They do not demonstrate a higher future prediction win rate. That requires evaluation of forecasts recorded before their events against subsequent results.
