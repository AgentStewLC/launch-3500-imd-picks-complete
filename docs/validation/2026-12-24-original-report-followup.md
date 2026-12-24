# Original report follow-up

## New evidence

After the initial report-reader release, the customer supplied the original structured JSON. It contains eight declared primary forecasts and eight alternatives, plus one explicit customer-research `insufficient-evidence` decision. The research event has no markets or numeric forecast. The original low confidence and forecast-only decisions must remain visible.

The current reader can project all nine structured records when provided with matching event metadata. The featured research template reproduces the supplied report's research identity and request claims. The original paid request body, confirmed delivery timestamp and companion Markdown have not been independently retrieved in this follow-up. Offline metadata reconstruction and synthetic Markdown must not be described as a full authenticated live-order replay.

The PDF includes a research heading with a trailing `|` context annotation. It does not establish that this annotation was part of the immutable purchased event name. The regression therefore models this as a companion Markdown heading, while preserving the exact purchased-name guard.

## Changes

- Match a research Markdown heading's single trailing context annotation only when both complete distinct participants match a uniquely identified purchased event. Explicitly different event IDs, times, sports or purchased claims cannot be overridden. The original source heading and text remain unchanged.
- For two-way handicap markets, project each outcome's explicitly stated signed line when both labels match the two complete participant names, their signs are opposite and their magnitudes match the finite shared market line. This prevents a home-side alternative from inheriting an away-side reference sign. The raw shared line, choices, probabilities, confidence and quote metadata are unchanged.
- Use the same signed-line projection for the structured primary in legacy report views. No settlement engine, contract or payment behavior changes.
- When an event-level verdict and tier are both omitted, preserve a primary market's `probability-only` or `no-pick` verdict in the legacy projection. Its original forecast and recorded quote remain available. Explicit final decisions retain their existing precedence.

## Verification scope

The final `npm run build` completed successfully: 345 passing tests, zero failures and two existing environment skips (161 report tests, 89 checkout tests, nine preview tests and 86 sports tests). TypeScript and the Vite production build passed; the existing large-chunk notice remains.

Focused regressions cover exact research identity boundaries, mixed identified and unnumbered Markdown, decorated research headings, duplicate prevention, signed handicap primary and alternative choices, detailed price rows, unchanged source data and strict validation, and forecast-only verdict propagation.

The private structured input is replayed separately from committed synthetic regression fixtures. Both structured-only and synthetic companion-heading replays produced nine readable cards, eight primary forecasts, eight alternatives and the original customer-research reason, with no reader problems. The rendered card HTML included all nine events and the research explanation. The replay checked all sixteen original forecast selections and probabilities, confidence and recorded quotes; the source input and strict-validation results remained unchanged. No private report, screenshot, PDF or original JSON is committed or publicly hosted.

The final build and deployment evidence is recorded in the pull request. No paid research request, wallet signature, payment, refund or manual keeper action is performed.
