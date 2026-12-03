/**
 * Evidence verification: proves that a quotation really exists in the
 * original request and returns its exact character offsets so the UI can
 * highlight it.
 *
 * Matching tolerates only formatting noise that does not change meaning:
 * letter case, runs of whitespace/newlines, typographic quotes/dashes and
 * wrapping quotation marks / trailing punctuation added by the model.
 * It never tolerates changed, added or reordered words.
 */

const CHAR_MAP = {
  '‘': "'", '’': "'", '‚': "'", '‛': "'", '′': "'",
  '“': '"', '”': '"', '„': '"', '‟': '"', '″': '"',
  '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '―': '-', '−': '-',
  ' ': ' ', ' ': ' ', ' ': ' ',
};

const ALNUM = /[\p{L}\p{N}]/u;

/**
 * Normalise text and keep a map from each normalised character back to its
 * index in the original string.
 */
export function normalizeWithMap(text) {
  let norm = '';
  const map = [];
  let lastWasSpace = true; // drops leading whitespace
  for (let i = 0; i < text.length; i++) {
    let ch = text[i];
    if (ch === '…') {
      // Ellipsis character -> "..."
      for (const c of '...') {
        norm += c;
        map.push(i);
      }
      lastWasSpace = false;
      continue;
    }
    ch = CHAR_MAP[ch] ?? ch;
    if (/\s/.test(ch)) {
      if (!lastWasSpace) {
        norm += ' ';
        map.push(i);
        lastWasSpace = true;
      }
      continue;
    }
    const lower = ch.toLowerCase();
    for (const c of lower) {
      norm += c;
      map.push(i);
    }
    lastWasSpace = false;
  }
  if (norm.endsWith(' ')) {
    norm = norm.slice(0, -1);
    map.pop();
  }
  return { norm, map };
}

function cleanQuote(quote) {
  let q = normalizeWithMap(String(quote ?? '')).norm;
  // Strip wrapping quotation marks and trailing sentence punctuation added by the model.
  for (;;) {
    const before = q;
    q = q.replace(/^["'`\s]+/, '').replace(/["'`\s]+$/, '');
    q = q.replace(/[.,;:!?]+$/, '');
    if (q === before) break;
  }
  return q;
}

function findSegment(norm, segment, fromIndex) {
  const needsStartBoundary = ALNUM.test(segment[0]);
  const needsEndBoundary = ALNUM.test(segment[segment.length - 1]);
  let idx = norm.indexOf(segment, fromIndex);
  while (idx !== -1) {
    const before = norm[idx - 1];
    const after = norm[idx + segment.length];
    const startOk = !needsStartBoundary || !before || !ALNUM.test(before);
    const endOk = !needsEndBoundary || !after || !ALNUM.test(after);
    if (startOk && endOk) return idx;
    idx = norm.indexOf(segment, idx + 1);
  }
  return -1;
}

/**
 * Prepare a source text once for many lookups.
 */
export function createEvidenceIndex(source) {
  const { norm, map } = normalizeWithMap(source);
  return { source, norm, map };
}

/**
 * Locate a quote in the source.
 * @returns {{ found: boolean, quote: string, spans: {start:number,end:number}[], matchedText?: string, reason?: string }}
 */
export function locateQuote(index, quote) {
  const original = String(quote ?? '');
  const cleaned = cleanQuote(original);
  if (!cleaned) return { found: false, quote: original, spans: [], reason: 'empty quote' };

  // Models sometimes stitch fragments with an ellipsis. Each fragment must exist, in order.
  const segments = cleaned
    .split('...')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length === 0) return { found: false, quote: original, spans: [], reason: 'empty quote' };

  const alnumCount = (cleaned.match(/[\p{L}\p{N}]/gu) || []).length;
  if (alnumCount < 2) return { found: false, quote: original, spans: [], reason: 'quote too short' };

  const spans = [];
  let from = 0;
  for (const seg of segments) {
    const idx = findSegment(index.norm, seg, from);
    if (idx === -1) {
      return { found: false, quote: original, spans: [], reason: 'not found in the original request' };
    }
    const start = index.map[idx];
    const end = index.map[idx + seg.length - 1] + 1;
    spans.push({ start, end });
    from = idx + seg.length;
  }

  const matchedText = spans.map((s) => index.source.slice(s.start, s.end)).join(' … ');
  return { found: true, quote: original, spans, matchedText };
}
