# IMD PICKS V16.6: IMD payments and IMD Swarm integration (2026-12-01)

Scope: integration only. The V16.x design, layout, sports, reports and PDFs are unchanged. No contract was deployed, no
transaction was sent, no wallet was used and nothing was charged. Every on-chain fact below was read from Ethereum
Mainnet (chain 1) on 2026-12-01, up to block 26,536,248. Raw output: `docs/validation/v16.6/mainnet-evidence.txt` (copy in `artifacts/v16.6/`).

## Short answer

| Question | Finding (verified) |
|---|---|
| Does Checkout charge Fren Pet? | **No.** The receipts of all 8 Checkout purchases contain Transfer logs from one token only: IMD `0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7` ("Identity.md", symbol IMD, 18 decimals). |
| Fren Pet `0xFF0C532FDB8Cd566Ae169C1CB157ff2Bdc83E105` | **No contract code exists at that address on Ethereum Mainnet**, so no Mainnet transaction can move it. It is not referenced anywhere in the Checkout bytecode, the contract source or the site's payment code (asserted by `web/tests/v166.test.mjs`). Nothing in this repository touches Fren Pet or its rewards, so its own mechanisms are unaffected. |
| Is the Checkout's token address immutable? | **Yes.** `IMD` is a `constant` compiled into the bytecode (`contracts/src/ImdPicksCheckout.sol:54`). The contract has no owner, setter, upgrade or proxy. The deployed runtime hash matches the committed build (`0xd2ff4621…`, 5,939 bytes). |
| Replacement contract needed? | **No.** The token is already IMD and cannot be changed, so no migration is required and none is proposed. The frontend token address was not changed either: it was already IMD (`web/src/config.ts:9`). |
| Does payment reach the Swarm treasury? | **Yes.** Intake `payTo()` = `0x4e0fA57Bde726079356537E2F34d671E9F41ADbc` (an externally owned account). Every purchase moved exactly 0.5 IMD from the Checkout to that address in the same transaction. |
| Price | 1 IMD for 1–4 events (unchanged); 1.5 IMD for 5–9; 2 IMD for 10–14. Every on-chain purchase paid exactly its tier. |
| Duplicate charges | None: 8 purchases, 8 distinct (customer, clientOrderId) pairs. The contract reverts a repeated pair with `AlreadyPurchased`. |
| Swarm delivery | 7 of 8 purchases were admitted and **delivered** (Intake `Completed` status 0, Swarm job state `completed`). One 14-event job (`0x55a96dd1…`, block 26,530,964) ended with Swarm status 1 (refused, no result). |
| Why the site says "The settlement Worker could not be reached (unreachable)" | The deployed Worker at `https://imd-picks-settlement.shytoshisotama.workers.dev` is an **old pre-V16.4 build**. It sends **no CORS header for `https://imdpicks-v15-preview.imd.site`**, so the browser blocks every answer and the site reported "unreachable". For `imdpicks.com` it allows only GET and OPTIONS. It also has no `/admission/check` route (HTTP 405), runs the retired escrow checks (`verifier-key-not-configured`, `keeper-not-running`) and has `PAYMENTS_OPEN` off. |
| Is the exact job admissible? | **Yes, upstream.** The site's own `jobBody()` for a real NBA game (event 401910076, Grizzlies at Pistons, 2026-12-03 00:00 UTC; 6,332 characters) was posted unchanged to `https://api.imd.fun/requests/check`: HTTP 200, no blockers, `kind: report`, 2 stages. The body is in `docs/validation/v16.6/exact-job-body.nba-401910076.json`. |
| Does the current Worker source fix it? | **Yes, locally.** I ran the committed Worker source (`web/worker/src/index.ts`, the same code as `web/worker/dist/worker.js`) in Node with the real upstream. For both the preview origin and imdpicks.com, preflight allowed `GET, POST, OPTIONS`, and `POST /admission/check` on the exact body returned 200 with `allow-origin` set to the site, `blockers: []`, `kind: report` and 2 stages. Output: `docs/validation/v16.6/worker-source-exact-admission.txt`. |

## Purchases on Mainnet (all IMD only)

| Tx | Block | Events | Paid | To treasury | Swarm outcome |
|---|---|---|---|---|---|
| `0xc5a43a0dc99abebeccebf8b24d5a944d662cd000f647f3ef1fcfc3c7c2969ddc` | 26521568 | 1 | 1 IMD | 0.5 IMD | delivered: job `21599c1c-2999-4b7d-a347-ec6a83d8464e` |
| `0xbe207b4868dd059d949dc1ee4cd44ed61521e318c88bb769dcec130f9895d4c9` | 26522786 | 4 | 1 IMD | 0.5 IMD | delivered: job `973fa0ea-7c9d-4f7f-b064-e8c373ad628c` |
| `0x88259264a15dca1a3eee1171377c9bfc22e324bf7aa8ef6267bd676f2c1aeb45` | 26522791 | 14 | 2 IMD | 0.5 IMD | delivered: job `7fab8157-70a8-4db5-9cc2-c4729e7cd500` |
| `0x53ea4d2f34571c7ad05bdf886958c25daa15a3e729889128d60e3d50630afe4f` | 26522806 | 4 | 1 IMD | 0.5 IMD | delivered: job `77093dab-c004-4ba0-a5c2-57f7f5589aae` |
| `0x760bc7e324f0f379838f9e3e088725bfad7a83589fca343560e46c67bb86e03d` | 26523078 | 7 | 1.5 IMD | 0.5 IMD | delivered: job `6a651b92-0deb-4a36-9096-b8d368081a08` |
| `0x7e596baf240b1648452665ac0ab70551302836a6a491546bee29db12763ee406` | 26523980 | 4 | 1 IMD | 0.5 IMD | delivered: job `c84528fc-1288-45de-a3be-5b110e7b1edb` |
| `0x20a4ca4ad41bdcafcae7a740d75d7d298c215459bf85213ef400bb695d26501c` | 26524735 | 4 | 1 IMD | 0.5 IMD | delivered: job `c1696dd8-32fb-4ed8-8153-3234d190c61c` |
| `0x55a96dd163b79a04918db9ee7165623c3a965bd1d3b116b9210cac7b37bd8152` | 26530964 | 14 | 2 IMD | 0.5 IMD | refused by the Swarm (status 1, no job id) |

Explorer links: `https://explorer.imd.fun/jobs/<job id>`. Result manifests (`ipfs://…/result.json`) are listed in the
evidence file. Each purchase also paid the burn share to `0x…dEaD` and both developer wallets in IMD, and left the Checkout
with no IMD (checked per receipt).

**Reference transaction (the latest delivered one):** `0x20a4ca4ad41bdcafcae7a740d75d7d298c215459bf85213ef400bb695d26501c`.
1 IMD went from customer to Checkout. 0.5 IMD went to treasury `0x4e0f…ADbc`. The Intake request is `0x412c084e…`, admitted
as Swarm job `c1696dd8-32fb-4ed8-8153-3234d190c61c`, Completed status 0 at block 26524762, result
`ipfs://bafybeifd3swnf2bm6t3vijnqfy2dyt5okntaad5kltehfxxwf56mvp7s24/result.json`. This job's report is the one V16.1 repaired
for on-site and PDF rendering.

## Why the earlier screen may have shown Fren Pet

The chain records no Fren Pet movement in any Checkout transaction, and there is no Fren Pet contract at that address on
Ethereum Mainnet. A label or wallet-history view that showed "FP" must have come from a different network or from an
explorer's token labelling, not from this contract. If you have the hash of the transaction where you saw FP, run
`node scripts/mainnet-evidence.mjs` (it lists every token each purchase moved) or send the hash; any Checkout purchase
will show the IMD contract only.

## Payment and Swarm flow

1. Select events.
2. Choose an analysis.
3. Connect a wallet (EIP-6963, the wallet's in-app browser, or Coinbase Smart Wallet).
4. The site builds the exact job body.
5. **Live admission check** of that exact body through the Worker (`POST /admission/check` → `api.imd.fun/requests/check`).
   Payment is offered only on an affirmative plan.
6. **Capacity gate:** the Worker's `/capacity` must say `accepting: true` with a fresh timestamp.
7. Approve 1 IMD to the Checkout, then call `Checkout.buy`. In one transaction this pulls the tier price in IMD, buys the
   Intake `job.open` with 0.5 IMD (to the treasury), pays the burn and developer shares, and records the request id.
8. The Intake emits `Requested`. The Swarm admits the job (the Intake API names the job id) and processes it.
9. The Intake emits `Completed`. The site fetches the hash-verified result and renders it on IMD Picks, with the PDF
   download (unchanged).

The site fakes none of these steps: admission, job state and results come only from the Worker, the public IdentityMD API
and the chain. Steps 1–4 and 7–9 have worked on Mainnet (see the table above). Steps 5–6 are what is broken today, and
only by the deployed Worker build.

## What changed in this round (code)

- `web/src/capacity.ts`:
  - New `unreachableReason()`. When a Worker request throws, a second opaque (`no-cors`) request tells "online but this
    origin is refused (CORS)" apart from "unreachable".
  - The capacity gate now reports `worker-origin-blocked` instead of a bare `unreachable`.
  - Payment stays closed in both cases.
- `web/src/orders.ts`: the admission check also names a CORS refusal. It still refuses payment.
- `web/src/atomic.tsx`: label for the new reason code, shown in the existing alert note. No layout or style change.
- `web/src/i18n-ui/v25.ts`, `web/src/i18n-ui/index.ts`, `web/src/i18n-hi.ts`: the two new strings in all 10 non-English
  languages.
- `web/scripts/mainnet-evidence.mjs`: read-only verifier for the whole chain. It covers:
  - the tokens, the Checkout bytecode, and the Intake price and `payTo`;
  - every purchase's token transfers, duplicates and Swarm outcome;
  - the Worker's CORS and admission route per origin;
  - the exact-body admission check (`--body`).
- `web/tests/v166.test.mjs`: 4 regression tests (CORS diagnosis, fail-closed outdated capacity, IMD-only token constants,
  no Fren Pet address in the payment path).
- `dist/`: rebuilt. `web/worker/dist/worker.js` was rebuilt and is byte-identical to the committed bundle (the Worker
  source did not need changes).

## Owner action required (this job cannot deploy)

The Worker lives in the requester's Cloudflare account. This job has no access to it and must not deploy. One redeploy
fixes every Worker failure above:

1. Cloudflare dashboard → Workers → `imd-picks-settlement` → Edit code. Replace the code with
   `web/worker/dist/worker.js` from this commit and deploy. CLI alternative, from `web/worker`: `npx wrangler@4 deploy`,
   with the real D1 `database_id` in `wrangler.toml`.
2. Settings → Variables:
   - `PAYMENTS_OPEN=true`
   - `ALLOWED_ORIGINS=https://imdpicks-v15-preview.imd.site,https://imdpicks.com,https://www.imdpicks.com`
   - leave `SETTLEMENT_MODE` unset (atomic)
   - optional secret `RPC_URL` (defaults to publicnode)
   - **no** `VERIFIER_PRIVATE_KEY` is needed: atomic Checkout orders have no verifier, operator or keeper role on chain.
3. Keep the D1 binding `DB` → `imd-picks` and the cron trigger `* * * * *`. The cron runs the read-only Checkout scanner,
   whose heartbeat makes `/capacity` say `accepting: true`.
4. From `web/`, run `node scripts/mainnet-evidence.mjs --body ../docs/validation/v16.6/exact-job-body.nba-401910076.json` and
   `node scripts/payment-readiness.mjs`. Paid orders are ready when both print no FAIL line. In particular:
   - `CORS for https://imdpicks-v15-preview.imd.site` passes;
   - `POST /admission/check` returns 400 to the malformed probe;
   - the exact body via the Worker returns 200 with no blockers;
   - `accepting` is true.

"Operator and Keeper", precisely:
- **Checkout:** no operator or keeper exists. Nobody can pause it, redirect it or take funds from it.
- **Worker:** the "keeper" is the cron scanner, read-only (it tracks purchases and archives results). Its health is
  `/health` in atomic mode.
- **Swarm side:** the IdentityMD Intake operators admit and complete jobs. The 7 `Completed` deliveries above show that
  path working on Mainnet.

## Acceptance criteria status (honest)

| Criterion | Status |
|---|---|
| Design unchanged | Met. Only a new reason string in an existing alert; no CSS or layout change. |
| Customers pay in IMD | Met and verified on chain (8/8 purchases, IMD only) |
| Payment reaches the verified treasury | Met: 0.5 IMD per purchase to `0x4e0f…ADbc` = Intake `payTo` |
| No Fren Pet in customer purchases | Met: none in any receipt; no FP contract on Mainnet at the given address |
| Settlement Worker reachable | **Not met until the redeploy above.** It answers HTTP, but the browser blocks it (no CORS for the preview; no POST). |
| Operator and Keeper work | Swarm operators: delivering (7/8). Worker cron scanner: **not running in the deployed build** (old escrow keeper reports `keeper-not-running`). |
| Swarm accepts the job | The exact job was accepted by `api.imd.fun/requests/check` (HTTP 200, no blockers). Through the deployed Worker: **no** (405). |
| Analysis delivered to IMD Picks, PDF works | Verified for the delivered purchases (V16.1 rendering of job `c1696dd8…`; PDF generation unchanged in `web/src/reportpdf.ts`) |
| Real transaction verified on Mainnet | Yes, the table above. **No new paid transaction was made in this round:** the brief forbids charging during testing, and paid orders stay closed until the Worker passes. |

Paid checkout stays fail-closed on the preview until the owner redeploys the Worker. Approval and payment open by
themselves once `/capacity` and `/admission/check` answer correctly. No other file needs to change.
