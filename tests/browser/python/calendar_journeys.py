# D-qa: Playwright journeys for site/calendar.js that /tmp/cal_e2e.py does not cover.
# Run (server on :8790 must be up):  python3 -I /home/claude/psy/review/tests/d_ui_journeys.py
# Each check asserts the CORRECT behaviour; a FAIL is a finding (see D-qa.md). Evidence goes to OUT.
import json, sys, os, datetime as dt
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8790/'
import os, tempfile
OUT = os.environ.get('BR_SHOTS', os.path.join(tempfile.gettempdir(), 'briefready-shots')); os.makedirs(OUT, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
KEY = 'briefready:v1:calendar'
results = []

def check(sid, name, cond, info=''):
    results.append((sid, name, bool(cond), info))
    print(('PASS ' if cond else 'FAIL ') + f'[{sid}] {name}' + (f'  [{info}]' if info else ''), flush=True)

def stored(page):
    return page.evaluate(f"() => JSON.parse(localStorage.getItem('{KEY}') || 'null')")

def new_page(b, init=None, perms=None, viewport=(1440, 900)):
    ctx = b.new_context(viewport={'width': viewport[0], 'height': viewport[1]}, accept_downloads=True, permissions=perms or [])
    if init:
        ctx.add_init_script(init)
    page = ctx.new_page()
    page.errors = []
    page.on('pageerror', lambda e: page.errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: m.type == 'error' and page.errors.append('console: ' + m.text))
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('#brc-open', timeout=15000)
    return ctx, page

# JS run in the page: builds a calendar with the real core, saves it, returns ids.
SEED_JS = """(body) => {
  const C = window.__brCalendarCore, U = C.util;
  const d = C.emptyData();
  const t = U.dayKey(new Date());
  const at = (n, hm) => hm ? `${U.addDays(t, n)}T${hm}` : U.addDays(t, n);
  const ids = {};
  (new Function('C', 'U', 'd', 't', 'at', 'ids', body))(C, U, d, t, at, ids);
  localStorage.setItem('""" + KEY + """', JSON.stringify(d));
  return { ids, today: t };
}"""

def seed(page, body):
    r = page.evaluate(SEED_JS, body)
    page.wait_for_timeout(600)  # secure-store writes asynchronously
    page.reload(wait_until='networkidle')
    page.wait_for_selector('#brc-open')
    return r

def open_cal(page, view=None):
    page.click('#brc-open')
    page.wait_for_selector('.brc-panel')
    if view:
        page.click(f'[data-fk="v-{view}"]')
        page.wait_for_timeout(150)

def active(page):
    return page.evaluate("""() => { const a = document.activeElement; return a ? { fk: a.dataset?.fk || '', tag: a.tagName, txt: (a.textContent||'').trim().slice(0,40), inToasts: !!a.closest('#brc-toasts'), inOverlay: !!a.closest('.brc-overlay'), label: a.getAttribute('aria-label') || '' } : null }""")

def tab_to(page, pred, maxn=120, shift=False):
    for _ in range(maxn):
        page.keyboard.press('Shift+Tab' if shift else 'Tab')
        a = active(page)
        if a and pred(a):
            return a
    return None

TWO_WS = "const a = C.addWorkstream(d, {name: 'Brand reel'}); const b = C.addWorkstream(d, {name: 'Bakery website'}); ids.a = a.id; ids.b = b.id;"

with sync_playwright() as p:
    b = p.chromium.launch()

    # ---------------- K: keyboard-only ----------------
    ctx, page = new_page(b)
    seed(page, TWO_WS + "ids.t = C.addTask(d, {title: 'Edit cut', workstreamId: a.id, due: at(2, '17:00')}).id;")
    page.focus('body')
    a = tab_to(page, lambda a: a['tag'] == 'BUTTON' and 'Calendar' in a['txt'])
    check('K', 'header Calendar button reachable by Tab', a is not None)
    page.keyboard.press('Enter')
    page.wait_for_selector('.brc-panel')
    check('K', 'Enter opens the calendar with focus inside it', active(page)['inOverlay'])
    # focus trap: 150 Tabs never leave the overlay
    left = False
    for _ in range(150):
        page.keyboard.press('Tab')
        if not active(page)['inOverlay']:
            left = True; break
    check('K', 'Tab stays trapped in the calendar dialog', not left)
    # new task with keyboard only
    a = tab_to(page, lambda a: a['fk'] == 'new')
    page.keyboard.press('Enter'); page.wait_for_selector('.brc-modal')
    page.keyboard.type('Keyboard task')
    page.keyboard.press('Enter')  # implicit submit from the text field
    page.wait_for_timeout(300)
    titles = [t['title'] for t in stored(page)['tasks']]
    check('K', 'a task can be added with the keyboard only', 'Keyboard task' in titles, str(titles))
    # chip opens the editor with Enter, Esc closes it, focus returns into the panel
    a = tab_to(page, lambda a: a['fk'].startswith('c-'))
    check('K', 'task chips are reachable by Tab in month view', a is not None)
    if a:
        page.keyboard.press('Enter'); page.wait_for_selector('.brc-modal')
        page.keyboard.press('Escape'); page.wait_for_timeout(100)
        check('K', 'Esc closes the editor and keeps the calendar open', page.locator('.brc-modal').count() == 0 and page.locator('.brc-panel').count() == 1)
    # month grid arrow keys (role=grid promises arrow-key navigation)
    page.locator('[data-fk^="d-"]').nth(10).focus()
    before = active(page)['fk']
    page.keyboard.press('ArrowRight'); page.wait_for_timeout(50)
    after = active(page)['fk']
    check('K', 'ArrowRight moves between days in the month grid (role=grid)', before != after, f'{before} -> {after}')
    # a day cell's "+" add button is keyboard reachable
    check('K', 'per-day "+ add" button is reachable by keyboard', page.locator('.brc-add[tabindex="-1"]').count() == 0,
          f"{page.locator('.brc-add[tabindex=\"-1\"]').count()} day buttons have tabindex=-1")
    # agenda: change a status from the keyboard, then reach Undo
    page.click('[data-fk="v-agenda"]'); page.wait_for_timeout(150)
    sel = page.locator('select[aria-label="Status of Edit cut"]').first
    sel.focus()
    sel.select_option('ongoing')  # keyboard users change a <select> with arrows; select_option fires the same change event
    page.wait_for_timeout(200)
    check('K', 'status changed from agenda', [t['status'] for t in stored(page)['tasks'] if t['title'] == 'Edit cut'] == ['ongoing'])
    check('K', 'Undo toast shown', page.locator('#brc-toasts .brc-link', has_text='Undo').count() >= 1)
    a = tab_to(page, lambda a: a['inToasts'], maxn=80)
    check('K', 'the Undo button in the toast can be reached with Tab', a is not None,
          'focus trap scope is .brc-panel; #brc-toasts is outside the overlay, so Undo is mouse-only')
    page.keyboard.press('Escape'); page.wait_for_timeout(100)
    check('K', 'Esc closes and focus returns to the header button', page.locator('.brc-overlay').count() == 0 and 'Calendar' in active(page)['txt'])
    check('K', 'no page errors', not page.errors, '; '.join(page.errors)[:300])
    ctx.close()

    # ---------------- V: editor validation messages ----------------
    ctx, page = new_page(b)
    seed(page, TWO_WS)
    open_cal(page)
    def new_task_form():
        page.click('[data-fk="new"]'); page.wait_for_selector('.brc-modal')
        page.fill('.brc-modal input[type=text]', 'Validate me')
        page.evaluate("document.querySelector('.brc-modal details.brc-more-opts').open = true")
    def submit_err():
        page.click('.brc-modal button[type=submit]'); page.wait_for_timeout(150)
        return page.inner_text('.brc-modal .brc-error') if page.locator('.brc-modal .brc-error').count() else '(modal closed)'
    d2 = (dt.date.today() + dt.timedelta(days=2)).isoformat()
    d1 = (dt.date.today() + dt.timedelta(days=1)).isoformat()
    # repeat without a deadline
    new_task_form()
    page.fill('.brc-modal input[type=date] >> nth=0', '')
    page.select_option('.brc-modal details select', 'weekly')
    e = submit_err(); check('V', 'repeat without a deadline -> message', 'needs a deadline' in e, e)
    check('V', 'error box is announced (role=alert)', page.locator('.brc-modal .brc-error[role=alert]').count() == 1)
    # until before deadline
    page.fill('.brc-modal input[type=date] >> nth=0', d2)
    page.fill('.brc-modal details input[type=date] >> nth=1', d1)
    e = submit_err(); check('V', 'repeat end before deadline -> message', 'before the first deadline' in e, e)
    # start after deadline
    page.select_option('.brc-modal details select', 'none')
    page.fill('.brc-modal details input[type=date] >> nth=0', d2)
    page.fill('.brc-modal details input[type=time] >> nth=0', '23:00')
    page.fill('.brc-modal input[type=time] >> nth=0', '10:00')
    e = submit_err(); check('V', 'start after deadline -> message', 'after the deadline' in e, e)
    check('V', 'nothing saved while invalid', len(stored(page)['tasks']) == 0)
    # start date without a start time: silently dropped?
    page.fill('.brc-modal details input[type=time] >> nth=0', '')
    e = submit_err()
    st = [t for t in stored(page)['tasks'] if t['title'] == 'Validate me']
    check('V', 'a start date without a start time is not silently thrown away', e != '(modal closed)' or (st and st[0]['start']),
          f'saved start={st[0]["start"]!r} after the user typed start date {d2}' if st else e)
    # the editor kept the form open: give the start a time so a valid task is saved
    if page.locator('.brc-modal').count():
        page.fill('.brc-modal details input[type=time] >> nth=0', '09:00')
        page.click('.brc-modal button[type=submit]'); page.wait_for_timeout(200)
    check('V', 'valid task saves once the start has a time', len([t for t in stored(page)['tasks'] if t['title'] == 'Validate me']) == 1)
    # validation error while editing an existing task, then fix it: no crash, single task
    page.locator('.brc-chip', has_text='Validate me').first.click(); page.wait_for_selector('.brc-modal')
    page.fill('.brc-modal input[type=text]', '   ')
    page.evaluate("document.querySelector('.brc-modal input[type=text]').removeAttribute('required')")
    e = submit_err(); check('V', 'blank title on an existing task -> message', 'title' in e.lower(), e)
    page.fill('.brc-modal input[type=text]', 'Validated')
    page.click('.brc-modal button[type=submit]'); page.wait_for_timeout(200)
    tt = [t['title'] for t in stored(page)['tasks']]
    check('V', 'fixing the error saves the edit once', tt == ['Validated'], str(tt))
    check('V', 'no page errors', not page.errors, '; '.join(page.errors)[:300])
    ctx.close()

    # ---------------- R: recurring move then Undo ----------------
    ctx, page = new_page(b)
    r = seed(page, TWO_WS + "ids.s = C.addTask(d, {title: 'Daily story', workstreamId: a.id, due: at(1, '19:00'), recur: {freq: 'daily', until: at(5)}}).id;"
                    "ids.o = C.addTask(d, {title: 'Menu page', workstreamId: b.id, due: at(3, '20:00')}).id;")
    today = dt.date.fromisoformat(r['today'])
    open_cal(page, 'month')
    k2 = (today + dt.timedelta(days=2)).isoformat()
    target = (today + dt.timedelta(days=8)).isoformat()
    if page.locator(f'[data-fk="d-{target}"]').count() == 0:
        page.click('[data-fk="next"]'); page.wait_for_timeout(150)
    src = page.locator(f'[data-fk="c-{r["ids"]["s"]}-{k2}"]')
    if src.count() == 0:  # the repeat may be in the next month page
        page.click('[data-fk="today"]'); page.wait_for_timeout(150)
    src.drag_to(page.locator(f'[data-fk="d-{target}"]').locator('xpath=../..'))
    page.wait_for_timeout(300)
    s = next(t for t in stored(page)['tasks'] if t['title'] == 'Daily story')
    check('R', 'dragging one repeat moves only that repeat', s['moved'] == {k2: f'{target}T19:00'} and s['due'].endswith('T19:00'), json.dumps(s['moved']))
    page.screenshot(path=f'{OUT}/R-after-move.png')
    page.locator('#brc-toasts .brc-link', has_text='Undo').last.click(); page.wait_for_timeout(200)
    s = next(t for t in stored(page)['tasks'] if t['title'] == 'Daily story')
    check('R', 'Undo restores the repeat to its own date', s['moved'] == {}, json.dumps(s['moved']))
    check('R', 'the repeat is back on its own day in the grid', page.locator(f'[data-fk="c-{r["ids"]["s"]}-{k2}"]').count() == 1)
    # Undo of an older change must not wipe a newer one
    src = page.locator(f'[data-fk="c-{r["ids"]["s"]}-{k2}"]')
    src.drag_to(page.locator(f'[data-fk="d-{target}"]').locator('xpath=../..'))
    page.wait_for_timeout(250)
    first_undo = page.locator('#brc-toasts .brc-toast', has_text='this repeat only').last.locator('.brc-link', has_text='Undo')
    page.click('[data-fk="v-agenda"]'); page.wait_for_timeout(150)
    page.locator('select[aria-label="Status of Menu page"]').first.select_option('completed'); page.wait_for_timeout(200)
    first_undo.click(); page.wait_for_timeout(200)
    menu = next(t for t in stored(page)['tasks'] if t['title'] == 'Menu page')
    s = next(t for t in stored(page)['tasks'] if t['title'] == 'Daily story')
    check('R', 'Undo of the earlier move keeps the later status change', menu['status'] == 'completed',
          f'after Undo of the move: Menu page status={menu["status"]}, Daily story moved={s["moved"]}')
    check('R', 'no page errors', not page.errors, '; '.join(page.errors)[:300])
    ctx.close()

    # ---------------- N: desktop notification permission ----------------
    def notif_stub(perm, ask):
        return ("(() => { class N { constructor(t, o) { (window.__shown ||= []).push(o && o.body); } }"
                f" N.permission = '{perm}'; N.requestPermission = () => {ask};"
                " Object.defineProperty(window, 'Notification', { value: N, configurable: true, writable: true }); })();")
    # (a) user denies when asked
    ctx, page = new_page(b, init=notif_stub('default', "{ N.permission = 'denied'; return Promise.resolve('denied'); }"))
    seed(page, TWO_WS)
    open_cal(page)
    page.click('[data-fk="bell"]'); page.wait_for_selector('[data-fk="desk"]')
    page.click('[data-fk="desk"]'); page.wait_for_timeout(300)
    toasts = ' | '.join(page.locator('#brc-toasts .brc-toast').all_inner_texts())
    check('N', 'denied: a toast says notifications were not allowed', 'not allowed' in toasts, toasts[:200])
    check('N', 'denied: setting stays off', not stored(page)['settings'].get('desktop'))
    check('N', 'denied: the panel now explains they are blocked (no checkbox)', page.locator('[data-fk="desk"]').count() == 0 and 'blocked' in page.inner_text('.brc-pop'))
    check('N', 'denied: no page errors', not page.errors, '; '.join(page.errors)[:300])
    ctx.close()
    # (b) permission already denied on load
    ctx, page = new_page(b, init=notif_stub('denied', "Promise.resolve('denied')"))
    seed(page, TWO_WS + "C.addTask(d, {title: 'Soon', workstreamId: a.id, due: at(0, '23:59'), reminders: [1440]}); d.settings.desktop = true;")
    open_cal(page)
    page.click('[data-fk="bell"]'); page.wait_for_timeout(150)
    check('N', 'already denied: hint shown, no desktop notification created', 'blocked' in page.inner_text('.brc-pop') and not page.evaluate('window.__shown || []'))
    ctx.close()
    # (c) requestPermission throws (old Safari callback API / embedded webviews)
    ctx, page = new_page(b, init=notif_stub('default', "{ throw new TypeError('requestPermission needs a callback'); }"))
    seed(page, TWO_WS)
    open_cal(page)
    page.click('[data-fk="bell"]'); page.wait_for_selector('[data-fk="desk"]')
    page.click('[data-fk="desk"]'); page.wait_for_timeout(300)
    box = page.locator('[data-fk="desk"]')
    check('N', 'requestPermission throws: checkbox does not stay ticked and no unhandled error',
          (box.count() == 0 or not box.is_checked()) and not page.errors,
          f'checked={box.is_checked() if box.count() else None}; errors={"; ".join(page.errors)[:200]}')
    ctx.close()
    # (d) granted: a desktop notification is shown for a due reminder
    ctx, page = new_page(b, init=notif_stub('granted', "Promise.resolve('granted')"))
    seed(page, TWO_WS + "C.addTask(d, {title: 'Soon', workstreamId: a.id, due: at(1, '23:59'), reminders: [2880]}); d.settings.desktop = true;")
    open_cal(page); page.wait_for_timeout(300)
    check('N', 'granted: a desktop notification is shown for a due reminder', any('Soon' in (x or '') for x in page.evaluate('window.__shown || []')), str(page.evaluate('window.__shown || []')))
    ctx.close()

    # ---------------- I: import the open project ----------------
    CTX = {"result": {"analysis": {"projectTitle": "Acme Bakery site", "requirements": [
        {"id": "r1", "status": "confirmed", "category": "timeline", "title": "Launch date", "detail": "Live by 20 Dec",
         "evidence": [{"quote": "we need it live by 20th December"}]},
        {"id": "r2", "status": "vague", "category": "timeline", "title": "Soft launch", "detail": "ASAP", "evidence": []}]},
        "checklist": [{"description": "Home page"}, {"description": "Menu page", "sourceQuote": "menu with prices"}, {"description": ""}, {"description": ""}]}}
    ctx, page = new_page(b)
    page.evaluate("(c) => { window.__brAnswerCtx = c; }", CTX)
    open_cal(page)
    btn = page.locator('.brc-empty button', has_text='Add the open project')
    check('I', 'empty calendar offers "+ Add the open project"', btn.count() == 1)
    btn.click(); page.wait_for_timeout(300)
    d = stored(page)
    ws = [w['name'] for w in d['workstreams']]
    tasks = {t['title']: t for t in d['tasks']}
    check('I', 'workstream created from the project title', ws == ['Acme Bakery site'], str(ws))
    dl = tasks.get('Acme Bakery site: delivery deadline')
    today = dt.date.today()
    exp = dt.date(today.year if (today.month, today.day) <= (12, 20) else today.year + 1, 12, 20).isoformat()
    check('I', 'confirmed timeline becomes the deadline (next 20 Dec, 18:00)', dl and dl['due'] == f'{exp}T18:00', dl and dl['due'])
    check('I', 'checklist items become undated tasks with the client quote', 'Home page' in tasks and tasks.get('Menu page', {}).get('notes', '').find('menu with prices') >= 0)
    check('I', 'two empty checklist items do not collapse into one "Checklist item"', sum(1 for t in d['tasks'] if t['title'] == 'Checklist item') in (0, 2),
          f"{sum(1 for t in d['tasks'] if t['title'] == 'Checklist item')} 'Checklist item' task(s) for 2 empty items")
    n = len(d['tasks'])
    page.locator('[data-fk="import"]').click(); page.wait_for_timeout(300)
    check('I', 'importing again adds nothing and says so', len(stored(page)['tasks']) == n and 'already in the calendar' in ' '.join(page.locator('#brc-toasts').all_inner_texts()))
    # the project opened while the calendar is already open
    page.evaluate("(c) => { c.result.analysis.projectTitle = 'Second project'; window.__brAnswerCtx = c; window.dispatchEvent(new CustomEvent('br:answer-ctx')); }", CTX)
    page.wait_for_timeout(200)
    check('I', 'button stays available after a new project opens (no stale state)', page.locator('[data-fk="import"]').count() == 1)
    # whitespace-only project title
    page.evaluate("(c) => { c.result.analysis.projectTitle = '   '; window.__brAnswerCtx = c; }", CTX)
    page.locator('[data-fk="import"]').click(); page.wait_for_timeout(300)
    names = [w['name'] for w in stored(page)['workstreams']]
    t = ' | '.join(page.locator('#brc-toasts').all_inner_texts())
    check('I', 'a blank project title falls back to a name instead of failing', len(names) == 2, f'workstreams={names}; toasts={t[:200]}')
    check('I', 'no page errors', not page.errors, '; '.join(page.errors)[:300])
    ctx.close()

    # ---------------- S: share-update modal links ----------------
    ctx, page = new_page(b, perms=['clipboard-read', 'clipboard-write'])
    seed(page, TWO_WS + "C.addTask(d, {title: 'Menu page', workstreamId: b.id, due: at(2, '18:00'), status: 'ongoing'});")
    open_cal(page)
    page.locator('.brc-ws-tools .brc-link', has_text='Send update').nth(1).click()
    page.wait_for_selector('.brc-modal textarea')
    txt = page.input_value('.brc-modal textarea')
    wa = page.locator('.brc-modal a', has_text='WhatsApp'); em = page.locator('.brc-modal a', has_text='Email')
    from urllib.parse import quote, unquote, urlparse, parse_qs
    check('S', 'WhatsApp link carries the update text', wa.get_attribute('href') == 'https://wa.me/?text=' + quote(txt, safe="-_.!~*'()"), wa.get_attribute('href')[:120])
    check('S', 'links open in a new tab safely', wa.get_attribute('target') == '_blank' and 'noopener' in (wa.get_attribute('rel') or ''))
    check('S', 'Email link has a subject naming the workstream', 'subject=Update%20on%20Bakery%20website' in em.get_attribute('href'))
    page.fill('.brc-modal textarea', txt + '\nPS: invoice attached & paid? 100% 🎉')
    page.evaluate("""() => { window.__clicked = []; document.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) { window.__clicked.push(a.href); e.preventDefault(); } }); }""")
    wa.click(); em.click()
    clicked = page.evaluate('window.__clicked')
    check('S', 'edited text is what WhatsApp gets', clicked and 'PS: invoice attached & paid? 100% 🎉' in unquote(clicked[0]), clicked[0][-80:] if clicked else '')
    body = parse_qs(urlparse(clicked[1]).query).get('body', [''])[0] if len(clicked) > 1 else ''
    check('S', 'edited text is the email body (& and % survive)', body.endswith('PS: invoice attached & paid? 100% 🎉'), body[-60:])
    page.locator('.brc-modal button', has_text='Copy').click(); page.wait_for_timeout(200)
    clip = page.evaluate('navigator.clipboard.readText()')
    check('S', 'Copy puts the edited text on the clipboard', clip.endswith('100% 🎉'), clip[-30:])
    check('S', 'no page errors', not page.errors, '; '.join(page.errors)[:300])
    ctx.close()

    # ---------------- E: Export .ics ----------------
    ctx, page = new_page(b)
    seed(page, TWO_WS)
    open_cal(page)
    got = []
    page.on('download', lambda d: got.append(d))
    page.click('[data-fk="export"]'); page.wait_for_timeout(400)
    check('E', 'nothing to export: a message, no download', not got and 'nothing to export' in ' '.join(page.locator('#brc-toasts').all_inner_texts()))
    seed(page, TWO_WS + "C.addTask(d, {title: 'Reel, v2; grade', workstreamId: a.id, due: at(2, '18:00'), recur: {freq: 'weekly'}});")
    open_cal(page)
    with page.expect_download() as dl:
        page.click('[data-fk="export"]')
    d = dl.value
    path = f'{OUT}/export.ics'; d.save_as(path)
    body = open(path, 'rb').read().decode('utf-8')
    check('E', 'Export .ics downloads briefready-calendar.ics', d.suggested_filename == 'briefready-calendar.ics', d.suggested_filename)
    check('E', 'the file is a calendar with the task', body.startswith('BEGIN:VCALENDAR\r\n') and 'SUMMARY:Reel\\, v2\\; grade' in body and 'RRULE:FREQ=WEEKLY' in body)
    page.locator('.brc-chip', has_text='Reel, v2').first.click(); page.wait_for_selector('.brc-modal')
    with page.expect_download() as dl2:
        page.locator('.brc-modal button', has_text='Download .ics').click()
    check('E', 'a single task downloads as <slug>.ics', dl2.value.suggested_filename == 'reel-v2-grade.ics', dl2.value.suggested_filename)
    check('E', 'no page errors (CSP allows the blob download)', not page.errors, '; '.join(page.errors)[:300])
    ctx.close()

    # ---------------- B: header badge ----------------
    ctx, page = new_page(b)
    seed(page, TWO_WS + "ids.x = C.addTask(d, {title: 'Due tonight', workstreamId: a.id, due: at(0, '23:58'), reminders: []}).id;")
    badge = lambda: (page.locator('#brc-open .brc-badge').inner_text().strip(), page.locator('#brc-open .brc-badge').is_hidden())
    check('B', 'badge shows 1 for a task due today', badge() == ('1', False), str(badge()))
    open_cal(page, 'agenda')
    page.locator('select[aria-label="Status of Due tonight"]').first.select_option('completed'); page.wait_for_timeout(200)
    check('B', 'badge clears right after marking it Completed', badge()[1] or badge()[0] == '', str(badge()))
    check('B', 'header aria-label updates too', page.get_attribute('#brc-open', 'aria-label') == 'Calendar')
    page.locator('#brc-toasts .brc-link', has_text='Undo').last.click(); page.wait_for_timeout(200)
    check('B', 'Undo brings the badge back', badge() == ('1', False), str(badge()))
    page.keyboard.press('Escape')
    # a repeat moved from yesterday to today is due today
    seed(page, TWO_WS + "ids.s = C.addTask(d, {title: 'Story', workstreamId: a.id, due: at(-1, '23:57'), recur: {freq: 'daily', until: at(0)}, reminders: []}).id;"
                        "C.moveOccurrence(d, ids.s, at(-1), at(0, '23:59'));")
    check('B', 'a repeat moved from yesterday to today counts as due today (2 due today)', badge() == ('2', False),
          f'badge={badge()}: counts() matches o.key (the original date) instead of the moved due date')
    ctx.close()

    # ---------------- A: agenda shows a task overdue today once ----------------
    ctx, page = new_page(b)
    seed(page, TWO_WS + "C.addTask(d, {title: 'Missed this morning', workstreamId: a.id, due: at(0, '00:01'), reminders: []});")
    open_cal(page, 'agenda')
    n = page.locator('.brc-ag-title', has_text='Missed this morning').count()
    page.screenshot(path=f'{OUT}/A-agenda-dup.png')
    check('A', 'a task overdue earlier today is listed once in the agenda', n == 1, f'{n} rows (Overdue group + Today group)')
    fks = page.evaluate("() => { const c = {}; document.querySelectorAll('.brc-agenda [data-fk]').forEach(e => c[e.dataset.fk] = (c[e.dataset.fk]||0)+1); return Object.entries(c).filter(([k,v]) => v > 1) }")
    check('A', 'no duplicate data-fk keys in the agenda (focus restore targets the first)', not fks, str(fks))
    ctx.close()

    # ---------------- F: a reminder firing while typing in the editor (real 30 s tick, no fake clock) ----------------
    ctx, page = new_page(b)
    seed(page, TWO_WS + "C.addTask(d, {title: 'Soon', workstreamId: a.id, due: U.stamp(new Date(Date.now() + 61 * 60000 + 20000)), reminders: [60]});")
    open_cal(page)
    page.click('[data-fk="new"]'); page.wait_for_selector('.brc-modal')
    page.focus('.brc-modal input[type=text]'); page.keyboard.type('Half typed')
    fired = False
    for _ in range(9):
        page.wait_for_timeout(10000)
        if any('Soon' in t for t in page.locator('#brc-toasts').all_inner_texts()): fired = True; break
    page.wait_for_timeout(300)
    a = active(page)
    page.keyboard.type(' more')
    val = page.input_value('.brc-modal input[type=text]')
    check('F', 'a reminder fired while the editor was open', fired)
    check('F', 'typing focus is not lost when a reminder re-renders the calendar', a and a['tag'] == 'INPUT' and val == 'Half typed more',
          f'activeElement after reminder: {a["tag"]}; field value after typing " more": {val!r}')
    ctx.close()

    # ---------------- T: two tabs ----------------
    ctx = b.new_context(viewport={'width': 1200, 'height': 800})
    p1 = ctx.new_page(); p1.goto(BASE, wait_until='networkidle'); p1.wait_for_selector('#brc-open')
    seed(p1, TWO_WS)
    p2 = ctx.new_page(); p2.goto(BASE, wait_until='networkidle'); p2.wait_for_selector('#brc-open')
    for pg, title in ((p1, 'From tab one'), (p2, 'From tab two')):
        open_cal(pg)
        pg.click('[data-fk="new"]'); pg.wait_for_selector('.brc-modal')
        pg.fill('.brc-modal input[type=text]', title)
        pg.click('.brc-modal button[type=submit]'); pg.wait_for_timeout(700)
    p1.reload(wait_until='networkidle'); p1.wait_for_selector('#brc-open')
    titles = sorted(t['title'] for t in stored(p1)['tasks'])
    check('T', 'a task added in one tab survives a task added in another tab', titles == ['From tab one', 'From tab two'], str(titles))
    ctx.close()
    b.close()

fails = [r for r in results if not r[2]]
print(f'\n{len(results) - len(fails)}/{len(results)} passed')
json.dump([{'id': r[0], 'check': r[1], 'pass': r[2], 'info': r[3]} for r in results], open(f'{OUT}/results.json', 'w'), indent=1)
sys.exit(1 if fails else 0)
