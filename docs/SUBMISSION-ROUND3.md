# Round 3 submission: everything to submit

Each item the Round 3 form asks for, with the text to paste. Longer versions are in the linked files.

## 1. The final working project link

https://briefready-gamma.vercel.app

## 2. The final source-code repository

https://github.com/saketchaudhari17-coder/briefready

## 3. The final product PDF

`docs/reports/BriefReady-Final-Report.pdf` (17 pages). Source: `docs/reports/final/report.html`, rendered with
`node docs/reports/final/render.mjs`. Before uploading, fill in each person's two lines on page 17 (Section 13);
see item 9.

## 4. The complete list of features

> BriefReady turns a pasted client request into an editable brief. Input: paste, type, dictate, attach PDF, Word,
> PowerPoint or text files (read in the browser), images, audio and video, or import an email from Gmail or an .eml
> file. Review: every point labelled Confirmed, Unclear or Missing, with the client's exact quote checked by code;
> vague words in English and Hinglish; missing decisions; contradictions; readiness score; risky terms with a
> polite reply; festival and relative dates turned into questions; checks for 12 small-business trades with an order
> slip; a labelled quick check when the AI is unavailable. Client work: prioritised questions copied as email,
> WhatsApp or a list; a client answer link; reply comparison with every change awaiting approval; conflicts with
> earlier messages; a one-page change summary; a request timeline. Output: editable brief and checklist from
> confirmed points only (open fields read TO BE CONFIRMED), PDF export, read-only share link, a build prompt.
> Privacy: masking before any AI call, encrypted browser history, private mode and wipe. Light and dark themes,
> keyboard use, reduced motion.

Full list: `docs/FEATURES.md`; report Section 04.

## 5. Technical architecture and implementation summary

> Static website (React bundle plus our scripts) and a Node 26, Express 5, Zod API on Vercel, which stores nothing.
> For each request the API checks length and rate limits, masks personal details and secrets, asks Google Gemini
> (gemini-3.5-flash-lite) to extract points with verbatim quotes, then locates every quote in the original text in
> code. A Confirmed point without a located quote is downgraded. Rule checks only add open points. A second AI
> call writes the overview and questions from confirmed points only, and a final invariant check refuses to return
> a brief that breaks these rules. If the AI fails, a rules-only quick check runs and says so. Services: Gemini,
> Firebase Authentication (optional sign-in), Cloud Firestore (answer links, protected by security rules), Upstash
> Redis (rate limits), Gmail API (read-only import from the browser).

Full version with diagram: `docs/ARCHITECTURE.md`; report Sections 05 and 06.

## 6. The improvements completed after Round 2, including the three named

> 1. Client answer link: the client answers open questions on their phone with no account; answers return as
> pending changes the freelancer approves; links expire, accept one answer and can be turned off (Firestore rules,
> 18/18 tests). 2. Email import from Gmail: read-only, in the browser, quoted history and signatures removed; also
> .eml files for everyone. 3. Offline Vendor Mode: checks for 12 local trades (printing, tailor, caterer, bakery,
> salon and others): the trade is detected with its trigger words shown and can be changed; questions ordered by what
> blocks the price or the date, copied in English or Hinglish; notes on local units, risky order terms and busy
> seasons; an order slip filled only from confirmed points. Works without the AI; 11/11 trade tests. Also delivered
> and measured: scope changes across replies, with conflicts shown with both quotes and left open, changes tagged
> added, removed, moved or clarified, and a one-page change summary; conflict recall 86.7% on a locked test split
> of synthetic reply scenarios, against 0% for the Round 2 engine. Also after Round 2: wider masking (Aadhaar, PAN, GSTIN, UPI, bank and card numbers, secrets),
> encrypted history, server-side sign-in checks and rate limits, security headers, 10 faults found and fixed in
> the final review, and a production crash fixed the same day.

Full mapping to the Round 2 wording: `docs/IMPROVEMENTS.md`; report Sections 07 and 08.

## 7. Testing details

> Server tests 170/170; browser privacy suite 7/7; Firestore rules 18/18; journeys and accessibility 20/21 (axe-core,
> WCAG 2.1 AA rules, light and dark); edge cases 16/16 (offline, outage and retry, two tabs, 200% zoom, 4K, damaged
> files, Microsoft Edge); security check 16/16; Engine Arena 9 rounds of 300 attacks, 2 faults in round 1 fixed and
> 8 clean rounds since. All repeated from a fresh clone using only the README. Engine accuracy (validation, n = 30):
> extraction F1 94.9%, 0% unsupported confirmations. The one failing check is mobile load (about 4.5 s largest paint
> on a throttled phone). Not covered: screen readers, Firefox and Safari, real users.

Details: `docs/TESTING.md`; report Section 09; evidence in `docs/evidence/`.

## 8. A product roadmap and future development plan

> 1. Test with five real freelancers and shop owners. 2. Paid Gemini key before real client data. 3. Faster mobile
> first paint (under 2.5 s). 4. Enforce the Content-Security-Policy on the live site. 5. Screen-reader pass.
> 6. Run the locked extraction test split. 7. Person-reviewed reply labels and a larger set. 8. Questions in Hindi.
> 9. Gmail import beyond the test-user list. 10. Yearly and state holiday data. 11. Rebuild the website from source
> with hardened file readers. 12. Firefox, Safari and real phones in the tests. Longer term: encrypted sync between
> devices, per-studio templates, a shared team workspace.

Details: `docs/ROADMAP.md`; report Section 12.

## 9. Your own role and the part you built, in your own words

Each team member writes this. These are the two lines the certificate prints, so nobody else should write them.

```
Role: ______________________________________
Line 1 (what I built): ________________________________________________
Line 2 (what it does or what I decided): _______________________________
```

When everyone has written theirs, put them in `docs/TEAM.md` and in the table on page 17 of the report
(`docs/reports/final/report.html`, Section 13), then re-render with `node docs/reports/final/render.mjs`.

## Before pressing submit

- [ ] Each person's two lines are in the form, `docs/TEAM.md` and the PDF.
- [ ] Open the live link in a private window and run one example request.
- [ ] The repository is public and `main` has the latest commit.
- [ ] Upload `docs/reports/BriefReady-Final-Report.pdf`. The older How-It-Works PDF has outdated statements
      (`docs/evidence/council/pdf-changes.md`), so submit the new report instead.
