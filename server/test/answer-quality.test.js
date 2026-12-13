// Q&A bug: a client's non-answer ("idk", "asdf", "ASAP" for a date) sent through the answer link used to be
// marked "Answers an open question"; accepting it confirmed the point and raised the readiness score.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const site = (f) => path.join(root, 'site', f);

function loadQuality() {
  const win = {};
  win.window = win;
  vm.runInNewContext(fs.readFileSync(site('answer-quality.js'), 'utf8'), win);
  return win.__brAnswerQuality;
}

function loadAnswerLinkWithQuality() {
  const store = new Map();
  const win = {
    location: { origin: 'https://briefready-gamma.vercel.app', hostname: 'briefready-gamma.vercel.app' },
    BRIEFREADY_FIREBASE: { projectId: 'x', apiKey: 'k' },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    URLSearchParams, TextEncoder, crypto: globalThis.crypto, btoa, setTimeout, setInterval, clearInterval,
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(site('answer-quality.js'), 'utf8'), win);
  vm.runInNewContext(fs.readFileSync(site('answer-link.js'), 'utf8'), win);
  return win.__brAnswerLink;
}

const bad = (q, text, ctx = {}) => assert.equal(q.assessAnswer(text, ctx).ok, false, `should block: ${JSON.stringify(text)}`);
const good = (q, text, ctx = {}) => {
  const r = q.assessAnswer(text, ctx);
  assert.equal(r.ok, true, `should allow: ${JSON.stringify(text)} (${r.reason})`);
};

test('answer quality: non-answers are blocked, with a reason the freelancer can read', () => {
  const q = loadQuality();
  for (const t of ['', '   ', '???', '...', '-', '🤷', '🤷‍♂️👍']) bad(q, t);
  for (const t of ['idk', 'IDK bro', "I don't know", 'dont know yet', 'no idea', 'not sure', 'Not sure yet.', 'dunno']) bad(q, t);
  for (const t of ['you decide', 'up to you', 'your call', 'whatever', 'anything', 'kuch bhi', 'jo aapko theek lage', 'aap decide karo']) bad(q, t);
  for (const t of ['pata nahi', 'Pata nhi yaar', 'malum nahi', 'पता नहीं', 'कुछ भी', 'baad mein bataunga', 'will let you know later', 'will tell later', 'tbd', 'TBC']) bad(q, t);
  for (const t of ['asdf', 'qwerty', 'aaaa', 'sdfghj', 'asd asd', 'test']) bad(q, t);
  const r = q.assessAnswer('idk');
  assert.ok(r.reason && r.reason.length > 10, 'reason is a readable sentence');
});

test('answer quality: an answer that only repeats the question is blocked', () => {
  const q = loadQuality();
  bad(q, 'How many pages do you need?', { questionText: 'How many pages do you need?' });
});

test('answer quality: vague answers to a date or budget question are blocked', () => {
  const q = loadQuality();
  for (const t of ['ASAP', 'soon', 'jaldi', 'jald se jald', 'whenever']) bad(q, t, { category: 'timeline' });
  for (const t of ['flexible', 'negotiable', 'depends', 'reasonable']) bad(q, t, { category: 'budget' });
});

test('answer quality: real answers pass, including short and Hinglish ones (no false blocks)', () => {
  const q = loadQuality();
  for (const t of ['5 pages', 'No', 'Yes', 'None', 'Nothing else', 'ok', 'Instagram reel, 30 sec', 'Hindi aur English dono', 'Use our logo blue']) good(q, t);
  good(q, 'Not sure about the colours, but we need 5 pages and a contact form');
  good(q, "I don't know the exact count, roughly 10 products");
  for (const t of ['By 20 December', '20/12', 'Before Diwali', 'Diwali ke pehle', 'next Friday', 'end of the month', 'in 2 weeks', '15 Jan']) good(q, t, { category: 'timeline' });
  for (const t of ['₹50,000', '50k', '2 lakh', 'Rs 15000', 'around 40 thousand', 'pachas hazaar']) good(q, t, { category: 'budget' });
  good(q, 'ASAP', { category: 'feature' }, 'vague-word check only applies to date and budget questions');
});

test('buildScopeCheck: a non-answer cannot confirm its point, a real answer still can', () => {
  const L = loadAnswerLinkWithQuality();
  const doc = {
    id: 'abc',
    submittedAt: '2026-12-13T10:00:00.000Z',
    answers: [
      { questionText: 'How many pages do you need?', relatedIds: ['R1'], text: '5 pages total' },
      { questionText: 'When do you need it live?', relatedIds: ['R2'], text: 'idk' },
      { questionText: 'What is the budget?', relatedIds: ['R3'], text: 'flexible' },
    ],
  };
  const result = { analysis: { requirements: [
    { id: 'R1', title: 'Number of pages', category: 'page', status: 'missing' },
    { id: 'R2', title: 'Launch date', category: 'timeline', status: 'missing' },
    { id: 'R3', title: 'Budget', category: 'budget', status: 'unclear' },
  ] } };
  const sc = JSON.parse(JSON.stringify(L.buildScopeCheck(doc, result)));
  const [ok, idk, flex] = sc.response.changes;

  assert.equal(ok.answerQuality, 'ok');
  assert.equal(ok.status, 'verified');
  assert.deepEqual(ok.flags, []);

  for (const c of [idk, flex]) {
    assert.equal(c.answerQuality, 'unusable', `${c.detail} is marked unusable`);
    assert.equal(c.status, 'needs_review');
    assert.equal(c.flags.length, 1, 'one flag explains why');
    assert.ok(c.clarificationNeeded, 'says what to ask instead');
    assert.deepEqual(c.baselineIds, [doc.answers[sc.response.changes.indexOf(c)].relatedIds[0]], 'kept so "Ask again" can build the follow-up');
  }
  assert.match(sc.response.summary.verdict, /2 .*need(s)? asking again/i, 'the verdict says how many need asking again');
  for (const c of sc.response.changes) assert.equal(sc.decisions[c.id], 'pending');
});

test('bundle: a non-answer has no Accept button and is never applied, even if accepted earlier', () => {
  const s = fs.readFileSync(site('assets/index-Dt7X07D1.js'), 'utf8');
  assert.ok(s.includes('e.answerQuality!==`unusable`&&(0,x.jsxs)(`button`,{type:`button`,onClick:()=>r(`accepted`)'), 'Accept hidden for unusable answers');
  assert.ok(s.includes('e.answerQuality===`unusable`?`Ask again`:`Reject / keep unresolved`'), 'Reject reads "Ask again"');
  assert.ok(s.includes('let i=e.answerQuality===`unusable`?{label:`Doesn’t answer the question`,tone:`rust`}'), 'one clear label instead of "Answers an open question"');
  assert.ok(s.includes('(r===`accepted`&&n.answerQuality!==`unusable`||r===`rejected`)&&t.push('), 'revision ignores accepted unusable answers (readiness unchanged)');
  const html = fs.readFileSync(site('index.html'), 'utf8');
  assert.ok(html.indexOf('/answer-quality.js') > -1 && html.indexOf('/answer-quality.js') < html.indexOf('/answer-link.js'), 'answer-quality.js loads before answer-link.js');
});

test('workflow.js and reply-review.js also ignore an accepted unusable answer', () => {
  for (const f of ['workflow.js', 'reply-review.js']) {
    const src = fs.readFileSync(site(f), 'utf8');
    assert.match(src, /answerQuality [!=]== 'unusable'/, `${f} skips unusable answers`);
  }
});

// ---- Audit fixes (C-1, C-2, A-1/C-4, A-3/C-9) ----
function linkDoc(answers, extra = {}) {
  return {
    id: 'L1', submittedAt: '2026-12-13T10:00:00.000Z',
    questions: [
      { id: 'q1', text: 'When do you need it live?', fieldTitle: 'Launch date', relatedIds: ['R2'] },
      { id: 'q2', text: 'How many pages?', fieldTitle: 'Pages', relatedIds: ['R1'] },
      { id: 'q3', text: 'Any deadline or date we should plan around?', fieldTitle: 'Other', relatedIds: [] },
      { id: 'q4', text: 'Colours and launch date?', fieldTitle: 'Look and date', relatedIds: ['R4', 'R2'] },
    ],
    answers, ...extra,
  };
}
const RESULT = { analysis: { requirements: [
  { id: 'R1', title: 'Number of pages', category: 'page', status: 'missing' },
  { id: 'R2', title: 'Launch date', category: 'timeline', status: 'missing' },
  { id: 'R3', title: 'Budget', category: 'budget', status: 'missing' },
  { id: 'R4', title: 'Colours', category: 'design', status: 'unclear' },
] } };

test('C-1: an answer cannot confirm points its question was not about, and unknown questions are ignored', () => {
  const L = loadAnswerLinkWithQuality();
  const sc = JSON.parse(JSON.stringify(L.buildScopeCheck(linkDoc([
    { questionId: 'q2', questionText: 'How many pages?', relatedIds: ['R1', 'R2', 'R3', 'R4'], text: '5 pages' }, // forged ids
    { questionId: 'nope', questionText: 'Made up', relatedIds: ['R3'], text: '₹50,000' }, // never asked
  ]), RESULT)));
  assert.equal(sc.response.changes.length, 1, 'the answer to an unknown question is dropped');
  assert.deepEqual(sc.response.changes[0].baselineIds, ['R1'], 'only the ids of the question that was asked');
});

test('C-2: "ASAP" is blocked when ANY point the question covers is a date, not only the first', () => {
  const L = loadAnswerLinkWithQuality();
  const sc = JSON.parse(JSON.stringify(L.buildScopeCheck(linkDoc([{ questionId: 'q4', text: 'ASAP' }]), RESULT)));
  assert.equal(sc.response.changes[0].answerQuality, 'unusable');
});

test('A-1: an unlinked date question still rejects "ASAP", and a junk client note cannot become a requirement', () => {
  const L = loadAnswerLinkWithQuality();
  const sc = JSON.parse(JSON.stringify(L.buildScopeCheck(linkDoc([{ questionId: 'q3', text: 'ASAP' }], { clientNote: 'asdf' }), RESULT)));
  const [unlinked, note] = sc.response.changes;
  assert.equal(unlinked.answerQuality, 'unusable', 'question wording says it is about a date');
  assert.equal(note.id, 'AL-NOTE');
  assert.equal(note.answerQuality, 'unusable');
  assert.equal(note.status, 'needs_review');
  const ok = JSON.parse(JSON.stringify(L.buildScopeCheck(linkDoc([], { clientNote: 'Please also add a gallery page' }), RESULT)));
  assert.equal(ok.response.changes[0].answerQuality, 'ok', 'a real note is still offered');
});

test('A-3: if the answer check did not load, answers are not auto-verified (fail closed)', () => {
  const store = new Map();
  const win = { location: { origin: 'https://x', hostname: 'x' }, BRIEFREADY_FIREBASE: { projectId: 'x', apiKey: 'k' },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    fetch: async () => ({ ok: false }), URLSearchParams, TextEncoder, crypto: globalThis.crypto, btoa, setTimeout, setInterval, clearInterval };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(site('answer-link.js'), 'utf8'), win); // answer-quality.js NOT loaded
  const sc = JSON.parse(JSON.stringify(win.__brAnswerLink.buildScopeCheck(linkDoc([{ questionId: 'q1', text: 'ASAP' }]), RESULT)));
  const c = sc.response.changes[0];
  assert.equal(c.status, 'needs_review');
  assert.equal(c.answerQuality, 'unchecked');
  assert.equal(c.flags.length, 1);
});
