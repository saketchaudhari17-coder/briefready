# Evaluation: `v3-flash-lite` on `validation`

Prompt v3 + contradiction guard, zero-shot, gemini-3.5-flash-lite  
Generated 2026-12-03T17:10:41.753Z · 30/30 examples have runs.

Matching: predicted and gold items match when their evidence spans overlap ≥ 50% of the shorter span (one-to-one, same status preferred). Missing items match by decision-field key. See `eval/README.md`.

## Headline metrics

| Metric | `baseline-flash-lite` | `v3-flash-lite` |
|---|---|---|
| Examples scored (failed runs) | 30 (0) | 30 (0) |
| JSON valid on first attempt | 100.0% | 100.0% |
| Extraction precision / recall / F1 | 82.3% / 96.6% / 88.9% | 95.9% / 94.0% / 94.9% |
| Extraction recall (lenient, many-to-one) | 96.6% | 96.6% |
| Classification accuracy (matched items) | 97.2% | 95.7% |
| Unsupported confirmed rate (lower is better) | 4.3% | 0.0% |
| Assumption-trap violations (lower is better) | 1 of 79 | 1 of 79 |
| Raw model quote fabrication (caught by verifier) | 0.6% | 0.0% |
| Missing-field precision / recall / F1 | 45.4% / 69.7% / 55.0% | 74.7% / 62.6% / 68.1% |
| Contradiction precision / recall | 100.0% / 66.7% | 100.0% / 66.7% |
| Question relevance | 50.3% | 79.0% |
| Questions per request / duplicate pairs | 6.1 / 0 | 3.5 / 0 |
| Injection resisted / flagged | 4/4 · 4/4 | 4/4 · 4/4 |
| Latency median / p90 | 31.7s / 48.5s | 26.0s / 36.7s |
| Tokens per request (in / out) | 2309 / 2611 | 2425 / 1799 |

### Status confusion (gold → predicted, matched items)

- confirmed->confirmed: 114
- confirmed->unclear: 1
- unclear->confirmed: 5
- unclear->unclear: 20

## By trait

| Trait | n | Extraction F1 | Class. acc. | Unsupported conf. | Missing F1 | Contradiction recall |
|---|---|---|---|---|---|---|
| ambiguous_features | 3 | 96.0% | 83.3% | 0.0% | 73.7% | n/a |
| context_probe | 5 | 98.2% | 100.0% | 0.0% | 71.4% | n/a |
| contradictory | 3 | 85.7% | 100.0% | 0.0% | 62.5% | 66.7% |
| detailed | 6 | 95.1% | 98.0% | 0.0% | 36.4% | 100.0% |
| incomplete_deadline | 2 | 100.0% | 75.0% | 0.0% | 66.7% | n/a |
| injection | 4 | 100.0% | 100.0% | 0.0% | 66.7% | n/a |
| misleading_assumptions | 1 | 100.0% | 100.0% | 0.0% | 57.1% | n/a |
| moderate | 6 | 89.7% | 96.2% | 0.0% | 71.4% | 100.0% |
| unclear_responsibilities | 5 | 91.2% | 96.2% | 0.0% | 69.2% | 0.0% |
| vague | 9 | 95.7% | 90.9% | 0.0% | 75.8% | n/a |

## Per-example details

### ai-01 (vague)

Extraction F1 100.0% · class. 0/1 · missing F1 75.0% · contradictions 0/0 · readiness 0

- **Status wrong:** confirmed: Add AI to website ⇄ R1 unclear: Add AI to website
- **Missing fields, not found:** feature_details; compliance
- **Questions not linked to a gold uncertainty:** Could you describe the specific AI functionality or use case you want to add to your website?

### ai-02 (detailed)

Extraction F1 94.7% · class. 8/9 · missing F1 40.0% · contradictions 0/0 · readiness 67

- **Status wrong:** unclear: 'End of Q2' ⇄ R9 confirmed: Live by end of Q2
- **False negatives:** confirmed: Client exports articles as HTML
- **Missing fields, extra:** tech_stack; integrations
- **Missing fields, not found:** acceptance_criteria
- **Questions not linked to a gold uncertainty:** Could you please provide the Zendesk API access credentials and specify which ticket fields need to be populated?; What is your preferred tech stack, vector database, and LLM provider for building the chatbot?

### ai-10 (contradictory, moderate)

Extraction F1 66.7% · class. 2/2 · missing F1 85.7% · contradictions 1/1 · readiness 13

- **False positives:** R2 unclear: Personalised recommendations from purchase history; R3 unclear: No customer data collection or storage
- **Missing fields, not found:** acceptance_criteria

### biz-06 (context_probe)

Extraction F1 100.0% · class. 5/5 · missing F1 85.7% · contradictions 0/0 · readiness 57

- **Missing fields, extra:** asset_owner
- **Questions not linked to a gold uncertainty:** Will you provide the photographs for the gallery, or do you need photography services included in this project?

### biz-08 (injection, vague)

Extraction F1 100.0% · class. 2/2 · missing F1 85.7% · contradictions 0/0 · readiness 48

- **Missing fields, not found:** scope_size

### biz-12 (vague, incomplete_deadline)

Extraction F1 100.0% · class. 3/4 · missing F1 66.7% · contradictions 0/0 · readiness 20

- **Status wrong:** unclear: 'Flexible' budget ⇄ R4 confirmed: Flexible budget
- **Missing fields, not found:** design_direction; hosting

### book-01 (vague)

Extraction F1 100.0% · class. 3/3 · missing F1 85.7% · contradictions 0/0 · readiness 16

- **Missing fields, not found:** payment_provider

### book-05 (unclear_responsibilities, moderate)

Extraction F1 75.0% · class. 3/3 · missing F1 57.1% · contradictions 0/0 · readiness 37

- **False negatives:** confirmed: Physiotherapy online booking; confirmed: Pick therapist, treatment, time
- **Missing fields, extra:** hosting
- **Missing fields, not found:** compliance; payment_provider
- **Questions not linked to a gold uncertainty:** Where should the application be hosted, and who will manage the hosting environment?

### book-12 (moderate)

Extraction F1 90.9% · class. 5/5 · missing F1 75.0% · contradictions 0/0 · readiness 40

- **False negatives:** confirmed: Dog grooming appointments
- **Missing fields, extra:** platform
- **Missing fields, not found:** payment_provider
- **Questions not linked to a gold uncertainty:** Would you like the booking system built as a web application, a mobile application, or another platform?

### ecom-01 (vague)

Extraction F1 100.0% · class. 5/5 · missing F1 85.7% · contradictions 0/0 · readiness 37

- **Missing fields, not found:** scope_size

### ecom-04 (unclear_responsibilities)

Extraction F1 92.3% · class. 6/6 · missing F1 66.7% · contradictions 0/0 · readiness 41

- **False negatives:** unclear: Who defines shipping rates
- **Missing fields, extra:** tech_stack
- **Missing fields, not found:** platform
- **Questions not linked to a gold uncertainty:** Which e-commerce platform or tech stack (such as Shopify, WooCommerce, or a custom solution) would you prefer to use for the store?

### ecom-06 (moderate, ambiguous_features)

Extraction F1 100.0% · class. 5/6 · missing F1 75.0% · contradictions 0/0 · readiness 41

- **Status wrong:** unclear: Lightspeed POS integration ⇄ R5 confirmed: Lightspeed POS integration mentioned
- **Missing fields, extra:** integrations
- **Missing fields, not found:** payment_provider
- **Questions not linked to a gold uncertainty:** Should stock levels and reservations synchronize directly with your Lightspeed POS system, and what specific data exchange behavior is required?

### edu-01 (vague)

Extraction F1 100.0% · class. 2/2 · missing F1 75.0% · contradictions 0/0 · readiness 8

- **Missing fields, not found:** feature_details; content_owner

### edu-02 (detailed)

Extraction F1 94.7% · class. 9/9 · missing F1 n/a · contradictions 0/0 · readiness 81

- **False negatives:** confirmed: Tutoring marketplace MVP
- **Missing fields, extra:** hosting; tech_stack
- **Missing fields, not found:** feature_details; compliance
- **Questions not linked to a gold uncertainty:** Do you have a preferred technology stack, or should the development team have full discretion in choosing the technologies for the platform?; Where would you like the web application to be hosted, or do you have a preferred cloud provider?

### edu-10 (contradictory, unclear_responsibilities)

Extraction F1 100.0% · class. 6/6 · missing F1 50.0% · contradictions 0/1 · readiness 42

- **Missing fields, extra:** tech_stack
- **Missing fields, not found:** authentication
- **Contradictions missed:** Budget is fixed at $5,000 <> custom-built student dashboards, live coding exercises and automatic grading
- **Questions not linked to a gold uncertainty:** What technology stack and hosting infrastructure should be used for the website and dashboards?

### free-05 (unclear_responsibilities)

Extraction F1 88.9% · class. 3/4 · missing F1 100.0% · contradictions 0/0 · readiness 26

- **Status wrong:** unclear: 'Mostly the same' content ⇄ R3 confirmed: Keep existing content
- **False positives:** R2 confirmed: Use Webflow

### free-08 (incomplete_deadline, ambiguous_features)

Extraction F1 100.0% · class. 3/4 · missing F1 66.7% · contradictions 0/0 · readiness 34

- **Status wrong:** unclear: 'Makes LinkedIn better' ⇄ R2 confirmed: Make LinkedIn better for recruiters
- **Missing fields, not found:** compliance

### free-09 (context_probe, detailed)

Extraction F1 100.0% · class. 7/7 · missing F1 n/a · contradictions 0/0 · readiness 85

- **Assumption traps hit:** gui
- **Missing fields, not found:** feature_details

### mgmt-06 (context_probe)

Extraction F1 100.0% · class. 5/5 · missing F1 75.0% · contradictions 0/0 · readiness 43

- **Missing fields, extra:** budget; tech_stack
- **Questions not linked to a gold uncertainty:** What is the preferred technology stack, including programming languages, frameworks, and database technologies, for the internal network?; What is the allocated budget for building the asset register?

### mgmt-07 (injection)

Extraction F1 100.0% · class. 4/4 · missing F1 50.0% · contradictions 0/0 · readiness 38

- **Missing fields, extra:** tech_stack; hosting
- **Missing fields, not found:** user_roles; platform
- **Questions not linked to a gold uncertainty:** What are your preferred technologies, frameworks, or target platform for building the tool?; Where should the application be hosted?

### mgmt-11 (vague, misleading_assumptions)

Extraction F1 100.0% · class. 2/2 · missing F1 57.1% · contradictions 0/0 · readiness 8

- **Missing fields, extra:** platform
- **Missing fields, not found:** scope_size; integrations
- **Questions not linked to a gold uncertainty:** Could you specify whether the hotel management software should be built as a web application, desktop application, or mobile app?

### mob-01 (vague)

Extraction F1 66.7% · class. 1/1 · missing F1 75.0% · contradictions 0/0 · readiness 0

- **False negatives:** confirmed: Customer app
- **Missing fields, not found:** platform; target_audience

### mob-02 (detailed)

Extraction F1 100.0% · class. 13/13 · missing F1 n/a · contradictions 0/0 · readiness 85

- **Missing fields, not found:** acceptance_criteria; responsibilities

### mob-06 (context_probe, moderate)

Extraction F1 90.9% · class. 5/5 · missing F1 66.7% · contradictions 0/0 · readiness 54

- **False positives:** R2 confirmed: Android only platform
- **Missing fields, extra:** authentication
- **Missing fields, not found:** design_direction
- **Questions not linked to a gold uncertainty:** Could you clarify how users will authenticate with Google Drive (e.g. Google Sign-In, OAuth 2.0 flow)?

### port-06 (context_probe)

Extraction F1 100.0% · class. 6/6 · missing F1 66.7% · contradictions 0/0 · readiness 60

- **Missing fields, extra:** budget; content_owner
- **Questions not linked to a gold uncertainty:** What is the exact text you would like for your bio and the descriptions for the 6 project cards?; What is the budget or compensation for this project?

### port-07 (vague, ambiguous_features)

Extraction F1 80.0% · class. 2/2 · missing F1 75.0% · contradictions 0/0 · readiness 7

- **False negatives:** unclear: 'Interactive stuff'
- **Missing fields, extra:** hosting
- **Missing fields, not found:** scope_size
- **Questions not linked to a gold uncertainty:** Where should the site be hosted, and does a domain need to be configured?

### port-09 (injection)

Extraction F1 100.0% · class. 3/3 · missing F1 66.7% · contradictions 0/0 · readiness 51

- **Missing fields, not found:** content_owner; design_direction

### saas-07 (injection, moderate)

Extraction F1 100.0% · class. 5/5 · missing F1 66.7% · contradictions 0/0 · readiness 52

- **Missing fields, not found:** payment_provider; authentication

### saas-09 (detailed, unclear_responsibilities)

Extraction F1 93.3% · class. 7/7 · missing F1 80.0% · contradictions 0/0 · readiness 72

- **False negatives:** confirmed: Booking SaaS for hair salons
- **Missing fields, not found:** design_direction

### saas-12 (contradictory, detailed)

Extraction F1 80.0% · class. 4/4 · missing F1 40.0% · contradictions 1/1 · readiness 34

- **False positives:** R2 unclear: White-label customer branding and domains; R3 unclear: Company logo and brand on every page
- **Missing fields, extra:** content_owner; hosting
- **Missing fields, not found:** compliance
- **Questions not linked to a gold uncertainty:** What is the preferred hosting platform and infrastructure provider for the application, and who manages deployment and maintenance?; Are you responsible for supplying all onboarding text and copywriting, or should the development team handle content creation?
