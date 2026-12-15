# Architecture

Anne's Settings is a Capacitor app: the interface is TypeScript in a WebView (`src/`), and a native Java layer (`android/app/src/main/java/io/github/socrtwo/annessettings/`) talks to Android's settings provider. The same interface runs in a browser against a demonstration device (`DemoDevice` in `src/platform/index.ts`), which the tests use.

## Native layer

| Class | Job |
|---|---|
| `SettingsPlugin` | The Capacitor plugin `AnnesSettings`: list, get, put, scan, watch options, access, Shizuku, update checks, live observer |
| `SettingsAccess` | Reads and writes the three tables; picks the read method |
| `ShellClient`, `ShellService`, `IShellService.aidl` | A Shizuku user service that runs `settings` and `pm` as the shell user (uid 2000), with an argument vector (no shell parsing) |
| `Watcher` | Baseline, scan, pending new settings, notifications, scheduling |
| `WatchWorker` | The daily WorkManager job; also runs once after boot and after app updates |
| `BootReceiver` | `BOOT_COMPLETED` and `MY_PACKAGE_REPLACED` |
| `UpdateChecker` | Downloads the newer catalog; compares the app with the newest GitHub release |

### Read methods

For each table the strongest available method is used and reported:

1. **shell** — `settings list <table>` through Shizuku. Every key.
2. **provider** — a content-resolver query of `content://settings/<table>`: what Android shows apps.
3. **probe** — `Settings.<Table>.getString` for each documented key the query did not return. A `SecurityException` marks the key *unreadable*: since Android 12, hidden keys without `@Readable` are blocked for apps that target API 31 or later.

### Writes

`settings put/delete` through Shizuku when it is allowed; otherwise `Settings.System.putString` (needs *Modify system settings*; Android accepts only public System keys from apps) or `Settings.Secure/Global.putString` (needs `WRITE_SECURE_SETTINGS`, which is declared in the manifest and granted with `pm grant`). The plugin returns the value before and after; the interface records both (`annes-settings.changes`) for Revert and the undo script.

### Finding new settings

`files/baseline.json` holds, per table, the keys present, plus the build fingerprint, API level and the read method. A scan reads the tables again:

- keys present now and not in the baseline are **added**; keys gone are **removed**;
- if the API level rose, documented keys whose `since` lies in the new range are listed as **documented** additions, whether or not the app can read them;
- a stronger read method than the baseline's (Shizuku newly allowed) re-baselines silently when the build is unchanged, so it is not reported as news; a weaker method keeps the baseline's keys and reports no removals.

Results accumulate in `files/pending.json` until *Accept as Baseline*. A notification is posted on the *New settings* channel. Scans run when the app opens, after boot, after the app updates and daily.

## Catalog

`scripts/gen-catalog.py` fetches `Settings.java` for every release tag in `RELEASES` (GitHub's AOSP mirror, falling back to android.googlesource.com), parses the top-level `public static final String` constants of `System`, `Secure` and `Global` with their documentation comments and annotations, and writes `public/catalog.json`:

```json
{ "format": "annes-settings-catalog", "version": 2, "latestApi": 36, "releases": [...], "count": 1363,
  "keys": [{ "ns": "global", "key": "adb_enabled", "const": "ADB_ENABLED", "since": 21, "readable": true, "ctl": { "t": "bool", "src": "validator" }, "desc": "..." }] }
```

Fields per key: `since` (first API level that declares it), `removedAfter` (last one, if removed), `hidden`, `readable`, `systemApi`, `deprecated`, `deprecatedNote`, `desc`. The *Catalog* workflow rebuilds it weekly; the app prefers whichever of the packaged and downloaded catalogs covers the newer Android version.

## Device config flags

The fourth table, `config`, holds `namespace/flag` keys. Only the shell can reach it: `device_config list`, `get`, `put` and `delete` through Shizuku. `device_config set_sync_disabled_for_tests persistent` (*Keep my flag changes*) stops server updates from overwriting changes. Flags are not part of the new-settings watch, because Google changes them constantly.

## Names, categories and explanations

`src/core/friendly.ts` gives each key a plain name (hand-written for well-known keys, otherwise built from the key with acronyms spelled out), a category (ordered keyword rules over the key, like the sections of Android's Settings app), a priority (hand-written, then public, hidden, undocumented) and an explanation: hand-written text, Android's description without value tables and trimmed to two sentences, or a sentence inferred from the name and the control.

## Controls

`src/core/controls.ts` picks one control per key, strongest source first:

1. `CURATED`: hand-written controls for well-known keys, with labels, units and ranges.
2. The catalog's `ctl`, written by `scripts/gen-catalog.py` from the newest release's SettingsProvider validators (`packages/SettingsProvider/src/android/provider/settings/validators/*`): `BOOLEAN_VALIDATOR` → switch, `InclusiveIntegerRangeValidator`/`InclusiveFloatRangeValidator` → slider or stepper, `DiscreteValueValidator` → radio buttons or drop-down, `DiscreteValueIntegerListValidator` → checkboxes, list validators → list editor, URI/component/package/IP/locale/JSON → checked text fields. Value names come from int constants named after the key (`LOCATION_MODE_OFF = 0` → "Off"; a longer key's constants are skipped) or from descriptions such as "0 = off, 1 = on".
3. Guesses from the value (`0`/`1`, `true`/`false`, integers, floats, colors, components, package lists), the key name (`_enabled`, `_timeout_ms`, `_percent`, `scale`) and the description.

`src/ui/controls.ts` draws them. Values are written in the form Android stores (floats keep a decimal point, `f` suffixes are kept). Every write goes through `app.setValue` → `app.write`, which records the earlier value.

## Snapshot file (`.settings.json`)

```json
{ "format": "annes-settings-snapshot", "version": 1, "name": "...", "time": 1765756800000, "app": "0.1.0",
  "device": { "manufacturer": "...", "model": "...", "release": "16", "sdk": 36, "fingerprint": "..." },
  "method": { "system": "provider", "secure": "provider", "global": "shell" },
  "values": { "system": { "key": "value" }, "secure": {}, "global": {} } }
```

Values are strings or `null`. Restore writes changed and missing keys only and never deletes.

## Interface

`src/ui/registry.ts` (shared with the suite) turns `docs/commands-plan.json` into the ribbon, the classic menu bar, the Quick Access Bar, shortcuts and command search; `src/ui/commands.ts` registers what works. Below 760 px wide the details pane covers the list.
