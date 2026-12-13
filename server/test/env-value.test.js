// Council F-0012: the security check read an empty GEMINI_API_KEY as the next line's text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { envValue } from '../../scripts/lib/env-value.mjs';

test('an empty key followed by a comment line is empty, not the comment', () => {
  assert.equal(envValue('GEMINI_API_KEY=\n\n# Model used for analysis\nGEMINI_MODEL=x\n', 'GEMINI_API_KEY'), '');
  assert.equal(envValue('GEMINI_API_KEY=   \r\n# next\n', 'GEMINI_API_KEY'), '');
});
test('a real value is read, with or without quotes, and a trailing comment is not part of it', () => {
  assert.equal(envValue('GEMINI_API_KEY=AIzaFAKE0TESTONLY0000000000000000000000\n', 'GEMINI_API_KEY'), 'AIzaFAKE0TESTONLY0000000000000000000000');
  assert.equal(envValue('GEMINI_API_KEY="AIzaFAKE0TESTONLYquoted00000"\n', 'GEMINI_API_KEY'), 'AIzaFAKE0TESTONLYquoted00000');
  assert.equal(envValue('GEMINI_API_KEY=AIzaFAKE0TESTONLYx00000 # mine\n', 'GEMINI_API_KEY'), 'AIzaFAKE0TESTONLYx00000');
});
test('values too short to be a secret are ignored', () => {
  assert.equal(envValue('GEMINI_API_KEY=abc\n', 'GEMINI_API_KEY'), '');
});
