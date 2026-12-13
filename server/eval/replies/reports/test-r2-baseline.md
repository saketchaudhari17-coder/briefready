# Reply scenarios: r2-baseline on test

Round 2 engine (commit 5da63bc): no earlier messages, no reply contradictions. Model `gemini-3.5-flash-lite`. Generated 2026-12-13T10:30:01.111Z.

Scored 18 of 18 scenarios.

| Measure | Result |
|---|---|
| Conflict recall (both sides quoted) | 0.0% (0/15) (95% CI 0.0%–20.4%) |
| Conflict precision | n/a (0/0) |
| Conflicts found on the new side only (earlier side wrong or missing) | 0 |
| Scenarios with no real conflict where one was reported | 0/5 |
| Change detection P / R / F1 | 96.7% / 96.7% / 96.7% |
| Change type accuracy (matched changes) | 89.7% |
| Scope tag accuracy (added / removed / moved / clarified) | 86.2% |
| Changes without a verified quote (held as needs review) | 0/30 |
| Median latency | 1.8 s |

Bar from Round 2: first-request contradiction recall on validation was 66.7 % (`server/eval/README.md`).

## Per scenario

| Id | Conflicts found / gold | Extra conflicts | Changes matched / gold | Missed conflicts |
|---|---|---|---|---|
| brd-07 | 0/1 |  | 1/1 | “front cover only, ebook size” vs “the full wrap with spine and back cover for the paperback” |
| brd-05 | 0/1 |  | 1/1 | “English only” vs “every item must also be in Marathi on the same card” |
| brd-03 | 0/1 |  | 2/2 | “Our colours must stay blue and white” vs “We are thinking of a warm orange and brown palette” |
| cre-10 | 0/1 |  | 1/1 | “Deliver in 7 days” vs “We need all of it in 3 days” |
| cre-08 | 0/0 |  | 2/2 |  |
| cre-06 | 0/1 |  | 2/2 | “20 kurtas” vs “35 kurtas” |
| evt-03 | 0/1 |  | 1/2 | “Monday to Friday” vs “We will need lunch on Saturdays as well” |
| evt-06 | 0/0 |  | 2/2 |  |
| evt-07 | 0/1 |  | 2/2 | “no onion no garlic” vs “garlic naan” |
| svc-01 | 0/0 |  | 2/2 |  |
| svc-02 | 0/1 |  | 1/1 | “Material we will buy” vs “Please bring all the wires and switches with you” |
| svc-06 | 0/2 |  | 2/2 | “granite top” vs “Counter top should be quartz”; “10 feet by 8 feet” vs “the kitchen is 12 feet on the long side” |
| trd-02 | 0/2 |  | 2/2 | “fabric main dungi” vs “Fabric aap hi le aana market se”; “10 din mein chahiye” vs “5 din mein ho jayega na” |
| trd-05 | 0/1 |  | 1/1 | “one side print” vs “Back side pe QR code bhi print karna hai” |
| trd-06 | 0/0 |  | 2/2 |  |
| web-09 | 0/1 |  | 1/1 | “No online payment, they pay at the salon” vs “Customers should pay a ₹200 advance online while booking” |
| web-10 | 0/0 |  | 2/2 |  |
| web-03 | 0/1 |  | 2/2 | “Budget fixed at ₹15,000, cannot go higher” vs “we can pay ₹25,000 once it is done” |
