# Round 3 plan: scope changes across replies and the vendor trades

> **Update, 13 December 2026:** the team confirmed that the Round 2 form named Improvement 3 as "Offline Vendor Mode".
> The vendor trades below are therefore Improvement 3, and the reply work is an extra. This plan was written before
> that was known, and is kept as it was.

Written 13 December 2026, before implementation. The verbatim Round 2 commitments are in
[`docs/round2-commitments.md`](../round2-commitments.md).

## What Phase 0 found

| Finding | Consequence |
|---|---|
| Round 2 named Improvement 3 as **Scope changes across replies**, not "Offline Vendor Mode". | Improvement 3 is built and measured as the reply work. Vendor trades are an addition beyond the plan and are not claimed as one of the three. |
| No Vendor Mode exists anywhere (code, docs, bundle, history). | Nothing to remove or migrate. Trades are added as data inside the existing project-type ("industry lens") system. |
| The workspace React source is not in the repository (`client/src` is only a design preview). | Workspace changes are exact-match bundle patches (`tools/council-patches.cjs`) and companion scripts, as in Round 2. |
| `/api/compare-scope` already classifies reply changes as new / modified / removed / already included / resolves, with exact quotes from the reply, a scope-expansion flag and pending decisions. | Reused. Missing pieces: contradictions in replies, the added/removed/moved tag, the one-page change summary, and an evaluation. |
| The app sends compare-scope only the baseline titles and details, not the client's earlier words. | A reply contradiction cannot be quoted on both sides. The request will also carry the earlier client messages (`priorText`), masked like everything else. |
| First-request contradiction recall on validation: 66.7 % (`server/eval/README.md`). | This is the bar the reply set must reach. |
| Existing deterministic helpers: festival and relative dates (`analysis/dates.js`), terms guard (`analysis/riskFlags.js`), vague words (`analysis/vague.js`), four project lenses (`ai/lenses.js`). | Vendor trades extend these with data files instead of new code paths. |
| Baseline: 135/135 server tests, 18/18 emulator tests, 7/7 browser tests, security check 17/17 (commit `5da63bc`). | All must stay green. |

## Build order

1. **Reply engine (server).**
   - Optional `priorText` in `/compare-scope`: the earlier client messages, masked before the AI call.
   - `contradictions` in the reply result. Each has an earlier quote, verified against `priorText`, and a new quote,
     verified against the reply. A pair that cannot be verified on both sides is dropped and counted in a warning.
     Contradictions are never resolved by the code.
   - A deterministic reply contradiction guard. The same counted thing with two different numbers (pages, screens,
     budget, days), where the reply does not say it is a change, is a contradiction even if the model missed it.
   - A deterministic `scopeTag` on every change, from its type and scope effect: added, removed, moved, or
     clarified (answers or repeats without changing scope). Defined in code and documented.
2. **Workspace.** A bundle patch sends `priorText`. A companion script shows reply contradictions (both quotes,
   left open), the scope tags, and a one-page change summary that can be copied or printed for the client to approve.
3. **Evaluation.** A labelled reply-scenario set (synthetic, labelled by hand, split train / validation / locked test
   with a SHA-256 checksum). Metrics: change P/R by quote overlap, type accuracy, scope-tag accuracy, contradiction
   P/R with both sides matched, unsupported changes. Validation is run during development and the locked test once
   at the end. Small-sample uncertainty is reported with Wilson intervals.
4. **Vendor trades (addition).** At least 12 trade data files with a JSON Schema; deterministic detection that shows
   its triggering quotes; local units; festival season pressure; vendor-style questions; order-specific terms. These
   are wired into the rules quick check, so they also work without the AI.
5. **Arena.** Deterministic seeded attacks with a code referee, run locally. Failures become permanent tests.
   Live-site attacks only with approval.
6. **Functionality pass and documents.** Sections A–H, then README, IMPROVEMENTS, TESTING and the PDF.

## Risks

- Gemini free-tier quota. The live injection sample completed only 1 of 30 calls. Evaluation runs are paced and
  cached in `server/eval/runs/`; if the quota blocks a run, the report says so instead of estimating.
- Bundle patches are exact-string replacements. Each must match once or the tool writes nothing, which is tested.
- Adding a field to the scope schema changes the model's output shape. The old fields stay unchanged, so older
  sessions keep rendering.
