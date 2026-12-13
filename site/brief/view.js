// Read-only view of a brief shared with window.__brShareBrief (see site/brief-link.js).
// Everything is rendered with textContent: the link's contents are never treated as HTML.
(function () {
  'use strict';
  const TBC = 'TO BE CONFIRMED';
  const root = document.getElementById('brief');

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const bullets = (items) => {
    const ul = el('ul');
    for (const it of items) ul.appendChild(typeof it === 'string' ? el('li', null, it) : it);
    return ul;
  };
  const isTbc = (v) => !v || /^to be confirmed$/i.test(v.trim());

  function toText(b) {
    const out = [b.title, '', 'Overview', b.overview || TBC, ''];
    for (const s of b.sections) {
      out.push(s.title);
      if (!s.rows.length && !s.pending.length) out.push(TBC);
      for (const r of s.rows) out.push(`• ${r}`);
      if (s.pending.length) { out.push('Still to confirm:'); for (const [l, v] of s.pending) out.push(`• ${l}: ${v || TBC}`); }
      out.push('');
    }
    out.push('Open decisions', ...(b.openDecisions.length ? b.openDecisions.map((d) => `• ${d} — ${TBC}`) : ['None.']), '');
    out.push('Assumptions requiring approval', ...(b.assumptions.length ? b.assumptions.map((a) => `• ${a}`) : ['None proposed.']));
    return out.join('\n').trim();
  }

  function render(b) {
    document.title = `${b.title} · BriefReady`;
    root.replaceChildren();
    root.appendChild(el('p', 'eyebrow', 'Project brief · read-only'));
    root.appendChild(el('h1', null, b.title));

    const meta = el('div', 'meta');
    if (b.readiness) meta.appendChild(el('span', 'pill', `Readiness ${b.readiness.score}/100${b.readiness.label ? ` · ${b.readiness.label}` : ''}`));
    const at = new Date(b.at);
    if (!Number.isNaN(at.getTime())) meta.appendChild(el('span', null, `Shared ${at.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`));
    root.appendChild(meta);

    root.appendChild(el('h2', null, 'Overview'));
    if (b.overview) root.appendChild(el('p', null, b.overview));
    else { const p = el('p', 'muted'); p.appendChild(el('span', 'tbc', TBC)); root.appendChild(p); }

    for (const s of b.sections) {
      root.appendChild(el('h2', null, s.title || 'Section'));
      if (!s.rows.length && !s.pending.length) { const p = el('p'); p.appendChild(el('span', 'tbc', TBC)); root.appendChild(p); }
      if (s.rows.length) root.appendChild(bullets(s.rows));
      if (s.pending.length) {
        root.appendChild(el('h3', null, 'Still to confirm'));
        root.appendChild(bullets(s.pending.map(([label, value]) => {
          const li = el('li', null, `${label}${isTbc(value) ? '' : `: ${value}`}`);
          if (isTbc(value)) li.appendChild(el('span', 'tbc', TBC));
          return li;
        })));
      }
    }

    root.appendChild(el('h2', null, 'Open decisions'));
    if (b.openDecisions.length) {
      root.appendChild(bullets(b.openDecisions.map((d) => { const li = el('li', null, d); li.appendChild(el('span', 'tbc', TBC)); return li; })));
    } else root.appendChild(el('p', 'muted', 'None.'));

    root.appendChild(el('h2', null, 'Assumptions requiring approval'));
    if (b.assumptions.length) root.appendChild(bullets(b.assumptions));
    else root.appendChild(el('p', 'muted', 'None proposed.'));

    root.appendChild(el('p', 'note', 'Anyone with this link can read this brief. This is a snapshot shared from BriefReady. Items marked “To be confirmed” still need an answer before work starts. Reply to the person who sent you this link with any changes.'));

    const copy = document.getElementById('copy');
    const print = document.getElementById('print');
    copy.hidden = false; print.hidden = false;
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(toText(b)); copy.textContent = 'Copied'; }
      catch { copy.textContent = 'Copy blocked'; }
      setTimeout(() => { copy.textContent = 'Copy text'; }, 1800);
    };
    print.onclick = () => window.print();
  }

  function fail(msg) {
    root.replaceChildren();
    root.classList.add('error');
    root.appendChild(el('h1', null, 'This brief link cannot be opened'));
    root.appendChild(el('p', 'muted', msg));
    root.appendChild(el('p', 'muted', 'Ask the sender to share the brief again from BriefReady, and make sure the whole link was copied.'));
  }

  function showBrief(b) {
    // Soft expiry set by the sender (inside the link; see brief-link.js).
    if (b.exp && Date.parse(b.exp) < Date.now()) return fail('The sender set this link to stop opening after ' + new Date(b.exp).toLocaleDateString() + '.');
    render(b);
  }

  function askPasscode(token) {
    root.replaceChildren();
    root.classList.remove('error');
    root.appendChild(el('p', 'eyebrow', 'Project brief · locked'));
    root.appendChild(el('h1', null, 'Enter the passcode'));
    root.appendChild(el('p', 'muted', 'The sender locked this brief. They should have sent you the passcode separately.'));
    const form = el('form', 'unlock');
    const input = el('input');
    input.type = 'password';
    input.autocomplete = 'off';
    input.required = true;
    input.setAttribute('aria-label', 'Passcode');
    const btn = el('button', null, 'Open brief');
    btn.type = 'submit';
    const msg = el('p', 'muted');
    msg.setAttribute('role', 'alert');
    form.append(input, btn);
    root.append(form, msg);
    input.focus();
    form.onsubmit = async (e) => {
      e.preventDefault();
      btn.disabled = true;
      msg.textContent = 'Opening…';
      try {
        const inner = await window.__brBriefLink.unlock(token, input.value);
        showBrief(await window.__brBriefLink.decode(inner));
      } catch (err) {
        msg.textContent = err?.message === 'Wrong passcode' ? 'That passcode does not open this brief.' : 'The link is damaged or incomplete.';
        btn.disabled = false;
        input.select();
      }
    };
  }

  async function open() {
    const token = location.hash.slice(1);
    if (!token) return fail('The link has no brief in it.');
    if (window.__brBriefLink.isLocked(token)) return askPasscode(token);
    try { showBrief(await window.__brBriefLink.decode(token)); }
    catch (e) { fail(e?.message || 'The link is damaged or incomplete.'); }
  }

  window.addEventListener('hashchange', open);
  open();
})();
