# Vendor trades: 40 labelled requests

Generated 2026-12-14T13:49:48.669Z by `eval/vendor-eval.js` (live engine: gemini-3.5-flash-lite).

All 40 requests are synthetic and were labelled by hand with AI assistance (Claude); no second person has reviewed the labels. Matching rule: character-span overlap of at least 50% of the shorter span (as in `eval/README.md`).

## 1. Trade detection

| ID | Expected | Detected | Result |
|---|---|---|---|
| V01 | printing | printing | pass |
| V02 | printing | printing | pass |
| V03 | printing | printing | pass |
| V04 | printing | printing | pass |
| V05 | printing | printing | pass |
| V06 | tailor | tailor | pass |
| V07 | tailor | tailor | pass |
| V08 | tailor | tailor | pass |
| V09 | tailor | tailor | pass |
| V10 | tailor | tailor | pass |
| V11 | caterer | caterer | pass |
| V12 | caterer | caterer | pass |
| V13 | caterer | caterer | pass |
| V14 | caterer | caterer | pass |
| V15 | caterer | caterer | pass |
| V16 | decorator | decorator | pass |
| V17 | decorator | decorator | pass |
| V18 | decorator | decorator | pass |
| V19 | decorator | decorator | pass |
| V20 | decorator | decorator | pass |
| V21 | carpenter | carpenter | pass |
| V22 | carpenter | carpenter | pass |
| V23 | carpenter | carpenter | pass |
| V24 | carpenter | carpenter | pass |
| V25 | carpenter | carpenter | pass |
| V26 | garage | garage | pass |
| V27 | garage | garage | pass |
| V28 | garage | garage | pass |
| V29 | garage | garage | pass |
| V30 | garage | garage | pass |
| V31 | photographer | photographer | pass |
| V32 | photographer | photographer | pass |
| V33 | photographer | photographer | pass |
| V34 | photographer | photographer | pass |
| V35 | photographer | photographer | pass |
| V36 | bakery | bakery | pass |
| V37 | bakery | bakery | pass |
| V38 | bakery | bakery | pass |
| V39 | bakery | bakery | pass |
| V40 | bakery | bakery | pass |

Overall: 40/40 (100.0%).

| Trade | Correct |
|---|---|
| printing | 5/5 |
| tailor | 5/5 |
| caterer | 5/5 |
| decorator | 5/5 |
| carpenter | 5/5 |
| garage | 5/5 |
| photographer | 5/5 |
| bakery | 5/5 |

Requests that are not vendor orders (6): 0 activated trade checks.

## 2. Units, quantities and order terms

- Unit and quantity problems: TP 6, FP 0, FN 0.
- Risky order terms: TP 16, FP 0, FN 0.
- Advance not mentioned: 40/40 requests classified as labelled.

## 3. Open decisions (must-ask points, rules only)

TP 99, FP 15, FN 13: precision 86.8%, recall 88.4%, F1 87.6%.

| Trade | TP | FP | FN | F1 |
|---|---|---|---|---|
| printing | 12 | 2 | 1 | 88.9% |
| tailor | 8 | 2 | 2 | 80.0% |
| caterer | 12 | 0 | 3 | 88.9% |
| decorator | 9 | 1 | 1 | 90.0% |
| carpenter | 16 | 0 | 3 | 91.4% |
| garage | 15 | 0 | 1 | 96.8% |
| photographer | 14 | 9 | 2 | 71.8% |
| bakery | 13 | 1 | 0 | 96.3% |

Where the engine and the labels disagree:

| ID | Engine asks, label does not | Label open, engine does not |
|---|---|---|
| V02 | size | - |
| V03 | handover | delivery |
| V07 | - | measurements |
| V08 | - | date |
| V09 | style, trial | - |
| V13 | - | food_type |
| V14 | - | menu, date_time |
| V19 | ready_time | event_date |
| V21 | - | dimensions |
| V22 | - | finish |
| V24 | - | dimensions |
| V27 | - | ready_date |
| V32 | crew, video, album | - |
| V33 | crew, video, album, raw | - |
| V34 | - | video |
| V35 | deliverables, album | video |
| V39 | design | - |

## 4. Quick check (rules only) through the full pipeline

- Confirmed points: 0. Unsupported confirmations: 0 of 0; the rate is undefined because the quick check confirms nothing (denominator zero).
- Invariant violations: 0. Trade points confirmed: 0. Missing points with a quote: 0. Quotes not found in the request: 0.
- Duplicate questions: 0. Duplicate trade points: 0. Contradictions resolved automatically: 0. Confirmed slip fields without a source: 0.
- Order slips built: 40/40. Non-vendor requests with trade points, a slip or trade questions: 0/6.

## 5. Live engine (gemini-3.5-flash-lite): extraction against labelled facts

Runs: 40, errors: 0.

Micro: TP 158, FP 37, FN 31. Precision 81.0%, recall 83.6%, F1 82.3%.

| Trade | Requests | TP | FP | FN | Precision | Recall | F1 |
|---|---|---|---|---|---|---|---|
| printing | 5 | 17 | 7 | 4 | 70.8% | 81.0% | 75.6% |
| tailor | 5 | 18 | 1 | 2 | 94.7% | 90.0% | 92.3% |
| caterer | 5 | 22 | 6 | 5 | 78.6% | 81.5% | 80.0% |
| decorator | 5 | 21 | 4 | 6 | 84.0% | 77.8% | 80.8% |
| carpenter | 5 | 20 | 6 | 4 | 76.9% | 83.3% | 80.0% |
| garage | 5 | 17 | 4 | 7 | 81.0% | 70.8% | 75.6% |
| photographer | 5 | 22 | 6 | 1 | 78.6% | 95.7% | 86.3% |
| bakery | 5 | 21 | 3 | 2 | 87.5% | 91.3% | 89.4% |

Unsupported confirmations: 0 of 195 Confirmed points (0.0%).
Field attribution: 140 of 148 matched facts that have an order-slip field appear in that field of the slip.

Regression totals on the live results: invariant violations 0, trade points confirmed 0, Missing points with a quote 0, quotes not in the request 0, duplicate questions 0, duplicate trade points 0, contradictions resolved 0, confirmed slip fields without a source 0.

