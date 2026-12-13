# Reply scenarios: r3 on validation

Round 3: earlier messages sent, reply contradictions (model + number check), scope tags. Model `gemini-3.5-flash-lite`. Generated 2026-12-13T07:08:02.409Z.

Scored 18 of 18 scenarios.

| Measure | Result |
|---|---|
| Conflict recall (both sides quoted) | 87.5% (7/8) (95% CI 52.9%–97.8%) |
| Conflict precision | 63.6% (7/11) (95% CI 35.4%–84.8%) |
| Conflicts found on the new side only (earlier side wrong or missing) | 0 |
| Scenarios with no real conflict where one was reported | 3/11 |
| Change detection P / R / F1 | 96.2% / 92.6% / 94.3% |
| Change type accuracy (matched changes) | 84.0% |
| Scope tag accuracy (added / removed / moved / clarified) | 84.0% |
| Changes without a verified quote (held as needs review) | 1/27 |
| Median latency | 1.8 s |

Bar from Round 2: first-request contradiction recall on validation was 66.7 % (`server/eval/README.md`).

## Per scenario

| Id | Conflicts found / gold | Extra conflicts | Changes matched / gold | Missed conflicts |
|---|---|---|---|---|
| brd-06 | 0/0 | “15 slides” vs “13 slides” | 2/2 |  |
| brd-09 | 0/0 | “Budget ₹35,000 including everything” vs “we will pay ₹35,000 for the logo and signboard and the packaging is included in that” | 1/1 |  |
| brd-08 | 0/0 |  | 1/1 |  |
| cre-09 | 1/1 |  | 1/1 |  |
| cre-01 | 1/1 |  | 2/2 |  |
| cre-04 | 0/0 |  | 2/2 |  |
| evt-01 | 2/2 |  | 2/2 |  |
| evt-04 | 1/1 |  | 1/1 |  |
| evt-10 | 0/0 |  | 0/0 |  |
| svc-10 | 0/0 | “Need it back today evening” vs “No rush, I will collect it tomorrow afternoon” | 1/1 |  |
| svc-05 | 0/0 |  | 1/2 |  |
| svc-04 | 1/1 |  | 3/3 |  |
| trd-04 | 0/1 | “Pickup Sunday 5 pm” vs “we cannot come to pick it up” | 2/2 | “Pickup Sunday 5 pm” vs “Please deliver it to our house by 5 pm” |
| trd-03 | 0/0 |  | 2/2 |  |
| trd-09 | 0/0 |  | 1/1 |  |
| web-07 | 0/0 |  | 1/2 |  |
| web-08 | 1/1 |  | 1/1 |  |
| web-05 | 0/0 |  | 1/1 |  |
