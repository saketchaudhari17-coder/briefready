// Multi-Domain Industry Lens for the pre-built BriefReady app (added without rebuilding the Vite bundle).
//
// 1. Lens pills above the client-request box: Auto-Detect, Web & Dev, Creator & Sponsor, Video Editor,
//    Brand & Design. Picking a lens on an empty box (or one holding a sample) fills in that lens's sample.
// 2. Every analysis request carries the chosen lens ("domain") to the engine. With Auto-Detect the engine
//    names the domain itself. The lens only adds domain checks; it never confirms anything the client
//    did not write (see server/src/ai/lenses.js).
// 3. Stage 1 and Stage 4 show the project type, and Stage 4's title follows the lens
//    (e.g. "Sponsorship deliverables brief").
//
// Loaded as a plain script BEFORE the app bundle so the request hook is in place when the app starts.
(() => {
  'use strict';

  const KEY = 'briefready:lens';
  const DOMAINS = [
    { id: 'auto', label: 'Auto-detect' },
    { id: 'web_dev', label: 'Web & app', sample: 'Build a modern website quickly with 200k budget' },
    {
      id: 'creator',
      label: 'Creator sponsorship',
      sample: 'Loved your feed! Can you post 2 aesthetic reels for our skincare launch next week? We will send free products.',
    },
    { id: 'video_editor', label: 'Video editing', sample: 'Need a dynamic hype recap video from 4 hours of conference footage ASAP.' },
    { id: 'designer', label: 'Brand & design', sample: 'We need a clean, luxury logo and pitch deck for our startup.' },
  ];
  const IDS = DOMAINS.map((d) => d.id);
  // The app's own "Test:" samples count as samples too, so a lens pill may replace them.
  const APP_SAMPLE_STARTS = ['Hi! We run a yoga studio in Pune.', "Hey, we're launching our indie game next month", "Please redesign our restaurant's website"];

  const getLens = () => {
    try {
      const v = localStorage.getItem(KEY);
      return IDS.includes(v) ? v : 'auto';
    } catch {
      return 'auto';
    }
  };
  const setLens = (id) => {
    try {
      localStorage.setItem(KEY, id);
    } catch {}
  };

  // ---- 2. Send the lens with each analysis
  const nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    let nextInit = init;
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url || '';
      const method = (init?.method || 'GET').toUpperCase();
      if (/\/api\/analy[sz]e(\?|$)/.test(url) && method === 'POST' && typeof init?.body === 'string') {
        const body = JSON.parse(init.body);
        if (body && typeof body.text === 'string' && !body.domain) nextInit = { ...init, body: JSON.stringify({ ...body, domain: getLens() }) };
      }
    } catch {
      nextInit = init; // leave the request exactly as the app built it
    }
    return nativeFetch.call(this, input, nextInit);
  };

  // ---- Which analysis is on screen: the app saves the full engine result (with its lens) in each
  // session, and opens a session by reading it. Follow those reads and writes.
  const SESSION_KEY = /^briefready:v1:.+:session:/;
  let shownLens = null;
  const follow = (key, raw) => {
    if (typeof key !== 'string' || !SESSION_KEY.test(key) || typeof raw !== 'string') return;
    try {
      const result = JSON.parse(raw)?.result ?? null;
      // Share the analysis on screen with council-fixes.js (terms guard card).
      if (result && result !== window.__brResult && JSON.stringify(result) !== window.__brResultJson) {
        window.__brResult = result;
        window.__brResultJson = JSON.stringify(result);
        window.dispatchEvent(new CustomEvent('br:result', { detail: result }));
      }
      const lens = result?.lens ?? null;
      if (JSON.stringify(lens) !== JSON.stringify(shownLens)) {
        shownLens = lens;
        schedule();
      }
    } catch {}
  };
  const { getItem, setItem } = Storage.prototype;
  Storage.prototype.getItem = function (key) {
    const raw = getItem.call(this, key);
    if (this === window.localStorage) follow(key, raw);
    return raw;
  };
  Storage.prototype.setItem = function (key, value) {
    setItem.call(this, key, value);
    if (this === window.localStorage) follow(key, String(value));
  };

  // ---- 1. Lens pills above the request box
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  let lastAutoText = '';

  function isSampleText(text) {
    const t = text.trim();
    return !t || t === lastAutoText || DOMAINS.some((d) => d.sample === t) || APP_SAMPLE_STARTS.some((s) => t.startsWith(s));
  }

  function fill(textarea, text) {
    valueSetter.call(textarea, text); // let React see the change as typing
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    lastAutoText = text;
  }

  function choose(id, bar) {
    setLens(id);
    document.querySelectorAll('.br-lens-bar').forEach(paint);
    const sample = DOMAINS.find((d) => d.id === id)?.sample;
    const textarea = bar.__brTextarea;
    if (sample && textarea && isSampleText(textarea.value)) fill(textarea, sample);
  }

  function paint(bar) {
    const current = getLens();
    bar.querySelectorAll('[role="radio"]').forEach((b) => {
      const on = b.dataset.lens === current;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
  }

  function buildBar(textarea) {
    const bar = document.createElement('div');
    bar.className = 'br-lens-bar';
    bar.__brTextarea = textarea;
    const label = document.createElement('span');
    label.className = 'br-lens-label';
    label.id = 'br-lens-label';
    label.textContent = 'Project type';
    const group = document.createElement('div');
    group.className = 'br-lens-pills';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-labelledby', 'br-lens-label');
    group.setAttribute('aria-describedby', 'br-lens-hint');
    for (const d of DOMAINS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'br-lens-pill';
      b.dataset.lens = d.id;
      b.setAttribute('role', 'radio');
      b.textContent = d.label;
      b.addEventListener('click', () => choose(d.id, bar));
      group.appendChild(b);
    }
    // Arrow keys move between pills (radio-group behaviour).
    group.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const i = IDS.indexOf(getLens());
      const next = IDS[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? IDS.length - 1 : 1)) % IDS.length];
      choose(next, bar);
      group.querySelector(`[data-lens="${next}"]`).focus();
    });
    const hint = document.createElement('span');
    hint.className = 'br-lens-hint';
    hint.id = 'br-lens-hint';
    hint.textContent = 'Adds the checks that matter for this kind of work. Picking a type fills in an example if the box is empty.';
    bar.append(label, group, hint);
    paint(bar);
    return bar;
  }

  function attachBars() {
    document.querySelectorAll('textarea#request').forEach((textarea) => {
      const box = textarea.parentElement; // the framed box around the textarea
      if (!box || box.previousElementSibling?.classList.contains('br-lens-bar')) return;
      box.before(buildBar(textarea));
    });
  }

  // Remember the app's own "Test:" samples when they are clicked, so a lens pill may replace them.
  document.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (b && /^Test:/.test(b.textContent.trim())) {
      setTimeout(() => {
        const t = document.querySelector('textarea#request');
        if (t) lastAutoText = t.value.trim();
      }, 0);
    }
  });

  // ---- 3. Domain badge (Stages 1 and 4) and the Stage 4 title
  function badgeText(lens) {
    const how = lens.detectedBy === 'selected' ? '' : ' (detected automatically)';
    // Sentence case, like the rest of the page ("Web & app development").
    const label = String(lens.label).replace(/(?<=[\s-])\p{Lu}(?=\p{Ll})/gu, (c) => c.toLowerCase());
    return `Project type: ${label}${how}`;
  }

  function decorateStages() {
    for (const n of [1, 4]) {
      const header = document.querySelector(`section[aria-labelledby="stage-${n}-title"] > header`);
      if (!header) continue;
      let badge = header.querySelector(':scope > .br-lens-badge');
      if (shownLens) {
        if (!badge) {
          badge = document.createElement('div');
          badge.className = 'br-lens-badge';
          badge.appendChild(document.createElement('span'));
          header.prepend(badge);
        }
        const text = badgeText(shownLens);
        if (badge.firstChild.textContent !== text) badge.firstChild.textContent = text;
      } else if (badge) {
        badge.remove();
      }
    }
    // Stage 4 title: the app's own text node is renamed in place (the app never re-renders this constant title).
    const h2 = document.getElementById('stage-4-title');
    const node = h2 && [...h2.childNodes].find((c) => c.nodeType === Node.TEXT_NODE);
    if (node) {
      if (!h2.dataset.brTitle) h2.dataset.brTitle = node.nodeValue;
      const want = shownLens?.briefTitle ? capitalise(shownLens.briefTitle) : h2.dataset.brTitle;
      if (node.nodeValue !== want) node.nodeValue = want;
    }
  }
  const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ---- Keep everything in place as the app re-renders
  let queued = false;
  function run() {
    if (!queued) return;
    queued = false;
    attachBars();
    decorateStages();
  }
  function schedule() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(run);
      setTimeout(run, 150); // also when the tab is not painting (background tab)
    }
  }
  function boot() {
    const root = document.getElementById('root') || document.body;
    new MutationObserver((list) => {
      const room = document.getElementById('engine-room');
      if (list.every((m) => (room && room.contains(m.target)) || m.target.closest?.('.br-lens-bar, .br-lens-badge'))) return;
      schedule();
    }).observe(root, { childList: true, subtree: true });
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
