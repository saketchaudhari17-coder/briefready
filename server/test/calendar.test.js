// Calendar logic (site/calendar-core.js): tasks with deadlines across parallel workstreams,
// six statuses with history, recurring tasks, reminders, Google Calendar / .ics export.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
function core() {
  const win = { URLSearchParams }; // browser globals the script uses
  win.window = win;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'site', 'calendar-core.js'), 'utf8'), win);
  return win.__brCalendarCore;
}
const plain = (v) => JSON.parse(JSON.stringify(v));

function seed(C) {
  const d = C.emptyData();
  const reel = C.addWorkstream(d, { name: 'Brand reel – Chai Co.' });
  const web = C.addWorkstream(d, { name: 'Bakery website' });
  return { d, reel, web };
}

test('calendar: six statuses, in a fixed order with readable labels', () => {
  const C = core();
  assert.deepEqual(plain(C.STATUSES.map((s) => s.id)), ['pending', 'ongoing', 'waiting', 'blocked', 'completed', 'cancelled']);
  assert.equal(C.statusLabel('waiting'), 'Waiting on client');
  assert.equal(C.statusLabel('blocked'), 'On hold');
});

test('calendar: tasks need a title and a valid deadline; the start cannot be after the deadline', () => {
  const C = core();
  const { d, reel } = seed(C);
  assert.throws(() => C.addTask(d, { title: '  ', workstreamId: reel.id, due: '2026-12-14T18:00' }), /title/i);
  assert.throws(() => C.addTask(d, { title: 'Edit cut 1', workstreamId: reel.id, due: 'not a date' }), /date/i);
  assert.throws(() => C.addTask(d, { title: 'Edit cut 1', workstreamId: reel.id, due: '2026-12-14T18:00', start: '2026-12-15T10:00' }), /start/i);
  assert.throws(() => C.addTask(d, { title: 'Edit cut 1', workstreamId: 'nope', due: '2026-12-14T18:00' }), /workstream/i);
  const t = C.addTask(d, { title: 'Edit cut 1', workstreamId: reel.id, due: '2026-12-14T18:00' });
  assert.equal(t.status, 'pending');
  assert.equal(d.tasks.length, 1);
  const undated = C.addTask(d, { title: 'Collect logo files', workstreamId: reel.id });
  assert.equal(undated.due, '', 'a task without a deadline is allowed (listed as unscheduled)');
});

test('calendar: a status change is recorded in history and produces an update notification', () => {
  const C = core();
  const { d, web } = seed(C);
  const t = C.addTask(d, { title: 'Home page design', workstreamId: web.id, due: '2026-12-15T17:00' });
  const ev = C.updateTask(d, t.id, { status: 'ongoing' }, new Date('2026-12-13T10:00'));
  assert.equal(d.tasks[0].status, 'ongoing');
  assert.equal(d.tasks[0].history.at(-1).to, 'ongoing');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].type, 'status');
  assert.match(ev[0].text, /Home page design.*Pending.*Ongoing/);
  C.updateTask(d, t.id, { status: 'completed' }, new Date('2026-12-14T10:00'));
  assert.equal(d.tasks[0].completedAt, '2026-12-14T10:00');
  assert.throws(() => C.updateTask(d, t.id, { status: 'done-ish' }), /status/i);
  const moved = C.updateTask(d, t.id, { due: '2026-12-16T17:00' }, new Date('2026-12-14T11:00'));
  assert.equal(moved[0].type, 'rescheduled');
});

test('calendar: recurring tasks repeat daily, on weekdays, weekly and monthly, and stop at "until"', () => {
  const C = core();
  const { d, reel } = seed(C);
  const daily = C.addTask(d, { title: 'Post a story', workstreamId: reel.id, due: '2026-12-01T19:00', recur: { freq: 'daily', until: '2026-12-05' } });
  const occ = C.occurrencesInRange(d, '2026-12-01', '2026-12-31').filter((o) => o.task.id === daily.id);
  assert.deepEqual(plain(occ.map((o) => o.due)), ['2026-12-01T19:00', '2026-12-02T19:00', '2026-12-03T19:00', '2026-12-04T19:00', '2026-12-05T19:00']);

  const wk = C.addTask(d, { title: 'Weekday stand-up', workstreamId: reel.id, due: '2026-12-11T10:00', recur: { freq: 'weekdays' } }); // a Friday
  const wkOcc = C.occurrencesInRange(d, '2026-12-11', '2026-12-15').filter((o) => o.task.id === wk.id).map((o) => o.due);
  assert.deepEqual(plain(wkOcc), ['2026-12-11T10:00', '2026-12-14T10:00', '2026-12-15T10:00'], 'skips Sat and Sun');

  const mo = C.addTask(d, { title: 'Invoice', workstreamId: reel.id, due: '2026-01-31T12:00', recur: { freq: 'monthly' } });
  const moOcc = C.occurrencesInRange(d, '2026-02-01', '2026-04-30').filter((o) => o.task.id === mo.id).map((o) => o.due);
  assert.deepEqual(plain(moOcc), ['2026-02-28T12:00', '2026-03-31T12:00', '2026-04-30T12:00'], 'clamped to the month end');
});

test('calendar: each repeat has its own status, and one repeat can be moved without moving the series', () => {
  const C = core();
  const { d, reel } = seed(C);
  const t = C.addTask(d, { title: 'Weekly reel', workstreamId: reel.id, due: '2026-12-07T18:00', recur: { freq: 'weekly' } });
  C.setOccurrenceStatus(d, t.id, '2026-12-14', 'completed');
  C.moveOccurrence(d, t.id, '2026-12-21', '2026-12-22T09:00');
  const occ = C.occurrencesInRange(d, '2026-12-07', '2026-12-28').map((o) => [o.due, o.status]);
  assert.deepEqual(plain(occ), [
    ['2026-12-07T18:00', 'pending'],
    ['2026-12-14T18:00', 'completed'],
    ['2026-12-22T09:00', 'pending'],
    ['2026-12-28T18:00', 'pending'],
  ]);
});

test('calendar: moving a one-off task (drag and drop) keeps its time of day and its start-to-deadline length', () => {
  const C = core();
  const { d, web } = seed(C);
  const t = C.addTask(d, { title: 'Client call', workstreamId: web.id, start: '2026-12-14T15:00', due: '2026-12-14T16:30' });
  C.moveToDay(d, t.id, '2026-12-17');
  assert.equal(d.tasks[0].due, '2026-12-17T16:30');
  assert.equal(d.tasks[0].start, '2026-12-17T15:00');
});

test('calendar: reminders fire once each, overdue fires once, and finished tasks stay quiet', () => {
  const C = core();
  const { d, web } = seed(C);
  const t = C.addTask(d, { title: 'Send wireframes', workstreamId: web.id, due: '2026-12-14T18:00', reminders: [1440, 60] });
  C.addTask(d, { title: 'Done already', workstreamId: web.id, due: '2026-12-14T18:00', status: 'completed', reminders: [60] });

  assert.equal(C.dueReminders(d, new Date('2026-12-13T17:00')).length, 0, 'nothing 25 h before');
  const day = C.dueReminders(d, new Date('2026-12-13T18:05'));
  assert.equal(day.length, 1);
  assert.match(day[0].text, /Send wireframes.*tomorrow|Send wireframes.*1 day/i);
  assert.equal(C.dueReminders(d, new Date('2026-12-13T18:10')).length, 0, 'not fired twice');
  assert.equal(C.dueReminders(d, new Date('2026-12-14T17:01')).length, 1, 'the 1-hour reminder');
  const late = C.dueReminders(d, new Date('2026-12-14T18:30'));
  assert.equal(late.length, 1);
  assert.equal(late[0].type, 'overdue');
  assert.equal(C.dueReminders(d, new Date('2026-12-14T19:30')).length, 0);
  C.updateTask(d, t.id, { status: 'completed' });
  assert.equal(C.dueReminders(d, new Date('2026-12-20T10:00')).length, 0);
});

test('calendar: clashes across workstreams are found (two workstreams due the same day)', () => {
  const C = core();
  const { d, reel, web } = seed(C);
  C.addTask(d, { title: 'Final reel export', workstreamId: reel.id, due: '2026-12-18T12:00' });
  C.addTask(d, { title: 'Launch website', workstreamId: web.id, due: '2026-12-18T20:00' });
  C.addTask(d, { title: 'Cancelled thing', workstreamId: web.id, due: '2026-12-19T20:00', status: 'cancelled' });
  const load = C.dayLoad(d, '2026-12-18');
  assert.equal(load.count, 2);
  assert.equal(load.workstreams, 2);
  assert.equal(load.clash, true);
  assert.equal(C.dayLoad(d, '2026-12-19').count, 0, 'cancelled tasks do not count');
});

test('calendar: .ics export is valid, escaped, repeats and reminds; Google Calendar link has the right dates', () => {
  const C = core();
  const { d, reel } = seed(C);
  C.addTask(d, { title: 'Reel, v2; colour grade', notes: 'Line 1\nLine 2', workstreamId: reel.id, due: '2026-12-14T18:00', reminders: [60], recur: { freq: 'weekly', until: '2027-01-31' } });
  const ics = C.toICS(d, { now: new Date('2026-12-13T10:00:00Z') });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.trimEnd().endsWith('END:VCALENDAR'));
  assert.match(ics, /SUMMARY:Reel\\, v2\\; colour grade/);
  assert.match(ics, /DESCRIPTION:Line 1\\nLine 2/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;UNTIL=20270131T235959/);
  assert.match(ics, /BEGIN:VALARM\r\nACTION:DISPLAY\r\n.*\r\nTRIGGER:-PT60M/s);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, `line folded: ${line}`);
  const url = C.googleCalendarUrl(d.tasks[0]);
  assert.match(url, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);
  assert.match(url, /dates=20261214T170000%2F20261214T180000/);
});

test('calendar: a workstream update reads like a message to send', () => {
  const C = core();
  const { d, web } = seed(C);
  const a = C.addTask(d, { title: 'Home page', workstreamId: web.id, due: '2026-12-12T18:00' });
  C.updateTask(d, a.id, { status: 'completed' }, new Date('2026-12-12T17:00'));
  C.addTask(d, { title: 'Menu page', workstreamId: web.id, due: '2026-12-15T18:00', status: 'ongoing' });
  C.addTask(d, { title: 'Get photos', workstreamId: web.id, due: '2026-12-11T18:00', status: 'waiting' });
  const msg = C.workstreamUpdate(d, web.id, new Date('2026-12-13T10:00'));
  assert.match(msg, /Bakery website/);
  assert.match(msg, /Done: Home page/);
  assert.match(msg, /In progress: Menu page \(due 15 Dec\)/);
  assert.match(msg, /Waiting on you: Get photos/);
  C.addTask(d, { title: 'Logo files', workstreamId: web.id, due: '2026-12-12T18:00' });
  const late = C.workstreamUpdate(d, web.id, new Date('2026-12-13T10:00'));
  assert.match(late, /Running late: Logo files \(was due 12 Dec\)/, 'a missed pending deadline is not listed as "coming up"');
  assert.doesNotMatch(late, /Coming up: .*Logo files/);
});

test('calendar: corrupt or foreign saved data loads as an empty calendar instead of crashing', () => {
  const C = core();
  for (const raw of [null, '', '{bad json', '[]', '{"v":99}', '{"v":1,"tasks":"x","workstreams":[{}]}']) {
    const d = C.parseData(raw);
    assert.ok(Array.isArray(d.tasks) && Array.isArray(d.workstreams), String(raw));
  }
  const good = C.emptyData();
  C.addWorkstream(good, { name: 'X' });
  assert.equal(C.parseData(JSON.stringify(good)).workstreams[0].name, 'X');
});
