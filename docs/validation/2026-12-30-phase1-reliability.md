# Phase 1 review, December 30

Base 038e0147cd456502533253982bbab9231dfcdfa0. Review branch only.

## Changes

- Distinguish simultaneous fixtures in different competitions during schedule search. Preserve path and ID deduplication and same-competition mirror matching.
- Flag incomplete secondary sports feeds and disclose the seven-day limit when browsing a fortnight. No extra calendar reads. Drop odds from cached secondary data on transport failure and discard that snapshot after 15 minutes.
- When removing an event, restore keyboard focus and refresh the screen reader status.
- Retain up to 250 validated request ID and block pairs per wallet separately from the 50-entry notification queue. Existing hints migrate on the next confirmation. Local hints are private navigation aids on the same browser, subject to storage availability and deletion. Access still requires owner verification. No transaction retry or change to settlement.

## Reproduction

From web run npm ci --ignore-scripts and npm run build in a disposable checkout. Vite empties dist. Keep previous hashed bundles when preparing a preview.

- Reports 167 passed, checkout 93 passed, research preview 9 passed, sports 126 passed. No failures. Checkout skipped Forge compilation and the Anvil fork integration. TypeScript and Vite passed with the existing large bundle warning.
- Local Chromium, English Canada, synthetic NHL data with external requests blocked. At 390x844 use Enter to add a game, expand Edit picks and remove it. At 1440x844 remove it from the visible selection panel. Both restored card focus, cleared aria-pressed and announced removal.
- No live order, wallet, payment, production deployment or real device test. No evidence of complete 14-day data, guaranteed delivery, durable server-side recovery or refund coverage. Verify actual provider responses and authenticated recovery before release.

Rollback by discarding this branch. The previous client ignores the new local hints.
