# Anne's Settings

*Part of the Anne's Office suite: [Anne's Pen](https://github.com/socrtwo/annes-pen) (documents), [Anne's Grid](https://github.com/socrtwo/annes-grid) (spreadsheets), [Anne's Post](https://github.com/socrtwo/annes-post) (email), [Anne's Stage](https://github.com/socrtwo/annes-stage) (presentations), [Anne's Loom](https://github.com/socrtwo/annes-loom) (web sites), [Anne's Press](https://github.com/socrtwo/annes-press) (desktop publishing), [Anne's Folio](https://github.com/socrtwo/annes-folio) (PDF), [Anne's Lens](https://github.com/socrtwo/annes-lens) (pictures), [Anne's Base](https://github.com/socrtwo/annes-base) (databases), [Anne's Chart](https://github.com/socrtwo/annes-chart) (diagrams and family trees), [Anne's Test](https://github.com/socrtwo/annes-test) (web security), [Anne's Witness](https://github.com/socrtwo/annes-witness) (evidence), [Anne's Keep](https://github.com/socrtwo/annes-keep) (preservation) and **Anne's Settings** (Android settings).*

**Every Android setting: read it, understand it, change it, and know when an update adds new ones.** Anne's Settings is an original, open-source app for Android that lists every key in Android's three settings tables (System, Secure and Global), explains each one from the Android source, lets you change it with the old value kept for one-tap revert, takes snapshots you can compare and restore, and tells you when an Android update (or an app) adds settings that were not there before. It shares the suite's goal, **no missing commands**: every feature is a command that can go on the Quick Access Bar or a keyboard shortcut, appears in the classic menu bar, and is found by command search (Alt+Q). It has an optional **AI** tab and menu that explains settings and finds the key for what you want to change.

> **Status: version 0.3.0.** The Android app (Capacitor, with a native Java layer) and a browser build with demonstration data. **79 of the 80 planned commands work** ([docs/COMMANDS-PLAN.md](docs/COMMANDS-PLAN.md); *Several AIs at Once* is not yet available). 35 unit tests and a browser end-to-end test at phone and desktop sizes pass; the APK builds. Not yet verified on a physical device: Shizuku shell access, background scans after an Android update, notifications. See [docs/ROADMAP.md](docs/ROADMAP.md).

## What it does

- **Works like Android's Settings app.** Home lists the categories you know: Network & internet, Connected devices, Apps, Notifications, Battery, Storage, Sound & vibration, Display, Accessibility, Security & privacy, Location, System, Developer options, plus Feature flags. Each setting shows a plain name ("Screen timeout", not `screen_off_timeout`), its current value in words ("2 min", "High accuracy"), **a one- or two-sentence explanation**, and a switch or drop-down right in the row. Common settings come first; the rest are under *More settings*. Search finds settings by name, value or explanation. Raw keys are one tap away (*All keys*).
- **Explanations for every setting.** Well-known settings have explanations written for this app; documented keys use Android's own description, trimmed to two sentences; the rest say what their name and values suggest and are labeled *inferred from the name*.
- **Hidden settings and feature flags, with the same controls.** Settings Android hides from apps, hidden System settings and **device config flags** (`device_config`, a fourth table) show the same switches, sliders and drop-downs; until Shizuku is on they are greyed out with a **Turn on Shizuku** button. Flags are grouped by namespace; *Keep my flag changes* stops Google's servers from overwriting them.
- **Access as a settings page.** Shizuku, *Use Shizuku when it is running*, *Keep my flag changes*, *Modify system settings*, the Secure-settings permission, notifications, background checks, update checks and list options are switches and status rows with one-tap actions.

- **Reads everything it is allowed to.** Each table is read the strongest way available: through **Shizuku** as the shell user (every key, hidden or not), as a whole-table query (what Android shows apps), and key by key for every documented key. On Android 12 and later, Android blocks apps from reading hidden keys not marked `@Readable`; those are shown as *not readable* rather than silently missing, and Shizuku reads them.
- **Explains each key.** A catalog of **1,354 documented keys**, generated from `android/provider/Settings.java` in every Android release from 5.0 (API 21) to 16 (API 36), gives each key's description, constant name, the Android version that added it (and removed it), and whether it is public SDK, hidden, system API, readable by apps or deprecated. Keys a device has that the source does not list are marked *undocumented*: manufacturer, carrier and app keys.
- **Changes settings with real controls.** Every key gets the control that fits it: **switches** for on/off settings, **radio buttons** for a few named choices (Location mode: Off, Device only, Battery saving, High accuracy), **drop-downs** for longer lists (animation scales), **sliders** for ranges (brightness 0–255, font size), **steppers** with preset buttons for numbers (refresh rate, display density), **duration presets** for timeouts (15 s … 30 min), **checkboxes** for flag sets (stay awake on AC, USB, wireless, dock) and **list editors** for colon- or comma-separated values (Quick Settings tiles, accessibility services). Switches and drop-downs also sit right in the list, so a common change is one tap. Controls come from three places, strongest first: 30 hand-made controls for well-known keys; Android's own value rules (the SettingsProvider validators give the allowed range or values of 354 keys, and value names from Settings.java constants and descriptions cover 115 more); and, for everything else, including manufacturer keys, a control guessed from the key's name, description and current value. *Edit Raw Value* is always there to type any value. Every change records the previous value and offers **Revert**. Add Key and Delete Key work through Shizuku. Every change can be exported as an ADB script with a matching undo script.
- **Snapshots.** Take a snapshot of every readable key; compare it with the device or with another snapshot; restore it (a preview lists exactly which keys will be written; nothing is deleted); export it as `.settings.json`, CSV or an ADB script for a computer or Termux.
- **New settings after Android updates.** The app keeps a baseline of every key the device has and its build fingerprint. It checks again **after every restart** (an Android update always ends with one), after the app itself is updated, **once a day** in the background and whenever it opens. Keys that appear are listed under *Watch ▸ New Settings* with a **notification**; after an Android update it also lists the keys the Android source says that version added. *Notify on Value Changes* also tells you when a favorite setting is changed by the system or another app.
- **Updates itself.** The catalog is rebuilt from the Android source every week by a GitHub workflow; the app downloads the newer catalog (*Tools ▸ Update Catalog*, or daily with automatic checks on), so newly documented keys reach you without a new app release. *Check for App Update* compares the app with the newest GitHub release and, if you allow automatic checks, notifies you; Android's installer asks before anything is replaced.
- **Watch live.** *Watch Changes Live* lists every setting the system or another app changes while the app is open: toggle something in Android's Settings app and see which key it wrote.
- **AI, optional.** *Explain This Setting*, *Find Setting for…* (describe what you want; only keys that really exist on the device or in the catalog are shown) and *Explain New Settings*. Values are never sent unless you allow it in *AI Privacy*. See [docs/AI-PLAN.md](docs/AI-PLAN.md).

## Access levels

| What you do once | Read | Write |
|---|---|---|
| Nothing | Public keys and `@Readable` hidden keys | — |
| *Access ▸ Allow Modify System Settings* | same | Public **System** keys |
| `adb shell pm grant io.github.socrtwo.annessettings android.permission.WRITE_SECURE_SETTINGS` (from a computer, or from Termux over wireless debugging; *Access ▸ Grant Secure Access with ADB* shows the steps) | same | **Secure** and **Global** keys |
| [Shizuku](https://shizuku.rikka.app/) running and allowed | **Every key** | Every key, plus adding and deleting keys |

*Grant Secure Access with Shizuku* uses Shizuku once to grant WRITE_SECURE_SETTINGS, so Secure and Global writes keep working when Shizuku is not running.

## Platforms

**Android 7.0 (API 24) and later.** The browser build runs on any platform with demonstration data, for trying the interface and for tests; reading and changing real settings needs the Android app. There is no iOS, desktop or ChromeOS build, because those systems have no equivalent of Android's settings provider (ChromeOS runs the Android app). Releases publish an APK and an AAB; see [docs/BUILD.md](docs/BUILD.md).

## Documentation

- [docs/COMMANDS-PLAN.md](docs/COMMANDS-PLAN.md): every command, generated from [docs/commands-plan.src.txt](docs/commands-plan.src.txt)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): read methods, the watcher, the catalog, file formats
- [docs/AI-PLAN.md](docs/AI-PLAN.md): what the AI does, what is sent, how answers are checked
- [docs/BUILD.md](docs/BUILD.md): building, sideloading, release signing
- [docs/ROADMAP.md](docs/ROADMAP.md)
- [docs/LEGAL.md](docs/LEGAL.md) and [NOTICE](NOTICE)

## The Anne's Office suite

| App | What it is | With Anne's Settings |
|---|---|---|
| [Anne's Grid](https://github.com/socrtwo/annes-grid) | Spreadsheet | Opens the CSV exports of settings |
| [Anne's Office](https://github.com/socrtwo/annes-office) | Suite installer | Not yet listed there; adding Anne's Settings to `suite.json` (Android asset only) is on the roadmap |

## License

MIT; see [LICENSE](LICENSE). Setting descriptions in `public/catalog.json` come from the Android Open Source Project under the Apache License 2.0; see [NOTICE](NOTICE).
