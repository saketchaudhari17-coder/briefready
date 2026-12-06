// Tests for the fixes the review council asked for (tools/council): honesty pass, terms guard,
// personal-data masking, quick check without the AI, completeness checks and the web lens wording.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';
import { findPii, maskText, unmaskDeep } from '../src/ai/pii.js';
import { findRiskFlags } from '../src/analysis/riskFlags.js';
import { findVagueTerms } from '../src/analysis/vague.js';
import { cleanTitle, tagUnclear, unclearPhrases, unnamedTools } from '../src/analysis/honesty.js';
import { addCurrencyQuestion, addMissingDecisions } from '../src/analysis/completeness.js';
import { lensPromptBlock } from '../src/ai/lenses.js';
import { validateAssumptions } from '../src/analysis/questions.js';

const ev = (quote) => ({ quote, spans: [] });
const req = (id, status, quotes, extra = {}) => ({ id, status, category: 'feature', title: id, detail: '', evidence: quotes.map(ev), field: 'none', ...extra });

test('free text repeating an Unclear phrase is tagged "(to be confirmed)"; titles drop vague adjectives', () => {
  const reqs = [req('R1', 'confirmed', ['website']), req('R2', 'unclear', ['modern']), req('R3', 'unclear', ['quickly'])];
  const phrases = unclearPhrases(reqs);
  assert.deepEqual(phrases.sort(), ['modern', 'quickly']);
  assert.equal(tagUnclear('Build a modern website quickly.', phrases), 'Build a “modern” (to be confirmed) website “quickly” (to be confirmed).');
  assert.equal(tagUnclear(tagUnclear('A modern site', phrases), phrases), 'A “modern” (to be confirmed) site', 'tagging twice changes nothing');
  assert.equal(cleanTitle('Modern Website Project', phrases), 'Website Project');
  assert.equal(cleanTitle('Modern', phrases), 'Modern', 'never empties a title');
});

test('a phrase that is also a Confirmed quote is not tagged (split rule: "login system")', () => {
  const reqs = [req('R1', 'confirmed', ['login system']), req('R2', 'unclear', ['login system'])];
  assert.deepEqual(unclearPhrases(reqs), []);
});

test('assumptions that introduce a tool the client never named are dropped', () => {
  assert.deepEqual(unnamedTools('Assume React or WordPress', 'Build a modern website'), ['WordPress', 'React']);
  assert.deepEqual(unnamedTools('Assume WordPress', 'We use WordPress today'), []);
  const ctx = { requirements: [req('R1', 'missing', [])], contradictions: [], refMap: new Map(), originalText: 'Build a website' };
  const out = validateAssumptions(
    [
      { text: 'Assume the site is built on WordPress.', reason: 'No platform given.', relatedIds: ['R1'] },
      { text: 'Assume the client provides all text.', reason: 'No content owner.', relatedIds: ['R1'] },
    ],
    ctx,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 'A1');
  assert.match(out[0].text, /client provides/);
});

test('terms guard quotes risky wording exactly and suggests a reply', () => {
  const text = 'We need a logo. Unlimited revisions please, and payment after launch. Kal tak chahiye.';
  const flags = findRiskFlags(text);
  assert.deepEqual(flags.map((f) => f.id), ['unlimited_revisions', 'pay_after', 'rush']);
  for (const f of flags) {
    assert.equal(text.slice(f.spans[0].start, f.spans[0].end), f.quote);
    assert.ok(f.suggestedReply.length > 20);
  }
  assert.deepEqual(findRiskFlags('Build a 5-page website for ₹40,000 by 1 March.'), []);
});

test('emails and phone numbers are masked for the AI and restored after; budgets and dates are not touched', () => {
  const text = 'Mail rahul@example.com or call +91 98765 43210. Budget ₹2,00,000, launch 2026-01-20, 20 day deadline.';
  const pii = findPii(text);
  assert.deepEqual(pii.map((p) => p.value), ['rahul@example.com', '+91 98765 43210']);
  const masked = maskText(text, pii);
  assert.ok(!masked.includes('rahul') && !masked.includes('98765'));
  assert.ok(masked.includes('₹2,00,000') && masked.includes('2026-01-20'));
  assert.deepEqual(unmaskDeep({ q: ['call PHONE_1', 'EMAIL_1'] }, pii), { q: ['call +91 98765 43210', 'rahul@example.com'] });
});

test('the AI never receives personal data, and quotes still verify against the real text', async () => {
  const text = 'Contact me at rahul.sharma@example.com. Need a resume website with a downloadable PDF of my CV.';
  const seen = [];
  const extraction = {
    projectTitle: 'Resume website', summary: 'A resume website.', contradictions: [], dependencies: [], suspiciousInstructions: [],
    requirements: [
      { ref: 'r1', category: 'feature', status: 'confirmed', title: 'Downloadable CV', detail: 'PDF of the CV.', evidence: ['downloadable PDF of my CV'], clarificationNeeded: '', field: 'none', whyItMatters: '', impact: { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' } },
      { ref: 'r2', category: 'client_responsibility', status: 'confirmed', title: 'Contact email', detail: 'EMAIL_1', evidence: ['Contact me at EMAIL_1'], clarificationNeeded: '', field: 'none', whyItMatters: '', impact: { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' } },
    ],
  };
  const communication = { overview: 'A resume site; contact EMAIL_1.', questions: [], assumptions: [] };
  let call = 0;
  const provider = {
    name: 'fake',
    model: 'fake',
    async generateJson({ system, prompt }) {
      seen.push(system + prompt);
      return { text: JSON.stringify(call++ === 0 ? extraction : communication), usage: { inputTokens: 0, outputTokens: 0 } };
    },
  };
  const result = await analyzeRequest(text, { provider });
  assert.ok(seen.every((s) => !s.includes('rahul.sharma@example.com')), 'no AI call saw the email');
  const r2 = result.analysis.requirements.find((r) => r.title === 'Contact email');
  assert.equal(r2.status, 'confirmed', 'the restored quote verifies against the original text');
  assert.equal(r2.evidence[0].quote, 'Contact me at rahul.sharma@example.com');
  assert.match(result.brief.overview, /rahul\.sharma@example\.com/);
});

test('quick check without the AI: flags vague words (English and Hinglish), lists missing decisions, confirms nothing', async () => {
  const text = 'Bhai ek modern website banani hai jaldi, achha sa design chahiye.';
  assert.deepEqual(findVagueTerms(text).map((v) => v.quote), ['modern', 'jaldi', 'achha sa']);
  const result = await analyzeRequest(text, { provider: createRulesProvider(text, { domain: 'auto' }), mode: 'rules', domain: 'auto' });
  assert.equal(result.mode, 'rules');
  assert.equal(result.lens.id, 'web_dev');
  const by = (s) => result.analysis.requirements.filter((r) => r.status === s);
  assert.equal(by('confirmed').length, 0);
  assert.deepEqual(by('unclear').map((r) => r.evidence[0].quote), ['modern', 'jaldi', 'achha sa']);
  assert.ok(by('missing').some((r) => r.field === 'content_owner'));
  assert.ok(by('missing').some((r) => r.field === 'scope_size'));
  assert.ok(result.questions.length >= 4);
  assert.equal(result.questions[0].priority, 'high', 'the open deadline ("jaldi") is asked first');
});

test('website path: a missing "what counts as done" is added once; budget without currency gets a question', () => {
  const reqs = addMissingDecisions([req('R1', 'confirmed', ['website']), req('R2', 'missing', [], { field: 'scope_size' })]);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[2].id, 'R3');
  assert.equal(reqs[2].status, 'missing');
  assert.equal(addMissingDecisions(reqs).length, 3);
  const budget = req('R4', 'confirmed', ['200k budget'], { category: 'budget' });
  const qs = addCurrencyQuestion([{ id: 'Q1', text: 'Which pages?' }], [budget], 'Build a modern website quickly with 200k budget');
  assert.equal(qs.length, 2);
  assert.match(qs[1].text, /currency/);
  assert.equal(addCurrencyQuestion([], [budget], 'Budget ₹200k').length, 0);
});

test('web lens asks pages, purpose and content; login, stack and hosting only with a reason; Hinglish guidance', () => {
  const block = lensPromptBlock('web_dev');
  assert.match(block, /content_owner/);
  assert.match(block, /feature_details/);
  assert.match(block, /ONLY when the request gives a reason/);
  assert.match(block, /jaldi/);
  assert.equal(lensPromptBlock(null), '', 'no lens: evaluated prompt unchanged');
});

test('vague-word guard (judges round 1): an always-vague word folded into a Confirmed quote becomes its own Unclear point', async () => {
  const { addVagueWordGuard, addBudgetConflict, asQuestions } = await import('../src/analysis/completeness.js');
  const text = 'Can you post 2 aesthetic reels for our skincare launch? Use simple HTML for the page.';
  const start = text.indexOf('2 aesthetic reels');
  const confirmed = { ...req('R1', 'confirmed', []), evidence: [{ quote: '2 aesthetic reels', spans: [{ start, end: start + 17 }] }] };
  const out = addVagueWordGuard([confirmed], text);
  assert.equal(out.length, 2, '"simple HTML" is a technology choice, not vague');
  assert.equal(out[0].status, 'confirmed', 'the confirmed item stays confirmed');
  assert.equal(out[1].status, 'unclear');
  assert.equal(out[1].evidence[0].quote, 'aesthetic');
  assert.equal(text.slice(out[1].evidence[0].spans[0].start, out[1].evidence[0].spans[0].end), 'aesthetic');
  assert.equal(addVagueWordGuard(out, text).length, 2, 'an already-unclear word is not added twice');

  const t2 = 'Budget is ₹3 lakh fixed. We can stretch to 5 lakh if needed.';
  const b1 = { ...req('R1', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: 'Budget is ₹3 lakh fixed', spans: [{ start: 0, end: 23 }] }] };
  const s2 = t2.indexOf('We can');
  const b2 = { ...req('R2', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: 'We can stretch to 5 lakh if needed', spans: [{ start: s2, end: s2 + 34 }] }] };
  const { applyContradictionGuard } = await import('../src/validate/validateExtraction.js');
  const reqs = [b1, b2];
  const cs = addBudgetConflict(reqs, [], applyContradictionGuard);
  assert.equal(cs.length, 1);
  assert.equal(cs[0].resolved, false);
  assert.ok(reqs.every((r) => r.status === 'unclear'), 'both budget figures are held until the client picks one');
  const parts = [{ ...req('R1', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: '₹40,000 for design', spans: [{ start: 0, end: 18 }] }] }, { ...req('R2', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: '₹20,000 for hosting', spans: [{ start: 20, end: 39 }] }] }];
  assert.equal(addBudgetConflict(parts, [], applyContradictionGuard).length, 0, 'separate line items are not a conflict');

  assert.deepEqual(asQuestions([{ text: 'Specify the aspect ratio.' }, { text: 'Who provides the music?' }]).map((q) => q.text), ['Could you specify the aspect ratio?', 'Who provides the music?']);
});

test('budget check: one Confirmed item quoting a fixed budget and a stretch figure is held as Unclear', async () => {
  const { addBudgetConflict } = await import('../src/analysis/completeness.js');
  const one = { ...req('R1', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: 'Budget is ₹3 lakh fixed. We can stretch to 5 lakh if needed', spans: [{ start: 0, end: 60 }] }] };
  addBudgetConflict([one], [], () => 0);
  assert.equal(one.status, 'unclear');
  assert.match(one.clarificationNeeded, /3 and 5/);
  const range = { ...req('R2', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: 'between ₹3 and ₹5 lakh', spans: [{ start: 0, end: 22 }] }] };
  addBudgetConflict([range], [], () => 0);
  assert.equal(range.status, 'confirmed', 'a stated range is a confirmed range');
  // Found live after deploy: the stretch figure carried no currency of its own.
  const bare = { ...req('R3', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: 'Budget Rs 40000 fixed, can stretch to 60000', spans: [{ start: 0, end: 43 }] }] };
  addBudgetConflict([bare], [], () => 0);
  assert.equal(bare.status, 'unclear');
  assert.match(bare.clarificationNeeded, /40000 and 60000/);
  const year = { ...req('R4', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: 'Rs 40000 fixed, paid by 2026', spans: [{ start: 0, end: 28 }] }] };
  addBudgetConflict([year], [], () => 0);
  assert.equal(year.status, 'confirmed', 'a year is not a second budget figure');
});

test('round-2 council: no false alarms on ordinary wording, money is not a phone, dates are not budget figures', async () => {
  const guard = (t) => findVagueTerms(t).filter((v) => v.guard).map((v) => v.quote);
  assert.deepEqual(guard('I would like Rahul to review it. Login like Google sign-in. Quick question: add a pop up form.'), []);
  assert.deepEqual(guard('A logo like Nike, make it pop, ready quickly.'), ['like Nike', 'pop', 'quickly']);

  assert.deepEqual(findPii('Budget 20000-30000, we can pay 15000-25000 rupees. Call 98765-43210.').map((p) => p.value), ['98765-43210']);

  const { addBudgetConflict } = await import('../src/analysis/completeness.js');
  const one = { ...req('R1', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: '$5,000 total, due 15 March', spans: [{ start: 0, end: 26 }] }] };
  addBudgetConflict([one], [], () => 0);
  assert.equal(one.status, 'confirmed', 'a date next to the budget is not a second figure');
  const item = { ...req('R1', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: '₹40,000 for design', spans: [{ start: 0, end: 18 }] }] };
  const total = { ...req('R2', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: '₹60,000 total', spans: [{ start: 20, end: 33 }] }] };
  assert.equal(addBudgetConflict([item, total], [], () => 0).length, 0, 'a line item next to a total is not a conflict');
});

test('round-2 council: Hinglish wording for who does what is in the lens rules', () => {
  const block = lensPromptBlock('web_dev');
  assert.match(block, /bhej dunga/);
  assert.match(block, /nahi chahiye/);
});

test('judges round 2: content the client supplies is also listed under client responsibilities; scope-vs-budget is not a contradiction', async () => {
  const { buildBrief } = await import('../src/analysis/brief.js');
  const content = { ...req('R1', 'confirmed', ['Our marketing team will write all page content'], { category: 'content' }) };
  const photos = { ...req('R2', 'confirmed', ['professional photos of each room'], { category: 'content' }) };
  const brief = buildBrief({ projectTitle: 'Site', overview: 'x', requirements: [content, photos], contradictions: [], assumptions: [] });
  const sec = (k) => brief.sections.find((s) => s.key === k).items.map((i) => i.id);
  assert.deepEqual(sec('clientResponsibilities'), ['R1']);
  assert.deepEqual(sec('content'), ['R1', 'R2']);
  assert.match(lensPromptBlock('web_dev'), /NOT a contradiction/);
});

test('judges round 2: a confirmed point that is only a vague word becomes Unclear itself (no Confirmed + Unclear duplicate)', async () => {
  const { addVagueWordGuard } = await import('../src/analysis/completeness.js');
  const text = 'Need a corporate video, professional, around 3 minutes. It should feel like a Travis Scott video.';
  const s = text.indexOf('professional');
  const p = { ...req('R2', 'confirmed', [], { title: 'Professional style', category: 'design' }), evidence: [{ quote: 'professional', spans: [{ start: s, end: s + 12 }] }] };
  const out = addVagueWordGuard([p], text);
  assert.equal(p.status, 'unclear');
  assert.equal(out.filter((r) => r.evidence.some((e) => e.quote === 'professional')).length, 1, 'one point for the word, not two');
  assert.ok(out.some((r) => r.status === 'unclear' && r.evidence[0].quote === 'like a Travis Scott'));
});

test('judges round 3 (J4-10): a confirmed "like Nike" is held as Unclear, then tagged in the overview', async () => {
  const { addVagueWordGuard } = await import('../src/analysis/completeness.js');
  const { applyHonesty } = await import('../src/analysis/honesty.js');
  // "like Nike" is vague only after a word such as "logo", so the quote on its own must not be re-scanned.
  const text = 'Make me a logo like Nike but for my sports academy. Cheap and quick.';
  const s = text.indexOf('like Nike');
  const logo = { ...req('R1', 'confirmed', [], { title: 'Academy logo' }), evidence: [{ quote: 'Make me a logo', spans: [{ start: 0, end: 14 }] }] };
  const style = { ...req('R2', 'confirmed', [], { title: 'Logo style reference', category: 'design' }), evidence: [{ quote: 'like Nike', spans: [{ start: s, end: s + 9 }] }] };
  const out = addVagueWordGuard([logo, style], text);
  assert.equal(style.status, 'unclear', 'the confirmed point that is only "like Nike" becomes Unclear');
  assert.equal(logo.status, 'confirmed');
  assert.equal(out.filter((r) => r.evidence.some((e) => e.quote === 'like Nike')).length, 1, 'one point for the phrase, not two');
  const result = {
    analysis: { projectTitle: 'Academy logo', summary: '', requirements: out },
    brief: { title: { value: 'Academy logo' }, overview: 'The design style should be like Nike.', confirmedRequirements: [], sections: [] },
    checklist: [],
  };
  applyHonesty(result);
  assert.match(result.brief.overview, /“like Nike” \(to be confirmed\)/);
});

test('round-3 council: K-pop, quick-start, GPay phones, "you will write", two vague words, total + share', async () => {
  const guard = (t) => findVagueTerms(t).filter((v) => v.guard).map((v) => v.quote);
  assert.deepEqual(guard('A K-pop fan page with a quick-start guide.'), []);
  assert.deepEqual(guard('Make it pop and ship quickly.'), ['pop', 'quickly']);
  assert.deepEqual(findPii('GPay 9876543210. Photos from +91 98765 43210.').map((p) => p.value), ['9876543210', '+91 98765 43210']);
  assert.deepEqual(findPii('Budget ₹2000000000 or 20000-30000').map((p) => p.value), []);

  const { buildBrief } = await import('../src/analysis/brief.js');
  const mine = req('R1', 'confirmed', ['I need you to write the content'], { category: 'content' });
  const theirs = req('R2', 'confirmed', ["We'll send the photos"], { category: 'content' });
  const brief = buildBrief({ projectTitle: 'x', overview: 'x', requirements: [mine, theirs], contradictions: [], assumptions: [] });
  assert.deepEqual(brief.sections.find((s) => s.key === 'clientResponsibilities').items.map((i) => i.id), ['R2']);

  const { addVagueWordGuard, addBudgetConflict } = await import('../src/analysis/completeness.js');
  const text = 'Need a site. modern and professional please.';
  const s = text.indexOf('modern');
  const p = { ...req('R1', 'confirmed', [], { category: 'design' }), evidence: [{ quote: 'modern and professional', spans: [{ start: s, end: s + 23 }] }] };
  const out = addVagueWordGuard([p], text);
  assert.equal(p.status, 'unclear');
  assert.equal(out.length, 1, 'no duplicate Unclear items for the same words');

  const total = { ...req('R1', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: '₹60,000 total, fixed', spans: [{ start: 0, end: 20 }] }] };
  const share = { ...req('R2', 'confirmed', [], { category: 'budget' }), evidence: [{ quote: '₹40,000 for design', spans: [{ start: 22, end: 40 }] }] };
  assert.equal(addBudgetConflict([total, share], [], () => 0).length, 0);
  assert.match(lensPromptBlock('web_dev'), /"aap bana do", "aap hi karo", "aap dekh lo" mean the developer does it/);
});
