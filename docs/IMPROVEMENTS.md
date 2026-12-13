# The three improvements named at Round 2, and what was delivered

Round 3 scores the improvements "against exactly what you named at Round 2". The exact Round 2 wording, with its
sources, is in [round2-commitments.md](round2-commitments.md). This page maps that wording to what was built and to
the evidence.

| # | Round 2 name | Where it is described | Main evidence |
|---|---|---|---|
| 1 | Client answer link | `site/answer-link.js`, `site/answer/`, [../SECURITY.md](../SECURITY.md) | Firestore rules tests (`tests/firestore`), browser XSS corpus for answer links |
| 2 | Email import from Gmail | [email-import.md](email-import.md) | `server/test/email-parse.test.js`, browser XSS corpus for .eml import |
| 3 | Offline Vendor Mode | [vendor/TRADES.md](vendor/TRADES.md) | `server/test/trades.test.js` (11 tests), Engine Arena squad S4 (trade detection), browser journeys |
| Extra | Scope changes across replies | this page | reply-scenario evaluation, `server/test/reply-conflicts.test.js`, `server/test/reply-review.test.js`, Engine Arena |

One wording change, for Improvement 1. Round 2 called the answer link "private". Since the security work it is
described as what it is: a bearer link, where anyone who has the link can read those questions.

## Improvement 3: Offline Vendor Mode

Round 2 form wording: "Offline Vendor Mode: help shops and local vendors understand vague customer requests."
See [round2-commitments.md](round2-commitments.md) for why this differs from the Round 2 PDFs.

What was delivered:

- Checks for 12 local trades: printing, tailor, caterer, decorator, carpenter, garage, installer, photographer,
  bakery, gifting, movers and salon. Each trade is a data file, so adding one needs no new code.
- Detection that shows the words it matched ("Found from"). The user can pick another trade or "Not a shop order".
- Questions ordered by what they block: price first, then date, then risk. Copy in English, or in Hinglish with
  A)/B) options.
- Notes on local units (gaz, dozen, tola, sizes like 6x4), risky order terms ("rate baad mein", "free delivery",
  "unlimited changes") and busy seasons (wedding season and festivals from the holiday file).
- A printable order slip that fills only from Confirmed points. Every other field reads TO BE CONFIRMED.
- It runs without the AI, so it also works in the quick check. It never marks anything as Confirmed.

Evidence: 11 of 11 trade tests (`server/test/trades.test.js`), the Engine Arena trade-detection squad (S4) and
corrupted-trade cases (S8), and the trades browser journey. Limitations: detection uses word lists; photo slips and
chat screenshots go through the general image upload; no real vendor has tried it yet.

## Also delivered: scope changes across replies

This was named as Improvement 3 in the Round 2 PDFs. It is built and measured, and presented here as an extra.

### The Round 2 wording, word by word

> "Check every client reply against everything agreed so far"

- **What was built:** each reply is now sent to the AI together with the earlier client messages: the first request
  and up to nine earlier replies, 40,000 characters in total, with the oldest replies left out first. The AI also
  gets the current brief.
- **Code:** `server/src/analysis/replyConflicts.js` (`joinPrior`) and `server/src/ai/scope.js`. The site sends the
  earlier messages from the request timeline (patch in `tools/council-patches.cjs`).
- **Before:** in Round 2, a reply was compared with the brief only.

> "flag new contradictions"

- **Two sources of conflicts:**
  - The AI proposes conflicts.
  - A number check in code adds one where the same counted thing has a different number ("3 pages" earlier,
    "so the 5 pages" now). The number check is skipped when the reply clearly asks for a change ("make it 5
    instead", "add", "remove", "so 13 slides now").
- **A conflict is shown only if both sides are quoted exactly:** the earlier side from an earlier message, the new
  side from the reply. Each quote is checked against the original text with character offsets. Pairs that cannot
  be checked are dropped, and the result says so.
- **Every conflict starts open.** The panel "Conflicts with earlier messages" (`site/reply-review.js`) shows both
  quotes and where each came from ("The first request", "Client reply 2"). The user records "Earlier wording
  holds", "New wording holds" or "Asked the client", and can copy a question for the client. Nothing is settled
  automatically.
- **The build prompt** lists open conflicts as "do not assume either side", and settled ones as "Go with X (not Y)".

> "tag each accepted change as added, removed or moved scope"

- Every change gets a `scopeTag`: added, removed, moved, or clarified (a fourth tag, for changes that settle a
  question without changing the amount of work).
- The tag is set by fixed rules in code from the change type and its effect on scope (`scopeTagFor`), not chosen
  by the AI.
- Accepted changes are grouped by tag in the change summary.

> "produce a one-page change summary for the client to approve"

- The "Change summary" panel lists accepted changes by tag. Each change has its quote and the reply it came from.
- Pending changes and open conflicts are listed separately as "still to agree", never as agreed.
- The summary can be copied for WhatsApp or for email, or printed on one page with a signature line ("Print one
  page").

> "Success: measured on a labelled set of reply scenarios in our evaluation suite."
> Project PDF: "detected with at least the accuracy of first-request contradiction detection"

- **The bar:** first-request contradiction recall on the validation split, 66.7%.
- **The labelled set:** 60 synthetic reply scenarios in six kinds of work, with a locked test split protected by a
  checksum. See [vendor/EVALUATION.md](vendor/EVALUATION.md).
- **Validation result:** conflict recall 87.5% (7 of 8, 95% interval 52.9 to 97.8%), against 0% for the Round 2
  engine.
- **Locked test result:** conflict recall 86.7% (13 of 15, 95% interval 62.1 to 96.3%), against 0% for the Round 2
  engine. The test split was run once per engine, after all changes.
- **Honest caveats:**
  - The labels were written with AI help (Claude) and have not been reviewed by a person.
  - The sets are small, so the intervals are wide.

### Reliability

The Engine Arena attacks the reply checks every round (Squads S6 and S8):

- conflicts invented by a hostile simulated model;
- explicit changes that must not be flagged;
- 11 to 16 earlier messages;
- duplicate conflicts;
- corrupted decisions in storage.

Round 1 found one real bug. A conflict pointed at the wrong earlier message once older replies had been left out
(Arena F003). It was fixed and is now a permanent test. Rounds 2 to 5 found nothing new.

Offline Vendor Mode (Improvement 3) is described above and in [vendor/TRADES.md](vendor/TRADES.md).
