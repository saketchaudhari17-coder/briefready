# .eml import: evidence

Measured on 14 Dec 2026, on a local copy of the site with the enforced Content Security Policy and the
real API in quick-check mode (no AI key, so no AI calls). All email content is synthetic
(example.com addresses, made-up names). Nothing here was measured on the live site.

## The judge path: Gmail "not switched on" to a finished review

Test: `tests/browser/eml-import.e2e.test.js`, first test (Playwright, installed Chrome, 1280 x 860).

| Step | Click |
|---|---|
| Press **Gmail** (the dialog says Gmail import is not switched on here and shows the .eml path) | 1 |
| Press **Try a sample email** (preview: from, subject, date, 3 messages found, what was removed) | 2 |
| Review the preview and press **Use this text** (the request box is filled and focused) | 3 |
| Press **Review request** | 4 |
| Press **Continue without signing in** | 5 |

Measured: **5 clicks**, **7.3 s** of automated time from the Gmail button to the finished review
(quick check). The test edits the request text once before "Use this text" to show it can be edited;
that typing is not counted as a click. A person reading the screens takes longer than the script; we
have not timed real users.

With their own file instead of the sample, the path is the same with "Email file (.eml)" and the file
picker in place of steps 1 and 2.

## Fixtures

Ten synthetic files in `tests/fixtures/eml/`, each with its own parser test in
`server/test/email-parse.test.js`, and all ten also imported through the real file picker in the browser:

`01-plain`, `02-html-only` (encoded headers, tracking pixel, script, Gmail quote), `03-base64`,
`04-quoted-printable`, `05-hindi`, `06-outlook-quote` (windows-1252, legal footer), `07-forwarded`
(iso-8859-1), `08-attachments` (inline image, Hindi file name, a text attachment with an injection line;
attachments are listed and never read), `09-thread` (4 messages), `10-damaged`.

## What the tests check

| Area | Where | What |
|---|---|---|
| Parser | `server/test/email-parse.test.js` (25 tests) | Fixtures, hidden text, image placeholders, hostile files (nesting 40, 1000 parts, oversized text, five slow-pattern HTML cases, 20,000 attribution lines), each under 1.5 s |
| Same as pasting | `server/test/eml-equivalence.test.js` (3 tests) | The sample .eml and its pasted text give the same masked text, points, questions and checklist; every quoted point quotes the imported text; Confirmed needs a quote from the email (labelled scripted model) |
| Privacy and XSS | `eml-import.e2e.test.js` | Reading the file sends nothing; the review sends only the request box text, to this site only; no headers, MIME, subject or attachment data sent; nothing raw kept in browser storage; payloads in From, Subject, body, attachment and file names never run |
| Hostile email | `eml-import.e2e.test.js` | Parsed in a Web Worker; hidden text and AI instructions reported; the tracking pixel is never requested; no CSP errors |
| Errors | `eml-import.e2e.test.js` | Not an email, empty, over 3 MB, damaged, no text: each in plain words with "Choose another file" and "Try a sample email" |
| Accessibility and phone | `eml-import.e2e.test.js` | 320 px with touch: phone guidance, a file button (no drag needed), no sideways scroll, axe WCAG 2.1 AA with no violations on the dialog, Tab and Shift+Tab stay inside, keyboard-only import, focus returns to the request box |

## Runs for this step

| Suite | Result |
|---|---|
| Server tests (`cd server && npm test`) | 274 / 274 |
| Browser tests (`cd tests/browser && npm test`) | 15 / 15 |
| Security check (`node scripts/security-check.mjs`) | 16 / 16 |
| Client build (`cd client && npm run build`) | passes |

The council journeys were not re-run for this step; the last run (after parser step 3) was 19 / 21,
with the two known failures that predate the email work (J4 overflow at 320 px, J7 LCP locally).

## Known limits

- Classic Outlook `.msg` files are not supported; the dialog says so and suggests pasting the text.
- Phones rarely let you save an email as a file; the dialog says pasting works just as well there.
- Gmail import works only for Google accounts added as test users of the app.
