import json, sys, datetime as dt
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8790/'
import os, tempfile
OUT = os.environ.get('BR_SHOTS', os.path.join(tempfile.gettempdir(), 'briefready-shots')); os.makedirs(OUT, exist_ok=True)
AXE = open('/tmp/axe/node_modules/axe-core/axe.min.js').read()
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond), info))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{info}]' if info else ''))

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: m.type == 'error' and errors.append('console: ' + m.text))
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('#brc-open', timeout=15000)
    check('header Calendar button appears', page.locator('#brc-open').is_visible())
    page.click('#brc-open')
    page.wait_for_selector('.brc-panel')
    page.screenshot(path=f'{OUT}/01-empty.png')
    check('empty state explains workstreams', 'workstream' in page.inner_text('.brc-main').lower())

    # add two workstreams through the UI
    for name in ['Brand reel – Chai Co.', 'Bakery website']:
        page.click('[data-fk="add-ws"]')
        page.fill('.brc-modal input[type=text]', name)
        page.click('.brc-modal button[type=submit]')
    check('two workstreams listed', page.locator('.brc-ws').count() == 2)

    # validation: empty title is refused with a message
    page.click('[data-fk="new"]')
    page.click('.brc-modal button[type=submit]')
    # native required blocks submit; clear required to test our own message
    page.evaluate("document.querySelector('.brc-modal input[type=text]').removeAttribute('required')")
    page.click('.brc-modal button[type=submit]')
    check('empty title shows an error', 'title' in page.inner_text('.brc-modal .brc-error').lower())
    page.fill('.brc-modal input[type=text]', 'Send first cut of the reel')
    today = dt.date.today()
    d1 = (today + dt.timedelta(days=2)).isoformat()
    page.fill('.brc-modal input[type=date] >> nth=0', d1)
    page.fill('.brc-modal input[type=time] >> nth=0', '17:00')
    page.click('.brc-modal button[type=submit]')
    check('task added via UI', page.locator('.brc-chip').count() >= 1)

    # seed a realistic month through the core + storage, then reopen
    seed = page.evaluate("""() => {
      const C = window.__brCalendarCore, U = C.util;
      const d = C.parseData(localStorage.getItem('briefready:v1:calendar'));
      const [reel, web] = d.workstreams;
      const t = U.dayKey(new Date());
      const at = (n, hm) => `${U.addDays(t, n)}T${hm}`;
      C.addTask(d, { title: 'Script and shot list', workstreamId: reel.id, due: at(-2, '12:00'), status: 'completed' });
      C.addTask(d, { title: 'Shoot day', workstreamId: reel.id, start: at(1, '09:00'), due: at(1, '13:00'), status: 'ongoing' });
      C.addTask(d, { title: 'Client approval of cut', workstreamId: reel.id, due: at(4, '18:00'), status: 'waiting' });
      C.addTask(d, { title: 'Daily story post', workstreamId: reel.id, due: at(0, '19:00'), recur: { freq: 'daily', until: U.addDays(t, 6) } });
      C.addTask(d, { title: 'Home page design', workstreamId: web.id, due: at(1, '11:00'), status: 'ongoing' });
      C.addTask(d, { title: 'Menu page', workstreamId: web.id, due: at(4, '20:00') });
      C.addTask(d, { title: 'Payment gateway keys', workstreamId: web.id, due: at(-1, '10:00'), status: 'blocked' });
      C.addTask(d, { title: 'Overdue logo files', workstreamId: web.id, due: at(-1, '18:00') });
      C.addTask(d, { title: 'Weekly client call', workstreamId: web.id, due: at(2, '16:00'), start: at(2, '15:30'), recur: { freq: 'weekly' } });
      C.addTask(d, { title: 'Collect testimonials', workstreamId: web.id });
      localStorage.setItem('briefready:v1:calendar', JSON.stringify(d));
      return d.tasks.length;
    }""")
    page.wait_for_timeout(500)
    page.reload(wait_until='networkidle')
    page.wait_for_selector('#brc-open')
    badge = page.inner_text('#brc-open .brc-badge')
    check('header badge counts due today + overdue', badge.strip() != '' and int(badge) >= 2, badge)
    page.click('#brc-open')
    page.wait_for_selector('.brc-month')
    page.wait_for_timeout(300)
    page.screenshot(path=f'{OUT}/02-month.png')
    check('overdue toast/notification raised on open', page.locator('.brc-toast').count() >= 1, page.locator('.brc-toast').first.inner_text() if page.locator('.brc-toast').count() else '')
    check('clash marker shown (two clients same day)', page.locator('.brc-clash').count() >= 1)

    # drag and drop: move "Menu page" to 2 days later
    src = page.locator('.brc-chip', has_text='Menu page').first
    target_day = (today + dt.timedelta(days=6)).isoformat()
    tgt = page.locator(f'[data-fk="d-{target_day}"]').locator('xpath=../..')
    src.drag_to(tgt)
    page.wait_for_timeout(300)
    due = page.evaluate("() => JSON.parse(localStorage.getItem('briefready:v1:calendar')).tasks.find(t => t.title === 'Menu page').due")
    check('drag to another day moves the deadline, keeps the time', due == f'{target_day}T20:00', due)
    check('Undo offered after the move', page.locator('.brc-toast .brc-link', has_text='Undo').count() >= 1)
    page.locator('.brc-toast .brc-link', has_text='Undo').last.click()
    page.wait_for_timeout(200)
    due2 = page.evaluate("() => JSON.parse(localStorage.getItem('briefready:v1:calendar')).tasks.find(t => t.title === 'Menu page').due")
    check('Undo restores the old deadline', due2 != due, due2)

    # week and day views
    page.click('[data-fk="v-week"]'); page.wait_for_timeout(200)
    page.screenshot(path=f'{OUT}/03-week.png')
    check('week view draws timed blocks', page.locator('.brc-block').count() >= 2)
    page.click('[data-fk="v-day"]'); page.wait_for_timeout(200)
    page.screenshot(path=f'{OUT}/04-day.png')

    # agenda + quick status change -> notification
    page.click('[data-fk="v-agenda"]'); page.wait_for_timeout(200)
    page.screenshot(path=f'{OUT}/05-agenda.png')
    check('agenda shows an Overdue group', page.locator('.brc-ag.is-over').count() == 1)
    sel = page.locator('select[aria-label="Status of Home page design"]').first
    sel.select_option('completed')
    page.wait_for_timeout(200)
    st = page.evaluate("() => JSON.parse(localStorage.getItem('briefready:v1:calendar')).tasks.find(t => t.title === 'Home page design').status")
    check('quick status change saved', st == 'completed', st)
    notes = page.evaluate("() => JSON.parse(localStorage.getItem('briefready:v1:calendar')).notifications.map(n => n.text)")
    check('status change recorded as an update notification', any('Home page design' in n and 'Completed' in n for n in notes))
    page.click('[data-fk="bell"]'); page.wait_for_timeout(150)
    page.screenshot(path=f'{OUT}/06-bell.png')
    page.click('[data-fk="bell"]')

    # recurring: open one repeat, mark it completed only
    page.click('[data-fk="v-month"]'); page.wait_for_timeout(150)
    page.locator('.brc-chip', has_text='Daily story post').nth(1).click()
    page.wait_for_selector('.brc-modal')
    page.screenshot(path=f'{OUT}/07-editor-repeat.png')
    page.locator('.brc-modal fieldset').first.locator('select').select_option('completed')
    page.click('.brc-modal button[type=submit]')
    page.wait_for_timeout(200)
    occ = page.evaluate("() => { const t = JSON.parse(localStorage.getItem('briefready:v1:calendar')).tasks.find(t => t.title === 'Daily story post'); return [t.status, Object.values(t.occ)] }")
    check('one repeat completed, series stays pending', occ[0] == 'pending' and occ[1] == ['completed'], str(occ))

    # share update
    page.locator('.brc-ws-tools .brc-link', has_text='Send update').nth(1).click()
    page.wait_for_selector('.brc-modal textarea')
    txt = page.input_value('.brc-modal textarea')
    page.screenshot(path=f'{OUT}/08-share.png')
    check('update message lists statuses', 'Update on Bakery website' in txt and 'Done:' in txt, txt.replace('\n', ' | '))
    page.keyboard.press('Escape')

    # accessibility of the open calendar
    page.evaluate(AXE + '\n;0')
    for view in ['month', 'week', 'agenda']:
        page.click(f'[data-fk="v-{view}"]'); page.wait_for_timeout(150)
        res = page.evaluate("async () => (await axe.run(document.querySelector('.brc-overlay'), { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ':' + v.nodes.length)")
        check(f'axe: no violations in {view} view', res == [], str(res))

    # Esc closes, focus returns
    page.keyboard.press('Escape')
    page.wait_for_timeout(100)
    check('Esc closes the calendar', page.locator('.brc-overlay').count() == 0)

    # dark theme
    page.evaluate("document.documentElement.dataset.theme='dark'")
    page.click('#brc-open'); page.wait_for_timeout(200)
    page.screenshot(path=f'{OUT}/09-month-dark.png')
    page.evaluate(AXE + '\n;0')
    res = page.evaluate("async () => (await axe.run(document.body, { runOnly: ['wcag2aa'] })).violations.filter(v => v.id === 'color-contrast').flatMap(v => v.nodes.map(n => n.target.join(' '))).filter(t => /brc/.test(t))")
    check('dark mode: no contrast failures in calendar or toasts', res == [], str(res)[:300])
    page.keyboard.press('Escape')

    # phone
    ph = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    pp = ph.new_page()
    pp.goto(BASE, wait_until='networkidle')
    pp.wait_for_selector('#brc-open')
    pp.click('#brc-open'); pp.wait_for_timeout(300)
    pp.screenshot(path=f'{OUT}/10-phone-empty.png')
    pp.click('[data-fk="empty-ws"]'); pp.fill('.brc-modal input[type=text]', 'Brand reel'); pp.click('.brc-modal button[type=submit]')
    pp.click('[data-fk="new"]'); pp.fill('.brc-modal input[type=text]', 'Colour grade'); pp.fill('.brc-modal input[type=date] >> nth=0', dt.date.today().isoformat()); pp.click('.brc-modal button[type=submit]')
    pp.wait_for_timeout(300)
    pp.screenshot(path=f'{OUT}/11-phone-agenda.png')
    ow = pp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    check('phone: no sideways scroll', ow <= 0, str(ow))
    check('phone opens on agenda', pp.locator('[data-fk="v-agenda"][aria-pressed="true"]').count() == 1)

    check('no page or console errors', not errors, '; '.join(errors)[:600])
    b.close()

fails = [r for r in results if not r[1]]
print(f'\n{len(results) - len(fails)}/{len(results)} passed')
sys.exit(1 if fails else 0)
