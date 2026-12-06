# Troubleshooting

Start with **Settings → Connection**: it shows the server version and whether the daily job is installed. In Apps Script, the **Executions** page lists every run and its errors.

| Symptom | Fix |
|---|---|
| "The URL did not return Rhythmiq data" | Use the `/exec` URL from Deploy → Manage deployments, and set Who has access to **Anyone**. |
| "Not authorized" | Wrong access key. Run `rotateAccessKey` and reconnect each device with the new key. |
| "Too many failed attempts" | 10 wrong keys lock the API for 15 minutes. Wait it out. |
| "Backend is not set up yet" | Run `setup` in Apps Script. |
| Changes to the backend have no effect | Deploy a **New version** in Manage deployments. Saving alone isn't enough. |
| A spend has the wrong category | Change it in Money. That payee gets the new category from then on. |
| "Syncing" never finishes | It retries every 20 seconds. Open the status at the top to see each item, and check you can reach the `/exec` URL. |
| "1 not saved" with a conflict | The record changed on another device first. Choose **Keep my change** or **Use the other version**. |
| No calendar notification | Turn on notifications in the Google Calendar app. If the event is missing, paste in the new `appsscript.json` and run `setup` to approve Calendar access. |
| "Today" is the wrong day | Set your time zone in Settings → Preferences, for example `Asia/Kolkata`. |
| Old version still showing on the phone | Close and reopen the app twice. |
| Local build fails with `workbox-build` errors on Node 16 | Keep the `overrides` block in `package.json`, delete `node_modules` and `package-lock.json`, and reinstall. |
