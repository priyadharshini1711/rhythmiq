# Rhythmiq – Architecture

```
React PWA (phone/laptop)  ──POST JSON──▶  Apps Script web app  ──▶  Google Sheet (16 tabs)
```

* **Frontend:** React 18, TypeScript, Vite 4, Tailwind 3, Zustand, vite-plugin-pwa. Data is cached in IndexedDB.
* **Writes are local first:** each write is optimistic and saved to a durable queue, and counts as saved only once the server confirms it. A retried `requestId` is applied once. `expectedUpdatedAt` stops two devices silently overwriting each other.
* **Backend:** Apps Script (V8). A script lock wraps every write, input is validated on the server, and every change is recorded in `Activity_Log`.
* **Shared logic:** `backend/apps-script/Logic.js` runs both on the server and in the browser. That covers routine plans, carry-forward, budget maths, category guessing, project status and health figures.

## Tabs

Column definitions live in [`Config.js`](../backend/apps-script/Config.js). Every editable tab has `createdAt`, `updatedAt` and `deletedAt`.

| Tab | Purpose |
|---|---|
| Routine_Plans | A named routine with a `startDate`. The plan in force on a date is the latest one starting on or before it. |
| Routine_Items | Items in a plan. Empty `days` means every day; otherwise weekdays 0–6 (Sunday is 0). `sectionId` puts it in a section; empty means General. |
| Routine_Sections | Named groups inside a plan (Oral care, Health care). Copied with the plan. Deleting one moves its items to General. |
| Routine_Logs | Append-only check-ins tied to item and plan. An untick appends `Undone`. |
| Areas | To-do areas (Personal, Professional, Content Creation, Studies, Self-Learning by default; rename, recolour, reorder, archive or add your own) with a colour and order. Archived areas keep their to-dos. |
| Todos | Each belongs to an area (`areaId`; old rows fall back from `list`). Unplanned items sit in the area's backlog. `plannedFor` puts one in a day's plan; if that day passes unfinished it is back in the backlog and `postponedCount` goes up once (`postponedOn` records the day). |
| Goals | `horizon` is Short or Long. Progress 0–100. |
| Buy_List | Items to buy. `horizon` is Short or Long; `categoryId` links to Buy_Categories. `markBought` stores `actualPrice` and can create a spend. |
| Buy_Categories | Groceries, Home, Tech, Clothing, Self-care, plus your own. |
| Categories | `domain` is Spend or Income. `cat_spend_transfers` is listed but never counted. |
| Accounts | Where money moves: Bank, Card, Cash or Wallet. `acc_cash` is created at setup. |
| Spends | Every money entry. `type` is Expense or Income; rows with an empty type are expenses. `method` is Cash, Card, UPI, Net banking or Other; `accountId` links to Accounts. `refundFrom` names who will pay it back; `refundStatus` is Pending or Received. `status` is Review (needs review), Auto (confident: a rule or your history), Confirmed (you checked it) or Ignored (not counted). `userEdited` is set by any edit from the app or the sheet, and automation never changes such a row. `splitOf` links the extra rows of a split. Rows from Gmail have `source` Gmail, `sourceId` (the Gmail message, so it is added once, and never again once you delete it), `sourceRef` (the UPI / IMPS reference, so the same alert forwarded twice is kept once) and `sourceText` (the alert itself). `tags` is a comma-separated list (e.g. House setup, Wedding) that adds up across months; while the `spendTag` setting is on, new expenses get its tag automatically. |
| Merchant_Rules | "Always categorise X as Y": the longest `pattern` found in the merchant or message wins. |
| Projects, Project_Tasks | Project `status` is the board column: New, In progress, On hold or Done; 3.0's Active is shown as In progress. Task `stage` is To do, Doing or Done, kept in step with `done`. Tasks also have `notes`. |
| Ideas | Long-term project ideas. `startIdeaAsProject` creates a project. |
| Weight_Log, Food_Log | Weigh-ins, and optional per-item food numbers. |
| Food_Days | One row per date (ID `fday_YYYYMMDD`): free-text notes plus the day's calories and protein. Typed totals win over item sums. |
| Health_Goals | Yearly (`period` 2027) or monthly (`period` 2027-01) goals. `kind` Measure (a number, Sum or Average) or Habit (done or not). A monthly goal can be part of a yearly one (`parentId`). |
| Health_Logs | One row per goal per day, ID `hlg_<goal>_<YYYYMMDD>`. Clearing a value soft-deletes it. |
| Evaluations | One row per checked day (`evl_d_YYYYMMDD`) or week (`evl_w_…`), with each rule and whether it was met. |
| Rewards | Earned rewards (`rwd_d_…`, `rwd_w_…`), redeemed ones, and Unearned ones you logged without earning. |
| Reward_Types | What a reward can buy: Film, Series, Custom reward (day), New book (week), plus your own. |
| Custom_Rewards | Your own treats (Coffee date and Parlour visit to start), with a colour and order. Archived ones keep their history. |
| Custom_Reward_Logs | One row per custom reward per day it was done: `date` is the day it counts for, `doneAt` the moment it was ticked. |
| Books, Movies, Series | Lists and treat logs, each with the `rewardId` it used. A book is a treat only once `status` is Finished: `finishDate` is the day it counts for and `finishedAt` the moment it was marked read (Want to read and Reading are the read list). Films and series have `status` Want to watch (the watchlist: no date, not a treat) or Watched, and `watchedAt` is when they were watched. A Series row is one sitting (`episodes`). |
| Affirmations | Text plus a favourite flag. The daily one rotates through favourites, or through all if none are starred. |
| Settings | Key/JSON value: budgets by month, health targets, nightly reminder, time zone, `rewards` (perfect-day and week rules, yearly targets). |
| Activity_Log | Append-only history of changes. |

## Key behaviours

* **Routine changes keep history:** a new plan starts on a date. Days before it still show the old plan and its check-ins.
* **Budget carry-forward:** a month without its own budget uses the latest earlier one.
* **Merchant rules:** changing an expense's category confirms it and offers to save a rule for that merchant.
* **Nightly job (hourly trigger):** judges each finished day and week once, puts a reward in the wallet for each perfect one, then counts yesterday's unfinished plan as postponed.
* **Live refresh:** every write and sheet edit bumps a version number. Open apps check it every 45 seconds and on focus, and reload only when it changed.
* **Upgrades:** `setup()` copies the whole spreadsheet before changing its structure (link in Script Property LAST_BACKUP_URL), then only adds tabs, columns and default rows.
* **Project status:** Overdue once the goal date has passed. Behind when progress trails the share of time used by more than 20 points, or a task is overdue.

## Limits

* Apps Script calls take 1–3 seconds; the app stays usable meanwhile.
* There's no push notification, so the nightly reminder is a Google Calendar event plus an email.
* Sheets is comfortable up to tens of thousands of rows.
