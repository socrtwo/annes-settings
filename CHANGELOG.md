# Changelog

## 0.3.0 — 2026-12-15

- Home now looks like Android's Settings app: categories, plain names, the current value in words, a one- or two-sentence explanation and a switch or drop-down in each row; common settings first, the rest under More settings. All keys keeps the raw list.
- Every setting has an explanation: written for well-known settings, Android's description trimmed to two sentences, or an inference from the name (labeled).
- Hidden settings get the same controls, disabled with a Turn on Shizuku button until Shizuku is running.
- Device config flags (device_config) as a fourth table through Shizuku, grouped by namespace, with controls, ADB export and Keep My Flag Changes.
- Access is now a settings page with switches and status rows.
- On phones the ribbon folds away until a tab is tapped; Back and Settings Home are on the quick bar.
- The catalog no longer lists value constants (RADIO_*, SIP_*) as settings.

## 0.2.0 — 2026-12-14

- Every setting now has a control that fits it: switches, radio buttons, drop-downs, sliders, number steppers with presets, duration presets, flag checkboxes, list editors (add, remove, reorder) and checked text fields for packages, components, host names, JSON and colors. Switches, radio buttons, drop-downs and presets apply at once; sliders apply when released; typed values apply with Apply or Enter.
- Switches and drop-downs appear right in the list (View ▸ Controls in List).
- The catalog now carries Android's own value rules from the SettingsProvider validators (allowed ranges and values) and value names from Settings.java constants and descriptions; hand-made controls for well-known keys (brightness, screen timeout, animation scales, font size, rotation, location mode, Do Not Disturb, Private DNS, dark theme, navigation mode, stay awake, refresh rate, display density and more).
- The details pane says when a change needs more access, and how to get it.
- Edit Value is now Edit Raw Value, for typing any value.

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
