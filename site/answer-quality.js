// Answer quality check for the client answer link (loaded before answer-link.js).
//
// Why: every answer a client sent used to become "Answers an open question". Accepting a non-answer
// ("idk", "asdf", "ASAP" for a date) then confirmed the point and raised the readiness score.
// This check marks such answers "unusable": the freelancer cannot accept them, only ask again.
//
// How: the text is cleaned (invisible characters, look-alike letters, spaced-out letters, filler words),
// then known non-answer phrases are consumed from the start ("idk, you decide" = two phrases). The answer is
// blocked only if nothing real is left. Anything with real content ("Not sure about colours, but 5 pages")
// passes and the freelancer decides. Short real answers ("No", "Ji", "Abhi", "Noooo", "5") always pass.
(function () {
  'use strict';

  // Invisible characters used to dodge word checks: zero-width space/joiners, word joiner, BOM, soft hyphen.
  const INVISIBLE = /[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
  // Cyrillic and Greek letters that look like Latin ones (BriefReady's users write English, Hinglish, Hindi, Marathi).
  const CONFUSABLE = {
    а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', к: 'k', м: 'm', т: 't', н: 'h', в: 'b', ӏ: 'l',
    α: 'a', ε: 'e', ο: 'o', ρ: 'p', τ: 't', υ: 'u', ι: 'i', κ: 'k', ν: 'v', ı: 'i',
  };

  // Words and phrases that carry no answer on their own. Removed before matching.
  const FILLER_PHRASES = /\b(right now|for now|at all|as of now|to be honest|for sure|i guess|i think|sorry|ok so|okay so)\b/g;
  const FILLER_WORDS = new Set([
    'bro', 'bhai', 'yaar', 'yar', 'sir', 'madam', 'maam', "ma'am", 'ji', 'please', 'pls', 'plz', 'yet', 'really', 'honestly',
    'tbh', 'lol', 'haha', 'hehe', 'abhi', 'currently', 'actually', 'exactly', 'man', 'dude', 'buddy', 'just', 'well', 'um', 'uh', 'umm', 'uhh',
    'hai', 'hain', 'hoon', 'hu', 'ho', 'toh', 'though', 'and', 'aur', 'or', 'ya', 'but',
    'यार', 'भाई', 'जी', 'अभी', 'है', 'हैं', 'तो', 'और', 'पण', 'आणि', 'बरं',
  ]);

  // Phrases that do not answer anything. Matched at the start of what is left, repeatedly.
  const NON_ANSWER = [
    "i (?:do ?n[o']?t|dont|don't|dnt) know", "(?:do ?n[o']?t|dont|don't|dnt) know", 'idk', 'idc', 'dunno', 'donno', 'dono know', 'not now', 'no comments?', 'i have no (?:idea|clue)', 'no (?:idea|clue)',
    "(?:i(?:'| a)?m )?(?:not sure|unsure)", 'not decided', "(?:have|haven't|havent|have not) decided", 'not (?:yet )?(?:decided|finali[sz]ed|fixed)',
    '(?:you|u) (?:can |may )?(?:decide|choose|pick|tell me|tell|suggest|see|figure (?:it )?out)', 'up to (?:you|u)', 'your (?:call|choice|wish)',
    '(?:as|whatever) (?:you|u) (?:wish|like|want|think|feel|see fit|prefer)', 'whatever', 'anything', 'any', 'whichever', 'anyone', 'koi bhi',
    'tbd', 'tbc', 'to be (?:decided|confirmed)', 'later', 'baad', 'soon i will tell',
    "(?:i(?:'| wi)?ll|i will|will|we(?:'| wi)?ll) (?:tell|confirm|decide|share|update|let (?:you|u) know|get back)(?: to (?:you|u))?(?: (?:later|soon|tomorrow))?",
    '(?:let|lemme) (?:you|u|me) know(?: later)?', 'ask (?:me )?later', 'check later', 'will see', "we'll see", 'lets see', "let's see", 'see later',
    'h+m+', 'test', 'asdf', 'qwerty', 'hello', 'hi', 'hey', 'nothing to say', 'no comment',
    // Hinglish (Latin script)
    '(?:mujhe|mujhko|mereko|muje|hume|humein|hamein) (?:nahi|nahin|nhi|nai) (?:pata|pta|patha|maloom|malum|maaloom)',
    '(?:pata|pta|patha|maloom|malum|maaloom) (?:nahi|nahin|nhi|nai|ni)', '(?:nahi|nahin|nhi|nai|ni) (?:pata|pta|maloom|malum)',
    'kuch+h? (?:bhi|bi)(?: (?:chalega|chalta(?: hai)?|chalega na|chal jayega))?', 'jo (?:aapko|apko|tumko|tumhe|aap ko) (?:theek|thik|sahi|accha|acha|achha) lage',
    '(?:aap|ap|tum) (?:hi )?(?:decide|dekh|tay|tey) (?:karo|kar lo|lo|kijiye|kar lijiye|kar do)',
    '(?:aap|ap|tum) (?:hi )?(?:batao|bataiye|bataye|dekh lo|bolo)', '(?:baad|bad) (?:mein|me|mai|men)',
    '(?:bataunga|bataungi|batata hoon|batati hoon|batata hu|batati hu|bata dunga|bata dungi|batayenge|batate hain|bataenge)',
    'dekhte (?:hain|he|hai)', 'soch (?:ke|kar) (?:batata|batati|bataunga|bataungi)(?: (?:hoon|hu))?', 'pakka nahi', 'decide nahi kiya',
    // Marathi (Latin script)
    '(?:mala )?(?:mahit|mahiti|maahit) nahi', 'kahihi(?: chalel)?', 'nantar (?:sangto|sangte|sangen|sangu)', 'tumhi (?:tharva|bagha)',
    // Hindi and Marathi (Devanagari)
    '(?:मुझे |मुझको |हमें )?(?:पता|मालूम) नहीं?', '(?:मुझे |मुझको |हमें )?नहीं? (?:पता|मालूम)', 'कुछ भी(?: चलेगा)?', 'बाद में', '(?:बताऊंगा|बताऊँगा|बताएंगे|बताती हूं|बताता हूं|बताऊंगी|बताऊँगी)',
    '(?:आप|तुम) (?:ही )?(?:तय|देख) (?:करो|करें|लो|लीजिए)', '(?:आप|तुम) (?:ही )?(?:बताओ|बताइए)',
    '(?:मला )?(?:माहित|माहीत|माहिती) नाही', 'काहीही(?: चालेल)?', 'नंतर(?: (?:सांगतो|सांगते|सांगेन|सांगू))?', 'तुम्ही (?:ठरवा|बघा)',
  ];
  const VAGUE = {
    timeline: [
      'asap', 'as soon as possible', 'soon', 'very soon', 'quickly', 'quick', 'fast', 'urgent', 'urgently', 'immediately', 'jaldi', 'jald(?:i)? se jald(?:i)?',
      'jitna jaldi ho sake', 'jaldi se jaldi', 'जल्दी', 'जल्द से जल्द', 'लवकर', 'whenever(?: possible| you can| u can)?', 'when(?:ever)? (?:you|u) can',
      'notapplicable', 'any ?time', 'flexible', 'no rush', 'as early as possible', 'early as possible', 'soon ?ish', 'no hurry', 'at the earliest', 'earliest', 'whenever its ready', "whenever it's ready", 'koi jaldi nahi',
    ],
    budget: [
      'flexible', 'negotiable', '(?:it )?depends', 'reasonable', 'affordable', 'as per market', 'market rate', 'whatever it costs', 'open', 'not fixed',
      'budget friendly', 'within budget', 'tell me your price', 'as per (?:your )?quote', 'your quote', 'quote me', 'jo bhi ho', 'chalega',
      'notapplicable', 'low', 'low budget', 'cheap', 'minimum', 'minimal', 'less', 'kam',
    ],
  };

  // Longest first, so "jaldi se jaldi" is consumed whole rather than stopping after "jaldi".
  const alt = (list) => list.slice().sort((a, b) => b.length - a.length).join('|');
  const NON_ANSWER_RE = new RegExp(`^(?:${alt(NON_ANSWER)})(?= |$)`);
  const VAGUE_RE = Object.fromEntries(Object.entries(VAGUE).map(([k, v]) => [k, new RegExp(`^(?:${alt(v)})(?= |$)`)]));
  const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890'];
  const REAL_SHORT = new Set(['no', 'yes', 'ok', 'okay', 'sure', 'nope', 'yep', 'yeah', 'yup', 'haan', 'han', 'ha', 'nahi', 'nai', 'na', 'done', 'fine', 'good', 'great']);

  const REASONS = {
    empty: 'The client left this blank.',
    no_content: 'The answer has no words or numbers in it.',
    non_answer: 'The client did not answer this (for example "not sure", "you decide" or "later").',
    gibberish: 'The answer looks like random typing, not an answer.',
    echo: 'The client repeated the question instead of answering it.',
    vague_timeline: 'A vague word like "ASAP" or "soon" is not a date.',
    vague_budget: 'A vague word like "flexible" is not a budget.',
  };

  function clean(text) {
    let s = String(text ?? '').normalize('NFKC').replace(INVISIBLE, '').toLowerCase();
    s = s.replace(/[\u0131\u0370-\u03FF\u0400-\u04FF]/g, (c) => CONFUSABLE[c] ?? c);
    s = s.replace(/[’‘`´]/g, "'");
    s = s.replace(/\bn\s*[/.]\s*a\b\.?/g, ' notapplicable '); // "n/a", "N.A." (but "Na" alone means "no")
    s = s.replace(/[^\p{L}\p{N}\p{M}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
    // "i d k", "a s a p": a run of single letters is one word.
    s = s.replace(/\b(?:[a-z] ){1,}[a-z]\b/g, (m) => m.replace(/ /g, ''));
    return s;
  }
  function stripFiller(s) {
    return s.replace(FILLER_PHRASES, ' ').split(' ').filter((w) => w && !FILLER_WORDS.has(w)).join(' ');
  }
  const squeeze = (w) => w.replace(/(.)\1{2,}/g, '$1'); // "noooo" -> "no", "yessss" -> "yes"

  /** Remove known phrases from the start, one after another. Returns { rest, kinds }. */
  function consume(s, category) {
    let rest = s;
    const kinds = new Set();
    for (let guard = 0; rest && guard < 40; guard++) {
      const words = rest.split(' ');
      // repeated words ("asap asap") count once
      if (words.length > 1 && words[0] === words[1]) { rest = words.slice(1).join(' '); continue; }
      let m = NON_ANSWER_RE.exec(rest);
      if (m) { kinds.add('non_answer'); rest = rest.slice(m[0].length).trim(); continue; }
      const v = VAGUE_RE[category];
      if (v && (m = v.exec(rest))) { kinds.add(`vague_${category}`); rest = rest.slice(m[0].length).trim(); continue; }
      break;
    }
    return { rest, kinds };
  }

  function isKeyboardRun(w) {
    return w.length >= 3 && KEYBOARD_ROWS.some((row) => row.includes(w) || [...row].reverse().join('').includes(w));
  }
  function isGibberishWord(w) {
    if (/\d/.test(w) || !/^[a-z]+$/.test(w)) return false; // numbers and non-Latin words are never "gibberish"
    if (REAL_SHORT.has(squeeze(w))) return false; // "Noooo", "Yessss"
    if (/(.)\1{3,}/.test(w)) return true; // aaaa
    if (w.length >= 4 && isKeyboardRun(w)) return true; // asdf, qwerty, sdfghj
    if (w.length >= 6 && w.length % 2 === 0 && w.slice(0, w.length / 2) === w.slice(w.length / 2) && isKeyboardRun(w.slice(0, w.length / 2))) return true; // asdasd
    if (w.length >= 5 && !/[aeiouy]/.test(w)) return true; // sdfgh, xcvbn
    return false;
  }
  function isGibberish(s) {
    const words = s.split(' ').filter(Boolean);
    if (!words.length) return false;
    if (words.every(isGibberishWord)) return true;
    const w = words[0];
    return words.length > 1 && new Set(words).size === 1 && isKeyboardRun(w); // "asd asd"
  }

  const result = (ok, code) => (ok ? { ok: true, code: 'ok', reason: '' } : { ok: false, code, reason: REASONS[code] });

  /**
   * Does this text answer the question? ctx: { category, categories, questionText } (all optional).
   * `categories` (or `category`) are the categories of the brief points the question is about; date and budget
   * points also reject vague words. Returns { ok, code, reason }.
   */
  function assessAnswer(text, ctx = {}) {
    const raw = String(text ?? '');
    if (!raw.replace(INVISIBLE, '').trim()) return result(false, 'empty');
    const c = clean(raw);
    if (!c || !/[\p{L}\p{N}]/u.test(c)) return result(false, 'no_content');

    const s = stripFiller(c);
    if (!s) return result(true); // only filler words: a short real reply such as "Ji" or "Abhi"

    const cats = [...new Set([ctx.category, ...(ctx.categories || [])].map((x) => String(x || '').toLowerCase()).filter((x) => VAGUE_RE[x]))];
    for (const cat of cats.length ? cats : ['']) {
      const { rest, kinds } = consume(s, cat);
      if (!rest && kinds.size) {
        if (kinds.has('non_answer')) return result(false, 'non_answer');
        return result(false, [...kinds][0]);
      }
    }
    if (isGibberish(s)) return result(false, 'gibberish');

    const q = stripFiller(clean(ctx.questionText));
    if (q && s === q) return result(false, 'echo');
    return result(true);
  }

  /** Guess what an unlinked question is about from its wording (for date and budget checks). */
  function categoryHint(questionText) {
    const q = String(questionText || '').toLowerCase();
    const out = [];
    if (/\b(when|date|deadline|by when|launch|live|deliver|delivery|timeline|kab)\b|तारीख|कब/.test(q)) out.push('timeline');
    if (/\b(budget|price|cost|pay|amount|rate|fee|kitna)\b|₹|rs\.?|बजट|कीमत/.test(q)) out.push('budget');
    return out;
  }

  /** What to ask instead, shown on the change card and used for the follow-up question. */
  function askInstead(code, fieldTitle) {
    const what = fieldTitle ? `“${fieldTitle}”` : 'this point';
    if (code === 'vague_timeline') return `Ask for an actual date for ${what} (for example "by 20 December").`;
    if (code === 'vague_budget') return `Ask for an amount or range for ${what} (for example "₹40,000 to ₹50,000").`;
    return `Ask the client again about ${what}; this answer does not settle it.`;
  }

  window.__brAnswerQuality = { assessAnswer, askInstead, categoryHint, REASONS };
})();
