# Functionality report (Round 3 council)

Every main journey ran end to end in Chrome and Microsoft Edge, from a fresh clone, without an AI key (labelled
quick check): paste or upload, review, the four stages, history, share link opened in a fresh browser, Stage 4
print scope, offline and outage handling, retry, refresh during a review, two tabs. Results:
[finalists/journeys/journeys.json](finalists/journeys/journeys.json), [round2/checks/round2.json](round2/checks/round2.json).

Fixed: F-0001 (double-click on Review opened and closed the sign-in choice), F-0010 (no-key wording described a
sample that no longer exists), F-0011 (damaged files showed library errors).
With the AI: one synthetic analysis on production returned 4 confirmed points, all located in the request.
The live Gmail import and the answer-link flow on production were not run by this council (they need real
Google sign-in or Firebase access); the answer-link rules pass 18 / 18 in the emulator.
Item-by-item list from earlier work: [../../vendor/FUNCTIONALITY-PASS.md](../../vendor/FUNCTIONALITY-PASS.md).
