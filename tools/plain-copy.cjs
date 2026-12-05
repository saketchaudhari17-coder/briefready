// Replace the app bundle's machine-themed / marketing copy with plain wording (in place).
// Already applied to site/assets/index-Dt7X07D1.js. Re-run it only on a freshly rebuilt bundle.
// Usage: node tools/plain-copy.cjs <bundle.js>. Each "from" must occur exactly `n` times (default 1), or nothing is written.
const fs = require('fs');
const file = process.argv[2];
let s = fs.readFileSync(file, 'utf8');
const B = (t) => '`' + t + '`';
const reps = [
  // Status line above the request box
  [B('SYSTEM: WARMING BOILERS…'), B('Connecting…')],
  [B('SYSTEM: ENGINE OFFLINE'), B('Offline')],
  ['`SYSTEM: STEAM ENGINE ONLINE${e.mode===`sample`?` (SAMPLE MODE)`:``} // LATENCY ${e.latencyMs}ms`', '`Online${e.mode===`sample`?` (sample mode)`:``}`'],
  ['`[ `,Su(e),` ]`', 'Su(e)'],
  // Hero
  [B('Forge vague requests into airtight project briefs.'), B('Turn a vague client request into a clear project brief.')],
  [B('Stop guessing client expectations. Paste raw chat messages or emails. BriefReady mechanically extracts confirmed scope, isolates ambiguous terms, and generates an actionable brief.'),
    B('Paste a client’s message or email. BriefReady shows what they actually asked for, what is vague and what they haven’t decided yet, then drafts a brief you can edit.')],
  [B('Brief engine terminal'), B('Client request')],
  [B('[ FEED CLIENT ARTIFACTS: DRAG & DROP OR BROWSE ]'), B('Add files: drag and drop, or browse')],
  [B('Dictate request / client note'), B('Dictate the request')],
  [B(' 🔴 LISTENING… SPEAK NATURALLY'), B(' Listening…')],
  [B(' LISTENING… SPEAK NATURALLY'), B(' Listening…')],
  [B('ENGAGE BRIEF ENGINE '), B('Review request ')],
  [B('Test: '), B('Example: ')],
  [B('Vague Website Request'), B('Vague website request')],
  [B('Game Dev Scope Creep'), B('Game site, growing scope')],
  [B('Missing Asset Dilemma'), B('Restaurant site, assets not ready')],
  [B('Images, audio and video are read by Gemini through the BriefReady engine; documents are read in your browser.'),
    B('Images, audio and video are read by Google Gemini. Documents are read in your browser.')],
  // Navigation and landing sections
  [B('How It Works'), B('How it works')],
  [B('Anti-Hallucination Engine'), B('Accuracy'), 2],
  [B('Sample Briefs'), B('Examples')],
  [B('Launch Workspace'), B('Open workspace')],
  [B('Load one of these example requests into the terminal and engage the engine to see the full review.'),
    B('Put an example in the request box and review it to see the full result.')],
  ['children:[`⚡ `,e.label.toUpperCase()]', 'children:[e.label]'],
  [B('Load into terminal'), B('Use this example')],
  [B('Sample briefs'), B('Examples')],
  ['only marked Confirmed if the engine can point to the exact words', 'only marked Confirmed if BriefReady can point to the exact words'],
  [B('The engine reads every word'), B('BriefReady reads every word')],
  [B('BriefReady: understand everything before you build anything. Analysis by Google Gemini through the BriefReady engine.'),
    B('BriefReady. Requests are analysed by Google Gemini.')],
  // Sign-in dialog
  [B('Enter the workshop'), B('Account')],
  [B('Sign in to run the engine'), B('Sign in')],
  [B('Requests are analysed by Google Gemini through the BriefReady engine and are not stored on our servers.'),
    B('Requests are analysed by Google Gemini and are not stored on our servers.')],
  // Progress screen
  [B('Pressure chamber'), B('Working')],
  [B('pressure'), B('progress')],
  [B('Engaging the brief engine'), B('Reviewing the request')],
  [B('Brief engine complete'), B('Review complete')],
  [B('Pressurizing chamber & ingesting request text'), B('Reading the request')],
  [B('Extracting verified deliverables and constraints'), B('Finding what the client stated')],
  [B('Cross-referencing source quotes against vague descriptors'), B('Checking each quote against the original text')],
  [B('Isolating unconfirmed decisions & dependencies'), B('Listing vague and missing decisions')],
  [B('Synthesizing client questionnaire'), B('Writing questions for the client')],
  [B('Finalizing developer-ready brief & readiness score'), B('Drafting the brief and readiness score')],
  // Workspace
  [B('Paste the client’s message or attach files, then engage the engine.'), B('Paste the client’s message or attach files, then review it.')],
  [B('Engine live'), B('Online')],
  [B('Engine in sample mode'), B('Sample mode')],
  [B('Engine offline'), B('Offline')],
  [B('Checking engine'), B('Connecting')],
  [B('Dossier '), B('Ref ')],
  [B('LISTEN TO BRIEF AUDIT'), B('Listen to the brief')],
  [B('Listen to brief audit'), B('Listen to the brief')],
  [B('Share with Developer ↗'), B('Share')],
  [B('[ PART A // CONFIRMED ]'), B('Confirmed')],
  [B('[ PART B // UNCLEAR ]'), B('Unclear')],
  [B('[ PART C // MISSING ]'), B('Missing')],
  [B('[ PART D // OPTIONAL FEATURE IDEAS ]'), B('Optional ideas')],
  [B('[ 💡 Suggested Features & Common Add-ons ]'), B('Suggested features')],
  [B('[ INCOMING CLIENT CLARIFICATIONS ]'), B('Client’s reply')],
  [B('Fault detected'), B('Something went wrong')],
  [B('Asking the engine for common add-ons for this kind of project…'), B('Finding common add-ons for this kind of project…')],
  [B('Engine checks: '), B('Checks: ')],
  // Error messages
  [B('The analysis engine is offline'), B('The analysis service is offline')],
  [B('The engine has no AI key'), B('No AI key is configured')],
  [B('The engine refused the request'), B('The server refused the request')],
  [B('The engine refused this website'), B('The server refused this website')],
  [B('No AI key configured on the engine'), B('No AI key is configured on the server')],
  [B('The engine has no AI key configured, so it will return its built-in sample analysis instead of analysing your text. Add '),
    B('The server has no AI key configured, so it will return its built-in sample analysis instead of analysing your text. Add ')],
  [B('Suggestions always need the live AI, so the engine has no sample for them.'), B('Suggestions always need the live AI, so there is no sample for them.')],
  [B('Comparing a client reply always needs the live AI, so the engine has no sample for it.'), B('Comparing a client reply always needs the live AI, so there is no sample for it.')],
];
const problems = [];
for (const [from, to, n = 1] of reps) {
  const count = s.split(from).length - 1;
  if (count !== n) problems.push(`${count}x (want ${n}): ${from.slice(0, 70)}`);
}
if (problems.length) {
  console.error('Nothing written. Mismatches:\n' + problems.join('\n'));
  process.exit(1);
}
for (const [from, to] of reps) s = s.split(from).join(to);
fs.writeFileSync(file, s);
console.log(`${reps.length} replacements applied`);
