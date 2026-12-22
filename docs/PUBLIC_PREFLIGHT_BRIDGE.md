# Public checkout preflight routes

The Pages deployment serves two public checks through the same origin as the website:

| Site route | Method | Fixed upstream route |
|---|---|---|
| `/api/swarm/capacity` | GET | `https://imd-picks-settlement.shytoshisotama.workers.dev/capacity` |
| `/api/swarm/admission/check` | POST | `https://imd-picks-settlement.shytoshisotama.workers.dev/admission/check` |

These checks do not create jobs, connect wallets, approve tokens, or send payments. The existing settlement Worker still decides capacity and forwards the free admission check to IMD Intake.

## Request and response handling

- Routes and upstream destinations are fixed. Query parameters, other methods, and other service routes are rejected.
- Admission accepts a JSON `job.open` wrapper with an object `input`, bounded to 20,000 UTF-8 bytes. The submitted body is forwarded unchanged.
- Incoming cookies, authorization headers, and unrelated request headers are not forwarded. No private wallet, report, session, or operator route is exposed.
- Upstream calls have a 12-second limit, do not follow redirects, and return readable errors when the service fails. Rate limits remain rate limits; no automatic retry is made.
- Capacity retains the original mode, acceptance, reasons, queue, limit, and generation timestamp. The bridge cannot turn a refusal into acceptance or make stale data fresh.
- Responses use `Cache-Control: private, no-store`. The browser retains all existing capacity freshness, queue, mode, operator, wallet, and admission gates.

## Deployment

`web/public/_worker.js` and `web/public/_routes.json` are copied into `dist` during the website build. They are part of the Pages deployment. This does not redeploy the separate settlement Worker or change its configuration.

`web/src/serviceUrl.ts` selects these routes only when the configured service is the fixed production Worker and the page runs on imdpicks.com, www.imdpicks.com, or this project's Pages deployment. Other configurations retain their own direct service URL.

Verify the deployed preview before promoting this route. Cloudflare documents that a same-account call to another Worker's `workers.dev` address needs the `global_fetch_strictly_public` compatibility flag or a service binding. The repository does not establish the project's active setting. See [Cloudflare's fetch documentation](https://developers.cloudflare.com/workers/runtime-apis/fetch/) and [compatibility flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#global-fetch-strictly-public). The implementation does not change runtime settings or add bindings.

## Diagnosing unavailable capacity

A readable error includes a numeric upstream HTTP status when one was received. Missing or invalid capacity keeps payment closed. An accepted admission decision alone cannot open checkout.

If the upstream capacity endpoint still fails, inspect its request logs and scanner/database state in Cloudflare. Do not infer a CORS configuration problem from an opaque browser response, and do not enable payment by fabricating an accepting capacity response.
