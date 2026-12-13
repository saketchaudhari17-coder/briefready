# Reply scenarios: r3 on test

Round 3: earlier messages sent, reply contradictions (model + number check), scope tags. Model `gemini-3.5-flash-lite`. Generated 2026-12-13T10:26:28.009Z.

Scored 18 of 18 scenarios.

| Measure | Result |
|---|---|
| Conflict recall (both sides quoted) | 86.7% (13/15) (95% CI 62.1%–96.3%) |
| Conflict precision | 86.7% (13/15) (95% CI 62.1%–96.3%) |
| Conflicts found on the new side only (earlier side wrong or missing) | 0 |
| Scenarios with no real conflict where one was reported | 2/5 |
| Change detection P / R / F1 | 96.7% / 96.7% / 96.7% |
| Change type accuracy (matched changes) | 96.6% |
| Scope tag accuracy (added / removed / moved / clarified) | 86.2% |
| Changes without a verified quote (held as needs review) | 0/30 |
| Median latency | 2.7 s |

Bar from Round 2: first-request contradiction recall on validation was 66.7 % (`server/eval/README.md`).

## Per scenario

| Id | Conflicts found / gold | Extra conflicts | Changes matched / gold | Missed conflicts |
|---|---|---|---|---|
| brd-07 | 1/1 |  | 1/1 |  |
| brd-05 | 1/1 |  | 1/1 |  |
| brd-03 | 1/1 |  | 2/2 |  |
| cre-10 | 1/1 |  | 1/1 |  |
| cre-08 | 0/0 | “Script will be provided by us” vs “Can you write the script as well” | 2/2 |  |
| cre-06 | 1/1 |  | 2/2 |  |
| evt-03 | 0/1 |  | 1/2 | “Monday to Friday” vs “We will need lunch on Saturdays as well” |
| evt-06 | 0/0 |  | 2/2 |  |
| evt-07 | 1/1 |  | 2/2 |  |
| svc-01 | 0/0 | “sliding doors” vs “Doors hinged chahiye, sliding nahi” | 2/2 |  |
| svc-02 | 1/1 |  | 1/1 |  |
| svc-06 | 2/2 |  | 2/2 |  |
| trd-02 | 2/2 |  | 2/2 |  |
| trd-05 | 0/1 |  | 1/1 | “one side print” vs “Back side pe QR code bhi print karna hai” |
| trd-06 | 0/0 |  | 2/2 |  |
| web-09 | 1/1 |  | 1/1 |  |
| web-10 | 0/0 |  | 2/2 |  |
| web-03 | 1/1 |  | 2/2 |  |
