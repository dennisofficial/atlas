# Mac mini as a headless server

Two files: `setup.sh` (run on the Mac mini) and this README.

`setup.sh` turns a fresh Mac mini (Apple Silicon, recent macOS, you are the admin user) into a
machine you can reach from anywhere with SSH and Screen Sharing, that comes back by itself after a
reboot or a power cut, and that is one step away from hosting the Atlas macOS CI runner later. It
does **not** install a runner.

Everything in the script is idempotent, prints what it did, and is safe to run again.

## 1. At the desk, once

1. Copy the two files to the Mac mini, for example to `~/Desktop`.
2. Terminal, then:

   ```
   sudo bash ~/Desktop/setup.sh --hostname atlas-mac-mini
   ```

   The script asks for sudo itself, so `bash ~/Desktop/setup.sh` works too. Other options:
   `--github-user <name>` (default `dennisofficial`, keys from `https://github.com/<name>.keys`),
   `--key <file-or-public-key>`, `--authkey <tailscale-auth-key>`, `--skip-tailscale`,
   `--skip-hardening`. `--help` lists them.

3. Steps 5 asks you to open a `https://login.tailscale.com/...` link in a browser on any device that
   is already signed in to your tailnet. Approve the machine. The script then continues on its own.
   If you would rather not click, mint an auth key in the Tailscale admin console and pass
   `--authkey tskey-auth-...`.
4. Two steps can print a `System Settings` path instead of doing the job: **Remote Login** when the
   terminal app lacks Full Disk Access (macOS 14 and later no longer lets a script flip that switch),
   and **Screen Sharing** if launchd refuses. Turning both on by hand takes ten seconds:
   System Settings > General > Sharing.
5. Install Tailscale on the laptop and the phone (App Store or the standalone `.pkg` from
   `https://tailscale.com/download`), signed in to the same tailnet. That is all the laptop needs:
   no port forwarding, no router rules, no dynamic DNS.

## 2. Tailscale: which variant, and why

The script installs the **Homebrew `tailscale` formula** (the open-source `tailscaled` daemon) and
starts it as a **system LaunchDaemon** with `sudo brew services start tailscale`. That is the variant
that comes up at boot **before any user logs in**, which is exactly what a headless box needs after a
power cut: the machine is reachable over the tailnet with nobody at the desk.

Sources:
- `https://tailscale.com/docs/concepts/macos-variants` (former `tailscale.com/kb/1065/macos-variants`):
  three variants; the Standalone System Extension app is the recommended one for a normal desktop,
  but its comparison table says "run before login: **no**", and it cannot be a Tailscale SSH server.
  The `tailscaled` variant is "only recommended for unattended installs managed by experienced macOS
  system administrators" — this machine.
- `https://raw.githubusercontent.com/wiki/tailscale/tailscale/Tailscaled-on-macOS.md`: "`tailscaled`
  can run at system boot before any user has logged in (e.g. letting you VNC to your computer after a
  power outage)", plus the Homebrew route the script uses (`brew install tailscale`,
  `sudo brew services start tailscale`, `sudo tailscale up`).

Two consequences of this choice:
- `tailscaled` does not touch the Mac's own DNS settings, so the Mac resolves tailnet names only if
  you set `100.100.100.100` as its DNS server yourself. The laptop and phone are unaffected: their
  Tailscale app does MagicDNS.
- The script runs `tailscale up --hostname atlas-mac-mini --ssh`. `--ssh` is optional and unrelated to
  your own `sshd`: it lets `tailscale ssh <user>@atlas-mac-mini` work from any signed-in device, using
  your tailnet ACLs instead of `~/.ssh/authorized_keys`. Drop `--ssh` if you only want plain SSH.

The alternative, if you prefer Tailscale's most-tested client: install the Standalone `.pkg`, turn on
automatic login for your user, and accept that Tailscale only starts when that user logs in.

## 3. SSH hardening the script applies

Order matters, and the script follows it so it cannot lock you out:
1. Fetch public keys (`https://github.com/dennisofficial.keys`, or `--key`) and append the missing
   ones to `~/.ssh/authorized_keys` with `700` on the directory and `600` on the file.
2. Only if at least one usable key is now there, write
   `/etc/ssh/sshd_config.d/100-keys-only.conf` (`PubkeyAuthentication yes`, `PasswordAuthentication no`,
   `KbdInteractiveAuthentication no`, `PermitRootLogin prohibit-password`), adding the
   `Include /etc/ssh/sshd_config.d/*.conf` line to `/etc/ssh/sshd_config` if macOS lacks it.
3. Validate with `sshd -t`. If validating fails the file is deleted again.
4. No key found means no change at all, with a warning saying so.

Undo: `sudo rm /etc/ssh/sshd_config.d/100-keys-only.conf`. The untouched original config is at
`/etc/ssh/sshd_config.atlas-backup` if the `Include` line had to be added.

## 4. Test from the laptop, before the rack

Do all four while the Mac mini is still on the desk.
1. **SSH.** `ssh <you>@atlas-mac-mini` (or the `100.x.y.z` IP the script printed). Close it, connect
   again, and confirm it never asks for a password.
2. **Screen Sharing.** Finder > Go > Connect to Server > `vnc://atlas-mac-mini`. You should see the
   login window if nobody is logged in.
3. **Reboot test.** `sudo reboot`, then wait a minute and connect again without touching the machine.
   If SSH fails but Screen Sharing works, `tailscaled` did not start at boot: check
   `launchctl print system/homebrew.mxcl.tailscale`.
4. **Pull-the-plug test.** Unplug power, wait ten seconds, plug it back in. The machine must come
   back to the login window on its own (that is `autorestart 1`). This is the test that matters most,
   and the one FileVault breaks — see the next section.

## 5. FileVault: your call, nothing was changed

If `fdesetup status` says FileVault is on, then after a power cut the Mac stops at the pre-boot
unlock screen: no network, no Tailscale, no SSH, no Screen Sharing until someone types the disk
password at the desk. Nothing remote can fix that.
- Turn it off (`sudo fdesetup disable`, then a restart) if the machine must always come back by
  itself. The disk is then unencrypted; the machine lives in your office and then a rack room.
- Keep it on and accept a site visit after a power cut.
- Keeping it on also decides the runner question: a GitHub Actions runner on macOS needs its user
  logged in (see below), which needs automatic login, which FileVault blocks.

The script only reports which state you are in.

## 6. After the move into the rack room

- **Wired Ethernet.** Plug it in and confirm the Mac prefers it: System Settings > Network > the
  Ethernet service listed above Wi-Fi, "Service Order". Tailscale then rides the wired link, and the
  latency and packet loss of office Wi-Fi stop mattering.
- **DHCP reservation.** Give the Mac mini's MAC address a fixed lease on the router, so the LAN
  address never moves. Tailscale does not need it, but every other tool (screen sharing from the LAN,
  the router's own admin pages, a future backup target) is easier when the address is stable.
- **UPS if available.** A small UPS with USB signalling covers a short outage without a reboot at all.
  Without one, `autorestart 1` covers it.
- **Physical.** Keep it out of the rack's hot aisle, and keep 10 cm of air on all sides. Nothing else
  is needed: no keyboard, no display, no dongle.
- Re-run `sudo bash setup.sh` once after the move. It is idempotent and refreshes every check against
  the new network.

## 7. Later: the GitHub Actions runner (not installed)

Where the jobs are: both macOS jobs live in `.github/workflows/ci.yml`.
`mac-app-rehearsal` (`runs-on: macos-latest`) runs on every pull request whose change reaches `apps/mac`, and is unsigned:
it proves the web export, the payload, the host bundle and `electron-builder` packaging still work.
The `mac-reach` job decides that on `ubuntu-latest` first, so a pull request the app does not see never waits for a macOS runner.
`mac-release` runs only for a release the `release` job cut, and signs and notarizes.
`.github/workflows/release.yml` has no macOS job at all, only `ubuntu-latest`.

What such a runner needs on this machine on top of the setup above:
- A **dedicated non-admin user** that runs the runner. Register it with:
  `./config.sh --url https://github.com/dennisofficial/atlas --token <registration token> --labels self-hosted,macOS,ARM64`
  and install the service with `./svc.sh install <that user>` and `./svc.sh start`.
- **The runner user logged in.** GitHub's macOS runner service is a LaunchAgent in the user session,
  so that account needs automatic login (System Settings > Users & Groups > Automatically log in as),
  and the screen must not lock it out. Automatic login and FileVault cannot both be on.
- **Xcode Command Line Tools.** The jobs use `iconutil` (`ci.yml:332`) and `codesign`, and the release
  job notarizes through `xcrun notarytool`. Full Xcode is not needed, only the Command Line Tools
  (`xcode-select --install`); keep them current with the macOS release the runner image would have
  used.
- **Bun 1.4.2**, the version in the root `package.json` (`package.json:5`); the jobs install it with
  `oven-sh/setup-bun@v2.2.0` (`ci.yml:302`, `ci.yml:503`). Install with `brew install oven-sh/bun/bun`
  or the official installer, and pin the version.
- **Node 22.13**, the version in `.nvmrc`; the jobs call `node` directly
  (`ci.yml:325` and `ci.yml:547` fetch the Electron binary). On a hosted runner Node is
  preinstalled; here it must be installed.
- **The Electron binary**, `node apps/mac/node_modules/electron/install.js`, and `electron-builder`
  26.18.0 from `apps/mac/package.json:29`. Both come from `bun install`, so no extra setup, but the
  first run per release downloads ~100 MB.
- **The signing secrets, for `mac-release` only**: `MAC_CERT_P12_BASE64` and `MAC_CERT_PASSWORD`
  imported into a temporary keychain (`ci.yml:515`), the App Store Connect API key
  `APPLE_API_KEY_P8_BASE64` / `APPLE_API_KEY_ID` / `APPLE_API_ISSUER` (`ci.yml:534`), the identity
  `Dennis Lysenko (9H7HK25CVR)` and `MAC_PROVISIONING_PROFILE_B64` (`ci.yml:555`). A self-hosted runner
  reads those from the repository secrets like any runner, so no extra work — but it does mean a
  notarized release is built on this machine, and a notarization failure is now your machine's
  problem, not GitHub's.
- **Attach the runner only after the repository is private.** On a public repository anybody's fork
  pull request can run code on your machine. Today `dennisofficial/atlas` is public.

Labels to register: `self-hosted, macOS, ARM64` (add `atlas-mac-mini` if you ever add a second Mac, so
`runs-on` can name it).
