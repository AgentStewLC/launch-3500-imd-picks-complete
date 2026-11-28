# Validation record: V8 payment security, dynamic deadlines, knowledge engine (2026-11-28, this round)

The commands and their real outputs are listed in README.md ("V8") and in `docs/validation/*-v8.txt`.
- Foundry: 69/69 passed (fork included).
- Indexer tests: 12/12 passed.
- Engine tests: 10/10 passed.
- i18n check: PASS.
- `npm run build` (tsc --noEmit + vite build): passed.
- Live knowledge ingestion: 18/18 runs succeeded.

## Better Interface review (six domains): this round's changes, without a browser
No browser tool was available. The design probe (`taste.mjs`) did not run: Chromium could not start (`libnspr4.so`
missing). The rendered checks (contrast measurement, 320/390/1440 screenshots, overflow, console) are **unperformed**.
The first screen and its meta tags are unchanged from the previous round. `dist/index.html` still has the title,
favicon, description, og:title and og:image, and uses relative `./assets/` URLs.

| Domain | Checked in source | Finding → fix |
|---|---|---|
| Accessibility | Countdown web/src/games.tsx:208 is plain text and not a live region, so screen readers are not interrupted every 15 s. The removed-events notice web/src/games.tsx:438 uses `role="status"`. The late-report alert web/src/escrow.tsx:46 uses `role="alert"` and has a real button. | None open |
| Layout | The countdown sits inline after the local time web/src/games.tsx:267 with `white-space:nowrap` web/src/styles.css:358, so it wraps as a unit on 320-wide screens | Not checked in a browser |
| Writing | The old fixed "3 hours" claims were replaced with deadline text that is true for any measured value web/src/games.tsx:221. Refund terms are stated plainly in checkout web/src/escrow.tsx:134. The estimated delivery is labelled "about" web/src/games.tsx:439. | Fixed: the previous texts promised a fixed cutoff that no longer exists |
| Typography | No new sizes. Existing `.fine` and `.note` classes are reused; the countdown uses tabular numerals | None |
| Colors | The countdown reuses the `--mint` and `--muted` tokens; no new colours | Contrast was not measured this round |
| UI | Each event shows its deadline, a countdown and the reason it is greyed out. Excluded events are named before payment. The checkout shows the deadline as a local time, the estimate and the refund terms. | Finding: countdown units were English in every language → fixed with `Intl.NumberFormat` units web/src/games.tsx:215 |

# Validation record: Payment engine final audit (2026-11-28, this round)

Run on this machine from the repository root. Nothing was deployed, signed or broadcast. The forks are local to the forge process, and the RPC used was a read-only Ethereum Mainnet endpoint (public equivalent: `https://ethereum-rpc.publicnode.com`).

| Check | Result |
|---|---|
| `contracts/test.sh` with `FORK_URL` | 61/61 pass: 41 escrow, 11 reserve, 5 invariants (128×60, 0 reverts), 8 fork tests on the real IMD and Intake |
| `contracts/deploy.sh dry` (reserve on) | pass; 3,113,735 gas estimated; escrow runtime 7,222 bytes |
| `node --test server/indexer.test.mjs` | 11/11 pass |
| `tsc --noEmit` (web), `tsc --noEmit -p server` | clean |
| `npm run build` | pass; `dist/` byte-identical to the committed export (no file changed) |
| `node web/scripts/i18n-check.mjs` | 607 strings × 9 languages pass |
| Design probe `taste.mjs` | **not run**: Chromium headless shell is missing system libraries (libnss3, libnspr4, libatk, X11), and there is no root. The previous round's 16/16 applies to the same bytes, but no new rendered check or screenshot was made. |

## Better Interface review (six domains): this round

This round changed no interface source (`web/src/*.tsx`, `styles.css`, `index.html`), and the export is byte-identical. The review was therefore a without-a-browser source check of the payment surfaces against the six domains:

- **Accessibility:** phase messages use `role="status"`/`role="alert"` (`web/src/escrow.tsx:35-46`). Buttons are disabled while busy (`web/src/escrow.tsx:44,127-128`), and the close control has an `aria-label` (`web/src/escrow.tsx:107`). No finding.
- **Layout:** nothing changed.
- **Writing:** the disclosure copy is accurate for the escrow-only refund. Finding: DESIGN.md still described a "Run again for free" control that the source no longer has. Fixed (`DESIGN.md`, status view).
- **Typography:** nothing changed.
- **Colours:** nothing changed.
- **UI:** nothing changed.

Rendered checks (contrast measurement, overflow, screenshots at 320/390/1440) were **not performed** this round, for the reason above.

---

# Validation record: Payment engine source & security (2026-11-28)

Commands were run from the repository root unless noted. Raw outputs sit next to this file. Nothing was deployed, signed or broadcast; the anvil and Foundry forks are local to this machine.

| Check | Command | Result |
|---|---|---|
| Contract build | `cd contracts && ./test.sh` (forge 1.8.3, solc 0.8.28) | pass. ImdPicksEscrow is 7,728 bytes |
| Unit + fuzz | same | 36 passed. Fuzz runs 1000 per test |
| Invariant | same | 4 invariants, 128 runs × 60 depth, 0 reverts |
| Mainnet fork | `FORK_URL=https://ethereum-rpc.publicnode.com ./test.sh` | 4/4 pass against the real IMD token and Intake v2 (`contracts-test-results.txt`) |
| SDK + indexer end to end | anvil fork, local deploy, `node test/scratch/e2e-engine.ts` | 25/25 pass (`engine-e2e-results.txt`) |
| Escrow UI render | esbuild + react-dom/server | 20/20 pass (`render-escrow-results.txt`) |
| Typecheck + production build | `cd web && npm run build`; `npx tsc --noEmit -p server` | pass (only the existing chunk-size warning) |
| Translation coverage | `node web/scripts/i18n-check.mjs` | pass: 598 strings × 9 languages |
| Design probe | `taste.mjs` (Playwright 1.x headless shell in `$TMPDIR`; the missing libatk/libgbm/libasound/X libraries were extracted from Ubuntu .debs into `$TMPDIR`, with `LD_LIBRARY_PATH`) | first run 15/16: `eyebrows` failed because the "Retry schedules" button sat within 40px above "Seven sports, one analysis". Fixed (`web/src/main.tsx:86`, `web/src/styles.css:72`) and rebuilt. Final run **16/16** (`taste-results.txt`) |
| 390 first screen | `test/scratch/taste/shots/390.png`, opened | The logo, language and Connect controls, "Beyond the Odds.", the one-line description and **Select events** all sit above the fold |

## Better Interface review (six domains), this round's changes

The review was applied while building the escrow checkout. The rendered checks came from the probe above; no manual browser session was run.

- **Accessibility**
  - The dialog has `role="dialog"`, `aria-modal` and `aria-labelledby` (`web/src/escrow.tsx:104`), with the shared focus trap (`web/src/escrow.tsx:68`).
  - Escape closes it, except while a wallet step is in progress (`web/src/escrow.tsx:88`).
  - Phase messages use `role="status"`/`role="alert"`.
  - Stage dots are `aria-hidden`, and each stage has a text label (`web/src/escrow.tsx:26`).
  - The probe reports contrast and target size passing at 390.
- **Layout**
  - Finding: a 14-event selection made the sheet tall enough to push the pay button far below the fold at 390. Fixed with `.sel-list` (max height 12rem, scrolls inside, `overflow-wrap: anywhere`) (`web/src/styles.css:210`).
  - Finding: the probe's eyebrow failure in the schedule error state. Fixed as above.
  - The probe found no horizontal scroll at 320, 390 or 1440.
- **Writing**
  - Actions name their outcome: "Get 0.5 IMD back", "Run again for free", "Allow exactly 1 IMD for this payment".
  - Finding: after a failed retry, a refund button would have reverted (nothing is left in escrow). It is replaced by a plain statement that nothing more can be refunded (`web/src/escrow.tsx:45`).
  - The required refund disclosure is one sentence. The internal split never appears in customer UI (render test).
- **Typography**: no new sizes or families. The probe counts 4 sizes in use at 390 and 2 families. Amounts use `.num` tabular numerals.
- **Colors**: only the existing tokens (`--mint` for ok, `--bad` for alerts, `--muted` for fine print).
- **UI**
  - One primary action at a time (approve, then pay), disabled until every condition holds (`web/src/escrow.tsx:126`).
  - Busy states read "Waiting for your wallet…".
  - Customers never see `settle`.

## Not performed

- No real payment, MetaMask/Rabby prompt or funded-wallet session.
- The escrow checkout was not clicked through in a browser, because it needs a deployed escrow. It was covered by the anvil end-to-end run (SDK) and the render tests (UI).
- In the probe's browser, ESPN was unreachable, so the home page showed its error state.
- No screen reader, forced colours or physical devices.
- The new translations were not reviewed by native speakers.

---

# Validation record: Global Intelligence V5 (2026-11-28)

Commands run from the repository root unless noted. Raw outputs are next to this file.

| Check | Command | Result |
|---|---|---|
| Typecheck and production build | `cd web && npm run build` | pass (chunk-size warning only) |
| Translation coverage | `node web/scripts/i18n-check.mjs` | pass: 564 strings × 9 languages |
| Unit and live tests | esbuild `test/scratch/unit.ts`, then `node` | 49 passed, 0 failed (`unit-results.txt`) |
| Render and export tests | esbuild `test/scratch/render.tsx`, then `node` | 14 passed, 0 failed (`render-results.txt`) |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | **did not run**: Chromium could not start (`libatk-1.0.so.0` missing) (`taste-results.txt`) |
| Browser interaction (Playwright) | — | **not run**, same cause |
| Transactions | — | none sent; no funded wallet or extension |

Verified sample report: `samples/recovered-ufc-report.v2.json`. It is the live, hash-verified on-chain IMD PICKS report (request `0x8d80…ba2c`) converted to schema 2: 14 events, 3 picks, 11 no-picks, 0 calculation errors.

## Better Interface review (six domains), this round's changes

Applied while building. Only the checks that work without a browser were possible; the rendered checks are listed as not performed below.

- **Accessibility**
  - The market table keeps its caption and column headers, and each market name is now a `th scope="rowgroup"` (web/src/pages.tsx:399).
  - The scroll region is focusable and named.
  - The calculation-checks `<details>` summary is at least 44px tall (web/src/styles.css:338).
  - Labels are text tags, not colour only.
- **Layout**
  - Finding: the best-row highlight used `td:first-child`, which a row-group header breaks. Fixed with `td:first-of-type` (web/src/styles.css:333).
  - The wide table scrolls inside `.mkt-wrap`, never the page.
- **Writing**
  - Finding: "Highest probability" was attached to the only listed side (the value side) of each recovered bout (web/src/swarm.ts:118). Fixed, and the label is now withheld on incomplete markets.
  - Finding: "Strongest/Weakest selection" ranked value picks by probability. Replaced by three precise labels (web/src/pages.tsx:299).
  - Finding: the receipt rows "Approval… / Payment n of 3" were never registered for translation, so they showed in English in 8 languages (web/src/pages.tsx:98). They are now detected and translated.
  - Absent values are shown as a dash and explained.
  - Agent participation is stated as not reported rather than guessed.
- **Typography**: no new sizes or families; numbers use tabular numerals.
- **Colors**: only existing tokens (`--mint`, `--mint-soft`, `--line`, `--muted`, `--bad`, `--text`).
- **UI**
  - Highest probability, best value and recommended are separate tags.
  - Checkout shows four labelled steps.
  - Payment stays disabled under its stated release-gate reason.

## Not performed

- The design probe and all rendered checks: screenshots at 320, 390 and 1440, measured contrast, overflow in a real browser, and keyboard and focus walk-through. Chromium could not start on this machine. The first screen is unchanged by this round: no Home or header source was changed.
- Wallet prompts, live payments, wallet switching in an extension, screen readers, forced colours, physical devices, and native-speaker review of translations.


## Revision 2026-11-28 (review findings)
- Better Interface review of the changed views (writing, UI, accessibility; layout, typography and colour are unchanged). Writing: the failure copy now states what happened, what was spent, and the one action available ("Get 0.5 IMD back now; the other 0.5 IMD paid for the Swarm job. To try again, start a new analysis for 1 IMD.", `web/src/escrow.tsx:44`). UI: the action the contract could not honour is gone (the re-run button, `web/src/escrow.tsx:45` before). Accessibility: the failure state keeps `role="alert"`, and the order lookup on the report page uses `role="status"` while loading (`web/src/escrow.tsx`, EscrowAttemptStatus).
- The taste probe and rendered checks were not performed: Chromium could not load libglib-2.0.so.0 on this machine. The previous round's probe result (artifacts/taste-results.txt) applies to the unchanged layout only.
