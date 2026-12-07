// BriefReady editorial theme (see theme.css): light / dark toggle in the header and the
// "How often it gets it right" band on the landing page. The theme itself is set before
// first paint by the inline script in index.html; this file only adds the controls.
(() => {
  const KEY = 'br-theme';
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');

  function apply(mode, save) {
    root.dataset.theme = mode;
    if (meta) meta.content = mode === 'dark' ? '#0a0b0f' : '#eef1f6';
    if (save) { try { localStorage.setItem(KEY, mode); } catch { /* private mode */ } }
    document.querySelectorAll('.br-theme-toggle button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    window.dispatchEvent(new CustomEvent('br-theme', { detail: mode }));
  }

  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>';

  function toggle() {
    const g = document.createElement('div');
    g.className = 'br-theme-toggle no-print';
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', 'Colour theme');
    for (const [mode, icon, label] of [['light', SUN, 'Light theme'], ['dark', MOON, 'Dark theme']]) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.mode = mode; b.innerHTML = icon;
      b.setAttribute('aria-label', label); b.title = label;
      b.setAttribute('aria-pressed', String(root.dataset.theme === mode));
      b.addEventListener('click', () => apply(mode, true));
      g.append(b);
    }
    return g;
  }

  function placeToggle() {
    const bar = document.querySelector('header .mx-auto');
    if (!bar || bar.querySelector('.br-theme-toggle')) return;
    const cta = [...bar.children].find((c) => c.matches('button.btn-brass, button.btn-glass, button.btn-mech')) || null;
    const t = toggle();
    if (cta) bar.insertBefore(t, cta); else bar.append(t);
  }

  // Figures from server/eval/reports/validation-v3-flash-lite.md (validation split, 30 requests).
  const ROWS = [
    ['94.9%', 'Points extracted correctly', 'Extraction F1 against the reference answers', false],
    ['0%', 'Confirmed without a quote', 'Every Confirmed point cites the client’s own words', true],
    ['68.1%', 'Missing decisions found', 'F1 for decisions the request leaves open', false],
    ['79%', 'Questions worth asking', 'Share of suggested questions judged relevant', false],
  ];
  function placeAccuracy() {
    const truth = document.getElementById('truth');
    if (!truth || document.getElementById('accuracy-figures')) return;
    const s = document.createElement('section');
    s.id = 'accuracy-figures';
    s.className = 'br-accuracy';
    s.setAttribute('aria-labelledby', 'br-acc-h');
    s.innerHTML = `<div class="br-accuracy-grid">
      <div><h2 id="br-acc-h">How often it gets it right</h2>
        <p class="br-accuracy-lede">Measured on 30 client requests with reference answers (the validation set). The requests are synthetic, written with AI help and checked by script.</p></div>
      <div><table><tbody>${ROWS.map(([n, label, sub, good]) =>
        `<tr><td class="${good ? 'is-good' : ''}">${n}</td><td>${label}<small>${sub}</small></td></tr>`).join('')}</tbody></table>
        <p class="br-accuracy-note">Validation split, gemini-3.5-flash-lite, prompt v3. Method and full results are in the project repository (server/eval).</p></div>
    </div>`;
    truth.after(s);
  }

  function run() { placeToggle(); placeAccuracy(); }
  apply(root.dataset.theme === 'dark' ? 'dark' : 'light', false);
  const mo = new MutationObserver(run);
  const start = () => { run(); mo.observe(document.getElementById('root') || document.body, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
