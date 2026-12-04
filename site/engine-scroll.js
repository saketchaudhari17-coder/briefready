// BriefReady 3D engine room: a Blender-rendered video (engine_scrub.mp4) scrubbed by scroll position.
// The page is a pre-built React app, so this section is added next to it without touching the bundle:
// it is placed just before the "How it works" section whenever the landing view is on screen.
(() => {
  'use strict';

  const VIDEO_SRC = '/engine_scrub.mp4';
  const FRAMES = 120;
  const STEPS = ['Ingest', 'Sort', 'Verify', 'Brief'];

  const BEATS = [
    {
      from: 0.0, to: 0.24, side: 'left', tag: '[ 01 // INGESTION ]',
      title: 'A vague request enters the engine.',
      body: 'Paste a chat message or email. The original wording is kept exactly as written, so every point in the brief can be traced back to it.',
    },
    {
      from: 0.24, to: 0.5, side: 'right', tag: '[ 02 // THE SORTING GEARBOX ]',
      title: 'Every point is sorted, never guessed.',
      chips: [
        ['ok', 'CONFIRMED', 'Stated by the client and quoted word for word'],
        ['vague', 'UNCLEAR', 'Vague wording such as “modern” or “ASAP”'],
        ['miss', 'MISSING', 'Decisions the request never makes'],
      ],
    },
    {
      from: 0.5, to: 0.76, side: 'left', tag: '[ 03 // THE DIAL OF TRUTH ]',
      title: 'No quote, no confirmation.',
      body: 'Code checks every confirmed item against the original text. Anything without an exact supporting quote is downgraded, and contradictions are shown to you, never silently resolved.',
    },
    {
      from: 0.76, to: 1.01, side: 'right', tag: '[ 04 // READY TO SEND ]',
      title: 'An editable brief and the questions to ask.',
      body: 'The brief uses only confirmed details; everything else reads “To be confirmed”. Edit it, then copy the brief and the prioritised client questions in one click.',
      cta: 'RUN THE ENGINE ON YOUR REQUEST',
    },
  ];

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function build() {
    const section = el('section', 'br-engine');
    section.id = 'engine-room';
    section.setAttribute('aria-label', 'How the BriefReady engine works');

    const sticky = el('div', 'br-sticky');
    const video = el('video');
    video.src = VIDEO_SRC;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    video.tabIndex = -1;
    sticky.append(video, el('div', 'br-vignette'));

    const readout = el('div', 'br-readout');
    readout.setAttribute('aria-hidden', 'true');
    readout.append('[ ENGINE CYCLE ] ');
    const pct = el('b', null, '000%');
    readout.append(pct, ' · FRAME ');
    const frame = el('b', null, '000');
    readout.append(frame, '/' + FRAMES);
    sticky.append(readout);

    const rail = el('div', 'br-rail');
    rail.setAttribute('aria-hidden', 'true');
    const railItems = STEPS.map((s, i) => rail.appendChild(el('span', null, String(i + 1).padStart(2, '0') + ' ' + s)));
    sticky.append(rail);

    const beats = BEATS.map((b) => {
      const card = el('article', 'br-beat ' + (b.side === 'left' ? 'is-left' : 'is-right'));
      card.append(el('div', 'br-tag', b.tag), el('h3', null, b.title));
      if (b.body) card.append(el('p', null, b.body));
      if (b.chips) {
        const list = el('div', 'br-chips');
        for (const [kind, label, text] of b.chips) {
          const chip = el('div', 'br-chip ' + kind);
          chip.append(el('b', null, label), el('span', null, text));
          list.append(chip);
        }
        card.append(list);
      }
      if (b.cta) {
        const btn = el('button', 'br-cta', b.cta + ' →');
        btn.type = 'button';
        btn.addEventListener('click', () => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          const box = document.querySelector('main textarea');
          if (box) setTimeout(() => box.focus({ preventScroll: true }), 600);
        });
        card.append(btn);
      }
      sticky.append(card);
      return { ...b, card };
    });

    const hint = el('div', 'br-hint', 'SCROLL TO RUN THE ENGINE ↓');
    hint.setAttribute('aria-hidden', 'true');
    sticky.append(hint);
    section.append(sticky);

    // ---- scroll scrubbing
    let target = 0;
    let current = 0;
    let running = false;
    let inView = false;
    let lastStep = -1;
    let lastBeat = -1;

    const progress = () => {
      const rect = section.getBoundingClientRect();
      const total = section.offsetHeight - window.innerHeight;
      return Math.min(1, Math.max(0, -rect.top / (total || 1)));
    };

    function paint(p) {
      const f = Math.round(p * FRAMES);
      pct.textContent = String(Math.round(p * 100)).padStart(3, '0') + '%';
      frame.textContent = String(f).padStart(3, '0');
      hint.style.opacity = p > 0.04 ? '0' : '1';
      const beat = beats.findIndex((b) => p >= b.from && p < b.to);
      if (beat !== lastBeat) {
        beats.forEach((b, i) => {
          b.card.classList.toggle('is-visible', i === beat);
          b.card.toggleAttribute('inert', i !== beat);
        });
        lastBeat = beat;
      }
      const step = Math.min(STEPS.length - 1, Math.floor(p * STEPS.length));
      if (step !== lastStep) {
        railItems.forEach((n, i) => {
          n.classList.toggle('is-active', i === step);
          n.classList.toggle('is-done', i < step);
        });
        lastStep = step;
      }
    }

    const FPS = 60;
    let shownFrame = -1;
    video.addEventListener('seeked', () => {
      if (Math.round(current * FRAMES) !== shownFrame) start();
    });
    let lastTime = 0;
    function tick(now) {
      target = progress();
      const dt = lastTime ? Math.min(0.25, (now - lastTime) / 1000) : 1 / 60;
      lastTime = now;
      current += (target - current) * (1 - Math.exp(-dt / 0.09)); // time-based easing, same feel at any frame rate
      if (Math.abs(target - current) < 0.0005) current = target;
      // Seek only to whole frames, and never queue a new seek while the decoder is still busy.
      const f = Math.round(current * FRAMES);
      if (f !== shownFrame && !video.seeking && video.readyState >= 1) {
        video.currentTime = Math.min(f / FPS + 0.5 / FPS, video.duration - 0.001);
        shownFrame = f;
      }
      paint(current);
      // Keep animating only while easing toward the scroll position; scroll events restart the loop.
      if (current !== target || f !== shownFrame) requestAnimationFrame(tick);
      else {
        running = false;
        lastTime = 0;
      }
    }

    const start = () => {
      if (!running) {
        running = true;
        requestAnimationFrame(tick);
      }
    };

    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) start();
    }).observe(section);
    window.addEventListener('scroll', () => inView && start(), { passive: true });
    window.addEventListener('resize', start, { passive: true });

    // iOS/Safari only render seeked frames of a video that has been "played" once.
    const prime = () => {
      const p = video.play();
      if (p && p.then) p.then(() => video.pause()).catch(() => {});
      window.removeEventListener('touchstart', prime);
      window.removeEventListener('pointerdown', prime);
    };
    window.addEventListener('touchstart', prime, { passive: true, once: true });
    window.addEventListener('pointerdown', prime, { passive: true, once: true });
    video.addEventListener('loadedmetadata', start);

    paint(0);
    return section;
  }

  let section = null;

  // Keep the section just before "How it works" while the landing view is shown; remove it otherwise.
  function place() {
    const how = document.getElementById('how');
    if (!how) {
      if (section && section.isConnected) section.remove();
      return;
    }
    if (!section) section = build();
    if (section.nextElementSibling !== how) how.parentNode.insertBefore(section, how);
  }

  // The header's "How It Works" button pointed at the hidden #how section; send it to the engine room.
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('header button, header a');
    if (!b || !/how it works/i.test(b.textContent) || !section || !section.isConnected) return;
    e.preventDefault();
    e.stopPropagation();
    window.scrollTo({ top: section.getBoundingClientRect().top + window.scrollY, behavior: 'smooth' });
  }, true);

  function boot() {
    const root = document.getElementById('root') || document.body;
    // Ignore mutations inside the engine room itself (its readout changes every frame while scrolling).
    new MutationObserver((list) => {
      if (section && list.every((m) => section.contains(m.target))) return;
      place();
    }).observe(root, { childList: true, subtree: true });
    place();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
