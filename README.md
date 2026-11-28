# IMD PICKS · Beyond the Odds

You select the games. The Swarm does the thinking. Pick 1 to 14 upcoming UFC, NHL, NFL, NBA, MLB, tennis and football events. For **1 IMD** per analysis, the IMD Swarm estimates its own probabilities and sets them against the bookmaker's. Every analysis, report and result stays public.

The site is for **https://imdpicksai.imd.site/**. It continues the earlier IMD PICKS build and keeps its payment, wallet, swap and duplicate-payment logic, with a new design and nine pages. Earlier research history is kept: orders saved in a browser (`imd-picks:orders`) still open, and the on-chain record still recognises the old job-body format.

## Install, preview, rebuild

```bash
cd web
npm ci            # installs from web/package-lock.json
npm run dev       # local dev server
npm run typecheck # tsc --noEmit
npm run build     # tsc --noEmit, then vite build into ../dist
npm run preview   # serves the built export
```

`dist/` is the committed static export. Vite uses `base: "./"`, so every asset URL is relative (fonts and photos are bundled locally), and the export works at an IPFS gateway subpath or an ENS name. Publishing is done by the IMD publisher from the committed `dist/`; nothing was published from here.

Pages use hash routing:

| Page | Route |
|---|---|
| Home | `#/` |
| Sports | `#/sports` |
| My Picks | `#/picks` |
| Swarm Research | `#/research` |
| One analysis, public and shareable | `#/r/<requestId>/<block>` |
| Your own analysis | `#/research/<selectionId>` |
| My Dashboard | `#/dashboard` |
| Track Record | `#/record` |
| Swap | `#/swap` |
| Token Economy | `#/economy` |
| How It Works (tutorial and responsible gambling) | `#/how` |

The old `#/history` and `#/safe` links redirect.

## Source map (`web/src`)

| File | What it does |
|---|---|
| `games.tsx` | ESPN schedules for 11 leagues in 7 sports. Parses records, team logos and the bookmaker line ESPN publishes (DraftKings moneylines, spread, total). Bookmaker no-vig probabilities. The 14-event selection, saved selections, sport/date/search filters, event cards and selection panel. |
| `orders.ts` | The deterministic Swarm job body, which is also the duplicate key. It holds the full research brief: specialists, model, both sides, critic, the UFC newcomer/veteran/prospect distinction and a report.json schema. Also receipt verification. |
| `checkout.tsx` | Payment: live Intake price check (budget sufficiency), duplicate guard, exact approval, `Intake.request`, then the developer and burn transfers, each verified from its receipt. |
| `swarm.ts` | Report download with hash check against the on-chain `resultHash`, through several IPFS gateways. When the hashed file is a delivery manifest, each file it lists is downloaded and checked against the hash the manifest declares. Correlation-adjusted parlay (Gaussian copula, fixed seed). On-chain scans of IMD PICKS analyses, and of developer/burn legs bound to a request by the request id in their calldata. Automatic settlement against ESPN finals: game summaries for team sports, the scoreboard of the scheduled day for tennis matches and UFC fights. |
| `markdown.tsx` | A small Markdown reader for the Swarm's report.md (headings, lists, tables, quotes, code, links). It builds React elements only, never HTML strings. |
| `pages.tsx` | Swarm Research, the research view (progress, probabilities, edge, confidence, uncertainty, arguments, upset risk, sources, parlay, weak selections, no-pick), Track Record, Token Economy, My Dashboard, How It Works. |
| `charts.tsx` | SVG bar, calibration, line and Swarm-vs-bookmaker charts. Each has a stated empty state, never sample data. |
| `wallet.tsx`, `swap.tsx` | EIP-6963 MetaMask/Rabby on Ethereum Mainnet. KyberSwap swaps between ETH, IMD, USDC, USDT (and WETH). Kept from the previous build. |

## Verified contracts (Ethereum Mainnet, chain id 1)

Verified by the previous job with on-chain reads. The checkout re-verifies decimals, symbol and Intake price live before every payment.

| | Address | Notes |
|---|---|---|
| IMD token | `0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7` | `decimals()` 18, `symbol()` IMD |
| IdentityMD Intake v2 | `0xa43e6f75ee006411f79ac1c84120606c2330de82` | Sourcify-verified. `priceOf("job.open@job-1", IMD)` = 0.5 IMD |
| Developer wallet | `0x83027AD9d0D5374335086c539dADD1db983441B0` | receives 0.25 IMD |
| Burn address | `0x000000000000000000000000000000000000dEaD` | receives 0.25 IMD. The token has no `burn()`, and `transfer(address(0))` reverts, so this is the only permanent burn open to a holder |
| KyberSwap router | `0x6131B5fae19EA4f9D964eAc0408E4408b66337b5` | a swap route is refused unless it targets this router |

Nothing was deployed on chain by this job.

## How payment works

1 IMD per analysis of up to 14 events, split three ways:

- 0.50 IMD funds Swarm research through `Intake.request`.
- 0.25 IMD goes to the developer.
- 0.25 IMD is burned.

Safeguards:

- The Intake price is read live, and payment stays closed unless 0.50 IMD covers it.
- The approval is for exactly 0.50 IMD, never unlimited.
- **Duplicate key.** A selection is identified by payer plus its sorted event identities (league path, ESPN id, start time). Bookmaker odds and brief wording are not part of the key, so a moved line is still the same analysis (`selectionId` in `orders.ts`).
- **Duplicate check.** It runs locally and against every `Requested` log this payer sent since the Intake's deployment block (26,164,897). On-chain bodies are compared by their parsed events. If any log range cannot be read, checkout refuses to pay rather than risk a second charge. When an on-chain duplicate is found, the developer and burn legs already sent for it are recovered from IMD `Transfer` logs, so they are not sent again.
- **Hashes are not payments.** A saved transaction hash is never treated as proof. Before anything else is sent, `reconcileOrder` re-reads every saved hash (`txState` in `orders.ts`):
  - Confirmed with the expected `Requested` event or IMD `Transfer`: the step is marked paid.
  - Still pending: payment stops until it confirms. Its nonce is saved.
  - Ethereum cannot be read (RPC error, HTTP 5xx, timeout): the hash is kept and payment stops. "Finish the remaining payment" retries the check.
  - Unknown to the chain: the hash is kept and payment stops, unless the nonce it used has already been taken by another confirmed transaction. That is a proven drop or replacement, and only then is the hash cleared. A visitor who cancelled the transaction in their wallet can discard a never-seen hash with an explicit button.
  - Reverted (a mined receipt with status failed, or without the expected effect): the step is cleared, so it can be retried.
- **Each leg names its request.** The developer and burn transfers are `IMD.transfer(to, 0.25 IMD)` with the 32-byte request id appended to the calldata. The token ignores trailing bytes; an `eth_call` of a transfer with the suffix returned `true` on 2026-11-28. Token Economy counts a developer or burn transfer only when its transaction input carries a request id from the same payer, at the checkout amount, after that request. Any other transfer is listed as unattributed and left out of the totals.
- The developer and burn transfers are sent only after the Swarm request is confirmed from its receipt. A failed request therefore costs nothing more.

## Revision round 2 (2026-11-28): six reviewer findings

Each finding was reproduced in source before it was changed. Answers are in `.imd-responses.json`.

| Finding | Cause found | Fix |
|---|---|---|
| Receipt outage cleared the payment hash | `txState` turned RPC errors into "not found" (`.catch(() => null)`), and "not found" cleared the hash | Errors are kept apart from viem's `TransactionReceiptNotFoundError`/`TransactionNotFoundError`. Unreadable and never-seen hashes are kept and block sends. A hash is cleared only on a mined revert, a nonce proven taken by another transaction, or the visitor's explicit discard. |
| Finished WTA matches and UFC fights stayed unsettled | ESPN's `summary` route returns 400/404 for a competition inside a tournament or card | `competitionOf` reads the scoreboard of the scheduled day (and one day either side) and picks the competition by its id. Unreadable stays pending. |
| A selection paid with the first build's body was not recognised | The parser ignored the `(ESPN id L:E:C)` suffix | It now maps league id to path and takes the competition id, giving the same canonical id as the current body. |
| Token Economy counted unrelated transfers | Every payer transfer to the developer or burn address was summed | Only legs whose calldata names a request count. Others are listed under "Unattributed transfers". |
| The share page showed the delivery manifest | `fetchReport` did not follow the manifest's `files` | Once the manifest matches the on-chain hash, each listed file is downloaded and checked against its declared SHA-256; verified Markdown is rendered. IPFS gateways fall back from ipfs.io to Filebase, Pinata and dweb.link. |
| Home's performance panel showed activity counts | Counts were labelled as performance | Activity counts moved to Recent research. Verified performance shows the Track Record's eligible wins, losses and single-pick accuracy, or "No verified results yet". |

Commands, from the repository root:

- `cd web && npm run typecheck`: **pass**. `npm run build` (`tsc --noEmit && vite build`): **pass**. Vite warns the main chunk is 567 kB (180 kB gzip), mostly viem.
- **Source replay** (`test/scratch/replay.ts`, bundled with esbuild, run in Node). The JSON-RPC is mocked with ABI-encoded logs. ESPN, IPFS gateways and api.imd.fun are live, and ipfs.io is forced to 429. **21 passed, 0 failed.**
  - Pending request hash: kept, nonce 7 saved.
  - JSON-RPC errors on both lookups: kept, reported as unverified.
  - HTTP 503 from every RPC: request, developer and burn hashes all kept.
  - Not found with the nonce unused: kept. Not found with the nonce taken: cleared. Not found with no saved nonce: kept.
  - WTA 186822: Won ("Martina Trevisan def. Ayana Akli 6-1, 6-2"). UFC 401935762: John Mitchell Won, Shoaib Yousaf Lost. An unknown fight id stays pending.
  - The legacy body `… — starts 2026-12-05T18:00:00.000Z (ESPN id 2:401:401)` parses to `football/nfl` / `401`. Its selection id equals the current one (`0xa1984e83…`), and `findOnchainDuplicate` returns the earlier request.
  - Separate 10 IMD and 7 IMD transfers: 0 attributed. A request-bound 0.25 + 0.25: counted. An exact 0.25 without the id: unattributed.
  - The live manifest `bafybeiaaw2f…/result.json` came through Filebase after the ipfs.io 429 and matches `0x3369…da11`. `artifacts/report.md` (44,037 bytes) matches SHA-256 `c46e9a75…2380` and is the report text. A wrong on-chain hash stops the manifest from being followed.
  - The Home summary counts an on-time loss (W 0, L 1, 0%) and excludes a late win.
- **Browser replay** (`test/scratch/browser.mjs`: Playwright 1.64 Chromium headless shell against the built `dist/`, RPC mocked, ipfs.io 429). **10 passed, 0 failed.**
  - The share page `#/r/0x8d80…2c/26510890` renders the report (heading "IMD PICKS · UFC Fight Night Riyadh", the "Combined slip" table), not the manifest JSON, with "artifacts/report.md · hash verified · 44,037 bytes". No page errors. No overflow at 1440 or 390; the wide table scrolls inside its own box.
  - Home at 390: Recent research shows "Analyses paid on Ethereum 1 · Reports delivered 1". Verified performance shows "No verified results yet": the only delivered report is Markdown with no structured predictions.
  - Token Economy at 1440: Swarm 0.5, developer 0, burned 0. The 10 and 7 IMD transfers are listed as unattributed.
- **Design probe** (`taste.mjs` on the final export, Playwright 1.64 installed outside the repository): **16/16 checks pass**. The 390 screenshot was inspected: logo, Connect, section nav, "Beyond the Odds.", the slogan, one line and **Select events**.

Better Interface review of this round's changes (`markdown.tsx`, the report card, `HomePerformance`, Unattributed transfers, the checkout messages and discard button):

- **Accessibility:** report tables sit in a focusable, labelled scroll region; headings keep one `h1` per page; checkout outage messages use `role="alert"`; the discard button names the step it discards.
- **Layout:** wide tables scroll inside `.md-table`, and the page does not scroll sideways at 390 or 1440 (measured in the browser replay).
- **Writing:** each blocked state says what happened, that nothing was sent, and what to do next ("Retry the check in a minute").
- **Typography:** only existing scale tokens (`--t-xs`, `--t-m`, `--t-l`); the probe still counts at most six sizes.
- **Colors:** only existing role tokens.
- **UI:** new buttons reuse `.btn.ghost.small` with its hover, focus and disabled states.
- No finding was open after the final build. Not performed: screen reader session, forced colours, measured contrast on the new report card (it uses the same text/card pair the probe measured elsewhere).

Limitations of this round:

- The checkout's click path for the outage case was not replayed in a browser this round. `run()` calls the same `reconcileOrder` and returns before any send when it reports pending or unverified steps. That function is what the replay tests. The earlier round's browser checkout tests are not in this tree.
- **Request-bound legs.** Developer and burn legs paid before this round carry no request id, so Token Economy lists them as unattributed. They are not counted.
- **The one delivered report has no structured predictions.** The live report.md has tables but no JSON block, so the Track Record lists it under "Delivered but not verified" ("no structured predictions"), and Home shows "No verified results yet". Reading probabilities out of free-form Markdown tables would be a guess.

## Revision round 1 (2026-11-28): reviewer findings

Each of the nine high findings and three advisories was reproduced before it was fixed. Answers are in `.imd-responses.json`. Commands run, from the repository root:

- `cd web && npm run typecheck` and `npm run build`: **pass**. Same chunk-size warning as before.
- **Source tests** (`test/scratch/unit/t.ts`, bundled with esbuild, chain and fetch mocked, no funds): **24 passed, 0 failed.**
  - The same NFL event priced at +110/-130 and at +120/-140 gives one selection id. A body already on-chain with the old line is found as a duplicate.
  - The JSON envelope body parses to 1 event, and the old plain-text body still parses.
  - When `getLogs` fails, `scanAnalyses`, `analysisById` and the duplicate check all reject instead of returning `[]`.
  - The scan starts at block 26,164,897 and covers block 26,874,000 and the head with no gaps.
  - A report.md that verifies does not verify a sibling report.json. A hashed report.json verifies, a mismatching hash does not, and a JSON block inside the hashed report.md does.
  - A `match handicap -20.5` pick goes to manual settlement; moneyline and match-winner picks settle.
  - A saved request hash with no receipt stays pending. A dropped one is cleared. A reverted request or developer transfer is cleared.
- **Browser tests** (`test/scratch/e2e/run.mjs`, Playwright Chromium against the built `dist/`): **35 passed, 0 failed.** Schedules are live ESPN bytes passed through a Node-side route, because ESPN's edge returns 403 to this headless browser's fingerprint. The JSON-RPC is mocked with ABI-encoded `Requested`/`Completed` logs and SHA-256-hashed reports; the wallet is an EIP-6963 test provider.
  - **320, 390, 768 and 1099 px:**
    - The dock appears on Sports and opens checkout.
    - My Picks shows the selection panel with "Research 1 event for 1 IMD" and Save, and saving "Weekend" works.
    - There is no horizontal overflow.
  - **Header:** no overflow at 1100, 1200, 1280, 1366, 1439 and 1440 px with Connect. Connected, there is no overflow at 1200, 1440 and 1600 px; at 1440 px the account control ends at x=1416.
  - **Share page at 320, 390 and 1440 px:** the page width equals the viewport. The badge shows the full "Guiomar Maristany Zuleta De Reales · match winner". The heading reads "Analysis of 1 event" and lists 1 event.
  - **Track Record**, with three cases:
    - A correctly hashed but late WTA pick (recorded 03:00, start 01:00) is listed as "recorded after start, not counted".
    - An on-time losing NFL pick is counted. Result: Wins 0, Losses 1, accuracy 0.0%, ROI -1.00 u, Ineligible 1.
    - A forged sibling report.json is listed under "Delivered but not verified" and left out of every number.
  - **Failing `eth_getLogs`:** Home, Swarm Research, Track Record and Token Economy show "could not be read… unknown, not zero" with Retry, and no zero totals.
  - **Focus:** checkout moves focus into its dialog. The wallet sheet traps Tab and Shift+Tab over 11 presses. Escape closes only the top sheet and returns focus to "Connect a wallet to pay".
  - **Checkout resume:** `Intake.request` returns a hash with every receipt null. After a reload, "Finish the remaining payment" sends **no** transaction, the Swarm stage is not marked done, and the pending message is shown.
- **Design probe** (`taste.mjs`, rerun on the final export): **16/16 checks pass**. The 390 first screen was inspected. It shows the logo, Connect, section nav, "Beyond the Odds.", the slogan, one line and **Select events**.

## Validation from the previous round (worker side, 2026-11-28)

Commands, from the repository root unless noted:

- `cd web && npm run build` (`tsc --noEmit && vite build`): **passes**, no type errors. Vite warns the main JS chunk is 545 kB (173 kB gzip), mostly viem.
- **Unit tests**: `test/scratch/unit.ts`, bundled with esbuild and run in Node against live ESPN. **15 passed, 0 failed.**
  - American odds to implied probability.
  - Two-way and three-way no-vig probabilities each sum to 1, and an incomplete line gives none.
  - Independent parlay legs multiply.
  - A same-event correlation raises the joint probability (0.60 × 0.70 legs give 0.5115 instead of 0.42), and the result is deterministic.
  - ESPN parsing gave UFC 22 events, NHL 21 (13 with moneylines), NFL 11 (11), NBA 22 (4) and Premier League 9 (9).
  - Records are parsed.
  - A 14-event job body is 2,559 bytes, under the 16 KiB Intake limit, and is order-independent.
  - Events parse back from the body with ESPN ids, and the previous job's body format still parses.
- **Design probe**: `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` passes **16/16 checks**: render, layout (no horizontal scroll at 320, 390 or 1440), targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion and share.
  - 390: four sizes in use plus one one-off.
  - 2 families and 2 weights.
  - 45 words of prose on the 390 first screen.
  - I looked at the 390 screenshot: header with logo and Connect, section nav, then "Beyond the Odds.", the secondary slogan, one plain line and the **Select events** button, all on the first screen.
- **Browser checks** (Playwright Chromium headless shell, `test/scratch/dbg.mjs`): the Sports page at 390 renders the sport chips, date filter, search, hint and footer. Screenshot inspected.

### Not performed / limitations

- **Browser network (previous round; superseded by the revision tests above).** The headless Chromium's own outbound HTTPS failed ("Failed to fetch") even though curl and Node reach ESPN, which serves `access-control-allow-origin: *`. Routing through Playwright did not fix it. So the scripted browser walk-through could not get past the schedule load:
  - Not exercised in a browser: adding events, the 14 cap, search/date filtering, My Picks, checkout opening from the dock, Escape to close, and the connect sheet.
  - Covered instead: the same logic in the Node unit tests, plus source review.
  - The probe's screenshots therefore show the "schedules could not be loaded" state, not live event cards.
- **Fonts in the test browser.** The machine has no system fonts. The first probe run painted no text and crashed on the Sports page. Adding DejaVu under `/tmp` for testing fixed both; this is not a site defect (the site bundles Inter and Space Grotesk).
- **No real-money transactions** were sent: there was no funded wallet and no browser extension. Payments, burns, swaps and Swarm execution rely on the previous job's `eth_call` simulations and the unchanged checkout code.
- **Delivered analyses (updated in revision round 2).** The Swarm has since delivered at least one report, a manifest pointing to report.md (see above). The previous round tested the report view only on synthetic inputs.
- **Agent count** is set by the Swarm and its budget, not by this site. It is shown only when the report states it. "200+ agents" cannot be promised by a 0.50 IMD job and is not claimed.
- **Refunds.** A Swarm request that reverts charges nothing more. Once a job is open the Intake has already forwarded 0.50 IMD, and burned IMD cannot return. Automatic refunds would need an escrow contract the requester deploys; none exists.
- **Bookmaker odds** are what ESPN publishes, usually one DraftKings line. **Settlement** is automatic for winner/moneyline picks only; other markets are marked for manual settlement.
- **Wallets.** WalletConnect and Coinbase Smart Wallet are not wired, as in the previous build. Phones use "Open in MetaMask / Coinbase Wallet".
- **Archive scans** start at the Intake's deployment block, 26,164,897. It was found by bisecting `eth_getCode` on an archive RPC: there is no code at 26,164,896. Scans read about 39 ranges of 9,000 blocks. publicnode refuses ranges older than about 50,000 blocks, so the RPC list falls back to tenderly's and mevblocker's public endpoints, which serve older logs with CORS (checked 2026-11-28). If every endpoint fails a range, the page says so and offers Retry.
- **Reports with a separate report.json.** The on-chain hash covers one file. Predictions count as verified only when they are that file, or a fenced JSON block inside it. A report.json beside a hashed report.md is shown as unverified and is left out of the Track Record.
- **UFC photo.** No mixed-martial-arts photo was available among the sourced images, so the UFC tile uses a combat-conditioning training photo.

### Better Interface review (six domains)

Scope: all nine pages, the selection panel, checkout, the connect sheet and swap, in `web/src`. Rendered evidence comes from the probe at 320/390/1440 for Home, and a 390 screenshot of Sports.

- **Accessibility, checked.**
  - Covered: skip link; `main` gets focus on route change (`main.tsx` useHash); one `h1` per page; `aria-pressed` on event cards and chips; `role="status"` on the selection hint and loading lines; `role="alert"` on payment errors; dialogs with `aria-modal`, Escape and a labelled heading; native `select`/`input` with labels.
  - Reduced motion stops the hero drift, shimmer and pulse (`styles.css` media query); the probe confirms none keep running.
  - Not performed: screen reader session, forced colors.
- **Layout, checked.** Mobile first; the selection panel becomes a sticky sidebar from 1100px. On smaller screens a fixed dock ("n selected · Research for 1 IMD") keeps the main action reachable, with footer padding so it never covers text (probe: no floating control over text).
- **Writing, checked.**
  - Verb-first buttons: "Select events", "Research 3 events for 1 IMD", "Copy share link", "Connect wallet".
  - Errors say what failed and what happens next.
  - Finding (MEDIUM, `web/src/main.tsx` Home section): an empty schedule showed "All 0 events" with no explanation. Fixed: a status note and a "Browse sports" link. Rebuilt.
- **Typography, checked.**
  - Six-step scale, 13/15/17/22/28/40, with 40 becoming 56 from 900px. The probe found at most 5 per width.
  - Space Grotesk 600 for display, Inter 400/600 for text, tabular figures for numbers, `text-wrap: balance` on headings and `pretty` on paragraphs.
- **Colors, checked.**
  - Brief palette as role tokens (`--bg`, `--card`, `--mint`, `--text`, `--muted`).
  - The probe measured every solid text pair at 4.5:1 or more.
  - Not measured: 22 text boxes over the photos and gradients. The hero and tiles use a dark scrim under the text.
- **UI, checked.**
  - Buttons have rest, hover (gated by `hover: hover`), active, focus-visible and disabled states.
  - No `transition: all`; no border plus shadow on one surface; no cards in cards (probe).
  - Charts use the stated empty states.

Completion: complete for the stated scope, except for the browser interaction walk-through listed above.

Photos: Unsplash, under the Unsplash License. Schedules, records, logos and odds: ESPN's public site API, which remains its owners' property.
