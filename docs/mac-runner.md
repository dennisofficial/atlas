# The Mac mini CI runner

Dennis's Mac mini runs `mac-app-rehearsal` from `ci.yml`, the unsigned rehearsal of the Mac app.
Hosted `macos-latest` runners were often never acquired at all ("job was not acquired by Runner of
type hosted") and once timed out in `hashFiles`, which blocked the required `ci` check. The Mac is
already on all day for the iOS simulators, so it runs that one job.

## What it is

- **Runner**: `actions/runner` for osx-arm64, in `~/actions-runner` of the user `atlas-sim`, name
  `atlas-mac-mini`, labels `self-hosted,macOS,ARM64,atlas-mac`.
- **Service**: the LaunchAgent `actions.runner.dennisofficial-atlas.atlas-mac-mini`, installed by
  `./svc.sh install atlas-sim`. The Mac logs in as `atlas-sim` automatically, so the agent starts
  at boot inside the GUI session the native browser tests need. `~/actions-runner/.env` puts
  `/opt/homebrew/bin` (node, brew) and `/Users/atlas-sim/.local/bin` (cliclick) on the job's PATH:
  a launchd agent otherwise gets only `/usr/bin:/bin:/usr/sbin:/sbin`.
- **Toolchain** the job uses, all present on the host: Xcode 27.2 with `xcodebuild` and `iconutil`,
  Homebrew's node 24, Bun via `oven-sh/setup-bun`, and `cliclick` at `~/.local/bin/cliclick`
  (built from source, because `/opt/homebrew` belongs to `dennis`).
  The job's `brew install cliclick` step is skipped when `cliclick` is already on PATH.
- **`atlas-sim` is an admin with passwordless sudo** (`/etc/sudoers.d/atlas-sim`), so an agent
  fixes the host over SSH. The Mac is a dedicated rack machine, and the job runs as the same user
  the simulators run as. It does not touch Simlock, its leases, its baselines or `~/atlas-builds`;
  it builds in its own checkout under `~/actions-runner/_work`. What it does share is the CPU: a
  packaging run next to seven leased simulators slows both.
- **Not ephemeral.** Between runs the workspace is reused, so `actions/checkout` cleans it
  (`git clean -ffdx` and `reset --hard` by default), and the job ends by removing its own temp
  evidence. Ephemeral re-registration would need a long-lived admin token on the Mac, which is a
  worse secret to keep there than a workspace-cleanliness rule.

## Which runs use it

`mac-app-rehearsal` picks its runner per run:

```yaml
runs-on: ${{ (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository) && vars.MAC_RUNNER || 'macos-latest' }}
```

- The repository variable `MAC_RUNNER` holds one label, `atlas-mac`. An empty variable is falsy, so
  the job returns to `macos-latest`. That is the manual fallback while the Mac is offline.
- A pull request from a fork always runs on `macos-latest`. A self-hosted runner would execute a
  stranger's code on the Mac, so the guard matters more than the label. Outside contributors also
  need approval before their workflows run at all (fork pull request approval is set to all
  external contributors).
- The job still works on both: nothing in it names the Mac.

## Operate it

- Status: `gh api repos/dennisofficial/atlas/actions/runners`.
- Service: `cd ~/actions-runner && ./svc.sh status | stop | start`.
- Logs: `~/actions-runner/_diag/Runner_*.log` and `~/Library/Logs/actions.runner.*`.
- Upgrade: download the newer `actions-runner-osx-arm64-<version>.tar.gz` over `~/actions-runner`,
  stop the service, `./config.sh remove --token <token>`, configure again with the same name and
  labels, start the service.
- Pause it: `gh variable set MAC_RUNNER -R dennisofficial/atlas --body ''`, and put `atlas-mac`
  back to resume.
- Nobody may use the Mac's screen while the job runs: the native browser tests drive the real
  pointer and keyboard, so a Screen Sharing click fails them.

## One-time host setup

The GUI steps need an unlocked `atlas-sim` session with these grants. Each was set once on
2026-12-16; a rebuilt host needs them again.
- **No screen lock.** The Mac has no monitor, so macOS treats the display as off and locks the
  session at login. A locked session fails the first GUI step with
  `the probe did not finish in time` and an empty `focusedContents`. Fix, run inside the GUI
  session: `sudo launchctl asuser 502 sudo -u atlas-sim sysadminctl -screenLock off -password <pw>`
  (plain `sudo -u` fails with `MKBDeviceSetGracePeriod error -17`), plus `sudo pmset -a
  displaysleep 0`, then unlock once over Screen Sharing or restart. The password is in
  `/var/root/atlas-sim.password`.
- **Accessibility and Screen Recording** for `~/actions-runner/bin/Runner.Listener` and
  `Runner.Worker` (System Settings, Privacy & Security). Restart the service after a grant:
  `launchctl kickstart -k gui/502/actions.runner.dennisofficial-atlas.atlas-mac-mini`.
- **The monthly screen capture prompt.** macOS asks again whether `bash` may capture the screen
  directly, and the prompt covers the composition test's sample point. Click Allow once, then push
  the approval date out from a Terminal with Full Disk Access:
  `defaults write "$HOME/Library/Group Containers/group.com.apple.replayd/ScreenCaptureApprovals" /bin/bash -date "3024-01-01 00:00:00 +0000"`.
