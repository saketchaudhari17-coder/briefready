/**
 * DEVELOPMENT MODE ONLY.
 *
 * A stand-in "provider" that returns pre-written output for ONE fixed example
 * request. It exists so the app can be explored without an API key. The API
 * marks every response from it with mode: "sample" and a notice, and it
 * always analyses SAMPLE_REQUEST, never the user's own text.
 *
 * The canned output deliberately includes one fabricated quote (R10) so the
 * real validation layer can be seen downgrading it to "needs review".
 */

export const SAMPLE_REQUEST = `Hi! We run a small bakery called Crumb & Co and want a modern website for our business. Customers should be able to browse our cakes and order online for pickup. We also need a login system so regulars can save their favourite orders.

It should look professional and be really easy to use on phones. We'd like it done quickly, ideally within one week, because our grand reopening is on the 20th.

We also want a full custom admin dashboard with inventory tracking, staff accounts and sales reports. Maybe a blog later? We'll send photos of our products. Budget is around $800.`;

const z = (rationale = '') => ({ functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale });
const imp = (functional, dependency, rework, deliveryRisk, rationale) => ({ functional, dependency, rework, deliveryRisk, rationale });

const EXTRACTION = {
  projectTitle: 'Crumb & Co bakery website',
  summary:
    'Crumb & Co, a small bakery, wants a website where customers can browse cakes, order online for pickup and log in to save favourite orders. They also want a custom admin dashboard, have a target of about one week and a budget of around $800.',
  requirements: [
    { ref: 'r1', category: 'objective', status: 'confirmed', title: 'Business website for the bakery', detail: 'The client wants a website for their bakery business.', evidence: ['want a modern website for our business'], clarificationNeeded: '', impact: z() },
    { ref: 'r2', category: 'feature', status: 'confirmed', title: 'Product catalogue', detail: 'Customers can browse the bakery’s cakes.', evidence: ['browse our cakes'], clarificationNeeded: '', impact: z() },
    { ref: 'r3', category: 'feature', status: 'confirmed', title: 'Online ordering for pickup', detail: 'Customers can place orders online and collect them in store.', evidence: ['order online for pickup'], clarificationNeeded: '', impact: z() },
    { ref: 'r4', category: 'feature', status: 'confirmed', title: 'Customer accounts with saved favourites', detail: 'Regular customers can log in and save favourite orders.', evidence: ['login system so regulars can save their favourite orders'], clarificationNeeded: '', impact: z() },
    { ref: 'r5', category: 'feature', status: 'confirmed', title: 'Admin dashboard', detail: 'A custom admin dashboard with inventory tracking, staff accounts and sales reports.', evidence: ['full custom admin dashboard with inventory tracking, staff accounts and sales reports'], clarificationNeeded: '', impact: z() },
    { ref: 'r6', category: 'technical', status: 'confirmed', title: 'Mobile-friendly experience', detail: 'The site must work well on phones.', evidence: ['easy to use on phones'], clarificationNeeded: '', impact: z() },
    { ref: 'r7', category: 'timeline', status: 'confirmed', title: 'One-week delivery target', detail: 'The client would like delivery within one week.', evidence: ['ideally within one week'], clarificationNeeded: '', impact: z() },
    { ref: 'r8', category: 'budget', status: 'confirmed', title: 'Approximate budget of $800', detail: 'The stated budget is around $800.', evidence: ['Budget is around $800'], clarificationNeeded: '', impact: z() },
    { ref: 'r9', category: 'client_responsibility', status: 'confirmed', title: 'Client supplies product photos', detail: 'The client will send photos of their products.', evidence: ["We'll send photos of our products"], clarificationNeeded: '', impact: z() },
    // Fabricated evidence on purpose: this quote is NOT in the request. Validation must catch it.
    { ref: 'r10', category: 'feature', status: 'confirmed', title: 'Native mobile app', detail: 'Native apps for iOS and Android.', evidence: ['iOS and Android app'], clarificationNeeded: 'Confirm whether native mobile apps are expected at all.', impact: imp(1, 1, 2, 2, 'A native app would multiply the scope; the request only mentions phones.') },
    { ref: 'r11', category: 'design', status: 'unclear', title: 'Design direction', detail: '"Modern" and "professional" can be interpreted in many ways.', evidence: ['modern website', 'look professional'], clarificationNeeded: 'Which visual style, colours and reference sites represent "modern" and "professional" for the client?', impact: imp(1, 1, 2, 1, 'Design can be adjusted later, but a wrong direction causes visible rework.') },
    { ref: 'r12', category: 'feature', status: 'unclear', title: 'Login method', detail: 'The type of login (email/password, social login, magic link) is not specified.', evidence: ['login system'], clarificationNeeded: 'Which sign-in methods should customers use, and do staff use the same login?', impact: imp(2, 2, 2, 1, 'Account and admin features both depend on the authentication approach.') },
    { ref: 'r13', category: 'timeline', status: 'unclear', title: 'Exact launch date', detail: 'The reopening is "on the 20th" but no month is given, nor whether the site must be live before it.', evidence: ['grand reopening is on the 20th'], clarificationNeeded: 'Which month is the 20th, and must the site be live before the reopening?', impact: imp(0, 2, 1, 3, 'The hard date drives every scheduling decision.') },
    { ref: 'r14', category: 'feature', status: 'unclear', title: 'Blog', detail: 'A blog is suggested as a possible later addition, not requested.', evidence: ['Maybe a blog later?'], clarificationNeeded: 'Is a blog part of this project or a possible future phase?', impact: imp(1, 0, 1, 1, 'A later blog has little effect on the initial build.') },
    { ref: 'r15', category: 'dependency', status: 'missing', title: 'Payment method for online orders', detail: 'The request does not say whether orders are paid online or at pickup, or which payment provider to use.', evidence: [], clarificationNeeded: 'Should customers pay online when ordering? If so, which payment provider?', impact: imp(3, 3, 2, 2, 'Ordering, checkout and the admin sales reports all depend on how payment works.') },
    { ref: 'r16', category: 'content', status: 'missing', title: 'Written content', detail: 'No one is named as responsible for page text, menus or descriptions.', evidence: [], clarificationNeeded: 'Who will write the page text and product descriptions?', impact: imp(1, 2, 1, 2, 'Missing copy commonly delays launch.') },
    { ref: 'r17', category: 'page', status: 'missing', title: 'Number of pages', detail: 'The pages the site should contain are not listed.', evidence: [], clarificationNeeded: 'Which pages are required (e.g. home, menu, about, contact)?', impact: imp(2, 2, 2, 2, 'Page count determines effort, navigation and the estimate.') },
    { ref: 'r18', category: 'technical', status: 'missing', title: 'Hosting and domain', detail: 'No hosting provider or domain is mentioned.', evidence: [], clarificationNeeded: 'Does the client already have a domain and hosting, and who pays for them?', impact: imp(1, 1, 1, 2, 'Hosting choice affects deployment but is easy to settle.') },
    { ref: 'r19', category: 'acceptance', status: 'missing', title: 'Acceptance criteria', detail: 'The request does not say what "done" means.', evidence: [], clarificationNeeded: 'What must work for the client to sign off the project?', impact: imp(1, 1, 2, 2, 'Without sign-off criteria the end of the project is open to dispute.') },
  ],
  contradictions: [
    { ref: 'c1', statementA: 'ideally within one week', statementB: 'full custom admin dashboard with inventory tracking, staff accounts and sales reports', reason: 'A full custom admin system plus a customer-facing ordering site is unlikely to be achievable in one week.', clarificationNeeded: 'Which matters more: the one-week date or the full admin dashboard? Could the dashboard follow in a second phase?', impact: imp(3, 2, 2, 3, 'Scope and deadline cannot both hold; every plan depends on which gives way.') },
    { ref: 'c2', statementA: 'Budget is around $800', statementB: 'full custom admin dashboard', reason: 'A custom admin dashboard with inventory, staff and reporting typically exceeds a budget of around $800.', clarificationNeeded: 'Is the budget flexible, or should the scope be reduced to fit $800?', impact: imp(2, 2, 2, 3, 'Budget and scope must be aligned before an estimate can be given.') },
  ],
  dependencies: [
    { from: 'r3', to: 'r15', basis: 'inferred', evidence: [], explanation: 'Online ordering cannot be finalised until the payment approach is decided.' },
    { from: 'r5', to: 'r12', basis: 'inferred', evidence: [], explanation: 'Staff accounts in the admin dashboard depend on the chosen sign-in method.' },
    { from: 'r5', to: 'r3', basis: 'inferred', evidence: [], explanation: 'Sales reports need order data from online ordering.' },
  ],
  suspiciousInstructions: [],
};

// Decision field + why-it-matters for each unresolved item (confirmed items get "none").
const FIELD_INFO = {
  r10: ['platform', 'Native apps would multiply the build and cost compared with a mobile-friendly website.'],
  r11: ['design_direction', 'Design choices are visible to every customer and costly to redo late.'],
  r12: ['authentication', 'Customer accounts and staff access both depend on the sign-in method.'],
  r13: ['deadline', 'The reopening date is the hard constraint for the whole schedule.'],
  r14: ['feature_details', 'Including a blog now would add pages and content work.'],
  r15: ['payment_provider', 'Checkout, order handling and sales reports all depend on how customers pay.'],
  r16: ['content_owner', 'Pages cannot be finished without their text.'],
  r17: ['scope_size', 'The number of pages drives effort and the estimate.'],
  r18: ['hosting', 'Deployment cannot happen without hosting and a domain.'],
  r19: ['acceptance_criteria', 'Without sign-off criteria, the end of the project is open to dispute.'],
};
for (const r of EXTRACTION.requirements) {
  const [field, why] = FIELD_INFO[r.ref] ?? ['none', ''];
  r.field = field;
  r.whyItMatters = why;
}

const COMMUNICATION = {
  overview:
    'Crumb & Co, a small bakery, wants a business website where customers can browse cakes, order online for pickup and log in to save favourite orders. The client also wants a custom admin dashboard with inventory tracking, staff accounts and sales reports, a mobile-friendly experience, delivery within about one week and a budget of around $800. The client will supply product photos.',
  questions: [
    { question: 'You mentioned launching within one week and a full custom admin dashboard (inventory, staff accounts, sales reports). Which takes priority: the one-week date, or the complete dashboard? Could the dashboard be delivered in a second phase?', group: 'critical', relatedIds: ['C1'] },
    { question: 'Is the ~$800 budget fixed? If so, which features matter most so we can fit the scope to it?', group: 'critical', relatedIds: ['C2'] },
    { question: 'Should customers pay online when they place an order, or pay at pickup? If online, do you already use a payment provider (e.g. Stripe, Square, PayPal)?', group: 'critical', relatedIds: ['R15'] },
    { question: 'Which pages do you need (for example: Home, Menu, About, Contact, Order)?', group: 'functional', relatedIds: ['R17'] },
    { question: 'How should customers sign in: email and password, Google sign-in, or a one-time email link? Will staff use the same login to reach the admin dashboard?', group: 'functional', relatedIds: ['R12'] },
    { question: 'Is the blog part of this project, or something to consider after launch?', group: 'functional', relatedIds: ['R14'] },
    { question: 'Could you share 2-3 websites whose look you like, and any brand colours, logo or fonts we should use?', group: 'design_content', relatedIds: ['R11'] },
    { question: 'Who will write the text for the site (about us, product descriptions, opening hours)?', group: 'design_content', relatedIds: ['R16'] },
    { question: 'Which month is the grand reopening on the 20th, and does the website need to be live before it?', group: 'timeline_responsibilities', relatedIds: ['R13'] },
    { question: 'Do you already own a domain name and hosting, and who will pay for them?', group: 'timeline_responsibilities', relatedIds: ['R18'] },
    { question: 'What needs to be working for you to consider the project complete and sign it off?', group: 'timeline_responsibilities', relatedIds: ['R19'] },
  ],
  assumptions: [
    { text: 'For the first version, customers pay at pickup; online payment is a later phase.', reason: 'No payment method was specified.', relatedIds: ['R15'] },
    { text: 'The client provides all written page content.', reason: 'No content owner was named.', relatedIds: ['R16'] },
    { text: 'The site is a responsive website, not a native mobile app.', reason: 'Only phone usability was mentioned.', relatedIds: ['R10'] },
  ],
};

export function createSampleProvider() {
  let call = 0;
  return {
    name: 'sample',
    model: 'development-sample',
    async generateJson() {
      const payload = call++ === 0 ? EXTRACTION : COMMUNICATION;
      return { text: JSON.stringify(payload), usage: { inputTokens: 0, outputTokens: 0 } };
    },
  };
}
