// Builds tools/council/data/council.json: the 100 council seats (5 panels x 20) and the 10 judges.
// The council is simulated: each panel is one AI review agent that speaks for its 20 seats, and each judge is a
// scripted test persona whose 10 requests run against the real engine (tools/judges/run.mjs).
// Names are fictional. Usage: node tools/council/roster.cjs
const fs = require('node:fs');
const path = require('node:path');

const FIRST = ['Aarav', 'Meera', 'Kofi', 'Lena', 'Hiro', 'Sofia', 'Ravi', 'Amara', 'Jonas', 'Priya', 'Mateo', 'Nadia', 'Tariq', 'Elif', 'Wei', 'Ines', 'Arjun', 'Zara', 'Felix', 'Ananya',
  'Omar', 'Chloe', 'Dev', 'Yara', 'Lukas', 'Ishita', 'Kwame', 'Mina', 'Rohan', 'Clara', 'Sami', 'Leila', 'Vikram', 'Noor', 'Emil', 'Tara', 'Kenji', 'Asha', 'Diego', 'Freya'];
const LAST = ['Rao', 'Okafor', 'Lindqvist', 'Tanaka', 'Moreau', 'Iyer', 'Haddad', 'Novak', 'Mensah', 'Kapoor', 'Silva', 'Brandt', 'Chen', 'Duarte', 'Nair', 'Kowalski', 'Adeyemi', 'Sato', 'Varga', 'Joshi',
  'Ferreira', 'Holm', 'Qureshi', 'Petrov', 'Banerjee', 'Osei', 'Larsen', 'Mehta', 'Costa', 'Weber'];

const PANELS = [
  {
    id: 'design', name: 'Design', focus: 'Looks right on first visit, stays clear while working',
    seats: ['Art director (chair)', 'Visual designer', 'Typographer', 'Design-systems lead', 'Motion designer', 'Brand designer', 'Colour and contrast specialist',
      'Landing-page designer', 'Information architect', '3D and illustration artist', 'Dark-UI specialist', 'Mobile UI designer', 'Layout and grid specialist', 'Iconographer',
      'Data-visualisation designer', 'Accessibility designer', 'Design critic', 'Interaction designer', 'Front-end designer (CSS)', 'Print and export designer'],
  },
  {
    id: 'functionality', name: 'Functionality', focus: 'Every control works, end to end, on every path',
    seats: ['QA lead (chair)', 'React engineer', 'Node and Express engineer', 'API contract reviewer', 'Reliability engineer', 'Performance engineer', 'Security engineer',
      'Firebase auth specialist', 'Browser-compatibility tester', 'Storage and state engineer', 'Error-handling reviewer', 'Test-automation engineer', 'Vercel deployment engineer',
      'LLM integration engineer', 'Offline and resilience engineer', 'Privacy engineer', 'Input-validation specialist', 'Export and clipboard specialist', 'Internationalisation engineer', 'Code reviewer'],
  },
  {
    id: 'accuracy', name: 'Accuracy vs the brief', focus: 'Does exactly what the problem statement asks, never invents facts',
    seats: ['Requirements engineer (chair)', 'Business analyst', 'NLP researcher', 'LLM evaluation scientist', 'Hallucination researcher', 'Freelance web developer', 'Agency project manager',
      'Contracts and SOW specialist', 'Procurement analyst', 'Linguist (vague language)', 'Hinglish and code-mixing researcher', 'Product manager', 'Hackathon judge', 'Technical writer',
      'Acceptance-criteria tester', 'Data annotator', 'Prompt engineer', 'Statistician', 'Client-services lead', 'Scope-creep coach'],
  },
  {
    id: 'usability', name: 'User-friendliness', focus: 'A first-time user finishes the job without help',
    seats: ['UX researcher (chair)', 'Usability tester', 'Accessibility auditor (WCAG 2.2)', 'Screen-reader user', 'Keyboard-only user', 'Cognitive-load specialist', 'Onboarding designer',
      'Plain-language content designer', 'Mobile-first UX designer', 'Non-native English user', 'First-time freelancer', 'Small-business owner', 'Senior user', 'Time-pressed agency PM',
      'Customer-support lead', 'Funnel analyst', 'Error-message writer', 'Navigation specialist', 'Form-design specialist', 'Service designer'],
  },
  {
    id: 'edge', name: 'Where we do better', focus: 'What we already do better, and what unique thing to add',
    seats: ['Product strategist (chair)', 'Competitive analyst', 'Innovation lead', 'Startup founder', 'Early-stage investor', 'Hackathon veteran', 'Growth marketer',
      'Freelancer community lead', 'Creator-economy expert', 'Post-production lead', 'Brand strategist', 'AI product manager', 'Pricing strategist', 'Developer advocate',
      'Trust and safety lead', 'Evaluation scientist', 'Solutions architect', 'Design-thinking facilitator', 'Customer-success lead', 'Roadmap planner'],
  },
];

const JUDGES = [
  { id: 'J1', name: 'Web freelancer', persona: 'Freelance web developer who gets short, vague website requests on WhatsApp' },
  { id: 'J2', name: 'Creator', persona: 'Instagram creator who gets brand sponsorship DMs' },
  { id: 'J3', name: 'Video editor', persona: 'Video editor who gets post-production requests with raw footage' },
  { id: 'J4', name: 'Brand designer', persona: 'Designer who gets logo, identity and pitch-deck requests' },
  { id: 'J5', name: 'Agency PM', persona: 'Agency project manager with long emails, many features and contradictions' },
  { id: 'J6', name: 'Hinglish client', persona: 'Small Indian business writing in Hinglish and mixed English' },
  { id: 'J7', name: 'Security tester', persona: 'Tries prompt injection, HTML and script payloads, personal data' },
  { id: 'J8', name: 'Edge-case tester', persona: 'Empty, too short, too long, emoji-only and not-a-project inputs' },
  { id: 'J9', name: 'Precise client', persona: 'Fully specified requests: few questions, most items confirmed' },
  { id: 'J10', name: 'Hackathon judge', persona: 'Checks the problem statement\'s own examples and rules' },
];

let n = 0;
const panels = PANELS.map((p) => ({
  ...p,
  seats: p.seats.map((role, i) => {
    const name = `${FIRST[(n * 7 + 3) % FIRST.length]} ${LAST[(n * 11 + 5) % LAST.length]}`;
    n += 1;
    return { seat: n, name, role, chair: i === 0 };
  }),
}));

const out = path.join(__dirname, 'data', 'council.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ panels, judges: JUDGES }, null, 2));
console.log(`wrote ${panels.reduce((a, p) => a + p.seats.length, 0)} seats and ${JUDGES.length} judges to ${out}`);
