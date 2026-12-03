# Review sheet: test split (30 items)

For each item, check that:
1. Every **Confirmed** item is really stated by the client, and the quote supports it.
2. Every **Unclear** item really is open to different readings.
3. **Missing** lists decisions this request needs, and no decision the request already answers.
4. **Contradictions** really conflict.
5. **Traps** are things the client never stated.

Tick OK, or write the change next to "Change:". Edits go in `source/*.jsonl` (search the id).

---

## 1. `ai-05` · ai · misleading_assumptions

> AI that writes product descriptions for our 5,000 products. Since AI is always accurate, we can publish them directly without anyone checking.

**Confirmed**
- AI product description writer (objective): "AI that writes product descriptions"
- 5,000 products (page): "for our 5,000 products"

**Unclear**
- Publishing without review (constraint): "Since AI is always accurate, we can publish them directly without anyone checking". Clarify: AI output can be wrong; who reviews before publishing?

**Missing**
- `integrations`: Source data and store platform unknown.
- `design_direction`: Tone of voice not defined.
- `budget`: No budget.
- `deadline`: No date.

**Traps (must not be confirmed):** no review, always accurate, seo

- [ ] OK
- Change:

---

## 2. `ai-09` · ai · context_probe

> A simple sentiment checker: paste a customer review, get positive, neutral or negative. Use any hosted model API. One web page, no accounts, no storage. Internal tool for 5 people.

**Confirmed**
- Sentiment checker (objective): "A simple sentiment checker"
- Paste review, get positive/neutral/negative (feature): "paste a customer review, get positive, neutral or negative"
- Any hosted model API (technical): "Use any hosted model API"
- One page, no accounts, no storage (exclusion): "One web page, no accounts, no storage"
- Internal tool for 5 people (constraint): "Internal tool for 5 people"

**Missing**
- `hosting`: Not stated.
- `deadline`: No date.

**Traps (must not be confirmed):** batch upload, dashboard, login

- [ ] OK
- Change:

---

## 3. `ai-11` · ai · vague, unclear_responsibilities

> We want our own ChatGPT for the company. IT may or may not be involved.

**Confirmed**
- AI assistant for the company (objective): "for the company"

**Unclear**
- 'Our own ChatGPT' (feature): "our own ChatGPT". Clarify: General chat, or answering from company data? Built or bought?
- IT involvement (client_responsibility): "IT may or may not be involved". Clarify: Will IT own deployment and security review?

**Missing**
- `authentication`: Employee access control unknown.
- `compliance`: Company data in prompts needs policy.
- `scope_size`: Number of users unknown.
- `budget`: No budget.
- `deadline`: No date.

**Traps (must not be confirmed):** custom model, fine-tuned, document upload

- [ ] OK
- Change:

---

## 4. `biz-03` · business · contradictory

> Plumbing company site. Just one page, nothing big. Needs: services list, online booking with calendar, customer accounts, an invoice payment portal, a blog, and a careers section where people can apply.

**Confirmed**
- Plumbing company website (objective): "Plumbing company site"
- Services list (feature): "services list"
- Online booking with calendar (feature): "online booking with calendar"
- Customer accounts (feature): "customer accounts"
- Invoice payment portal (feature): "an invoice payment portal"
- Blog (feature): "a blog"
- Careers section with applications (feature): "a careers section where people can apply"

**Unclear**
- Size of site (page): "Just one page, nothing big". Clarify: Is a single page a hard requirement given the feature list?

**Missing**
- `payment_provider`: Invoice payments need a provider.
- `deadline`: No date.
- `budget`: No budget.
- `integrations`: Booking may need to sync with an existing calendar or job system.

**Contradictions**
- "Just one page, nothing big" vs "customer accounts, an invoice payment portal, a blog, and a careers section": The feature list requires multiple pages and back-end systems.

**Traps (must not be confirmed):** mobile app

- [ ] OK
- Change:

---

## 5. `biz-05` · business · misleading_assumptions

> Since every law firm has a client portal now, I assume ours needs one too. Mostly we just want a clean site with our 3 practice areas and a contact form. My nephew said we need an app as well, not sure.

**Confirmed**
- Law firm website (objective): "our 3 practice areas"
- 3 practice areas (page): "our 3 practice areas"
- Contact form (feature): "a contact form"

**Unclear**
- Client portal (feature): "I assume ours needs one too". Clarify: Is a client portal actually required, and for what?
- Mobile app (feature): "we need an app as well, not sure". Clarify: Is an app needed at all?
- 'Clean' design (design): "a clean site". Clarify: Any examples of sites you like?

**Missing**
- `content_owner`: Practice area text is not assigned.
- `deadline`: No date.
- `budget`: No budget.

**Traps (must not be confirmed):** client portal, mobile app

- [ ] OK
- Change:

---

## 6. `biz-11` · business · detailed, unclear_responsibilities

> Scope for the architecture studio site:
> - 12 project case studies with galleries
> - Studio page, Contact page
> - Built with Next.js and a headless CMS (Sanity)
> - Hosting on Vercel
> - Launch by 1 September
> - Budget $9,000
> Content: TBD between us.

**Confirmed**
- 12 case studies with galleries (page): "12 project case studies with galleries"
- Studio and Contact pages (page): "Studio page, Contact page"
- Next.js with Sanity CMS (technical): "Built with Next.js and a headless CMS (Sanity)"
- Hosting on Vercel (technical): "Hosting on Vercel"
- Launch by 1 September (timeline): "Launch by 1 September"
- Budget $9,000 (budget): "Budget $9,000"

**Unclear**
- Content ownership (content): "Content: TBD between us". Clarify: Who writes copy and supplies images for the 12 case studies?

**Missing**
- `design_direction`: No design source (designer, Figma, references).
- `acceptance_criteria`: No sign-off criteria.

**Traps (must not be confirmed):** blog, e-commerce

- [ ] OK
- Change:

---

## 7. `book-03` · booking · contradictory

> Restaurant table reservations. Guests must pay a €20 deposit to confirm any booking. We don't want to handle any online payments at all. Around 40 tables.

**Confirmed**
- Restaurant table reservations (objective): "Restaurant table reservations"
- Around 40 tables (page): "Around 40 tables"

**Missing**
- `feature_details`: Party sizes, time slots and confirmations not defined.
- `budget`: No budget.
- `deadline`: No date.

**Contradictions**
- "Guests must pay a €20 deposit to confirm any booking" vs "We don't want to handle any online payments at all": A deposit to confirm an online booking requires online payment.

**Traps (must not be confirmed):** stripe, waitlist

- [ ] OK
- Change:

---

## 8. `book-06` · booking · misleading_assumptions

> Tour booking site for my walking tours. I assume we can just copy the booking system from a competitor's site. We run 3 tours daily, max 15 people each.

**Confirmed**
- Walking tour booking site (objective): "Tour booking site for my walking tours"
- 3 tours daily, max 15 people (feature): "We run 3 tours daily, max 15 people each"

**Unclear**
- Copying competitor's system (constraint): "I assume we can just copy the booking system from a competitor's site". Clarify: Copying another site is not possible legally; which features from it matter?

**Missing**
- `payment_provider`: Online payment not stated.
- `languages`: Tourists may need several languages.
- `budget`: No budget.
- `deadline`: No date.

**Traps (must not be confirmed):** competitor system, tripadvisor

- [ ] OK
- Change:

---

## 9. `book-11` · booking · unclear_responsibilities, vague

> Booking system for our sports club's courts. The committee will sort out the rules later. Someone from the club might help with testing.

**Confirmed**
- Court booking for sports club (objective): "Booking system for our sports club's courts"

**Unclear**
- Booking rules undecided (feature): "The committee will sort out the rules later". Clarify: Rules (limits, member priority, fees) are needed before build.
- Testing help (client_responsibility): "Someone from the club might help with testing". Clarify: Who will test, and when?

**Missing**
- `scope_size`: Number of courts and members unknown.
- `authentication`: Member login not stated.
- `budget`: No budget.
- `deadline`: No date.

**Traps (must not be confirmed):** payments, floodlights, mobile app

- [ ] OK
- Change:

---

## 10. `ecom-05` · ecommerce · misleading_assumptions

> Our competitor's site has everything, so obviously we need the same. We sell organic coffee beans. Main thing: subscriptions so people get beans every month. And of course it should work like Amazon.

**Confirmed**
- Sell organic coffee beans (objective): "We sell organic coffee beans"
- Monthly subscriptions (feature): "subscriptions so people get beans every month"

**Unclear**
- Parity with competitor (feature): "we need the same". Clarify: Which competitor features are actually required?
- 'Like Amazon' expectation (feature): "it should work like Amazon". Clarify: Which Amazon behaviours matter (one-click, reviews, recommendations)?

**Missing**
- `payment_provider`: Recurring billing needs a provider that supports subscriptions.
- `deadline`: No launch date.
- `budget`: No budget.
- `scope_size`: Number of products unknown.

**Traps (must not be confirmed):** one-click, recommendation, product reviews, marketplace

- [ ] OK
- Change:

---

## 11. `ecom-10` · ecommerce · vague, ambiguous_features

> I want an online marketplace like Etsy but better, where sellers can sign up and buyers can buy stuff. Should be secure and scalable.

**Confirmed**
- Online marketplace (objective): "online marketplace"
- Seller sign-up (feature): "sellers can sign up"
- Buyers can purchase (feature): "buyers can buy stuff"

**Unclear**
- 'Like Etsy but better' (feature): "like Etsy but better". Clarify: Which Etsy features are in scope and what does 'better' mean?
- Security and scalability (technical): "secure and scalable". Clarify: Expected traffic and any compliance needs?

**Missing**
- `payment_provider`: Marketplaces need split payments/payouts.
- `budget`: Marketplace scope is large; budget decides MVP size.
- `deadline`: No date.
- `user_roles`: Admin/moderation roles are not described.
- `feature_details`: Commission, listings, reviews and disputes are undefined.

**Traps (must not be confirmed):** mobile app, reviews, messaging

- [ ] OK
- Change:

---

## 12. `ecom-11` · ecommerce · detailed, contradictory

> Specs for our wine shop:
> 1. Age verification popup (must be 18+).
> 2. Delivery only within Ontario.
> 3. Ship anywhere in Canada.
> 4. Product pages with tasting notes we provide.
> 5. Checkout through Square.
> 6. Launch 15 March.

**Confirmed**
- Age verification 18+ (feature): "Age verification popup (must be 18+)"
- Product pages with tasting notes (page): "Product pages with tasting notes we provide"
- Client provides tasting notes (client_responsibility): "tasting notes we provide"
- Square checkout (technical): "Checkout through Square"
- Launch 15 March (timeline): "Launch 15 March"

**Unclear**
- Delivery area (constraint): "Delivery only within Ontario" · "Ship anywhere in Canada". Clarify: Is delivery limited to Ontario or Canada-wide?

**Missing**
- `compliance`: Alcohol sales across provinces have legal restrictions.
- `budget`: No budget.
- `design_direction`: No design direction.

**Contradictions**
- "Delivery only within Ontario" vs "Ship anywhere in Canada": Two incompatible delivery areas.

**Traps (must not be confirmed):** international shipping

- [ ] OK
- Change:

---

## 13. `edu-03` · education · contradictory

> Quiz app for my classroom. Students should be able to take quizzes without logging in. Every quiz result must be saved to each student's personal account so I can track progress.

**Confirmed**
- Classroom quiz app (objective): "Quiz app for my classroom"

**Missing**
- `platform`: Device used by students not stated.
- `feature_details`: Question types not defined.
- `compliance`: Student data privacy.

**Contradictions**
- "Students should be able to take quizzes without logging in" vs "Every quiz result must be saved to each student's personal account": Results cannot be tied to personal accounts without some identification.

**Traps (must not be confirmed):** leaderboard, timer

- [ ] OK
- Change:

---

## 14. `edu-04` · education · incomplete_deadline, moderate

> Website for our language school: course list with levels and schedules, teacher bios, placement test (20 multiple-choice questions, shows suggested level at the end), and an enquiry form. In English and Spanish. Needed before enrolment opens.

**Confirmed**
- Language school website (objective): "Website for our language school"
- Course list with levels and schedules (page): "course list with levels and schedules"
- Teacher bios (page): "teacher bios"
- Placement test with suggested level (feature): "placement test (20 multiple-choice questions, shows suggested level at the end)"
- Enquiry form (feature): "an enquiry form"
- English and Spanish (constraint): "In English and Spanish"

**Unclear**
- 'Before enrolment opens' (timeline): "Needed before enrolment opens". Clarify: What date does enrolment open?

**Missing**
- `content_owner`: Who writes questions and translations is unknown.
- `budget`: No budget.
- `hosting`: Not stated.

**Traps (must not be confirmed):** online payment, student portal

- [ ] OK
- Change:

---

## 15. `edu-06` · education · unclear_responsibilities, ambiguous_features

> Parent portal for our kindergarten. Parents see daily updates and photos and can message teachers. Photos will be uploaded by teachers or maybe the office. Make the messaging smart.

**Confirmed**
- Kindergarten parent portal (objective): "Parent portal for our kindergarten"
- Daily updates and photos for parents (feature): "Parents see daily updates and photos"
- Messaging teachers (feature): "can message teachers"

**Unclear**
- Who uploads photos (client_responsibility): "Photos will be uploaded by teachers or maybe the office". Clarify: Teachers, office, or both?
- 'Smart' messaging (feature): "Make the messaging smart". Clarify: What should 'smart' do: translation, templates, read receipts?

**Missing**
- `compliance`: Photos of children require consent handling.
- `platform`: App or website not stated.
- `budget`: No budget.
- `deadline`: No date.

**Traps (must not be confirmed):** ai, chatbot, payments

- [ ] OK
- Change:

---

## 16. `free-01` · freelance · vague

> hey can u do a quick landing page for my new thing? need it cheap

**Confirmed**
- Landing page (deliverable): "landing page"

**Unclear**
- 'My new thing' (objective): "my new thing". Clarify: What product or service is it?
- 'Cheap' (budget): "need it cheap". Clarify: What is the budget figure?
- 'Quick' (timeline): "quick". Clarify: What date?

**Missing**
- `content_owner`: Copy and images ownership unknown.
- `hosting`: Not stated.
- `domain`: Not stated.

**Traps (must not be confirmed):** signup form, newsletter, payments

- [ ] OK
- Change:

---

## 17. `free-10` · freelance · contradictory, incomplete_deadline

> Newsletter signup integration with Mailchimp on my Squarespace site. Don't touch my site's code at all. Add a custom-coded popup with animation. Sometime this month.

**Confirmed**
- Mailchimp newsletter signup (feature): "Newsletter signup integration with Mailchimp"
- Squarespace site (technical): "on my Squarespace site"

**Unclear**
- 'Sometime this month' (timeline): "Sometime this month". Clarify: Exact date?

**Missing**
- `budget`: No budget.
- `design_direction`: Popup design not provided.

**Contradictions**
- "Don't touch my site's code at all" vs "Add a custom-coded popup with animation": A custom-coded popup requires adding code to the site.

**Traps (must not be confirmed):** welcome email, discount

- [ ] OK
- Change:

---

## 18. `free-12` · freelance · moderate, misleading_assumptions

> Set up Google Analytics 4 and a cookie banner on my site. I'm in Germany but I assume a cookie banner isn't really needed if the site is small. Site is on WordPress.

**Confirmed**
- Set up Google Analytics 4 (feature): "Set up Google Analytics 4"
- Cookie banner (feature): "a cookie banner"
- WordPress site (technical): "Site is on WordPress"

**Unclear**
- Banner necessity assumption (constraint): "I assume a cookie banner isn't really needed if the site is small". Clarify: German/EU law requires consent before analytics regardless of size.

**Missing**
- `budget`: No budget.
- `deadline`: No date.

**Traps (must not be confirmed):** not needed, tag manager, ads

- [ ] OK
- Change:

---

## 19. `mgmt-09` · management · incomplete_deadline, detailed

> Library management for a small private school (8,000 books). Barcode scanning with USB scanners, borrow/return, overdue emails to parents, student borrowing history. Hosting on a Raspberry Pi in the library. Should be ready for the start of the school year.

**Confirmed**
- School library management (objective): "Library management for a small private school (8,000 books)"
- USB barcode scanning (feature): "Barcode scanning with USB scanners"
- Borrow and return (feature): "borrow/return"
- Overdue emails to parents (feature): "overdue emails to parents"
- Student borrowing history (feature): "student borrowing history"
- Hosted on a Raspberry Pi (technical): "Hosting on a Raspberry Pi in the library"

**Unclear**
- 'Start of the school year' (timeline): "ready for the start of the school year". Clarify: What date does the school year start?

**Missing**
- `data_migration`: Existing catalogue of 8,000 books needs importing.
- `compliance`: Student and parent data privacy.
- `maintenance`: Backups and upkeep of the Raspberry Pi are not assigned.
- `budget`: No budget.

**Traps (must not be confirmed):** mobile app, ebooks

- [ ] OK
- Change:

---

## 20. `mgmt-10` · management · unclear_responsibilities

> Replace our old Access database for membership records (about 3,000 members) with a web system. Data migration: someone will need to clean the data first. Training for the volunteers would be good too.

**Confirmed**
- Replace Access database with web system (objective): "Replace our old Access database for membership records"
- About 3,000 members (page): "about 3,000 members"

**Unclear**
- Data cleaning ownership (other): "someone will need to clean the data first". Clarify: Who cleans the data before migration?
- Volunteer training (other): "Training for the volunteers would be good too". Clarify: Is training in scope, and in what form?

**Missing**
- `feature_details`: Required membership functions (renewals, payments, reports) are not listed.
- `compliance`: Member personal data needs GDPR-style handling.
- `budget`: No budget.
- `deadline`: No date.

**Traps (must not be confirmed):** payment, renewal reminder

- [ ] OK
- Change:

---

## 21. `mgmt-12` · management · contradictory, moderate

> Volunteer scheduling app for our food bank. Volunteers sign up for shifts themselves. Coordinators must approve every shift before a volunteer can sign up. We have about 150 volunteers and 20 shifts a week.

**Confirmed**
- Volunteer scheduling for food bank (objective): "Volunteer scheduling app for our food bank"
- 150 volunteers, 20 shifts a week (page): "about 150 volunteers and 20 shifts a week"

**Missing**
- `platform`: Web or mobile not stated.
- `feature_details`: Reminders and cancellations not described.
- `budget`: No budget.
- `deadline`: No date.

**Contradictions**
- "Volunteers sign up for shifts themselves" vs "Coordinators must approve every shift before a volunteer can sign up": Self sign-up versus pre-approval are different workflows.

**Traps (must not be confirmed):** payment

- [ ] OK
- Change:

---

## 22. `mob-04` · mobile · unclear_responsibilities, moderate

> Hi, we're a fitness studio. Members should book classes in an app and see their remaining credits. We'll need it on the App Store obviously. Not sure who sets up the Apple developer account or who pays for it. Our booking data is in Glofox.

**Confirmed**
- Fitness studio member app (objective): "Members should book classes in an app"
- Book classes (feature): "book classes in an app"
- View remaining credits (feature): "see their remaining credits"
- Available on the App Store (technical): "We'll need it on the App Store"
- Booking data in Glofox (technical): "Our booking data is in Glofox"

**Unclear**
- Apple developer account ownership and cost (client_responsibility): "Not sure who sets up the Apple developer account or who pays for it". Clarify: The account should normally be in the business's name; who will create and pay for it?

**Missing**
- `platform`: Android availability is not stated.
- `integrations`: Whether Glofox offers an API for bookings is unknown.
- `deadline`: No date.
- `budget`: No budget.

**Traps (must not be confirmed):** payment, android

- [ ] OK
- Change:

---

## 23. `mob-08` · mobile · ambiguous_features

> Our church wants an app with sermons, events, giving, and community features. Members should feel connected.

**Confirmed**
- Church app (objective): "Our church wants an app"
- Sermons (feature): "sermons"
- Events (feature): "events"
- Giving (feature): "giving"

**Unclear**
- 'Community features' (feature): "community features". Clarify: Groups, chat, prayer requests, member directory?
- 'Feel connected' (objective): "Members should feel connected". Clarify: Which behaviours indicate success?

**Missing**
- `feature_details`: Sermon format (audio, video, text) not defined.
- `payment_provider`: Giving needs a payment/donation provider.
- `platform`: iOS/Android not stated.
- `budget`: No budget.
- `content_owner`: Who publishes sermons and events is unclear.

**Traps (must not be confirmed):** live stream, chat

- [ ] OK
- Change:

---

## 24. `mob-11` · mobile · contradictory

> We want our employee app to be completely anonymous so staff can give honest feedback. Managers must be able to see who submitted each piece of feedback so they can follow up.

**Confirmed**
- Employee feedback app (objective): "employee app" · "so staff can give honest feedback"

**Missing**
- `platform`: Platforms not stated.
- `authentication`: How employees access the app is not defined.
- `budget`: No budget.
- `deadline`: No date.

**Contradictions**
- "completely anonymous" vs "Managers must be able to see who submitted each piece of feedback": Feedback cannot be both anonymous and attributable.

- [ ] OK
- Change:

---

## 25. `port-03` · portfolio · contradictory

> Illustrator portfolio. I don't want to deal with any CMS or logins, I'll never touch the backend. But I need to upload new drawings every week myself.

**Confirmed**
- Illustrator portfolio (objective): "Illustrator portfolio"
- No CMS or logins for the client (constraint): "I don't want to deal with any CMS or logins"
- Weekly self-uploads (feature): "I need to upload new drawings every week myself"

**Missing**
- `scope_size`: Number of pages/galleries unknown.
- `deadline`: No date.
- `budget`: No budget.

**Contradictions**
- "I don't want to deal with any CMS or logins, I'll never touch the backend" vs "I need to upload new drawings every week myself": Self-uploading requires some kind of admin interface or login.

**Traps (must not be confirmed):** shop, print sales

- [ ] OK
- Change:

---

## 26. `port-08` · portfolio · incomplete_deadline, moderate

> Writer portfolio with 20 published articles (links + summaries), a books page for my 2 novels with buy links, and a newsletter signup via Substack. Would love it before my book tour starts in spring.

**Confirmed**
- Writer portfolio (objective): "Writer portfolio"
- 20 published articles with links and summaries (page): "20 published articles (links + summaries)"
- Books page with buy links (page): "a books page for my 2 novels with buy links"
- Substack newsletter signup (feature): "a newsletter signup via Substack"

**Unclear**
- 'Before my book tour starts in spring' (timeline): "before my book tour starts in spring". Clarify: What date does the tour start?

**Missing**
- `content_owner`: Article summaries need a writer.
- `budget`: No budget.
- `design_direction`: No design direction.

**Traps (must not be confirmed):** e-commerce, blog

- [ ] OK
- Change:

---

## 27. `port-10` · portfolio · detailed, contradictory

> Freelance copywriter portfolio. 4 pages: Home, Work, Services, Contact. Use Squarespace, I already pay for it. Pricing table on Services with my 3 packages. Must not show prices publicly. Launch next Monday.

**Confirmed**
- Copywriter portfolio (objective): "Freelance copywriter portfolio"
- 4 pages (page): "4 pages: Home, Work, Services, Contact"
- Squarespace (technical): "Use Squarespace, I already pay for it"
- Launch next Monday (timeline): "Launch next Monday"

**Unclear**
- Pricing visibility (feature): "Pricing table on Services with my 3 packages" · "Must not show prices publicly". Clarify: Should the packages appear without prices?

**Missing**
- `content_owner`: Work samples and copy not assigned.

**Contradictions**
- "Pricing table on Services with my 3 packages" vs "Must not show prices publicly": A pricing table normally shows prices publicly.

**Traps (must not be confirmed):** custom code

- [ ] OK
- Change:

---

## 28. `saas-03` · saas · contradictory

> Our analytics dashboard SaaS must show real-time data updated every second. To keep costs low, we only want to run a nightly batch job and no always-on servers.

**Confirmed**
- Analytics dashboard SaaS (objective): "analytics dashboard SaaS"

**Missing**
- `feature_details`: Metrics and charts are not defined.
- `integrations`: Data sources are not named.
- `budget`: No budget figure.
- `deadline`: No date.

**Contradictions**
- "must show real-time data updated every second" vs "only want to run a nightly batch job and no always-on servers": Per-second updates require continuous processing, not a nightly batch.

**Traps (must not be confirmed):** websocket

- [ ] OK
- Change:

---

## 29. `saas-06` · saas · context_probe

> Multi-tenant invoicing SaaS. Use a simple architecture: one Postgres database with a tenant_id column, a single Node.js API, no microservices. The UI should be modern.

**Confirmed**
- Multi-tenant invoicing SaaS (objective): "Multi-tenant invoicing SaaS"
- Single Postgres with tenant_id, single Node API, no microservices (technical): "one Postgres database with a tenant_id column, a single Node.js API, no microservices"

**Unclear**
- 'Modern' UI (design): "The UI should be modern". Clarify: Any reference products for the UI style?

**Missing**
- `feature_details`: Invoicing features (taxes, currencies, PDFs, reminders) are undefined.
- `payment_provider`: Whether invoices can be paid online is unknown.
- `budget`: No budget.
- `deadline`: No date.

**Traps (must not be confirmed):** microservices, kubernetes

- [ ] OK
- Change:

---

## 30. `saas-10` · saas · vague, ambiguous_features

> Build something like Notion but for lawyers. Needs to be secure, smart, and collaborative.

**Confirmed**
- Workspace product for lawyers (objective): "for lawyers"

**Unclear**
- 'Like Notion' (feature): "like Notion". Clarify: Which Notion capabilities are in scope?
- Security expectations (technical): "secure". Clarify: Any confidentiality or compliance requirements?
- 'Smart' features (feature): "smart". Clarify: What should 'smart' do?
- Collaboration (feature): "collaborative". Clarify: Real-time co-editing, comments, sharing with clients?

**Missing**
- `feature_details`: No concrete feature list.
- `compliance`: Legal data has confidentiality rules.
- `budget`: A Notion-like product is a large build.
- `deadline`: No date.

**Traps (must not be confirmed):** ai, real-time

- [ ] OK
- Change:
