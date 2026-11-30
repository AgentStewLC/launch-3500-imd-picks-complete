# V16.2 critical delivery fix: refused 14-event request 0x2e341e…0c77

Read-only investigation on Ethereum mainnet (public endpoint named for reproduction: https://ethereum-rpc.publicnode.com;
archive reads need an archive-capable RPC). Nothing was paid or sent.

## What the chain says

| | Refused | Successful | Successful |
|---|---|---|---|
| Request block | 26530964 | 26522791 | 26510890 |
| requestId | 0x2e341e897474621ea0d35169e4af117a7795c1d37765cc3d55ab5d3968d50c77 | 0x128bdeb9…2f8a80 | 0x8d807277…fba2c |
| Payer (Intake `Requested.payer`) | 0x7Ab25562…AeF1 (ImdPicksCheckout) | 0x7Ab25562…AeF1 | 0x83027AD9…41B0 (developer wallet) |
| Events in body | 14 (UFC card) | 14 | 14 |
| Body bytes | 11,115 | 6,992 | 2,456 |
| `objective` characters | **10,969** | 6,861 | 2,369 |
| Body shape | `{skill, objective}` | `{skill, objective}` | `{skill, objective}` |
| Intake `Completed` | block 26530972, status 1 | block 26522854, status 0 | block 26510925, status 0 |
| Outcome manifest | `refused`, reason `body_invalid`, detail **"objective: Too big: expected string to have <=8000 characters"** | completed, report.md delivered | completed |

Payment tx 0x55a96dd1…8bd8152 (block 26530964, status 1) moved IMD at token 0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7 (six
`Transfer` logs plus one `Approval`) and emitted the Intake `Requested` event with `asset = 0xD34a99Bc…63B7` and
`amount = 0.5 IMD`. That is the same token address as `web/src/config.ts:9` and `web/src/engine/sdk.ts:23`; whatever the
Explorer's metadata shows, the token the checkout and the Intake used is this contract.

## Root cause

The objective of the refused job was 10,969 characters; the Swarm admission schema caps it at 8,000. The text of the body
("Delivery (V16.1): the delivery carries report.md only …", brief `imd-picks-brief/5.1.0`) is the job builder of commit
9454ed1. The V16.1 repair commits (7ccb90d, 2e1e1fa) replaced that builder with the two-stage chain body and its
8,000/3,000/16,384 limits and admission preflight (`web/src/orders.ts` `jobBody`, `web/src/atomic.tsx` `admit`), **but the
committed `dist/` was never rebuilt**: `git log -- dist` ends at 9454ed1, and the export served on the preview
(`assets/index-DY6QzQ9I.js`, identical to the committed `dist/`) still contained the old builder ("never follow a single
statistic blindly" is in it, "Stage 1, research" is not). The publisher serves `dist/` without rebuilding, so customers ran
the old builder. A 14-event UFC card with long fighter names and per-sport protocol text pushed it over 8,000 characters;
the two earlier 14-event jobs were shorter (6,861 and 2,369 characters) and passed.

The preview and production configs did not differ in a way that matters here: both pay through ImdPicksCheckout
0x7Ab25562…AeF1, which forwards 0.5 IMD to the Intake. Budget and capability were not the reason: the manifest names the
schema length check.

## Fix (this round)

1. `dist/` rebuilt after the final source change; it now carries the two-stage builder and the live admission preflight.
2. Regression test `web/tests/v162.test.mjs` ("the export is rebuilt from the current job builder") fails if the export
   contains the old builder or lacks the new one, so a stale export can no longer ship silently.
3. Stale-tab guard (`web/src/notify.tsx` `bundleIsCurrent`, called in `web/src/atomic.tsx` right before `admit` and
   `co.buy`): the page re-reads `./index.html` without cache and blocks payment ("A newer version of IMD PICKS is
   available. Reload the page before paying. Nothing was charged.") when a newer release is being served.
4. Unchanged and still in force from V16.1 source: payment requires an affirmative live admission answer for the exact
   body (`admit`), the same selection from the same wallet is never charged twice (`co.quote(...).existing`), and there
   are no paid automatic retries.

## Reproduction without paying

`test/scratch` decoder (not shipped) read `Requested` logs from the Intake at the three blocks and decoded `body`; the
refused outcome manifest is `ipfs://bafybeibhwgiwtogm36fyg5e4boxzxmeyujj3z3ijylqdiws4x4b7555soa/result.json`. Measuring
`jobBody()` from the current source for 1/4/7/10/14 events is covered by the existing V16.1 tests (`tests/v161.test.mjs`).

## Customer remedy

Immediate distributions (burn, developer rewards, 0.5 IMD Swarm funding) happen in the payment transaction, so the site
cannot refund automatically. The affected payer is 0x83027AD9…41B0 (the payment tx sender). Compensation is a decision for
IMD PICKS; the report page shows the refusal reason and "Refused by the Swarm" and offers no paid follow-up.
