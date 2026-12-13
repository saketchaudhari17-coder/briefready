// BriefReady 3D desk section: a scroll-driven walkthrough of how a request becomes a brief (see docs/desk-3d.md).
// This file builds the section, the captions and the controls, and turns scrolling into one progress value (0..1).
// The Three.js scene (desk3d-scene.js) is loaded only when the section is near the screen, or when the
// "Reviewing the request" dialog borrows the desk (window.BRDesk.borrow, used by reviewing.js).
// Without WebGL, or when the visitor prefers reduced motion, the earlier video section loads instead.

// Scroll progress (0..1) is split into six chapters. The 3D scene keeps its own five-chapter story time;
// the "Questions" chapter holds that time still while the camera goes to the phone (see toStory / askOf).
const ASK = [0.64, 0.80];          // the Questions chapter, in scroll progress
const STORY_AT_ASK = 0.76;         // story time when it starts (the end of Check)
const toStory = (p) => (p < ASK[0] ? (p * STORY_AT_ASK) / ASK[0] : p < ASK[1] ? STORY_AT_ASK : STORY_AT_ASK + ((p - ASK[1]) * (1 - STORY_AT_ASK)) / (1 - ASK[1]));
const askOf = (p) => (p <= ASK[0] ? 0 : p >= ASK[1] ? 1 : (p - ASK[0]) / (ASK[1] - ASK[0]));
const fromStory = (t) => (t <= STORY_AT_ASK ? (t * ASK[0]) / STORY_AT_ASK : ASK[1] + ((t - STORY_AT_ASK) * (1 - ASK[1])) / (1 - STORY_AT_ASK));

const CHAPTERS = [
  { from: 0.0, to: fromStory(0.18), at: fromStory(0.15), n: '01', label: 'Request', short: 'Request', title: 'A vague request arrives.',
    body: 'It comes in as a chat, half-decided and in a hurry. BriefReady lays it out word for word and marks what is stated, what is vague and what clashes, so everything after can be traced back to these words.' },
  { from: fromStory(0.18), to: fromStory(0.36), at: fromStory(0.33), n: '02', label: 'Mask', short: 'Mask', title: 'Contact details are masked first.',
    body: 'Emails and phone numbers are replaced with EMAIL_1 and PHONE_1 before any text reaches the AI, and restored only on your screen.' },
  { from: fromStory(0.36), to: fromStory(0.58), at: fromStory(0.565), n: '03', label: 'Verify quotes', short: 'Verify', title: 'No quote, no confirmation.',
    body: 'A point is confirmed only when its exact words are found in the request. A claim with nothing to quote is set aside for review, never added to the brief.' },
  { from: fromStory(0.58), to: ASK[0], at: fromStory(0.745), n: '04', label: 'Check', short: 'Check', title: 'Contradictions stay open.',
    body: '“Live in 3 days” and “a 2-week approval process” cannot both hold. Both sides are shown and held open; BriefReady never picks one for you.' },
  { from: ASK[0], to: ASK[1], at: ASK[0] + (ASK[1] - ASK[0]) * 0.62, n: '05', label: 'Questions', short: 'Ask', title: 'The questions go back to the client.',
    body: 'Every unclear or missing point becomes a plain question. Send them as one WhatsApp message or an email, then paste the reply back in: each change waits for your approval.' },
  { from: ASK[1], to: 1.01, at: 0.996, n: '06', label: 'Brief', short: 'Brief', title: 'A brief you can send.',
    body: 'The brief uses confirmed points only. Everything else reads To be confirmed, until the client answers.', cta: 'Try it on your request' },
];
const PEEK_RANGE = [fromStory(0.31), ASK[0]];   // masking strips are down and the letter is at rest
const INSPECT_RANGE = [fromStory(0.42), 1.01];  // cards are on the desk
const deg = (d) => (d * Math.PI) / 180;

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
const coarse = matchMedia('(pointer: coarse)').matches;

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

  // Step bar: each step scrolls to its chapter.
  const nav = el('nav', 'br-desk-steps');
  nav.setAttribute('aria-label', 'Walkthrough steps');
  const steps = CHAPTERS.map((c) => {
    const b = el('button', 'br-desk-step');
    b.type = 'button';
    const full = el('span', 'l-full', c.label);
    const short = el('span', 'l-short', c.short);
    short.setAttribute('aria-hidden', 'true');
    // The name is built from the visible words plus a visually hidden "Step", so it contains what a voice-control
    // user sees on the button (WCAG 2.5.3; Council F-0005).
    const sr = el('span', 'br-sr', 'Step ');
    b.append(sr, el('span', 'n', c.n), full, short);
    nav.append(b);
    return b;
  });

  const caps = CHAPTERS.map((c, i) => {
    const card = el('article', 'br-desk-cap');
    card.append(el('p', 'br-desk-num', `${c.n} / ${String(CHAPTERS.length).padStart(2, "0")}`), el('h3', null, c.title), el('p', 'br-desk-body', c.body));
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
    return { card, step: steps[i] };
  });

  // Tools: inspect a card (keyboard and touch alternative to clicking the 3D cards), hold to peek, lamp.
  const tools = el('div', 'br-desk-tools');
  const inspectBtn = el('button', 'br-desk-tool br-desk-inspect', coarse ? 'Tap a card, or inspect the next' : 'Click a card, or inspect the next');
  inspectBtn.type = 'button';
  const peekBtn = el('button', 'br-desk-tool br-desk-peek');
  peekBtn.type = 'button';
  peekBtn.append(el('span', 'k', 'Hold to peek'), el('span', 'v', 'Redacted'));
  peekBtn.setAttribute('aria-label', 'Hold to peek under the redaction');
  const lampBtn = el('button', 'br-desk-tool br-desk-lamp', 'Lamp on');
  lampBtn.type = 'button';
  lampBtn.setAttribute('aria-pressed', 'true');
  tools.append(inspectBtn, peekBtn, lampBtn);

  // Card details popover.
  const pop = el('div', 'br-desk-pop');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Card details');
  pop.hidden = true;
  const popBadge = el('p', 'br-desk-pop-badge');
  const popQuote = el('p', 'br-desk-pop-quote');
  const popNote = el('p', 'br-desk-pop-note');
  const popClose = el('button', 'br-desk-pop-close', 'Close');
  popClose.type = 'button';
  pop.append(popBadge, popQuote, popNote, popClose);

  const bar = el('div', 'br-desk-progress');
  const fillBar = el('span');
  bar.append(fillBar);
  bar.setAttribute('aria-hidden', 'true');
  stage.append(canvas, loading, nav, tools, bar);
  // The captions and the popover come after the canvas so they paint on top.
  caps.forEach((c) => stage.append(c.card));
  stage.append(pop);
  section.append(stage);
  return { section, stage, canvas, loading, caps, steps, fillBar, inspectBtn, peekBtn, lampBtn, pop, popBadge, popQuote, popNote, popClose };
}

// Lighter model (1K textures) for phones, small devices and Data Saver; the full one elsewhere.
function deskQuality() {
  const nav = navigator, c = nav.connection || {};
  if (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')) return 'lite';
  if ((nav.deviceMemory && nav.deviceMemory <= 4) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4)) return 'lite';
  if (matchMedia('(max-width: 760px), (pointer: coarse)').matches) return 'lite';
  return 'high';
}

function start() {
  const ui = build();
  const { section, stage, canvas, loading, caps, steps, fillBar } = ui;
  let desk = null;
  let loadPromise = null;
  let target = 0;
  let current = 0;
  let velocity = 0;
  let last = 0;
  let running = false;
  let inView = false;
  let dirtySize = true;
  let borrowed = null;      // { host, progress } while the reviewing dialog shows the desk
  let lampOn = true;
  // View offsets (radians): pointer parallax plus a drag orbit that springs back on release.
  const view = { px: 0, py: 0, dx: 0, dy: 0, yaw: 0, pitch: 0 };
  let drag = null;
  let hoverId = -1, focusId = -1, pendingHover = null;
  // Frame-time watchdog: frames 10..100 after the first start.
  const watch = { n: 0, sum: 0, done: false };

  // The section is measured once (and again when the layout changes), never inside a frame: reading
  // layout during the frame loop forced a synchronous reflow on every frame.
  const geom = { top: 0, h: 0, vh: 1 };
  const measure = () => {
    if (!section.isConnected) return;
    const r = section.getBoundingClientRect();
    geom.top = r.top + window.scrollY;
    geom.h = section.offsetHeight;
    geom.vh = window.innerHeight;
  };
  const progress = () => {
    const total = geom.h - geom.vh;
    return total > 0 ? Math.min(1, Math.max(0, (window.scrollY - geom.top) / total)) : 0;
  };
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => { measure(); kick(); });
    ro.observe(section);
    ro.observe(document.documentElement);
  }
  window.addEventListener('load', measure, { once: true });
  const scrollToProgress = (p) => {
    const top = section.getBoundingClientRect().top + window.scrollY;
    const total = section.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + p * total, behavior: reduce ? 'auto' : 'smooth' });
  };

  let shownChapter = -2;
  function captions(p) {
    const active = CHAPTERS.findIndex((c) => p >= c.from && p < c.to);
    if (active !== shownChapter) {
      shownChapter = active;
      caps.forEach((c, i) => {
        const on = i === active;
        c.card.classList.toggle('is-on', on);
        c.step.classList.toggle('is-on', on);
        c.step.classList.toggle('is-done', i < active);
        if (on) { c.card.removeAttribute('inert'); c.step.setAttribute('aria-current', 'step'); }
        else { c.card.setAttribute('inert', ''); c.step.removeAttribute('aria-current'); }
      });
    }
    fillBar.style.transform = `scaleX(${p})`;
    const canPeek = p > PEEK_RANGE[0] && p < PEEK_RANGE[1];
    ui.peekBtn.disabled = !canPeek;
    ui.peekBtn.classList.toggle('is-off', !canPeek);
    if (!canPeek && desk) desk.setPeek(false);
    const canInspect = p > INSPECT_RANGE[0] && p < INSPECT_RANGE[1] && !(p > ASK[0] && p < ASK[1]);
    ui.inspectBtn.disabled = !canInspect;
    ui.inspectBtn.classList.toggle('is-off', !canInspect);
    if (!canInspect && focusId >= 0) closePop();
  }

  function resize() {
    if (!desk) return;
    const box = borrowed ? borrowed.host : canvas;
    const w = box.clientWidth, h = box.clientHeight;
    if (w && h) desk.setSize(w, h);
    dirtySize = false;
  }

  // ---- card inspection popover
  const sp = { x: 0, y: 0, visible: false };
  function placePop() {
    if (focusId < 0 || !desk) return;
    desk.screenOf(focusId, sp);
    const sw = stage.clientWidth, sh = stage.clientHeight;
    const pw = ui.pop.offsetWidth, ph = ui.pop.offsetHeight;
    let x = (sp.x * 0.5 + 0.5) * sw + 24;
    let y = (-sp.y * 0.5 + 0.5) * sh - ph / 2;
    if (x + pw > sw - 12) x = (sp.x * 0.5 + 0.5) * sw - pw - 24;
    x = Math.max(12, Math.min(sw - pw - 12, x));
    y = Math.max(76, Math.min(sh - ph - 64, y));
    ui.pop.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  function openPop(id, fromKeyboard) {
    const info = desk && desk.inspect(id);
    if (!info) return;
    focusId = id;
    desk.setFocus(id);
    ui.popBadge.textContent = info.badge;
    ui.popBadge.dataset.kind = info.kind;
    ui.popQuote.textContent = `“${info.quote}”`;
    ui.popNote.textContent = info.note;
    ui.pop.hidden = false;
    placePop();
    if (fromKeyboard) ui.popClose.focus({ preventScroll: true });
    kick();
  }
  function closePop() {
    if (focusId < 0) return;
    focusId = -1;
    if (desk) desk.setFocus(-1);
    ui.pop.hidden = true;
    kick();
  }
  ui.popClose.addEventListener('click', closePop);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && focusId >= 0) closePop(); });
  ui.inspectBtn.addEventListener('click', () => {
    if (!desk) return;
    // Next visible card after the one shown.
    for (let k = 1; k <= 8; k++) {
      const id = ((focusId < 0 ? -1 : focusId) + k) % 8;
      const s = desk.screenOf(id, { x: 0, y: 0, visible: false });
      if (s.visible) { openPop(id, true); return; }
    }
  });

  // ---- peek and lamp
  const peek = (on) => { if (desk && !ui.peekBtn.disabled) { desk.setPeek(on); ui.peekBtn.classList.toggle('is-held', !!on); kick(); } };
  ui.peekBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); ui.peekBtn.setPointerCapture?.(e.pointerId); peek(true); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => ui.peekBtn.addEventListener(t, () => peek(false)));
  ui.peekBtn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); peek(true); } });
  ui.peekBtn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') peek(false); });
  ui.peekBtn.addEventListener('blur', () => peek(false));
  ui.peekBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  ui.lampBtn.addEventListener('click', () => {
    lampOn = !lampOn;
    ui.lampBtn.textContent = lampOn ? 'Lamp on' : 'Lamp off';
    ui.lampBtn.setAttribute('aria-pressed', String(lampOn));
    if (desk) desk.setLamp(lampOn);
    kick();
  });

  // ---- step bar
  steps.forEach((b, i) => b.addEventListener('click', () => { closePop(); scrollToProgress(CHAPTERS[i].at); }));

  // ---- pointer: parallax, drag orbit (mouse), hover and click/tap to inspect
  const ndcOf = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };
  let suppressClick = false;
  canvas.addEventListener('pointermove', (e) => {
    if (borrowed || e.pointerType !== 'mouse') return;
    const n = ndcOf(e);
    view.px = n.x * deg(2);
    view.py = n.y * deg(1.2);
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
      view.dx = Math.max(-deg(18), Math.min(deg(18), -dx * 0.006));
      view.dy = Math.max(-deg(10), Math.min(deg(10), dy * 0.004));
    } else {
      pendingHover = n;
    }
    kick();
  });
  canvas.addEventListener('pointerleave', () => { view.px = view.py = 0; pendingHover = null; if (desk) desk.setHover(-1); hoverId = -1; canvas.style.cursor = ''; kick(); });
  canvas.addEventListener('pointerdown', (e) => {
    if (borrowed || e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, moved: false };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-dragging');
  });
  const endDrag = () => {
    if (!drag) return;
    suppressClick = drag.moved;
    drag = null;
    view.dx = view.dy = 0; // springs back along the damped view
    canvas.classList.remove('is-dragging');
    kick();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('click', (e) => {
    if (borrowed || !desk) return;
    if (suppressClick) { suppressClick = false; return; }
    const n = ndcOf(e);
    const id = desk.pick(n.x, n.y);
    if (id >= 0 && current > INSPECT_RANGE[0]) openPop(id, false);
    else closePop();
  });

  // ---- the frame loop (runs only while the desk is on screen and the page is visible)
  const perfLog = /[?&]debug=perf\b/.test(location.search) ? (window.__deskFrames = []) : null;
  function tick(now) {
    const t0 = perfLog ? performance.now() : 0;
    const raw = last ? (now - last) / 1000 : 1 / 60;
    const dt = Math.min(0.1, raw);
    last = now;
    const prev = current;
    target = borrowed ? borrowed.progress : progress();
    current += (target - current) * Math.min(1, dt * 4);
    if (Math.abs(target - current) < 0.0002) current = target;
    velocity += ((current - prev) / dt - velocity) * Math.min(1, dt * 6);
    if (!borrowed) captions(current);
    if (desk) {
      if (dirtySize) resize();
      const kv = Math.min(1, dt * 6);
      view.yaw += (view.px + view.dx - view.yaw) * kv;
      view.pitch += (view.py + view.dy - view.pitch) * kv;
      desk.setView(view.yaw, view.pitch);
      if (pendingHover && !drag) {
        const id = current > INSPECT_RANGE[0] ? desk.pick(pendingHover.x, pendingHover.y) : -1;
        pendingHover = null;
        if (id !== hoverId) { hoverId = id; desk.setHover(id); canvas.style.cursor = id >= 0 ? 'pointer' : ''; }
      }
      desk.update(borrowed ? current : toStory(current), borrowed ? 0 : askOf(current));
      const easing = desk.interact(dt, now / 1000, velocity);
      desk.render();
      // Render on demand: once the scroll, the camera and every hover/peek/lamp ease have settled,
      // stop drawing. Scroll, pointer, resize and the buttons all call kick() to start again.
      const settled = !easing && !drag && current === target && Math.abs(velocity) < 0.002 && !pendingHover
        && Math.abs(view.px + view.dx - view.yaw) < 1e-4 && Math.abs(view.py + view.dy - view.pitch) < 1e-4;
      quiet = settled ? quiet + 1 : 0;
      if (focusId >= 0) placePop();
      // Watchdog: if the first frames average slower than 22 ms (under 45 fps), drop to lighter settings.
      // Frames slower than 100 ms are throttling or a hitch (a background tab, a hidden pane), not the
      // device's speed, so they are left out.
      if (!watch.done && raw < 0.1) {
        watch.n++;
        if (watch.n > 10) watch.sum += raw;
        if (watch.n === 100) {
          watch.done = true;
          watch.avgMs = (watch.sum / 90) * 1000;
          if (watch.avgMs > 22) { desk.setQuality('low'); dirtySize = true; section.dataset.quality = 'low'; }
        }
      }
    }
    if (perfLog && desk) perfLog.push([now, performance.now() - t0]);
    if (shouldRun() && quiet < 3) requestAnimationFrame(tick);
    else { running = false; last = 0; }
  }
  let quiet = 0;
  const shouldRun = () => !document.hidden && (borrowed || inView);
  const kick = () => {
    quiet = 0;
    if (!running && shouldRun()) { running = true; requestAnimationFrame(tick); }
  };

  function loadScene() {
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      try {
        const mod = await import('/desk3d-scene.js');
        desk = await mod.createDesk({ canvas, quality: deskQuality(), onProgress: (f) => { loading.textContent = `Setting out the desk… ${Math.round(f * 100)}%`; } });
        section.classList.add('is-ready');
        canvas.classList.add('is-ready');
        dirtySize = true;
        kick();
        return desk;
      } catch (e) {
        console.warn('BriefReady desk: 3D scene failed, showing the video section instead.', e);
        section.remove();
        loadFallback();
        return null;
      }
    })();
    return loadPromise;
  }

  // Load the 3D only after the page itself has loaded and the browser is idle, and only once the story is
  // within about one screen: three.js and the desk never compete with the first paint or the request box.
  let near = false;
  let pageReady = document.readyState === 'complete';
  const maybeLoad = () => { if (near && pageReady) loadScene(); };
  const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 600));
  if (!pageReady) window.addEventListener('load', () => idle(() => { pageReady = true; maybeLoad(); }), { once: true });
  new IntersectionObserver(([e]) => { near = e.isIntersecting; maybeLoad(); }, { rootMargin: '100% 0px' }).observe(section);
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; if (!inView) closePop(); kick(); }).observe(section);
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', () => { dirtySize = true; measure(); kick(); }, { passive: true });
  document.addEventListener('visibilitychange', kick);
  window.addEventListener('pagehide', (e) => { if (!e.persisted && desk) { desk.dispose(); desk = null; } });
  captions(0);

  // ---- lend the live desk to the "Reviewing the request" dialog (reviewing.js)
  window.BRDesk = {
    // For checking in the console: the watchdog's measured average frame time and the quality chosen.
    // Test hook: draw one frame at progress p without the frame loop (works in a hidden tab).
    renderAt(p, t = 1) {
      if (!desk) return false;
      resize();
      desk.update(toStory(p), askOf(p));
      desk.interact(0.5, t, 0);
      desk.render();
      return true;
    },
    stats: () => ({ loaded: !!desk, running, frames: watch.n, avgFrameMs: watch.avgMs ?? null, quality: section.dataset.quality || 'high' }),
    // ?debug=perf only: the scene object, for measuring settings in the browser console and tests.
    debug: () => (/[?&]debug=perf\b/.test(location.search) ? desk : null),
    async borrow(host) {
      const d = await loadScene();
      if (!d || !host.isConnected) return null;
      closePop();
      const handle = { host, progress: 0.19 };
      borrowed = handle;
      current = target = handle.progress;
      d.setHover(-1);
      d.setPeek(false);
      d.setView(0, 0);
      view.yaw = view.pitch = view.px = view.py = view.dx = view.dy = 0;
      host.append(canvas);
      dirtySize = true;
      kick();
      return {
        setProgress(p) { handle.progress = Math.min(1, Math.max(0, p)); kick(); },
        release() {
          if (borrowed !== handle) return;
          borrowed = null;
          stage.insertBefore(canvas, loading);
          dirtySize = true;
          current = target = progress();
          kick();
        },
      };
    },
  };

  // Keep the section just before "How it works" while the landing view is shown; remove it otherwise.
  function place() {
    const how = document.getElementById('how');
    if (!how) {
      if (section.isConnected) section.remove();
      return;
    }
    if (section.nextElementSibling !== how) how.parentNode.insertBefore(section, how);
    measure();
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
