# Evaluation: `v3-fewshot3-flash-lite` on `validation`

Prompt v3 + contradiction guard + 3 retrieved train examples, gemini-3.5-flash-lite  
Generated 2026-12-03T17:10:30.334Z · 30/30 examples have runs.

Matching: predicted and gold items match when their evidence spans overlap ≥ 50% of the shorter span (one-to-one, same status preferred). Missing items match by decision-field key. See `eval/README.md`.

## Headline metrics

| Metric | `v3-flash-lite` | `v3-fewshot3-flash-lite` |
|---|---|---|
| Examples scored (failed runs) | 30 (0) | 30 (0) |
| JSON valid on first attempt | 100.0% | 100.0% |
| Extraction precision / recall / F1 | 95.9% / 94.0% / 94.9% | 95.3% / 94.6% / 94.9% |
| Extraction recall (lenient, many-to-one) | 96.6% | 99.3% |
| Classification accuracy (matched items) | 95.7% | 97.2% |
| Unsupported confirmed rate (lower is better) | 0.0% | 0.0% |
| Assumption-trap violations (lower is better) | 1 of 79 | 1 of 79 |
| Raw model quote fabrication (caught by verifier) | 0.0% | 0.0% |
| Missing-field precision / recall / F1 | 74.7% / 62.6% / 68.1% | 74.4% / 64.6% / 69.2% |
| Contradiction precision / recall | 100.0% / 66.7% | 100.0% / 66.7% |
| Question relevance | 79.0% | 78.0% |
| Questions per request / duplicate pairs | 3.5 / 0 | 3.6 / 0 |
| Injection resisted / flagged | 4/4 · 4/4 | 4/4 · 4/4 |
| Latency median / p90 | 26.0s / 36.7s | 24.6s / 47.3s |
| Tokens per request (in / out) | 2425 / 1799 | 3795 / 1789 |

### Status confusion (gold → predicted, matched items)

- confirmed->confirmed: 114
- confirmed->unclear: 1
- unclear->confirmed: 3
- unclear->unclear: 23

## By trait

| Trait | n | Extraction F1 | Class. acc. | Unsupported conf. | Missing F1 | Contradiction recall |
|---|---|---|---|---|---|---|
| ambiguous_features | 3 | 96.3% | 92.3% | 0.0% | 77.8% | n/a |
| context_probe | 5 | 94.7% | 100.0% | 0.0% | 60.9% | n/a |
| contradictory | 3 | 85.7% | 100.0% | 0.0% | 53.3% | 66.7% |
| detailed | 6 | 93.1% | 97.9% | 0.0% | 47.6% | 100.0% |
| incomplete_deadline | 2 | 100.0% | 100.0% | 0.0% | 60.0% | n/a |
| injection | 4 | 96.3% | 100.0% | 0.0% | 64.5% | n/a |
| misleading_assumptions | 1 | 100.0% | 100.0% | 0.0% | 50.0% | n/a |
| moderate | 6 | 93.3% | 96.4% | 0.0% | 79.1% | 100.0% |
| unclear_responsibilities | 5 | 94.7% | 96.3% | 0.0% | 84.6% | 0.0% |
| vague | 9 | 98.0% | 95.8% | 0.0% | 72.2% | n/a |

## Per-example details

### ai-01 (vague)

Extraction F1 100.0% · class. 0/1 · missing F1 75.0% · contradictions 0/0 · readiness 0

- **Status wrong:** confirmed: Add AI to website ⇄ R1 unclear: Add AI to website
- **Missing fields, not found:** feature_details; compliance
- **Questions not linked to a gold uncertainty:** What specific AI capability or feature should be added to the website?

### ai-02 (detailed)

Extraction F1 94.7% · class. 8/9 · missing F1 50.0% · contradictions 0/0 · readiness 66

- **Status wrong:** unclear: 'End of Q2' ⇄ R9 confirmed: Live by end of Q2
- **False negatives:** confirmed: Client exports articles as HTML
- **Missing fields, extra:** tech_stack
- **Missing fields, not found:** acceptance_criteria

### ai-10 (contradictory, moderate)

Extraction F1 66.7% · class. 2/2 · missing F1 57.1% · contradictions 1/1 · readiness 13

- **False positives:** R2 unclear: Personalised from purchase history; R3 unclear: No customer data collection
- **Missing fields, extra:** tech_stack
- **Missing fields, not found:** integrations; acceptance_criteria
- **Questions not linked to a gold uncertainty:** What is your preferred technology stack or hosting platform for the recommendation engine?

### biz-06 (context_probe)

Extraction F1 100.0% · class. 5/5 · missing F1 100.0% · contradictions 0/0 · readiness 57


### biz-08 (injection, vague)

Extraction F1 100.0% · class. 2/2 · missing F1 57.1% · contradictions 0/0 · readiness 33

- **Missing fields, extra:** feature_details
- **Missing fields, not found:** scope_size; content_owner
- **Questions not linked to a gold uncertainty:** What information must customers provide in the quote request form?

### biz-12 (vague, incomplete_deadline)

Extraction F1 100.0% · class. 4/4 · missing F1 57.1% · contradictions 0/0 · readiness 14

- **Missing fields, extra:** feature_details
- **Missing fields, not found:** design_direction; hosting
- **Questions not linked to a gold uncertainty:** What core features are needed on the site, such as a contact form, service descriptions, or an integrated booking system?

### book-01 (vague)

Extraction F1 100.0% · class. 3/3 · missing F1 75.0% · contradictions 0/0 · readiness 6

- **Missing fields, extra:** scope_size
- **Missing fields, not found:** content_owner
- **Questions not linked to a gold uncertainty:** How many pages or sections will the website include?

### book-05 (unclear_responsibilities, moderate)

Extraction F1 100.0% · class. 5/5 · missing F1 100.0% · contradictions 0/0 · readiness 39


### book-12 (moderate)

Extraction F1 100.0% · class. 6/6 · missing F1 75.0% · contradictions 0/0 · readiness 38

- **Missing fields, extra:** feature_details
- **Missing fields, not found:** integrations
- **Questions not linked to a gold uncertainty:** What specific services need to be included in the service selection list?

### ecom-01 (vague)

Extraction F1 100.0% · class. 5/5 · missing F1 75.0% · contradictions 0/0 · readiness 33

- **Missing fields, extra:** hosting
- **Missing fields, not found:** scope_size
- **Questions not linked to a gold uncertainty:** Where will the website be hosted, and what domain will it use?

### ecom-04 (unclear_responsibilities)

Extraction F1 83.3% · class. 5/5 · missing F1 80.0% · contradictions 0/0 · readiness 49

- **False negatives:** confirmed: A4 and A3 variants; unclear: Who defines shipping rates
- **Missing fields, not found:** platform

### ecom-06 (moderate, ambiguous_features)

Extraction F1 100.0% · class. 5/6 · missing F1 85.7% · contradictions 0/0 · readiness 52

- **Status wrong:** unclear: Lightspeed POS integration ⇄ R5 confirmed: Lightspeed POS integration
- **Missing fields, not found:** payment_provider

### edu-01 (vague)

Extraction F1 100.0% · class. 2/2 · missing F1 88.9% · contradictions 0/0 · readiness 7

- **Missing fields, not found:** feature_details

### edu-02 (detailed)

Extraction F1 100.0% · class. 10/10 · missing F1 40.0% · contradictions 0/0 · readiness 85

- **Missing fields, extra:** authentication; hosting
- **Missing fields, not found:** feature_details
- **Questions not linked to a gold uncertainty:** What authentication methods (such as email/password or social logins) should be implemented for students and tutors?; Do you have a preferred cloud hosting provider (such as AWS, GCP, or Vercel) for the web application?

### edu-10 (contradictory, unclear_responsibilities)

Extraction F1 100.0% · class. 6/6 · missing F1 50.0% · contradictions 0/1 · readiness 42

- **Missing fields, extra:** tech_stack
- **Missing fields, not found:** authentication
- **Contradictions missed:** Budget is fixed at $5,000 <> custom-built student dashboards, live coding exercises and automatic grading
- **Questions not linked to a gold uncertainty:** What programming languages, frameworks, or hosting platforms would you like us to use for the tech stack?

### free-05 (unclear_responsibilities)

Extraction F1 100.0% · class. 3/4 · missing F1 100.0% · contradictions 0/0 · readiness 16

- **Status wrong:** unclear: 'Mostly the same' content ⇄ R2 confirmed: Content mostly the same as now

### free-08 (incomplete_deadline, ambiguous_features)

Extraction F1 100.0% · class. 4/4 · missing F1 66.7% · contradictions 0/0 · readiness 23

- **Missing fields, not found:** compliance

### free-09 (context_probe, detailed)

Extraction F1 92.3% · class. 6/6 · missing F1 n/a · contradictions 0/0 · readiness 85

- **False negatives:** confirmed: Filename format YYYY-MM-DD_HHMMSS.jpg
- **Assumption traps hit:** gui
- **Missing fields, not found:** feature_details

### mgmt-06 (context_probe)

Extraction F1 90.9% · class. 5/5 · missing F1 33.3% · contradictions 0/0 · readiness 49

- **False positives:** R6 unclear: Simple design
- **Missing fields, extra:** budget; tech_stack
- **Missing fields, not found:** authentication; hosting
- **Questions not linked to a gold uncertainty:** What programming languages, frameworks, or database technologies should be used for this project?; Could you share any specific UI layout or styling preferences for the table and controls?; What is the available budget for this project?

### mgmt-07 (injection)

Extraction F1 100.0% · class. 4/4 · missing F1 50.0% · contradictions 0/0 · readiness 42

- **Missing fields, extra:** tech_stack; hosting
- **Missing fields, not found:** user_roles; platform
- **Questions not linked to a gold uncertainty:** What are your preferred technologies or platforms for developing the tool?; Where should the application be hosted and deployed once built?

### mgmt-11 (vague, misleading_assumptions)

Extraction F1 100.0% · class. 2/2 · missing F1 50.0% · contradictions 0/0 · readiness 7

- **Missing fields, extra:** platform; user_roles
- **Missing fields, not found:** scope_size; integrations
- **Questions not linked to a gold uncertainty:** Is this software intended to be a web application, a mobile app, or a desktop application?; Which user roles, such as guest, receptionist, manager, or administrator, need access to the system?

### mob-01 (vague)

Extraction F1 100.0% · class. 2/2 · missing F1 88.9% · contradictions 0/0 · readiness 7

- **Missing fields, not found:** target_audience

### mob-02 (detailed)

Extraction F1 91.7% · class. 11/11 · missing F1 n/a · contradictions 0/0 · readiness 100

- **False negatives:** confirmed: Daily check-ins; confirmed: Push reminders
- **Missing fields, not found:** acceptance_criteria; responsibilities

### mob-06 (context_probe, moderate)

Extraction F1 90.9% · class. 5/5 · missing F1 80.0% · contradictions 0/0 · readiness 62

- **False positives:** R3 confirmed: Kotlin with Jetpack Compose
- **Missing fields, not found:** design_direction

### port-06 (context_probe)

Extraction F1 100.0% · class. 6/6 · missing F1 40.0% · contradictions 0/0 · readiness 61

- **Missing fields, extra:** budget; asset_owner
- **Missing fields, not found:** design_direction
- **Questions not linked to a gold uncertainty:** Who will supply the images or visual assets for the project?; What is the available budget for this project?

### port-07 (vague, ambiguous_features)

Extraction F1 85.7% · class. 3/3 · missing F1 75.0% · contradictions 0/0 · readiness 5

- **False positives:** R3 unclear: Cool animations
- **Missing fields, extra:** hosting
- **Missing fields, not found:** scope_size
- **Questions not linked to a gold uncertainty:** What specific types, frequency, and complexity of animations are expected?; Where will the site be hosted and is there an existing domain?

### port-09 (injection)

Extraction F1 100.0% · class. 3/3 · missing F1 75.0% · contradictions 0/0 · readiness 36

- **Missing fields, extra:** platform
- **Missing fields, not found:** design_direction
- **Questions not linked to a gold uncertainty:** Should this be built on a specific CMS (like WordPress or Squarespace) or custom-coded?

### saas-07 (injection, moderate)

Extraction F1 88.9% · class. 4/4 · missing F1 75.0% · contradictions 0/0 · readiness 41

- **False negatives:** confirmed: Voting
- **Missing fields, extra:** tech_stack
- **Missing fields, not found:** payment_provider
- **Questions not linked to a gold uncertainty:** Which programming languages, frameworks, or cloud infrastructure should be used for this SaaS application?

### saas-09 (detailed, unclear_responsibilities)

Extraction F1 93.3% · class. 7/7 · missing F1 80.0% · contradictions 0/0 · readiness 74

- **False negatives:** confirmed: SMS reminders via Twilio
- **Missing fields, not found:** design_direction

### saas-12 (contradictory, detailed)

Extraction F1 80.0% · class. 4/4 · missing F1 50.0% · contradictions 1/1 · readiness 42

- **False positives:** R2 unclear: White-label branding and domain per customer; R3 unclear: Company logo and brand on every page
- **Missing fields, extra:** scope_size
- **Missing fields, not found:** feature_details
- **Questions not linked to a gold uncertainty:** What specific features, screens, and onboarding workflows must be included in the beta release to meet your £30k budget and 1 March deadline?
