"""Reminder notifications must go away on a phone.

A friend testing on mobile saw a reminder notification stay there and never leave.
This runs the calendar in a Pixel 5 sized, touch-enabled browser with a recording stand-in for the
Notification API (permission granted, desktop reminders on) and checks what happens to a reminder:
the in-page toast, the system notification, and a tap on that system notification.

Run: node /tmp/serve-gh.mjs (or tests/browser/serve.mjs on port 8790), then python3 notification_dismiss_e2e.py
"""
import sys
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8790/'
results = []


def check(name, cond, info=''):
    results.append((name, bool(cond), info))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{info}]' if info else ''))


# A recording Notification: nothing real is shown, but we can see whether the page ever closes it.
FAKE = """
(() => {
  const made = [];
  class FakeNotification {
    constructor(title, opts) { this.title = title; this.opts = opts || {}; this.closed = false; this.onclick = null; made.push(this); }
    close() { this.closed = true; }
    static get permission() { return 'granted'; }
    static requestPermission(cb) { if (cb) cb('granted'); return Promise.resolve('granted'); }
  }
  Object.defineProperty(window, 'Notification', { value: FakeNotification, configurable: true, writable: true });
  window.__fakeNotes = made;
})();
"""

SEED = """() => {
  const C = window.__brCalendarCore, U = C.util;
  const d = C.parseData(localStorage.getItem('briefready:v1:calendar'));
  const ws = C.addWorkstream(d, { name: 'Chai Co.' });
  const soon = new Date(Date.now() + 5 * 60000);
  const p = (n) => String(n).padStart(2, '0');
  const due = `${soon.getFullYear()}-${p(soon.getMonth() + 1)}-${p(soon.getDate())}T${p(soon.getHours())}:${p(soon.getMinutes())}`;
  C.addTask(d, { title: 'Send the invoice', workstreamId: ws.id, due, reminders: [15] });
  d.settings.desktop = true;
  localStorage.setItem('briefready:v1:calendar', JSON.stringify(d));
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(**p.devices['Pixel 5'])
    ctx.add_init_script(FAKE)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_function('window.__brCalendarCore && window.__brCalendar', timeout=15000)
    page.evaluate(SEED)
    page.reload(wait_until='networkidle')  # boot -> first tick -> the reminder is due now

    page.wait_for_selector('.brc-toast', timeout=10000)
    check('reminder shows an in-page toast', page.locator('.brc-toast').count() >= 1)
    notes = page.evaluate('window.__fakeNotes.length')
    check('reminder also raises a system notification', notes >= 1, f'{notes} created')
    check('system notification has a tap handler', page.evaluate('window.__fakeNotes[0] && typeof window.__fakeNotes[0].onclick === "function"'))

    page.wait_for_timeout(8000)
    check('toast goes away by itself', page.locator('.brc-toast').count() == 0)
    closed = page.evaluate('window.__fakeNotes.every((n) => n.closed)')
    check('system notification is closed by the page after a few seconds', closed)

    # tapping it must open the calendar (and not leave the notification behind)
    page.evaluate('() => { const n = window.__fakeNotes[0]; n.closed = false; if (typeof n.onclick === "function") n.onclick({ preventDefault() {} }); }')
    page.wait_for_timeout(300)
    check('tapping the notification opens the calendar', page.locator('.brc-panel').count() == 1)
    check('tapping the notification closes it', page.evaluate('window.__fakeNotes[0].closed'))

    check('no page errors', not errors, '; '.join(errors)[:200])
    b.close()

failed = [r for r in results if not r[1]]
print(f'\n{len(results) - len(failed)}/{len(results)} passed')
sys.exit(1 if failed else 0)
