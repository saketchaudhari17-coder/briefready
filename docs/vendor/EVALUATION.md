# Evaluation: scope changes across replies (extra improvement; Improvement 3 is Offline Vendor Mode)

**Question:** when a client sends a reply, does BriefReady find the places where the reply contradicts what the
client said earlier, and does it tag each change correctly? Is this at least as good as first-request
contradiction detection was at Round 2 (recall 66.7% on validation)?

## Dataset

- **What it is.** 60 reply scenarios in `server/eval/replies/source.mjs`, 10 in each of six kinds of work: web,
  creator, brand, events, trades and local services.
- **What a scenario has:**
  - the first request;
  - zero to two earlier replies;
  - the new reply;
  - labels for every change in the reply (quote, type, scope tag);
  - labels for every conflict, as an earlier quote and a new quote.
- **Synthetic.** Every scenario was written for this purpose, with AI assistance (Claude), on 13 December 2026. No
  real client messages were used. Hinglish and Hindi appear where a real client would use them.
- **Labelling rules.** Written at the top of `source.mjs`:
  - A reply that explicitly asks for a change ("make it 5 pages instead") is a change, not a conflict.
  - A reply that states a different fact without acknowledging the earlier one ("so the 5 pages will be ready?"
    after "3 pages") is a conflict.
  - An addition to a closed list or a fixed count, made without acknowledging it, is a conflict.
- **Machine checks.** `build.mjs` refuses a scenario whose labelled quote is not found word for word in its
  message. `server/test/eval-replies.test.js` re-checks every label and the split checksums on every test run.
- **Human review.** Not done. A person has not reviewed the labels, and `manifest.json` records
  `humanReview.test: pending`. This is the biggest caveat on every number below.

## Splits

Stratified by kind of work. Within each kind, scenarios are ordered by the SHA-256 of their id: 4 go to train,
3 to validation and the rest to test.

| Split | Scenarios | Labelled changes | Labelled conflicts | SHA-256 (first 12) |
|---|---|---|---|---|
| train | 24 | 40 | 11 | `0d9cc32b6121` |
| validation | 18 | 27 | 8 | `28e6d18697aa` |
| test (locked) | 18 | 30 | 15 | `6e11e940fa36` |

- **Train** was used while writing prompts and rules.
- **Validation** was used to compare versions.
- **Test** can only be run with `--final`, and the runner refuses it if the checksum differs. It was run once per
  engine, after all changes, on 13 December 2026.

## Engines compared

- **r2-baseline.** The Round 2 engine, `server/src/ai/scope.js` at commit `5da63bc` (extracted with `git archive`).
  It compares a reply with the brief only and has no reply-conflict output.
- **r3.** The current engine. It sends earlier messages, reports conflicts from the AI plus a number check in code,
  verifies both quotes, and sets scope tags in code.

Both use `gemini-3.5-flash-lite` through the same runner (`server/eval/replies/run.mjs`).

## Metrics

- **Conflict recall:** labelled conflicts found with both sides matching. A side matches when its span overlaps
  the labelled quote by at least half of the shorter span, and the earlier side must come from the right message.
- **Conflict precision:** reported conflicts that match a labelled one.
- **Scenarios with a false conflict:** scenarios that have no labelled conflict but where one was reported.
- **Change P / R / F1:** reported changes against labelled changes, with the same span rule.
- **Type accuracy and tag accuracy:** among matched changes, the share whose type (new, modified, removed,
  resolves) or scope tag (added, removed, moved, clarified) equals the label.
- **Uncertainty:** 95% Wilson score intervals, because the counts are small.

## Results

**Validation (18 scenarios):**

| Measure | r2-baseline | r3 |
|---|---|---|
| Conflict recall | 0% (0/8), CI 0–32.4% | **87.5% (7/8)**, CI 52.9–97.8% |
| Conflict precision | n/a (none reported) | 70.0% (7/10), CI 39.7–89.2% |
| Scenarios with a false conflict | 0/11 | 2/11 |
| Change P / R / F1 | 89.7 / 96.3 / 92.9% | 89.7 / 96.3 / 92.9% |
| Type accuracy | 80.8% | 80.8% |
| Tag accuracy | 88.5% | 80.8% |
| Changes without a verified quote | 1/30 | 2/31 |

**Locked test (18 scenarios, one run each):**

| Measure | r2-baseline | r3 |
|---|---|---|
| Conflict recall | 0% (0/15), CI 0–20.4% | **86.7% (13/15)**, CI 62.1–96.3% |
| Conflict precision | n/a (none reported) | 86.7% (13/15), CI 62.1–96.3% |
| Scenarios with a false conflict | 0/5 | 2/5 |
| Change P / R / F1 | 96.7 / 96.7 / 96.7% | 96.7 / 96.7 / 96.7% |
| Type accuracy | 89.7% | 96.6% |
| Tag accuracy | 86.2% | 86.2% |
| Changes without a verified quote | 0/30 | 0/30 |

**Changes alone.** On the locked test both engines find changes equally well (F1 96.7% each) and have the same tag
accuracy (86.2%). r3's type accuracy is higher (96.6% against 89.7%). What r3 adds is conflicts: 13 of 15 found,
against none.

**Against the bar.** Conflict recall reaches the Round 2 bar of 66.7% on both validation (87.5%) and the locked
test (86.7%). The lower ends of the intervals (52.9% and 62.1%) are below the bar, so the sets are too small to
prove it with confidence.

**History of the validation run.** r3 was first run before the number check learned removal wording ("so 13 slides
now"). That run had recall 87.5%, precision 63.6% and 3/11 false-conflict scenarios. The run above is after the fix.
Model answers vary from run to run, which also explains small differences in the change metrics between runs.

Reports: `server/eval/replies/reports/{validation,test}-{r3,r2-baseline}.{md,json}`. Raw model answers:
`server/eval/replies/runs/`.

## Failure analysis

**Missed conflicts:**

- **trd-04 (validation).** The earlier side was found ("Pickup Sunday 5 pm"), but the model quoted a different new
  sentence ("we cannot come to pick it up") from the labelled one ("Please deliver it to our house by 5 pm"). Both
  readings point at the same conflict. This is a label-granularity disagreement more than a miss. It is scored as a
  miss plus an extra.
- **evt-03 (test).** "Monday to Friday" earlier, "We will need lunch on Saturdays as well" now. The model treated it
  as a plain addition. By the labelling rule, an addition to a closed list without acknowledging it is a conflict.
- **trd-05 (test).** "one side print" earlier, "Back side pe QR code bhi print karna hai" now. Same pattern: an
  addition that silently breaks a stated limit, in Hinglish.

Both test misses are the "closed list" pattern. The number check cannot catch them, because no number differs.
This is the clearest next step for the prompt.

**Extra conflicts (reported, not labelled):**

- **svc-10 (validation).** "Need it back today evening" earlier, "No rush, I will collect it tomorrow afternoon"
  now. The client relaxes the deadline. The label treats this as an explicit change; the model calls it a conflict.
- **svc-05 (validation).** "packing included" earlier, "We will do the packing ourselves" now. Again an explicit
  change of mind.
- **svc-01 (test).** "sliding doors" earlier, "Doors hinged chahiye, sliding nahi" now. An explicit change of mind.
- **cre-08 (test).** "Script will be provided by us" earlier, "Can you write the script as well" now. Arguably a
  real conflict; the label says it is a change.

All extras are cases where the client openly changes their mind. Showing them as conflicts costs the user one
click ("New wording holds"). Nothing is settled automatically either way, so an extra conflict cannot put a wrong
fact into the brief.

**Tag accuracy** on validation is lower for r3 (80.8%) than for the baseline (88.5%), with the same rule applied to
both engines' outputs. The cause has not been traced yet; it is an open item. On the locked test, r3's tag accuracy
is 86.2%.

## Reproduce

```bash
cd server
node eval/replies/build.mjs                       # rebuild splits; checksums must match manifest.json
node --env-file=.env eval/replies/run.mjs --config r3 --split validation --delay-ms 8000
node --env-file=.env eval/replies/run.mjs --config r3 --split test --final       # locked; run once
node eval/replies/run.mjs --config r3 --split validation --report-only           # re-score cached answers
```

The r2-baseline configuration needs the Round 2 engine extracted once:
run from `server/`: `mkdir -p eval/replies/.baseline-5da63bc && git archive 5da63bc server/src | tar -x -C eval/replies/.baseline-5da63bc` (git-ignored).
