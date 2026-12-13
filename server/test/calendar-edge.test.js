// Edge-case regression tests written by the QA review (review/D-qa.md); kept in the repo.
// D-qa: edge cases for site/calendar-core.js not covered by server/test/calendar.test.js.
// Run: node --test /home/claude/psy/review/tests/d-core-edge.test.mjs
// Each test asserts the CORRECT behaviour; a failure is a finding (see D-qa.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = new URL('../../site/calendar-core.js', import.meta.url);
function core() {
  const win = { URLSearchParams };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(SRC, 'utf8'), win);
  return win.__brCalendarCore;
}
const plain = (v) => JSON.parse(JSON.stringify(v));
function seed(C) {
  const d = C.emptyData();
  const a = C.addWorkstream(d, { name: 'Reel' });
  const b = C.addWorkstream(d, { name: 'Web' });
  return { d, a, b };
}
// Minimal RFC 5545 reader: unfold, then the instances an RRULE calendar app would show for one VEVENT.
function unfold(ics) { return ics.replace(/\r\n /g, '').split('\r\n'); }
function events(ics) {
  const out = []; let cur = null;
  for (const l of unfold(ics)) {
    if (l === 'BEGIN:VEVENT') cur = { lines: [] };
    else if (l === 'END:VEVENT') { out.push(cur); cur = null; }
    else if (cur && !/^(BEGIN|END):VALARM|^ACTION|^TRIGGER/.test(l)) cur.lines.push(l);
  }
  return out.map((e) => {
    const get = (p) => e.lines.filter((l) => l.startsWith(p)).map((l) => l.slice(l.indexOf(':') + 1));
    return { uid: get('UID:')[0], dtstart: get('DTSTART')[0], rrule: get('RRULE:')[0] || '', exdate: get('EXDATE') };
  });
}

// ---- .ics ----
test('ics: a moved repeat is excluded from the series (EXDATE equals the DTSTART of that instance)', () => {
  const C = core();
  const { d, a } = seed(C);
  // timed weekly task with no start: DTSTART is one hour before the deadline (eventTimes)
  const t = C.addTask(d, { title: 'Weekly reel', workstreamId: a.id, due: '2026-12-07T18:00', recur: { freq: 'weekly' } });
  C.moveOccurrence(d, t.id, '2026-12-14', '2026-12-15T10:00');
  const [series] = events(C.toICS(d, { now: new Date('2026-12-01T00:00:00Z') }));
  const seriesTime = series.dtstart.slice(8); // e.g. T170000
  const exTime = series.exdate[0].slice(8);
  assert.equal(exTime, seriesTime, `EXDATE ${series.exdate[0]} must match the instance start ${'20261214' + seriesTime}; otherwise the moved repeat shows twice in Google/Apple Calendar`);
});

test('ics: same with an explicit start time', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'Call', workstreamId: a.id, start: '2026-12-07T15:30', due: '2026-12-07T16:00', recur: { freq: 'weekly' } });
  C.moveOccurrence(d, t.id, '2026-12-14', '2026-12-16T16:00');
  const [series] = events(C.toICS(d, { now: new Date('2026-12-01T00:00:00Z') }));
  assert.equal(series.exdate[0], '20261214T153000', `got ${series.exdate[0]}; DTSTART is ${series.dtstart}`);
});

test('ics: UNTIL of an all-day repeating task is a DATE (RFC 5545 3.3.10: UNTIL must have the same value type as DTSTART)', () => {
  const C = core();
  const { d, a } = seed(C);
  C.addTask(d, { title: 'Post', workstreamId: a.id, due: '2026-12-07', recur: { freq: 'daily', until: '2026-12-10' } });
  const [ev] = events(C.toICS(d));
  assert.match(ev.dtstart, /^\d{8}$/);
  assert.match(ev.rrule, /UNTIL=20261210(;|$)/, `got RRULE:${ev.rrule}`);
});

test('ics: a moved repeat keeps its start-to-deadline length in its own VEVENT', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'Shoot', workstreamId: a.id, start: '2026-12-07T09:00', due: '2026-12-07T13:00', recur: { freq: 'weekly' } });
  C.moveOccurrence(d, t.id, '2026-12-14', '2026-12-15T13:00');
  const ev = events(C.toICS(d)).find((e) => e.uid.includes('2026-12-14'));
  assert.equal(ev.dtstart, '20261215T090000', `the in-app block runs 09:00-13:00, the export ${ev.dtstart}`);
});

// ---- repeats ----
test('repeats: a series marked Completed stops reminding (its repeats are not all still "Pending")', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'Daily story', workstreamId: a.id, due: '2026-12-10T19:00', recur: { freq: 'daily' } });
  C.updateTask(d, t.id, { status: 'completed' }, new Date('2026-12-12T10:00'));
  const statuses = C.occurrencesInRange(d, '2026-12-13', '2026-12-14').map((o) => o.status);
  const rem = C.dueReminders(d, new Date('2026-12-13T18:30'));
  assert.ok(!statuses.every((s) => s === 'pending') || rem.length === 0,
    `series is Completed but repeats read ${statuses} and ${rem.length} reminder(s) fired: ${rem.map((r) => r.text)}`);
});

test('repeats: changing the series deadline does not silently drop per-repeat statuses', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'Weekly reel', workstreamId: a.id, due: '2026-12-07T18:00', recur: { freq: 'weekly' } });
  C.setOccurrenceStatus(d, t.id, '2026-12-14', 'completed');
  C.updateTask(d, t.id, { due: '2026-12-08T18:00' }); // series moves to Tuesdays
  const done = C.occurrencesInRange(d, '2026-12-07', '2026-12-31').filter((o) => o.status === 'completed');
  assert.equal(done.length, 1, `completed repeat lost; orphaned occ keys: ${JSON.stringify(plain(d.tasks[0].occ))}`);
});

test('repeats: a weekday series whose first deadline falls on a Saturday still shows that deadline (or is refused)', () => {
  const C = core();
  const { d, a } = seed(C);
  let t;
  try { t = C.addTask(d, { title: 'Stand-up', workstreamId: a.id, due: '2026-12-12T10:00', recur: { freq: 'weekdays' } }); } catch { return; } // refusing is fine
  const first = C.occurrencesInRange(d, '2026-12-12', '2026-12-12');
  assert.equal(first.length, 1, 'the task\'s own deadline (Sat 12 Dec) is silently missing from every view');
});

test('repeats: a repeat moved more than 62 days earlier still appears on its new date', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'Monthly invoice', workstreamId: a.id, due: '2026-12-01T12:00', recur: { freq: 'monthly' } });
  C.moveOccurrence(d, t.id, '2027-04-01', '2026-12-20T12:00');
  const dec20 = C.occurrencesInRange(d, '2026-12-20', '2026-12-20');
  assert.equal(dec20.length, 1, 'moved repeat vanished: occurrencesInRange only looks 62 days past the range end');
});

// ---- reminders ----
test('reminders: the "At the deadline" (0 min) reminder fires as a reminder, not only as "overdue"', () => {
  const C = core();
  const { d, a } = seed(C);
  C.addTask(d, { title: 'Send files', workstreamId: a.id, due: '2026-12-14T18:00', reminders: [0] });
  const ev = C.dueReminders(d, new Date('2026-12-14T18:00'));
  assert.equal(ev.length, 1);
  assert.equal(ev[0].type, 'reminder', `got ${ev[0].type}: ${ev[0].text}`);
});

test('reminders: editing reminders on an overdue task does not re-announce "overdue"', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'Logo', workstreamId: a.id, due: '2026-12-10T18:00', reminders: [60] });
  assert.equal(C.dueReminders(d, new Date('2026-12-11T09:00'))[0].type, 'overdue');
  C.updateTask(d, t.id, { reminders: [60, 1440] });
  const again = C.dueReminders(d, new Date('2026-12-11T09:01'));
  assert.equal(again.length, 0, `fired again: ${again.map((e) => e.text)}`);
});

test('reminders: completing one repeat silences it, the next repeat still reminds', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'Story', workstreamId: a.id, due: '2026-12-13T19:00', recur: { freq: 'daily' }, reminders: [60] });
  C.setOccurrenceStatus(d, t.id, '2026-12-13', 'completed');
  assert.equal(C.dueReminders(d, new Date('2026-12-13T18:30')).length, 0);
  const next = C.dueReminders(d, new Date('2026-12-14T18:30'));
  assert.equal(next.length, 1);
  assert.equal(next[0].key, '2026-12-14');
});

test('reminders: a moved repeat reminds at its new time, not the old one', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'Story', workstreamId: a.id, due: '2026-12-13T19:00', recur: { freq: 'daily' }, reminders: [60] });
  C.moveOccurrence(d, t.id, '2026-12-14', '2026-12-14T22:00');
  C.dueReminders(d, new Date('2026-12-13T20:00')); // flush the 13th (overdue)
  assert.equal(C.dueReminders(d, new Date('2026-12-14T18:30')).filter((e) => e.key === '2026-12-14').length, 0);
  assert.equal(C.dueReminders(d, new Date('2026-12-14T21:05')).filter((e) => e.key === '2026-12-14').length, 1);
});

// ---- validation and data ----
test('validation: messages for each bad editor input', () => {
  const C = core();
  const { d, a } = seed(C);
  const base = { title: 'X', workstreamId: a.id };
  assert.throws(() => C.addTask(d, { ...base, recur: { freq: 'weekly' } }), /repeating task needs a deadline/);
  assert.throws(() => C.addTask(d, { ...base, due: '2026-12-10', recur: { freq: 'daily', until: '2026-12-01' } }), /before the first deadline/);
  assert.throws(() => C.addTask(d, { ...base, start: '2026-12-10T10:00' }), /Add a deadline before adding a start time/);
  assert.throws(() => C.addTask(d, { ...base, due: '2026-12-10T10:00', start: '2026-12-10' }), /start time is not a valid/);
  assert.throws(() => C.addTask(d, { ...base, due: '2026-02-30' }), /deadline is not a valid date/);
  assert.throws(() => C.addTask(d, { ...base, due: '2026-12-10T24:00' }), /deadline is not a valid date/);
  assert.throws(() => C.addWorkstream(d, { name: '   ' }), /name/);
  assert.equal(d.tasks.length, 0, 'no half-made task left behind');
});

test('data: parseData drops duplicate task ids (edits would hit the wrong copy)', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'One', workstreamId: a.id, due: '2026-12-10T10:00' });
  const raw = JSON.parse(JSON.stringify(d));
  raw.tasks.push({ ...raw.tasks[0], title: 'Two' });
  const back = C.parseData(JSON.stringify(raw));
  assert.equal(back.tasks.filter((x) => x.id === t.id).length, 1);
});

test('data: hostile saved data cannot pollute prototypes or crash the views', () => {
  const C = core();
  const raw = { v: 1, workstreams: [{ id: 'w1', name: 'W', color: 'red;background:url(x)' }],
    tasks: [{ id: 't1', title: 'T', workstreamId: 'w1', due: '2026-12-10T10:00', occ: JSON.parse('{"__proto__":{"x":1},"2026-12-10":"completed"}'),
      recur: { freq: 'weekly', until: 'zzz' }, reminders: [60, 'x', 99999], history: 'no' }],
    notifications: [{ text: 'hi', at: 12 }, null, { text: '' }], fired: { a: 1, b: 'x' }, settings: [] };
  const d = C.parseData(JSON.stringify(raw));
  assert.equal(({}).x, undefined);
  assert.match(d.workstreams[0].color, /^#[0-9a-f]{6}$/i);
  assert.deepEqual(plain(d.tasks[0].reminders), [60]);
  assert.equal(d.tasks[0].recur.until, '');
  assert.deepEqual(plain(d.fired), { b: 'x' });
  assert.doesNotThrow(() => { C.occurrencesInRange(d, '2026-12-01', '2027-01-31'); C.dueReminders(d, new Date('2026-12-10T12:00')); C.toICS(d); C.workstreamUpdate(d, 'w1'); });
});

test('workstreamUpdate: a repeat completed this week is reported as Done', () => {
  const C = core();
  const { d, a } = seed(C);
  const t = C.addTask(d, { title: 'Weekly reel', workstreamId: a.id, due: '2026-12-07T18:00', recur: { freq: 'weekly' } });
  C.setOccurrenceStatus(d, t.id, '2026-12-07', 'completed', new Date('2026-12-07T19:00'));
  const msg = C.workstreamUpdate(d, a.id, new Date('2026-12-09T10:00'));
  assert.match(msg, /Done: .*Weekly reel/, msg);
});

test('ics folding: a long title made of 4-byte emoji never splits a character and lines stay <= 75 octets', () => {
  const C = core();
  const { d, a } = seed(C);
  C.addTask(d, { title: '🎬'.repeat(60) + ' é'.repeat(30), workstreamId: a.id, due: '2026-12-10T10:00' });
  const ics = C.toICS(d);
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.ok(!ics.includes('�'));
  assert.ok(unfold(ics).some((l) => l === `SUMMARY:${'🎬'.repeat(60)}${' é'.repeat(30)}`));
});

test('DST: weekly series across a DST change keeps the wall-clock time (run with TZ=America/New_York)', () => {
  const C = core();
  const { d, a } = seed(C);
  C.addTask(d, { title: 'Call', workstreamId: a.id, due: '2027-03-08T09:00', recur: { freq: 'weekly' }, start: '2027-03-08T08:30' });
  const occ = C.occurrencesInRange(d, '2027-03-08', '2027-03-22');
  assert.deepEqual(plain(occ.map((o) => o.start)), ['2027-03-08T08:30', '2027-03-15T08:30', '2027-03-22T08:30']);
});
