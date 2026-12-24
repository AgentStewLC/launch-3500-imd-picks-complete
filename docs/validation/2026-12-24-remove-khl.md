# Remove KHL from public discovery — 24 December 2026

The owner asked to remove KHL because the free feed's limited coverage and throttling make the feature impractical. The proposed integration in PR58 was closed without merging or deploying it to production. This change starts from the current production commit b867137ab6db48961453bc863c8e997878aead9f.

## Behavior

- Remove the KHL home carousel card and exclude its aliases from public discovery, quick filters and new research category options.
- Remove the KHL examples in the research request and Stake help text.
- Redirect old KHL sports routes, including translated aliases, to the sports directory. Old request query parameters cannot leave an invisible KHL category selected. Editing an old unpaid KHL draft requires choosing a current category.
- Keep the canonical historical KHL identity for existing research, source classification, report reconstruction and saved draft labels. Existing paid content is not rewritten.

## Validation

`npm run build` passed: 346 tests passed, zero failed, 2 existing environment skips. TypeScript and Vite production build passed. The new catalog regression verifies public retirement, legacy alias redirects, preserved NHL navigation and retained historical request identity. Existing research, provenance, report and checkout tests continue passing.

The original production worker, route configuration and runtime configuration are byte-for-byte unchanged. Historical hashed assets are retained for already-open clients. No KHL provider adapter or image from the abandoned addition is included.

Preview and production verification are recorded in the release pull request. No paid jobs or wallet transactions are part of testing.
