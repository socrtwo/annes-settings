# Command plan

> **Plan. Generated file:** edit [commands-plan.src.txt](commands-plan.src.txt) and run `python3 scripts/gen-plan.py`. This is the inventory the command registry is built from. A command is registered in the app only when it works; [COMMANDS.md](COMMANDS.md) lists which are implemented.

**80 commands** on 8 tabs. Every command can go on the Quick Access Bar, on a custom tab, in the classic menu bar, on a keyboard shortcut or in a macro, and is found by command search (Alt+Q). The classic menu bar has one menu per tab, including an **AI** menu. Shortcuts are planned defaults and can all be rebound.

## Origins

| Code | Meaning |
|---|---|
| NEW | An Anne's Settings idea |
| SUITE | Shared with the other Anne's Office apps (shell, files, AI providers, updates) |
| AOSP | Android's own Settings provider and permission screens |
| ADB | The settings and pm commands of the Android shell (adb shell settings list/get/put/delete) |
| SHZ | Shizuku, which lets an app run shell commands with the shell user's permissions |
| GENAI | Generative AI assistants |

## Tabs

| Tab | Commands | What it is for |
|---|---|---|
| [File](#file) | 11 | Snapshots of the device's settings: take, open, compare, restore and export; options |
| [Home](#home) | 27 | Browse, search, read and change settings |
| [Watch](#watch) | 8 | Find new settings after Android updates and watch values change |
| [Access](#access) | 7 | How much Anne's Settings may read and write, and how to give it more |
| [Tools](#tools) | 6 | Catalog and app updates, device facts |
| [AI](#ai) | 8 | Optional AI help: explain settings and find the key for what you want to change |
| [View](#view) | 8 | Theme, density and menus |
| [Help](#help) | 5 | Help, version and issues |

## File

Snapshots of the device's settings: take, open, compare, restore and export; options.

### Snapshots

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Take Snapshot | `file.snapshot` | `Ctrl+S` | NEW | records every readable key and value in all three tables, with the device's build fingerprint |
| Open Snapshot… | `file.open` | `Ctrl+O` | SUITE | a .settings.json file from this or another device |
| Saved Snapshots | `file.snapshots` |  | NEW | list, rename and delete snapshots kept in the app |
| Compare with Device | `file.compare` |  | NEW | added, removed and changed keys between a snapshot and the device now |
| Restore from Snapshot… | `file.restore` |  | NEW | writes the snapshot's values back, after showing exactly which keys will change; needs write access |

### Export

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Export Snapshot… | `file.export` | `Ctrl+E` | SUITE | .settings.json, readable by Open Snapshot |
| Export as CSV… | `file.exportCsv` |  | SUITE | namespace, key, value, description |
| Export as ADB Script… | `file.exportAdb` |  | ADB | a shell script of settings put commands that recreates the shown values from a computer or Termux |
| Export Changes as ADB Script… | `file.exportAdbChanges` |  | ADB, NEW | only the keys you changed in Anne's Settings, with an undo script beside it |

### Options

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Options… | `file.options` |  | SUITE | background checks, notifications, update checks, confirmations |
| About Anne's Settings | `file.about` |  | SUITE |  |

## Home

Browse, search, read and change settings.

### Go

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Settings Home | `home.home` | `Alt+Home` | NEW | categories like Android's Settings app: Network & internet, Display, Sound, Battery… |
| All Keys | `home.allKeys` |  | NEW | every raw key in every table, with filters |
| Back | `home.back` | `Alt+Left` | SUITE |  |

### Tables

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| All Tables | `home.nsAll` | `Ctrl+0` | NEW |  |
| System | `home.nsSystem` | `Ctrl+1` | AOSP | Settings.System: user preferences such as brightness, sounds and fonts |
| Secure | `home.nsSecure` | `Ctrl+2` | AOSP | Settings.Secure: per-user settings that apps may read but not write |
| Global | `home.nsGlobal` | `Ctrl+3` | AOSP | Settings.Global: device-wide settings shared by all users |
| Device Config Flags | `home.nsConfig` | `Ctrl+4` | SHZ | feature flags (device_config), which only the shell can read or change |

### Find

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Find Setting | `home.find` | `Ctrl+F` | SUITE | searches keys, values and descriptions |
| Refresh | `home.refresh` | `F5` | SUITE | reads the device again |

### Show

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Everything | `home.showAll` |  | NEW | every key on the device plus documented keys the device does not report |
| Documented Only | `home.showDocumented` |  | NEW | keys described in the Android source |
| Undocumented Only | `home.showUndocumented` |  | NEW | keys the device has that the Android source does not list: manufacturer and carrier settings |
| Not on This Device | `home.showMissing` |  | NEW | documented keys this device does not report (not set, removed, or not readable) |
| Public SDK Keys Only | `home.showPublic` |  | AOSP | keys that are part of the public Android SDK |
| Hidden Keys Only | `home.showHidden` |  | AOSP | keys marked @hide in the Android source |
| New in This Android Version | `home.showNewInVersion` |  | NEW | keys first declared in the Android version the device runs |
| Favorites | `home.showFavorites` |  | NEW |  |
| Changed by Me | `home.showChanged` |  | NEW | keys changed from Anne's Settings, with their earlier values |

### Setting

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Edit Raw Value… | `home.edit` | `Enter` | ADB | type any value, bypassing the setting's control; checked against the key's kind before writing |
| Add Key… | `home.addKey` | `Ctrl+N` | ADB | creates a key in a table (settings put); needs shell access for most keys |
| Delete Key… | `home.deleteKey` | `Delete` | ADB | removes a key (settings delete); needs shell access |
| Revert to Earlier Value | `home.revert` | `Ctrl+Z` | NEW | puts back the value from before your last change to this key |
| Add to Favorites | `home.favorite` | `Ctrl+D` | NEW |  |

### Copy

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Copy Key | `home.copyKey` | `Ctrl+C` | SUITE |  |
| Copy Value | `home.copyValue` | `Ctrl+Shift+C` | SUITE |  |
| Copy ADB Command | `home.copyAdb` |  | ADB | adb shell settings put … for the selected key and its current value |

## Watch

Find new settings after Android updates and watch values change.

### Android Updates

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Check for New Settings Now | `watch.scan` | `F9` | NEW | compares the device's keys with the last baseline and lists what appeared or disappeared |
| New Settings | `watch.newSettings` |  | NEW | keys that appeared since the baseline, with the Android update that brought them |
| Accept as Baseline | `watch.acknowledge` |  | NEW | clears the new-settings list and records the device as it is now |
| What This Android Version Added | `watch.versionAdds` |  | NEW | documented keys added by each Android version up to the device's |

### Live

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Watch Changes Live | `watch.live` |  | NEW | lists every setting the system or another app changes while Anne's Settings is open |
| Clear Live List | `watch.clearLive` |  | NEW |  |

### Background

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Background Checks | `watch.background` |  | NEW | after every restart, after an Android update and once a day; posts a notification when new settings appear |
| Notify on Value Changes | `watch.notifyValues` |  | NEW | also notifies when a favorite setting's value changes in the background |

## Access

How much Anne's Settings may read and write, and how to give it more.

### Status

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Access and Options | `access.status` |  | NEW | a settings page: Shizuku, permissions, notifications, background checks, list options |
| Test Write Access | `access.test` |  | NEW | writes a value and puts it back to prove a table is writable |

### Grant

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Allow Modify System Settings | `access.writeSystem` |  | AOSP | opens Android's own permission screen for Settings.System |
| Grant Secure Access with ADB… | `access.adbGrant` |  | ADB | shows and copies the pm grant command for WRITE_SECURE_SETTINGS, for a computer or Termux with wireless debugging |
| Use Shizuku | `access.shizuku` |  | SHZ | full shell access for reading hidden keys and adding or deleting keys |
| Grant Secure Access with Shizuku | `access.shizukuGrant` |  | SHZ, NEW | grants WRITE_SECURE_SETTINGS to the app once, through Shizuku, so writing works without Shizuku later |
| Keep My Flag Changes | `access.keepFlags` |  | SHZ | stops Google's servers from overwriting device config flags you changed (device_config set_sync_disabled_for_tests persistent) |

## Tools

Catalog and app updates, device facts.

### Updates

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Update Catalog | `tools.updateCatalog` |  | NEW | downloads the newest descriptions of settings keys, regenerated weekly from the Android source |
| Check for App Update | `tools.checkUpdate` |  | SUITE | compares this version with the newest release on GitHub |
| Automatic Update Checks | `tools.autoUpdate` |  | SUITE | checks once a day in the background and notifies; opt-in |

### Device

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Device Information | `tools.deviceInfo` |  | NEW | Android version, API level, security patch, build fingerprint |
| Open Android Settings | `tools.openSystemSettings` |  | NEW | Android's own Settings app |
| Open Developer Options | `tools.openDeveloper` |  | NEW |  |

## AI

Optional AI help: explain settings and find the key for what you want to change.

### Ask

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Explain This Setting | `ai.explain` | `Ctrl+Shift+E` | GENAI | what the key does, its usual values and the risk of changing it; sends the key, its table and its description, and the value only if you allow it |
| Find Setting for… | `ai.find` | `Ctrl+Shift+F` | GENAI | describe what you want in plain words; the AI proposes keys, and only keys that exist on this device or in the catalog are shown |
| Explain New Settings | `ai.explainNew` |  | GENAI, NEW | summarizes what an Android update's new keys are for |

### Setup

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| AI Setup… | `ai.setup` |  | SUITE | provider and API key; the key is kept on this device |
| AI Privacy… | `ai.privacy` |  | SUITE | what is sent; values are never sent unless you allow it |
| AI History | `ai.history` |  | SUITE | every request and answer in this session |
| Stop | `ai.stop` | `Esc` | SUITE |  |
| Several AIs at Once | `ai.ensembleMode` |  | SUITE | ask more than one provider and compare; not yet available here |

## View

Theme, density and menus.

### Show

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Descriptions in List | `view.descriptions` |  | NEW | a line of description under each key |
| Controls in List | `view.inlineControls` |  | NEW | switches and drop-downs right in the list, so common settings change with one tap |
| Menu Bar | `view.menuBar` | `Alt+M` | SUITE | classic menu bar with one menu per tab |
| Command Search | `view.commandSearch` | `Alt+Q` | SUITE | find any command by name |

### Theme

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Light | `view.themeLight` |  | SUITE |  |
| Dark | `view.themeDark` |  | SUITE |  |
| High Contrast | `view.themeContrast` |  | SUITE |  |
| Follow System | `view.themeSystem` |  | SUITE |  |

## Help

Help, version and issues.

### Help

| Command | Id | Shortcut | Origins | Notes |
|---|---|---|---|---|
| Help | `help.help` | `F1` | SUITE |  |
| What's New | `help.whatsNew` |  | SUITE |  |
| Report an Issue | `help.issue` |  | SUITE | opens the GitHub issue page |
| Source Code | `help.source` |  | SUITE |  |
| Licenses | `help.licenses` |  | SUITE | the app is MIT-licensed; setting descriptions come from the Android Open Source Project (Apache 2.0) |
