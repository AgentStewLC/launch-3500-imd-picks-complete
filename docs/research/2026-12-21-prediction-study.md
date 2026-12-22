# Prediction study: offline P3c preview

## Scope and conclusion

The [published IMD PICKS study](https://github.com/Identity-md/research/blob/main/jobs/0625dfe6-d65a-45b9-9728-44996542c3ff/files/artifacts/goal/writeup/report.md) supplies a shorter prediction prompt, P3c, and a proposed future evaluation. This change preserves P3c as an **offline research candidate** and adds reproducible comparisons with the current application. It does not replace the production prompt.

The candidate passes this repository's 720-case synthetic comparison matrix: the actual payload validator accepts it, the actual event readers recover the complete ordered identities, and the actual stable and legacy selection IDs match the current builder. Its serialized payload is shorter in every matrix case. These are compatibility measurements, not evidence of better predictions, lower actual bills, faster reports, or a betting advantage.

The report distinguishes synthetic checks, retrospective EPL diagnostics and unrun forecast comparisons. No IMD/AI/bookmaker comparison or decisive prospective trial established an improvement. Its historical diagnostics do not validate this candidate. See report sections 5, 6 and 8 for those limitations.

## Provenance

This note follows the implementation task's 21 December filename. The published report itself is dated **22 December 2026**.

| Item | Exact identity |
|---|---|
| Public research job | `0625dfe6-d65a-45b9-9728-44996542c3ff` |
| Report Git blob | `11ffb90a00b2bc89f8ac3f2cb9adcf87f533bdd9` |
| Audited and locally compared source commit | `be7681e6827fb9d516dc705ed78529ace4890a40` |
| Local preview version | `imd-picks.p3c-preview/1` |
| Published embedded core SHA-256 | `42079b2d16f259e879522c69c07d9828bffd724c87b6ff5c8238a4d303f5ac4e` |
| Published corrected full module SHA-256, before the report removed fixture-only exports | `f339bdd04c58e5be3e53c879fad3693a8614ea74c6d1285c5d40d84854901176` |
| Published and locally verified template SHA-256 | `cb2d08546a0eb4e1e59045d8057c5e43bbd1bb6ad9402f1b180f9a2127289a60` |

The source between `BEGIN PUBLISHED P3C CORE` and `END PUBLISHED P3C CORE` in [p3c-preview.mjs](../../web/research/p3c-preview.mjs) is the report's embedded JavaScript, preserved byte for byte with LF and its final newline. A test checks its core hash and template hash. The surrounding provenance constants and guarded preview API are local additions. The complete local file therefore has a different hash from the published core and full module.

Before executing the source, the renderer and its imports were inspected. Its executable operations are string rendering, input checks, parsing and local hashes; the research instructions are string data. The comparison invokes no forecast model, network request, admission service, order, wallet or payment operation. Source findings refer to the [pinned orders.ts](https://github.com/AgentStewLC/launch-3500-imd-picks-complete/blob/be7681e6827fb9d516dc705ed78529ace4890a40/web/src/orders.ts), not an independently verified deployed revision.

## Files and repeatable checks

- [p3c-preview.mjs](../../web/research/p3c-preview.mjs) contains the preserved candidate and `previewP3c(games, options)`.
- [p3c-compare.mjs](../../web/research/p3c-compare.mjs) supplies synthetic cases, a pure comparator accepting the actual orders module, and size summaries.
- [p3c-preview.test.mjs](../../web/tests/p3c-preview.test.mjs) loads the application's real TypeScript with its existing `load-ts.mjs` helper and runs the comparisons. It uses real selection hashes, not hash stubs.

From `web/`, using the existing installed dependencies:

```sh
node --test tests/p3c-preview.test.mjs
P3C_COMPARISON=1 node --test tests/p3c-preview.test.mjs
```

The second command prints measured comparison diagnostics. The test helper writes temporary bundles outside the application and removes them afterwards. The suite disables `fetch` and confirms that no network attempt occurred. No install or production build is required for this check.

The guarded API accepts the existing game fields `key`, `label`, `start`, `espnId`, `league.{name,path,sport}`, and the optional card-opening flag. Its options are `question`, `feedback`, `lang`, `attempt` and `coupon` (which must remain false). For example:

```js
import { previewP3c } from "./research/p3c-preview.mjs";

const preview = previewP3c(syntheticGames, {
  question: "Which assumption matters most?",
  lang: "en",
  attempt: 1,
});

// Inspect locally only. Do not pass this candidate to checkout.
console.log({ fits: preview.fits, limits: preview.limits,
  version: preview.previewVersion, submissionAllowed: preview.submissionAllowed });
```

`submissionAllowed: false` labels the result; it is not an application authorization control. No production module imports this candidate. `fits` reports size/serialization checks only. Live admission, payment and forecast behavior were not exercised.

## Measured comparison

Measured on Node `v24.24.0`, using the unchanged current `orders.ts:jobBody` as the comparator. This is a newly defined **720-case matrix**, not a claim to reproduce the report's different 726-case matrix:

`3 batch sizes × 2 layouts × 4 languages × 5 questions × 3 feedback records × 2 attempts = 720`.

Sizes are 1, 5 and 14. Layouts are reversed mixed-sport and EPL-only slips with long synthetic labels. Languages are English, Hindi, French and Japanese. Questions include empty, a Hindi paragraph, 280 Hindi UTF-16 units, quotes/backslashes and emoji. Feedback is empty, irrelevant or relevant. Attempts are 1 and 2.

| Events | Cases | Current mean / max serialized code points | P3c mean / max serialized code points | P3c above preferred 6,500 | Compatible cases |
|---:|---:|---:|---:|---:|---:|
| 1 | 240 | 6,809.53 / 6,999 | 4,485.15 / 4,775 | 0 | 240 |
| 5 | 240 | 6,580.85 / 6,997 | 5,153.32 / 5,558 | 0 | 240 |
| 14 | 240 | 6,722.23 / 6,998 | 6,461.82 / 6,921 | 96 | 240 |

Every matrix case checks the actual `validatePayload`, complete ordered league/path/label/start/provider-ID tuples, question and attempt readers, `selectionIdsOfBody`, native three-stage contract and artifact declarations. Stable and timed legacy selection IDs match `jobBody` in all 720 cases. A shorter payload is not a measured token, cost, latency or accuracy improvement.

Additional checks cover all 12 current language keys, every 1–14 tier boundary, quoted/emoji names, card-opening caveats, whitespace normalization, explicit attempt/question identity changes and negative inputs. All **9 focused tests passed**. The separate 14-event boundary fixture accepted exactly 6,999 serialized code points and refused 7,000 without returning a truncated body. Its starting headroom was 81 code points; that is a property of this fixture, not a universal bound or the report's separate stress case.

The candidate checks the 6,999 serialized-code-point and instruction-sum limits, 16,384 UTF-8 bytes, 3,000 UTF-16 units per step, and shared objective plus longest step plus 400 within 8,000 UTF-16 units. The preferred 6,500 target remains a preference: 96 matrix cases exceed it while satisfying hard limits.

## Deliberate limitations and differences from checkout

These were retained and tested, rather than silently changing the published prompt to obtain a pass.

| Area | Difference or remaining limit |
|---|---|
| Coupon mode | Current `jobBody` has a sixth coupon argument and skips the normal question-length clipping in that mode. The published positional renderer has no coupon parameter and JavaScript ignores extra arguments. The guarded `previewP3c` explicitly rejects `coupon: true` and unknown options. It must not be used as a coupon adapter. |
| Follow-up length | Production normalizes whitespace and clips normal questions at 280 UTF-16 units. P3c normalizes but rejects longer questions. It also rejects braces, lone surrogate units and the reserved `Fresh research request #` text. Some ordinary customer text can therefore be rejected. No question is silently shortened by the preview. |
| Language | All 12 current language keys pass request checks. Unknown keys are rejected by P3c; the current builder effectively falls back to English. No generated translation or localized card/PDF was tested. |
| Provider identity | P3c demands globally unique raw provider IDs within a slip. The application identifies fixtures by provider path plus ID. P3c therefore rejects a two-sport slip with the same raw ID on different paths even though the current reader accepts both. Real provider collision coverage remains open. |
| Labels and formats | Braces, controls, parser-reserved strings, duplicate keys, unmapped sports and some identifier formats are rejected. Calendar rollover and timezone-free starts are rejected. Arbitrary long labels are not guaranteed to fit. The source candidate does not truncate them. |
| Feedback | P3c uses a fixed 100-unit relevant-record budget. Current roomier levels can retain more. This is contextual feedback, not a fitted recalibration model. |
| Size adaptation | P3c has one fixed template and fails closed on oversize; the current builder selects among five compression levels. All tested matrix inputs fit, but that does not establish coverage of every live input. |
| Return shape | The preserved `render`/`jobBody` aliases are reference exports. They do not return all production checkout fields such as `slipId`, `legacyId` and the projected games list. Use the guarded offline API only; this is not a replacement checkout module. |
| Version | The published schema retains brief version `8.4.0`. The external preview version and hashes distinguish this candidate. Future integration needs explicit persisted candidate identity; the brief string alone cannot distinguish it. |
| Evidence/value rules | The text requests dated sources, fresh matched quotes, conservative EV, settlement states and distinct alternatives. Rendering and payload validation cannot enforce factual truth, quote capture, coherent model probabilities or downstream display behavior. |
| Comparison target | The report's controlled trial prompt P differs from native P3c. A result for P cannot establish P3c performance without a defined adapter/amendment before validation, or a separate native trial. |

## Before considering adoption

First resolve compatibility for the intended native input population, including coupon policy and composite provider identities. Then exercise real-shaped saved identities and the quote/settlement/card/PDF pipeline in isolated fixtures, retaining the original primary and any reason for no demonstrated edge. A runtime contract must enforce source/quote timestamps, exact market identity and settlement requirements; prompt wording alone cannot provide that guarantee.

Record the candidate version, source and quote captures, information cutoff, stage times, usable-output time and all failures. Keep controlled experiment records distinct from native paid reports. Any future forecasting evaluation needs a frozen comparison and untouched prospective outcomes; this preview launches none. The report's sample-size plan, rights/coverage assumptions, eight-call selection workload and stringent missingness gate need a separate feasibility decision before an experiment is authorized.

No production prompt replacement, paid experiment, extra research job, live order, contract/wallet operation or deployment was performed by these offline preview checks.
