# API reference

One endpoint: `POST <web app URL>` with body `{ action, payload, requestId, auth: { key } }`, sent as `text/plain` to avoid a CORS preflight.

The response is `{ ok, data, error: { code, message, details }, meta }`.

Error codes: `UNAUTHORIZED`, `RATE_LIMITED`, `VALIDATION`, `NOT_FOUND`, `CONFLICT`, `BUSY`, `UNKNOWN_ACTION`, `NOT_SET_UP`, `INTERNAL`.

Every write holds a script lock and is validated on the server. A repeated `requestId` is applied once. Updates take `{ id, changes, expectedUpdatedAt }` and return `CONFLICT` if the record changed in the meantime.

| Area | Actions |
|---|---|
| Read | `ping`, `bootstrap` (every table plus settings and `version`), `version` (a change counter for polling) |
| Routines | `createRoutinePlan` (`name`, `startDate`, optional `copyFromPlanId`), `updateRoutinePlan`, `deleteRoutinePlan`, `createRoutineItem` (`planId`, `name`, `days`, `time`), `updateRoutineItem`, `deleteRoutineItem`, `logRoutine` (`itemId`, `date`, `status`) |
| To-dos | `createTodo` (`title`, `areaId`, optional `plannedFor`, `priority`), `updateTodo`, `planTodo` (`id`, `date`; `''` unplans), `setTodoDone` (`id`, `done`), `deleteTodo` |
| Goals | `createGoal`, `updateGoal`, `deleteGoal` |
| Buy list | `createBuyItem`, `updateBuyItem`, `deleteBuyItem`, `markBought` (`id`, `recordSpend`, `amount`, `categoryId`, `actualPrice`) |
| Money | `createSpend` (`type`, `amount`, `merchant`, `categoryId`, `method`, `accountId`, `date`), `updateSpend`, `deleteSpend`, `confirmSpends` (`ids`), `createCategory` (`name`, `domain`), `updateCategory`, `deleteCategory`, `createAccount` (`name`, `type`), `updateAccount`, `deleteAccount`, `markRefundsReceived` (`ids`), `splitSpend` (`id`, `parts[]` of `amount`, `categoryId`, `notes`), `saveMerchantRule` (`pattern`, `categoryId`, `friendlyName`) |
| Projects | `createProject`, `updateProject`, `deleteProject`, `createProjectTask`, `updateProjectTask` (`title`, `dueDate`, `notes`), `setProjectTaskStage` (`id`, `stage`), `deleteProjectTask`, `createIdea`, `updateIdea`, `deleteIdea`, `startIdeaAsProject` |
| Health | `logWeight`, `deleteWeight`, `saveFoodDay` (`date`, `notes`, `calories`, `protein`), `createFood`, `deleteFood` |
| Affirmations | `createAffirmation`, `updateAffirmation`, `deleteAffirmation` |
| Simple lists | `createRecord` (`table`, `record`), `updateRecord` (`table`, `id`, `changes`), `deleteRecord` (`table`, `id`) for `areas`, `routineSections`, `buyCategories`, `merchantRules`, `healthGoals`, `rewardTypes`, `books`, `movies`, `series`, `customRewards`, `customRewardLogs` |
| Health goals | `logHealth` (`goalId`, `date`, `value`; empty clears) |
| Gmail | `syncGmail` (`full`: read the whole label again) → `{imported, duplicates, skipped, accounts, label, status}`; `gmailStatus` → `{enabled, label, lastSync, last, triggerInstalled}`. `ping` includes `gmail`. |
| Rewards | `useReward` (`rewardTypeId`, optional `rewardId`, `entry` `{table, record, existingId}`: `existingId` marks a book from the read list as read, or a film or series from the watchlist as watched, instead of adding a new row, `what`, `notes`), `runEvaluations` |
| Settings | `updateSettings` (`values`) |
| Other | `batch` (`ops[]`, up to 50 writes under one lock) |

## Functions to run in the Apps Script editor

`setup`, `selfTest`, `eraseAllDataAndStartFresh`, `rotateAccessKey`, `configureGoogleSignIn`, `dailyJob` (run hourly by a trigger), `syncGmail` (every 15 minutes) and `resyncAllGmail`. None of these can be called through the API.

