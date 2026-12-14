# Testing

Every number below comes from a logged run on 13 December 2026, repeated from a fresh clone at commit `332d6ac`
([fresh-clone.json](evidence/council/finalists/fresh-clone.json)). Logs are in `docs/evidence/council/logs/`.

## How to run

```bash
npm install && npm test                                  # server: 274 tests (14 Dec), no AI key needed
cd tests/browser && npm install && npm test              # browser: privacy, XSS and .eml import, Chrome, CSP enforced
node tests/browser/council-journeys.mjs <out-dir>        # journeys, accessibility, mobile load (21 checks)
node tests/browser/council-round2.mjs <out-dir>          # edge cases, Edge browser, dark mode (16 checks)
node scripts/security-check.mjs                          # 16 checks (Java and npm install in tests/firestore needed)
node tools/arena/run.mjs                                 # one Engine Arena round, 300 attacks
```

## Results

| Suite | What it covers | Result |
|---|---|---|
| Server (`server/test`) | Engine, quote validation, masking, scope and reply conflicts, trades, dates, site patches, env docs, arena regressions, .eml parser (10 fixtures, hostile files) and import-equals-paste | 274 / 274 (14 Dec) |
| Browser (`tests/browser/privacy.e2e.test.js`, `eml-import.e2e.test.js`) | Encryption at rest, migration, session purge, wipe, XSS render paths; .eml import: judge path (5 clicks), errors, drop, hostile email in a Worker, all 10 fixtures, raw file never sent or stored, keyboard and focus trap, axe and 320 px | 15 / 15 (14 Dec) |
| Firestore rules (emulator) | Answer links: expiry, turn-off, answer once, field limits | 18 / 18 |
| Journeys (`council-journeys.mjs`) | Landing and workspace with axe-core (WCAG 2.1 AA rules), bad inputs, length limit, double-click, quick check, trades, history, drawer focus, 320 px, keyboard focus, mobile load | 20 / 21 (J7 mobile load fails: known limitation) |
| Round 2 checks (`council-round2.mjs`) | Reduced motion, 200 % zoom, 4K, offline, API 503 and retry, refresh mid-review, two tabs, empty history, share link in a fresh browser, print scope, damaged files, no microphone, no-key wording, dark mode, Microsoft Edge | 16 / 16 |
| Security check | Headers, CSP with scripted flows, audits, SBOM, licences, secret scan of history and site, injection corpus (126), rate limits | 16 / 16 locally; 17 / 17 against production on 12 Dec (before the council's fixes were deployed) |
| Engine Arena | 10 squads of seeded attack generators against the real engine code with simulated models | 9 rounds × 300 attacks; 2 real faults in round 1, fixed; 8 clean rounds since |
| Extraction evaluation | 120-request gold set, validation split n = 30 | F1 94.9 %, 0 % unsupported confirmations; test split not run |
| Reply-scenario evaluation | 60 synthetic scenarios, locked test split | Conflict recall 86.7 % (13 / 15) |

## Changes made because of testing (Round 3 council)

12 findings, each with steps, expected and actual result, root cause and a regression check:
[findings.md](evidence/council/findings.md). 10 are fixed ([fixes.md](evidence/council/fixes.md)); 2 are open
and listed in [KNOWN-LIMITATIONS.md](KNOWN-LIMITATIONS.md).

## What the tests do not cover

- A screen-reader pass with NVDA or VoiceOver.
- The live Gmail import (needs a real Google sign-in; .eml import works for everyone; Gmail button works for approved test accounts.)
- Real people timing the .eml import; the 5-click path in [evidence/eml-import.md](evidence/eml-import.md) is automated.
- Firefox and Safari (only Chrome and Edge were run).
- Real users. No test with real users is recorded in this repository. The testers and "users" in both review
  councils ([review-council.md](review-council.md) and the Round 3 council) are simulated personas. A five-person
  hallway test is planned (roadmap item 12).
