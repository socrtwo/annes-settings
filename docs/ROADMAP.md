# Roadmap

## 0.3.0 (this version)

Settings-app layout with categories, plain names and explanations; device config flags; Access page. 79 of 80 planned commands.

## 0.2.0

Everything in the README's *What it does*: typed controls for every key. 74 of 75 planned commands.

## 0.1.0

First version: browse, explain, raw edit, snapshots, watch, access, updates, AI.

## Next

- **Verify on devices**: Shizuku shell access on Android 11–16; the background scan after a real Android update; notification permission flow on Android 13+; Samsung, Xiaomi and Pixel undocumented keys.
- **Readable-key coverage**: measure how many hidden keys each Android version blocks without Shizuku and report it in *Access Status*.
- **Descriptions for common manufacturer keys**, contributed by users (a separate, clearly marked catalog section; never mixed with the AOSP text).
- **More hand-written names and explanations**, especially for manufacturer keys and the most-used feature flags.
- **In-app APK update**: download the release APK and hand it to Android's installer (needs `REQUEST_INSTALL_PACKAGES`), instead of opening the release page.
- **More hand-made controls** for common manufacturer keys (Samsung One UI, Xiaomi HyperOS, Pixel), contributed from real devices.
- **Profiles**: named sets of values (for example *Battery saver*, *Presentation*) applied in one step, with an undo.
- **Suite**: add Anne's Settings to Anne's Office `suite.json` (Android only); share the AI provider setup with the other apps.
- **Several AIs at Once**, as in the other suite apps.
