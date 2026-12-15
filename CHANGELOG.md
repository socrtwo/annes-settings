# Changelog

## 0.1.0 — 2026-12-14

First version.

- Lists every key in Settings.System, Settings.Secure and Settings.Global, read through Shizuku, a whole-table query or key by key; keys Android will not let apps read are marked.
- Catalog of 1,363 documented keys from the Android source, Android 5.0 to 16, with descriptions and the version that added each key; updates itself weekly from GitHub.
- Edit with type checks, Revert, Add Key, Delete Key, favorites, copy as ADB command.
- Snapshots: take, compare, restore, export as JSON, CSV and ADB script; export your changes with an undo script.
- New settings after Android updates: baseline, scans after restart, after app updates and daily, notifications; favorite value-change notifications; live change log.
- Access: Modify System Settings, WRITE_SECURE_SETTINGS by ADB (with Termux steps) or Shizuku.
- App update check against GitHub releases, optional daily background check.
- Optional AI: explain a setting, find a setting from a description, explain new settings.
