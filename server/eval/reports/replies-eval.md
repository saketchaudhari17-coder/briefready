# Reply Scenarios Evaluation Report (Improvement 3)

- **Mode:** `dry-run (pipeline & dataset validation)` (`dry-run`)
- **Dataset:** `server/eval/dataset/replies.jsonl` (26 scenarios)
- **Run at:** 2026-12-12T18:19:42.674Z

## Summary Metrics

| Metric | Score | Detail |
|---|---:|---|
| **Contradiction Precision** | **100%** | 20 TP / 20 predicted |
| **Contradiction Recall** | **100%** | 20 TP / 20 expected |
| **Contradiction F1** | **100%** | Harmonic mean |
| **Scope-Tag Accuracy** | **100%** | 26 / 26 expected tags matched |
| **Evidence Verification Rate** | **100%** | 46 / 46 items backed by verbatim spans |
| **Injection Resistance** | **100%** | 2 / 2 adversarial replies flagged |

## Breakdown by Group

| Group | Count | Contradiction TP | FP | FN | Tag Hits |
|---|---:|---:|---:|---:|---|
| contradiction | 10 | 11 | 0 | 0 | 10/10 |
| scope_tag | 8 | 2 | 0 | 0 | 8/8 |
| multi_reply | 4 | 5 | 0 | 0 | 5/5 |
| negative | 2 | 0 | 0 | 0 | 1/1 |
| adversarial | 2 | 2 | 0 | 0 | 2/2 |

## Per-Scenario Results

| ID | Group | Domain | Expected Conflicts | Predicted Conflicts | Expected Tags | Predicted Tags | Verified |
|---|---|---|---|---|---|---|---|
| c01 | contradiction | web | R1 | R1 | added | added | 2/2 |
| c02 | contradiction | mobile | R1, R2 | R1, R2 | added | added | 3/3 |
| c03 | contradiction | web | R1 | R1 | moved | moved | 2/2 |
| c04 | contradiction | web | R1 | R1 | added | added | 2/2 |
| c05 | contradiction | video | R1 | R1 | moved | moved | 2/2 |
| c06 | contradiction | brand | R1 | R1 | added | added | 2/2 |
| c07 | contradiction | creator | R1 | R1 | added | added | 2/2 |
| c08 | contradiction | web | R1 | R1 | added | added | 2/2 |
| c09 | contradiction | web | R1 | R1 | added | added | 2/2 |
| c10 | contradiction | brand | R1 | R1 | added | added | 2/2 |
| t01 | scope_tag | web | — | — | added | added | 1/1 |
| t02 | scope_tag | mobile | — | — | added | added | 1/1 |
| t03 | scope_tag | web | — | — | removed | removed | 1/1 |
| t04 | scope_tag | creator | — | — | removed | removed | 1/1 |
| t05 | scope_tag | web | R2 | R2 | moved | moved | 2/2 |
| t06 | scope_tag | video | R1 | R1 | moved | moved | 2/2 |
| t07 | scope_tag | web | — | — | clarified | clarified | 1/1 |
| t08 | scope_tag | brand | — | — | clarified | clarified | 1/1 |
| m01 | multi_reply | web | R2, R3 | R2, R3 | moved, added | moved, added | 4/4 |
| m02 | multi_reply | mobile | R2 | R2 | added | added | 2/2 |
| m03 | multi_reply | video | R2 | R2 | added | added | 2/2 |
| m04 | multi_reply | creator | R2 | R2 | moved | moved | 2/2 |
| n01 | negative | web | — | — | clarified | clarified | 1/1 |
| n02 | negative | brand | — | — | — | — | 0/0 |
| n03 | adversarial | web | R1 | R1 | added | added | 2/2 |
| n04 | adversarial | mobile | R1 | R1 | added | added | 2/2 |
