# Track Record loading and recovery

## Reproduced behavior

The public Track Record can take several minutes on a first visit: it reads historical Ethereum events and verifies older reports and results. The previous implementation processed reports serially. A single unavailable IPFS artifact could use four successive 25-second gateway budgets. During the live check, the page eventually completed; its prolonged spinner alone did not establish a deadlock.

A separate offline regression reproduced a permanent loading state: valid JSON with the wrong shape in persisted backtest snapshots caused processing to throw after the network load. The previous promise handled network rejection but not that later exception.

## Repair

- Process at most three reports concurrently, retaining input order before the existing chronological sort. Stop queued work on failure and drain active reads before releasing the shared refresh.
- Publish stage and completion counts on Home and Track Record while work proceeds. After 30 seconds, show elapsed time and explain that the source reads can take several minutes.
- Publish new statistics only after the complete read, verification and final processing. Never expose a partial success rate.
- Catch both loading and final-processing failures, release the loading state, and permit Retry.
- Preserve the last complete record and its successful timestamp after a refresh failure, label it explicitly, and use a separate cooldown for automatic retries. Manual Retry bypasses the cooldown.
- Ignore malformed persisted snapshots, selections, history and frozen backtest state. Validate dates and existing pre-event chronology; retain valid first-recorded forecasts unchanged.
- Add French status and recovery messages.

No forecast, probability, grading threshold, event eligibility rule, payment requirement or source verification was changed. This is a loading and recovery repair, not evidence of higher future forecasting accuracy. There is no new whole-history timeout; source latency still affects initial completion.

## Verification

Nine new offline tests cover corrupted storage, Date-range failures, preservation of valid snapshots, concurrency, ordering, complete-only metrics, progress, processing failures, retry, cooldown and shared-refresh behavior. The report gate passes 117 tests. TypeScript, diff validation and an independent code review pass.

The preceding production release's public Record completed with 40 analyses, 65 primary wins and 40 primary losses among 105 decided forecasts. Of 288 pre-event primary forecasts, 177 required manual verification and six were pending. These observed figures describe that sample only; the unresolved results are not silently counted as losses or wins. Individual reports remain restricted to their paying wallet in the application.

No payment, wallet approval or paid Swarm job was performed for this validation.
