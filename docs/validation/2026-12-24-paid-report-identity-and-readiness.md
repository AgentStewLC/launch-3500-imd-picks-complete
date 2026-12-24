# Paid report identities and readable delivery

## Incident and cause

A customer supplied a screenshot and six-page PDF showing nine purchased events as eighteen empty cards. The PDF reported 27 warnings: nine missing primary forecasts, nine structured validation failures, and nine Markdown-only sections. The structured identifiers copied full provider paths, such as `hockey/nhl:espn:123`, where the schema expects `hockey:espn:123`. Customer research similarly used `research/boxing:research:r-…` instead of `boxing:research:r-…`.

The visual reader rejected those identities and then appended the corresponding Markdown sections as additional events. The page caller also discarded the original customer-research metadata and canonical event ID before validation. That would have kept boxing blocked after an identity repair. The parent prepared the report without its confirmed delivery timestamp, preventing the downstream view from applying that timing check.

The supplied PDF and screenshot are private inputs and are not committed. At the time of this initial release, the customer's original JSON and Markdown were not available; the nine-event regression was a synthetic reproduction of the observed failure shape, not a replay of that private delivery. The subsequently supplied JSON and its follow-up corrections are documented in [Original report follow-up](2026-12-24-original-report-followup.md).

## Changes

- Normalize copied provider-path identifiers only in a display copy, requiring exactly one purchased path, fixture ID, complete matchup, start time and compatible sport. Revalidate the complete event after normalization.
- Keep the original artifacts and strict delivery validator unchanged. Reject incorrect or ambiguous identities, invalid probabilities, intervals, sources and customer verification. A shared team nickname or athlete surname cannot assign another purchase's identity.
- Join JSON and Markdown through the verified identity alias, preserve declared forecast and event ordering, and avoid duplicate cards. Keep rejected events' stable identities.
- Preserve the paid customer-research metadata and forward the confirmed delivery timestamp through the actual report caller.
- Give future mixed and customer-research briefs concrete examples of the canonical identifier format, within the existing prompt limits.
- Show one prominent report-readiness notice for unreadable content. Keep valid events in partial reports, and open the original research when no cards can be displayed. Explicit insufficient-evidence decisions remain valid research outcomes.
- Omit empty rankings, empty forecast cards and meaningless combined-odds output for unreadable reports. Rank only eligible numeric forecasts.
- Preserve readiness information and original source content in the normal DOM-based PDF, both canvas export modes and Full Research PDF. Export no longer requires an available forecast card.
- Label file-integrity verification separately from forecast availability. Add all new labels in the ten supported non-English languages.

## Validation

`npm run build` passed from `web/`:

| Gate | Passed | Failed | Existing skips |
| --- | ---: | ---: | ---: |
| Reports | 148 | 0 | 0 |
| Checkout | 89 | 0 | 2 |
| Research preview | 9 | 0 | 0 |
| Sports coverage | 86 | 0 | 0 |
| Total | 332 | 0 | 2 |

TypeScript and the Vite production build passed. The existing large-chunk warning remains. The source whitespace check (`git diff --cached --check -- web docs dist/index.html`) passed. Generated bundles retain the existing whitespace in PDF cross-reference and dependency string literals. Historical hashed assets were retained so an already-open client can still load its matching lazy chunks.

The new identity and readiness suites cover nine events becoming nine cards; unchanged primary and alternative choices, probabilities, confidence, risk, named/time-stamped quotes and source URLs; unchanged original bytes and strict validation results; wrong identities and sports; ambiguous metadata; duplicate aliases; partial/empty/qualitative/insufficient-evidence reports; source preservation; PDF export selection; and translated labels. Actual-caller tests cover retained customer provenance, delivery timing and integrity wording. Four customer events plus ten scheduled events fit all twelve report languages with the full question and repeat marker (maximum 6,982 of 6,999 characters).

Independent source review found and resolved two additional guards: mismatched research sports and loose nickname-based Markdown identity inference. No remaining source-review blockers were found.

## Operational boundaries

The release changes the report reader, presentation, PDF exports and request wording. It does not change contracts, settlement behavior, strict backend validation, runtime service URLs or token pricing. No paid research request, wallet signature, payment, refund or manual keeper action was performed.

Swarm completion and matching file hashes establish delivery and file integrity. They do not establish forecast quality. The report now exposes readability separately. A browser check of a public report can verify rendering and PDF export; confirming this customer's exact restored picks still requires their original files or their authorized wallet session.
