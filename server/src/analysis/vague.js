/**
 * Deterministic vague-wording lexicon (English, Hindi and Hinglish), shared by the AI-free quick check
 * (ai/providers/rules.js) and the honesty pass (analysis/honesty.js).
 *
 * The AI judges vagueness in context (prompt v3: "Use simple HTML" is a clear constraint, "a simple
 * website" is vague). This list is only used where no AI judgement exists (the quick check) or to
 * tidy text the AI wrote freely (titles), so it errs on the side of wording that is vague in
 * nearly every project request.
 */

/**
 * [regex source, decision field, what to ask, guard]
 * guard = true: vague in nearly every request, so on the website path the live analysis also flags it when
 * the AI did not (analysis/completeness.js addVagueWordGuard). Context-dependent words ("clean", "fresh",
 * "bold", "some") are left to the AI.
 */
export const VAGUE_TERMS = [
  // Design and feel
  ['modern', 'design_direction', 'What does "modern" look like to you? Please share 2-3 examples you like.', true],
  ['premium|luxury|luxurious|high[- ]end|classy', 'design_direction', 'Which brands or examples show the premium look you have in mind?', true],
  ['professional(?:-looking)?', 'design_direction', 'What would make it look professional to you? Any examples or brand guidelines?', true],
  ['clean|sleek|minimal(?:ist)?|elegant|stylish', 'design_direction', 'Can you share examples of the style you mean?'],
  ['aesthetic|beautiful|attractive|eye[- ]catching|nice[- ]looking|good[- ]looking|cute|adorable|playful|quirky', 'design_direction', 'Which examples show the look you want?', true],
  ['cool|trendy|catchy|vibrant|cinematic|dynamic|stunning|amazing|awesome|wow', 'design_direction', 'Can you point to an example of the style you mean?', true],
  ['fresh|bold|energetic', 'design_direction', 'Can you point to an example of the style you mean?'],
  // "like Nike" only after a word naming the thing or its look ("a logo like Nike", "something like Zomato"),
  // so "would like Rahul to..." and "login like Google sign-in" are not flagged.
  ['(?<=(?:site|website|app|logo|design|store|shop|platform|page|portal|video|reel|edit|brand|identity|deck|something|look|looks|feel|feels|exactly|just|similar|style|vibe|one|kuch) )like (?:the |a |an )?(?:big |top )?[A-Z][\\w&\']+(?: [A-Z][\\w&\']+)?', 'design_direction', 'What exactly do you like about that reference: the look, the features, or both?', true],
  ["[A-Z][\\w&']+ (?:jaisa|jaise|jaisi)(?: [A-Z][\\w&']+)?|(?:jaisa|jaise|jaisi) [A-Z][\\w&']+", 'design_direction', 'What exactly do you like about that reference: the look, the features, or both?', true],
  ['achha sa|accha sa|acha sa|badhiya|mast(?: sa)?|zabardast|ekdum [a-z]+|thoda premium|filmy|jhakaas', 'design_direction', 'Could you share an example of the look you have in mind?', true],
  // Scope and features
  // "simple HTML" / "simple static page" name a technology choice, not a vague scope.
  ['simple(?: sa)?(?! (?:html|css|static|php|javascript|js)(?![\\p{L}\\p{N}]))|nothing fancy', 'scope_size', 'What should a "simple" version include, and what can wait?', true],
  ['basic', 'scope_size', 'What should the basic version include, and what can wait?'],
  ['user[- ]friendly|easy to use|intuitive', 'feature_details', 'Who will use it, and what should they be able to do easily?', true],
  ['fast|speedy|lightweight', 'feature_details', 'How fast does it need to be, and on which devices?'],
  ['viral|engaging|(?<!k-)pop(?![- ]?ups?(?![\\p{L}]))', 'feature_details', 'What result would count as success for you?', true],
  ['a few|some|several|a couple of|multiple', 'scope_size', 'How many exactly?'],
  ['etc\\.?|and so on|and more', 'scope_size', 'What else is included beyond the items listed?'],
  // Time
  ['asap|a\\.s\\.a\\.p\\.?|as soon as possible|urgent(?:ly)?|right away|immediately', 'deadline', 'What is the exact date you need it by, and why that date?', true],
  ['quick(?:ly)?(?![- ](?:links?|view|start|actions?|menu|questions?|note|call|chat|look|update|reply|reference|guide|tour|search|filters?|add|access|checkout|buy))|fast turnaround|soon|sometime(?: this| next)? (?:week|month)', 'deadline', 'What date do you need it by?', true],
  ['jaldi|jitna jaldi(?: ho sake)?|jaldi se', 'deadline', 'Kis date tak chahiye? (What exact date do you need it by?)', true],
  ['deadline (?:is )?flexible|no rush|whenever', 'deadline', 'Is there a date it must be ready by?'],
  // Money
  ['cheap|affordable|low[- ]cost|reasonable (?:price|budget)|budget (?:is )?(?:tight|flexible|limited)|tight budget|small budget', 'budget', 'What budget range do you have in mind?', true],
  ['budget kam(?: hai)?|sasta|kam budget', 'budget', 'Budget range kya hai? (What budget range do you have in mind?)', true],
];

const COMPILED = VAGUE_TERMS.map(([src, field, question, guard = false]) => ({
  re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${src})(?![\\p{L}\\p{N}])`, src.includes('[A-Z]') ? 'gu' : 'giu'),
  field,
  question,
  guard,
}));

/** Every vague phrase in the text, in order, with exact offsets (no overlaps; longer match wins). */
export function findVagueTerms(text) {
  const hits = [];
  for (const t of COMPILED) {
    t.re.lastIndex = 0;
    for (const m of text.matchAll(t.re)) hits.push({ start: m.index, end: m.index + m[0].length, quote: m[0], field: t.field, question: t.question, guard: t.guard });
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const h of hits) if (!out.length || h.start >= out[out.length - 1].end) out.push(h);
  return out;
}

/** Single words that are vague in nearly any project title ("Modern Website Project"). */
export const TITLE_VAGUE_WORDS = new Set([
  'modern', 'premium', 'luxury', 'luxurious', 'professional', 'clean', 'sleek', 'minimal', 'minimalist', 'elegant', 'stylish',
  'aesthetic', 'beautiful', 'attractive', 'cute', 'cool', 'trendy', 'stunning', 'fresh', 'vibrant', 'bold', 'dynamic', 'cinematic', 'simple', 'basic',
  'quick', 'fast', 'urgent', 'viral', 'catchy', 'nice',
]);
