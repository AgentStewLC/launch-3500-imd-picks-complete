# Diagnostic grading safeguards

This branch follows 9ca35f4. It affects the browser's historical record and diagnostics. The Cloudflare learning pilot is separate.

- Reject mismatched scoreboard units, unsupported score families, empty explicit rules, missing structured lines and periods incompatible with the score feed. Legacy missing rules can still use the existing final score convention. This is intentionally conservative and does not cover every language or market. Review held picks instead of inferring wins or losses.
- Keep original customer forecasts and payment code unchanged. Isolate older browser snapshots, parameters, history and feedback using versioned keys. Old data remains on the device. The new diagnostic sample can be smaller until the history is read again.
- Reject invalid result chronology and prevent a shifted event from supplying a label for a stored prediction. Repeated local comparisons are descriptive. No browser-selected candidate may be written or activated.
- Tests cover synthetic corners vs goals, sets vs points, incompatible periods, missing lines, blank rules, valid team scores, repeated favorable comparisons, old records and implausible timestamps. No claim of improved live accuracy.
- Run npm ci --ignore-scripts then npm run build -- --outDir /tmp/imd-phase2-dist from web. 398 passed, 2 skipped (Forge and Anvil fork), no failures. Keep earlier assets for already-open clients. Roll back by restoring the previous Pages deployment.
