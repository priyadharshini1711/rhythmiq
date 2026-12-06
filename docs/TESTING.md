# Testing

`backend/dev/fake-gas.mjs` stands in for the Google services the backend uses. It runs the real `backend/apps-script/` files through the real `doPost` against an emulated sheet, and it enforces Sheets' grid limits and formula escaping. It can't prove how Google's own services behave, so run `selfTest()` in the Apps Script editor after deploying.

```bash
npm test
```

## Verified (version 3)

| Area | How |
|---|---|
| Setup, re-running it, erasing and starting fresh (old tabs removed) | Automated |
| Routine plans by start date, copying a plan, chosen-day items, history kept per plan, streaks | Automated + browser |
| Personal and technical to-dos, carry-forward | Automated + browser |
| Goals, buy list, bought-to-spend | Automated + browser |
| Money review, transfers excluded, budget carry-forward, category limits | Automated + browser |
| Manual money log: income and expenses, payment method, account, splits by method and account, accounts and income categories | Automated + browser |
| Projects: board columns, task stages, progress, Behind and Overdue, ideas started as projects | Automated + browser |
| Buy-list terms, food journal (saves as you type), short- and long-term weight goals, affirmations, refundable expenses | Automated + browser |
| Health: weight goal progress, food totals, auto-filled calories and protein | Automated + browser |
| Nightly reminder email content; calendar event replaced, not duplicated | Automated, against stubs |
| Every screen at 375 px wide with no overflow or console errors | Browser |
| Offline add, survives reload, syncs exactly once | Browser |

## Not yet verified

* Real Google services: run `selfTest` after deploying.
* Google Calendar notifications and email delivery.
* Installing on a real phone.

## After deploying

1. `selfTest` shows all PASS.
2. Settings → Connection shows the current version and "daily job installed".
3. Add a to-do. It shows "Syncing", then "Saved", and appears in the Todos tab.
