// BriefReady calendar: the data model and rules, with no DOM (site/calendar.js draws it).
//
// Built for one person running parallel workstreams (a brand reel for one client while building a
// website for another): tasks with deadlines, six statuses with a history, repeating tasks whose
// repeats each keep their own status, reminders that fire once, clashes across workstreams, and
// exports (.ics, Google Calendar link, a status update to send the client).
//
// Dates are local "floating" times: "YYYY-MM-DDTHH:mm" for a time, "YYYY-MM-DD" for a whole day.
// Everything is stored in this browser (encrypted by secure-store.js under "briefready:v1:calendar").
(function () {
  'use strict';

  const STATUSES = [
    { id: 'pending', label: 'Pending', short: 'To do' },
    { id: 'ongoing', label: 'Ongoing', short: 'In progress' },
    { id: 'waiting', label: 'Waiting on client', short: 'Waiting on you' },
    { id: 'blocked', label: 'On hold', short: 'On hold' },
    { id: 'completed', label: 'Completed', short: 'Done' },
    { id: 'cancelled', label: 'Cancelled', short: 'Cancelled' },
  ];
  const STATUS_IDS = STATUSES.map((s) => s.id);
  const CLOSED = new Set(['completed', 'cancelled']);
  const FREQS = ['none', 'daily', 'weekdays', 'weekly', 'monthly'];
  const REMINDER_CHOICES = [0, 15, 60, 1440, 2880];
  const DEFAULT_REMINDERS = [1440, 60];
  // Colour-blind-safe-ish set that reads on both paper and walnut themes.
  const COLORS = ['#b4632a', '#2f6f8f', '#6b8e23', '#8e44ad', '#c0392b', '#16857a', '#a67c00', '#5d6d7e'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const OVERDUE_WINDOW_DAYS = 30;
  const MAX_ITER = 5000;

  // ---------- date helpers (local time, no time zone surprises) ----------
  const pad = (n) => String(n).padStart(2, '0');
  const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;

  function parse(s) {
    const m = DATE_RE.exec(String(s || ''));
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 23, m[5] ? +m[5] : (m[4] ? 0 : 59));
    if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return null; // 31 Feb
    if (m[4] && (+m[4] > 23 || +m[5] > 59)) return null;
    return d;
  }
  const isAllDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const stamp = (d) => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const dayOf = (s) => String(s || '').slice(0, 10);
  const timeOf = (s) => (isAllDay(s) ? '' : String(s || '').slice(11, 16));
  function addDays(key, n) {
    const [y, m, d] = key.split('-').map(Number);
    return dayKey(new Date(y, m - 1, d + n));
  }
  function daysBetween(a, b) {
    const [y1, m1, d1] = a.split('-').map(Number);
    const [y2, m2, d2] = b.split('-').map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  }
  const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate(); // m is 0-based
  function fmtDay(key) {
    const [, m, d] = key.split('-').map(Number);
    return `${d} ${MONTHS[m - 1]}`;
  }
  function fmtTime(hhmm) {
    if (!hhmm) return '';
    let [h, m] = hhmm.split(':').map(Number);
    const ap = h >= 12 ? 'pm' : 'am';
    h = h % 12 || 12;
    return `${h}:${pad(m)} ${ap}`;
  }
  const fmtWhen = (s) => (isAllDay(s) ? fmtDay(s) : `${fmtDay(dayOf(s))}, ${fmtTime(timeOf(s))}`);

  // ---------- data ----------
  const emptyData = () => ({ v: 1, workstreams: [], tasks: [], notifications: [], fired: {}, settings: {} });
  let seq = 0;
  const newId = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const note = (v) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 2000);

  function parseData(raw) {
    let d;
    try { d = typeof raw === 'string' && raw ? JSON.parse(raw) : null; } catch { d = null; }
    if (!d || typeof d !== 'object' || Array.isArray(d) || d.v !== 1) return emptyData();
    const out = emptyData();
    out.workstreams = (Array.isArray(d.workstreams) ? d.workstreams : [])
      .filter((w) => w && validId(w.id) && typeof w.name === 'string' && w.name.trim())
      .map((w, i) => ({ id: w.id, name: str(w.name, 80), color: /^#[0-9a-f]{6}$/i.test(w.color) ? w.color : COLORS[i % COLORS.length], archived: !!w.archived }));
    const ws = new Set(out.workstreams.map((w) => w.id));
    const seen = new Set();
    out.tasks = (Array.isArray(d.tasks) ? d.tasks : [])
      .filter((t) => t && validId(t.id) && typeof t.title === 'string' && ws.has(t.workstreamId) && !seen.has(t.id) && seen.add(t.id))
      .map((t) => ({
        id: t.id, title: str(t.title, 200), notes: note(t.notes), workstreamId: t.workstreamId,
        due: parse(t.due) ? t.due : '', start: parse(t.start) && parse(t.due) && !isAllDay(t.start) ? t.start : '',
        status: STATUS_IDS.includes(t.status) ? t.status : 'pending',
        reminders: Array.isArray(t.reminders) ? t.reminders.filter((m) => REMINDER_CHOICES.includes(m)) : [],
        recur: normRecur(t.recur, t.due, true),
        occ: plainMap(t.occ, (v, k) => isAllDay(k) && STATUS_IDS.includes(v)), moved: plainMap(t.moved, (v, k) => isAllDay(k) && !!parse(v)),
        history: (Array.isArray(t.history) ? t.history : [])
          .filter((h) => h && typeof h.at === 'string' && STATUS_IDS.includes(h.to) && (!h.from || STATUS_IDS.includes(h.from)))
          .map((h) => ({ at: h.at.slice(0, 16), from: h.from || '', to: h.to })).slice(-50),
        createdAt: String(t.createdAt || '').slice(0, 16), updatedAt: String(t.updatedAt || '').slice(0, 16), completedAt: String(t.completedAt || '').slice(0, 16),
      }));
    out.notifications = (Array.isArray(d.notifications) ? d.notifications : []).filter((n) => n && n.text).slice(-100);
    out.fired = plainMap(d.fired, (v) => typeof v === 'string');
    out.settings = d.settings && typeof d.settings === 'object' && !Array.isArray(d.settings) ? d.settings : {};
    return out;
  }
  function plainMap(v, ok) {
    const out = {};
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) if (ok(x, k)) out[k] = x;
    return out;
  }
  // Ids go into .ics UIDs and CSS selectors: letters, digits, "-" and "_" only (blocks injection from tampered storage).
  const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);

  function addWorkstream(d, { name, color } = {}) {
    const n = str(name, 80);
    if (!n) throw new Error('Give the workstream a name.');
    const w = { id: newId('w'), name: n, color: /^#[0-9a-f]{6}$/i.test(color || '') ? color : COLORS[d.workstreams.length % COLORS.length], archived: false };
    d.workstreams.push(w);
    return w;
  }
  function updateWorkstream(d, id, patch = {}) {
    const w = d.workstreams.find((x) => x.id === id);
    if (!w) throw new Error('That workstream no longer exists.');
    if ('name' in patch) { const n = str(patch.name, 80); if (!n) throw new Error('Give the workstream a name.'); w.name = n; }
    if ('color' in patch && /^#[0-9a-f]{6}$/i.test(patch.color)) w.color = patch.color;
    if ('archived' in patch) w.archived = !!patch.archived;
    return w;
  }
  function removeWorkstream(d, id) {
    d.workstreams = d.workstreams.filter((w) => w.id !== id);
    d.tasks = d.tasks.filter((t) => t.workstreamId !== id);
  }

  function normRecur(r, due, lenient) {
    const freq = FREQS.includes(r?.freq) ? r.freq : 'none';
    if (freq === 'none') return { freq: 'none', until: '' };
    if (!parse(due)) { if (lenient) return { freq: 'none', until: '' }; throw new Error('A repeating task needs a deadline.'); }
    let until = r?.until ? String(r.until).slice(0, 10) : '';
    if (until && !parse(until)) { if (lenient) until = ''; else throw new Error('The repeat end date is not a valid date.'); }
    if (until && until < dayOf(due)) { if (lenient) until = ''; else throw new Error('The repeat end date is before the first deadline.'); }
    return { freq, until };
  }

  /** Validate and normalise task fields (shared by add and update). */
  function normFields(d, f, base = {}) {
    const t = { ...base };
    if ('title' in f || !base.id) {
      t.title = str(f.title, 200);
      if (!t.title) throw new Error('Give the task a title.');
    }
    if ('workstreamId' in f || !base.id) {
      if (!d.workstreams.some((w) => w.id === f.workstreamId)) throw new Error('Pick a workstream for this task.');
      t.workstreamId = f.workstreamId;
    }
    if ('notes' in f) t.notes = note(f.notes);
    if ('due' in f || !base.id) {
      const due = String(f.due ?? '').trim();
      if (due && !parse(due)) throw new Error('The deadline is not a valid date.');
      t.due = due;
    }
    if ('start' in f || !base.id) t.start = String(f.start ?? '').trim();
    if (t.start) {
      if (!parse(t.start) || isAllDay(t.start)) throw new Error('The start time is not a valid date and time.');
      if (!t.due) throw new Error('Add a deadline before adding a start time.');
      if (parse(t.start) > parse(t.due)) throw new Error('The start time is after the deadline.');
    }
    if ('status' in f || !base.id) {
      const s = f.status ?? 'pending';
      if (!STATUS_IDS.includes(s)) throw new Error(`Unknown status "${s}".`);
      t.status = s;
    }
    if ('reminders' in f || !base.id) {
      const r = f.reminders ?? DEFAULT_REMINDERS;
      t.reminders = [...new Set((Array.isArray(r) ? r : []).map(Number).filter((m) => REMINDER_CHOICES.includes(m)))].sort((a, b) => b - a);
    }
    if ('recur' in f || !base.id) t.recur = normRecur(f.recur, t.due, false);
    else if (t.recur?.freq !== 'none' && !t.due) t.recur = { freq: 'none', until: '' };
    return t;
  }

  function addTask(d, f = {}, now = new Date()) {
    const t = {
      id: newId('t'), title: '', notes: '', workstreamId: '', due: '', start: '', status: 'pending',
      reminders: DEFAULT_REMINDERS.slice(), recur: { freq: 'none', until: '' }, occ: {}, moved: {}, history: [],
      createdAt: stamp(now), updatedAt: stamp(now), completedAt: '',
    };
    Object.assign(t, normFields(d, f, {}));
    if (t.status === 'completed') t.completedAt = stamp(now);
    t.history.push({ at: stamp(now), from: '', to: t.status });
    d.tasks.push(t);
    return t;
  }

  function getTask(d, id) {
    const t = d.tasks.find((x) => x.id === id);
    if (!t) throw new Error('That task no longer exists.');
    return t;
  }

  /** Change a task. Returns the update notifications it produced ([{type, text, taskId}]). */
  function updateTask(d, id, patch = {}, now = new Date()) {
    const t = getTask(d, id);
    const next = normFields(d, patch, t);
    const events = [];
    if (next.status !== t.status) {
      events.push({ type: 'status', taskId: id, text: `“${next.title}” moved from ${statusLabel(t.status)} to ${statusLabel(next.status)}.` });
      next.history = [...t.history, { at: stamp(now), from: t.status, to: next.status }].slice(-50);
      next.completedAt = next.status === 'completed' ? stamp(now) : '';
    }
    if (next.due !== t.due && next.due) {
      events.push({ type: 'rescheduled', taskId: id, text: `“${next.title}” is now due ${fmtWhen(next.due)}.` });
    }
    if (next.recur?.freq === 'none') { next.occ = {}; next.moved = {}; }
    else if (t.recur.freq !== 'none' && t.due && next.due && dayOf(next.due) !== dayOf(t.due)) {
      // The series moved: carry each repeat's own status and move along with it.
      const shift = daysBetween(dayOf(t.due), dayOf(next.due));
      next.occ = Object.fromEntries(Object.entries(t.occ).map(([k, v]) => [addDays(k, shift), v]));
      next.moved = Object.fromEntries(Object.entries(t.moved).map(([k, v]) => [addDays(k, shift), shiftStamp(v, shift)]));
    }
    // A new deadline or repeat re-arms its reminders. Changing only the reminder list does not
    // re-announce what already fired (each reminder key fires once).
    if (next.due !== t.due || next.recur?.freq !== t.recur?.freq || next.recur?.until !== t.recur?.until) clearFired(d, id);
    next.updatedAt = stamp(now);
    Object.assign(t, next);
    return events;
  }
  const shiftStamp = (v, n) => (isAllDay(v) ? addDays(v, n) : `${addDays(dayOf(v), n)}T${timeOf(v)}`);

  function deleteTask(d, id) {
    d.tasks = d.tasks.filter((t) => t.id !== id);
    clearFired(d, id);
  }

  function clearFired(d, taskId) {
    for (const k of Object.keys(d.fired)) if (k.startsWith(`${taskId}|`)) delete d.fired[k];
  }

  /** Status of one repeat of a repeating task. */
  function setOccurrenceStatus(d, id, key, status, now = new Date()) {
    const t = getTask(d, id);
    if (!STATUS_IDS.includes(status)) throw new Error(`Unknown status "${status}".`);
    const before = t.occ[key] || seriesDefault(t);
    if (status === seriesDefault(t)) delete t.occ[key]; else t.occ[key] = status;
    t.updatedAt = stamp(now);
    if (before === status) return [];
    return [{ type: 'status', taskId: id, text: `“${t.title}” (${fmtDay(key)}) moved from ${statusLabel(before)} to ${statusLabel(status)}.` }];
  }
  // A series marked Completed, Cancelled or On hold applies to every repeat that has no status of its own.
  const seriesDefault = (t) => (['completed', 'cancelled', 'blocked'].includes(t.status) ? t.status : 'pending');

  /** Move one repeat to another date and time without moving the rest of the series. */
  function moveOccurrence(d, id, key, newDue) {
    const t = getTask(d, id);
    if (!parse(newDue)) throw new Error('The new date is not valid.');
    if (t.recur.freq === 'none') throw new Error('This task does not repeat.');
    const own = isAllDay(t.due) ? key : `${key}T${timeOf(t.due)}`;
    if (newDue === own) delete t.moved[key]; else t.moved[key] = newDue;
    for (const k of Object.keys(d.fired)) if (k.startsWith(`${id}|${key}|`)) delete d.fired[k];
  }

  /** Move a one-off task to another day (drag and drop), keeping its time and its start-to-deadline length. */
  function moveToDay(d, id, toDay, now = new Date()) {
    const t = getTask(d, id);
    if (!t.due) return updateTask(d, id, { due: toDay }, now);
    const shift = daysBetween(dayOf(t.due), toDay);
    if (!shift) return [];
    const patch = { due: isAllDay(t.due) ? toDay : `${toDay}T${timeOf(t.due)}` };
    if (t.start) patch.start = `${addDays(dayOf(t.start), shift)}T${timeOf(t.start)}`;
    if (t.recur.freq !== 'none' && t.recur.until) patch.recur = { ...t.recur, until: addDays(t.recur.until, shift) };
    return updateTask(d, id, patch, now);
  }

  // ---------- repeats ----------
  const dow = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
  /** The original dates of a repeating task that fall between fromKey and toKey, computed from the range, not walked from the start. */
  function* repeats(t, fromKey, toKey) {
    const first = dayOf(t.due);
    const last = t.recur.until && t.recur.until < toKey ? t.recur.until : toKey;
    if (last < first || last < fromKey) return;
    const from = fromKey > first ? fromKey : first;
    const f = t.recur.freq;
    if (f === 'daily' || f === 'weekdays') {
      for (let k = from, i = 0; k <= last && i < MAX_ITER; k = addDays(k, 1), i++) {
        // the task's own first deadline always shows, even on a weekend (as .ics does)
        if (f === 'weekdays' && k !== first && (dow(k) === 0 || dow(k) === 6)) continue;
        yield k;
      }
    } else if (f === 'weekly') {
      const off = Math.ceil(daysBetween(first, from) / 7) * 7;
      for (let k = addDays(first, off), i = 0; k <= last && i < MAX_ITER; k = addDays(k, 7), i++) yield k;
    } else if (f === 'monthly') {
      const [y0, m0, d0] = first.split('-').map(Number);
      const [yf, mf] = from.split('-').map(Number);
      for (let i = Math.max(0, (yf - y0) * 12 + (mf - m0) - 1), n = 0; n < MAX_ITER; i++, n++) {
        const mi = m0 - 1 + i, y = y0 + Math.floor(mi / 12), m = mi % 12;
        const k = `${y}-${pad(m + 1)}-${pad(Math.min(d0, daysInMonth(y, m)))}`;
        if (k > last) break;
        if (k >= from) yield k;
      }
    }
  }
  const isRepeatKey = (t, k) => { for (const x of repeats(t, k, k)) if (x === k) return true; return false; };

  /** Wall-clock arithmetic (stays right across daylight-saving changes): the time `mins` minutes before `s`. */
  function wallMinus(s, mins) {
    const [y, mo, d] = dayOf(s).split('-').map(Number);
    const [h, mi] = (timeOf(s) || '23:59').split(':').map(Number);
    return stamp(new Date(y, mo - 1, d, h, mi - mins));
  }
  /** Wall-clock minutes from a to b (both "YYYY-MM-DDTHH:mm"). */
  function wallSpan(a, b) {
    const [ha, ma] = timeOf(a).split(':').map(Number), [hb, mb] = timeOf(b).split(':').map(Number);
    return daysBetween(dayOf(a), dayOf(b)) * 1440 + (hb * 60 + mb) - (ha * 60 + ma);
  }

  /**
   * Every deadline between two days (inclusive), sorted: one-off tasks and each repeat of a repeating task.
   * Each entry: { task, key (the repeat's own date), due, start, status, recurring, moved }.
   */
  function occurrencesInRange(d, fromKey, toKey, { includeClosed = true } = {}) {
    const out = [];
    for (const t of d.tasks) {
      if (!t.due) continue;
      if (t.recur.freq === 'none') {
        const k = dayOf(t.due);
        if (k >= fromKey && k <= toKey) out.push({ task: t, key: k, due: t.due, start: t.start, status: t.status, recurring: false, moved: false });
        continue;
      }
      const span = t.start ? wallSpan(t.start, t.due) : 0;
      const push = (k, due, moved) => {
        const start = t.start && !isAllDay(due) ? wallMinus(due, span) : '';
        out.push({ task: t, key: k, due, start, status: t.occ[k] || seriesDefault(t), recurring: true, moved });
      };
      for (const k of repeats(t, fromKey, toKey)) {
        if (t.moved[k]) continue; // shown at its new date (below), wherever that is
        push(k, isAllDay(t.due) ? k : `${k}T${timeOf(t.due)}`, false);
      }
      for (const [k, due] of Object.entries(t.moved)) {
        const dk = dayOf(due);
        if (dk >= fromKey && dk <= toKey && isRepeatKey(t, k)) push(k, due, true);
      }
    }
    const res = includeClosed ? out : out.filter((o) => !CLOSED.has(o.status));
    return res.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.task.title.localeCompare(b.task.title)));
  }

  /** How busy each day in a range is: { count, workstreams, clash } per day key, from one pass (for month and week views). */
  function loadsInRange(d, fromKey, toKey) {
    const map = new Map();
    for (const o of occurrencesInRange(d, fromKey, toKey, { includeClosed: false })) {
      const k = dayOf(o.due);
      if (!map.has(k)) map.set(k, { count: 0, ws: new Set() });
      const e = map.get(k);
      e.count++;
      e.ws.add(o.task.workstreamId);
    }
    const out = new Map();
    for (const [k, e] of map) out.set(k, { count: e.count, workstreams: e.ws.size, clash: e.ws.size >= 2 });
    return out;
  }

  /** How busy a day is across workstreams; a clash is two or more workstreams with open deadlines that day. */
  function dayLoad(d, key) {
    const occ = occurrencesInRange(d, key, key, { includeClosed: false });
    const ws = new Set(occ.map((o) => o.task.workstreamId));
    return { count: occ.length, workstreams: ws.size, clash: ws.size >= 2, items: occ };
  }

  const isOverdue = (o, now = new Date()) => !CLOSED.has(o.status) && parse(o.due) < now;

  // ---------- reminders ----------
  function whenText(due, now) {
    const diff = daysBetween(dayKey(now), dayOf(due));
    const at = isAllDay(due) ? '' : ` at ${fmtTime(timeOf(due))}`;
    if (diff === 0) return `today${at}`;
    if (diff === 1) return `tomorrow${at}`;
    return `on ${fmtWhen(due)}`;
  }

  /**
   * Reminders and overdue notices due now. Each fires once (recorded in d.fired). If several reminders for one
   * deadline are due at once (the app was closed), only the latest is shown. Missed repeats of one task are
   * reported as one overdue notice, not one per repeat. All-day deadlines remind relative to 9:00 that day.
   */
  function dueReminders(d, now = new Date()) {
    const out = [];
    const nowKey = dayKey(now);
    const occ = occurrencesInRange(d, addDays(nowKey, -OVERDUE_WINDOW_DAYS), addDays(nowKey, 3), { includeClosed: false });
    const overdue = new Map(); // taskId -> occurrences newly overdue
    for (const o of occ) {
      const due = parse(o.due);
      const base = `${o.task.id}|${o.key}|`;
      if (now <= due) {
        const at = isAllDay(o.due) ? parse(`${o.due}T09:00`) : due;
        const ready = o.task.reminders.filter((m) => now >= new Date(at - m * 60000) && !d.fired[`${base}r${m}`]);
        if (!ready.length) continue;
        for (const m of ready) d.fired[`${base}r${m}`] = stamp(now);
        out.push({ type: 'reminder', taskId: o.task.id, key: o.key, text: `${prefixOf(d, o.task)}“${o.task.title}” is due ${whenText(o.due, now)}.` });
      } else if (!d.fired[`${base}over`]) {
        d.fired[`${base}over`] = stamp(now);
        for (const m of o.task.reminders) d.fired[`${base}r${m}`] = d.fired[`${base}r${m}`] || stamp(now);
        if (!overdue.has(o.task.id)) overdue.set(o.task.id, []);
        overdue.get(o.task.id).push(o);
      }
    }
    for (const list of overdue.values()) {
      const last = list[list.length - 1];
      const text = list.length === 1
        ? `${prefixOf(d, last.task)}“${last.task.title}” is overdue (was due ${fmtWhen(last.due)}).`
        : `${prefixOf(d, last.task)}“${last.task.title}”: ${list.length} repeats are overdue (latest ${fmtWhen(last.due)}).`;
      out.push({ type: 'overdue', taskId: last.task.id, key: last.key, text });
    }
    pruneFired(d, now);
    return out;
  }
  const prefixOf = (d, t) => { const ws = d.workstreams.find((w) => w.id === t.workstreamId); return ws ? `${ws.name}: ` : ''; };
  function pruneFired(d, now) {
    const cut = stamp(new Date(now - 90 * 86400000));
    for (const [k, v] of Object.entries(d.fired)) if (v < cut) delete d.fired[k];
  }

  function pushNotification(d, ev, now = new Date()) {
    d.notifications.push({ id: newId('n'), at: stamp(now), type: ev.type, taskId: ev.taskId || '', text: ev.text, read: false });
    if (d.notifications.length > 100) d.notifications = d.notifications.slice(-100);
  }

  // ---------- exports ----------
  const icsStamp = (s) => s.replace(/[-:]/g, '') + (isAllDay(s) ? '' : '00');
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  // UTF-8 length of one code point (RFC 5545 folds at 75 octets, never inside a character).
  const utf8Len = (ch) => { const c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; };
  function fold(line) {
    const parts = [];
    let cur = '', bytes = 0, limit = 75;
    for (const ch of line) {
      const b = utf8Len(ch);
      if (bytes + b > limit) { parts.push(cur); cur = ' '; bytes = 1; limit = 75; }
      cur += ch; bytes += b;
    }
    parts.push(cur);
    return parts.join('\r\n');
  }
  function eventTimes(due, start) {
    if (isAllDay(due)) return { allDay: true, s: due, e: addDays(due, 1) };
    return { allDay: false, s: start || wallMinus(due, 60), e: due };
  }
  /** RRULE that matches how the app repeats (monthly on the 29th-31st falls on the month's last day when shorter). */
  function rrule(t, { dateOnlyUntil = isAllDay(t.due) } = {}) {
    const d0 = +dayOf(t.due).slice(8);
    const base = {
      daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY',
      monthly: d0 > 28 ? `FREQ=MONTHLY;BYMONTHDAY=${Array.from({ length: d0 - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1` : 'FREQ=MONTHLY',
    }[t.recur.freq];
    if (!t.recur.until) return base;
    return `${base};UNTIL=${t.recur.until.replace(/-/g, '')}${dateOnlyUntil ? '' : 'T235959'}`;
  }
  function vevent(t, ws, uid, due, start, now, extra = [], status = t.status) {
    const { allDay, s, e } = eventTimes(due, start);
    const L = ['BEGIN:VEVENT', `UID:${uid}@briefready`, `DTSTAMP:${now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`];
    if (allDay) L.push(`DTSTART;VALUE=DATE:${icsStamp(s)}`, `DTEND;VALUE=DATE:${icsStamp(e)}`);
    else L.push(`DTSTART:${icsStamp(s)}`, `DTEND:${icsStamp(e)}`);
    L.push(`SUMMARY:${icsText(t.title)}`);
    const desc = [t.notes, `Status: ${statusLabel(status)}`].filter(Boolean).join('\n');
    L.push(`DESCRIPTION:${icsText(desc)}`);
    if (ws) L.push(`CATEGORIES:${icsText(ws.name)}`);
    if (status === 'cancelled') L.push('STATUS:CANCELLED');
    L.push(...extra);
    for (const m of t.reminders) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(t.title)}`, `TRIGGER:-PT${m}M`, 'END:VALARM');
    L.push('END:VEVENT');
    return L;
  }
  function toICS(d, { now = new Date(), taskIds = null } = {}) {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BriefReady//Calendar//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:BriefReady'];
    for (const t of d.tasks) {
      if (!t.due || (taskIds && !taskIds.includes(t.id))) continue;
      const ws = d.workstreams.find((w) => w.id === t.workstreamId);
      const extra = [];
      if (t.recur.freq !== 'none') {
        extra.push(`RRULE:${rrule(t)}`);
        const span = t.start ? wallSpan(t.start, t.due) : 60;
        // Moved and cancelled repeats are taken out of the series. EXDATE must equal that repeat's DTSTART.
        const out = new Set([...Object.keys(t.moved), ...Object.entries(t.occ).filter(([, v]) => v === 'cancelled').map(([k]) => k)]);
        for (const k of out) {
          extra.push(isAllDay(t.due) ? `EXDATE;VALUE=DATE:${k.replace(/-/g, '')}` : `EXDATE:${icsStamp(wallMinus(`${k}T${timeOf(t.due)}`, span))}`);
        }
        L.push(...vevent(t, ws, t.id, t.due, t.start, now, extra));
        for (const [k, due] of Object.entries(t.moved)) {
          if (t.occ[k] === 'cancelled') continue;
          L.push(...vevent(t, ws, `${t.id}-${k}`, due, isAllDay(due) ? '' : wallMinus(due, span), now, [], t.occ[k] || seriesDefault(t)));
        }
      } else {
        L.push(...vevent(t, ws, t.id, t.due, t.start, now));
      }
    }
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  /** "Add to Google Calendar" link for a task (or one repeat of it: pass { due, start }). */
  function googleCalendarUrl(t, occ = null, ws = null) {
    const due = occ?.due || t.due;
    const { allDay, s, e } = eventTimes(due, occ ? occ.start : t.start);
    const fmt = (x) => (allDay ? x.replace(/-/g, '') : icsStamp(x));
    const details = [t.notes, ws ? `Workstream: ${ws.name}` : '', `Status: ${statusLabel(occ?.status || t.status)}`, 'From BriefReady'].filter(Boolean).join('\n');
    const p = new URLSearchParams({ action: 'TEMPLATE', text: t.title, dates: `${fmt(s)}/${fmt(e)}`, details });
    if (t.recur.freq !== 'none' && !occ) p.set('recur', `RRULE:${rrule(t, { dateOnlyUntil: true })}`);
    return `https://calendar.google.com/calendar/render?${p.toString()}`;
  }

  /** A short status update for one workstream, ready to paste into WhatsApp or an email to the client. */
  function workstreamUpdate(d, wsId, now = new Date()) {
    const ws = d.workstreams.find((w) => w.id === wsId);
    if (!ws) throw new Error('That workstream no longer exists.');
    const tasks = d.tasks.filter((t) => t.workstreamId === wsId);
    const one = (t) => (t.due ? `${t.title} (due ${fmtDay(dayOf(nextDue(t, now) || t.due))})` : t.title);
    const recentCut = stamp(new Date(now - 14 * 86400000));
    // A one-off pending task whose deadline has passed is late, not "coming up".
    const late = tasks.filter((t) => t.status === 'pending' && t.due && t.recur.freq === 'none' && parse(t.due) < now);
    const groups = [
      ['Done', [
        ...tasks.filter((t) => t.status === 'completed' && t.completedAt >= recentCut).map((t) => t.title),
        ...tasks.filter((t) => t.recur.freq !== 'none').flatMap((t) => Object.entries(t.occ)
          .filter(([k, v]) => v === 'completed' && k >= dayOf(recentCut) && k <= dayKey(now)).sort().map(([k]) => `${t.title} (${fmtDay(k)})`)),
      ]],
      ['In progress', tasks.filter((t) => t.status === 'ongoing').map(one)],
      ['Waiting on you', tasks.filter((t) => t.status === 'waiting').map(one)],
      ['On hold', tasks.filter((t) => t.status === 'blocked').map(one)],
      ['Running late', late.map((t) => `${t.title} (was due ${fmtDay(dayOf(t.due))})`)],
      ['Coming up', tasks.filter((t) => t.status === 'pending' && !late.includes(t)).sort((a, b) => (nextDue(a, now) || '9') < (nextDue(b, now) || '9') ? -1 : 1).slice(0, 5).map(one)],
    ];
    const lines = [`Update on ${ws.name} (${fmtDay(dayKey(now))}):`];
    for (const [label, items] of groups) if (items.length) lines.push(`${label}: ${items.join(', ')}`);
    if (lines.length === 1) lines.push('Nothing scheduled yet.');
    return lines.join('\n');
  }

  /** The next open deadline of a task from now (for repeating tasks, the next repeat). */
  function nextDue(t, now = new Date()) {
    if (!t.due) return '';
    if (t.recur.freq === 'none') return t.due;
    const k = dayKey(now);
    const o = occurrencesInRange({ tasks: [t] }, k, addDays(k, 400), { includeClosed: false })[0];
    return o ? o.due : '';
  }

  function statusLabel(id) { return STATUSES.find((s) => s.id === id)?.label || id; }

  window.__brCalendarCore = {
    STATUSES, CLOSED, FREQS, REMINDER_CHOICES, DEFAULT_REMINDERS, COLORS, MONTHS,
    emptyData, parseData, addWorkstream, updateWorkstream, removeWorkstream,
    addTask, updateTask, deleteTask, getTask, setOccurrenceStatus, moveOccurrence, moveToDay,
    occurrencesInRange, loadsInRange, dayLoad, isOverdue, dueReminders, pushNotification,
    toICS, googleCalendarUrl, workstreamUpdate, nextDue, statusLabel,
    util: { parse, isAllDay, dayKey, stamp, dayOf, timeOf, addDays, daysBetween, fmtDay, fmtTime, fmtWhen, daysInMonth },
  };
})();
