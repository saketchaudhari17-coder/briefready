# Round 3, partial run

The first attempt at judges round 3, stopped on 2026-12-05 when both free Gemini keys reached their daily quota.

- 3 runs reached the live engine and passed (J1-01, J2-01, J3-01).
- 2 runs (J8-01, J8-02) tested input rejection (HTTP 400) and passed; they never reach the AI.
- The other files are quick checks (mode "rules") returned while the quota was out. They test the fallback, not the AI engine, so they are not counted in the round 3 score.

The full round 3 (100 runs, live engine) is in `../round-3/`.
