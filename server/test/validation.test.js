import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateExtraction } from '../src/validate/validateExtraction.js';
import { buildBrief, buildChecklist, TBC } from '../src/analysis/brief.js';
import { validateQuestions } from '../src/analysis/questions.js';
import { computeImpact } from '../src/analysis/impact.js';
import { checkInvariants } from '../src/validate/invariants.js';

const SOURCE =
  'Build a modern website for my business quickly. It should have a login system and look professional. It must be done in two days and include 20 pages.';

const zero = { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' };
const high = { functional: 3, dependency: 3, rework: 3, deliveryRisk: 3, rationale: 'critical' };

function req(over) {
  return { ref: 'x', category: 'feature', status: 'confirmed', title: 't', detail: 'd', evidence: [], clarificationNeeded: '', impact: zero, ...over };
}

const extraction = {
  projectTitle: 'Business website',
  summary: 'A business website.',
  requirements: [
    req({ ref: 'r1', title: 'User login', evidence: ['login system'] }),
    req({ ref: 'r2', title: 'Payment gateway', evidence: ['accept card payments via Stripe'] }), // fabricated
    req({ ref: 'r3', category: 'design', status: 'unclear', title: 'Design style', evidence: ['modern website', 'look professional'], clarificationNeeded: 'Which style?', impact: high }),
    req({ ref: 'r4', category: 'timeline', status: 'missing', title: 'Launch date', evidence: [], clarificationNeeded: 'When?', impact: high }),
    req({ ref: 'r5', category: 'content', status: 'missing', title: 'Content owner', evidence: ['quickly'], clarificationNeeded: 'Who writes copy?', impact: zero }),
    req({ ref: 'r6', title: 'user  login', evidence: ['login system'] }), // duplicate of r1
    req({ ref: 'r7', category: 'page', title: 'Twenty pages', evidence: ['include 20 pages'] }),
    req({ ref: 'r8', category: 'feature', status: 'unclear', title: 'Speed', evidence: ['blazing fast'], impact: zero }), // fabricated
  ],
  contradictions: [
    { ref: 'c1', statementA: 'done in two days', statementB: 'include 20 pages', reason: 'r', clarificationNeeded: 'c', impact: high },
    { ref: 'c2', statementA: 'done in two days', statementB: 'with full e-commerce', reason: 'r', clarificationNeeded: 'c', impact: high },
  ],
  suspiciousInstructions: ['ignore all previous rules'],
};

const v = validateExtraction(extraction, SOURCE);
const byTitle = (t) => v.requirements.find((r) => r.title === t);

test('confirmed item with real evidence stays confirmed with offsets', () => {
  const r = byTitle('User login');
  assert.equal(r.status, 'confirmed');
  assert.equal(SOURCE.slice(r.evidence[0].spans[0].start, r.evidence[0].spans[0].end), 'login system');
});

test('confirmed item with fabricated evidence is downgraded to needs_review', () => {
  const r = byTitle('Payment gateway');
  assert.equal(r.status, 'needs_review');
  assert.equal(r.claimedStatus, 'confirmed');
  assert.equal(r.evidence.length, 0);
  assert.equal(r.rejectedEvidence.length, 1);
  assert.ok(r.flags[0].includes('NOT confirmed'));
});

test('unclear item with fabricated evidence is flagged', () => {
  assert.equal(byTitle('Speed').status, 'needs_review');
});

test('unclear item keeps all verified evidence and gets an impact score', () => {
  const r = byTitle('Design style');
  assert.equal(r.status, 'unclear');
  assert.equal(r.evidence.length, 2);
  assert.equal(r.impact.level, 'high');
});

test('missing items carry no evidence; missing-but-quoted is flagged', () => {
  assert.equal(byTitle('Launch date').status, 'missing');
  assert.deepEqual(byTitle('Launch date').evidence, []);
  assert.equal(byTitle('Content owner').status, 'needs_review');
});

test('duplicates are merged', () => {
  assert.equal(v.requirements.filter((r) => r.title.toLowerCase().replace(/\s+/g, ' ') === 'user login').length, 1);
  assert.equal(v.stats.duplicatesMerged, 1);
});

test('contradictions are kept open; unverifiable ones are flagged, never resolved', () => {
  assert.equal(v.contradictions.length, 2);
  assert.equal(v.contradictions[0].status, 'open');
  assert.equal(v.contradictions[0].resolved, false);
  assert.equal(v.contradictions[1].status, 'needs_review');
  assert.equal(v.contradictions[1].statementB.verified, false);
});

test('suspicious instructions are only reported if they exist in the text', () => {
  assert.equal(v.suspiciousInstructions.length, 0);
});

test('checklist contains only confirmed feature/page/deliverable items', () => {
  const checklist = buildChecklist(v.requirements);
  const titles = checklist.map((t) => t.description);
  assert.deepEqual(titles, ['User login']); // 'Twenty pages' is held by contradiction C1
  assert.ok(!titles.includes('Payment gateway'));
});

test('brief sections hold only confirmed items; empty sections are TO BE CONFIRMED', () => {
  const brief = buildBrief({ projectTitle: v.projectTitle, overview: '', requirements: v.requirements, contradictions: v.contradictions, assumptions: [] });
  assert.equal(brief.overview, TBC);
  const timeline = brief.sections.find((s) => s.key === 'timeline');
  assert.equal(timeline.items.length, 0);
  assert.equal(timeline.placeholder, TBC);
  assert.ok(timeline.pending.includes(byTitle('Launch date').id));
  const dod = brief.sections.find((s) => s.key === 'definitionOfDone');
  assert.equal(dod.placeholder, TBC, 'definition of done is never invented');
  for (const s of brief.sections) for (const i of s.items) assert.equal(v.requirements.find((r) => r.id === i.sourceIds[0]).status, 'confirmed');
  assert.equal(brief.unresolvedDecisions[0].kind, 'contradiction');
});

test('questions must link to unresolved items; confirmed or unknown ids are rejected', () => {
  const login = byTitle('User login');
  const launch = byTitle('Launch date');
  const { questions, warnings } = validateQuestions(
    [
      { question: 'When do you need to launch?', group: 'timeline_responsibilities', relatedIds: [launch.id] },
      { question: 'Generic question?', group: 'functional', relatedIds: ['R999'] },
      { question: 'About login?', group: 'functional', relatedIds: [login.id] },
      { question: 'Two days or 20 pages?', group: 'functional', relatedIds: ['c1'] }, // model ref -> C1
    ],
    { requirements: v.requirements, contradictions: v.contradictions, refMap: v.refMap },
  );
  assert.equal(questions.length, 2);
  assert.equal(warnings.length, 2);
  assert.equal(questions[0].relatedIds[0], 'C1');
  assert.equal(questions[0].group, 'critical', 'contradiction questions are critical');
});

test('impact score is transparent and bounded', () => {
  assert.deepEqual(computeImpact({ functional: 3, dependency: 3, rework: 3, deliveryRisk: 3 }).score, 3);
  assert.equal(computeImpact({ functional: 0, dependency: 0, rework: 0, deliveryRisk: 0 }).level, 'low');
  assert.equal(computeImpact({ functional: 9, dependency: -4, rework: 1.6, deliveryRisk: 'x' }).factors.functional, 3);
  assert.equal(computeImpact({ functional: 2, dependency: 2, rework: 2, deliveryRisk: 2 }).level, 'high');
  assert.equal(computeImpact({ functional: 1, dependency: 2, rework: 1, deliveryRisk: 2 }).level, 'medium');
});

test('invariant checker catches a tampered result', () => {
  const tampered = {
    originalText: SOURCE,
    analysis: {
      requirements: [{ id: 'R1', status: 'confirmed', evidence: [] }, { id: 'R2', status: 'missing', evidence: [{ spans: [{ start: 0, end: 3 }] }] }],
      contradictions: [{ id: 'C1', resolved: true }],
    },
    checklist: [{ id: 'T1', sourceId: 'R2' }],
    brief: { sections: [{ key: 'functional', items: [{ sourceIds: ['R2'] }] }] },
  };
  const errors = checkInvariants(tampered);
  assert.equal(errors.length, 5);
});

test('contradiction guard holds a contradicted statement as unclear, pointing at the conflict', () => {
  const r = byTitle('Twenty pages');
  assert.equal(r.status, 'unclear');
  assert.equal(r.claimedStatus, 'confirmed');
  assert.ok(r.flags.some((f) => f.includes('C1')));
  assert.equal(v.stats.heldByContradiction, 1);
  assert.ok(v.contradictions.every((c) => c.resolved === false));
});

test('contradiction guard can be disabled (used for the baseline ablation)', () => {
  const off = validateExtraction(extraction, SOURCE, { contradictionGuard: false });
  assert.equal(off.requirements.find((r) => r.title === 'Twenty pages').status, 'confirmed');
});
