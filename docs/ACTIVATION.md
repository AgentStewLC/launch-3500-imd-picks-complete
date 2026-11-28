# IMD PICKS V10: production activation guide

Payment stays **paused** until every step below is done and signed off. This repository deployed nothing and
sent no transaction. The guide is for the requester's separately authorized deployment. It supersedes the
deployment sections of `docs/OPERATIONS.md` and `docs/PAYMENT_ENGINE.md` where they differ. Those files
described the V7/V8 constants: a 1 IMD flat price, `RESULT_TIMEOUT`, no `VERIFIER_ADDRESS`, and
`DEPLOY_REFUND_RESERVE=true`. All of these are outdated.

## 1. What gets deployed

| Contract | Source | Constructor | Notes |
|---|---|---|---|
| `ImdPicksEscrow` (ENGINE_VERSION 10) | `contracts/src/ImdPicksEscrow.sol` | `verifier`: the archive keeper's address (required, non-zero) | No owner, admin, pause, upgrade, withdraw or setter. Token, Intake, burn address, both wallets, prices and split are compile-time constants. |
| `ImdPicksRefundReserve` (optional) | `contracts/src/ImdPicksRefundReserve.sol` | the escrow deployed in the same run | Separately funded. Pays a refunded payer the 0.5 IMD Swarm share once. No owner and no withdraw. |

### Fixed constants (read back by `Deploy.s.sol` after deployment)

| Constant | Value |
|---|---|
| Chain | Ethereum Mainnet, chain id 1 |
| `IMD` | `0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7` (18 decimals, symbol IMD, verified on chain) |
| `INTAKE` | `0xa43e6F75ee006411F79Ac1C84120606C2330DE82`, action `job.open@job-1`, `priceOf` = 0.5 IMD |
| `BURN` | `0x000000000000000000000000000000000000dEaD`. IMD has no `burn()`, and `transfer(address(0))` reverts. |
| `WALLET_1` | `0x83027AD9d0D5374335086c539dADD1db983441B0` |
| `WALLET_2` | `0xA02c46e76283677Ca4cB7cf152474477C0f40A88` |
| Prices | 1–4 events 1 IMD; 5–9 events 1.5 IMD; 10–14 events 2 IMD (unchanged from V9) |
| `SWARM_SHARE` | 0.5 IMD for every tier |
| Split on a verified, on-time delivery | 1 IMD: 0.5 Swarm / 0.25 burn / 0.125 / 0.125. 1.5 IMD: 0.5 / 0.5 / 0.25 / 0.25. 2 IMD: 0.5 / 0.75 / 0.375 / 0.375 |
| Refund (failure, late, unverifiable, no report) | price − 0.5 IMD from the escrow (0.5 / 1 / 1.5). Plus 0.5 IMD from the reserve when it is deployed, funded and the order is eligible. |
| Windows | `MIN_DELIVERY_WINDOW` 10 min, `MAX_DELIVERY_WINDOW` 3 days, `VERIFY_WINDOW` 6 h, reserve `TOPUP_GRACE` 1 day |

## 2. Values only the requester can provide

| Value | Used by | Notes |
|---|---|---|
| `VERIFIER_ADDRESS` | `deploy.sh` (constructor) | The address of the keeper key that runs `web/server/indexer.ts` and attests artifacts. It can only choose settle-or-refund for a delivered order. It can never move funds elsewhere. |
| `DEPLOYER_ACCOUNT` | `deploy.sh broadcast` | A `cast wallet import` keystore name on the requester's machine. Never put a raw key in the environment. |
| `KEEPER_PRIVATE_KEY` | indexer | The private key of `VERIFIER_ADDRESS`. It pays gas only. Keep it in a secret store, never in this repository. |
| Reserve funding (IMD) | `ImdPicksRefundReserve.fund` | Optional. Funded IMD can only leave as 0.5 IMD top-ups to refunded payers. |
| `ETHERSCAN_API_KEY` | `deploy.sh broadcast` | Optional. Without it, source is verified on Sourcify. |

## 3. Infrastructure

| Component | What | Estimated cost |
|---|---|---|
| Static site | `dist/`, published by the IMD publisher to IPFS/ENS. Rebuild with the `VITE_*` values below. | Included in IMD hosting |
| Indexer + keeper | `node server/indexer.ts` (Node 22.6+) on a small always-on VM (1 vCPU, 1 GB RAM, 10 GB disk for the report archive), behind HTTPS for `VITE_IMD_ARCHIVE_URL` | About US$5–20 per month |
| Ethereum RPC | Any Mainnet JSON-RPC with `eth_getLogs`. The default is `https://ethereum-rpc.publicnode.com`. A paid plan avoids rate limits. | US$0–50 per month |
| Keeper gas | ETH on `VERIFIER_ADDRESS` for `verifyDelivery` + `settle` (about 283k gas per delivered order), `refund` (about 127k) and `topUp` (about 145k) | About 0.0003 ETH per order at 1 gwei, or 0.0057 ETH at 20 gwei |
| Monitoring | Poll `/health` on the indexer (503 when stale or when settle/refund is overdue) | Free tier of any uptime monitor |

## 4. Gas and deployment cost (measured on a Mainnet fork, block 26,517,065)

| Step | Gas | At 1 gwei | At 5 gwei | At 20 gwei |
|---|---|---|---|---|
| Deploy escrow + reserve (script total, forge estimate) | 4,326,784 | 0.0043 ETH | 0.0216 ETH | 0.0865 ETH |
| Customer `approve` (2 IMD) | 55,568 | 0.00006 | 0.0003 | 0.0011 |
| Customer `pay`, 14 events, 7.1 KB body (execution, excluding calldata) | 607,852 | 0.0006 | 0.0030 | 0.0122 |
| Keeper `verifyDelivery` | 81,698 | 0.00008 | 0.0004 | 0.0016 |
| Keeper `settle` | 200,908 | 0.0002 | 0.0010 | 0.0040 |
| `refund` | 127,429 | 0.0001 | 0.0006 | 0.0025 |
| Reserve `topUp` | 144,745 | 0.0001 | 0.0007 | 0.0029 |

Source: `docs/validation/contracts-fork-results-v10.txt` and `docs/validation/deploy-dry-run-v10.txt`. At the time of
the dry run, the forge estimate at the live 0.084 gwei max fee was 0.00036 ETH for the whole deployment. Re-run the dry run
just before deploying.

## 5. Activation checklist (in order; stop at the first failure)

```bash
# 0. Tooling: Foundry >= 1.9 and solc 0.8.28. forge installs solc on first use; on a read-only
#    machine download it and point FOUNDRY_SOLC at the binary (sha256 9a0fb7e0db2c0641dbae1c5cc645dc686820c83af516226abb1c0a2f76636f25).
cd contracts

# 1. Unit, fuzz (1000 runs) and invariant (128 x 60) tests; refreshes contracts/abi/ImdPicksEscrow.json.
./test.sh
# 2. Mainnet-fork tests against the real IMD token and Intake (nothing is broadcast).
FORK_URL=https://ethereum-rpc.publicnode.com ./test.sh --match-path test/ImdPicksEscrow.fork.t.sol
# 3. Web, SDK and keeper tests, typecheck and translation coverage.
cd ../web && npm ci && node --test tests/*.test.mjs server/indexer.test.mjs && npx tsc --noEmit -p server/tsconfig.json && node scripts/i18n-check.mjs && cd ../contracts

# 4. Dry run on a fork with the real verifier address. No key, no broadcast.
ETH_RPC_URL=https://ethereum-rpc.publicnode.com VERIFIER_ADDRESS=<keeper address> DEPLOY_REFUND_RESERVE=1 ./deploy.sh dry

# 5. AUTHORIZED deployment only: the requester signs with their own keystore.
cast wallet import imd-deployer --interactive
ETH_RPC_URL=https://ethereum-rpc.publicnode.com VERIFIER_ADDRESS=<keeper address> DEPLOYER_ACCOUNT=imd-deployer \
  DEPLOY_REFUND_RESERVE=1 ./deploy.sh broadcast        # verifies source on Sourcify (or Etherscan with ETHERSCAN_API_KEY)

# 6. Read back the live constants (expect 10, 5e17, and the three splits).
cast call <escrow> "ENGINE_VERSION()(uint256)"; cast call <escrow> "SWARM_SHARE()(uint256)"; cast call <escrow> "VERIFIER()(address)"
for n in 1 5 14; do cast call <escrow> "distributionOf(uint256)(uint256,uint256,uint256,uint256,uint256)" $n; done

# 7. Optional reserve funding (irrecoverable by design): approve, then fund.
cast send 0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7 "approve(address,uint256)" <reserve> <amount> --account imd-deployer
cast send <reserve> "fund(uint256)" <amount> --account imd-deployer

# 8. Start the indexer/keeper (always-on host).
cd web && ESCROW_ADDRESS=<escrow> START_BLOCK=<deploy block> RPC_URL=<rpc> RESERVE_ADDRESS=<reserve> \
  KEEPER_PRIVATE_KEY=<from secret store> PORT=8080 DATA_DIR=/var/lib/imd-picks node server/indexer.ts

# 9. Rebuild the site against the deployment; payment stays closed (PAID_RESEARCH_OPEN = false).
cd web && VITE_IMD_ESCROW=<escrow> VITE_IMD_ESCROW_BLOCK=<deploy block> VITE_IMD_ARCHIVE_URL=https://<indexer host> npm run build
```

10. **End-to-end verification on Mainnet, with payment still closed to the public.** From an operator wallet, run one
    order per tier (1, 5 and 14 events) with `sdk.pay` or `cast send`. Confirm on Etherscan:
    - Intake `payTo` received exactly 0.5 IMD per order.
    - After the keeper's `verifyDelivery` + `settle`, the burn address received 0.25 / 0.5 / 0.75, and each wallet received 0.125 / 0.25 / 0.375.
    - `node server/indexer.ts --accounting` reports `reconciles: true`.

    Run one refund path as well: either a short `deliverBy` that lapses, or a rejected delivery. Confirm the payer
    receives price − 0.5 and, with a funded reserve, 0.5 more after the grace.
11. **Open payment.** Only after step 10 is signed off: set `PAID_RESEARCH_OPEN = true` in `web/src/config.ts` (a
    source change, deliberately not an environment variable), rebuild, and publish the new `dist/`.

### Rollback

The escrow has no pause. To stop new orders, set `PAID_RESEARCH_OPEN = false`, rebuild and republish. Open orders
still settle or refund through the permissionless functions, so no funds are stranded. If the Intake raises its
price above 0.5 IMD, `pay` reverts for every tier before any charge (`IntakePriceAboveShare`). Keep payment closed
and contact IdentityMD: a new price needs a new escrow source and deployment.
