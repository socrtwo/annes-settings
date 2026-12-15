# Anne's Settings

*Part of the Anne's Office suite: [Anne's Pen](https://github.com/socrtwo/annes-pen) (documents), [Anne's Grid](https://github.com/socrtwo/annes-grid) (spreadsheets), [Anne's Post](https://github.com/socrtwo/annes-post) (email), [Anne's Stage](https://github.com/socrtwo/annes-stage) (presentations), [Anne's Loom](https://github.com/socrtwo/annes-loom) (web sites), [Anne's Press](https://github.com/socrtwo/annes-press) (desktop publishing), [Anne's Folio](https://github.com/socrtwo/annes-folio) (PDF), [Anne's Lens](https://github.com/socrtwo/annes-lens) (pictures), [Anne's Base](https://github.com/socrtwo/annes-base) (databases), [Anne's Chart](https://github.com/socrtwo/annes-chart) (diagrams and family trees), [Anne's Test](https://github.com/socrtwo/annes-test) (web security), [Anne's Witness](https://github.com/socrtwo/annes-witness) (evidence), [Anne's Keep](https://github.com/socrtwo/annes-keep) (preservation) and **Anne's Settings** (Android settings).*

**Every Android setting: read it, understand it, change it, and know when an update adds new ones.** Anne's Settings is an original, open-source app for Android that lists every key in Android's three settings tables (System, Secure and Global), explains each one from the Android source, lets you change it with the old value kept for one-tap revert, takes snapshots you can compare and restore, and tells you when an Android update (or an app) adds settings that were not there before. It shares the suite's goal, **no missing commands**: every feature is a command that can go on the Quick Access Bar or a keyboard shortcut, appears in the classic menu bar, and is found by command search (Alt+Q). It has an optional **AI** tab and menu that explains settings and finds the key for what you want to change.

> **Status: version 0.1.0.** The Android app (Capacitor, with a native Java layer) and a browser build with demonstration data. **73 of the 74 planned commands work** ([docs/COMMANDS-PLAN.md](docs/COMMANDS-PLAN.md); *Several AIs at Once* is not yet available). 17 unit tests and a browser end-to-end test at phone and desktop sizes pass; the APK builds. Not yet verified on a physical device: Shizuku shell access, background scans after an Android update, notifications. See [docs/ROADMAP.md](docs/ROADMAP.md).

## What it does

- **Reads everything it is allowed to.** Each table is read the strongest way available: through **Shizuku** as the shell user (every key, hidden or not), as a whole-table query (what Android shows apps), and key by key for every documented key. On Android 12 and later, Android blocks apps from reading hidden keys not marked `@Readable`; those are shown as *not readable* rather than silently missing, and Shizuku reads them.
- **Explains each key.** A catalog of **1,363 documented keys**, generated from `android/provider/Settings.java` in every Android release from 5.0 (API 21) to 16 (API 36), gives each key's description, constant name, the Android version that added it (and removed it), and whether it is public SDK, hidden, system API, readable by apps or deprecated. Keys a device has that the source does not list are marked *undocumented*: manufacturer, carrier and app keys.
- **Changes settings safely.** Edit checks the value against the key's kind (on/off, whole number, number, text) before writing, warns for hidden and undocumented keys, records the previous value, and offers **Revert**. Add Key and Delete Key work through Shizuku. Every change can be exported as an ADB script with a matching undo script.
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
