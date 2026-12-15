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
  (built from source, because `/opt/homebrew` belongs to `dennis` and `atlas-sim` is not an admin).
  The job's `brew install cliclick` step is skipped when `cliclick` is already on PATH.
- **`atlas-sim` has no passwordless sudo**, so nothing is installed system-wide and no dedicated
  `gha-runner` user exists. The job therefore runs as the same user the simulators run as. It does
  not touch Simlock, its leases, its baselines or `~/atlas-builds`; it builds in its own checkout
  under `~/actions-runner/_work`. What it does share is the CPU: a packaging run next to seven
  leased simulators slows both. Keep the two apart when a rehearsal and a simulator check matter at
  the same time.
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
- The native browser tests need Accessibility (cliclick) and Screen Recording (`screencapture`)
  permission in the `atlas-sim` session. If they fail with dropped clicks or a wallpaper-only
  screenshot, grant both to the runner in System Settings on the Mac and re-run.
- **The console session must be unlocked.** A locked screen puts the login shield over every
  window, so no app window becomes visible or takes focus: the first GUI step fails with
  `the probe did not finish in time` and `Render frame was disposed before the request completed`,
  or with an empty `focusedContents`. Waking the display with `caffeinate -u` does not clear the
  lock. Keep the Mac unlocked while CI uses it: in System Settings, Lock Screen, set "Require
  password after screen saver begins or display is turned off" to Never, so a wake resumes the
  session instead of asking for the password nobody has over SSH.
