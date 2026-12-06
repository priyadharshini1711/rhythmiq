# Deployment guide

You'll end up with a private spreadsheet, a backend in your Google account, and a website you can install on your phone. Everything here is free.

Node 16.17 or newer is required on your laptop. Node 20 or later is recommended, since Node 16 no longer receives security updates.

## 1. Build the two deliverables

From the project folder:

```bash
npm install
```
```bash
npm run bundle:backend
```

This creates `dist-backend/Code.gs` and `dist-backend/appsscript.json`.

## 2. Create the backend and the spreadsheet

You don't need to create the spreadsheet yourself. `setup()` does it.

1. Go to <https://script.google.com> and sign in with the Google account that should own your data.
2. Click **New project** and name it `Rhythmiq`.
3. Show the manifest: **Project Settings** (gear icon) → tick **Show "appsscript.json" manifest file in editor**.
4. Back in the **Editor**, open `appsscript.json` and replace its contents with `dist-backend/appsscript.json`. Change `timeZone` to your own IANA zone if it isn't `Asia/Kolkata`, for example `Europe/London`.
5. Open `Code.gs`, replace everything with the contents of `dist-backend/Code.gs`, and save with Ctrl+S.
6. In the function dropdown at the top, select **setup** and click **Run**.
7. Approve the permissions when asked:
   * Google says "Google hasn't verified this app". That is expected, because it's your own script. Click **Advanced → Go to Rhythmiq (unsafe)**.
   * Requested access: spreadsheets (your data), send email as you (the nightly reminder), your calendar (the nightly reminder event), external requests (only for Google sign-in verification), triggers (the daily job).
8. Open the **Execution log** at the bottom. You'll see:
   * `Spreadsheet: https://docs.google.com/...`: your new database, a sheet named **Rhythmiq Data** in your Drive.
   * `ACCESS KEY ...`: **copy it now into a password manager.** It is never shown again. Run `rotateAccessKey` if you lose it.
9. Select **selfTest** in the dropdown and click **Run**. Every line should say `PASS`. This is the first run against Google's real services, so if a line fails, see [Troubleshooting](TROUBLESHOOTING.md). The test leaves one soft-deleted `[self-test]` to-do in the sheet.

Running `setup` again is safe. It reuses the spreadsheet and adds only what's missing.

## 3. Deploy the web app

1. Click **Deploy → New deployment**.
2. Click the gear next to "Select type" and choose **Web app**.
3. Set **Execute as: Me** and **Who has access: Anyone**.

   "Anyone" only means the URL can be reached, and a separately hosted PWA needs this because Google's sign-in-required mode blocks cross-site requests. Every request still has to pass the access key check before any data is read. The spreadsheet itself stays private.
4. Click **Deploy** and copy the **Web app URL**, which ends in `/exec`.

**After you change backend code later:** Deploy → Manage deployments → pencil icon → Version: **New version** → Deploy. The URL stays the same. Saving alone doesn't update a live deployment.

## 4. Configure and build the frontend

Optional: copy `.env.example` to `.env.local` and set `VITE_API_URL` so you don't have to paste the URL on each device. The URL isn't a secret. **Never put your access key in this file**, because `VITE_` values are compiled into public JavaScript.

```bash
npm run build
```

## 5. Host the frontend

It's a static site, and PWAs require HTTPS. All of these are free. Pick one.

**Netlify from GitHub (recommended):** push the project to GitHub, then in Netlify choose **Add new site → Import an existing project → GitHub** and pick the repository. `netlify.toml` already sets the build command (`npm run build`), the folder (`dist`) and Node 22, so accept the defaults. Every push to `main` then rebuilds the site. GitHub Actions (`.github/workflows/ci.yml`) runs the tests on each push.

**Netlify Drop:** go to <https://app.netlify.com/drop> and drag the `dist` folder in. You get an HTTPS URL straight away.

**Cloudflare Pages:** create a project, connect your Git repository or upload `dist`. Build command `npm run build`, output directory `dist`.

**GitHub Pages:** the default relative base path works at `https://you.github.io/repo/`. Push the contents of `dist` to a `gh-pages` branch and enable Pages for that branch. Keep the repository free of secrets, as it has none by design.

To update later, build again and republish. Installed apps pick up the new version on their next start or two.

## 6. Connect

Open your site on your laptop, paste the URL and access key, and click **Connect**. Your dashboard appears. On your laptop, bookmark the site, or install it from the install icon in Chrome or Edge's address bar.

## 7. Install on your phone

Open your site's HTTPS URL on the phone and connect once.

**Android (Chrome):** ⋮ menu → **Install app** or **Add to Home screen** → Install.

**iPhone (Safari):** this must be Safari, not an in-app browser. Share button → **Add to Home Screen** → Add.

It then opens full-screen from its icon. Long-press the icon on Android for a Quick capture shortcut. Instructions are also in Settings → Install on your phone.

*Note for iPhone:* an installed app keeps its own storage, separate from Safari, so connect again inside the installed app the first time. iOS may also clear data from web apps left unused for a few weeks. Anything already synced is safe in your sheet; you'd only need to reconnect, and any capture not yet synced would be lost.

## 8. Check the nightly reminder

It's on by default at 9 PM: a repeating Google Calendar event plus an email on nights when something is left. Change it in Settings → Nightly reminder. Make sure notifications are on in the Google Calendar app on your phone. The email relies on the hourly `dailyJob` trigger, so it arrives within that hour.

## 9. Expenses from Gmail

Bank alerts under the Gmail label **Expenses** become expenses: bank emails, or bank SMS forwarded to your email by an app such as Forward SMS. The script reads Gmail as you, read-only (`gmail.readonly`), so the label must be in the same Google account that owns the Apps Script project.

1. In the Apps Script editor, open **Project Settings** and tick **Show "appsscript.json" manifest file in editor**. Replace that file with the new `dist-backend/appsscript.json` so it asks for Gmail access.
2. Run `setup`. Google asks you to allow the new Gmail permission; allow it. `setup` installs the `syncGmail` trigger, which runs every 15 minutes. Gmail cannot start a script the moment a mail arrives, so 15 minutes is the closest.
3. Run `syncGmail` once. The first run reads everything already under the label; the log shows what it added.
4. Deploy a new version (**Deploy → Manage deployments → Edit → New version**) so the app's **Gmail** button and Settings → Expenses from Gmail work.

Change the label or turn it off in Settings → Expenses from Gmail. `resyncAllGmail` reads the whole label again; anything already added (or deleted by you) is still skipped.

## Optional: Google sign-in instead of a key

This uses your Google account in place of the access key. The tradeoff is that Google ID tokens last about an hour, so you'll sign in far more often. The access key suits a phone app better.

1. In <https://console.cloud.google.com>, create a project, then **APIs & Services → Credentials → Create OAuth client ID → Web application**. Add your site's origin under Authorized JavaScript origins.
2. In Apps Script, edit the two values at the top of `configureGoogleSignIn`, select it, and click Run.
3. Set `VITE_GOOGLE_CLIENT_ID` in `.env.local`, rebuild and republish.

The server checks the token's audience, expiry and verified email against your address. The client ID isn't a secret.

## Optional: clasp instead of copy-paste

```bash
npm install -g @google/clasp
```
```bash
clasp login
```

Copy `backend/apps-script/.clasp.json.example` to `.clasp.json` in that same folder, fill in your Script ID (Project Settings), then run `clasp push` from that folder. Current clasp versions need a newer Node than 16. Deploying a new version is still done as described in step 3.

## Backups

The spreadsheet has version history. For an independent copy, use File → Make a copy or File → Download, or Settings → Export all (JSON).
