# Sports schedule and navigation recovery — 24 December 2026

## Incident

The owner reported unavailable UFC, NHL, NFL, NBA, soccer and tennis schedules, disappearing sport controls and missing match imagery. Production reproduced the transition: NHL 41, NFL 16 and NBA 44 were initially visible, then a background refresh removed their fixtures and quick filters. The shared dependency was direct browser ESPN loading, with roughly 307 simultaneous per-day requests in the old full calendar. The KHL retirement did not alter the ESPN adapters or artwork.

## Changes

- Added a separate, allowlisted same-origin browsing endpoint for the existing 33 ESPN paths. Responses are limited to 2 MiB, with a six-second deadline, a 120-second shared success cache and coalesced reads. Errors remain errors, including upstream 429 and its provider cooldown. No private request headers, arbitrary URLs or queries are relayed.
- Kept the fresh checkout endpoint and verification flow separate from browsing caches. No payment, wallet signature or paid research is used for validation.
- Browsing has at most eight active scoreboard reads. Queued time no longer consumes the fetch/body timeout. Tournament feeds use one supported date range; team feeds retain daily requests because live NHL, NFL, NBA and soccer sources rejected range queries with HTTP 400.
- Priority fallback and a short proxy-only cooldown recover a failed connection without putting healthy direct reads behind the entire calendar. Provider rate limits still suppress both paths. A complete refresh has a 25-second budget, and leagues appear progressively.
- A transient failure retains the last successful upcoming fixtures for at most 15 minutes, preserves their original age, hides old odds and discloses the failed refresh. Successful empty responses remove old fixtures. Begun and expired retained events are removed. Checkout performs a new independent verification.
- Core sport buttons no longer depend on fixture inventory. Existing sport icons are shown, and the first core sports are easier to reach on phones. The selected category still controls its existing banner photograph. Failed team-logo images fall back to initials.
- KHL remains retired from public discovery. Existing report identity and historical category behavior remain unchanged.

## Verification

Focused regressions cover bounded concurrency, exact route/date forwarding, fallback under a 40-read backlog, caller cancellation, a stalled fetch and JSON body, partial days, stale-response races, rate-limit cooldowns, cache expiration, tennis groupings, cricket calendars, pending fields, retained-fixture expiry, successful empty schedules, stable navigation and independent fresh checkout.

The final `npm run build` passed: **382 tests passed, zero failed and two existing environment skips** (161 report, 89 checkout, 9 research-preview and 123 sports tests). TypeScript and the Vite production build passed. Live preview/production observations are recorded in the release pull request. The full translation checker has pre-existing gaps; an independent comparison found identical missing-key sets before and after this change, with zero newly missing translations across all ten non-English languages. The two new schedule notices have translations for each supported language.

The public runtime configuration, settlement Worker and original licensed photographs are unchanged. Historical hashed assets are retained for already-open clients.
