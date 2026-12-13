# Calendar

For a freelancer running parallel workstreams: for example a brand promotional reel for one client while building a website for another. Open it with the **Calendar** button in the header (on the landing page and in the workspace). The red number on the button counts tasks due today or overdue.

## Files

| File | Job |
|---|---|
| `site/calendar-core.js` | Rules and data, no DOM: tasks, statuses and history, repeats, reminders, clashes, `.ics`, Google Calendar link, client update text. Tested by `server/test/calendar.test.js`. |
| `site/calendar.js` | The calendar dialog: views, drag and drop, editor, notifications, Undo. |
| `site/calendar.css` | Styles, using the editorial theme tokens (light and dark). |

Data is one JSON document in `localStorage` under `briefready:v1:calendar`, so `secure-store.js` encrypts it like the rest of the history (AES-256-GCM, device key or passphrase), and *Delete everything* in Privacy removes it. Nothing is sent to the server.

## Model

- **Workstream:** `{ id, name, color }`. Deleting one deletes its tasks (Undo is offered).
- **Task:** `{ id, title, notes, workstreamId, due, start, status, reminders, recur, occ, moved, history }`.
  - `due`: `YYYY-MM-DDTHH:mm`, a whole day `YYYY-MM-DD`, or empty (shown under *No date yet*). `start` is optional; the block runs from `start` (or one hour before the deadline) to the deadline.
  - `status`: `pending`, `ongoing`, `waiting` (Waiting on client), `blocked` (On hold), `completed`, `cancelled`. `history` records every change.
  - `recur`: `{ freq: none | daily | weekdays | weekly | monthly, until }`. Monthly repeats on the 31st fall on the last day of shorter months.
  - `occ[date]`: the status of one repeat; `moved[date]`: one repeat moved without moving the series.
  - `reminders`: minutes before the deadline, from 0, 15, 60, 1440, 2880 (default: 1 day and 1 hour).
- Times are local ("floating"); `.ics` export writes them without a time zone, so calendars import them in the user's own zone.

## Notifications

- **Update notifications** are recorded for every status change, reschedule and new task, listed under the bell, and shown as a toast with **Undo**.
- **Reminders** are checked every 30 seconds and when the tab becomes visible. Each fires once (`fired` keys). If the app was closed and several are due at once, only the latest for each deadline is shown; more than two at once become one summary toast. After the deadline, one overdue notice replaces the reminders. Completed and cancelled tasks stay quiet.
- **Desktop notifications** are opt-in under the bell and only work while a BriefReady tab is open. For reminders when it is closed, use **Export .ics** or **Add to Google Calendar** on a task.
- **Send update** (per workstream) writes a short status message for the client: Done, In progress, Waiting on you, On hold, Running late, Coming up. Copy it, or open it in WhatsApp or email.

## Accessibility

The calendar is a modal dialog with a focus trap; Esc closes the open editor first, then the calendar. Status is shown with an icon and its name, never colour alone. Drag and drop has a keyboard path: open the task and change its date. axe reports no WCAG 2.1 AA violations in month, week and agenda views, in light and dark mode. On phones it opens on the agenda view.

## Tests

- `server/test/calendar.test.js` and `calendar-edge.test.js`: 29 tests for the rules (statuses, validation, history, repeats, per-repeat status and moves, drag keeps time and length, reminders fire once, clashes, `.ics` escaping, folding, repeat and alarm rules, Google link, update text, corrupt data).
- Browser run (Playwright, CSP enforced): adding workstreams and tasks, validation, badge, overdue notice, clash marker, drag and Undo, week, day and agenda views, quick status change, one repeat completed, the client update, axe, Esc, dark mode contrast and a 390 px phone with no sideways scroll.
