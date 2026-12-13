// The real site/answer-link.js, run in Node against the Firestore emulator through the REST API:
// create -> read -> submit once -> second submit refused -> revoke -> link gone. Plus ID generator checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

function loadAnswerLink() {
  const store = new Map();
  const win = {
    BRIEFREADY_FIRESTORE: { apiKey: 'test', projectId: 'demo-briefready', host: 'http://127.0.0.1:8089' },
    location: { origin: 'https://briefready.example', hostname: 'briefready.example' },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    crypto: webcrypto,
    fetch: (url, init) => fetch(url, { ...init, headers: { ...(init?.headers || {}) } }),
  };
  const ctx = vm.createContext({ window: win, globalThis: win, TextEncoder, URLSearchParams, console, setTimeout, clearTimeout, setInterval, clearInterval });
  // answer-link.js picks `window` when it exists.
  vm.runInContext(readFileSync(new URL('../../site/answer-link.js', import.meta.url), 'utf8'), ctx);
  return win.__brAnswerLink;
}

test('generateId: 22 URL-safe characters, unique, and evenly spread over the alphabet', () => {
  const al = loadAnswerLink();
  const seen = new Set();
  const counts = new Map();
  for (let i = 0; i < 20000; i++) {
    const id = al.generateId();
    assert.match(id, /^[A-Za-z0-9_-]{22}$/);
    seen.add(id);
    for (const ch of id) counts.set(ch, (counts.get(ch) || 0) + 1);
  }
  assert.equal(seen.size, 20000);
  assert.equal(counts.size, 64);
  // Chi-square over 64 symbols (440,000 draws): far below the 0.001 critical value (~104) if unbiased.
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const exp = total / 64;
  const chi = [...counts.values()].reduce((a, c) => a + (c - exp) ** 2 / exp, 0);
  assert.ok(chi < 104, `chi-square ${chi.toFixed(1)}`);
});

test('end to end: create, read, submit once, refuse a second submission, revoke', async () => {
  const al = loadAnswerLink();
  const created = await al.createLink({ projectTitle: 'Bakery', questions: [{ id: 'Q1', text: 'Which launch date?' }], days: 7 });
  assert.equal(created.storage, 'firestore');
  assert.ok(created.revokeKey.length >= 32);
  assert.ok(Date.parse(created.expiresAt) > Date.now() + 6 * 86400_000);

  const doc = await al.fetchLink(created.id);
  assert.equal(doc.status, 'open');
  assert.equal(doc.questions[0].text, 'Which launch date?');

  await al.submitAnswers(created.id, { answers: [{ questionId: 'Q1', questionText: 'Which launch date?', text: '20 March' }], clientName: 'Asha' });
  const after = await al.fetchLink(created.id);
  assert.equal(after.status, 'submitted');
  assert.equal(after.answers[0].text, '20 March');
  assert.ok(after.submittedAt);

  await assert.rejects(al.submitAnswers(created.id, { answers: [{ questionId: 'Q1', text: 'changed' }] }), /already answered|expired|turned off/);

  await al.revokeLink(created.id, created.revokeKey);
  await assert.rejects(al.fetchLink(created.id), /expired, was turned off/);
});

test('a link cannot be revoked with a wrong secret', async () => {
  const al = loadAnswerLink();
  const created = await al.createLink({ projectTitle: 'Gym', questions: [{ id: 'Q1', text: 'Budget?' }] });
  await assert.rejects(al.revokeLink(created.id, 'x'.repeat(40)), /Could not turn off/);
  const doc = await al.fetchLink(created.id);
  assert.equal(doc.status, 'open', 'the link is still live');
});
