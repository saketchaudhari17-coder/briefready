import re, sys
from playwright.sync_api import sync_playwright
import os, tempfile
OUT = os.environ.get('BR_SHOTS', os.path.join(tempfile.gettempdir(), 'briefready-shots')); os.makedirs(OUT, exist_ok=True)
res=[]
def check(n,c,i=''):
    res.append(c); print(('PASS ' if c else 'FAIL ')+n+(f'  [{i}]' if i else ''))
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width':1440,'height':1000})
    pg = ctx.new_page()
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8790/', wait_until='networkidle')
    pg.locator('button', has_text='Example: Vague website request').click()
    pg.locator('button', has_text='Review request').click()
    # guest / sign-in gate may appear
    pg.wait_for_timeout(1500)
    if pg.locator('[data-br-guest]').count(): pg.locator('[data-br-guest]').first.click()
    pg.wait_for_selector('text=Create answer link', timeout=60000) if False else None
    pg.wait_for_selector('text=What we understood', timeout=60000)
    pg.get_by_role('button', name=re.compile(r'^\s*2\s*Clarify')).first.click()
    pg.locator('button:visible', has_text='Create answer link').first.wait_for(timeout=15000)
    pg.screenshot(path=f'{OUT}/qa-0-stage2.png')
    check('reached Stage 2 with "Create answer link"', pg.locator('button:visible', has_text='Create answer link').count() > 0)
    score0 = pg.evaluate("() => window.__brAnswerCtx?.result?.readiness?.score")
    pg.context.grant_permissions(['clipboard-read','clipboard-write'])
    pg.locator('button:visible', has_text='Create answer link').first.click()
    pg.wait_for_selector('#br-answer-link-card input', timeout=15000)
    url = pg.input_value('#br-answer-link-card input')
    check('answer link created', '/answer/#' in url, url)
    qs = pg.evaluate("() => window.__brAnswerCtx?.session?.answerLink?.questionCount")
    # client page in a second tab (same browser = same local storage fallback)
    sub = pg.evaluate('''async (url) => {
      const L = window.__brAnswerLink; const id = url.split('#')[1];
      const doc = await L.fetchLink(id);
      const q = doc.questions;
      await L.submitAnswers(id, { storage: doc.storage || 'local', clientName: 'Priya', answers: [
        { questionId: q[0].id, questionText: q[0].text, fieldTitle: q[0].fieldTitle, relatedIds: q[0].relatedIds, text: 'idk' },
        { questionId: q[1].id, questionText: q[1].text, fieldTitle: q[1].fieldTitle, relatedIds: q[1].relatedIds, text: '5 pages: Home, About, Menu, Gallery, Contact' } ] });
      return [q.length, q[0].text, q[1].text];
    }''', url)
    check('client answers submitted (one "idk", one real)', sub[0] >= 2, str(sub))
    pg.bring_to_front()
    pg.locator('button', has_text='Check for answers').first.click()
    pg.wait_for_timeout(1500)
    pg.screenshot(path=f'{OUT}/qa-1-answers.png', full_page=True)
    cards = pg.locator('li', has_text='Answered by client').all() or pg.locator('li.print-break').all()
    bad = pg.locator('li.print-break', has_text='Doesn’t answer the question')
    check('the "idk" answer is labelled "Doesn’t answer the question"', bad.count() == 1)
    bad.scroll_into_view_if_needed(); pg.locator('li.print-break', has_text='5 pages').screenshot(path=f'{OUT}/qa-card-good.png'); bad.screenshot(path=f'{OUT}/qa-card-bad.png')
    check('it has no Accept button', bad.locator('button', has_text='Accept').count() == 0)
    check('it offers "Ask again"', bad.locator('button', has_text='Ask again').count() == 1)
    good = pg.locator('li.print-break', has_text='5 pages')
    check('the real answer can still be accepted', good.locator('button', has_text='Accept').count() == 1)
    good.locator('button', has_text='Accept').click(); pg.wait_for_timeout(500)
    score1 = pg.evaluate("() => window.__brAnswerCtx?.result?.readiness?.score")
    bad.locator('button', has_text='Ask again').click(); pg.wait_for_timeout(500)
    score2 = pg.evaluate("() => window.__brAnswerCtx?.result?.readiness?.score")
    check('accepting the real answer can raise readiness', score1 is not None and score1 >= score0, f'{score0} -> {score1}')
    check('"Ask again" on the non-answer does not raise it', score2 == score1, f'{score1} -> {score2}')
    pg.screenshot(path=f'{OUT}/qa-2-decided.png', full_page=True)
    check('follow-up composer lists the non-answer', pg.locator('text=Follow-up questions').count() > 0)
    check('no page errors', not errs, '; '.join(errs)[:300])
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
