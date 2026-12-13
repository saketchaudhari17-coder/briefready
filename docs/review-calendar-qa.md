# Engineering review: calendar and the client-answer check

Five independent reviewers each ran a set of engineering skills on the calendar (`site/calendar*.js`) and the client-answer check (`site/answer-quality.js`, `buildScopeCheck` in `site/answer-link.js`). They had read-only access, and every finding came with a repro script. The team then fixed the confirmed findings, writing a test first, and re-ran each reviewer's own repro against the fix.

| Reviewer | Skills run | Findings (critical / high / medium / low) |
|---|---|---|
| Code review | engineering:code-review, mattpocock-skills:code-review, supermatt:code-review, agent-protocols:review, agent-protocols:code-review-and-quality, zizi-skills:code-quality, 10x-Team:senior-engineer, 10x-Team:staff-engineer, senior-engineering-partner, superpowers:requesting-code-review, engineering:tech-debt, agent-protocols:code-simplification | 1 / 4 / 6 / 5 |
| Bug hunt | engineering:debug, superpowers:systematic-debugging, mattpocock-skills:diagnosing-bugs, supermatt:diagnosing-bugs, zizi-skills:debugging-and-error-recovery, agent-protocols:debugging-and-error-recovery, megapowers:systematic-debugging, grill:roast, finecomb | 3 / 5 / 12 / 8 |
| Security (authorised attack on a local copy) | securitymaxxing: audit, diff, injection, redteam, vibe-check, llm; owasp-security-audit; 10x-Team:security-engineer; agent-protocols:security-and-hardening; zizi-skills:security-and-hardening; megapowers:independent-review | 1 / 2 / 3 / 4 |
| QA and testing | 10x-Team:qa-engineer, engineering:testing-strategy, superpowers:test-driven-development, mattpocock-skills:tdd, supermatt:qa, agent-protocols:test, agent-protocols:test-driven-development, zizi-skills:tdd-skill, vercel:verification, superpowers:verification-before-completion, megapowers:verify-and-finish (supermatt:improve-tests can only be started by a person) | 2 / 2 / 8 / 11 |
| Ops, speed and accessibility | 10x-Team:sre, 10x-Team:devops-engineer, 10x-Team:principal-architect, engineering:deploy-checklist, agent-protocols:performance-optimization, agent-protocols:shipping-and-launch, audit-suite: prod-readiness, frontend-eng and a11y-eng, design:accessibility-review, design-skills:accessibility-audit, agentic-council:a11y-audit, agent-protocols:browser-testing-with-devtools | 3 / 2 / 6 / 6 |

Several reviewers found the same problem, so the totals overlap.

## What was fixed

**Client answers (the readiness score can no longer be gamed)**
- The client's answers were trusted to say which brief points they answer, so one answer could confirm every open point. Readiness went from 8 to 78 in the PoC. Now the link's own questions decide, and answers to questions that were never asked are ignored.
- "ASAP" is now checked against every point a question covers, not just the first, and unlinked questions are judged by their wording. The client's free note is checked too.
- If the answer check fails to load, answers are no longer accepted as verified (fail closed).
- The non-answer check was rebuilt:
  - It removes invisible characters, look-alike letters and spaced-out letters.
  - It removes filler words, then consumes non-answer phrases ("idk, you decide").
  - It now covers Hindi, Marathi and Hinglish variants.
  - On a 135-answer probe it went from 60 wrong results to 5. The 5 are documented and left by design: "x", "?a", "dhsjakd", "Exactly" and "Grrrr".
- Accepted answers now reach the AI only inside untrusted-data markers, in both the reply-comparison and the question prompts.

**Calendar**
- Data loss:
  - Undo only undoes the latest change. Ctrl+Z also works.
  - A second tab's changes are never overwritten: the saved copy is re-read before each change, and tabs tell each other about saves.
  - A full or blocked storage now shows a "Not saved" warning.
  - The calendar closes when the app locks.
- Repeats:
  - Moving a series keeps each repeat's status.
  - A Completed or On hold series applies to its repeats.
  - Repeats are computed from the visible range, not walked from the first date. With 200 ten-year daily repeats, a month redraw went from 64 s to 26 ms.
  - Repeats moved far away still show.
- Reminders:
  - A daily task's missed repeats give one notice, not one per repeat.
  - Changing the reminder list does not re-announce what already fired.
  - All-day deadlines remind from 9:00.
  - "At the deadline" fires as a reminder.
- Export (.ics): moved and cancelled repeats are excluded correctly. Repeats on the 29th to 31st follow the month's last day. The repeat end date (UNTIL) uses the right format for all-day tasks.
- Times are computed on the wall clock, so daylight-saving changes don't shift them.
- Speed: with 5,000 tasks the agenda opens in about 60 ms (was 1.5–2.2 s), and a month redraw takes about 26 ms (was over 1 s). The agenda shows 200 rows at a time.
- Keyboard and accessibility:
  - Esc closes the innermost layer and asks before discarding typed text.
  - Focus stays inside the calendar: when a reminder arrives, when a row disappears, and in the Tab loop.
  - In the month grid, arrow keys, Home/End and PageUp/PageDown move between days, and N adds a task on the focused day.
  - Toasts (and Undo) can be reached with Tab.
  - Accessible names start with the visible text.
  - The repeat icon meets the contrast threshold.
- Robustness:
  - Tampered saved data is cleaned: ids are checked, duplicates and broken history entries are dropped.
  - A start date without a time is an error.
  - The notification prompt in older Safari works.
  - A blank project title falls back to "New project".
  - Empty checklist items are skipped.

**Also fixed:** a phone number at the end of one text no longer runs into the next when PII is masked.

## Known and left as is

- The calendar is stored in one browser; there is no sync between devices. Desktop reminders work only while a BriefReady tab is open, so export to `.ics` or Google Calendar for reminders elsewhere.
- In production the Content-Security-Policy is still report-only, as before this work. The new code passes with it enforced.
- One journey check expects every day's "+" in the Tab order. The grid pattern (one stop, arrow keys, N) is used instead.

## How to verify

`cd server && npm test` gives 181 passing. The browser checks are in `tests/browser/python/` (see its README).
