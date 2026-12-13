# Round 3 council: one-page summary

**What it was.** A scripted review of the finished BriefReady, organised as 100 squads by the Round 3 rubric
(completeness 25, improvements 20, reliability 20, usability 20, documentation 15). Squads are roles in that
process, not separate AI agents; personas such as "first-time user" are simulated. Every claim of "pass" has a
logged command, exit code and log file. The work was done with an AI assistant (Claude, in Claude Code).

**Coverage.** 44 squads ran; 56 were not started, so their areas were not reviewed.

**Findings.** 12, each reproduced: 8 major, 4 minor, no critical. 10 fixed with a regression check each:

- double-click closing the sign-in choice;
- 12 unnamed copy buttons;
- focusable hidden drawer;
- light-mode contrast;
- accessible names;
- undocumented env variables;
- no focus ring on the request box;
- no-key wording that described a sample that no longer exists;
- raw library errors on damaged files;
- a security scan that failed on a fresh README setup.

2 open:

- the PDF's 2 wrong and 10 outdated statements (exact replacement text written);
- mobile load, about 4.5 s largest paint on a throttled phone profile (cause measured; fix on the roadmap).

**Verification.** Three finalist squads re-ran everything from a fresh clone using only the README.

**Final run on the submission commit.**

| Suite | Result |
|---|---|
| Server | 170 / 170 |
| Browser | 7 / 7 |
| Round 2 checks | 16 / 16 |
| Security check | 16 / 16 |
| Journeys | 20 / 21 (mobile load) |
| Engine Arena | 9 rounds, 8 clean in a row |

**Gates.** 6 of 7 pass. Claims is blocked until the PDF is re-exported.

**Mistakes in the council's own records**, corrected in the log (the earlier entries are kept):

- three finding numbers swapped from P7, including in the round 1 commit message;
- a wrong tie-break reason for a finalist;
- an overstated arena claim;
- a miscounted Gemini figure;
- an overstated squad count in the README.

**Deployed** to the live site on 13 Dec at `b8f4a27`; production smoke test passed. **Not done.** A screen-reader pass, a real-user test, Firefox and Safari, and the live Gmail
import. Each needs the team or real accounts.

Details: [findings.md](findings.md), [fixes.md](fixes.md), [final-test-report.md](final-test-report.md),
[leaderboard.md](leaderboard.md), [../../KNOWN-LIMITATIONS.md](../../KNOWN-LIMITATIONS.md).
