# IMD PICKS V10: payment distribution report

Scope: payment distribution and the components that depend on it. Customer prices are unchanged from V9: 1 IMD for 1–4
events, 1.5 IMD for 5–9, 2 IMD for 10–14, plus gas. Design, sports, languages, intelligence, learning, reports and
infrastructure are unchanged. Nothing was deployed, signed or sent. Payment stays paused (`PAID_RESEARCH_OPEN = false`,
and no `VITE_IMD_ESCROW` is set).

## 1. Pre-implementation check: does 0.5 IMD fund complete Swarm research for up to 14 events?

**Result: yes, nothing blocks it.** Read on Ethereum Mainnet at block 26,517,065 (public endpoint of record:
`https://ethereum-rpc.publicnode.com`):

| Fact | Value | How |
|---|---|---|
| Intake `priceOf("job.open@job-1", IMD)` | `500000000000000000` (0.5 IMD) | `cast call 0xa43e…DE82 "priceOf(bytes32,address)"` |
| IMD `decimals()` / `symbol()` | 18 / `IMD` | `cast call` |
| Intake `callbackGas()` | 200,000 | `cast call` |
| Intake `payTo()` | `0x4e0fA57Bde726079356537E2F34d671E9F41ADbc` | `cast call` |
| IMD at the burn address `0x…dEaD` | 875.58 IMD | `balanceOf` |

- **The Intake sells one job at a flat price per action and asset.** `priceOf(action, asset)` takes no body size or
  event-count input, so a 14-event job and a 1-event job cost the same 0.5 IMD. The full price is paid, so the job is
  completely funded at every tier.
- A 14-event body measures 7.1 KB, inside the Intake's 16,384-byte limit (`test_fork_gasFigures`). The fork tests
  open real Intake jobs for 1, 5, 12 and 14 events with exactly 0.5 IMD (`test_fork_V10_tiers_realIntake_settle`,
  `test_fork_V10_tier3_failure_refund`).
- **Depth is set by the brief, not by an overpayment.** V9 sent 0.75 or 1 IMD for larger tiers, but the Intake
  charges 0.5 per job, so the extra amount did not buy plane-guaranteed depth. The V10 job brief still asks for
  standard, extended or deep research by tier (`web/src/orders.ts` `fundingLine`), and states that the job is funded
  at the Intake's full price.
- **Residual risks (stated, not hidden):**
  - The Intake owner can change the price (`setPrice` is in the bytecode). If it goes above 0.5 IMD, `pay` reverts
    for every tier before any charge, and the site keeps payment closed.
  - How much compute the Swarm spends inside a job is not observable on chain. The report's agent list and the
    verifier gate are the evidence.

## 2. What changed

| Area | Change | Files |
|---|---|---|
| Escrow | `SWARM_SHARE = 5e17` for every tier. `splitOf(price)` = 0.5 Swarm, then of the rest 50% burn / 25% wallet 1 / 25% wallet 2, exact in wei. It reverts `NotATierPrice` for any other amount. New `distributionOf(events)` view. `pay` escrows `price − 0.5`. `settle` asserts burn + w1 + w2 == escrow. `ENGINE_VERSION = 10`. | `contracts/src/ImdPicksEscrow.sol` |
| Reserve | `TOP_UP = 5e17` for every tier (replaces `MIN_TOP_UP`/`MAX_TOP_UP`). `coverage()` returns the number of top-ups. The constructor requires ENGINE_VERSION 10 and `SWARM_SHARE == TOP_UP`. | `contracts/src/ImdPicksRefundReserve.sol` |
| Deployment | Reads back all three splits, `SWARM_SHARE` and `VERIFIER`. `deploy.sh` requires `VERIFIER_ADDRESS`. Fixed the outdated `DEPLOY_REFUND_RESERVE=true` instruction (the flag is `1`). | `contracts/script/Deploy.s.sol`, `contracts/deploy.sh` |
| ABI / SDK | ABI regenerated (75 entries). `EXPECTED.SWARM_SHARE` and `ENGINE_VERSION: 10n` are checked against a configured escrow. Reserve SDK verifies `TOP_UP`. | `contracts/abi/ImdPicksEscrow.json`, `web/src/engine/abi.ts`, `sdk.ts`, `reserve.ts` |
| Pricing mirror | `splitOf`, `refundCoverage`, `escrowRefundOf` and the load-time `checkTiers` proof follow V10. | `web/src/engine/pricing.ts` |
| Intake funding | The job brief's funding line states 0.5 IMD, the full Intake price. | `web/src/orders.ts` |
| Customer copy | Payment terms, How It Works disclosures and escrow status say "0.5 IMD pays the Swarm job, whatever the number of events" and "everything except the 0.5 IMD Swarm share is refundable". Five new strings in 9 languages. | `web/src/tiers.tsx`, `pages.tsx`, `escrow.tsx`, `web/src/i18n-ui/v14.ts` |
| Developer dashboard | `#/admin` (signed in) shows the per-tier distribution as three bar charts in IMD, derived from `splitOf`. Wallet rows show 0.125 / 0.25 / 0.375. | `web/src/pages.tsx` |
| Keeper / accounting | The reserve top-up message and test use the fixed 0.5 IMD. Accounting reconciliation is unchanged: paid = Swarm + burn + w1 + w2 + refunds + escrow. | `web/server/indexer.ts`, `indexer.test.mjs` |

Unchanged: the four-transfer legacy checkout (`checkout.tsx`) stays closed behind `PAID_RESEARCH_OPEN`. Its 1 IMD
legs (0.5 / 0.25 / 0.125 / 0.125) already equal the V10 tier-1 distribution.

## 3. Security properties kept

- No owner, admin, pause, upgrade, withdraw, sweep or setter, in either contract (`test_noAdminSurface`).
- Recipients are immutable compile-time constants. The verifier is immutable and can only pick settle-or-refund.
- No duplicate charge: the order id is bound to payer + client id + chain + contract (`OrderExists`). `expectedPrice` must equal the tier price. Approval is exact. There is no re-run.
- No refund race: before `deliverBy` only delivery or failure can happen, after it only a refund. Attestation is possible only inside `VERIFY_WINDOW`, refund of an unverified delivery only after it (`testFuzz_V8_settleXorRefund`, new `testFuzz_V10_refundPlusSwarmIsPrice`).
- No hidden fee: `splitOf` sums exactly to the price and refuses any other amount (`test_V10_splitOf_onlyTierPrices`, `testFuzz_V10_splitOf_rejectsNonTier`). `settle` re-checks the sum.
- Reentrancy lock, balance-delta checks on every transfer, no standing Intake allowance (invariant).

## 4. Verification (actual results, this round)

| Check | Command | Result | Log |
|---|---|---|---|
| Unit + fuzz (1000) + invariant (128 × 60) | `FOUNDRY_SOLC=<solc 0.8.28> contracts/test.sh` | **94 passed, 0 failed**. 5 invariants over 7,680 calls, 0 reverts | `docs/validation/contracts-test-results-v10.txt` |
| Mainnet fork, real IMD + Intake | `FORK_URL=… FORK_BLOCK=26517065 contracts/test.sh --match-path test/ImdPicksEscrow.fork.t.sol` | **10 passed, 0 failed**. Tiers 1/5/14 each fund 0.5 IMD and settle 0.25/0.5/0.75 burn and 0.125/0.25/0.375 per wallet. A 12-event failure refunds 1.5 | `docs/validation/contracts-fork-results-v10.txt` |
| Deployment simulation | `VERIFIER_ADDRESS=0x…0001 DEPLOY_REFUND_RESERVE=1 contracts/deploy.sh dry` | Pre-checks and read-backs pass. 4,326,784 gas | `docs/validation/deploy-dry-run-v10.txt` |
| Web/SDK/keeper tests | `cd web && node --test tests/*.test.mjs server/indexer.test.mjs` | **53 passed, 0 failed** | `docs/validation/web-tests-v10.txt` |
| Typecheck | `npx tsc --noEmit` and `npx tsc --noEmit -p server/tsconfig.json` | clean | none |
| Translations | `node scripts/i18n-check.mjs` | PASS: 643 strings × 9 languages, placeholders kept | none |
| Production build | `npm run build` | ok (one Vite chunk-size warning, as in V9) | none |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs` | **16/16 passed** at 320/390/1440 | `docs/validation/taste-results-v10.txt` |
| Browser interactions | Playwright script on the served `dist/` at 390 and 1440 | **36/36 passed** | `docs/validation/web-interaction-v10.txt` |

Independent verification of the three distributions: the same numbers are asserted separately in Solidity unit tests
(`test_V10_tier1_fourEvents_settle`, `test_V9_tier2_fiveEvents_settle`, `test_V9_tier3_fourteenEvents_settle`,
`test_V10_distributionOf_everyEventCount`), in the invariant handler's own ledger (`burnExpected`, `w1Expected`,
Swarm = orders × 0.5), on the real token and Intake on a fork, in the deploy script's read-back, and in the TypeScript
mirror (`tests/pricing.test.mjs`).

The dry run used `0x…0001` as a simulation-only verifier. A real deployment needs the requester's keeper address (see
`docs/ACTIVATION.md`).
