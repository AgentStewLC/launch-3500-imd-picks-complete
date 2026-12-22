# Settlement Worker runtime repair

## Confirmed production symptoms

Cloudflare live logs for deployed version `e2139183-7b75-4e56-b6ea-9a47544e6e0e` showed intermittent `/capacity` and `/latency` requests ending with `ExceededCpu` at 10 ms. Other requests to the same routes succeeded. The one-minute scheduled invocation also reported `TypeError: Do not know how to serialize a BigInt` at the summary log after `runPass` returned. The latter is a logging failure, not proof that the scanner itself failed.

The deployed source was captured through the authenticated Cloudflare editor before preparing the replacement. It contains production RPC/scanner hotfixes absent from the previously tracked source; all were retained below.

## Changes

- Batch each D1 schema's idempotent initialization in one transaction and remember only successful initialization per database binding and deployed schema. Failed initialization retries. No in-flight I/O is shared between request contexts, and no heartbeat, queue, switch or capacity result is cached.
- Read the scanner's five metadata values together and the two legacy diagnostic values together. Capacity uses at most six D1 round trips on a cold binding and four on a warm binding, versus 27 before this repair.
- Read only the six fields used by legacy latency statistics instead of transferring and parsing up to 2,000 full order documents. Preserve the previous row limit, ordering, samples, failure categories and queue calculation. Use constant-time set membership when separating already verified samples from failures.
- Avoid deriving the legacy signing account for atomic-mode status. Atomic mode has always depended on its own scanner and queue, not the escrow key or escrow gas. `verifierEth` is now explicitly `null` in atomic status. Escrow mode retains its key, heartbeat, balance and combined queue requirements.
- Serialize BigInt chain cursors as exact decimal strings in scheduled logs and `/admin/pass` responses, using the same serializer as ordinary JSON responses.
- Return generic, uncached HTTP 503 JSON for ordinary backend failures. Allowed-origin browser clients can read the failure. `/admin/pass` retains its no-CORS behavior, and public responses expose no exception text or configuration.
- Stop initializing legacy settlement tables for admission and wallet-authentication routes that do not use them.

## Production behavior preserved

The actual deployed Worker uses a configured RPC followed by the public Ethereum PublicNode fallback, one 10-second attempt per provider and no automatic retries. Each attempt still decrements the existing subrequest budget.

The deployed atomic scanner uses **10-block windows**, **at most 20 windows**, and queries Intake Requested logs only when the window contains purchases. These three production hotfixes are retained together. Cursor persistence, confirmations, error handling, last successful heartbeat, lag checks and order tracking are unchanged. No environment variables, payment switch, prices, contracts, database bindings, secrets or existing rows are changed by this source patch.

## Validation

All tests below are offline. D1 is an in-memory SQLite shim, RPC/admission/feed responses are local fixtures, and no paid job or blockchain transaction is executed.

```sh
cd web
node --test worker/test/*.test.mjs
node --import ./tests/ts-resolve.mjs --test tests/v1621.test.mjs tests/v1622.test.mjs worker/test/runtime-repair.test.mjs
node --test tests/v1630-revision.test.mjs tests/v165.test.mjs
./node_modules/.bin/tsc --noEmit --target ES2022 --module ESNext --moduleResolution bundler --lib ES2022,DOM --strict --skipLibCheck --allowImportingTsExtensions worker/src/index.ts
```

- Worker suite: **46 passed** (including 11 new runtime regressions).
- Wallet/admission integration suites plus new runtime tests: **34 passed**.
- Scanner/runtime integration suites: **15 passed**.
- Worker TypeScript check: passed.

The new regressions verify current data is reread after queue/heartbeat/switch changes, malformed scanner metadata stays closed, transient schema initialization recovers, latency output matches the previous calculation, scheduled logging completes with BigInt cursors, admin responses preserve their CORS boundary, and the exact deployed RPC/scanner fallbacks remain in place.

Node test durations are not Cloudflare CPU measurements. After deploying the bundle, verify the real `/capacity`, `/latency`, admission and scheduled invocations in Cloudflare logs and confirm the existing queue and scanner cursor still match. A public HTTP success alone is not proof of complete paid report delivery. TheSportsDB HTTP 429 feed errors are a separate provider issue and are not claimed fixed by this patch.

## Production deployment and observed results

On 2026-12-21 (America/Toronto), the reviewed 456,737-byte bundle was deployed through the existing Cloudflare editor as a **code-only** replacement. The editor's contents were copied back and compared exactly with the built artifact before deployment. Cloudflare confirmed active version `0733d180-ca79-4600-9cba-a3023d92e79b`.

Bundle SHA-256: `504d43bb00c3a7228db82cc52f5cb24d47da4fdda476a908f99e7238bafe51c4`.

The existing D1 binding, secrets, variables, compatibility date and cron were preserved. No plan upgrade, wallet approval, paid research job, or manual keeper pass was performed.

- The first 12 captured post-deployment invocations were `Ok`, including capacity/latency requests and two scheduled invocations.
- A sampled `/capacity` invocation used **3 ms CPU / 211 ms wall time**; a sampled `/latency` invocation used **4 ms CPU**. Both were explicitly associated with the new version in the live logs.
- A sampled scheduled invocation used **86 ms CPU** and ended `Ok`; the BigInt serialization exception was absent. Upstream TheSportsDB HTTP 429 warnings remained.
- The capacity HTTP test returned 200, `accepting: true`, no reasons, queue 2 of 8, a fresh scanner heartbeat and head equal to cursor (`26683436`, lag 0).

These are measured smoke-test results, not an uptime guarantee or a paid end-to-end purchase test. Query-count reductions are demonstrated independently of any platform CPU allowance assigned to the new version.
