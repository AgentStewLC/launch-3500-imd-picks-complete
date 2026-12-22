# Schedule read recovery

## Reproduced problem

The shared sports calendar waited for every daily scoreboard read. A provider request, or its JSON body, could stay pending indefinitely; the shared refresh then kept its `inflight` lock and Retry could not start another load. Fixture reads also lost their existing timeout when the shared calendar supplied an AbortSignal.

## Repair

`readSchedule` gives each scoreboard day and fixture read one 10-second deadline through response-body consumption. It aborts the individual request and settles the wrapper even if a transport ignores cancellation. Caller cancellation remains independent and propagates to the read. Completion removes the listener and timer.

A failed day becomes a dated coverage gap. Successful days remain available, and a wholly failed required league keeps its unavailable status. Once the refresh finishes, Retry can start a new load. A late response from an expired read cannot overwrite the recovered calendar.

The bound is per read, not a promise that the whole refresh finishes within ten seconds. Existing sequential Cricket phases and the separately bounded MLB path remain unchanged. This repair neither supplies missing provider coverage nor changes preview CORS or upstream rate limits.

## Verification

- Seven new offline behavioral tests cover cancellation, timer cleanup, one budget through headers and body, stalls in both phases, partial schedules, actual shared Retry recovery, and isolation from late results.
- The schedule and fixture regressions pass 13 tests; the complete sports coverage gate passes 52.
- TypeScript and an independent code review passed.
- No provider URLs, source validation, event identity, prices, wallet checks, or payment logic changed.

Live selection and free admission were already verified on production for the preceding release. No paid Swarm job or wallet transaction is part of these tests.
