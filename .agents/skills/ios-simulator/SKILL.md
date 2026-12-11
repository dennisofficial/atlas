---
name: ios-simulator
description: "Run the Atlas iOS app (apps/mobile) on a real iOS simulator and drive it with agent-device: screenshots, taps, typing, sign-in, recordings. The simulators run on Dennis's Mac mini, free, one per session, with JS from Metro in your own pod. Use for any native check of apps/mobile that the Expo web bundle cannot show. Never use EAS cloud simulators or EAS builds instead."
---

# iOS simulator checks

Dennis's Mac mini hosts the simulators. Simlock on the Mac gives each session its own simulator,
cleans it up when it is released or idle, and queues a request while the Mac is full (7 at once).
`agent-device` drives it from your pod. Your pod needs no Mac tools.

Access comes from the Atlas Cloud grant "Mac sim host": the secret `SIM_AGENT_TOKEN` and the SSH
key `~/.ssh/atlas_mac_sim`. If either is missing, stop and ask the operator to give this project
that grant.

`sim.sh` sits next to this file. Run it from the repository.

## Steps

1. Start Metro for the native app: `service` start `mobile-native`. Take its public URL.
2. Lease a simulator, install the app and load your JS:
   ```
   .agents/skills/ios-simulator/sim.sh open <mobile-native public URL>
   ```
   It builds the native app on the Mac first when your commit's native fingerprint has no build
   yet (about 10 minutes, one build at a time on the Mac). A JS-only change needs no build. A
   native change must be pushed first: the Mac builds only commits on a branch of
   dennisofficial/atlas.
3. The app shows the developer menu once. Press its Close button, or Continue on the first
   launch, before anything else. A cold Metro takes 2 to 3 minutes for the first JS load: the
   screen shows "Bundling N%", then "Downloading". Watch it with `sim.sh screenshot` until the
   sign-in screen shows. A snapshot during the load can show the dev launcher or only a few
   nodes. Later reloads take seconds.
4. Keep the lease while you read code or wait: a lease ends after 5 minutes without a command.
   Start `.agents/skills/ios-simulator/sim.sh keepalive` as an ad-hoc service. It stops by
   itself when the lease ends.
5. Drive the app. Every other `sim.sh` argument goes to agent-device:
   ```
   .agents/skills/ios-simulator/sim.sh snapshot -i --raw
   .agents/skills/ios-simulator/sim.sh press @e12 --settle
   .agents/skills/ios-simulator/sim.sh screenshot ./scratch/home.png
   ```
   Run `sim.sh help workflow` for the full agent-device guide.
6. Release it: `.agents/skills/ios-simulator/sim.sh close`. Stop the keepalive service.

## Rules

- **agent-device 0.21.48 only.** `sim.sh` pins it. 0.22 cannot download screenshots through
  Simlock 0.11 (401 `LEASE_OUTPUT_MISMATCH`). Upgrade the Mac and `sim.sh` together.
- **One device per session name.** `sim.sh` names the session after the pod and the Atlas thread,
  so each sub-agent gets its own simulator. To hold two simulators in one thread, set
  `AGENT_DEVICE_SESSION` to another name for every command.
- **Fast refresh works**: Metro watches your files, so save and the app reloads.
- **Taps**: use `rect` frames from `snapshot -i --raw`. `gesture pan` scrolls; `scroll` does not.
  SwiftUI Menu items need rect taps.
- **Refs expire** after any action. Run `snapshot -i` right before each `press` or `fill` that
  uses a ref; a ref from two commands ago fails with "expired ref frame".
- **Sign in** with the App Review account: `settings reset-keychain clear`, fill
  review@byatlas.io into the Email field, Continue on any typing tutorial, then
  `printf %s "$APP_REVIEW_PASSWORD" | sim.sh fill @<ref> --text-stdin`, press Sign in, and press
  Not Now on the Save Password sheet. That account has no model account, so turns fail with
  CredentialsUnavailableError.
- **Slim simulators.** Wallpapers, widgets, Siri, Spotlight, Photos, Health and similar system
  services are off, so 7 simulators fit on the Mac. iCloud, keychain, Safari sign-in sheets and
  push stay on. The app itself runs unchanged. A check that needs a disabled system service needs
  a full-mode baseline: ask the operator.
- **iPhone Duo**: `sim.sh open <url> "iPhone Duo"`. Unfolding killed agent-device control on EAS
  (2026-11-28); set up the screen before you unfold, or test folded.
- **Full Mac**: `open` waits in Simlock's queue. Cloudflare cuts each wait at about 2 minutes
  (a 524), Simlock then drops the request, and `sim.sh open` asks again, up to 5 times. It prints
  each wait.
- **The Mac itself**: setup and maintenance live in `infra/mac-mini/sim-host/README.md`.
