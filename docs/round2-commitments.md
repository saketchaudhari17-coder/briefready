# Round 2 commitments (verbatim)

Round 3 scores the three improvements against exactly what was named at Round 2. This file copies that wording
word for word so the Round 3 work can be checked against it.

**Sources (both in this repository):**

- `docs/submission/BriefReady-Round2-Submission-Answers.pdf`, page 2, item "7. Three major improvements for Round 3".
- `docs/submission/BriefReady-Round2-Project.pdf`, section "09 · Three improvements for Round 3".

The two documents name the same three improvements. The Submission Answers wording is quoted first because it is
the form answer; the Project PDF wording follows, including its "Done when" tests.

## From the Submission Answers (item 7)

> 1. Client answer link. One click creates a private link where the client answers the open questions on
> their phone, with no account. Each answer returns as a pending change on its question; the freelancer
> approves it and the brief, checklist and readiness score update. Success: a client answers in under 3
> minutes and no copy-pasting is needed.
>
> 2. Email import from Gmail. Pick one email thread and import it in two clicks. Quoted history and
> signatures are removed, details are masked as usual, read-only access is used once and nothing is
> stored. Success: the same result as pasting the text, with no manual cleanup.
>
> 3. Scope changes across replies. Check every client reply against everything agreed so far: flag new
> contradictions, tag each accepted change as added, removed or moved scope, and produce a one-page
> change summary for the client to approve. Success: measured on a labelled set of reply scenarios in
> our evaluation suite.

## From the Project PDF (section 09)

> IMPROVEMENT 3 · SCOPE CHANGES ACROSS REPLIES
>
> Catch new conflicts and scope creep in follow-ups
>
> Each client reply is checked against everything agreed so far: new contradictions are flagged ("3 pages" earlier,
> "add a blog" now), and every accepted change is tagged as added, removed or moved scope. A one-page
> change summary can be copied for the client to approve.
>
> Done when: a labelled set of reply scenarios is detected with at least the accuracy of first-request contradiction
> detection, and is measured in the evaluation suite.

## Notes

- The word "private" in Improvement 1 is Round 2 wording. Since the security work in December 2026, answer links are
  described as bearer links ("anyone with this link can read these questions"), because that is what they are.
  The Round 3 documents say so where Improvement 1 is described.
- **Improvement 3 on the Round 2 form.** The team confirmed on 13 December 2026 that the Round 2 submission form named
  Improvement 3 as "Offline Vendor Mode: help shops and local vendors understand vague customer requests". The two
  PDFs quoted above name "Scope changes across replies" instead. Round 3 therefore claims **Offline Vendor Mode** as
  Improvement 3, to match the form, and presents the reply work as an extra improvement that was also delivered and
  measured. Both are built; see [IMPROVEMENTS.md](IMPROVEMENTS.md).
- The bar set for the reply work: first-request contradiction recall on the validation split was **66.7 %**
  (`server/eval/README.md`, all configurations). Reply-scenario contradiction detection had to reach at least that,
  measured by `server/eval` on a labelled reply set.
