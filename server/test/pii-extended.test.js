// Expanded masking: Indian identity and payment numbers, cards, secrets and URL tokens never reach the
// AI provider, ordinary numbers are left alone, and mask -> AI -> unmask keeps every quote exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPii, maskText, unmaskDeep, verhoeffValid, luhnValid, gstinValid } from '../src/ai/pii.js';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';

// Build valid test numbers from their checksums (none of these belong to anyone).
const VD = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const VP = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
const VINV = [0,4,3,2,1,5,6,7,8,9];
function aadhaar(eleven) {
  let c = 0;
  const a = (eleven + '0').split('').reverse().map(Number);
  for (let i = 1; i < a.length; i++) c = VD[c][VP[i % 8][a[i]]];
  return eleven + VINV[c];
}
function gstin(fourteen) {
  const C = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sum = 0;
  for (let i = 0; i < 14; i++) { const v = C.indexOf(fourteen[i]) * (i % 2 ? 2 : 1); sum += Math.floor(v / 36) + (v % 36); }
  return fourteen + C[(36 - (sum % 36)) % 36];
}
const AADHAAR = aadhaar('23456789012');
const AADHAAR_SPACED = `${AADHAAR.slice(0, 4)} ${AADHAAR.slice(4, 8)} ${AADHAAR.slice(8)}`;
const GSTIN = gstin('27AAPFU0939F1Z');
const SECRETS = {
  google: 'AIza' + 'SyD3m0-TestKeyOnly_abcdefghijklmnopq'.slice(0, 35),
  openai: 'sk-' + 'proj-TESTONLYabcdefghijklmnop123456',
  github: 'ghp_' + 'TESTONLY0123456789abcdefghijklmnopqrstu'.slice(0, 36),
  jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0LW9ubHkifQ.dGVzdHNpZ25hdHVyZW9ubHk',
};

const SAMPLE = [
  'Hi, I run a bakery and need a modern website quickly with online orders.',
  `My Aadhaar is ${AADHAAR_SPACED} and PAN ABCPE1234F, GST ${GSTIN}.`,
  'Pay the advance to rahul.k@okaxis or to A/c no 123456789012, IFSC HDFC0001234.',
  'Card for the domain: 4111 1111 1111 1111.',
  `Use our Gemini key ${SECRETS.google} and GitHub token ${SECRETS.github}.`,
  `Old dev left ${SECRETS.openai} and a session ${SECRETS.jwt} in the repo.`,
  'Admin login: password: Bakery@2024 (please change it).',
  'Staging is at https://staging.crumb.in/admin?token=abc123secretXYZ&page=2.',
  'Email me at priya@crumb.in or call +91 98765 43210.',
  'Budget ₹2,00,000, launch by 2026-01-20, about 12 pages, order 1234567890123 items no.',
].join('\n');

const MUST_HIDE = [AADHAAR_SPACED, 'ABCPE1234F', GSTIN, 'rahul.k@okaxis', '123456789012', 'HDFC0001234', '4111 1111 1111 1111',
  SECRETS.google, SECRETS.github, SECRETS.openai, SECRETS.jwt, 'Bakery@2024', 'abc123secretXYZ', 'priya@crumb.in', '+91 98765 43210'];

test('checksums: Verhoeff, Luhn and GSTIN validators accept valid and reject altered numbers', () => {
  assert.ok(verhoeffValid(AADHAAR));
  assert.ok(!verhoeffValid(AADHAAR.slice(0, 11) + ((Number(AADHAAR[11]) + 1) % 10)));
  assert.ok(luhnValid('4111111111111111'));
  assert.ok(!luhnValid('4111111111111112'));
  assert.ok(gstinValid(GSTIN));
  assert.ok(!gstinValid(GSTIN.slice(0, 14) + (GSTIN[14] === 'A' ? 'B' : 'A')));
});

test('every sensitive value in the sample is found, with the right type', () => {
  const pii = findPii(SAMPLE);
  const byValue = new Map(pii.map((p) => [p.value, p.type]));
  const expect = { [AADHAAR_SPACED]: 'AADHAAR', ABCPE1234F: 'PAN', [GSTIN]: 'GSTIN', 'rahul.k@okaxis': 'UPI', '123456789012': 'BANK_ACCOUNT',
    HDFC0001234: 'IFSC', '4111 1111 1111 1111': 'CARD', 'Bakery@2024': 'SECRET', abc123secretXYZ: 'SECRET', 'priya@crumb.in': 'EMAIL', '+91 98765 43210': 'PHONE' };
  for (const [v, t] of Object.entries(expect)) assert.equal(byValue.get(v), t, `${t}: ${v}`);
  for (const s of Object.values(SECRETS)) assert.equal(byValue.get(s), 'SECRET', s.slice(0, 6));
  const masked = maskText(SAMPLE, pii);
  for (const v of MUST_HIDE) assert.ok(!masked.includes(v), `masked text still contains ${v.slice(0, 8)}…`);
});

test('ordinary numbers and words are not masked (false positives)', () => {
  const text = 'Budget ₹2,00,000 or 20000-30000. Launch 2026-01-20. Order no 1234567890123. 12 pages, 5 sections, 2 languages. ' +
    'We like apple.com and stripe.com. Version 2.4.1. HTTP 404 pages. Contact the PANCHAYAT office. RGB 255 255 255.';
  assert.deepEqual(findPii(text).map((p) => `${p.type}:${p.value}`), []);
  // A plain 12-digit number that fails the Aadhaar checksum is not an Aadhaar number.
  const bad = AADHAAR.slice(0, 11) + ((Number(AADHAAR[11]) + 1) % 10);
  assert.ok(!findPii(`ref ${bad}`).some((p) => p.type === 'AADHAAR'));
});

test('property: mask -> AI quotes -> unmask restores the exact original span, 2,000 random cases', () => {
  let seed = 42;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const fillers = ['need a site', 'with booking', 'ASAP please', 'नमस्ते', 'jaldi chahiye', 'and', '₹50,000', '3 pages', 'by Friday'];
  const values = [...MUST_HIDE, 'x@y.co', '+44 20 7946 0958'];
  for (let iter = 0; iter < 2000; iter++) {
    const parts = [];
    for (let i = 0; i < 4 + rnd(8); i++) parts.push(rnd(3) === 0 ? values[rnd(values.length)] : fillers[rnd(fillers.length)]);
    const original = parts.join(' ');
    const pii = findPii(original);
    const masked = maskText(original, pii);
    assert.equal(unmaskDeep(masked, pii), original, 'whole-text round trip');
    // The model quotes a contiguous run of words from the masked text; unmasking gives the original run.
    const words = masked.split(' ');
    const a = rnd(words.length);
    const b = a + 1 + rnd(words.length - a);
    const quote = unmaskDeep(words.slice(a, b).join(' '), pii);
    const at = original.indexOf(quote);
    assert.ok(at >= 0, `quote not found in original: ${quote}`);
    assert.equal(original.slice(at, at + quote.length), quote);
  }
});

test('/analyse pipeline: no masked value appears in any request sent to the AI provider', async () => {
  const prompts = [];
  const rules = createRulesProvider(SAMPLE, { domain: 'web_dev' });
  const provider = {
    name: 'recorder',
    model: 'recorder',
    async generateJson(args) {
      prompts.push(JSON.stringify({ system: args.system, prompt: args.prompt }));
      return rules.generateJson(args);
    },
  };
  const result = await analyzeRequest(SAMPLE, { provider, mode: 'rules', domain: 'web_dev' });
  assert.ok(prompts.length >= 1);
  for (const p of prompts) for (const v of MUST_HIDE) assert.ok(!p.includes(v), `AI request contained ${v.slice(0, 8)}…`);
  assert.ok(result.validation.warnings.some((w) => /masked before the AI call/.test(w)));
  // Values never appear in the warning itself.
  for (const w of result.validation.warnings) for (const v of MUST_HIDE) assert.ok(!w.includes(v));
});

test('ReDoS: masking 20,000 characters of adversarial input stays fast', () => {
  const inputs = ['a'.repeat(20000), '1 '.repeat(10000), 'A'.repeat(19999) + '!', ('x@' + 'a.'.repeat(50)).repeat(150), '-'.repeat(20000), ('eyJ' + 'a'.repeat(30) + '.').repeat(500)];
  for (const s of inputs) {
    const t = performance.now();
    findPii(s);
    assert.ok(performance.now() - t < 200, `slow on input starting ${JSON.stringify(s.slice(0, 12))}`);
  }
});

test('findPiiIn: a phone number at the end of one text does not run into the next text', async () => {
  const { findPiiIn } = await import('../src/ai/pii.js');
  const pii = findPiiIn('Reach me at +91 98765 43210.', [['3 pages max', 'Home, About']]);
  assert.deepEqual(pii.map((p) => p.value), ['+91 98765 43210']);
});
