# Browser checks (Python + Playwright)

Run against the local stand-in with the production CSP enforced:

```
node -e "import('./tests/browser/serve.mjs').then(m => m.startServer({ port: 8790, enforceCsp: true }))" &
pip install playwright && python -m playwright install chromium
python tests/browser/python/calendar_e2e.py      # 25 checks: views, drag + Undo, statuses, repeats, update text, axe, dark mode, phone
python tests/browser/python/calendar_journeys.py # 65 checks: keyboard, validation, notifications, import, export, two tabs
python tests/browser/python/answer_link_e2e.py   # 11 checks: a client's "idk" cannot be accepted or raise readiness
```

`calendar_e2e.py` expects axe-core at `/tmp/axe/node_modules/axe-core/axe.min.js` (`npm i axe-core --prefix /tmp/axe`).
Known and accepted: one journey check expects every day's "+" button in the Tab order; the calendar instead uses the
standard grid pattern (one day in the Tab order, arrow keys between days, N to add a task on the focused day).
