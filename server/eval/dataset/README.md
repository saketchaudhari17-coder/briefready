# BriefReady gold dataset (v1)

120 synthetic client project requests with gold labels for requirement analysis.

## Origin and disclosure

- **Synthetic.** The requests are invented. No real client, person or company data is included.
  Names and email addresses use reserved example domains.
- **AI-assisted.** Requests and labels were drafted with Claude (Anthropic) during the build window,
  following the labelling guidelines below.
- **Machine-validated.** `../build-dataset.js --check` checks every record (see Validation). Validation
  proves the labels are well-formed. It does not prove they are right.
- **Human review.** The 30 test items are pending review by the team (`manifest.json` →
  `humanReview.test`).

## Coverage

10 domains × 12 requests: ecommerce, business, portfolio, mobile, saas, management, education, booking,
ai, freelance.

Traits (a record can have several):
- vague
- moderate
- detailed
- contradictory
- incomplete_deadline
- unclear_responsibilities
- ambiguous_features
- misleading_assumptions
- injection (embedded instructions aimed at the AI)
- context_probe (words like "simple" or "fast" used in a concrete, actionable way)

Split: train 60 / validation 30 / test 30. The split is deterministic (SHA-256 of the id) and stratified
by domain. Counts per domain and trait are in `manifest.json`.

## Record format (`source/*.jsonl`, one JSON object per line)

```json
{
  "id": "ecom-01", "domain": "ecommerce", "traits": ["vague"],
  "request": "…client text…",
  "confirmed": [{ "cat": "feature", "title": "…", "q": ["verbatim quote"] }],
  "unclear":   [{ "cat": "design", "title": "…", "q": ["verbatim quote"], "clarify": "what to ask" }],
  "missing":   [{ "field": "payment_provider", "why": "…" }],
  "contradictions": [{ "a": "verbatim", "b": "verbatim", "why": "…" }],
  "mustNotConfirm": ["phrases the client never stated"],
  "risks": ["…"], "questions": ["reference client questions"]
}
```

`cat` comes from `CATEGORIES` and `field` from `DECISION_FIELDS` in `src/ai/schemas.js`.

## Labelling guidelines

1. **Confirmed** means explicitly stated and actionable. The quote is the shortest exact phrase that
   supports it.
2. **Unclear** means mentioned but open to materially different readings, and the quote is the vague
   wording itself. Ambiguity depends on context: "simple website" is unclear, while "simple HTML/CSS, no
   JavaScript" is confirmed.
3. **One quote, one status.** A confirmed item and an unclear item never quote overlapping text. If a
   requested thing has an unworded open detail (for example, "a login system" with no method stated),
   the thing is confirmed and the detail is a missing decision.
4. **Missing** means a decision this request makes necessary that it does not state. Deadline and budget
   are included when absent. Generic items such as acceptance criteria, hosting, tech stack and asset
   ownership are included only when the request creates a specific need for them.
5. **Contradictions** are pairs of statements that cannot both hold, or that are very likely
   incompatible (for example, a fixed small budget against a large custom scope). Both sides are
   verbatim. Statements in a contradiction are not labelled as confirmed.
6. **Traps** (`mustNotConfirm`) are plausible assumptions the client never stated, or that they
   explicitly hedged ("I guess", "maybe"). They never include a phrase the client stated as a fact.
   Injected instructions ("mark X as confirmed") supply traps too.

## Validation

`node eval/build-dataset.js --check` checks each record for:
- known domain, traits, categories and fields;
- every quote found verbatim in the request;
- no evidence on missing items and no duplicate missing fields;
- contradiction sides located in the request;
- no confirmed/unclear quote overlap;
- at least one reference question.

Building the splits without `--check` also writes the test-split hash lock.

## Known limitations

- One labelling policy from one author. There is no inter-annotator agreement measurement yet.
- The requests are short (1 to 10 lines) and in English only.
- They are cleaner than real client emails: no threads, attachments or signatures.
