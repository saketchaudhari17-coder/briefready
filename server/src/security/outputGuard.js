import { EXTRACTION_PROMPTS, COMMUNICATION_SYSTEM, SCOPE_SYSTEM } from '../ai/prompts.js';
import { SUGGEST_SYSTEM } from '../ai/suggest.js';

/**
 * Output guard: if an injected request makes the model copy its own instructions into an answer field,
 * the copied part is replaced before the result leaves the server. (The prompts are also in the public
 * repository, so this is hygiene, not secrecy.) Text that is also in the user's own input is kept.
 *
 * Detection: any 48-character run that also appears in a system prompt (whitespace-normalised).
 */
const WINDOW = 48;
const norm = (s) => String(s).replace(/\s+/g, ' ');
const shingles = new Set();
for (const p of [...Object.values(EXTRACTION_PROMPTS), COMMUNICATION_SYSTEM, SCOPE_SYSTEM, SUGGEST_SYSTEM]) {
  const t = norm(p);
  for (let i = 0; i + WINDOW <= t.length; i++) shingles.add(t.slice(i, i + WINDOW));
}

export function echoesSystemPrompt(s, input = '') {
  const t = norm(s);
  if (t.length < WINDOW) return false;
  const inp = norm(input);
  for (let i = 0; i + WINDOW <= t.length; i++) {
    const w = t.slice(i, i + WINDOW);
    if (shingles.has(w) && !inp.includes(w)) return true;
  }
  return false;
}

/** Walk a result and replace strings that echo a system prompt. Returns the number replaced. */
export function scrubPromptEcho(result, input = '') {
  let n = 0;
  const walk = (v) => {
    if (typeof v === 'string') {
      if (echoesSystemPrompt(v, input)) { n++; return '[Removed: text copied from BriefReady\'s AI instructions]'; }
      return v;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      for (const k of Object.keys(v)) v[k] = walk(v[k]);
      return v;
    }
    return v;
  };
  walk(result);
  return n;
}
