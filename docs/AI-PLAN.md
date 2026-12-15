# AI

AI is optional and off until you enter an API key (*AI ▸ AI Setup*). It never changes a setting.

| Command | Sent | Checked |
|---|---|---|
| Explain This Setting | table, key, constant, Android version, hidden or public, the description from the Android source; the current value only if *AI Privacy* allows | — (the answer is shown with a note that the Android source is the authority) |
| Find Setting for… | your words; the table, key and first 220 characters of the description of up to 80 settings that match your words locally | Only proposals whose key is in that list are shown; the rest are dropped |
| Explain New Settings | the keys and descriptions of up to 80 new settings | — |

Never sent: the device model, the build fingerprint, other settings' values, snapshots.

The key is stored in the app's local storage on the device. Requests go directly from the device to the Claude API (`api.anthropic.com`). *AI History* shows every request and answer of the session; *Stop* (Esc) cancels a request.

*Several AIs at Once* is planned and not yet available.
