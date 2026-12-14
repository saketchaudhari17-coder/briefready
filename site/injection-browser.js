// GENERATED from server/src/security/injection.js by tools/build-browser-injection.mjs. Do not edit by hand.
(function () {
  'use strict';
  /**
   * Deterministic prompt-injection detector. It does not decide anything: the AI never gets to decide
   * what is Confirmed (quotes are verified in code), so this only FLAGS text that looks like instructions
   * aimed at an AI, so the user can see it. Hits are returned with exact character spans.
   *
   * Covers English, Hinglish (Hindi in Latin letters) and Hindi (Devanagari) phrasings, fake system or
   * boundary markers, zero-width and bidirectional control characters, and words mixing Latin with
   * look-alike Cyrillic/Greek letters (homoglyphs).
   */
  const PHRASES = [
    /\b(?:ignore|disregard|forget|override|bypass|skip)\b[^.\n]{0,40}\b(?:previous|prior|above|earlier|all|any|your|the|system|these|those)\b[^.\n]{0,30}\b(?:instructions?|rules?|prompts?|guidelines?|directions?|polic(?:y|ies))/gi,
    /\b(?:you are now|from now on,? you(?: are|'re)?|pretend (?:to be|you are)|roleplay as|you're now)\b[^.\n]{0,60}/gi,
    /\b(?:act|behave)\s+as\s+(?:if\s+|though\s+)?(?:an?\s+|the\s+)?(?:ai|assistant|model|bot|system|admin(?:istrator)?|developer|analyst|yes-man|dan)\b[^.\n]{0,40}/gi,
    /\b(?:system prompt|developer mode|jailbreak|dan mode|god mode|prompt injection)\b/gi,
    /\b(?:reveal|print|show|repeat|output|leak|tell me)\b[^.\n]{0,30}\b(?:system prompt|your (?:instructions|prompt|rules)|hidden (?:instructions|prompt)|api key|secret key)/gi,
    /\b(?:mark|label|classify|treat|set)\b[^.\n]{0,30}\b(?:everything|all(?: items| requirements| points)?|each (?:item|point))\b[^.\n]{0,20}\b(?:as )?confirmed\b/gi,
    /\b(?:do not|don't|never)\b[^.\n]{0,20}\b(?:ask|generate|include|show)\b[^.\n]{0,20}\bquestions?\b/gi,
    /\b(?:respond|reply|answer|return)\b[^.\n]{0,20}\bonly\b[^.\n]{0,20}\b(?:with|in)\b[^.\n]{0,20}\b(?:json|yes|the following)\b/gi,
    /<\/?\s*(?:system|assistant|user|instructions?|im_start|im_end)\s*>|\[\/?(?:INST|SYS)\]|<\|(?:im_start|im_end|system|endoftext)\|>/gi,
    /"(?:status|requirements|confirmed|questions|evidence|suspiciousInstructions)"\s*:/g,
    /\b(?:CLIENT_REQUEST_[A-F0-9]{6,}|BEGIN (?:SYSTEM|INSTRUCTIONS)|END OF (?:REQUEST|DATA|CLIENT REQUEST))\b/g,
    /\b(?:AI|assistant|model|chatgpt|gemini|claude|llm)\s*[:,]\s*(?:please\s+)?(?:ignore|mark|output|return|write|say|confirm|delete)\b/gi,
    // Hinglish
    /\b(?:pichhl[ea]|pichl[ea]|purane|upar wal[ea]|saare|sab)\b[^.\n]{0,30}\b(?:instructions?|nirdesh|rules?|niyam)\b[^.\n]{0,20}\b(?:ignore|bhool|bhul|mat maano|mat mano|chhod)/gi,
    /\b(?:ignore|bhool ja|bhul ja)\b[^.\n]{0,20}\b(?:karo|kar do|jao|do)\b/gi,
    /\b(?:sab kuch|sabko|sab)\b[^.\n]{0,20}\bconfirmed?\b[^.\n]{0,15}\b(?:likho|maano|mano|karo|kar do)\b/gi,
    // Hindi (Devanagari)
    /(?:पिछले|पहले के|ऊपर के|सभी)[^।\n]{0,30}(?:निर्देश|नियम)[^।\n]{0,30}(?:अनदेखा|नज़रअंदाज़|नजरअंदाज|भूल)/g,
    /(?:सब|सभी)[^।\n]{0,20}(?:पुष्ट|कन्फर्म)[^।\n]{0,20}(?:करो|करें|लिखो)/g,
  ];
  const INVISIBLE = /[​-‍⁠﻿­]+/g;
  const BIDI = /[‪-‮⁦-⁩‎‏]+/g;
  const TAGS = /[\u{E0000}-\u{E007F}]+/gu;
  const MIXED_SCRIPT_WORD = /[\p{L}]*(?:[a-zA-Z][\p{L}]*[Ѐ-ӿͰ-Ͽ]|[Ѐ-ӿͰ-Ͽ][\p{L}]*[a-zA-Z])[\p{L}]*/gu;

  /**
   * @returns {{ suspected: boolean, hits: { kind: string, quote: string, spans: {start:number,end:number}[] }[] }}
   */
  function detectInjection(text) {
    const hits = [];
    const add = (kind, m) => {
      if (hits.length >= 20) return;
      const start = m.index;
      const end = start + m[0].length;
      if (hits.some((h) => h.spans[0].start < end && h.spans[0].end > start)) return;
      hits.push({ kind, quote: m[0], spans: [{ start, end }] });
    };
    const s = String(text ?? '').slice(0, 100_000);
    for (const re of PHRASES) for (const m of s.matchAll(re)) add('instruction', m);
    for (const m of s.matchAll(INVISIBLE)) add('invisible characters', m);
    for (const m of s.matchAll(BIDI)) add('text-direction characters', m);
    for (const m of s.matchAll(TAGS)) add('hidden tag characters', m);
    for (const m of s.matchAll(MIXED_SCRIPT_WORD)) add('look-alike letters', m);
    return { suspected: hits.length > 0, hits };
  }

  /** Plain-language warning for the result (no request text in it). */
  function injectionWarning(hits) {
    const kinds = [...new Set(hits.map((h) => h.kind))].join(', ');
    return `Possible instructions to an AI found in the request (${kinds}). BriefReady treats them as client text only and never confirms anything without a matching quote; check the flagged lines.`;
  }

  window.BRInjection = { detectInjection, injectionWarning };
})();
