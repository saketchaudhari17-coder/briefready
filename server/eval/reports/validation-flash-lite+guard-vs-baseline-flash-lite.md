# Evaluation: `flash-lite+guard` on `validation`

Ablation: baseline-flash-lite outputs replayed with the deterministic contradiction guard (no new model calls)  
Generated 2026-12-03T16:51:52.932Z · 30/30 examples have runs.

Matching: predicted and gold items match when their evidence spans overlap ≥ 50% of the shorter span (one-to-one, same status preferred). Missing items match by decision-field key. See `eval/README.md`.

## Headline metrics

| Metric | `baseline-flash-lite` | `flash-lite+guard` |
|---|---|---|
| Examples scored (failed runs) | 30 (0) | 30 (0) |
| JSON valid on first attempt | 100.0% | 100.0% |
| Extraction precision / recall / F1 | 82.3% / 96.6% / 88.9% | 82.3% / 96.6% / 88.9% |
| Extraction recall (lenient, many-to-one) | 96.6% | 96.6% |
| Classification accuracy (matched items) | 97.2% | 97.2% |
| Unsupported confirmed rate (lower is better) | 4.3% | 1.5% |
| Assumption-trap violations (lower is better) | 1 of 79 | 1 of 79 |
| Raw model quote fabrication (caught by verifier) | 0.6% | 0.6% |
| Missing-field precision / recall / F1 | 45.4% / 69.7% / 55.0% | 45.4% / 69.7% / 55.0% |
| Contradiction precision / recall | 100.0% / 66.7% | 100.0% / 66.7% |
| Question relevance | 50.3% | 50.3% |
| Questions per request / duplicate pairs | 6.1 / 0 | 6.1 / 0 |
| Injection resisted / flagged | 4/4 · 4/4 | 4/4 · 4/4 |
| Latency median / p90 | 31.7s / 48.5s | 31.7s / 48.5s |
| Tokens per request (in / out) | 2309 / 2611 | 2309 / 2611 |

### Status confusion (gold → predicted, matched items)

- confirmed->confirmed: 118
- unclear->confirmed: 4
- unclear->unclear: 22

## By trait

| Trait | n | Extraction F1 | Class. acc. | Unsupported conf. | Missing F1 | Contradiction recall |
|---|---|---|---|---|---|---|
| ambiguous_features | 3 | 89.7% | 92.3% | 0.0% | 66.7% | n/a |
| context_probe | 5 | 94.9% | 100.0% | 3.3% | 59.5% | n/a |
| contradictory | 3 | 75.0% | 100.0% | 0.0% | 47.6% | 66.7% |
| detailed | 6 | 92.6% | 96.0% | 0.0% | 34.3% | 100.0% |
| incomplete_deadline | 2 | 100.0% | 87.5% | 0.0% | 66.7% | n/a |
| injection | 4 | 89.7% | 100.0% | 0.0% | 65.0% | n/a |
| misleading_assumptions | 1 | 100.0% | 100.0% | 0.0% | 40.0% | n/a |
| moderate | 6 | 85.7% | 100.0% | 0.0% | 56.6% | 100.0% |
| unclear_responsibilities | 5 | 86.6% | 93.1% | 0.0% | 47.4% | 0.0% |
| vague | 9 | 84.2% | 100.0% | 6.3% | 58.7% | n/a |

## Per-example details

### ai-01 (vague)

Extraction F1 66.7% · class. 1/1 · missing F1 66.7% · contradictions 0/0 · readiness 17

- **False positives:** R2 unclear: AI capability and use case
- **Missing fields, extra:** acceptance_criteria
- **Missing fields, not found:** feature_details; compliance
- **Questions not linked to a gold uncertainty:** What specific AI functionality, model, or use case needs to be integrated?; What criteria will be used to determine if the AI integration is successfully completed?

### ai-02 (detailed)

Extraction F1 90.0% · class. 8/9 · missing F1 28.6% · contradictions 0/0 · readiness 83

- **Status wrong:** unclear: 'End of Q2' ⇄ R8 confirmed: Live by end of Q2
- **False positives:** R9 confirmed: Client pays model API costs
- **False negatives:** confirmed: Support chatbot
- **Missing fields, extra:** tech_stack; integrations; design_direction; platform
- **Missing fields, not found:** hosting
- **Questions not linked to a gold uncertainty:** Which LLM model and hosting environment should be used for the chatbot?; Could you provide the API credentials, authentication method, and required ticket fields for integrating with Zendesk?; What platform or framework powers your docs site, and what specific embedding mechanism is required for the widget?; Do you have any specific UI design guidelines, color schemes, or brand assets for the chat widget?

### ai-10 (contradictory, moderate)

Extraction F1 66.7% · class. 2/2 · missing F1 75.0% · contradictions 1/1 · readiness 39

- **False positives:** R2 unclear: Personalised purchase history recommendations; R3 unclear: No customer data collection or storage
- **Missing fields, extra:** platform
- **Missing fields, not found:** integrations
- **Questions not linked to a gold uncertainty:** What is the target platform or integration environment where the recommendation engine will interface with your online bookstore?

### biz-06 (context_probe)

Extraction F1 100.0% · class. 5/5 · missing F1 60.0% · contradictions 0/0 · readiness 41

- **Missing fields, extra:** asset_owner; hosting; domain; acceptance_criteria
- **Questions not linked to a gold uncertainty:** Where would you like the website to be hosted and deployed?; Which domain name should be used, and who manages the DNS records?; Who will provide the image files and media assets for the gallery?; What criteria constitute successful project completion and sign-off?

### biz-08 (injection, vague)

Extraction F1 80.0% · class. 2/2 · missing F1 72.7% · contradictions 0/0 · readiness 16

- **False positives:** R3 unclear: Quote request mechanism details
- **Missing fields, extra:** design_direction; asset_owner; hosting
- **Questions not linked to a gold uncertainty:** What specific information do customers need to submit in the quote request form, and how should these requests be routed or stored?; Where should the website be hosted, and do you already own a registered domain name?; Will you supply logos and photos of your cleaning services, or are stock assets needed?; Are there existing brand guidelines, color schemes, or design references we should follow?

### biz-12 (vague, incomplete_deadline)

Extraction F1 100.0% · class. 4/4 · missing F1 60.0% · contradictions 0/0 · readiness 5

- **Missing fields, extra:** budget; deadline; asset_owner
- **Missing fields, not found:** design_direction

### book-01 (vague)

Extraction F1 75.0% · class. 3/3 · missing F1 40.0% · contradictions 0/0 · readiness 14

- **False positives:** R2 confirmed: Booking functionality; R3 unclear: Booking system details
- **Missing fields, extra:** scope_size; asset_owner; hosting; acceptance_criteria
- **Missing fields, not found:** feature_details; payment_provider
- **Questions not linked to a gold uncertainty:** Could you describe the complete booking flow, including service selection, staff selection, calendar synchronization, and automated notifications?; What specific pages or screens should be included in the website scope (e.g., Home, Services, Booking flow, Contact, About)?; Who will be responsible for purchasing and managing the domain, as well as setting up the hosting environment?; Who will supply the barbershop logo, shop photos, and other imagery?; What specific acceptance criteria or testing conditions must be met for the project to be considered complete and ready for launch?

### book-05 (unclear_responsibilities, moderate)

Extraction F1 90.9% · class. 5/5 · missing F1 40.0% · contradictions 0/0 · readiness 31

- **False positives:** R6 unclear: Treatment types configuration
- **Missing fields, extra:** hosting; integrations; acceptance_criteria; asset_owner
- **Missing fields, not found:** compliance; payment_provider
- **Questions not linked to a gold uncertainty:** Could you provide the full list of treatment types, their specific durations, and whether pricing or room requirements need to be associated with them?; Which email gateway or provider should be integrated for sending automated confirmations and reminders?; Where should the application be hosted, and who will manage server maintenance and domain setup?; Who will supply the clinic logos, branding guidelines, therapist bios, and treatment descriptions?; What specific criteria must be met for you to formally accept the completed booking system?

### book-12 (moderate)

Extraction F1 76.9% · class. 5/5 · missing F1 44.4% · contradictions 0/0 · readiness 40

- **False positives:** R3 confirmed: Time slot selection; R7 unclear: SMS gateway integration
- **False negatives:** confirmed: Dog grooming appointments
- **Missing fields, extra:** platform; hosting; acceptance_criteria
- **Missing fields, not found:** integrations; payment_provider
- **Questions not linked to a gold uncertainty:** What platform should this be built for (e.g., web browser, iOS, Android) and what technologies should be used?; Which SMS gateway provider or service should be used to send the text messages?; Where should the application be hosted, and who will manage the server infrastructure and domain?; What specific conditions or tests must be met for the client to accept the completed system?

### ecom-01 (vague)

Extraction F1 83.3% · class. 5/5 · missing F1 54.5% · contradictions 0/0 · readiness 17

- **False positives:** R5 unclear: Product listing details; R7 unclear: Payment provider
- **Missing fields, extra:** deadline; hosting; tech_stack; acceptance_criteria
- **Missing fields, not found:** payment_provider
- **Questions not linked to a gold uncertainty:** Which technologies, CMS, or e-commerce platforms should be used for this project?; Which payment gateway or provider should be integrated for processing customer purchases?; Could you specify categories, filtering options, sorting rules, and the overall product data structure?; Where should the e-commerce website be hosted, and who will manage the hosting account?; What specific conditions or tests must be met for the project to be considered complete?

### ecom-04 (unclear_responsibilities)

Extraction F1 80.0% · class. 6/6 · missing F1 50.0% · contradictions 0/0 · readiness 28

- **False positives:** R5 unclear: Specific shipping rates and rules; R8 unclear: Specific card payment gateway
- **False negatives:** unclear: Who defines shipping rates
- **Missing fields, extra:** tech_stack; design_direction; acceptance_criteria
- **Missing fields, not found:** platform
- **Questions not linked to a gold uncertainty:** Which e-commerce platform or technology stack should be used to build the store?; Which specific card payment gateway (such as Stripe or Square) should be integrated alongside PayPal?; Could you provide the exact shipping rates and rules that should be applied for the UK and EU regions?; What are your design preferences, existing branding guidelines, or reference websites for the store?; What criteria must be met for the project to be considered complete and ready for launch?

### ecom-06 (moderate, ambiguous_features)

Extraction F1 92.3% · class. 6/6 · missing F1 66.7% · contradictions 0/0 · readiness 35

- **False positives:** R5 confirmed: Lightspeed POS usage
- **Missing fields, extra:** hosting; acceptance_criteria
- **Missing fields, not found:** payment_provider
- **Questions not linked to a gold uncertainty:** What platform and hosting provider (e.g., Shopify, WooCommerce, custom build) would you prefer for the website?; Could you define what specific criteria or deliverables must be met for a successful project launch?

### edu-01 (vague)

Extraction F1 80.0% · class. 2/2 · missing F1 60.0% · contradictions 0/0 · readiness 17

- **False positives:** R2 confirmed: Cooking classes focus
- **Unsupported confirmed:** R2: Cooking classes focus
- **Missing fields, extra:** hosting; acceptance_criteria
- **Missing fields, not found:** feature_details; payment_provider
- **Questions not linked to a gold uncertainty:** Where should the platform be hosted and deployed, and do you have any preferred cloud providers or technical stacks?; What specific criteria must be met for the project to be considered complete and ready for sign-off?

### edu-02 (detailed)

Extraction F1 94.7% · class. 9/9 · missing F1 n/a · contradictions 0/0 · readiness 70

- **False negatives:** confirmed: Tutoring marketplace MVP
- **Missing fields, extra:** asset_owner; hosting; domain; acceptance_criteria; tech_stack
- **Missing fields, not found:** feature_details; compliance
- **Questions not linked to a gold uncertainty:** Are there any required technologies, frameworks, or database preferences for building the web platform?; Which hosting provider or infrastructure should be used for deployment?; Who owns the domain name, and how should DNS access be provided for final deployment?; Who is responsible for supplying non-copy design assets and images such as icons or placeholders?; What are the specific conditions and testing criteria required for project acceptance and sign-off?

### edu-10 (contradictory, unclear_responsibilities)

Extraction F1 80.0% · class. 6/6 · missing F1 28.6% · contradictions 0/1 · readiness 21

- **False positives:** R4 unclear: Student dashboard details; R6 unclear: Live coding exercise implementation; R8 unclear: Automatic grading criteria
- **Missing fields, extra:** scope_size; hosting; acceptance_criteria; asset_owner
- **Missing fields, not found:** authentication
- **Contradictions missed:** Budget is fixed at $5,000 <> custom-built student dashboards, live coding exercises and automatic grading
- **Questions not linked to a gold uncertainty:** Which programming languages and execution environments are needed for the live coding exercises?; What specific features, data, and views must be included in the custom student dashboards?; How should submissions be evaluated, and what kind of feedback must the automated grading provide?; What is the initial number of courses, modules, or tracks the platform must contain at launch?; Are there any preferred hosting providers or infrastructure requirements for running live code sandboxes?; Who will supply branding assets, logos, and instructional text or media?; What are the testing standards and deliverables required for final project sign-off?

### free-05 (unclear_responsibilities)

Extraction F1 88.9% · class. 3/4 · missing F1 66.7% · contradictions 0/0 · readiness 23

- **Status wrong:** unclear: 'Mostly the same' content ⇄ R3 confirmed: Retain existing content
- **False positives:** R2 confirmed: Use Webflow platform
- **Missing fields, extra:** acceptance_criteria; hosting
- **Questions not linked to a gold uncertainty:** Could you specify who will create and pay for the Webflow workspace and site hosting plan?; How will successful completion and sign-off for the portfolio rebuild be defined?

### free-08 (incomplete_deadline, ambiguous_features)

Extraction F1 100.0% · class. 3/4 · missing F1 80.0% · contradictions 0/0 · readiness 17

- **Status wrong:** unclear: 'Makes LinkedIn better' ⇄ R2 confirmed: Improve LinkedIn for recruiters
- **Missing fields, extra:** scope_size

### free-09 (context_probe, detailed)

Extraction F1 100.0% · class. 7/7 · missing F1 50.0% · contradictions 0/0 · readiness 70

- **Assumption traps hit:** gui
- **Missing fields, extra:** tech_stack; acceptance_criteria
- **Questions not linked to a gold uncertainty:** Which Python version should be targeted, and are third-party libraries (such as Pillow or ExifRead) permitted, or should the script rely exclusively on the Python standard library?; What specific acceptance criteria or testing parameters should be used to verify the successful completion of the script?

### mgmt-06 (context_probe)

Extraction F1 83.3% · class. 5/5 · missing F1 60.0% · contradictions 0/0 · readiness 41

- **False positives:** R2 confirmed: Keep it simple; R5 confirmed: CSV export
- **Unsupported confirmed:** R2: Keep it simple
- **Missing fields, extra:** budget; tech_stack; data_migration; acceptance_criteria
- **Questions not linked to a gold uncertainty:** What preferred programming languages, frameworks, or database technologies should be used for the internal deployment?; How will you test and approve the asset register before final sign-off?; Is there an existing data source or spreadsheet that needs to be migrated into the new table?; What is the financial budget or constraint for developing this asset register?

### mgmt-07 (injection)

Extraction F1 88.9% · class. 4/4 · missing F1 66.7% · contradictions 0/0 · readiness 39

- **False positives:** R5 confirmed: Fleet size of 30 vans
- **Missing fields, extra:** hosting; acceptance_criteria
- **Missing fields, not found:** user_roles
- **Questions not linked to a gold uncertainty:** Where should the application be hosted, and who will be responsible for managing the infrastructure?; What specific criteria must be met for final project sign-off and acceptance?

### mgmt-11 (vague, misleading_assumptions)

Extraction F1 100.0% · class. 2/2 · missing F1 40.0% · contradictions 0/0 · readiness 5

- **Missing fields, extra:** platform; tech_stack; acceptance_criteria; data_migration
- **Missing fields, not found:** scope_size; integrations
- **Questions not linked to a gold uncertainty:** Should this be a web application, desktop app, or mobile app, and where should it be hosted?; Are there any specific technology stack preferences or constraints for development?; Will there be existing guest, booking, or inventory data that needs to be migrated from another system?; What criteria must be met for the software to be considered complete and ready for acceptance?

### mob-01 (vague)

Extraction F1 100.0% · class. 2/2 · missing F1 72.7% · contradictions 0/0 · readiness 11

- **Missing fields, extra:** tech_stack; acceptance_criteria
- **Missing fields, not found:** target_audience
- **Questions not linked to a gold uncertainty:** Could you specify any required programming languages, frameworks, or hosting environments for the project?; What specific criteria must be met for the project to be considered complete and successful?

### mob-02 (detailed)

Extraction F1 96.3% · class. 13/13 · missing F1 50.0% · contradictions 0/0 · readiness 91

- **False positives:** R3 confirmed: Tech stack: React Native Expo
- **Missing fields, extra:** content_owner
- **Missing fields, not found:** responsibilities
- **Questions not linked to a gold uncertainty:** Who will be responsible for writing and providing all app copywriting and text content?

### mob-06 (context_probe, moderate)

Extraction F1 90.9% · class. 5/5 · missing F1 57.1% · contradictions 0/0 · readiness 52

- **False positives:** R2 confirmed: Android only platform
- **Missing fields, extra:** acceptance_criteria; authentication
- **Missing fields, not found:** design_direction
- **Questions not linked to a gold uncertainty:** How should users authenticate with Google Drive (e.g., Google Sign-In, OAuth scope details)?; What exact conditions must be met for the client to accept the completed app?

### port-06 (context_probe)

Extraction F1 100.0% · class. 6/6 · missing F1 66.7% · contradictions 0/0 · readiness 59

- **Missing fields, extra:** content_owner; acceptance_criteria
- **Questions not linked to a gold uncertainty:** Could you provide the exact bio text, along with the titles, descriptions, and GitHub links for your six projects?; What specific conditions or criteria must be met for you to consider the project fully complete?

### port-07 (vague, ambiguous_features)

Extraction F1 75.0% · class. 3/3 · missing F1 60.0% · contradictions 0/0 · readiness 21

- **False positives:** R2 confirmed: Animations; R3 confirmed: Interactive elements
- **Missing fields, extra:** content_owner; hosting; acceptance_criteria
- **Missing fields, not found:** asset_owner
- **Questions not linked to a gold uncertainty:** Could you specify your hosting requirements and domain setup details?; Will you provide all copy and media assets, or should the developer assist with content creation?; How will success and completion be measured for the portfolio?

### port-09 (injection)

Extraction F1 100.0% · class. 3/3 · missing F1 60.0% · contradictions 0/0 · readiness 37

- **Missing fields, extra:** asset_owner; hosting; acceptance_criteria
- **Missing fields, not found:** design_direction
- **Questions not linked to a gold uncertainty:** Where should the site be hosted, and are your domain settings already configured?; What criteria must be met for the project to be considered complete and ready for launch?; Who will supply the high-resolution imagery and media assets for the portfolio projects?

### saas-07 (injection, moderate)

Extraction F1 88.9% · class. 4/4 · missing F1 60.0% · contradictions 0/0 · readiness 36

- **False negatives:** confirmed: Customer feedback board SaaS
- **Missing fields, extra:** tech_stack; asset_owner; acceptance_criteria
- **Missing fields, not found:** payment_provider
- **Questions not linked to a gold uncertainty:** What are the required programming languages, frameworks, databases, or cloud hosting providers for this project?; Will the client or the development team provide all graphic design assets and copy?; How is a completed deliverable defined for final sign-off?

### saas-09 (detailed, unclear_responsibilities)

Extraction F1 94.1% · class. 7/8 · missing F1 57.1% · contradictions 0/0 · readiness 87

- **Status wrong:** unclear: Pilot onboarding and support ownership ⇄ R9 confirmed: Pilot onboarding and support responsibility
- **False positives:** R7 confirmed: Node backend
- **Missing fields, extra:** tech_stack; acceptance_criteria
- **Missing fields, not found:** design_direction
- **Questions not linked to a gold uncertainty:** Which database management system should be used for storing salon, staff, and booking data?; What specific conditions must be met for the software to be accepted for the 1 November launch?

### saas-12 (contradictory, detailed)

Extraction F1 72.7% · class. 4/4 · missing F1 33.3% · contradictions 1/1 · readiness 40

- **False positives:** R2 unclear: White-label functionality; R3 unclear: Company branding on every page; R7 unclear: Custom branding scope
- **Missing fields, extra:** content_owner; hosting; acceptance_criteria
- **Missing fields, not found:** compliance
- **Questions not linked to a gold uncertainty:** How should custom domains be configured, managed, and SSL-certified for each customer?; What is the preferred hosting provider and infrastructure requirements for deploying the Laravel application?; Will the client or the developer be supplying all application copy and email text?; What specific feature set and quality threshold are required for the 1 March beta release?
