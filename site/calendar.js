// BriefReady calendar (UI). Opens from the "Calendar" button in the header.
// Month / week / day / agenda views, workstreams with colours, tasks with deadlines and six statuses,
// drag to reschedule (with Undo), repeating tasks, reminders (in the app, and on the desktop if allowed),
// a status update to send the client, .ics export and "Add to Google Calendar".
// Rules and data live in calendar-core.js; this file only draws and wires events. All user text is set
// with textContent (never innerHTML).
(function () {
  'use strict';
  const w = window;
  const doc = document;
  const C = w.__brCalendarCore;
  if (!C) return;
  const U = C.util;
  const KEY = 'briefready:v1:calendar'; // encrypted at rest by secure-store.js (briefready:v1: prefix)
  const HOUR = 48; // px per hour in week and day views
  const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const STATUS_ICON = { pending: '○', ongoing: '▶', waiting: '⏳', blocked: '‖', completed: '✓', cancelled: '✕' };
  const REMINDER_LABEL = { 0: 'At the deadline', 15: '15 minutes before', 60: '1 hour before', 1440: '1 day before', 2880: '2 days before' };
  const FREQ_LABEL = { none: 'Does not repeat', daily: 'Every day', weekdays: 'Every weekday (Mon–Fri)', weekly: 'Every week', monthly: 'Every month' };

  let data = null;
  const ui = {
    root: null, opener: null, view: 'month', cursor: U.dayKey(new Date()),
    hiddenWs: new Set(), hiddenStatus: new Set(['cancelled']), modal: null, panel: null, modalClosedAt: 0, agendaLimit: 200,
  };

  // ---------- storage ----------
  const usable = () => { const s = w.__brStore; return !s || ['ready', 'private', 'memory'].includes(s.state); };
  function load() {
    if (!data) { let raw = null; try { raw = w.localStorage.getItem(KEY); } catch { /* blocked storage */ } data = C.parseData(raw); }
    return data;
  }
  // Another BriefReady tab saved the calendar: adopt its copy, so this tab's next save cannot erase that change.
  const channel = 'BroadcastChannel' in w ? new w.BroadcastChannel('briefready-calendar') : null;
  channel?.addEventListener('message', (e) => {
    if (typeof e.data?.raw !== 'string') return;
    data = C.parseData(e.data.raw);
    undoToken++; // an Undo from before the other tab's change would erase it
    if (ui.root && !ui.modal) render();
    updateHeader();
  });
  function save() {
    const raw = JSON.stringify(data);
    try { w.localStorage.setItem(KEY, raw); } catch { saveFailed(); return; }
    try { channel?.postMessage({ raw }); } catch { /* channel closed */ }
  }
  /** Re-read the saved calendar (it includes this tab's own writes), so a change made in another tab is never overwritten. */
  function refresh() {
    if (!usable()) return;
    let raw = null;
    try { raw = w.localStorage.getItem(KEY); } catch { return; }
    if (raw != null) data = C.parseData(raw);
  }
  // A write from another tab (or anything else) under our key: secure-store decrypts it into its cache, then we re-read.
  w.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    setTimeout(() => { refresh(); undoToken++; if (ui.root && !ui.modal) render(); updateHeader(); }, 150);
  });
  function saveFailed() {
    toast('Not saved: this browser’s storage is full or blocked. Your calendar changes are kept only until you close this tab; export a .ics file to keep them.', 'warn');
  }
  // secure-store writes in the background and reports a failed write (for example a full quota) with this event.
  w.addEventListener('br:store-error', () => { if (data) saveFailed(); });
  w.__brStore?.onChange?.(() => {
    data = null;
    if (!usable()) { close(true); updateHeader(); return; } // locked: never leave the calendar showing over the lock screen
    if (ui.root) render();
    updateHeader();
  });

  // ---------- tiny DOM helper ----------
  function h(tag, attrs, ...kids) {
    const e = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(e.dataset, v);
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, String(v));
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : doc.createTextNode(String(c)));
    return e;
  }
  const todayKey = () => U.dayKey(new Date());
  const wsOf = (t) => data.workstreams.find((x) => x.id === t.workstreamId);
  const monthTitle = (key) => { const [y, m] = key.split('-').map(Number); return `${MONTH_NAMES[m - 1]} ${y}`; };
  const mondayOf = (key) => { const [y, m, d] = key.split('-').map(Number); const dow = (new Date(y, m - 1, d).getDay() + 6) % 7; return U.addDays(key, -dow); };
  const shortDay = (key) => { const [y, m, d] = key.split('-').map(Number); return `${DOW[(new Date(y, m - 1, d).getDay() + 6) % 7]} ${d}`; };
  const longDay = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }); };

  // ---------- notifications ----------
  let toastBox = null; // kept by reference: a re-render detaches it, and a detached node cannot be found by id
  function toast(text, tone = 'ok', action = null) {
    if (!toastBox) toastBox = h('div', { id: 'brc-toasts', class: 'brc-toasts', role: 'status', 'aria-live': 'polite' });
    const box = toastBox;
    const home = ui.root || doc.body; // inside the calendar while it is open, so Tab reaches "Undo"
    if (box.parentNode !== home) home.append(box);
    const t = h('div', { class: `brc-toast ${tone === 'warn' ? 'is-warn' : ''}` }, h('span', { text }));
    if (action) t.append(h('button', { type: 'button', class: 'brc-link', text: action.label, onclick: () => { action.run(); t.remove(); } }));
    t.append(h('button', { type: 'button', class: 'brc-x', 'aria-label': 'Dismiss', text: '×', onclick: () => t.remove() }));
    box.append(t);
    setTimeout(() => t.remove(), action ? 9000 : 6000);
  }
  function desktopNotify(ev) {
    if (!data.settings.desktop || !('Notification' in w) || w.Notification.permission !== 'granted') return;
    try {
      const n = new w.Notification('BriefReady', { body: ev.text, tag: `${ev.taskId}|${ev.key || ''}|${ev.type}` });
      // A phone keeps a system notification in its shade until the page closes it or the user swipes it away.
      const drop = () => { clearTimeout(timer); try { n.close(); } catch { /* already gone */ } };
      const timer = setTimeout(drop, 8000);
      n.onclick = () => { try { w.focus(); } catch { /* not allowed */ } drop(); open(); if (ui.root) { ui.panel = 'bell'; render(); } };
    } catch { /* not allowed here */ }
  }
  /** Record update notifications (status changes, reschedules, reminders), show them, and save. */
  function emit(events, { desktop = false } = {}) {
    if (!events.length) return;
    for (const ev of events) {
      C.pushNotification(data, ev);
      if (desktop) desktopNotify(ev);
    }
    if (!desktop) return;
    if (events.length <= 2) { for (const ev of events) toast(ev.text, ev.type === 'overdue' ? 'warn' : 'ok'); return; }
    const over = events.filter((e) => e.type === 'overdue').length;
    toast(`${events.length} reminders${over ? `, ${over} overdue` : ''}.`, over ? 'warn' : 'ok',
      { label: 'Show', run: () => { open(); ui.panel = 'bell'; render(); } });
  }
  function tick() {
    if (!usable()) return;
    load();
    const ev = C.dueReminders(data, new Date());
    if (ev.length) { emit(ev, { desktop: true }); save(); if (ui.root) render(); }
    updateHeader();
  }

  /** Apply a change with Undo: snapshot, run, save, re-render, announce. */
  function mutate(fn, { message = '', undo = true, before = null } = {}) {
    if (before == null) { refresh(); before = JSON.stringify(data); }
    const token = ++undoToken;
    let events;
    try { events = fn() || []; } catch (e) { toast(e.message || 'That change could not be made.', 'warn'); return false; }
    emit(events);
    save();
    render();
    updateHeader();
    const text = message || (events.length > 1 ? `${events[0].text} (+${events.length - 1} more change${events.length > 2 ? 's' : ''})` : events[0]?.text);
    lastUndo = undo ? { token, run: () => {
      if (token !== undoToken) { toast('That change can’t be undone any more: newer changes were made after it.', 'warn'); return; }
      undoToken++;
      lastUndo = null;
      data = C.parseData(before); save(); render(); updateHeader(); toast('Change undone.');
    } } : null;
    if (text) toast(undo ? `${text} (Ctrl+Z to undo)` : text, 'ok', undo ? { label: 'Undo', run: () => lastUndo?.token === token ? lastUndo.run() : toast('That change can’t be undone any more: newer changes were made after it.', 'warn') } : null);
    return true;
  }
  let undoToken = 0;
  let lastUndo = null;

  // ---------- header button ----------
  function counts() {
    if (!usable()) return { due: 0 };
    load();
    const now = new Date();
    const occ = C.occurrencesInRange(data, U.addDays(todayKey(), -30), todayKey(), { includeClosed: false });
    return { due: occ.filter((o) => U.dayOf(o.due) === todayKey() || C.isOverdue(o, now)).length };
  }
  function updateHeader() {
    const btn = doc.getElementById('brc-open');
    if (!btn) return;
    const { due } = counts();
    const badge = btn.querySelector('.brc-badge');
    badge.textContent = due ? String(due) : '';
    badge.hidden = !due;
    btn.setAttribute('aria-label', due ? `Calendar ${due} due today or overdue` : 'Calendar');
  }
  function placeButton() {
    const bar = doc.querySelector('header .mx-auto');
    if (!bar || doc.getElementById('brc-open')) return;
    const btn = h('button', { type: 'button', id: 'brc-open', class: 'brc-open', title: 'Calendar: deadlines across all your work', onclick: () => open() },
      h('span', { 'aria-hidden': 'true', class: 'brc-open-ico', text: '▦' }), h('span', { text: 'Calendar' }), h('span', { class: 'brc-badge', hidden: true }));
    const anchor = bar.querySelector('.br-theme-toggle') || [...bar.children].find((c) => c.matches('button.btn-brass, button.btn-glass, button.btn-mech')) || null;
    if (anchor) bar.insertBefore(btn, anchor); else bar.append(btn);
    updateHeader();
  }

  // ---------- open / close ----------
  function open(opts = {}) {
    if (!usable()) { toast('Unlock your saved history first; the calendar is stored with it.', 'warn'); return; }
    load();
    if (opts.view) ui.view = opts.view;
    else if (!ui.root && w.matchMedia?.('(max-width: 700px)').matches) ui.view = 'agenda';
    if (opts.day) ui.cursor = opts.day;
    if (ui.root) { render(); return; }
    ui.opener = doc.activeElement;
    ui.root = h('div', { class: 'brc-overlay', onmousedown: (e) => { if (e.target === ui.root) close(); } });
    ui.root.addEventListener('keydown', onKey);
    doc.body.append(ui.root);
    doc.documentElement.classList.add('brc-lock');
    render();
    ui.root.querySelector('.brc-panel')?.focus();
    tick();
  }
  function close(force = false) {
    if (ui.modal && !force) { closeModal(); return; }
    if (ui.modal) { ui.modal.remove(); ui.modal = null; }
    ui.root?.remove();
    ui.root = null;
    if (toastBox?.childElementCount) doc.body.append(toastBox);
    ui.panel = null;
    doc.documentElement.classList.remove('brc-lock');
    try { ui.opener?.focus(); } catch { /* gone */ }
  }
  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (ui.modal) closeModal({ ask: true });
      else if (ui.panel) { ui.panel = null; render(); ui.root.querySelector('[data-fk="bell"]')?.focus(); }
      else close();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA|SELECT)$/.test(doc.activeElement?.tagName || '')) {
      e.preventDefault();
      if (lastUndo) lastUndo.run(); else toast('Nothing to undo.');
      return;
    }
    if (e.key !== 'Tab') return;
    const scope = ui.modal || ui.root; // the panel and its toasts
    const f = [...scope.querySelectorAll('button, [href], input, select, textarea, [tabindex]')].filter((x) => !x.disabled && x.tabIndex >= 0 && x.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && doc.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && doc.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  }

  // ---------- rendering ----------
  function visible(o) { return !ui.hiddenWs.has(o.task.workstreamId) && !ui.hiddenStatus.has(o.status); }
  function range() {
    if (ui.view === 'month') { const first = mondayOf(`${ui.cursor.slice(0, 8)}01`); return [first, U.addDays(first, 41)]; }
    if (ui.view === 'week') { const f = mondayOf(ui.cursor); return [f, U.addDays(f, 6)]; }
    if (ui.view === 'day') return [ui.cursor, ui.cursor];
    return [ui.cursor, U.addDays(ui.cursor, 59)];
  }
  function periodLabel() {
    const [a, b] = range();
    if (ui.view === 'month') return monthTitle(ui.cursor);
    if (ui.view === 'day') return longDay(ui.cursor);
    if (ui.view === 'week') return `${U.fmtDay(a)} – ${U.fmtDay(b)} ${b.slice(0, 4)}`;
    return `From ${U.fmtDay(a)}`;
  }
  function step(dir) {
    const [y, m] = ui.cursor.split('-').map(Number);
    if (ui.view === 'month') ui.cursor = U.dayKey(new Date(y, m - 1 + dir, 1));
    else ui.cursor = U.addDays(ui.cursor, dir * (ui.view === 'week' ? 7 : ui.view === 'day' ? 1 : 30));
    render();
  }

  function render() {
    if (!ui.root) return;
    load();
    const focusKey = doc.activeElement?.dataset?.fk;
    const inModal = ui.modal && ui.modal.contains(doc.activeElement) ? doc.activeElement : null;
    const scrollTop = ui.root.querySelector('.brc-grid-scroll')?.scrollTop;
    ui.root.replaceChildren(h('div', { class: 'brc-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'brc-title', tabindex: '-1' },
      toolbar(), h('div', { class: 'brc-body' }, sidebar(), h('main', { class: 'brc-main', 'aria-label': `${ui.view} view` }, mainView())), ui.panel === 'bell' ? bellPanel() : null));
    if (toastBox) ui.root.append(toastBox);
    if (ui.modal) ui.root.append(ui.modal);
    if (inModal) { inModal.focus(); return; }
    const sc = ui.root.querySelector('.brc-grid-scroll');
    if (sc) sc.scrollTop = scrollTop ?? 7.5 * HOUR;
    if (focusKey) {
      // If the focused control is gone (its row was filtered out), keep focus in the same view, never on the page.
      const el = ui.root.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`)
        || ui.root.querySelector(`.brc-main [data-fk^="${CSS.escape(focusKey.split('-')[0])}-"]`)
        || ui.root.querySelector('.brc-panel');
      el?.focus();
    }
  }

  function toolbar() {
    const unread = data.notifications.filter((n) => !n.read).length;
    return h('div', { class: 'brc-toolbar' },
      h('h2', { id: 'brc-title', class: 'brc-title', text: 'Calendar' }),
      h('div', { class: 'brc-nav' },
        h('button', { type: 'button', class: 'brc-btn', 'data-fk': 'today', onclick: () => { ui.cursor = todayKey(); render(); }, text: 'Today' }),
        h('button', { type: 'button', class: 'brc-btn brc-icon', 'data-fk': 'prev', 'aria-label': `Previous ${ui.view === 'agenda' ? '30 days' : ui.view}`, onclick: () => step(-1), text: '‹' }),
        h('button', { type: 'button', class: 'brc-btn brc-icon', 'data-fk': 'next', 'aria-label': `Next ${ui.view === 'agenda' ? '30 days' : ui.view}`, onclick: () => step(1), text: '›' }),
        h('span', { class: 'brc-period', 'aria-live': 'polite', text: periodLabel() })),
      h('div', { class: 'brc-views', role: 'group', 'aria-label': 'View' },
        ...['month', 'week', 'day', 'agenda'].map((v) => h('button', { type: 'button', class: 'brc-seg', 'data-fk': `v-${v}`, 'aria-pressed': String(ui.view === v), onclick: () => { ui.view = v; render(); }, text: v[0].toUpperCase() + v.slice(1) }))),
      h('div', { class: 'brc-actions' },
        h('button', { type: 'button', class: 'brc-btn brc-primary', 'data-fk': 'new', onclick: () => editTask(null, { day: ui.cursor }), text: '+ New task' }),
        h('button', { type: 'button', class: 'brc-btn brc-icon brc-bell', 'data-fk': 'bell', 'aria-expanded': String(ui.panel === 'bell'), 'aria-label': unread ? `Notifications, ${unread} unread` : 'Notifications',
          onclick: () => { ui.panel = ui.panel === 'bell' ? null : 'bell'; render(); } }, h('span', { 'aria-hidden': 'true', text: '🔔' }), unread ? h('span', { class: 'brc-badge', text: String(unread) }) : null),
        h('button', { type: 'button', class: 'brc-btn', 'data-fk': 'export', onclick: exportAll, text: 'Export .ics' }),
        h('button', { type: 'button', class: 'brc-btn brc-icon', 'data-fk': 'close', 'aria-label': 'Close calendar', onclick: close, text: '×' })));
  }

  function sidebar() {
    const now = new Date();
    const open = C.occurrencesInRange(data, U.addDays(todayKey(), -30), U.addDays(todayKey(), 60), { includeClosed: false });
    const unscheduled = data.tasks.filter((t) => !t.due && !C.CLOSED.has(t.status));
    const ctx = w.__brAnswerCtx?.result;
    const temp = ['memory', 'private'].includes(w.__brStore?.state);
    return h('aside', { class: 'brc-side', 'aria-label': 'Workstreams and filters' },
      temp ? h('p', { class: 'brc-hint brc-warn', role: 'note', text: 'This browser is not keeping saved data (private mode or storage turned off). The calendar lasts only until you close this tab; use “Export .ics” to keep it.' }) : null,
      h('section', { class: 'brc-sec' },
        h('h3', { text: 'Workstreams' }),
        data.workstreams.length ? null : h('p', { class: 'brc-hint', text: 'A workstream is one client or project, like “Brand reel” or “Bakery website”. Add one, then add its tasks.' }),
        h('ul', { class: 'brc-ws-list' }, data.workstreams.map((ws) => {
          const mine = new Set(open.filter((o) => o.task.workstreamId === ws.id).map((o) => o.task.id));
          for (const t of data.tasks) if (t.workstreamId === ws.id && !t.due && !C.CLOSED.has(t.status)) mine.add(t.id);
          const over = new Set(open.filter((o) => o.task.workstreamId === ws.id && C.isOverdue(o, now)).map((o) => o.task.id)).size;
          return h('li', { class: 'brc-ws' },
            h('label', { class: 'brc-check' },
              h('input', { type: 'checkbox', checked: !ui.hiddenWs.has(ws.id), 'data-fk': `ws-${ws.id}`, onchange: (e) => { e.target.checked ? ui.hiddenWs.delete(ws.id) : ui.hiddenWs.add(ws.id); render(); } }),
              h('span', { class: 'brc-dot', style: `background:${ws.color}`, 'aria-hidden': 'true' }),
              h('span', { class: 'brc-ws-name', text: ws.name })),
            h('span', { class: 'brc-ws-meta', text: `${mine.size} open${over ? ` · ${over} overdue` : ''}` }),
            h('span', { class: 'brc-ws-tools' },
              h('button', { type: 'button', class: 'brc-link', 'data-fk': `share-${ws.id}`, onclick: () => shareUpdate(ws), text: 'Send update' }),
              h('button', { type: 'button', class: 'brc-link', 'data-fk': `edit-${ws.id}`, onclick: () => editWorkstream(ws), text: 'Edit' })));
        })),
        h('button', { type: 'button', class: 'brc-btn brc-full', 'data-fk': 'add-ws', onclick: () => editWorkstream(null), text: '+ Workstream' }),
        ctx ? h('button', { type: 'button', class: 'brc-btn brc-full', 'data-fk': 'import', onclick: importProject, title: 'Adds this request as a workstream, its checklist as tasks and any confirmed deadline', text: '+ Add the open project' }) : null),
      h('section', { class: 'brc-sec' },
        h('h3', { text: 'Show statuses' }),
        h('ul', { class: 'brc-status-list' }, C.STATUSES.map((s) => h('li', null, h('label', { class: 'brc-check' },
          h('input', { type: 'checkbox', checked: !ui.hiddenStatus.has(s.id), 'data-fk': `st-${s.id}`, onchange: (e) => { e.target.checked ? ui.hiddenStatus.delete(s.id) : ui.hiddenStatus.add(s.id); render(); } }),
          h('span', { class: `brc-st brc-st-${s.id}`, 'aria-hidden': 'true', text: STATUS_ICON[s.id] }), h('span', { text: s.label })))))),
      unscheduled.length ? h('section', { class: 'brc-sec' },
        h('h3', { text: `No date yet (${unscheduled.length})` }),
        h('ul', { class: 'brc-unsched' }, unscheduled.slice(0, 12).map((t) => h('li', null, h('button', { type: 'button', class: 'brc-link brc-left', draggable: 'true', 'data-fk': `u-${t.id}`,
          ondragstart: (e) => dragStart(e, { id: t.id, key: '', recurring: false }), onclick: () => editTask(t), style: `--ws:${wsOf(t)?.color || '#888'}` },
        h('span', { class: 'brc-dot', style: `background:${wsOf(t)?.color || '#888'}`, 'aria-hidden': 'true' }), t.title)))),
        h('p', { class: 'brc-hint', text: 'Drag one onto a day, or open it to set a deadline.' })) : null);
  }

  function mainView() {
    if (!data.workstreams.length) {
      return h('div', { class: 'brc-empty' },
        h('p', { class: 'brc-empty-h', text: 'Plan parallel work in one place' }),
        h('p', { text: 'Add a workstream for each client or project, then add tasks with deadlines. Each task has a status (Pending, Ongoing, Waiting on client, On hold, Completed or Cancelled), and BriefReady reminds you before it is due.' }),
        h('div', { class: 'brc-row' },
          h('button', { type: 'button', class: 'brc-btn brc-primary', 'data-fk': 'empty-ws', onclick: () => editWorkstream(null), text: '+ Add a workstream' }),
          w.__brAnswerCtx?.result ? h('button', { type: 'button', class: 'brc-btn', onclick: importProject, text: '+ Add the open project' }) : null));
    }
    if (ui.view === 'month') return monthView();
    if (ui.view === 'agenda') return agendaView();
    return timeView(ui.view === 'week' ? 7 : 1);
  }

  function occByDay(a, b) {
    const map = new Map();
    for (const o of C.occurrencesInRange(data, a, b)) {
      if (!visible(o)) continue;
      const k = U.dayOf(o.due);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(o);
    }
    return map;
  }

  function chip(o, { compact = false } = {}) {
    const ws = wsOf(o.task);
    const over = C.isOverdue(o);
    const time = U.timeOf(o.due);
    const shown = time ? (compact ? U.fmtTime(time).replace(':00', '').replace(' ', '') : U.fmtTime(time)) : '';
    const label = `${shown ? `${shown} ` : ''}${o.task.title}, ${ws?.name || ''}, due ${U.fmtWhen(o.due)}, ${C.statusLabel(o.status)}${over ? ', overdue' : ''}${o.recurring ? ', repeats' : ''}`;
    return h('button', {
      type: 'button', class: `brc-chip brc-s-${o.status}${over ? ' is-over' : ''}`, draggable: 'true', style: `--ws:${ws?.color || '#888'}`,
      'aria-label': label, title: label, 'data-fk': `c-${o.task.id}-${o.key}`,
      ondragstart: (e) => dragStart(e, { id: o.task.id, key: o.key, recurring: o.recurring }),
      onclick: () => editTask(o.task, { occ: o }),
    }, h('span', { class: `brc-st brc-st-${o.status}`, 'aria-hidden': 'true', text: STATUS_ICON[o.status] }),
    shown ? h('span', { class: 'brc-time', text: shown }) : null,
    h('span', { class: 'brc-chip-t', text: o.task.title }),
    o.recurring ? h('span', { class: 'brc-rep', 'aria-hidden': 'true', text: '↻' }) : null);
  }

  // ---------- drag and drop ----------
  function dragStart(e, payload) {
    e.dataTransfer.setData('application/x-brc', JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', 'BriefReady task');
    e.dataTransfer.effectAllowed = 'move';
  }
  function dropTarget(el, toDue) {
    el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('application/x-brc')) { e.preventDefault(); el.classList.add('is-drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('is-drop'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('is-drop');
      let p;
      try { p = JSON.parse(e.dataTransfer.getData('application/x-brc')); } catch { return; }
      moveTask(p, toDue(e));
    });
    return el;
  }
  /** target: { day } (keep the time) or { due } (exact deadline from the time grid). */
  function moveTask(p, target) {
    const t = data.tasks.find((x) => x.id === p.id);
    if (!t) return;
    mutate(() => {
      if (p.recurring) {
        const o = C.occurrencesInRange(data, U.addDays(p.key, -62), U.addDays(p.key, 62)).find((x) => x.task.id === t.id && x.key === p.key);
        const time = U.timeOf(o?.due || t.due);
        const due = target.due || (time ? `${target.day}T${time}` : target.day);
        C.moveOccurrence(data, t.id, p.key, due);
        return [{ type: 'rescheduled', taskId: t.id, text: `“${t.title}” (this repeat only) is now due ${U.fmtWhen(due)}.` }];
      }
      if (target.due) {
        const patch = { due: target.due };
        if (t.start) { const span = U.parse(t.due) - U.parse(t.start); patch.start = U.stamp(new Date(U.parse(target.due) - span)); }
        return C.updateTask(data, t.id, patch);
      }
      if (!t.due) return C.updateTask(data, t.id, { due: `${target.day}T18:00` });
      return C.moveToDay(data, t.id, target.day);
    });
  }

  // ---------- month ----------
  function monthView() {
    const [a, b] = range();
    const map = occByDay(a, b);
    const loads = C.loadsInRange(data, a, b);
    const month = ui.cursor.slice(0, 7);
    const today = todayKey();
    // One day is in the Tab order (the cursor day); arrow keys move between days, as in a date picker.
    const active = ui.cursor >= a && ui.cursor <= b ? ui.cursor : `${month}-01`;
    const grid = h('div', { class: 'brc-month', role: 'grid', 'aria-label': `${monthTitle(ui.cursor)}. Arrow keys move between days; N adds a task on the focused day.`, onkeydown: gridKeys },
      h('div', { class: 'brc-dow', role: 'row' }, DOW.map((d) => h('div', { role: 'columnheader', text: d }))));
    for (let r = 0; r < 6; r++) {
      const row = h('div', { class: 'brc-week', role: 'row' });
      for (let c = 0; c < 7; c++) {
        const key = U.addDays(a, r * 7 + c);
        const items = map.get(key) || [];
        const load = loads.get(key) || {};
        const cell = h('div', { role: 'gridcell', class: `brc-cell${key.slice(0, 7) !== month ? ' is-out' : ''}${key === today ? ' is-today' : ''}` },
          h('div', { class: 'brc-cell-h' },
            h('button', { type: 'button', class: 'brc-daynum', 'data-fk': `d-${key}`, 'data-day': key, tabindex: key === active ? '0' : '-1', 'aria-label': longDay(key), title: 'Open this day', onclick: () => { ui.cursor = key; ui.view = 'day'; render(); }, text: String(+key.slice(8)) }),
            load.clash ? h('span', { class: 'brc-clash', title: `${load.count} deadlines from ${load.workstreams} workstreams on this day`, text: `⚠ ${load.workstreams} clients` }) : null,
            h('button', { type: 'button', class: 'brc-add', tabindex: key === active ? '0' : '-1', 'aria-label': `+ Add a task on ${longDay(key)}`, onclick: () => editTask(null, { day: key }), text: '+' })),
          h('div', { class: 'brc-cell-items' }, items.slice(0, 3).map((o) => chip(o, { compact: true }))),
          items.length > 3 ? h('button', { type: 'button', class: 'brc-more', onclick: () => { ui.cursor = key; ui.view = 'day'; render(); }, text: `+${items.length - 3} more` }) : null);
        cell.addEventListener('dblclick', (e) => {
          if (ui.modal || Date.now() - ui.modalClosedAt < 600) return; // the second click of a double-click on Save
          if (e.target === cell || e.target.classList.contains('brc-cell-items')) editTask(null, { day: key });
        });
        row.append(dropTarget(cell, () => ({ day: key })));
      }
      grid.append(row);
    }
    return grid;
  }
  function gridKeys(e) {
    const day = e.target?.dataset?.day;
    if (!day) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    let next = null;
    if (step) next = U.addDays(day, step);
    else if (e.key === 'Home') next = mondayOf(day);
    else if (e.key === 'End') next = U.addDays(mondayOf(day), 6);
    else if (e.key === 'PageUp' || e.key === 'PageDown') { const [y, m, d] = day.split('-').map(Number); const t = new Date(y, m - 1 + (e.key === 'PageUp' ? -1 : 1), 1); next = U.dayKey(new Date(t.getFullYear(), t.getMonth(), Math.min(d, U.daysInMonth(t.getFullYear(), t.getMonth())))); }
    else if (e.key === 'n' || e.key === 'N' || e.key === '+') { e.preventDefault(); editTask(null, { day }); return; }
    if (!next) return;
    e.preventDefault();
    ui.cursor = next;
    render();
    ui.root.querySelector(`[data-fk="d-${next}"]`)?.focus();
  }

  // ---------- week / day ----------
  function timeView(days) {
    const start = days === 7 ? mondayOf(ui.cursor) : ui.cursor;
    const keys = Array.from({ length: days }, (_, i) => U.addDays(start, i));
    const map = occByDay(keys[0], keys.at(-1));
    const loads = C.loadsInRange(data, keys[0], keys.at(-1));
    const today = todayKey();
    const now = new Date();
    const head = h('div', { class: 'brc-tv-head', style: `--cols:${days}` }, h('div', { class: 'brc-gutter' }),
      keys.map((k) => {
        const load = loads.get(k) || {};
        return h('div', { class: `brc-tv-day${k === today ? ' is-today' : ''}` },
          h('button', { type: 'button', class: 'brc-link', 'data-fk': `wd-${k}`, title: `Open ${longDay(k)}`, onclick: () => { ui.cursor = k; ui.view = 'day'; render(); }, text: days === 1 ? longDay(k) : shortDay(k) }),
          load.clash ? h('span', { class: 'brc-clash', title: `${load.count} deadlines from ${load.workstreams} workstreams`, text: `⚠ ${load.workstreams} clients` }) : null);
      }));
    const allDay = h('div', { class: 'brc-tv-allday', style: `--cols:${days}` }, h('div', { class: 'brc-gutter', text: 'All day' }),
      keys.map((k) => dropTarget(h('div', { class: 'brc-ad-cell' }, (map.get(k) || []).filter((o) => U.isAllDay(o.due)).map((o) => chip(o))), () => ({ day: k }))));
    const hours = h('div', { class: 'brc-hours' }, Array.from({ length: 24 }, (_, i) => h('div', { class: 'brc-hour', style: `height:${HOUR}px`, text: i ? U.fmtTime(`${String(i).padStart(2, '0')}:00`).replace(':00', '') : '' })));
    const cols = keys.map((k) => {
      const col = h('div', { class: `brc-col${k === today ? ' is-today' : ''}`, role: 'group', style: `height:${24 * HOUR}px`, 'aria-label': longDay(k) });
      for (let i = 0; i < 24; i++) col.append(h('div', { class: 'brc-slot', style: `top:${i * HOUR}px;height:${HOUR}px`, onclick: () => editTask(null, { day: k, time: `${String(i).padStart(2, '0')}:00` }) }));
      const timed = (map.get(k) || []).filter((o) => !U.isAllDay(o.due));
      for (const { o, top, height, lane, lanes } of layout(timed)) {
        const c = chip(o);
        c.classList.add('brc-block');
        c.style.cssText += `;top:${top}px;height:${height}px;left:calc(${(lane / lanes) * 100}% + 2px);width:calc(${100 / lanes}% - 4px)`;
        col.append(c);
      }
      if (k === today) col.append(h('div', { class: 'brc-now', style: `top:${(now.getHours() + now.getMinutes() / 60) * HOUR}px`, 'aria-hidden': 'true' }));
      return dropTarget(col, (e) => {
        const r = col.getBoundingClientRect();
        const mins = Math.max(0, Math.min(23 * 60 + 45, Math.round(((e.clientY - r.top) / HOUR) * 4) * 15));
        return { due: `${k}T${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}` };
      });
    });
    return h('div', { class: 'brc-tv' }, head, allDay,
      h('div', { class: 'brc-grid-scroll' }, h('div', { class: 'brc-tv-grid', style: `--cols:${days}` }, hours, cols)));
  }
  /** Position timed deadlines: a block from its start (or one hour before the deadline) to the deadline; overlaps share the width. */
  function layout(items) {
    const boxes = items.map((o) => {
      const end = U.parse(o.due);
      const startD = o.start ? U.parse(o.start) : new Date(end - 60 * 60000);
      const dayStart = U.parse(`${U.dayOf(o.due)}T00:00`);
      const s = Math.max(0, (startD - dayStart) / 60000);
      const e = Math.max(s + 30, (end - dayStart) / 60000);
      return { o, s, e };
    }).sort((a, b) => a.s - b.s || b.e - a.e);
    const out = [];
    let cluster = [], clusterEnd = -1;
    const flush = () => {
      const laneEnds = [];
      for (const b of cluster) {
        let lane = laneEnds.findIndex((end) => end <= b.s);
        if (lane < 0) { lane = laneEnds.length; laneEnds.push(0); }
        laneEnds[lane] = b.e;
        b.lane = lane;
      }
      for (const b of cluster) out.push({ o: b.o, top: (b.s / 60) * HOUR, height: Math.max(22, ((b.e - b.s) / 60) * HOUR - 2), lane: b.lane, lanes: laneEnds.length });
      cluster = [];
    };
    for (const b of boxes) {
      if (cluster.length && b.s >= clusterEnd) flush();
      cluster.push(b);
      clusterEnd = Math.max(clusterEnd, b.e);
    }
    if (cluster.length) flush();
    return out;
  }

  // ---------- agenda ----------
  function agendaView() {
    const now = new Date();
    const [a, b] = range();
    const past = C.occurrencesInRange(data, U.addDays(todayKey(), -30), U.addDays(todayKey(), -1), { includeClosed: false }).filter((o) => visible(o) && C.isOverdue(o, now));
    const todayOverdue = a === todayKey() ? C.occurrencesInRange(data, todayKey(), todayKey(), { includeClosed: false }).filter((o) => visible(o) && C.isOverdue(o, now)) : [];
    const map = occByDay(a, b);
    const wrap = h('div', { class: 'brc-agenda' });
    const overdue = a === todayKey() ? [...past, ...todayOverdue] : [];
    const shownOver = new Set(overdue.map((o) => `${o.task.id}|${o.key}`));
    const loads = C.loadsInRange(data, a, b);
    let budget = ui.agendaLimit;
    if (overdue.length) { wrap.append(agendaGroup('Overdue', overdue.slice(0, budget), true)); budget -= Math.min(budget, overdue.length); }
    let hidden = Math.max(0, overdue.length - ui.agendaLimit);
    for (const k of [...map.keys()].sort()) {
      const items = map.get(k).filter((o) => !shownOver.has(`${o.task.id}|${o.key}`));
      if (!items.length) continue;
      if (budget <= 0) { hidden += items.length; continue; }
      wrap.append(agendaGroup(`${longDay(k)}${k === todayKey() ? ' · Today' : ''}`, items.slice(0, budget), false, loads.get(k)));
      hidden += Math.max(0, items.length - budget);
      budget -= Math.min(budget, items.length);
    }
    if (hidden) wrap.append(h('button', { type: 'button', class: 'brc-btn', 'data-fk': 'more-agenda', onclick: () => { ui.agendaLimit += 200; render(); }, text: `Show ${Math.min(200, hidden)} more (${hidden} not shown)` }));
    if (!wrap.children.length) wrap.append(h('p', { class: 'brc-hint', text: 'Nothing due in these 60 days with the current filters. Use “+ New task” to add one.' }));
    return wrap;
  }
  function agendaGroup(title, items, isOver, load) {
    return h('section', { class: `brc-ag${isOver ? ' is-over' : ''}` },
      h('h3', { class: 'brc-ag-h' }, title, load?.clash ? h('span', { class: 'brc-clash', text: ` ⚠ ${load.workstreams} clients due` }) : null),
      h('ul', null, items.map((o) => {
        const ws = wsOf(o.task);
        return h('li', { class: `brc-ag-row brc-s-${o.status}`, style: `--ws:${ws?.color || '#888'}` },
          h('span', { class: 'brc-ag-time', text: U.isAllDay(o.due) ? 'All day' : U.fmtTime(U.timeOf(o.due)) + (isOver ? `, ${U.fmtDay(U.dayOf(o.due))}` : '') }),
          h('button', { type: 'button', class: 'brc-ag-title', 'data-fk': `a-${o.task.id}-${o.key}`, onclick: () => editTask(o.task, { occ: o }) },
            h('span', { class: 'brc-dot', style: `background:${ws?.color || '#888'}`, 'aria-hidden': 'true' }), o.task.title, o.recurring ? ' ↻' : ''),
          h('span', { class: 'brc-ag-ws', text: ws?.name || '' }),
          statusSelect(o.status, (s) => quickStatus(o, s), `Status of ${o.task.title}`, `as-${o.task.id}-${o.key}`));
      })));
  }
  function statusSelect(value, onchange, label, fk) {
    return h('select', { class: 'brc-select', 'aria-label': label, 'data-fk': fk, onchange: (e) => onchange(e.target.value) },
      C.STATUSES.map((s) => h('option', { value: s.id, selected: s.id === value, text: `${STATUS_ICON[s.id]} ${s.label}` })));
  }
  function quickStatus(o, status) {
    mutate(() => (o.recurring ? C.setOccurrenceStatus(data, o.task.id, o.key, status) : C.updateTask(data, o.task.id, { status })));
  }

  // ---------- notifications panel ----------
  function bellPanel() {
    const list = data.notifications.slice().reverse();
    const perm = 'Notification' in w ? w.Notification.permission : 'unsupported';
    const panel = h('div', { class: 'brc-pop', role: 'region', 'aria-label': 'Notifications' },
      h('div', { class: 'brc-row brc-between' }, h('h3', { text: 'Notifications' }),
        list.length ? h('button', { type: 'button', class: 'brc-link', 'data-fk': 'markread', onclick: () => { data.notifications.forEach((n) => { n.read = true; }); save(); render(); }, text: 'Mark all read' }) : null),
      perm === 'unsupported' ? h('p', { class: 'brc-hint', text: 'This browser cannot show desktop notifications; reminders appear here while BriefReady is open.' })
        : perm === 'denied' ? h('p', { class: 'brc-hint', text: 'Desktop notifications are blocked for this site in your browser settings. Reminders still appear here.' })
          : h('label', { class: 'brc-check' }, h('input', { type: 'checkbox', checked: !!data.settings.desktop && perm === 'granted', 'data-fk': 'desk', onchange: toggleDesktop }), h('span', { text: 'Desktop reminders while BriefReady is open' })),
      h('p', { class: 'brc-hint', text: 'For reminders when BriefReady is closed, use “Export .ics” or “Add to Google Calendar” on a task.' }),
      list.length ? h('ul', { class: 'brc-notes' }, list.slice(0, 30).map((n) => h('li', { class: n.read ? '' : 'is-unread' },
        h('span', { class: 'brc-note-at', text: U.fmtWhen(n.at) }), h('span', { text: n.text })))) : h('p', { class: 'brc-hint', text: 'No notifications yet. Status changes, reschedules and reminders appear here.' }));
    return panel;
  }
  async function toggleDesktop(e) {
    if (e.target.checked) {
      let p = w.Notification.permission;
      if (p === 'default') {
        try {
          p = await new Promise((res) => { const r = w.Notification.requestPermission(res); if (r && typeof r.then === 'function') r.then(res, () => res('denied')); });
        } catch { p = 'denied'; }
      }
      data.settings.desktop = p === 'granted';
      if (p !== 'granted') toast('Desktop notifications were not allowed. Reminders will still appear in the calendar.', 'warn');
    } else data.settings.desktop = false;
    save();
    render();
  }

  // ---------- modals ----------
  function modal(title, body, { onClose } = {}) {
    closeModal();
    const titleId = `brc-m-${Date.now().toString(36)}`;
    ui.modal = h('div', { class: 'brc-modal-wrap', oninput: () => { ui.modal._dirty = true; }, onchange: () => { ui.modal._dirty = true; }, onmousedown: (e) => { if (e.target === ui.modal) closeModal({ ask: true }); } },
      h('div', { class: 'brc-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
        h('div', { class: 'brc-row brc-between' }, h('h3', { id: titleId, class: 'brc-modal-h', text: title }),
          h('button', { type: 'button', class: 'brc-btn brc-icon', 'aria-label': 'Close', onclick: () => closeModal({ ask: true }), text: '×' })),
        body));
    ui.modal._onClose = onClose;
    ui.root.append(ui.modal);
    (ui.modal.querySelector('input:not([type=checkbox]), select, textarea') || ui.modal.querySelector('button'))?.focus();
  }
  function closeModal({ ask = false } = {}) {
    if (!ui.modal) return;
    if (ask && ui.modal._dirty && !w.confirm('Discard the changes you typed?')) return;
    ui.modal._onClose?.();
    ui.modal.remove();
    ui.modal = null;
    ui.modalClosedAt = Date.now();
    ui.root?.querySelector('.brc-panel')?.focus();
  }
  const field = (label, control, hint) => h('label', { class: 'brc-field' }, h('span', { class: 'brc-label', text: label }), control, hint ? h('span', { class: 'brc-hint', text: hint }) : null);
  const errBox = () => h('p', { class: 'brc-error', role: 'alert' });

  function editWorkstream(ws) {
    const name = h('input', { type: 'text', maxlength: '80', value: ws?.name || '', placeholder: 'e.g. Brand reel for Chai Co.', required: true });
    let color = ws?.color || C.COLORS[data.workstreams.length % C.COLORS.length];
    const swatches = h('div', { class: 'brc-swatches', role: 'radiogroup', 'aria-label': 'Colour' }, C.COLORS.map((c) => h('button', {
      type: 'button', role: 'radio', class: 'brc-swatch', style: `background:${c}`, 'aria-checked': String(c === color), 'aria-label': `Colour ${c}`,
      onclick: (e) => { color = c; swatches.querySelectorAll('.brc-swatch').forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget))); },
    })));
    const err = errBox();
    const form = h('form', { class: 'brc-form', onsubmit: (e) => {
      e.preventDefault();
      refresh();
      try {
        if (ws) C.updateWorkstream(data, ws.id, { name: name.value, color });
        else C.addWorkstream(data, { name: name.value, color });
      } catch (x) { err.textContent = x.message; name.focus(); return; }
      save(); closeModal(); render(); updateHeader();
      toast(ws ? 'Workstream saved.' : `Workstream “${name.value.trim()}” added. Add its first task with “+ New task”.`);
    } }, field('Name', name), h('div', { class: 'brc-field' }, h('span', { class: 'brc-label', text: 'Colour' }), swatches), err,
    h('div', { class: 'brc-row brc-end' },
      ws ? h('button', { type: 'button', class: 'brc-btn brc-danger', onclick: () => {
        const n = data.tasks.filter((t) => t.workstreamId === ws.id).length;
        if (!w.confirm(`Delete “${ws.name}”${n ? ` and its ${n} ${n === 1 ? 'task' : 'tasks'}` : ''}? You can undo straight after.`)) return;
        closeModal();
        mutate(() => { C.removeWorkstream(data, ws.id); return []; }, { message: `Deleted “${ws.name}”.` });
      }, text: 'Delete' }) : null,
      h('button', { type: 'submit', class: 'brc-btn brc-primary', text: ws ? 'Save' : 'Add workstream' })));
    modal(ws ? 'Edit workstream' : 'New workstream', form);
  }

  /** Task editor. occ: the clicked repeat of a repeating task (its own status and date are editable). */
  function editTask(task, { day, time, occ } = {}) {
    if (!data.workstreams.length) { editWorkstream(null); return; }
    const t = task || { title: '', notes: '', workstreamId: data.settings.lastWs && data.workstreams.some((x) => x.id === data.settings.lastWs) ? data.settings.lastWs : data.workstreams[0].id,
      due: day ? `${day}T${time || '18:00'}` : '', start: '', status: 'pending', reminders: C.DEFAULT_REMINDERS.slice(), recur: { freq: 'none', until: '' }, history: [] };
    const allDay0 = U.isAllDay(t.due);
    const title = h('input', { type: 'text', maxlength: '200', value: t.title, placeholder: 'e.g. Send first cut of the reel', required: true });
    const wsSel = h('select', null, data.workstreams.map((x) => h('option', { value: x.id, selected: x.id === t.workstreamId, text: x.name })));
    const status = h('select', null, C.STATUSES.map((s) => h('option', { value: s.id, selected: s.id === t.status, text: `${STATUS_ICON[s.id]} ${s.label}` })));
    const dueDate = h('input', { type: 'date', value: U.dayOf(t.due) });
    const dueTime = h('input', { type: 'time', value: U.timeOf(t.due) || '18:00', disabled: allDay0 });
    const allDay = h('input', { type: 'checkbox', checked: allDay0, onchange: () => { dueTime.disabled = allDay.checked; } });
    const startDate = h('input', { type: 'date', value: U.dayOf(t.start) });
    const startTime = h('input', { type: 'time', value: U.timeOf(t.start) });
    const freq = h('select', null, C.FREQS.map((f) => h('option', { value: f, selected: f === t.recur.freq, text: FREQ_LABEL[f] })));
    const until = h('input', { type: 'date', value: t.recur.until || '', disabled: t.recur.freq === 'none' });
    freq.addEventListener('change', () => { until.disabled = freq.value === 'none'; });
    const rems = C.REMINDER_CHOICES.slice().reverse().map((m) => ({ m, box: h('input', { type: 'checkbox', checked: t.reminders.includes(m) }) }));
    const notes = h('textarea', { rows: '3', maxlength: '2000', placeholder: 'Links, files, what the client said…' }, t.notes);
    const err = errBox();

    const occStatus = occ?.recurring ? statusSelect(occ.status, () => {}, 'Status of this repeat', null) : null;
    const occDate = occ?.recurring ? h('input', { type: 'date', value: U.dayOf(occ.due) }) : null;
    const occTime = occ?.recurring && !U.isAllDay(occ.due) ? h('input', { type: 'time', value: U.timeOf(occ.due) }) : null;

    const build = () => {
      const due = dueDate.value ? (allDay.checked ? dueDate.value : `${dueDate.value}T${dueTime.value || '18:00'}`) : '';
      if (!allDay.checked && !!startDate.value !== !!startTime.value) throw new Error('Give the start both a date and a time, or leave both empty.');
      const start = startDate.value && startTime.value && !allDay.checked ? `${startDate.value}T${startTime.value}` : '';
      return { title: title.value, workstreamId: wsSel.value, status: status.value, due, start, notes: notes.value,
        reminders: rems.filter((r) => r.box.checked).map((r) => r.m), recur: { freq: freq.value, until: freq.value === 'none' ? '' : until.value } };
    };
    const form = h('form', { class: 'brc-form', onsubmit: (e) => {
      e.preventDefault();
      let f;
      try { f = build(); } catch (x) { err.textContent = x.message; return; }
      refresh(); // the latest saved copy, including any change made in another tab while the editor was open
      const before = JSON.stringify(data);
      let events = [];
      try {
        if (task) {
          events = C.updateTask(data, task.id, f);
          if (occ?.recurring) {
            const s = occStatus.value;
            events.push(...C.setOccurrenceStatus(data, task.id, occ.key, s));
            const nd = occDate.value ? (occTime ? `${occDate.value}T${occTime.value || '18:00'}` : occDate.value) : '';
            if (nd && nd !== occ.due) {
              C.moveOccurrence(data, task.id, occ.key, nd);
              events.push({ type: 'rescheduled', taskId: task.id, text: `“${task.title}” (this repeat only) is now due ${U.fmtWhen(nd)}.` });
            }
          }
        } else {
          const nt = C.addTask(data, f);
          events = [{ type: 'created', taskId: nt.id, text: `Added “${nt.title}”${nt.due ? `, due ${U.fmtWhen(nt.due)}` : ' (no date yet)'}.` }];
        }
      } catch (x) { data = C.parseData(before); err.textContent = x.message; return; }
      data.settings.lastWs = f.workstreamId;
      closeModal();
      if (f.due) ui.cursor = U.dayOf(f.due); // show where the task landed
      mutate(() => events, { before });
    } },
    field('Task', title),
    h('div', { class: 'brc-grid2' }, field('Workstream', wsSel), field(occ?.recurring ? 'Status of the series' : 'Status', status)),
    occ?.recurring ? h('fieldset', { class: 'brc-fs' }, h('legend', { text: `This repeat (${U.fmtDay(occ.key)})` }),
      h('div', { class: 'brc-grid2' }, field('Status', occStatus), field('Due', h('span', { class: 'brc-row' }, occDate, occTime))),
      h('p', { class: 'brc-hint', text: 'Changes here apply to this repeat only. The fields below change every repeat.' })) : null,
    h('fieldset', { class: 'brc-fs' }, h('legend', { text: 'Deadline' }),
      h('div', { class: 'brc-row brc-wrap' }, field('Date', dueDate, task?.due ? null : 'Leave empty to keep it under “No date yet”.'), field('Time', dueTime),
        h('label', { class: 'brc-check brc-self-end' }, allDay, h('span', { text: 'All day' })))),
    h('details', { class: 'brc-more-opts', open: !!(t.start || t.recur.freq !== 'none') },
      h('summary', { text: 'Start time and repeat' }),
      h('div', { class: 'brc-row brc-wrap' }, field('Start date (optional)', startDate), field('Start time', startTime)),
      h('div', { class: 'brc-row brc-wrap' }, field('Repeat', freq), field('Until (optional)', until))),
    h('fieldset', { class: 'brc-fs' }, h('legend', { text: 'Remind me' }),
      h('div', { class: 'brc-row brc-wrap' }, rems.map((r) => h('label', { class: 'brc-check' }, r.box, h('span', { text: REMINDER_LABEL[r.m] }))))),
    field('Notes', notes),
    err,
    task?.history?.length > 1 ? h('details', { class: 'brc-more-opts' }, h('summary', { text: 'Status history' }),
      h('ul', { class: 'brc-hist' }, task.history.slice(-8).reverse().map((x) => h('li', { text: `${U.fmtWhen(x.at)}: ${x.from ? `${C.statusLabel(x.from)} → ` : 'Created as '}${C.statusLabel(x.to)}` })))) : null,
    h('div', { class: 'brc-row brc-between brc-wrap' },
      h('div', { class: 'brc-row brc-wrap' },
        task?.due ? h('a', { class: 'brc-link', href: C.googleCalendarUrl(task, occ?.recurring ? occ : null, wsOf(task)), target: '_blank', rel: 'noopener noreferrer', text: 'Add to Google Calendar' }) : null,
        task?.due ? h('button', { type: 'button', class: 'brc-link', onclick: () => download(`${slug(task.title)}.ics`, C.toICS(data, { taskIds: [task.id] })), text: 'Download .ics' }) : null),
      h('div', { class: 'brc-row' },
        task ? h('button', { type: 'button', class: 'brc-btn brc-danger', onclick: () => {
          if (!w.confirm(`Delete “${task.title}”${task.recur.freq !== 'none' ? ' and all its repeats' : ''}? You can undo straight after.`)) return;
          closeModal();
          mutate(() => { C.deleteTask(data, task.id); return []; }, { message: `Deleted “${task.title}”.` });
        }, text: 'Delete' }) : null,
        h('button', { type: 'submit', class: 'brc-btn brc-primary', text: task ? 'Save' : 'Add task' }))));
    modal(task ? 'Edit task' : 'New task', form);
  }

  function shareUpdate(ws) {
    const text = h('textarea', { rows: '9', 'aria-label': 'Update text' }, C.workstreamUpdate(data, ws.id));
    const enc = () => encodeURIComponent(text.value);
    modal(`Send an update: ${ws.name}`, h('div', { class: 'brc-form' },
      h('p', { class: 'brc-hint', text: 'Built from this workstream’s statuses. Edit it if you like, then send it to your client.' }),
      text,
      h('div', { class: 'brc-row brc-wrap brc-end' },
        h('button', { type: 'button', class: 'brc-btn', onclick: async () => {
          try { await navigator.clipboard.writeText(text.value); toast('Update copied.'); } catch { text.select(); toast('Press Ctrl+C (or ⌘C) to copy the selected text.', 'warn'); }
        }, text: 'Copy' }),
        h('a', { class: 'brc-btn', href: `https://wa.me/?text=${enc()}`, target: '_blank', rel: 'noopener noreferrer', onclick: (e) => { e.currentTarget.href = `https://wa.me/?text=${enc()}`; }, text: 'WhatsApp' }),
        h('a', { class: 'brc-btn', href: `mailto:?subject=${encodeURIComponent(`Update on ${ws.name}`)}&body=${enc()}`, onclick: (e) => { e.currentTarget.href = `mailto:?subject=${encodeURIComponent(`Update on ${ws.name}`)}&body=${enc()}`; }, text: 'Email' }))));
  }

  // ---------- export and import ----------
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'task';
  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const a = h('a', { href: url, download: name, style: 'display:none' });
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function exportAll() {
    if (!data.tasks.some((t) => t.due)) { toast('Add a task with a deadline first; there is nothing to export yet.', 'warn'); return; }
    download('briefready-calendar.ics', C.toICS(data));
    toast('Saved briefready-calendar.ics. Import it into Google Calendar or your phone’s calendar to get reminders there too.');
  }

  /** "20 Dec", "December 20", "20/12/2026", "2026-12-20" -> the next such date (YYYY-MM-DD), or ''. */
  function guessDate(text) {
    const s = String(text || '').toLowerCase();
    const mi = (m) => C.MONTHS.findIndex((x) => m.startsWith(x.toLowerCase()));
    const today = todayKey();
    const pick = (y, m, d) => {
      if (m < 0 || m > 11 || d < 1 || d > U.daysInMonth(y ?? 2000, m)) return '';
      const year = y ?? +today.slice(0, 4);
      let k = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (y == null && k < today) k = `${year + 1}${k.slice(4)}`;
      return k;
    };
    let m;
    if ((m = /(\d{4})-(\d{2})-(\d{2})/.exec(s))) return pick(+m[1], +m[2] - 1, +m[3]);
    if ((m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+(\d{4}))?/.exec(s))) return pick(m[3] ? +m[3] : null, mi(m[2]), +m[1]);
    if ((m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/.exec(s))) return pick(m[3] ? +m[3] : null, mi(m[1]), +m[2]);
    if ((m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(s))) return pick(m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null, +m[2] - 1, +m[1]);
    return '';
  }
  function importProject() {
    const r = w.__brAnswerCtx?.result;
    if (!r) { toast('Open a reviewed request first, then add it from here.', 'warn'); return; }
    const name = String(r.analysis?.projectTitle || '').trim().slice(0, 80) || 'New project';
    mutate(() => {
      let ws = data.workstreams.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!ws) ws = C.addWorkstream(data, { name });
      const have = new Set(data.tasks.filter((t) => t.workstreamId === ws.id).map((t) => t.title.toLowerCase()));
      const deadlineReq = (r.analysis?.requirements || []).find((q) => q.status === 'confirmed' && q.category === 'timeline');
      const deadlineText = deadlineReq ? [deadlineReq.detail, deadlineReq.title, ...(deadlineReq.evidence || []).map((x) => x.quote)].join(' ') : '';
      const due = guessDate(deadlineText);
      let added = 0;
      const add = (f) => { if (have.has(f.title.toLowerCase())) return; C.addTask(data, { ...f, workstreamId: ws.id }); have.add(f.title.toLowerCase()); added++; };
      add({ title: `${name}: delivery deadline`, due: due ? `${due}T18:00` : '', notes: deadlineReq ? `From the brief: “${deadlineReq.evidence?.[0]?.quote || deadlineReq.title}”` : 'No confirmed deadline in the brief yet: TO BE CONFIRMED.' });
      for (const item of (r.checklist || []).slice(0, 30)) {
        const title = String(item?.description || item?.text || '').trim().slice(0, 200);
        if (title) add({ title, notes: item.sourceQuote ? `Client: “${item.sourceQuote}”` : '' }); // empty items carry nothing to do
      }
      return [{ type: 'created', taskId: '', text: added ? `Added ${added} ${added === 1 ? 'task' : 'tasks'} from “${name}”${due ? `, deadline ${U.fmtDay(due)}` : ''}. Tasks without a date are under “No date yet”.` : `“${name}” is already in the calendar.` }];
    });
  }

  // ---------- boot ----------
  w.__brCalendar = { open, close, importProject, guessDate };
  const mo = new MutationObserver(() => placeButton());
  function boot() {
    placeButton();
    mo.observe(doc.body, { childList: true, subtree: true });
    const start = () => { tick(); setInterval(tick, 30000); };
    Promise.resolve(w.__brStore?.ready).then(start, start);
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) tick(); });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
})();
