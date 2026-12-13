# Exact text changes for the How-It-Works PDF (Council finding F-0007)

`docs/reports/BriefReady-How-It-Works.pdf` has no editable source in this repository, so the council cannot change
it. Below is each place where the PDF disagrees with the code, with the replacement text. Page numbers are the
printed page numbers. The evidence for each change is in `docs/evidence/council/claims.csv` (claim ID in brackets).

Apply all of these, re-export the PDF, and then the "claims" sign-off gate can be re-checked.

## Wrong (must change)

| Page | Now says | Replace with | Claim |
|---|---|---|---|
| 10 (09 B) | "creates a private link /answer/#<id>" | "creates a link /answer/#<id>. It is a bearer link: anyone who has it can read those questions until it expires or is turned off." | C17 |
| 10 (09 B) | "The ID is 22 random characters (132 bits)" | "The ID is 22 characters carrying 128 random bits" | C16 |

## Out of date (should change)

| Page | Now says | Replace with | Claim |
|---|---|---|---|
| 4 (03, step 03) and 6 (05, step 2) | "30 AI requests per IP address per 10 minutes (a fixed window held in the server's memory)" | "30 AI requests per IP address per 10 minutes (60 for signed-in users), plus a daily cap on all AI calls. Counters are kept in a shared Upstash store when it is configured, otherwise in each server instance's memory." | C06 |
| 4 (03, step 04), 6 (05, step 4), 13 | "Emails and phone numbers become EMAIL_1 and PHONE_1" / "Emails, phone numbers in the request: REPLACED" | "Emails, phone numbers, card numbers, Aadhaar, PAN, GSTIN, IFSC, UPI IDs, bank account numbers and secrets such as passwords and API keys become numbered placeholders (EMAIL_1, PHONE_1, …)" | C08 |
| 8 (07, step 1) | "Trade checks come from the project type." | Add: "For shop orders, 12 trades (printing, tailor, caterer, decorator, carpenter, garage, installer, photographer, bakery, gifting, movers, salon) are detected from the request's own words. Stage 2 shows the words they were detected from, the questions that block the price or date, notes on local units, risky terms and busy seasons, and a printable order slip. The user can change or hide the trade. Nothing here is marked Confirmed." | C13 |
| 10 (09 A) | "The reply goes to /api/compare-scope with the current brief as the baseline." | Add: "It also receives the earlier client messages (the first request and up to nine replies). A reply that contradicts something the client said before is shown as a conflict, with both quotes checked word for word, and stays open until the user records which wording holds. Every accepted change is tagged added, removed, moved or clarified, and a one-page change summary can be copied or printed for the client to approve." | C15 |
| 12 (11), row "Cloud Firestore" and 14 (gap 3) | "An expiry date of 14 days is recorded (see gap 3)" / "Answer-link expiry is recorded, not enforced in our code." | "Firestore security rules in the repository refuse reads after the expiry date and after the sender turns the link off (tested with the Firestore emulator, 18 of 18). Deleting expired documents needs a TTL policy set in the Firebase console." Gap 3 becomes "Fixed in code; the rules must be deployed and the TTL policy set by the project owner." | C18 |
| 12 (11), row "Browser localStorage" | "Each session: the request, the full result, …" | Add: "Stored encrypted (AES-GCM, with a key the page cannot export, kept in IndexedDB)." | C20 |
| 14 (gap 2) | "Sign-in is not checked by the server." | "Fixed: the server verifies the Google sign-in token (RS256, Google's published keys) and gives signed-in users their own limits. History still stays in the browser." | C34 |
| 14 (gap 6) | "No Content-Security-Policy yet" | "A Content-Security-Policy is sent in report-only mode. With it enforced, the scripted flows show no violations in tests; switching production to enforce is the next step." Keep "no screen-reader pass" (still true). | C21, C22 |
| 15 (Evidence table) | "Automated tests … 111 of 111 pass" | "Automated tests: 167 server tests, 7 browser tests (Chrome, CSP enforced), 18 Firestore rules tests; all pass (13 Dec 2026)." Use the counts from the final council run if they have changed. | C23 |
| 15 (honest notes) | "The locked test split has not been run." | "The locked test split of the 120-request extraction set has not been run. The reply-scenario set (60 synthetic scenarios) was run once on its locked test split: conflict recall 86.7 % (13 of 15)." | C27 |

## Add (new since the PDF)

- In 14 (Security, reliability and testing): "Engine Arena: 10 squads of scripted, seeded attack generators hit the
  real engine code every round; a code referee scores them. Two real faults were found and fixed in round 1; the
  following rounds were clean. Every fault found is now a permanent test." (`docs/evidence/arena/`)
- In 13 (Open gaps): "Mobile load: on a throttled mid-range phone profile the landing page's largest paint is about
  4.5 s (production, 13 Dec 2026)." (Council F-0008)
