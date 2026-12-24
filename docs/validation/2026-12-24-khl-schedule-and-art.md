# KHL schedule and artwork correction — 24 December 2026

## Problem and behavior

KHL was a catalog category without a schedule adapter. Its artwork aliases also resolved to NHL imagery, and the banner reused the same hockey cover.

The category now has separate original illustrative hockey artwork in the home carousel and banner, with provenance in the photo credits. NHL imagery stays unchanged. KHL has its own hockey glyph.

KHL fixtures come from the existing public TheSportsDB API, league 4920. Fixed same-origin Pages routes read daily calendars over the next 14 UTC days and perform a separate exact-event lookup before payment. Dates, status, source identity, participant names and UTC representations are validated. The existing research deadlines still apply.

The free daily endpoint returns at most three rows. A response reaching that limit is explicitly partial; the UI explains that other games may exist. Empty successful days, failed days and partial days stay distinct. A capped browse list cannot establish that a previously selected fixture was removed: checkout uses its source ID. Failed, stale, missing or ambiguous exact lookups keep payment blocked. Started, finished, cancelled and postponed games do not become payable fixtures.

The first deployed preview exposed a real upstream HTTP 429. Calendar loading now uses at most two simultaneous reads, stops queued work on rate limits, and has one overall ten-second deadline. The edge coalesces reads of the same day and shares the provider's absolute Retry-After cooldown. Valid cached days retain their original observation times; expired days are never refreshed synthetically. Exact checkout lookups stay uncached and fail closed during cooldown. The free source remains limited in availability as well as coverage.

KHL uses the stable path `tsdb/khl`, appended league ID 36 and its original provider event ID. Purely scheduled and mixed research requests retain that identity, KHL-specific evidence requirements and the customer's selection/question. NHL observations and undifferentiated hockey calibration are not substituted for KHL evidence. Unsupported KHL settlement detail remains manual; this change adds no automatic live-score or grading claim.

## Source checks

- API documentation: https://www.thesportsdb.com/documentation
- League: https://www.thesportsdb.com/league/4920-Russian-KHL
- Daily source: `eventsday.php?d=YYYY-MM-DD&l=4920`
- Exact selected event: `lookupevent.php?id=ID`

Actual December 24–26 provider responses were inspected and replayed through the edge handler. All nine returned rows retained their original IDs, names and UTC times. December 24 rows included Lada–Avtomobilist at 15:00 UTC, Lokomotiv–CSKA at 16:30 UTC and Shanghai–Dynamo Moscow at 16:30 UTC. These source observations are schedule evidence, not predictions or a claim of complete coverage.

## Validation

`npm run build` completed successfully:

- Reports: 161 passed.
- Checkout: 89 passed, two existing environment skips.
- Research preview: nine passed.
- Sports coverage: 118 passed.
- Total: **377 passed, zero failed, two skipped**.
- TypeScript and Vite production build passed. The existing large-chunk notice remains.

New regression coverage includes twelve edge-route tests, sixteen feed/payment tests and four research-identity tests. It exercises invalid source shapes and statuses, UTC conflicts, bounded reads, exact-ID checkout freshness, capped calendars, failed versus empty days, changed opponents or start times, research deadlines, and mixed NHL/KHL numeric-ID collisions. Rate-limit regressions cover concurrency, queue stopping, shared cooldown across isolates, expiry, independent exact lookups and stale-cache rejection. Request boundaries cover all twelve report languages and a fourteen-event KHL/NHL/boxing selection with a full follow-up question. All tested serialized requests remain within 6,999 characters.

The original illustration's bytes are retained as generated (1586 × 992 PNG); its public asset and build copy are identical. Historical hashed build assets are retained for already-open clients. No customer report artifacts, credentials or private data are committed.

Browser preview showed 30 KHL rows, retained the original NHL card and banner, loaded the distinct KHL illustration, and accepted a mixed KHL/NHL selection. Browser preview and production deployment evidence is recorded in the release pull request. No API subscription, paid Swarm job, wallet signature, payment, refund or settlement action is part of this validation.
