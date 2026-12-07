// BriefReady 3D desk section: a scroll-driven walkthrough of how a request becomes a brief (see docs/desk-3d.md).
// This file builds the section and the captions and turns scrolling into one progress value (0..1).
// The Three.js scene (desk3d-scene.js) is loaded only when the section is near the screen.
// Without WebGL, or when the visitor prefers reduced motion, the earlier video section loads instead.

const CHAPTERS = [
  { from: 0.0, to: 0.18, n: '01', title: 'The request, as it arrived.',
    body: 'A client’s message lands on the desk exactly as written. Stated points, vague words and clashes are marked in place, so everything that follows can be traced back to these words.' },
  { from: 0.18, to: 0.36, n: '02', title: 'Contact details are masked first.',
    body: 'Emails and phone numbers are replaced with EMAIL_1 and PHONE_1 before any text reaches the AI, and restored only on your screen.' },
  { from: 0.36, to: 0.58, n: '03', title: 'No quote, no confirmation.',
    body: 'A point is confirmed only when its exact words are found in the request. A claim with nothing to quote is set aside for review, never added to the brief.' },
  { from: 0.58, to: 0.76, n: '04', title: 'Contradictions stay open.',
    body: '“Live in 3 days” and “a 2-week approval process” cannot both hold. Both sides are shown and held open; BriefReady never picks one for you.' },
  { from: 0.76, to: 1.01, n: '05', title: 'A brief you can send.',
    body: 'The brief uses confirmed points only. Everything else reads To be confirmed, with the questions to ask the client.', cta: 'Try it on your request' },
];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function webglOk() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

function loadFallback() {
  // The earlier Blender video section (engine-scroll.js) places itself before "How it works".
  if (document.querySelector('script[src="/engine-scroll.js"]')) return;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/engine-scroll.css';
  document.head.append(css);
  const js = document.createElement('script');
  js.src = '/engine-scroll.js';
  document.head.append(js);
}

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveData = navigator.connection && navigator.connection.saveData;

if (reduce || saveData || !webglOk()) {
  loadFallback();
} else {
  start();
}

function build() {
  const section = el('section', 'br-desk');
  section.id = 'desk-story';
  section.setAttribute('aria-label', 'How BriefReady turns a request into a brief');
  const stage = el('div', 'br-desk-stage');
  const canvas = el('canvas', 'br-desk-canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const loading = el('div', 'br-desk-loading', 'Setting out the desk…');
  const rail = el('ol', 'br-desk-rail');
  rail.setAttribute('aria-hidden', 'true');
  const caps = CHAPTERS.map((c, i) => {
    const li = el('li');
    li.append(el('span', 'n', c.n), el('span', 't', ['Request', 'Privacy', 'Quotes', 'Conflicts', 'Brief'][i]));
    rail.append(li);
    const card = el('article', 'br-desk-cap');
    card.append(el('p', 'br-desk-num', `${c.n} / 05`), el('h3', null, c.title), el('p', 'br-desk-body', c.body));
    if (c.cta) {
      const b = el('button', 'br-desk-cta', c.cta);
      b.type = 'button';
      b.addEventListener('click', () => {
        const box = document.querySelector('main textarea');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (box) setTimeout(() => box.focus({ preventScroll: true }), 500);
      });
      card.append(b);
    }
    stage.append(card);
    return { card, li };
  });
  const bar = el('div', 'br-desk-progress');
  const fillBar = el('span');
  bar.append(fillBar);
  bar.setAttribute('aria-hidden', 'true');
  stage.append(canvas, loading, rail, bar);
  // The captions are moved after the canvas so they paint on top.
  caps.forEach((c) => stage.append(c.card));
  section.append(stage);
  return { section, canvas, loading, caps, fillBar };
}

function start() {
  const ui = build();
  const { section, canvas, loading, caps, fillBar } = ui;
  let desk = null;
  let loadingScene = false;
  let target = 0;
  let shown = -1;
  let current = 0;
  let last = 0;
  let running = false;
  let inView = false;
  let dirtySize = true;

  const progress = () => {
    const r = section.getBoundingClientRect();
    const total = r.height - window.innerHeight;
    return total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
  };

  function captions(p) {
    const active = CHAPTERS.findIndex((c) => p >= c.from && p < c.to);
    caps.forEach((c, i) => {
      const on = i === active;
      c.card.classList.toggle('is-on', on);
      c.li.classList.toggle('is-on', on);
      c.li.classList.toggle('is-done', i < active);
      if (on) c.card.removeAttribute('inert');
      else c.card.setAttribute('inert', '');
    });
    fillBar.style.transform = `scaleX(${p})`;
  }

  function resize() {
    if (!desk) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w && h) desk.setSize(w, h);
    dirtySize = false;
    shown = -1;
  }

  function tick(now) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    target = progress();
    // Damped toward the scroll position: the same feel at any frame rate, and it always lands exactly.
    current += (target - current) * (1 - Math.exp(-dt / 0.11));
    if (Math.abs(target - current) < 0.0004) current = target;
    captions(current);
    if (desk) {
      if (dirtySize) resize();
      if (current !== shown) {
        desk.update(current);
        desk.render();
        shown = current;
      }
    }
    if (inView && (current !== target || shown !== current)) requestAnimationFrame(tick);
    else { running = false; last = 0; }
  }
  const kick = () => {
    if (!running && inView) { running = true; requestAnimationFrame(tick); }
  };

  async function loadScene() {
    if (loadingScene) return;
    loadingScene = true;
    try {
      const mod = await import('/desk3d-scene.js');
      desk = await mod.createDesk({ canvas, onProgress: (f) => { loading.textContent = `Setting out the desk… ${Math.round(f * 100)}%`; } });
      section.classList.add('is-ready');
      dirtySize = true;
      shown = -1;
      kick();
    } catch (e) {
      console.warn('BriefReady desk: 3D scene failed, showing the video section instead.', e);
      section.remove();
      loadFallback();
    }
  }

  new IntersectionObserver(([e]) => { if (e.isIntersecting) loadScene(); }, { rootMargin: '900px 0px' }).observe(section);
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; kick(); }).observe(section);
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', () => { dirtySize = true; kick(); }, { passive: true });
  captions(0);

  // Keep the section just before "How it works" while the landing view is shown; remove it otherwise.
  function place() {
    const how = document.getElementById('how');
    if (!how) {
      if (section.isConnected) section.remove();
      return;
    }
    if (section.nextElementSibling !== how) how.parentNode.insertBefore(section, how);
  }
  // The header's "How It Works" button points at the hidden #how section; send it here.
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('header button, header a');
    if (!b || !/how it works/i.test(b.textContent) || !section.isConnected) return;
    e.preventDefault();
    e.stopPropagation();
    window.scrollTo({ top: section.getBoundingClientRect().top + window.scrollY, behavior: 'smooth' });
  }, true);
  const root = document.getElementById('root') || document.body;
  new MutationObserver((list) => {
    if (list.every((m) => section.contains(m.target))) return;
    place();
  }).observe(root, { childList: true, subtree: true });
  place();
}
