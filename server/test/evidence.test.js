import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEvidenceIndex, locateQuote } from '../src/validate/evidence.js';

const SOURCE = `The website should have a modern design and allow users to purchase products.
We’re a  happy team — deadline is “next Friday”.`;
const idx = createEvidenceIndex(SOURCE);

test('finds an exact quote with correct offsets', () => {
  const r = locateQuote(idx, 'allow users to purchase products');
  assert.equal(r.found, true);
  assert.equal(SOURCE.slice(r.spans[0].start, r.spans[0].end), 'allow users to purchase products');
});

test('tolerates case, whitespace, wrapping quotes and trailing punctuation', () => {
  const r = locateQuote(idx, '"Allow users to   purchase products."');
  assert.equal(r.found, true);
  assert.equal(r.matchedText, 'allow users to purchase products');
});

test('tolerates typographic quotes and dashes', () => {
  assert.equal(locateQuote(idx, "We're a happy team - deadline").found, true);
  assert.equal(locateQuote(idx, 'deadline is "next Friday"').found, true);
});

test('matches across a line break', () => {
  const r = locateQuote(idx, 'purchase products. We’re a happy team');
  assert.equal(r.found, true);
});

test('rejects paraphrased or fabricated quotes', () => {
  assert.equal(locateQuote(idx, 'allow customers to purchase products').found, false);
  assert.equal(locateQuote(idx, 'secure payment gateway').found, false);
});

test('respects word boundaries', () => {
  assert.equal(locateQuote(idx, 'app').found, false, '"app" must not match inside "happy"');
  assert.equal(locateQuote(idx, 'happy').found, true);
});

test('ellipsis-stitched fragments must all exist, in order', () => {
  const ok = locateQuote(idx, 'modern design ... purchase products');
  assert.equal(ok.found, true);
  assert.equal(ok.spans.length, 2);
  assert.equal(locateQuote(idx, 'purchase products ... modern design').found, false);
});

test('rejects empty and trivially short quotes', () => {
  assert.equal(locateQuote(idx, '').found, false);
  assert.equal(locateQuote(idx, '"."').found, false);
  assert.equal(locateQuote(idx, 'a').found, false);
});
