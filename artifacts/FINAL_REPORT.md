# IMD PICKS V16.5: final report

Date: 2026-12-01. The commands were re-run on this date. Raw outputs are in the `v16.5/` folder next to this report.
The committed copies are `docs/validation/FINAL_REPORT.md` and `docs/validation/v16.5/`. Identical copies are in
`artifacts/FINAL_REPORT.md` and `artifacts/v16.5/`.

| File | Command (from `web/` unless noted) |
|---|---|
| `payment-readiness.txt` | `node scripts/payment-readiness.mjs` (read-only: chain, runtime file, deployed Worker) |
| `typecheck-i18n.txt` | `npx tsc --noEmit`, `npx tsc --noEmit -p worker`, `node scripts/i18n-check.mjs` |
| `unit-tests.txt` | `node --test --experimental-strip-types --import ./tests/ts-resolve.mjs tests/*.test.mjs server/indexer.test.mjs` |
| `worker-tests.txt` | `node --test --experimental-strip-types worker/test/*.test.mjs` |
| `preview-runtime.txt` | `curl https://imdpicks-v15-preview.imd.site/imd-runtime.json`, compared with the committed `dist/imd-runtime.json` |

Nothing was deployed. No contract was changed and no transaction history was deleted. Production was not touched.

## 1. Sports APIs: kept, removed and licence status

"Licence status" restates what each provider's public terms or pricing page say, as recorded in `web/src/coverage.ts`
(`PROVIDERS[].rights`) and `docs/FREE_API_SETUP.md`. It is not legal advice. The requester confirms each row before
launching commercially on imdpicks.com.

| Provider | Decision | Sports it serves here | Licence status (public terms) | What the requester must supply |
|---|---|---|---|---|
| ESPN public site API | **Kept** | Football, basketball, tennis, cricket, American football, baseball, hockey, MMA, F1, golf, rugby, volleyball | **Not licensed for commercial data use.** The endpoint is unofficial and undocumented. The site reads it live in the visitor's browser, credits ESPN and stores nothing. | A licensed feed if the owner wants a contractual basis; until then, accept the risk. |
| TheSportsDB | **Kept** (V16.5 adds volleyball pro leagues) | Boxing, darts, snooker, handball, badminton, table tennis, volleyball | The free key `"123"` is for testing and small projects. TheSportsDB asks commercial sites to use a supporter (premium) key. | A premium `THESPORTSDB_KEY` set as a Worker secret. Without it the Worker uses `123` (30 req/min, about 3 events per sport per day). |
| OpenBoxing | **Kept** | Boxing world-title bouts (date only, "time TBC"); boxing results | Public JSON, no key, no stated restriction. Community project with no contractual SLA. | Nothing. |
| The Odds API | **Kept** (dormant without a key) | Baseball, cricket and boxing fixtures; h2h prices | The pricing page allows the free plan (500 credits/month) for personal and commercial projects. Does not offer bet365, Stake or BET99. | `ODDS_API_KEY` as a Worker secret, if odds and these extra fixtures are wanted. |
| Big Balls Data | **Removed** (V16.5) | Was cricket and baseball | Terms were not verified for commercial use, and it duplicated ESPN cricket and baseball. | Nothing. Delete `BBS_API_KEY` from the Worker if it was set. Backup: `docs/api-backup/`. |
| SportStatsAPI | **Removed** (V16.5) | Was a cricket and baseball fallback | **Free plan is non-commercial only.** The API now answers HTTP 402 (pay per call). | Nothing. Delete `SPORTSTATS_KEY` and `SPORTSTATS_COMMERCIAL_OK`. Backup: `docs/api-backup/`. |
| BoxerBook | **Not integrated** (nothing to remove) | — | No key or free tier was available to this build, so its terms were not accepted. | Nothing. Boxing is covered by TheSportsDB, OpenBoxing and (with a key) The Odds API. |
| SportsEvents24 | **Not integrated** (nothing to remove) | — | Never wired. It is not needed for volleyball, which comes from ESPN and TheSportsDB. | Nothing. |
| PandaScore (not on the audit list) | Kept, unchanged | Esports (CS2, LoL, Dota 2, Valorant) | The free fixtures plan covers fixtures and results. Read the terms for commercial display. | `PANDASCORE_TOKEN`, if esports fixtures are wanted. |
| OpenF1 (not on the audit list) | Kept, unchanged | F1 session fallback list | Open data from a non-commercial community project, not affiliated with Formula 1. Used only as a fallback. | Nothing. |

Volleyball and boxing were preserved. Tests in `unit-tests.txt` cover this:
- "V16.5: volleyball is synced from TheSportsDB; removed feeds have no Worker env"
- "V16.4: 1/4/7/10/14 mixed events (Baseball, Cricket, Boxing, Volleyball, Golf, Motorsports, ...) fit the 6,999 hard cap …"

Before removing anything, the dependencies were checked. The Big Balls Data and SportStatsAPI code paths were copied to
`docs/api-backup/*.v16.4.*.txt` before removal.

## 2. IMD payments

**Root cause:** the contracts are correct. Payment is blocked by the deployment, not by the code:
1. The deployed settlement Worker runs a pre-V16.4 build. It has no `mode`, no `at` and no `POST /admission/check` route
   (HTTP 405), and it reports the old escrow-only capacity reasons.
2. The preview still serves an old runtime file with no Worker URL and paid research switched off (see section 5).

The site fails closed, so no customer can be charged while either of these is true.

Readiness check, 2026-12-01 (`v16.5/payment-readiness.txt`, exit 1):

| Group | Result | Lines |
|---|---|---|
| Chain (Ethereum Mainnet, read-only) | **8/8 PASS** | Checkout `0x7Ab2…AeF1` code hash = committed build (5939 bytes). Tier prices: 1 event 1 IMD, 5 events 1.5 IMD, 10 events 2 IMD, 14 events 2 IMD; Swarm share 0.5 IMD on each tier. Intake `job.open` price 0.5 IMD. Intake `payTo` = pinned Swarm treasury `0x4e0f…ADbc`. IMD token: symbol IMD, 18 decimals. |
| Runtime file (committed `web/public/imd-runtime.json` = `dist/imd-runtime.json`) | **2/2 PASS** | Worker URL `https://imd-picks-settlement.shytoshisotama.workers.dev`; `paidResearchOpen: true`. |
| Deployed Worker | **1/6 PASS** | PASS `/capacity` reachable (HTTP 200). |
| | | FAIL current build (atomic mode): no `mode` field, built before V16.4. |
| | | FAIL capacity timestamp: missing `at`. |
| | | FAIL accepting new orders: reasons `["payments-switched-off","verifier-key-not-configured","keeper-not-running"]`. |
| | | FAIL `POST /admission/check` route: HTTP 405 (400 expected; 405 means an outdated build). |
| | | FAIL `/health`: HTTP 503. |

Wallet, approval, confirmation, duplicate protection and recovery are covered by the offline tests below. They passed
(`unit-tests.txt` 173 pass, 0 fail, 1 skipped; `worker-tests.txt` 35 pass, 0 fail):
- **Recipient and amount:** "verifyEscrow: an Intake whose payTo is not the pinned Swarm treasury is refused"; "only
  the exact committed runtime opens payment"; "pricing V10: Swarm 0.5 for every tier …"; "canonical checkout contract
  compiles to the committed deployment artifact".
- **Confirmation:** "Purchased is read only from the checkout contract"; "V16.3: admission approval needs the
  affirmative live plan; malformed answers stay closed"; "V16.5: an admission route answering 405/404 is 'unavailable'
  (outdated Worker), never a refusal of the selection".
- **Duplicate payments:** "V16.4: identical selections in other wallets and intentional fresh research by the same
  wallet; duplicate clicks share one id"; "V16.3: idempotency per attempt …"; "checkout: a selection already paid
  through the legacy Intake checkout is never offered a new escrow charge".
- **Recovery and failed payments:** "finding 04d44236: an interrupted ingestion write is replayed; the paid order is
  rebuilt and refunded at its deadline"; "V8.1 gate: the keeper refunds a FAILED order …"; "reserve V10: a refunded
  5-event order … pays once"; "62b5386b: orders and archives need a server-verified wallet signature".

**Not performed:** a real wallet connection (MetaMask or Rabby) and a real IMD approval or payment. This machine has no
wallet, and spending the requester's funds was out of scope. The Mainnet-fork end-to-end test ("SIMULATED end to end on a
Mainnet fork: deploy, pay, real Intake job, delivery, recovery, no double charge") is the 1 skipped test. It needs
`ANVIL_URL` pointing at an anvil Mainnet fork, and none was available.

## 3. Swarm and PDF

These tests passed offline:
- **Delivery and verification:** "a delivered manifest's report files are downloaded, verified and stored; missing
  files retry alone"; "the Swarm manifest's bare-hex SHA-256 digest verifies …"; "finding 69e1c1de: report.json and
  report.md after eight attachments are fetched, verified and shown"; "artifact completeness: one report per purchased
  event, no partial, duplicate or unrelated delivery".
- **Worker gates:** "tier for 1/4/5/9/10/14 events: verified complete report is attested and settled with the exact
  split"; "incomplete coverage: a report missing one purchased event is rejected and refunded, never settled";
  "finding 28204521: a 1.5 MB+ report is archived completely (D1 chunks) before settling and is downloadable".
- **Reports and PDF:** "real report fixture is the delivered artifact (hash from the on-chain manifest)"; "real tennis
  report: four cards …"; "previous NHL report still parses the same (regression)"; "finding ff476b0d: the PDF labels
  English fallback fields next to the text they cover"; "the archive serves verified report files by request id and
  artifact while the original host is down".
- `artifacts/render-results.txt` (2026-11-29): the 14-event report renders 14 market tables, and the schema-2 download
  is offered.

Languages: i18n check PASS, 875 strings × 10 languages (`typecheck-i18n.txt`). Existing history, statistics, sources and
the V16.x Swarm reports were kept. No report or order code path was removed.

**Not performed:** a live Swarm job and a live PDF download from a paid order. Both need a working payment on the
redeployed Worker.

## 4. Website

- Typecheck: site and Worker both clean (`typecheck-i18n.txt`).
- `dist/` is the export from the last source change (V16.5). The source was unchanged in this revision.
- Design probe and browser run from V16.5 (README "V16.5"): 16/16 checks pass at 320, 390 and 1440 wide. All 7 routes
  had 0 px overflow at 390 and 1440. `#/sports/Volleyball` opens.
- Not observed rendered: event selection with live data and the checkout sheet, because the sandboxed browser had no
  internet.

## 5. Remaining issues (owner actions, in order)

1. **Redeploy the Worker:** paste `web/worker/dist/worker.js` into the Cloudflare Worker `imd-picks-settlement`. This
   fixes the 5 failing Worker lines (mode, `at`, `/admission/check`, `/health`).
2. **Set `PAYMENTS_OPEN=true`** on that Worker. This clears `payments-switched-off`. The V16.4+ atomic mode does not
   need the verifier key or keeper gas for new orders.
3. **Publish the committed runtime to the preview.** On 2026-12-01 the preview served `{"workerUrl": "",
   "paidResearchOpen": false}`, while the committed `dist/imd-runtime.json` names the Worker and opens paid research
   (`preview-runtime.txt`). Until the current `dist/` is published, the preview's checkout stays closed.
4. Re-run `node scripts/payment-readiness.mjs` until every line is PASS. Then make one small real payment on the
   preview (1 event, 1 IMD) with MetaMask or Rabby. Follow it to Swarm delivery and the PDF download before approving
   production.
5. Licensing: set a premium `THESPORTSDB_KEY` for commercial use, and decide whether to accept ESPN's unofficial,
   unlicensed status (section 1).
6. Optional: run the skipped Mainnet-fork end-to-end test with `ANVIL_URL` set.
