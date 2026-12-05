// Workspace fixes for the pre-built BriefReady app (applied without touching the Vite bundle).
//
// 1. Editable brief fields were clipped to a sliver (8 px). The app sizes each <textarea class="field">
//    to its content once, when it is created. Stages 2 to 4 are created while hidden, so they measured
//    0 px. Here every visible field is re-measured whenever the workspace changes or the window resizes.
// 2. Changing stage (the numbered pills, or the Next/Back buttons) left the page scrolled to wherever
//    the user was. Now the page scrolls to the top of the stage, so its heading is in view.
(() => {
  'use strict';

  // A one-line minimum so text is never invisible, even before the script below has run.
  const style = document.createElement('style');
  style.textContent = 'textarea.field{min-height:calc(1lh + 10px)}';
  document.head.appendChild(style);

  // ---- 1. Fit every visible brief field to its content
  // Re-measure a field only when its text or width changed since its last fit (avoids a layout pass
  // for every field on every re-render).
  const lastFit = new WeakMap();
  function fit(t, force) {
    if (!t.offsetParent) return; // hidden (another stage): measure when it is shown
    const key = t.value.length + ':' + t.value.slice(-24) + ':' + t.clientWidth;
    if (!force && lastFit.get(t) === key && t.style.height) return;
    lastFit.set(t, key);
    const before = t.style.height;
    t.style.height = 'auto';
    const h = t.scrollHeight + (t.offsetHeight - t.clientHeight); // include borders
    const px = Math.max(h, 0) + 'px';
    t.style.height = px;
    if (before !== px) t.dataset.brFitted = '1';
  }
  const fitAll = () => document.querySelectorAll('textarea.field').forEach(fit);

  // Typing is handled by the app; this keeps fields right after paste/undo too.
  document.addEventListener('input', (e) => {
    if (e.target instanceof HTMLTextAreaElement && e.target.classList.contains('field')) fit(e.target, true);
  });

  // ---- 2. Scroll to the top of the stage when the stage changes
  const stageOf = () => {
    const nav = document.querySelector('nav[aria-label="Workspace stages"]');
    if (!nav) return null;
    // All four stages stay in the page (three hidden), so read the badge of the visible one.
    const badge = [...document.querySelectorAll('article span')].find(
      (s) => s.offsetParent !== null && /^STAGE \d$/i.test(s.textContent.trim()),
    );
    return { nav, badge, stage: badge ? badge.textContent.trim() : null };
  };

  // Bottom edge of everything pinned at the top of the screen (site header + the stage bar).
  function pinnedBottom(nav) {
    let bottom = 0;
    const pinned = [document.querySelector('header')];
    for (let e = nav; e && e !== document.body; e = e.parentElement) pinned.push(e);
    for (const e of pinned) {
      if (!e) continue;
      const cs = getComputedStyle(e);
      if (cs.position === 'sticky' || cs.position === 'fixed') bottom = Math.max(bottom, (parseFloat(cs.top) || 0) + e.offsetHeight);
    }
    return bottom;
  }

  let lastStage = null;
  function onStageChange(s) {
    const card = s.badge.closest('article') || s.nav;
    // The "Project workspace / STAGE n" label sits just above the card's top edge, so leave room for it.
    const top = card.getBoundingClientRect().top + window.scrollY - pinnedBottom(s.nav) - 24;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (Math.abs(window.scrollY - top) > 4) window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
  }

  // ---- React to the app re-rendering (stage switches, new analyses, edits)
  let queued = false;
  function check() {
    if (!queued) return;
    queued = false;
    fitAll();
    const s = stageOf();
    if (!s || !s.stage) {
      lastStage = null;
      return;
    }
    if (lastStage && s.stage !== lastStage) onStageChange(s);
    lastStage = s.stage;
  }
  const schedule = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(check);
      setTimeout(check, 150); // a background tab does not paint, so animation frames never come
    }
  };

  function boot() {
    const root = document.getElementById('root') || document.body;
    new MutationObserver((list) => {
      // Ignore the landing page's 3D engine room, which updates its readout while scrolling.
      const room = document.getElementById('engine-room');
      if (room && list.every((m) => room.contains(m.target))) return;
      schedule();
    }).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    window.addEventListener('resize', schedule, { passive: true });
    schedule();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
