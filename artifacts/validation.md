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
