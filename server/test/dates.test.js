// Indian festival and relative-date checker (src/analysis/dates.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { findDateHints, festivalDate, workingDaysBetween, istToday } from '../src/analysis/dates.js';

const NOW = new Date('2026-12-07T10:00:00+05:30'); // Monday 7 December 2026, India time
const hints = (t, o = {}) => findDateHints(t, { now: NOW, ...o });

test('festival dates come from the holiday list and pick the next occurrence', () => {
  const today = istToday(NOW);
  assert.equal(festivalDate('diwali', today).date, '2027-10-29'); // 8 Nov 2026 has passed
  assert.equal(festivalDate('christmas', today).date, '2026-12-25');
  assert.equal(festivalDate('holi', today).date, '2027-03-23');
  assert.equal(festivalDate('diwali', istToday(new Date('2026-06-01T00:00:00Z'))).date, '2026-11-08');
});

test('Hinglish offset before a festival: "Diwali ke 10 din pehle"', () => {
  const [h] = hints('Diwali ke 10 din pehle website launch karni hai.');
  assert.equal(h.kind, 'festival');
  assert.equal(h.quote, 'Diwali ke 10 din pehle');
  assert.equal(h.offsetDays, -10);
  assert.equal(h.suggestedDate, '2027-10-19');
  assert.equal(h.reference.date, '2027-10-29');
  assert.equal(h.status, 'to_confirm');
  assert.match(h.question, /\?$/);
  assert.ok(h.notes.some((n) => /already passed/.test(n)));
});

test('English, Hindi (Devanagari) and Hinglish "before Diwali" all resolve to the day before', () => {
  for (const t of ['Must be live before Diwali.', 'वेबसाइट दिवाली से पहले तैयार होनी चाहिए।', 'Diwali se pehle live karna hai']) {
    const [h] = hints(t);
    assert.equal(h.relation, 'before', t);
    assert.equal(h.suggestedDate, '2027-10-28', t);
  }
});

test('after, by and around relations', () => {
  const [after, by] = hints('Holi ke baad payment karenge. Ganesh Chaturthi tak app chahiye.');
  assert.equal(after.relation, 'after');
  assert.equal(after.suggestedDate, '2027-03-24');
  assert.equal(by.relation, 'by');
  assert.equal(by.suggestedDate, '2027-09-04');
  assert.ok(by.notes.some((n) => /Maharashtra/.test(n)), 'regional festival carries a regional note');
  const [eid] = hints('Eid ke aas-paas launch');
  assert.equal(eid.relation, 'around');
  assert.ok(eid.notes.some((n) => /moon/.test(n)));
  assert.ok(eid.notes.some((n) => /Bakrid/.test(n)));
});

test('relative dates: month end, next month end, weekday, financial year', () => {
  const [me, mon] = hints('Bhai client wants the dashboard before month end. Agla Monday call karte hain.');
  assert.equal(me.kind, 'month_end');
  assert.equal(me.suggestedDate, '2026-12-31');
  assert.equal(mon.kind, 'weekday');
  assert.equal(mon.suggestedDate, '2026-12-14');
  assert.match(mon.question, /21 December 2026/, '"agla Monday" is ambiguous, so both Mondays are offered');
  const [next] = hints('Website next month ke end tak complete hona chahiye.');
  assert.equal(next.suggestedDate, '2027-01-31');
  const [fy] = hints('Financial year khatam hone se pehle invoice chahiye.');
  assert.equal(fy.kind, 'financial_year_end');
  assert.match(fy.question, /31 March 2027/);
  for (const h of [me, mon, next, fy]) assert.ok(h.notes.some((n) => /not known/.test(n)), 'relative dates say the send date is unknown');
});

test('an unnamed festival gets a question and no date; plain words are not dates', () => {
  const [g] = hints('festival se 10 din pehle teaser chahiye');
  assert.equal(g.kind, 'festival_unnamed');
  assert.equal(g.suggestedDate, null);
  assert.deepEqual(hints('We need a holiday banner, a festival offers page and a Holiday Inn link.'), []);
});

test('hints link to the requirement whose quote they overlap', () => {
  const text = 'Must be live before Diwali.';
  const requirements = [{ id: 'R5', evidence: [{ quote: 'live before Diwali', spans: [{ start: 8, end: 26 }] }] }, { id: 'R1', evidence: [] }];
  const [h] = hints(text, { requirements });
  assert.deepEqual(h.relatedIds, ['R5']);
});

test('working days skip weekends and gazetted holidays', () => {
  const from = new Date('2026-12-21T00:00:00Z'); // Monday
  const to = new Date('2026-12-28T00:00:00Z'); // next Monday; 25 Dec (Fri) is Christmas
  assert.equal(workingDaysBetween(from, to), 4); // 22, 23, 24, 28
});
