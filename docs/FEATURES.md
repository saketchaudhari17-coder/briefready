# Features

What BriefReady does today, as checked on 13 December 2026. Each line names where to see it and what tests it.
Live site: https://briefready-gamma.vercel.app

## The core workflow: one request in, an editable brief out

| Feature | Where | Tested by |
|---|---|---|
| Paste a request (20 to 20,000 characters), or type, dictate, drop files or import an email | Landing and "New request" | journeys J2 (bad inputs, length limit), round 2 R2.files, R2.mic |
| Every point labelled Confirmed, Unclear or Missing; Confirmed and Unclear points quote the client's words, highlighted in the original text | Stage 1 | `server/test/evidence.test.js`, invariants, Engine Arena (9 rounds: one quote-offset fault found in round 1 and fixed, none since) |
| Vague words ("modern", "ASAP", "jaldi") and decisions the request does not settle, ordered by impact | Stage 2 | engine tests, extraction evaluation (`server/eval/README.md`) |
| Contradictions inside the request, both sides quoted and left open | Stages 1 and 2 | `server/test/pipeline.test.js`, `server/test/validation.test.js` |
| Questions for the client, prioritised, copyable as email, WhatsApp or a plain list | Stages 2 and 4 | journeys J3, `server/test/council-fixes.test.js` |
| Brief and checklist from confirmed points only; every open field reads TO BE CONFIRMED; every field editable | Stage 4 | journeys J3.tbc, invariants |
| Export PDF of the brief only; share a read-only link (optionally passcode-locked, optional expiry) | Stage 4, header | round 2 R2.print, R2.share |
| History in the browser, encrypted at rest | History drawer | browser suite (7 tests), journeys J5, J8 |

## The three Round 2 improvements

Mapped word by word to the Round 2 wording in [IMPROVEMENTS.md](IMPROVEMENTS.md).

1. **Client answer link.** The client answers the questions on a page of their own; the answers come back into the brief. Bearer link: anyone with it can read those questions. Expires, can be turned off, answered once (Firestore rules, 18 tests).
2. **Email import.** .eml import works for everyone; Gmail button works for approved test accounts. The .eml file is read in the browser and never uploaded; quoted history, signatures, legal footers and hidden text are removed, attachments are listed but not read, and later messages are kept as client replies. A sample email is built in. Measured path: Gmail "not switched on" to a finished review in 5 clicks (automated; [evidence](evidence/eml-import.md)). Tests: `server/test/email-parse.test.js`, `server/test/eml-equivalence.test.js`, `tests/browser/eml-import.e2e.test.js`.
3. **Scope changes across replies.** Each client reply is checked against the first request and up to nine earlier replies. Changes are tagged added, removed, moved or clarified; conflicts with earlier messages are shown with both quotes and stay open until the user decides. Locked-test recall 86.7 % (13 of 15).

## Also in the product

- **Quick check without the AI.** No key, quota used up or model down: the user's own text is checked with rules, nothing is marked Confirmed, and the page says so.
- **Trade checks** for 12 small-business trades (printing, tailor, caterer and others): blocking questions in English or Hinglish, local units, risky terms, a printable order slip. Never confirms anything.
- **Project type lens** (web and app, creator sponsorship, video editing, brand and design) adds that kind of work's checks.
- **Dates to confirm.** Festival and relative dates ("Diwali ke 10 din pehle") become a suggested date and a question.
- **Terms to agree.** Risky wording (unlimited revisions, payment after launch) with the exact quote and a polite reply.
- **Privacy controls.** Masking before any AI call, "Review what is sent to the AI", private mode, auto-lock, wipe everything.
- **Light and dark themes**, keyboard use throughout, reduced motion respected.
