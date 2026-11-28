# Validation record: Global Intelligence & Production upgrade (2026-11-28)

The commands are run from the repository root. Raw outputs are next to this file: `unit-results.txt`, `e2e-results.txt` and `taste-results.txt`.

| Check | Command | Result |
|---|---|---|
| Typecheck and production build | `cd web && npm run build` | pass (chunk-size warning only) |
| Unit tests | esbuild bundle of `test/scratch/unit.ts`, then `node` | 43 passed, 0 failed |
| Browser interaction | `node test/scratch/e2e.mjs dist` (Playwright Chromium, live network via Node) | 35 passed, 0 failed |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 16/16 pass after one fix (320 header width) |
| On-chain reads | `test/scratch/chain.mjs` (viem, read-only) | token 18 decimals, IMD; Intake price 0.5 IMD; 1 IMD PICKS request found and delivered |

## Better Interface review (six domains), this round's changes

- **Accessibility**
  - The language select has a translated accessible name and per-option `lang`. `<html lang>` follows the choice (WCAG 3.1.1/3.1.2).
  - Form pips carry text for screen readers and are not colour-only (the letter W/L/D is visible).
  - The market table has a caption, `scope=col` headers and a focusable scroll region with a name.
  - The load failure in the Matchup Center is `role="alert"` with a real Retry button, and loading is `role="status"`.
- **Layout**
  - The center grid uses `auto-fit` with `min(100%,220px)`, so it never forces overflow.
  - The table scrolls inside `.mkt-wrap`.
  - Finding: the header was 324px at 320 (`web/src/styles.css`, `.lang-sel`). Fixed with the narrow max-widths and re-measured at 320.
- **Writing**
  - Absent data is stated, never filled: "No recent form published.", "No head-to-head published by ESPN.", "ESPN publishes no form… for individual UFC bouts".
  - Expected lineups are named as not available.
  - Line labels name the actual market. Finding: `games.tsx` labelled every ESPN `details` as "Spread", which is wrong for soccer, UFC and tennis moneylines. Fixed with `lineLabels` in `insight.ts`.
- **Typography**
  - No new sizes: the probe counts 5 at each width.
  - Finding: `.tname` and `.mu-name` cut names with an ellipsis (`styles.css`). Changed to wrapping.
- **Colors**
  - The new pips use existing tokens. Mint pips use `--mint-ink` text, and L pips use dark text on `--bad`.
  - The probe's contrast check passes for all measured text. 22 boxes over imagery were not measured by the probe.
- **UI**
  - Highest probability and best value are told apart by labelled tags, not by colour alone.
  - The paid button stays disabled under a stated reason (release gate).

## Not performed

- No transaction was sent: there is no funded wallet or browser extension.
- The 390 screenshot from the probe was produced but not opened. The first screen was confirmed by measured element positions.
- Not done: a screen-reader session, forced colours, physical devices, and native-speaker review of the translations.
