# TestFlight update prompt

The iOS app ships native builds through TestFlight and everything else as OTA updates. An OTA update reaches only builds with the same fingerprint, so a user on an older native build stops getting updates until they install the new build in TestFlight.

## How it works

- `testflight.latestBuild` (`apps/api/src/api/cloud/testflight`) asks the App Store Connect API for the newest build whose external beta state is `IN_BETA_TESTING`. That is the newest build every tester in the external group "Beta" can install. The API caches the answer for 5 minutes and answers `{ buildNumber: null }` when it has no key or Apple fails.
- The key is the App Store Connect API key that EAS uses for submissions: `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_PRIVATE_KEY` in `apps/api/.env.production.enc`.
- The app (`apps/mobile/src/updates/use-testflight-build.ts`) asks on launch and on return to the foreground, at most every 10 minutes, and only on a TestFlight install (`getAppleStoreEnvironmentAsync() === 'sandbox'`). When its own `CFBundleVersion` is lower, the update card shows "Update in TestFlight", and Settings shows the same action under the installed build number.
- The action opens `itms-beta://beta.itunes.apple.com/v1/app/6830310759`, the app's page in TestFlight. If that fails it opens the public join link. The prompt never blocks the app.

## Clients

Only iOS. The web app and the Mac app update without TestFlight, and the TUI updates itself, so none of them has a native build to fall behind.
