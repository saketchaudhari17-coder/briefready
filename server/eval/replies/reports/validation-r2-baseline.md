# Reply scenarios: r2-baseline on validation

Round 2 engine (commit 5da63bc): no earlier messages, no reply contradictions. Model `gemini-3.5-flash-lite`. Generated 2026-12-13T07:13:02.932Z.

Scored 18 of 18 scenarios.

| Measure | Result |
|---|---|
| Conflict recall (both sides quoted) | 0.0% (0/8) (95% CI 0.0%–32.4%) |
| Conflict precision | n/a (0/0) |
| Conflicts found on the new side only (earlier side wrong or missing) | 0 |
| Scenarios with no real conflict where one was reported | 0/11 |
| Change detection P / R / F1 | 89.7% / 96.3% / 92.9% |
| Change type accuracy (matched changes) | 80.8% |
| Scope tag accuracy (added / removed / moved / clarified) | 88.5% |
| Changes without a verified quote (held as needs review) | 1/30 |
| Median latency | 1.9 s |

Bar from Round 2: first-request contradiction recall on validation was 66.7 % (`server/eval/README.md`).

## Per scenario

| Id | Conflicts found / gold | Extra conflicts | Changes matched / gold | Missed conflicts |
|---|---|---|---|---|
| brd-06 | 0/0 |  | 2/2 |  |
| brd-09 | 0/0 |  | 1/1 |  |
| brd-08 | 0/0 |  | 1/1 |  |
| cre-09 | 0/1 |  | 1/1 | “no other finance app for 30 days” vs “exclusivity must be 6 months for any finance brand” |
| cre-01 | 0/1 |  | 2/2 | “Usage rights for 3 months” vs “use the reels in ads for one year” |
| cre-04 | 0/0 |  | 2/2 |  |
| evt-01 | 0/2 |  | 2/2 | “200 log” vs “300 log”; “veg only” vs “ek non-veg counter bhi lagana hai” |
| evt-04 | 0/1 |  | 1/1 | “Advance 30%” vs “Advance hum event ke baad hi denge, pehle kuch nahi” |
| evt-10 | 0/0 |  | 0/0 |  |
| svc-10 | 0/0 |  | 1/1 |  |
| svc-05 | 0/0 |  | 2/2 |  |
| svc-04 | 0/1 |  | 3/3 | “300 edited photos” vs “500 edited photos” |
| trd-04 | 0/1 |  | 2/2 | “Pickup Sunday 5 pm” vs “Please deliver it to our house by 5 pm” |
| trd-03 | 0/0 |  | 2/2 |  |
| trd-09 | 0/0 |  | 1/1 |  |
| web-07 | 0/0 |  | 1/2 |  |
| web-08 | 0/1 |  | 1/1 | “That makes it 5 pages” vs “the 4 pages” |
| web-05 | 0/0 |  | 1/1 |  |
