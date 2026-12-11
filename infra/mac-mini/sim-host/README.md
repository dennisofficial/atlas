# iOS simulator host on the Mac mini

The Mac mini runs iOS simulators for Atlas agents, so a native check of `apps/mobile` costs nothing and
needs no EAS cloud simulator or build. Agents use it through the `ios-simulator` skill
(`.agents/skills/ios-simulator/SKILL.md`). This file is for whoever maintains the Mac.

## How it fits

- **Simlock** (`simlock` on npm, Callstack) owns the simulators. It creates one per lease, queues a
  request while the Mac is full, and deletes the simulator when the lease is released, idle or
  expired. It runs as the LaunchAgent `com.callstack.simlock.worker` of the user `atlas-sim` and
  listens on `127.0.0.1:4701`.
- **agent-device** (Callstack) drives a leased simulator. Simlock starts its daemon itself. Agents
  run the same version in their pods and reach Simlock at `https://sim.byatlas.dev/v1/agent-device`
  with a Simlock agent token.
- **Cloudflare Tunnel** `mac-sim-host` connects out from the Mac. It publishes `sim.byatlas.dev`
  (Simlock) and `sim-ssh.byatlas.dev` (SSH as `atlas-sim`, key only). Nothing listens on a public
  port. Its name must not start with `atlas-`: the preview orphan sweep
  (`packages/previews/src/preview-sweep.ts`) deletes every such tunnel without a preview. Both
  hostnames have a Workers route without a script, so the preview worker on `*.byatlas.dev` leaves
  them alone.
- **Builds** run on the Mac, one at a time (`build-dev-client.sh`). `sim.sh` sends the copy of that
  script on `origin/main`, never the one in the agent's working tree, so a fork's checkout cannot
  change it. A build checks out a commit that
  is on a branch of `dennisofficial/atlas`, never a fork's commit. It adds `expo-dev-client` for the
  build only, so the production fingerprint stays the same. It builds a Debug simulator app, signed
  ad hoc so keychain entitlements work. It installs the app on a fresh simulator and saves that as a
  Simlock baseline named `atlas-<fingerprint>-r<recipe>-<xcode build>-<device>`. Agents lease a copy
  of the baseline, and the app loads its JS from Metro in the agent's own pod. The 20 most recently
  used baselines stay; `~/atlas-builds/used/<name>` records each one's last use.
- **Slim simulators.** Baselines are leased in Simlock's slim mode, with the `icloud`, `web` and
  `store` services kept (keychain, Safari sign-in sheets, push). In full mode the iOS 27.2 wallpaper
  extensions (`*PosterExtension`) burn about one core each, so two full simulators pegged all 14
  cores. Slim boots in about 4 s and idles near zero.

## Capacity (load test, 2026-12-11)

Seven slim simulators on the M4 Pro (14 cores, 48 GB), each with the app loaded from Metro:

| State                             | CPU    | Free RAM | `snapshot -i` in all 7 at once |
| --------------------------------- | ------ | -------- | ------------------------------ |
| All 7 loading JS                  | 72-98% | 43 GB    | 2.5-3.5 s                      |
| Settled                           | 51%    | 44 GB    | 1.0-1.3 s                      |
| Settled, cold Xcode build running | 100%   | 44 GB    | 1.4-2.1 s                      |

Leasing took 9-37 s each, and a cold build took 3 min 22 s next to them. RAM is not the limit; CPU
is. Raise `capacity.config` only after the same test with more simulators.

## Credentials

In the Atlas Cloud grant "Mac sim host" (personal scope):
- `SIM_AGENT_TOKEN`: the Simlock agent token (`simlock token list` shows it as `atlas-agents`).
- `~/.ssh/atlas_mac_sim`: the SSH key that `bootstrap.sh` authorizes for `atlas-sim`.

## Set up a Mac

1. As an admin, with the tunnel token from the Cloudflare dashboard (Zero Trust > Networks >
   Tunnels > `mac-sim-host`):

   ```
   sudo bash bootstrap.sh --tunnel-token <token>
   ```

   It reports the machine, installs Homebrew tools, creates `atlas-sim`, sets up Xcode and the iOS
   runtime, installs the tunnel, turns on Remote Login and automatic login as `atlas-sim`. It
   prints what is left, usually a reboot. Xcode itself comes from
   `xcodes install --latest --select --experimental-unxip`. FileVault must be off, or the Mac stops
   at the disk unlock after a reboot.
2. From a pod with the grant, as `atlas-sim`:

   ```
   ssh atlas-mac-sim 'bash -s' < infra/mac-mini/sim-host/setup.sh
   ```

   It installs Bun, Simlock and agent-device at pinned versions, sets the capacity from RAM and
   CPUs, and starts Simlock. Then make a token with
   `simlock token create --role agent --label atlas-agents` and store it as `SIM_AGENT_TOKEN`.

`ssh atlas-mac-sim` needs a host entry that uses `cloudflared access ssh --hostname %h` as its
ProxyCommand; `sim.sh` in the skill shows the options.

## Upgrade

Change the version in `setup.sh` and run it again. Upgrade agent-device only to a version the
Simlock release supports, and change `AGENT_DEVICE_VERSION` in `sim.sh` in the same pull request.
agent-device 0.22 does not work with Simlock 0.11.

## Look at it

- `simlock status`, `simlock list`, `simlock baseline list`, `simlock doctor`
- Log: `~/.simlock/daemon.log`. Console: `http://127.0.0.1:4701/` on the Mac.
- Builds: `~/atlas-builds` (checkout, derived data, built apps).
