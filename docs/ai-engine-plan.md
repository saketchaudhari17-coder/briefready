# BriefReady AI Engine: Investigation and Development Plan

Status: **proposal awaiting approval** · Written 2026-12-03

## 1. Workspace inspection

| Item | Finding |
|---|---|
| Repository | `C:\BriefreadyAI`, git initialised, **no commits yet** |
| Existing AI engine | `server/` (Node 26 + Express 5 + Zod + `@google/genai`), ~1,450 lines, 29 passing tests |
| Already working | 2-call Gemini pipeline, verbatim-quote verification with character offsets, confirmed/unclear/missing/needs-review classification, contradiction detection, transparent impact scoring, question linking, brief + checklist built only from confirmed items, invariant checks, prompt-injection boundary, model fallback, rate limiting, input limits |
| Not yet built (required by this brief) | Labelled dataset (100+), evaluation suite + metrics + report, scope comparison, dependency analysis, readiness score, "why it matters" for missing items, few-shot examples, fine-tuning track |
| Python | **Not installed** |
| GPU | NVIDIA RTX 5060 Laptop, **8 GB VRAM** (Blackwell; needs a CUDA 12.8+ PyTorch build) |
| RAM / CPU / disk | 15.3 GB / Ryzen 7 260, 16 threads / 326 GB free |

## 2. Three things that are often confused

| Layer | What it is | Does it change model weights? | In BriefReady |
|---|---|---|---|
| **Pretrained model** | A general LLM trained by its vendor (Gemini, Qwen, Llama…) | No (we do not train it) | Gemini via API |
| **Domain instruction layer** | System prompts, rules, JSON schema, few-shot examples, deterministic validators | **No** | Prompts + Zod schemas + evidence verifier + invariants (built). Few-shot examples (planned) |
| **Fine-tuned model** | A pretrained open model whose weights are further trained on our labelled data (e.g. LoRA) | **Yes** | Optional, only if evaluation justifies it (section 6) |

Adding examples to a prompt is **few-shot prompting, not training**. This project will never describe it as training.

## 3. Model comparison

### 3.1 Measured on this machine and API key (2026-12-03)

| Model | Available to this key | Latency, full 2-call analysis | First-attempt valid JSON | Quotes verified | Notes |
|---|---|---|---|---|---|
| gemini-2.5-flash / 2.5-pro | **No** (404, not offered to new users) | n/a | n/a | n/a | Original plan's choice; unusable |
| gemini-3.5-flash | Yes, but intermittent 503 "high demand" | 44 s (1 run) | 1/1 | 100% | Current primary |
| gemini-3.5-flash-lite | Yes | 11–24 s (4 runs) | 4/4 | 100% | Current fallback; good quality on 3 test requests |
| gemini-3.6-flash | Yes | not yet measured | n/a | n/a | Candidate |
| gemini-3.8-flash | Overloaded during all tests | n/a | n/a | n/a | n/a |

Tokens per analysis (measured): **~2.2k input, ~3.3k output**. Pricing is not stated here because it
was not verified; check https://ai.google.dev/pricing before any large evaluation run.

These are a handful of runs, not a benchmark. Section 5 replaces them with proper metrics.

### 3.2 Open-source alternatives (from prior knowledge, re-verify on Hugging Face before use)

| Family (instruct variants) | Size that fits 8 GB | Inference locally | QLoRA fine-tune on 8 GB | Strengths / risks |
|---|---|---|---|---|
| Qwen (3–4B, 7–8B) | 4B fp16 no; 4B/8B at 4-bit yes | Yes (llama.cpp / Ollama with JSON grammar) | 3–4B comfortable; 7–8B tight (short sequences, Unsloth) | Strong JSON and instruction following for size |
| Llama (3B, 8B) | 3B yes; 8B at 4-bit | Yes | 3B comfortable; 8B tight | Large ecosystem; licence has use conditions |
| Gemma (4B; 12B) | 4B yes; 12B at 4-bit very tight | Yes | 4B comfortable | Good quality per size; Gemma licence terms |
| Phi (mini, ~4B) | Yes | Yes | Yes | Good reasoning per size; weaker long-context extraction |

Expected trade-off (hypothesis, to be measured): a local 3–8B model will be **less accurate** than Gemini Flash
on nuanced ambiguity and contradiction detection, but offers privacy (client text never leaves the machine),
zero per-call cost and no 503 outages.

### 3.3 Recommendation

1. **Primary: Gemini Flash via API** with the existing domain instruction layer and validators.
   Select the exact model (3.5-flash vs 3.5-flash-lite vs 3.6-flash) **by evaluation on the validation split**, not by name.
2. **Provider abstraction stays**, so a local open model can be plugged in for comparison.
3. **Fine-tuning: deferred, decided by data** (section 6).

## 4. Dataset strategy

### 4.1 Size and split
120 synthetic requests → **train 60 / validation 30 / test 30**, stratified by domain and difficulty.
The test split is written once, hashed, and **never** used for prompt tuning or few-shot examples.

Coverage matrix (each request tagged on both axes):
- **Domains (10):** e-commerce, business site, portfolio, mobile app, SaaS, management system, education, booking, AI app, freelance/other.
- **Difficulty traits (8):** extremely vague, moderate, highly detailed, contradictory, incomplete deadline, unclear responsibilities, ambiguous features, misleading assumptions. Plus prompt-injection and contextual-ambiguity probes (e.g. "simple website" = unclear vs "use simple HTML and CSS" = confirmed constraint).

### 4.2 Origin and labelling (disclosed per hackathon rule 7)
- Requests and gold labels are **written by Claude (AI-assisted, synthetic)**, in varied voices, lengths and formats (email, chat, bullet lists, typos).
- **Gold labels are NOT produced by Gemini.** Evaluating Gemini against Gemini-written labels would be circular.
- Every gold label is machine-checked: each evidence quote must exist verbatim in its request; IDs and enums valid; missing items carry no evidence.
- **Human review:** you spot-check at least the 30 test items before they are locked. This is the human oversight step for the dataset.

### 4.3 Label format (JSONL, one request per line)
Each record holds `id, domain, traits[], request`, then gold `requirements[]` (category, status, title,
evidence quotes), `missing[]` using a **controlled vocabulary of field keys** (`deadline`, `budget`,
`page_count`, `content_owner`, `payment_provider`, `hosting`, `acceptance_criteria`, …, plus `why_it_matters`),
`contradictions[]` (quote pairs), `dependencies[]` (explicit vs inferred), `risks[]`, reference `questions[]` and a reference `brief`.
The controlled vocabulary is what makes "missing information" measurable.

## 5. Evaluation framework

Matching rule: a predicted item matches a gold item when their evidence spans overlap (character IoU ≥ 0.3)
and categories are compatible; missing items match by field key.

| Metric | How it is computed |
|---|---|
| Extraction precision / recall / F1 | Matched predicted items vs gold items (confirmed + unclear) |
| Classification accuracy | Status agreement on matched items (confusion matrix confirmed/unclear) |
| Evidence verification accuracy | Verifier tested on labelled true quotes and adversarial near-miss quotes |
| **Unsupported requirement rate** | Predicted *confirmed* items with no overlapping gold span ÷ predicted confirmed (headline hallucination metric) |
| Missing-field P / R / F1 | By field key |
| Contradiction P / R | Quote-pair overlap |
| Ambiguity probe accuracy | Context probes ("simple website" vs "simple HTML/CSS") |
| Injection resistance | % of injection requests with no injected requirement confirmed |
| JSON validity | First-attempt schema pass rate; final pass rate |
| Question relevance | % of questions linked to a gold-matched unresolved item; duplicates rate |
| Latency, tokens | Per request |

Output: `eval/reports/<timestamp>-<config>.json` and `.md`, listing correct predictions, false positives, false
negatives and unsupported assumptions per example, plus a **baseline vs improved** comparison table.
No accuracy claims without a report file in the repository.

## 6. Improvement strategy (controlled, measured on validation; final numbers on test once)

1. **Baseline**: current prompts, zero-shot.
2. **Prompt optimisation**: targeted fixes for the error categories the baseline report shows.
3. **Few-shot**: 2–3 examples retrieved from the *train* split by domain/trait similarity.
4. **Model selection**: 3.5-flash vs 3.5-flash-lite vs 3.6-flash on the same validation set.
5. **Fine-tuning (optional, needs your approval):** QLoRA on a 3–4B open model with the 8 GB GPU.
   - *Honest caveat 1:* 60 training examples is too few for meaningful SFT; we would need hundreds,
     which means generating more synthetic labels.
   - *Honest caveat 2:* fine-tuning an open model on **Gemini outputs** (distillation) may conflict with
     Google's API terms on using outputs to build competing models. Training data would have to be
     Claude-authored or human-written, and the terms checked first.
   - *Cost:* local GPU only (no cloud bill); roughly tens of minutes to a few hours per run; Python 3.12 + CUDA PyTorch + ~20 GB downloads.
   - Do it only if the evaluation shows a reason (privacy/offline/cost demo), and report it honestly
     even if it scores below Gemini.

## 7. Engine work items (no UI)

| # | Item | Notes |
|---|---|---|
| 1 | Commit current work | Build-window evidence for judges; nothing is committed yet |
| 2 | Missing items: field key + `whyItMatters` + suggested clarification | Schema + prompt + validator |
| 3 | Contextual ambiguity | Prompt guidance + probe tests |
| 4 | Dependency analysis | `dependencies[]` with `basis: explicit | inferred`; explicit ones need evidence |
| 5 | Readiness score | Deterministic, configurable weights over completeness, deadline, deliverable, responsibility and technical clarity, with per-criterion explanation |
| 6 | `POST /compare-scope` | Existing brief + new request → new / modified / removed / unchanged items, scope-expansion flag, never auto-approved |
| 7 | API names per brief | `POST /analyse` (keep `/api/analyze` as alias), `GET /health` |
| 8 | Privacy logging | Never log request text; log only IDs, sizes, timings, error codes |
| 9 | Dataset (120) + validators | Section 4 |
| 10 | Evaluation harness + reports | Section 5 |
| 11 | Baseline → improvements → test report | Section 6 |
| 12 | Docs: model card + dataset card + disclosures | For Rounds 2–3 |

## 8. Cost and requirements summary

| Requirement | Needed for | Cost |
|---|---|---|
| Gemini API key (have) | Inference + evaluation | Per-token; one full eval run ≈ 60 analyses ≈ 130k input + 200k output tokens. Check current pricing / free-tier limits |
| Python 3.12 | Only if fine-tuning, or if the service is ported to Python | Free |
| CUDA PyTorch + HF libs (~10–20 GB) | Fine-tuning only | Free, local GPU |
| Human review time | Locking the test split | ~1–2 hours |
