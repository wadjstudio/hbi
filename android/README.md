# SESEN Android

## Updating from 1.0.x

The earlier APK could use a browser-backed Trusted Web Activity. Version 2.1.x has its own WebView profile. Use the existing release certificate and install the update over the previous version. Confirm any pending bench edits have synced in the original browser before preparing the bench in the new APK.

If the update is already installed, long press the SESEN launcher icon and choose «استرجاع الدكة السابقة». Select the same browser used by the previous app. Check the pending edits and let them sync with the same account before resuming work in the APK. The shortcut opens that browser's existing SESEN profile. It does not copy browser data into the APK. If the earlier app used its in-app WebView fallback, sync its pending edits before updating. A browser cannot recover rows from that fallback's WebView storage.

## Pilot acceptance

On a physical Android device, use a test account and a synthetic match. Prepare the bench, record a pending edit offline, reopen the older version, and sync it. Install the signed update without uninstalling, sign in, and prepare the bench again. Verify the original event is present once. Record another edit in the new APK offline, close and reopen the app, and reconnect. Confirm the edit persists and syncs once. Check the old bench shortcut, login, and recovery screen.

CI builds both APK versions, signs them with the same temporary certificate, and checks installation of the update, the bench, the login link, and the offline recovery screen. Release signing and the authenticated offline sync test use separate evidence.
