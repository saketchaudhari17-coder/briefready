# Fixes and their regression checks

Generated from the finding records. A fix counts only with a check that failed before and passes after.

| Finding | Commit | Regression check | Re-verified |
|---|---|---|---|
| F-0001 Double-click on Review request opens and instantly closes the sign-in  | `67d9b36` | council-journeys J3.dialog: double-click keeps the sign-in choice open | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |
| F-0002 Final brief: 12 per-section Copy buttons have no accessible name | `67d9b36` | council-journeys J3.axe (no serious/critical) and a bundle-patch test | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |
| F-0003 Closed history drawer is aria-hidden but its controls stay focusable | `67d9b36` | council-journeys J3.axe | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |
| F-0004 Final brief section labels fail AA contrast in light mode (3.75:1) | `67d9b36` | council-journeys J3.axe | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |
| F-0005 Accessible names do not contain the visible label (landing steps, Hist | `67d9b36` | council-journeys J1.a and J3.axe | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |
| F-0006 server/.env.example misses 10 of the variables the server reads | `67d9b36` | server test: every config variable appears in .env.example | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |
| F-0009 Main request box shows no focus indicator | `67d9b36` | council-journeys J6.focus | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |
| F-0010 No-key wording says "built-in sample analysis" and "Sample mode", but  | `861e31b` | site-scripts bundle-patch test; journeys check the no-key banner wording | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |
| F-0011 Damaged file shows a raw library error with a third-party link | `861e31b` | council-round2 R2.files checks the message has no library text | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |
| F-0012 Security check fails on a fresh README setup: an empty GEMINI_API_KEY  | `332d6ac` | server/test/env-value.test.js | fresh clone at `332d6ac` (docs/evidence/council/finalists/fresh-clone.json) |

## Not fixed

- **F-0007** How-It-Works PDF: 2 wrong and 11 outdated claims: fix in progress. commit field removed: 67d9b36 was attached by the numbering mix-up; the PDF is not changed in any commit
- **F-0008** Throttled mobile LCP 7.4 s on the landing page (local server): won't fix. corrected: cause measured, priority hints gave no gain and were reverted; static first paint is on the roadmap

## Numbering correction

From P7 the Lead used the wrong numbers for F-0006, F-0007 and F-0008, and two commit messages carry them: round 1 (`67d9b36`) and the mobile-load investigation (`5bda303`, which calls mobile load "F-0006"). Round 1 it says "F-0007" for the env example (filed as F-0006), "F-0006" for mobile load (F-0008) and "F-0008" for the PDF (F-0007). The finding records, written when each finding was filed, are the source of truth. The Referee logged the correction in the event log; the earlier events are kept.
