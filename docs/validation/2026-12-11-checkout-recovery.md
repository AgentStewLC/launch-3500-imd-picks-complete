# Checkout recovery repair — December 11, 2026

## Scope and evidence

A customer reported a failed Ethereum checkout interaction. The supplied wallet screenshot identifies the existing IMD PICKS checkout contract but abbreviates the transaction hash. The complete transaction has not yet been identified, so this release does **not** claim to establish the cause of that particular attempt.

Read-only production checks found the active settlement service healthy and accepting requests. A targeted source audit and mocked-provider reproductions established separate checkout defects:

- A submitted transaction hash was lost when receipt polling failed or a mined transaction reverted.
- The ordinary IMD checkout could allow another submission after a receipt timeout, before the first payment had resolved. The contract prevents a second successful charge for the same order, but a duplicate transaction can still waste network fees.
- A successful replacement receipt returned the originally submitted hash, which could point report recovery at the wrong transaction.
- Successful receipts were not checked against every field of the intended research order.
- Some failures claimed that nothing was charged, without distinguishing IMD payment from Ethereum network fees. RPC transaction rejection could also be mislabeled as the customer declining a wallet request.

## Changes

The checkout preserves submitted payment and approval references, reconciles unresolved transactions before allowing another submission, and exposes a transaction-status action and explorer link. Recovery is scoped to the wallet and order and checks the original submitted request.

Payment preparation now estimates gas for the exact simulated request and supplies a 20% rounded-up margin, bounded by the current block gas limit. An invalid or unavailable estimate stops submission. This is a preventive improvement; gas exhaustion has **not** been established as the cause of the reported attempt.

Receipt validation checks the purchase customer, client order ID, event count, price and body hash. Approval recovery checks the token, owner, checkout spender and exact allowance. A replacement is accepted using its actual mined hash only when its event matches the intended action. Unresolved or unmatched outcomes remain visible rather than being treated as success.

The original checkout contract, token, payment recipients, pricing tiers and research request remain unchanged. The shared report fixes deployed on December 8 are retained.

## Verification

The release adds offline regressions for gas preparation, receipt failure and recovery, replacement matching, pending-payment persistence and RPC error classification. The report and checkout regression groups are required before every production build.

- Report regression group: **61 passed**.
- Checkout, pricing, wallet, network and conversion group: **56 passed, 2 skipped**. The skips require Foundry and an Anvil mainnet fork; neither was available. This group includes **29 new checkout regressions**.
- TypeScript and the Vite production build: **passed**.
- Independent review of SDK, UI integration and stale-checkpoint handling: **passed**.
- New recovery translations: **21 keys in all 10 non-English locales**, with dictionary integration and placeholders verified.
- Pricing, network and wallet tests now bundle TypeScript with the existing esbuild dependency, preserving their assertions and supporting the hosting runtime's Node version.

Validation results and production deployment evidence are recorded in the release pull request.

## Limits

- The full failed transaction hash is still needed to retrieve its actual receipt, gas consumption and revert details.
- No transaction was signed or broadcast and no paid research job was launched during this repair.
- Wallet-native atomic conversion bundles retain their existing bundle-status handling; the new transaction-hash recovery applies to ordinary approval/payment and the sequential conversion path.
- Cross-tab exclusion uses the browser's Web Locks API when available. The fallback prevents simultaneous actions in the same page and reconciles known stored hashes; it cannot provide an atomic lock across separate tabs on browsers without Web Locks.
- The separate legacy settlement Worker is not redeployed by this frontend release.
- The repository-wide translation audit has pre-existing missing entries. New recovery messages are checked in all ten supported non-English locales; this release does not claim to complete every historical translation.

## References

- [Checkout SDK before this repair](https://github.com/AgentStewLC/launch-3500-imd-picks-complete/blob/c182a0853d3e507f1048b6c7dd663667e95cc06d/web/src/engine/checkout.ts)
- [Viem: contract simulation](https://viem.sh/docs/contract/simulateContract)
- [Viem: contract gas estimation](https://viem.sh/docs/contract/estimateContractGas)
- [Production service health](https://imd-picks-settlement.shytoshisotama.workers.dev/health) and [capacity](https://imd-picks-settlement.shytoshisotama.workers.dev/capacity)
