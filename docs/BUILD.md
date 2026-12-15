# Building and installing

## Install a release

Download `AnnesSettings-<version>.apk` from [Releases](https://github.com/socrtwo/annes-settings/releases), open it on the phone and allow installing from that source. Releases are built by GitHub Actions; without the signing secrets they are signed with a debug key, which is fine for sideloading but means updates must come from the same build source.

## Build

```bash
npm ci
npm run build                # type-check and web build into dist/
npx cap sync android         # copy dist/ into the Android project
cd android && ./gradlew assembleDebug     # android/app/build/outputs/apk/debug/app-debug.apk
```

Needs Node 22, JDK 21 and the Android SDK (platform 36, build-tools 36). `scripts/gen-icons.mjs` and `scripts/gen-android-icons.mjs` regenerate icons from `resources/` (Playwright with Chromium).

### In Termux on the phone

Gradle builds of Capacitor apps do not run reliably in Termux. Use the GitHub Actions build: push a commit, open the *Android* workflow run and download the APK artifact, or run the workflow by hand with *prerelease* checked to publish it as a release.

## Release

Set `version` in `package.json`, commit, and push a tag `v<version>`. The *Android* workflow builds the APK and AAB and publishes a GitHub release. The app's *Check for App Update* reads the newest release.

Signing: repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

## After installing

1. *Access ▸ Allow Modify System Settings* for System keys.
2. For Secure and Global keys, once: `adb shell pm grant io.github.socrtwo.annessettings android.permission.WRITE_SECURE_SETTINGS` (the app shows the Termux wireless-debugging steps), or install Shizuku and use *Access ▸ Use Shizuku*.
3. Allow notifications when asked, so new settings after an Android update are announced.
