# Final test report (Round 3 council)

Run on 13 December 2026 on the submission commit `b12c5ba` (working copy; only untracked personal files and
`.claude/launch.json` differ). Logs: `docs/evidence/council/logs/`, results: `docs/evidence/council/final/`.

| Suite | Result | Exit |
|---|---|---|
| Server tests | 170 / 170 | 0 |
| Browser privacy and XSS suite (Chrome, CSP enforced) | 7 / 7 | 0 |
| Journeys and accessibility | 20 / 21; J7 mobile load: largest paint 7752 ms locally (limit 4000 ms) | 1 |
| Round 2 checks (incl. Edge and dark mode) | 16 / 16 | 0 |
| Security check (incl. Firestore rules 18 / 18) | 16 / 16 | 0 |
| Engine Arena round 9 | 300 attacks, 0 new failures, 8 clean rounds in a row | 0 |

Fresh-clone verification by the finalists at `332d6ac` (README steps only): server 170 / 170, browser 7 / 7,
journeys 20 / 21, round 2 15 / 15 (the dark-mode check was added afterwards), security check 16 / 16:
[finalists/fresh-clone.json](finalists/fresh-clone.json).

The only failing check is the open mobile-load finding F-0008. After the review, `b8f4a27` was deployed to
production on 13 December 2026. The production smoke test passed: health, headers and files, and one live
analysis with 5 confirmed points, all located in the request. The full security check against production
(`--url`) and the mobile-load measurement were not re-run after this deploy.
