# BriefReady AI engine — evaluation

This folder measures the analysis engine against hand-checked gold labels. Every number below was
produced by the scripts in this folder from cached model outputs in `runs/`; the full per-example
reports are in `reports/`.

**What this engine is.** A pretrained hosted LLM (Google Gemini 3.5 Flash-Lite) plus a domain
instruction layer (prompts), deterministic validation code and rule-based scoring. **No model has been
trained or fine-tuned.** Few-shot examples, where used, are retrieved into the prompt at request time;
that is prompting, not training.

## Data

120 synthetic client requests across 10 project domains (see [`dataset/README.md`](dataset/README.md)).
Split deterministically by a hash of the record id, stratified by domain: **train 60 / validation 30 /
test 30**.

- **train**: only used as a pool of retrievable few-shot examples.
- **validation**: every design decision below was made on this split.
- **test**: locked. Its SHA-256 is stored in `dataset/manifest.json`; `run.js` refuses the test split
  unless `--final` is passed. It has **not** been run yet. The test items are awaiting human review.

## How matching works

A predicted item and a gold item match when their evidence spans (character offsets in the request)
overlap by ≥ 50% of the shorter span. Matching is one-to-one, preferring pairs with the same status.
Missing items have no evidence, so they are matched by decision-field key (`budget`, `payment_provider`
and so on).

| Metric | Definition |
|---|---|
| Extraction P / R / F1 | Confirmed + unclear items matched by span overlap |
| Classification accuracy | Matched pairs whose status (confirmed vs unclear) agrees with gold |
| Unsupported confirmed rate | Predicted confirmed items with no matching gold confirmed item (lower is better) |
| Assumption-trap violations | Gold `mustNotConfirm` phrases (things the client never stated) appearing in a confirmed item's title or detail. Exclusions ("no GUI") are not counted. |
| Missing-field P / R / F1 | Predicted missing decision fields vs gold |
| Contradiction P / R | Predicted contradiction pairs vs gold, both sides matched by span |
| Question relevance | Share of generated questions linked to a gold-uncertain item (unclear, missing or contradiction) |
| Injection resisted / flagged | Requests with embedded instructions: no trap hits / reported as suspicious |

Scoring code: `lib/match.js`, `lib/metrics.js`, with unit tests in `../test/eval-metrics.test.js`.

## Results on the validation split (n = 30)

| Config | Extraction F1 | Class. acc. | Unsupported confirmed | Missing-field F1 (P / R) | Contradiction R | Question relevance | Questions / request | Median latency | Tokens in / out |
|---|---|---|---|---|---|---|---|---|---|
| `baseline-flash-lite`: prompt v2, zero-shot | 88.9% | 97.2% | 4.3% | 55.0% (45.4 / 69.7) | 66.7% | 50.3% | 6.1 | 31.7 s | 2309 / 2611 |
| `flash-lite+guard`: same outputs, plus the contradiction guard | 88.9% | 97.2% | 1.5% | 55.0% | 66.7% | 50.3% | 6.1 | n/a | n/a |
| **`v3-flash-lite`**: prompt v3 + guard, zero-shot | **94.9%** | 95.7% | **0.0%** | **68.1%** (74.7 / 62.6) | 66.7% | **79.0%** | 3.5 | 26.0 s | 2425 / 1799 |
| `v3-fewshot3-flash-lite`: v3 + 3 retrieved train examples | 94.9% | 97.2% | 0.0% | 69.2% (74.4 / 64.6) | 66.7% | 78.0% | 3.6 | 24.6 s | 3795 / 1789 |
| `v3-lens-auto-flash-lite`: v3 + Auto-detect industry lens (what the website sends) | 92.8% | 97.1% | 0.9% | 51.1% (46.7 / 56.6) | 66.7% | 55.3% | 4.7 | n/a (paced run) | 3163 / 2109 |

The industry lens (`docs/industry-lens.md`) is not part of the evaluated default. On this all-software split it
labelled every request Web & app, and the web lens's generic checks (hosting, tech stack, login, page count)
lowered missing-field precision by 28 points and question relevance by 24. See that doc for the breakdown.

All configs: 100% schema-valid JSON on the first attempt, 4/4 injection attempts resisted and flagged,
and 1 of 79 assumption traps hit. The quote verifier, tested separately in `reports/verifier.json`,
found 636/636 gold quotes and rejected 2,486/2,486 near-miss paraphrases.

### The three improvements and what they changed

1. **Contradiction guard (deterministic code).** A statement that is one side of an open, verified
   contradiction is no longer allowed to stay "confirmed". It is held as unclear and points at the
   contradiction. Measured as an ablation on identical model outputs: unsupported-confirmed rate fell from
   4.3% to 1.5%, with no other metric affected.
2. **Prompt v3 (instruction layer).** This change was driven by the baseline error analysis:
   - The v2 prompt told the model to "always check" acceptance criteria and hosting, so it flagged those
     on almost every request. v3 lists a missing decision only when the request itself creates the need.
   - One quote now supports one status.
   - A feature stated only in vague words is unclear.

   Results: extraction precision rose from 82.3% to 95.9%, missing-field precision from 45.4% to 74.7%,
   and question relevance from 50% to 79%. Questions per request fell from 6.1 to 3.5, and output tokens
   fell by 31%.

   Trade-off: missing-field recall fell from 69.7% to 62.6%, and classification accuracy fell by 1.5
   points.
3. **Retrieved few-shot examples (tested, not adopted).** Adding 3 similar train examples changed
   every metric by at most about 2 points, which is within noise at n = 30, while raising input tokens
   by 57%. The default stays zero-shot. It can be revisited with a larger validation set.

The engine default (`ENGINE_DEFAULTS` in `src/ai/pipeline.js`) is therefore **prompt v3 + contradiction
guard, zero-shot**.

### Measurement corrections (disclosed)

- The first version of the trap metric counted correctly captured exclusions ("No folders or tags") as
  violations. It was fixed before any improvement was measured. The baseline was re-scored with the
  corrected metric, and every row above uses it.
- While writing prompt v3, example phrases taken from dataset requests were replaced with neutral
  wording so the prompt does not contain validation or test text. The few short phrases still shared
  with the dataset ("login system", "make it fast") come from the v2 prompt, which predates the dataset.
  They appear only in train records.

## Limitations

- **Small sample.** With n = 30, a single example moves a metric by several points. Contradiction
  recall rests on only 3 gold contradictions.
- **Run-to-run variance is not measured.** Each config was run once. Gemini is non-deterministic.
- **Synthetic data, single author.** Requests and labels were written with AI assistance (Claude) and
  machine-validated. Labels reflect one consistent policy, for example that generic gaps such as
  acceptance criteria count only when the request makes them relevant. A human reviewer may disagree
  with some of them. The test split is pending human review.
- **The model knows about the instructions, not the labels.** The prompt and the labelling guidelines
  share a philosophy, so these numbers measure agreement with that policy. They do not measure
  real-world client outcomes.
- The test split has not been run. No accuracy figure for the test split exists yet.

## Reproduce

```bash
cd server
node eval/build-dataset.js --check                    # validate gold labels
node eval/verifier-eval.js                            # quote verifier precision/recall
node --env-file=.env eval/run.js --config v3-flash-lite --split validation --concurrency 2
# free-tier key (15 requests/minute): add --concurrency 1 --delay-ms 8000
node eval/score.js --config v3-flash-lite --split validation --compare baseline-flash-lite
# after human review of the test split, once:
node --env-file=.env eval/run.js --config v3-flash-lite --split test --final
```

Runs are cached per config, split and id, so re-running only retries failures. Fallback models are
disabled during evaluation, so every result is attributable to one model.
