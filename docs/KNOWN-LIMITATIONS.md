# Known limitations

Checked on 13 December 2026. The README's "Known limitations" section is the short version of this page.

| Area | Limitation | Evidence |
|---|---|---|
| Mobile load | On a throttled mid-range phone profile (4x CPU, 1.6 Mbit/s) the landing page's largest paint takes about 4.5 s on the live site (7.7 s on the uncompressed local server). It waits for the 491 KB main script. Priority hints were tried and gave no gain. | [f-0008/investigation.md](evidence/council/f-0008/investigation.md) |
| PDF | The How-It-Works PDF has 2 wrong and 10 outdated statements. The replacement text is written; the PDF has no editable source here, so it must be re-exported by its owner. | [pdf-changes.md](evidence/council/pdf-changes.md) |
| AI quota | The shared free-tier key allows about 15 model calls a minute and 500 a day; past that, users get the quick check until the quota resets. On the free tier Google may use prompts to improve its products. | README, `GEMINI_TIER` |
| Speed | An analysis usually takes 7 to 17 s, and up to 58 s. | judges' runs, `docs/review-council.md` |
| Language | Hinglish is handled by word lists and prompt rules; other languages are untested. | README |
| Accessibility | Automated checks (axe-core, WCAG 2.1 AA rules, light and dark) and keyboard checks pass; no screen-reader pass with NVDA or VoiceOver has been done. | journeys J1, J3, J6, J8; round 2 R2.dark |
| Evaluation | The locked test split of the 120-request extraction set has not been run. The reply-scenario labels were written with AI help and not yet reviewed by a person. | `server/eval/README.md`, `docs/vendor/EVALUATION.md` |
| Gmail import | Tested by parsing and XSS tests; the live Gmail flow was not run by the Round 3 council because it needs a real Google sign-in. | gate "improvements" |
| Links | Brief and answer links are bearer links: anyone who has the link can read it. | SECURITY.md |
| Browser storage | Encryption does not protect against a harmful browser extension or someone using the unlocked browser. History does not sync between devices. | README |
| Content-Security-Policy | Sent in report-only mode in production; enforced in all tests with 0 violations. | security check row 3 |
| Bundle source | The website's source is not in this repository, so UI changes are patches and companion scripts. | README "About site/" |
| Trades and dates | Trade detection uses word lists; holiday data covers 2026 and 2027 central government lists only. | `docs/vendor/TRADES.md` |
| User testing | No test with real users is recorded; the review councils used simulated personas. | [TESTING.md](TESTING.md) |
| Not checked | 56 of the council's 100 review squads were not started, so their areas (for example some answer-link edge cases and print layouts per browser) were not reviewed in Round 3. | [leaderboard.md](evidence/council/leaderboard.md) |
