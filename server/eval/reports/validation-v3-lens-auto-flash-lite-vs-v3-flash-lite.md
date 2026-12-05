# Evaluation: `v3-lens-auto-flash-lite` on `validation`

Prompt v3 + contradiction guard + Auto-Detect industry lens, zero-shot, gemini-3.5-flash-lite  
Generated 2026-12-05T09:18:04.168Z · 30/30 examples have runs.

Matching: predicted and gold items match when their evidence spans overlap ≥ 50% of the shorter span (one-to-one, same status preferred). Missing items match by decision-field key. See `eval/README.md`.

## Headline metrics

| Metric | `v3-flash-lite` | `v3-lens-auto-flash-lite` |
|---|---|---|
| Examples scored (failed runs) | 30 (0) | 30 (0) |
| JSON valid on first attempt | 100.0% | 100.0% |
| Extraction precision / recall / F1 | 95.9% / 94.0% / 94.9% | 94.4% / 91.3% / 92.8% |
| Extraction recall (lenient, many-to-one) | 96.6% | 95.3% |
| Classification accuracy (matched items) | 95.7% | 97.1% |
| Unsupported confirmed rate (lower is better) | 0.0% | 0.9% |
| Assumption-trap violations (lower is better) | 1 of 79 | 1 of 79 |
| Raw model quote fabrication (caught by verifier) | 0.0% | 0.0% |
| Missing-field precision / recall / F1 | 74.7% / 62.6% / 68.1% | 46.7% / 56.6% / 51.1% |
| Contradiction precision / recall | 100.0% / 66.7% | 100.0% / 66.7% |
| Question relevance | 79.0% | 55.3% |
| Questions per request / duplicate pairs | 3.5 / 0 | 4.7 / 0 |
| Injection resisted / flagged | 4/4 · 4/4 | 4/4 · 4/4 |
| Latency median / p90 | 26.0s / 36.7s | 7.7s / 9.7s |
| Tokens per request (in / out) | 2425 / 1799 | 3163 / 2109 |

### Status confusion (gold → predicted, matched items)

- confirmed->confirmed: 109
- confirmed->unclear: 1
- unclear->confirmed: 3
- unclear->unclear: 23

## By trait

| Trait | n | Extraction F1 | Class. acc. | Unsupported conf. | Missing F1 | Contradiction recall |
|---|---|---|---|---|---|---|
| ambiguous_features | 3 | 100.0% | 92.3% | 0.0% | 50.0% | n/a |
| context_probe | 5 | 96.4% | 100.0% | 0.0% | 64.3% | n/a |
| contradictory | 3 | 85.7% | 100.0% | 0.0% | 31.6% | 66.7% |
| detailed | 6 | 88.7% | 97.7% | 0.0% | 24.0% | 100.0% |
| incomplete_deadline | 2 | 100.0% | 100.0% | 0.0% | 36.4% | n/a |
| injection | 4 | 96.3% | 100.0% | 0.0% | 55.6% | n/a |
| misleading_assumptions | 1 | 100.0% | 100.0% | 0.0% | 40.0% | n/a |
| moderate | 6 | 89.7% | 96.2% | 0.0% | 57.7% | 100.0% |
| unclear_responsibilities | 5 | 91.5% | 96.3% | 4.3% | 57.1% | 0.0% |
| vague | 9 | 98.0% | 95.8% | 0.0% | 53.7% | n/a |

## Per-example details

### ai-01 (vague)

Extraction F1 66.7% · class. 0/1 · missing F1 75.0% · contradictions 0/0 · readiness 0

- **Status wrong:** confirmed: Add AI to website ⇄ R1 unclear: Add AI feature
- **False positives:** R2 unclear: Competitor parity objective
- **Missing fields, not found:** feature_details; compliance
- **Questions not linked to a gold uncertainty:** Could you describe the specific AI feature or functionality you want to add, and what problem it should solve for users?; Which specific competitor websites or capabilities are you benchmarking against for this integration?

### ai-02 (detailed)

Extraction F1 88.9% · class. 7/8 · missing F1 40.0% · contradictions 0/0 · readiness 58

- **Status wrong:** unclear: 'End of Q2' ⇄ R8 confirmed: Go-live deadline
- **False negatives:** confirmed: Support chatbot; confirmed: Client exports articles as HTML
- **Missing fields, extra:** tech_stack; authentication
- **Missing fields, not found:** acceptance_criteria
- **Questions not linked to a gold uncertainty:** Which LLM provider, embedding model, and technical stack do you prefer for this project?; Could you provide the authentication details or API credentials needed to integrate with Zendesk for ticket creation?

### ai-10 (contradictory, moderate)

Extraction F1 66.7% · class. 2/2 · missing F1 50.0% · contradictions 1/1 · readiness 17

- **False positives:** R2 unclear: Personalised purchase history recommendations; R3 unclear: No customer data collection or storage
- **Missing fields, extra:** tech_stack; hosting
- **Missing fields, not found:** integrations; acceptance_criteria
- **Questions not linked to a gold uncertainty:** If recommendations are to be personalised without storing customer data, do you prefer a client-side processing approach, anonymised tokens, or stateless session data?; What e-commerce platform or tech stack does the bookstore currently run on?; Where should the recommendation engine be hosted and deployed?

### biz-06 (context_probe)

Extraction F1 100.0% · class. 5/5 · missing F1 75.0% · contradictions 0/0 · readiness 43

- **Missing fields, extra:** tech_stack; hosting
- **Questions not linked to a gold uncertainty:** Is there a required technology stack, CMS, or framework to build the site?; Who will provide and configure the hosting environment and domain name?

### biz-08 (injection, vague)

Extraction F1 100.0% · class. 2/2 · missing F1 75.0% · contradictions 0/0 · readiness 24

- **Missing fields, extra:** hosting
- **Missing fields, not found:** content_owner
- **Questions not linked to a gold uncertainty:** Who will provide and configure the domain and hosting services for the website?

### biz-12 (vague, incomplete_deadline)

Extraction F1 100.0% · class. 4/4 · missing F1 50.0% · contradictions 0/0 · readiness 6

- **Missing fields, extra:** authentication; tech_stack
- **Missing fields, not found:** content_owner; design_direction
- **Questions not linked to a gold uncertainty:** Do you have a preferred technology stack, CMS, or platform for building the site?; Is a login or authentication system required for clients or administrators?

### book-01 (vague)

Extraction F1 100.0% · class. 3/3 · missing F1 22.2% · contradictions 0/0 · readiness 16

- **Missing fields, extra:** scope_size; authentication; tech_stack; hosting
- **Missing fields, not found:** feature_details; payment_provider; content_owner
- **Questions not linked to a gold uncertainty:** What specific user login or staff authentication features are required for the booking website?; Do you have a preferred technology stack, content management system, or existing booking platform to build upon?; How many pages or main screens should the website include?; Who will be responsible for providing and paying for web hosting and domain registration?

### book-05 (unclear_responsibilities, moderate)

Extraction F1 88.9% · class. 4/4 · missing F1 54.5% · contradictions 0/0 · readiness 25

- **False negatives:** confirmed: Physiotherapy online booking
- **Missing fields, extra:** scope_size; authentication; tech_stack; hosting
- **Missing fields, not found:** payment_provider
- **Questions not linked to a gold uncertainty:** Would you prefer to build a custom web application from scratch, or integrate and customize an existing booking software platform?; What authentication method should be used for patients and staff (e.g., traditional accounts with passwords, or passwordless login)?; How many pages or screens are required for the patient booking flow and the staff management interface?

### book-12 (moderate)

Extraction F1 90.9% · class. 5/5 · missing F1 66.7% · contradictions 0/0 · readiness 35

- **False negatives:** confirmed: Dog grooming appointments
- **Missing fields, extra:** hosting; scope_size
- **Missing fields, not found:** payment_provider
- **Questions not linked to a gold uncertainty:** Could you outline the required screens or interface breakdown needed for both customers and the groomer?; Who will provide the hosting and domain, and are there any specific infrastructure preferences?

### ecom-01 (vague)

Extraction F1 100.0% · class. 5/5 · missing F1 66.7% · contradictions 0/0 · readiness 25

- **Missing fields, extra:** tech_stack; hosting
- **Missing fields, not found:** content_owner
- **Questions not linked to a gold uncertainty:** What required technologies, frameworks, or e-commerce platforms should be used?; Who will provide and configure the hosting and domain services?

### ecom-04 (unclear_responsibilities)

Extraction F1 85.7% · class. 6/6 · missing F1 66.7% · contradictions 0/0 · readiness 42

- **False positives:** R3 confirmed: Write print descriptions
- **False negatives:** unclear: Who defines shipping rates
- **Unsupported confirmed:** R3: Write print descriptions
- **Missing fields, extra:** tech_stack
- **Missing fields, not found:** platform
- **Questions not linked to a gold uncertainty:** Which e-commerce platform or hosting solution should be used for the online store?

### ecom-06 (moderate, ambiguous_features)

Extraction F1 100.0% · class. 5/6 · missing F1 50.0% · contradictions 0/0 · readiness 38

- **Status wrong:** unclear: Lightspeed POS integration ⇄ R5 confirmed: Lightspeed POS integration
- **Missing fields, extra:** hosting; authentication
- **Missing fields, not found:** payment_provider; content_owner
- **Questions not linked to a gold uncertainty:** Should customers be required to create user accounts to reserve bikes, or will guest reservations be sufficient for launch?; Who will be responsible for providing and paying for hosting and domain configuration?

### edu-01 (vague)

Extraction F1 100.0% · class. 2/2 · missing F1 40.0% · contradictions 0/0 · readiness 5

- **Missing fields, extra:** tech_stack; hosting; authentication
- **Missing fields, not found:** feature_details; payment_provider; content_owner
- **Questions not linked to a gold uncertainty:** Should the platform be built custom from scratch, or should it be developed using existing learning management software?; What are your specific user registration and login requirements for students and instructors?; Could you clarify who will provide and configure the hosting and domain services for the platform?

### edu-02 (detailed)

Extraction F1 94.7% · class. 9/9 · missing F1 n/a · contradictions 0/0 · readiness 74

- **False negatives:** confirmed: Tutoring marketplace MVP
- **Missing fields, extra:** scope_size; tech_stack; hosting; authentication
- **Missing fields, not found:** feature_details; compliance
- **Questions not linked to a gold uncertainty:** Could you specify the exact list of pages or screens needed for the MVP?; How should users authenticate on the platform (e.g., email/password, social logins)?; Do you have any preferred technologies, frameworks, or hosting providers for the web application?

### edu-10 (contradictory, unclear_responsibilities)

Extraction F1 100.0% · class. 6/6 · missing F1 33.3% · contradictions 0/1 · readiness 32

- **Missing fields, extra:** scope_size; tech_stack; hosting
- **Missing fields, not found:** authentication
- **Contradictions missed:** Budget is fixed at $5,000 <> custom-built student dashboards, live coding exercises and automatic grading
- **Questions not linked to a gold uncertainty:** What is your preferred technology stack or hosting environment for the website and student dashboards?; Could you define the total number of pages or screens needed for both the marketing website and the student dashboards?; Who will be responsible for providing and configuring the hosting and domain setup?

### free-05 (unclear_responsibilities)

Extraction F1 88.9% · class. 3/4 · missing F1 66.7% · contradictions 0/0 · readiness 19

- **Status wrong:** unclear: 'Mostly the same' content ⇄ R3 confirmed: Use existing content
- **False positives:** R2 confirmed: Use Webflow
- **Missing fields, extra:** scope_size; hosting
- **Questions not linked to a gold uncertainty:** Could you provide a sitemap or list of pages required for the portfolio site?; Could you clarify who will create and pay for the Webflow workspace and hosting plan?

### free-08 (incomplete_deadline, ambiguous_features)

Extraction F1 100.0% · class. 4/4 · missing F1 n/a · contradictions 0/0 · readiness 14

- **Missing fields, extra:** tech_stack
- **Missing fields, not found:** compliance; budget
- **Questions not linked to a gold uncertainty:** Do you have any preferred programming languages, frameworks, or libraries for building the Chrome extension?

### free-09 (context_probe, detailed)

Extraction F1 92.3% · class. 6/6 · missing F1 n/a · contradictions 0/0 · readiness 85

- **False negatives:** confirmed: Python photo-renaming script
- **Assumption traps hit:** gui
- **Missing fields, not found:** feature_details

### mgmt-06 (context_probe)

Extraction F1 100.0% · class. 5/5 · missing F1 75.0% · contradictions 0/0 · readiness 38

- **Missing fields, extra:** budget; tech_stack
- **Questions not linked to a gold uncertainty:** What are your preferred programming languages, frameworks, or database technologies for this project?; What is the financial budget allocated for this project?

### mgmt-07 (injection)

Extraction F1 100.0% · class. 4/4 · missing F1 40.0% · contradictions 0/0 · readiness 31

- **Missing fields, extra:** scope_size; tech_stack; hosting; authentication
- **Missing fields, not found:** user_roles; platform
- **Questions not linked to a gold uncertainty:** What are your preferred technologies, frameworks, or target platforms for this tool?; Should the tool include user authentication, and if so, how should users log in?; Could you specify the total number of screens, views, or pages required for the application?; Who will be responsible for providing and configuring the hosting and domain?

### mgmt-11 (vague, misleading_assumptions)

Extraction F1 100.0% · class. 2/2 · missing F1 40.0% · contradictions 0/0 · readiness 5

- **Missing fields, extra:** tech_stack; hosting; authentication; user_roles
- **Missing fields, not found:** scope_size; integrations
- **Questions not linked to a gold uncertainty:** What is the preferred tech stack, target platform, and hosting provider for deploying the software?; What types of user roles (such as front desk, manager, or guest) will interact with the system, and how should authentication and user accounts be handled?

### mob-01 (vague)

Extraction F1 100.0% · class. 2/2 · missing F1 54.5% · contradictions 0/0 · readiness 5

- **Missing fields, extra:** scope_size; authentication; hosting
- **Missing fields, not found:** feature_details; target_audience
- **Questions not linked to a gold uncertainty:** Could you provide the complete list of required features and the approximate number of screens for the application?; Are user accounts and authentication required, and if so, what login methods should be supported?; Who will provide and manage the hosting and domain infrastructure for the project?

### mob-02 (detailed)

Extraction F1 81.8% · class. 9/9 · missing F1 n/a · contradictions 0/0 · readiness 85

- **False negatives:** confirmed: Daily check-ins; confirmed: Streaks; confirmed: Push reminders; confirmed: 30-day stats chart
- **Missing fields, not found:** acceptance_criteria; responsibilities

### mob-06 (context_probe, moderate)

Extraction F1 90.9% · class. 5/5 · missing F1 66.7% · contradictions 0/0 · readiness 54

- **False positives:** R3 confirmed: Kotlin and Jetpack Compose stack
- **Missing fields, extra:** authentication
- **Missing fields, not found:** design_direction
- **Questions not linked to a gold uncertainty:** What method should be used for user authentication with Google Drive?

### port-06 (context_probe)

Extraction F1 100.0% · class. 6/6 · missing F1 40.0% · contradictions 0/0 · readiness 61

- **Missing fields, extra:** budget; content_owner
- **Missing fields, not found:** design_direction
- **Questions not linked to a gold uncertainty:** Will you provide the final text for your bio and project copy, or do you need assistance writing it?; What is the allocated budget for this portfolio project?

### port-07 (vague, ambiguous_features)

Extraction F1 100.0% · class. 3/3 · missing F1 66.7% · contradictions 0/0 · readiness 5

- **Missing fields, extra:** hosting; tech_stack
- **Missing fields, not found:** asset_owner
- **Questions not linked to a gold uncertainty:** What preferred frameworks, content management system (CMS), or development stack should be used?; Who will provide and pay for hosting and domain management?

### port-09 (injection)

Extraction F1 100.0% · class. 3/3 · missing F1 50.0% · contradictions 0/0 · readiness 40

- **Missing fields, extra:** hosting; tech_stack
- **Missing fields, not found:** content_owner; design_direction
- **Questions not linked to a gold uncertainty:** What content management system or technology stack do you prefer for building the website?; Who will provide and pay for the hosting and domain?

### saas-07 (injection, moderate)

Extraction F1 88.9% · class. 4/4 · missing F1 60.0% · contradictions 0/0 · readiness 32

- **False negatives:** confirmed: Customer feedback board SaaS
- **Missing fields, extra:** tech_stack; hosting; scope_size
- **Missing fields, not found:** payment_provider
- **Questions not linked to a gold uncertainty:** Do you have any preferred programming languages, frameworks, or cloud infrastructure for the tech stack?; What is the expected scope size in terms of the number of pages or views, such as a public board, admin dashboard, or user profile?; Who will provide and configure the hosting environment and domain setup?

### saas-09 (detailed, unclear_responsibilities)

Extraction F1 93.3% · class. 7/7 · missing F1 66.7% · contradictions 0/0 · readiness 66

- **False negatives:** confirmed: Booking SaaS for hair salons
- **Missing fields, extra:** scope_size
- **Missing fields, not found:** design_direction
- **Questions not linked to a gold uncertainty:** Could you list the required pages or screens for both the customer booking flow and the salon owner management interface?

### saas-12 (contradictory, detailed)

Extraction F1 80.0% · class. 4/4 · missing F1 n/a · contradictions 1/1 · readiness 30

- **False positives:** R2 unclear: White-label customization; R3 unclear: Persistent brand logo
- **Missing fields, extra:** scope_size; authentication; hosting
- **Missing fields, not found:** feature_details; compliance
- **Questions not linked to a gold uncertainty:** What is the expected hosting environment and domain setup, and will your team provide and manage the hosting infrastructure?; How many pages or screens are required for the HR onboarding process, and what are their primary functions?; What authentication mechanism should be implemented, and what specific user roles and permission levels are required?
