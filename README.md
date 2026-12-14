# Rhythmiq

*Your personal operating system for routines, money and health.*

A personal app for your phone and laptop, with eleven sections:

| Section | What it's for |
|---|---|
| **Today** | The day's routine checklist, personal to-dos and technical to-dos. Unfinished to-dos carry forward until done. |
| **To-dos** | A backlog for each area: Personal, Professional, Content Creation, Studies and Self-Learning to start. Rename, recolour, reorder, archive or add areas with **Edit areas**. |
| **Routines** | Routine plans with start dates, such as this month's ten things and a changed set from January. Copy a plan, edit it, and keep your history. |
| **Goals** | Short-term and long-term goals with target dates and progress. |
| **Money** | A daily log of what you spent and what came in: amount, what it was for, category, cash, card, UPI or net banking, and which account or card. Mark an expense as refundable from Office, Father or anyone, and track what you're owed. Day, Week and Month views, a monthly budget split by category, with month totals, average spend a day, and splits by category, payment method and account. Bank alerts in your Gmail (bank emails, or bank SMS forwarded to email) become expenses every 15 minutes, adding new cards and accounts as they appear. Tag expenses (House setup, Wedding) to see what each cost in total across months, or have every new expense tagged while it lasts. Insights compare this week or month with the last: daily pace, biggest movers, top payees, no-spend days and what you kept. |
| **Buy List** | Short-term and long-term lists of things to buy. Mark one bought and record it as a spend. |
| **Projects** | A board of projects in New, In progress and Done. Each project's tasks have their own To do, Doing and Done board. Start a project from an idea; ideas are a simple list. |
| **Health** | Short- and long-term weight goals with a trend. A daily food journal in plain words, with a Copy for Claude button for working out calories and protein, then the day's totals. |
| **Affirmations** | Your affirmations. One shows on Today each day, with starred ones first. |
| **Rewards** | Perfect days and weeks earn treats. Books, films and series each have a list of what to read or watch; marking one read or watched makes it a treat that day. Custom rewards (a coffee date, a parlour visit, a trip) are one list: press Done and it counts as a treat today, with the time. Then compare treats with to-dos finished, and compare treats with to-dos finished, week by week. |
| **Settings** | Nightly reminder, accounts, spend categories, appearance, export. |

**Your data lives in a Google Sheet you own.** The app is a static website (a React PWA) talking to a small Google Apps Script backend in your account.

```
React PWA  →  Google Apps Script web app  →  Google Sheets
```

## Try it locally

No Google account is needed. This runs the real backend code against an emulated sheet in `.dev-data/`.

```bash
npm install
```
```bash
npm run seed
```
```bash
npm run dev:api
```
```bash
npm run dev
```

Open <http://127.0.0.1:5173> and connect with URL `http://127.0.0.1:8787` and access key `dev-key`. That key only works against the local emulator.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` / `npm run dev:api` | Frontend and local API |
| `npm run seed` | Sample data in the local emulator |
| `npm test` | Backend tests |
| `npm run build` | Production website in `dist/` |
| `npm run bundle:backend` | One-file backend in `dist-backend/` |

## Docs

[Deployment](docs/DEPLOYMENT.md) · [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Testing](docs/TESTING.md) · [Troubleshooting](docs/TROUBLESHOOTING.md)

## Your data

The spreadsheet is yours: open, edit, export or delete it whenever you like. It's never shared. Every request must carry your access key, and only a salted hash of that key is stored. Deletes are soft, and the logs are only ever added to.
