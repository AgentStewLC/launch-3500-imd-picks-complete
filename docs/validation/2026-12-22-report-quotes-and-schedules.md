# Report quote recovery and upcoming schedules — 2026-12-22

## Problems addressed

A customer-provided 14-event NHL/NBA PDF showed 28 reader warnings: one missing-primary warning and one structured-validation warning for each event. The structured failures included an invalid decimal, an invalid observation time and derived-price arithmetic. The original report payload was not available in this workspace; regression coverage uses synthetic variants of existing test fixtures, not a copy of the customer's private report.

The reader already supported time-only quote recovery, but a malformed or placeholder price object prevented that recovery. A rejected structured report could then fall back to heuristically ranked Markdown table outcomes. This could contradict the missing-primary warning, attribute a site-selected outcome to the Swarm, and lose the report's stated event risk.

Upcoming ESPN schedules depended on a separate custom scoreboard relay. Bounded reads from this environment returned an explicit Cloudflare browser-signature denial from the relay while the public ESPN primary returned valid CORS-enabled responses for Big Bash League, IPL and NHL. The customer's pattern of surviving non-relay sports is consistent with this dependency failure; these checks do not establish that every visitor received the same denial.

## Changes

- Upcoming schedules use the existing public ESPN primary provider directly, keeping stable league/event IDs, day-level deadlines, cancellation, dated gaps, Cricket calendar selection and confirmed-time checks.
- Valid empty scoreboards are kept distinct from failed or unreadable schedule responses.
- Report display recovery quarantines unusable quote observations and reruns the complete structured forecast checks before showing a declared primary or alternative. Valid original quotes are preserved; unobserved odds are not filled in.
- Genuine non-price validation failures stay visible and cannot produce a new primary by ranking the Markdown tables.
- Quarantined quotes have an explicit localized unavailable-quote label. Combined theoretical odds require a web source in addition to the existing exact-selection, bookmaker and time checks.
- New research requests make price optional and instruct the writer to omit an unavailable price and its derived fields instead of emitting placeholder objects. Compact 14-event payload limits remain enforced.

The financial delivery validator and original report artifacts are unchanged. The customer's supplied PDF is not committed. No paid research, wallet signature or financial transaction is part of this validation.

## Verification

- Integrated `npm run build`: **278 passed, 0 failed, 2 existing environment skips** (126 report, 86 checkout, 9 research-preview and 57 sports tests). TypeScript and Vite production build passed.
- Synthetic 14-event report: 28 pre-recovery warnings become zero display errors; all declared selections, probabilities, alternatives and HIGH risk survive, with ten valid canonical quotes and four genuinely unavailable quotes.
- Invalid probabilities, intervals, event identities, sources, timing, declared outcomes, original verdicts and weak-evidence picks stay blocked. Strict raw delivery-validation results remain unchanged.
- New compact-request regression covers 14 long-named mixed events including Cricket, a full follow-up question and repeat attempt 2 in all 12 report languages without exceeding existing limits.
- Independent source review cleared both the report recovery and the schedule/card/prompt changes. `git diff --check` passed.
- Existing hashed static assets are retained so already-open clients can still fetch their older lazy-loaded chunks.

Preview and production verification follow the exact reviewed build.
