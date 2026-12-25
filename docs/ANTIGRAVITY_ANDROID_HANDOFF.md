# SESEN Android handoff for Google Antigravity

## Assignment

Diagnose the report «التطبيق لا يعمل», fix the reproduced error, and build a tested APK update. Preserve the SESEN launcher icon, Arabic UI, existing accounts, and saved offline bench records. The failing step, phone model, Android version, browser version, and error message are still unknown. Distinguish downloading the file, installation, tapping the icon, signing in, opening the bench, and offline sync.

## Source and verified baseline

- Repository: https://github.com/wadjstudio/hbi
- Android branch: https://github.com/wadjstudio/hbi/tree/codex/android-package
- Last successful build commit: `f434b5ff3dcddf01cee17a7d6bf004299afc2fed`
- Successful workflow: https://github.com/wadjstudio/hbi/actions/runs/51175898202
- Launch: https://hbi.wadj.online/mobile-bench
- Login: https://hbi.wadj.online/login
- Certificate association: https://hbi.wadj.online/.well-known/assetlinks.json
- Package: `online.wadj.hbi`. Baseline: versionName `1.0.0`, versionCode `1`.
- Toolchain: JDK 17, Gradle 8.11.1, AGP 8.10.1, compile SDK 36, target SDK 35, minimum SDK 24, build tools 35.0.0, Android Browser Helper 2.7.4.
- The APK is a Trusted Web Activity that opens the deployed SESEN application. Inspect `android/app/build.gradle`, `android/app/src/main/AndroidManifest.xml`, `.github/workflows/android-package.yml`, and `public/brand/icon-192.png`.
- The build branch includes the Android packaging changes. Recent web changes may exist only in the local project and its Cloudflare deployment. Do not assume the GitHub branch represents all live web code.
- Local source: `E:\CodexProjects\ChatGPT\sesen sport\app`. Baseline APK: `E:\CodexProjects\ChatGPT\sesen sport\outputs\sesen-android-1.0.0\SESEN-1.0.0.apk`. This is a local Windows path, not an Android download URL.
- APK SHA-256: `b03e79a5f3a8f9e6e51c586528c26c84751de119773158429e39fe17c72fc6eb`.

The APK passed signature verification. The public certificate association matched the signing certificate, the launch and login pages returned HTTP 200, and mobile-sized Chrome reached the login form without a page error. A separate Chrome test recorded and restored a synthetic goal after closing and reopening the prepared bench offline. Installation, launch, login and reconnect sync on a physical Android device remain unverified. The cause of the reporter's failure is unknown.

## Diagnose and build

1. Reproduce with the original APK on an emulator or connected test phone. Get the exact error from the reporter when needed. Compare the baseline checksum if Android rejects the file. On the same phone, compare opening the launch URL in Chrome with opening the installed icon. Use `adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p online.wadj.hbi` and capture scoped logcat evidence if the icon fails. Avoid passwords, tokens and personal data in logs.
2. If Chrome opens the site and the APK does not, inspect TWA provider availability, launcher behavior, HTTPS navigation and signing association. Correct the reproduced issue. Keep TLS, origin verification and server authentication enabled. If browser fallback is used, verify and document how it appears on the device.
3. Work on a separate feature branch. Use the existing Android workflow or `gradle --project-dir android --no-daemon :app:assembleRelease` with the toolchain above. Keep `online.wadj.hbi`, increment versionCode to at least 2, and use an honest versionName such as 1.0.1. Do not change main, production services, coach passwords, or roles during this diagnostic task.
4. For an in-place update, sign with the existing release key on the original Windows machine. CI produces an aligned unsigned APK. Local `scripts/sign-android.ps1` signs and verifies it, but currently uses a fixed 1.0.0 output filename. Parameterize it for the new version. If the signing environment is unavailable, return the aligned unsigned artifact for the owner to sign. Never upload the key, encrypted password, player records or app credentials to the public repository, Antigravity, or CI.
5. Verify the signed result with `apksigner verify --verbose --print-certs`. Confirm the original version updates without uninstalling or clearing data. Test the SESEN icon, healthy launch, login using a designated test account, and a synthetic bench workflow with airplane mode, closing and reopening, correction and a single sync after reconnect. Include a clear first-run recovery path when there is no connection. Do not test by adding events to Tanta's actual matches.

Return the verified APK, SHA-256, build commit or workflow link, confirmed root cause and fix, and device/Android test evidence. Explicitly list anything unverified. A successful build or web check alone is insufficient evidence of a working APK on Android.
