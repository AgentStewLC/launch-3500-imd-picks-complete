# Security review: ImdPicksEscrow and its integration (2026-11-28)

**Reviewer:** the worker who wrote the code. This is not a third-party audit, and an external audit is recommended before deployment.
**Scope:**
- `contracts/src/ImdPicksEscrow.sol` and `contracts/src/Interfaces.sol`
- the SDK (`web/src/engine/sdk.ts`), the checkout (`web/src/escrow.tsx`) and the indexer (`web/server/indexer.ts`)
- their interaction with the live IMD token and IdentityMD Intake v2

**Method:**
- line-by-line review against the verified Intake source (Sourcify) and the deployed IMD bytecode
- 36 unit and fuzz tests, 4 invariants (128 runs × 60 calls), and 4 mainnet-fork tests against the real token and Intake
- a 25-step end-to-end run of the SDK and indexer on a local anvil fork

**Result:** no open critical or high findings. Two high-severity design risks were found during the review and fixed before the final code (H-1, H-2).

## Findings

| ID | Severity | Finding | Status | Evidence |
|---|---|---|---|---|
| H-1 | High | **Funds stranded if distribution runs inside the Intake callback.** The Intake gives callbacks a fixed 200,000-gas stipend inside a `try`. A callback that did the three transfers and the string storage could run out of gas. `complete()` would still succeed, and the outcome would never reach the escrow. | Fixed. `onResult`/`onFailure` only record the status and hash (no transfers). The new permissionless `settle()` pays out. | `test_settle_exactDistribution` (delivered=true under 200k); `test_fork_realTokenAndIntake_settle` (real stipend) |
| H-2 | High | **Escrow locked forever when no callback arrives.** The Intake skips the failure hook when the writer sends empty args, the owner can lower `callbackGas`, and the plane may never complete a job. | Fixed. After `RESULT_TIMEOUT` (3 days) a running order is refundable to the payer, callable by anyone. | `test_failureWithoutArgs_noCallback_timeoutRefund`, `test_callbackStarved_timeoutRefund`, `test_refund_beforeTimeout_reverts_afterTimeout_ok` |
| M-1 | Medium | **Order-id squatting or front-running.** With a global client id, an attacker could take a customer's id first. | Fixed. `orderId` includes the payer, `chainid` and the contract address (no cross-deployment replay). | `test_orderId_boundToPayer_noSquatting`, `test_orderId_includesChainAndContract` |
| M-2 | Medium | **Stale callback.** A late result for a failed or refunded request could mark the order delivered. | Fixed. Callbacks act only when `requestId == order.requestId` and the status is Submitted. Anything else emits `CallbackIgnored`. | `test_staleCallback_forOldRequest_ignored`, `test_lateResult_afterTimeoutRefund_ignored` |
| M-3 | Medium | **Token behaviour drift** (a fee on transfer, a `false` return, an upgrade or hook). The IMD token has an owner. | Mitigated. Every pull and every payout is checked by balance delta. Calls are SafeERC20-style. A non-reentrancy guard covers every state-changing entry point. | `test_feeOnTransferToken_rejected`, `test_falseReturningToken_rejected`, `test_reentrancy_*` |
| M-4 | Medium | **Intake price change.** A price above 0.5 IMD would underfund the job, and a price of 0 means it is not sold. | Fixed. `pay` reverts before any charge unless 0 < price ≤ 0.5 IMD. Exactly 0.5 is always sent. | `test_intakePriceAboveShare_reverts_noCharge`, `test_intakeNotSelling_reverts`, `test_intakePriceBelowShare_stillFundsHalf` |
| L-1 | Low | **Standing allowance to the Intake.** | Fixed. The escrow approves exactly 0.5 per request, checks that exactly 0.5 left, and resets any remainder to 0. | invariant `invariant_noStandingApproval` |
| L-2 | Low | **Excessive customer approval.** | The SDK approves exactly 1 IMD and only when short. The contract pulls exactly 1 IMD whatever the approval. | `test_largerApproval_onlyOneImdTaken`, e2e "approveExact approves exactly 1 IMD" |
| L-3 | Low | **Settle with a reverting recipient** (for example if the token blacklists one). | The whole settle reverts atomically. The order stays Delivered and can be settled later. Nothing is half-paid. | `test_failedTransferToRecipient_revertsWholeSettle` |
| L-4 | Low | **Malicious escrow address in site config.** | `verifyEscrow()` reads every constant on chain and the checkout refuses any mismatch. The indexer exits on mismatch. | e2e "verifyEscrow refuses a wrong address" |
| I-1 | Info | **IMD sent directly to the contract is unrecoverable.** There is no sweep, by design: no admin path exists. | Accepted. | `test_noAdminSurface` |
| I-2 | Info | **Trust in the Swarm writer.** The Intake's writer decides success or failure. A compromised writer could release an order to settlement, or force refunds. This trust is inherent to the Swarm. | Documented. | – |
| I-3 | Info | **Swarm half not refundable.** The Intake forwards payment to `payTo` in the same call, and no refund function exists. Refunds return the escrowed 0.5 IMD. | Disclosed in the customer UI in 11 languages. | `render-escrow-results.txt` |
| I-4 | Info | **Superseded: there is no re-run.** Earlier drafts let a failed order re-run, either free (spending the escrow, so no burn or rewards) or customer-paid (1.5 IMD in total). Both broke the fixed price or the fixed allocation. `retry` is removed: a failed or timed-out order refunds 0.5 IMD, and any further research is a new 1 IMD order. | Fixed (review 10ae7931). | `test_failedOrder_cannotBeChargedAgain_byPayerOrAnyone`, invariant `totalPaid == orders x 1e18` |
| I-5 | Info | **Token owner.** IMD is an OFT with an owner who sets LayerZero peers, which affects cross-chain supply. It cannot move the escrow's balance. | Documented. | selector dump |

## Properties checked

- Exact distribution:
  - 1 IMD in
  - 0.5 to the Swarm treasury
  - on success: 0.25 to `0x…dEaD`, 0.125 to W1, 0.125 to W2
  - on failure: 0.5 back to the payer
- Invariants, over random sequences of pay, deliver, fail, settle, refund, time jumps, an attempted `retry` call and unauthorized calls (7,680 calls, 0 reverts):
  - `balance == totalEscrowed`
  - `totalPaid == swarm + burned + w1 + w2 + refunded + escrowed`
  - `w1 == w2`
  - `burned == w1 + w2`
  - recipient balances equal the counters
  - no Intake allowance left open
- No admin surface: no owner, setter, withdraw, upgrade or pause. All recipients and amounts are `constant`.
- Unauthorized access: only the Intake can call the callbacks, and no function can charge an order a second time (there is no `retry`). `refund` always pays the payer, and `settle` always pays the fixed recipients.
- Duplicate charges: a second `pay` for the same order id reverts (`OrderExists`), and the SDK detects this in simulation without gas.
- Malicious inputs: event counts of 0 and 15 or more, an empty body, a body over 16,384 bytes, unknown request ids and unknown orders all revert or are ignored.

## Not covered

- formal verification
- an external audit
- a gas-griefing analysis of the plane's writer
- behaviour after any future upgrade of the Intake address. The escrow hard-codes v2, so a new Intake needs a new escrow.

## Review round 2026-11-28: findings and fixes

| ID | Severity | Finding | Status |
|---|---|---|---|
| R-1 (10ae7931) | High | A recovered order cost the customer 1.5 IMD (paid re-run). | Fixed: `retry` removed. The reviewer's proof fails on the previous tree (1.5e18 != 1e18) and passes now. |
| R-2 (e94b6596) | High | Customer recovery read escrow events in one unbounded `eth_getLogs` range. | Fixed: `windowed` bounded reads, progress kept across retries (`indexer.test.mjs`: 10,000-block limit test). |
| R-3 (70e23bc0) | High | The indexer rejected the Swarm manifest's bare-hex SHA-256. | Fixed: `normHash` / `hashOk` (test: bare SHA-256 verifies, complete=true). |
| R-4 (949d4c5b) | High | `/accounting` served developer totals to anyone over HTTP. | Fixed: 403 for every caller. Operator CLI `--accounting`. |
| R-5 (98d6dc8d) | High | The verified archive could not be retrieved by the website. | Fixed: `/reports/<requestId>[/<artifact>]`, and the site falls back to it (`VITE_IMD_ARCHIVE_URL`) with hash checks. |
| R-6 (beac1770) | Medium | A paused checkout still offered a paid re-run. | Fixed by removal: no re-run control or function exists. |
| R-7 (516bc213) | Medium | The failure page offered actions its order did not allow. | Fixed: `EscrowAttemptStatus` reads the order. |
