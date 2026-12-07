/* "Reviewing the request" workbench (companion script; the app bundle has no source in this repo).
 *
 * When the app opens its "Analysing the request" dialog, this turns it into a two-column workbench:
 *  - a five-step bar above the card (Mask, Extract, Verify, Check, Brief);
 *  - left: the live 3D desk (borrowed from desk3d.js), its timeline following the active step;
 *  - right: a LIVE REVIEW pill with an elapsed timer, the title, and the step list as a connected rail.
 * The app keeps control of the steps, the timing and Cancel; this script only reads its state.
 * Without WebGL or with reduced motion, the left column shows a still illustration instead.
 */
(() => {
  'use strict';

  const STEPS = ['Mask', 'Extract', 'Verify', 'Check', 'Brief'];
  // Desk timeline range for each step (see desk3d.js chapters): masking, cards lifting, the unverified
  // claim stamped NOT FOUND, the contradiction pinned, the brief assembled.
  const RANGES = [[0.19, 0.33], [0.37, 0.47], [0.47, 0.58], [0.6, 0.765], [0.8, 1.0]];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  let active = null;

  function setup(dlg) {
    const plate = dlg.firstElementChild;
    const grid = dlg.querySelector('.grid');
    if (!plate || !grid || grid.children.length < 2) return null;
    const [left, right] = grid.children;
    const h2 = right.querySelector('h2');
    const ol = right.querySelector('ol');
    if (!h2 || !ol) return null;
    dlg.classList.add('brr');
    const head = document.querySelector('header');
    dlg.style.setProperty('--brr-top', `${head ? Math.round(head.getBoundingClientRect().bottom) : 0}px`);

    // Step bar above the card.
    const bar = el('ol', 'brr-steps');
    bar.setAttribute('aria-label', 'Review steps');
    const barItems = STEPS.map((s, i) => {
      const li = el('li');
      li.append(el('span', 'n', String(i + 1).padStart(2, '0')), el('span', 't', s));
      bar.append(li);
      return li;
    });
    dlg.insertBefore(bar, plate);

    // Left: the 3D viewport with corner ticks and a telemetry line.
    const view = el('div', 'brr-view');
    const host = el('div', 'brr-host');
    view.append(host);
    ['tl', 'tr', 'bl', 'br'].forEach((c) => view.append(el('span', `brr-tick ${c}`)));
    const tele = el('p', 'brr-tele', '3D live pipeline · step 01 of 05');
    tele.setAttribute('aria-hidden', 'true');
    const wrap = el('div', 'brr-left');
    wrap.append(view, tele);
    left.append(wrap);

    // Right: pill and timer, subtitle.
    const top = el('div', 'brr-head');
    const pill = el('span', 'brr-pill', 'Live review');
    const timer = el('span', 'brr-timer', '0.0 s');
    timer.setAttribute('aria-hidden', 'true');
    const usual = el('span', 'brr-usual', 'usually 15 to 45 s');
    top.append(pill, timer, usual);
    const titleRow = h2.parentElement;
    titleRow.before(top);
    const sub = el('p', 'brr-sub', 'Verifying every requirement against the client’s exact words.');
    titleRow.after(sub);

    const state = { dlg, bar, barItems, host, tele, timer, ol, h2, started: performance.now(), step: -1, stepAt: performance.now(), desk: null, p: RANGES[0][0], timerId: 0, gone: false };

    // Borrow the live desk if the 3D section is available.
    if (window.BRDesk && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      view.classList.add('is-loading');
      window.BRDesk.borrow(host).then((h) => {
        if (state.gone) { h && h.release(); return; }
        view.classList.remove('is-loading');
        if (h) { state.desk = h; h.setProgress(state.p); view.classList.add('is-live'); }
        else view.classList.add('is-static');
      }).catch(() => { view.classList.remove('is-loading'); view.classList.add('is-static'); });
    } else {
      view.classList.add('is-static');
    }

    state.timerId = setInterval(() => sync(state), 100);
    sync(state);
    return state;
  }

  function sync(s) {
    const items = [...s.ol.children];
    const done = items.filter((li) => li.classList.contains('text-muted')).length;
    let cur = items.findIndex((li) => li.classList.contains('text-parchment'));
    const complete = /complete/i.test(s.h2.textContent) || (cur < 0 && done === items.length && items.length > 0);
    if (cur < 0) cur = Math.min(done, STEPS.length - 1);
    const now = performance.now();
    if (cur !== s.step) { s.step = cur; s.stepAt = now; }
    if (!complete) s.timer.textContent = `${((now - s.started) / 1000).toFixed(1)} s`;
    s.barItems.forEach((li, i) => {
      li.classList.toggle('is-on', !complete && i === cur);
      li.classList.toggle('is-done', complete || i < cur);
      if (!complete && i === cur) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    s.tele.textContent = complete ? '3D live pipeline · review complete' : `3D live pipeline · step ${String(cur + 1).padStart(2, '0')} of 05`;
    // Within a step, ease toward the end of its range; a finished review plays out to the end.
    const [a, b] = RANGES[Math.min(cur, RANGES.length - 1)];
    const t = (now - s.stepAt) / 1000;
    s.p = complete ? 1 : a + (b - a) * (1 - Math.exp(-t / 3.2));
    if (s.desk) s.desk.setProgress(s.p);
  }

  function teardown(s) {
    s.gone = true;
    clearInterval(s.timerId);
    if (s.desk) s.desk.release();
    s.bar.remove();
  }

  function check() {
    const dlg = document.querySelector('[role="dialog"][aria-label="Analysing the request"]');
    if (active && (!dlg || dlg !== active.dlg)) { teardown(active); active = null; }
    if (dlg && !active) active = setup(dlg);
  }

  const start = () => {
    new MutationObserver(check).observe(document.body, { childList: true, subtree: true });
    check();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
