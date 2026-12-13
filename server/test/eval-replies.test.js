// The reply-scenario scorer (server/eval/replies/score.mjs) and the dataset's integrity checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { aggregate, scoreScenario, wilson } from '../eval/replies/score.mjs';

const s = {
  id: 'x', category: 'web',
  first: 'We need 3 pages. Budget fixed at ₹15,000.',
  earlier: ['Please add a blog.'],
  reply: 'We can pay ₹25,000. Also add a gallery page.',
  changes: [
    { q: 'We can pay ₹25,000', type: 'modified', tag: 'moved' },
    { q: 'add a gallery page', type: 'new', tag: 'added' },
  ],
  conflicts: [{ earlier: 'Budget fixed at ₹15,000', now: 'We can pay ₹25,000' }],
};
const sp = (text, q) => { const i = text.indexOf(q); return [{ start: i, end: i + q.length }]; };

test('a conflict counts only when both sides match; the earlier side is mapped from its message', () => {
  const good = {
    changes: [
      { status: 'pending', type: 'modified', scopeEffect: 'neutral', scopeTag: 'moved', evidence: [{ spans: sp(s.reply, 'We can pay ₹25,000') }] },
      { status: 'pending', type: 'new', scopeEffect: 'expands', scopeTag: 'added', evidence: [{ spans: sp(s.reply, 'add a gallery page') }] },
      { status: 'needs_review', type: 'new', evidence: [] },
    ],
    contradictions: [{ earlier: { messageIndex: 0, spans: sp(s.first, 'Budget fixed at ₹15,000'), quote: 'Budget fixed at ₹15,000' }, now: { spans: sp(s.reply, 'We can pay ₹25,000'), quote: 'We can pay ₹25,000' } }],
  };
  const r = scoreScenario(s, good);
  assert.equal(r.conflicts.tp, 1);
  assert.equal(r.changes.tp, 2);
  assert.equal(r.changes.tagOk, 2);
  assert.equal(r.changes.unsupported, 1);

  // Right new side, wrong earlier message: not a match, counted as "new side only".
  const wrongSide = { changes: [], contradictions: [{ earlier: { messageIndex: 1, spans: sp(s.earlier[0], 'Please add a blog') }, now: { spans: sp(s.reply, 'We can pay ₹25,000') } }] };
  const w = scoreScenario(s, wrongSide);
  assert.equal(w.conflicts.tp, 0);
  assert.equal(w.conflicts.fp, 1);
  assert.equal(w.conflicts.nowOnly, 1);
  // The Round 2 engine has no contradictions field at all.
  assert.equal(scoreScenario(s, { changes: [] }).conflicts.fn, 1);
});

test('aggregate and Wilson intervals', () => {
  const a = aggregate([scoreScenario(s, { changes: [], contradictions: [] })]);
  assert.equal(a.conflicts.recall, 0);
  assert.equal(a.changes.recall, 0);
  const [lo, hi] = wilson(8, 10);
  assert.ok(lo > 0.44 && lo < 0.5 && hi > 0.94 && hi < 0.97);
  assert.equal(wilson(0, 0), null);
});

test('the locked test split matches its checksum and every label quotes the text exactly', () => {
  const dir = new URL('../eval/replies/', import.meta.url);
  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', dir), 'utf8'));
  for (const split of ['train', 'validation', 'test']) {
    const body = fs.readFileSync(new URL(`${split}.jsonl`, dir), 'utf8');
    assert.equal(createHash('sha256').update(body).digest('hex'), manifest.splits[split].sha256, `${split} checksum`);
    for (const line of body.trim().split('\n')) {
      const sc = JSON.parse(line);
      const earlier = [sc.first, ...(sc.earlier ?? [])];
      sc.changes.forEach((c) => assert.ok(sc.reply.includes(c.q), `${sc.id}: ${c.q}`));
      sc.conflicts.forEach((k) => {
        assert.ok(sc.reply.includes(k.now), `${sc.id}: ${k.now}`);
        assert.ok(earlier.some((t) => t.includes(k.earlier)), `${sc.id}: ${k.earlier}`);
      });
    }
  }
  const ids = ['train', 'validation', 'test'].flatMap((x) => manifest.splits[x].ids);
  assert.equal(new Set(ids).size, ids.length, 'no scenario in two splits');
});
