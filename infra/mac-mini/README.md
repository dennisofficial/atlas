# Atlas macOS runner on the Mac mini

The Mac mini is Dennis's own machine. Its base setup (Tailscale, SSH, Screen Sharing, power, FileVault)
lives outside this repository, at `https://mjagca2ta72b.byatlas.site`. This file covers only what the
Atlas runner adds on top. Nothing here is installed yet.

## The jobs

Both macOS jobs live in `.github/workflows/ci.yml`.
- `mac-app-rehearsal` (`runs-on: macos-latest`) runs on every pull request whose change reaches
  `apps/mac`, and is unsigned. It proves the web export, the payload, the host bundle and
  `electron-builder` packaging still work. The `mac-reach` job decides that on `ubuntu-latest` first,
  so a pull request the app does not see never waits for a macOS runner.
- `mac-release` runs only for a release the `release` job cut, and signs and notarizes.

`.github/workflows/release.yml` has no macOS job, only `ubuntu-latest`.

## What the runner needs

- **Its own non-admin user**, for example `atlas-runner`. Dennis's account stays his. Register with
  `./config.sh --url https://github.com/<owner>/atlas --token <registration token> --labels self-hosted,macOS,ARM64`,
  then `./svc.sh install atlas-runner` and `./svc.sh start`.
- **That user logged in.** GitHub's macOS runner service is a LaunchAgent in the user session, so the
  runner user needs automatic login (System Settings > Users & Groups > Automatically log in as).
  Automatic login and FileVault cannot both be on.
- **Xcode Command Line Tools.** The jobs run `iconutil`, and the release job signs and notarizes
  through `electron-builder`, which calls Apple's tools. Full Xcode is not needed.
- **Bun**, the version in the root `package.json` `packageManager` field. The jobs install it with
  `oven-sh/setup-bun`; on this machine, pin the same version.
- **Node**, the version in `.nvmrc`. The jobs call `node` directly to fetch the Electron binary.
- **The Electron binary and `electron-builder`** come from `bun install`. The first run per release
  downloads about 100 MB.
- **Signing secrets, `mac-release` only.** The job reads `MAC_CERT_P12_BASE64`, `MAC_CERT_PASSWORD`,
  `APPLE_API_KEY_P8_BASE64`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` and `MAC_PROVISIONING_PROFILE_B64`
  from the repository secrets like any runner. A notarization failure is then this machine's problem,
  not GitHub's.

## When

Attach the runner only after the repository is private (`docs/comp-ai-infra-migration.md`). On a
public repository, any fork pull request can run code on the machine.

Labels: `self-hosted, macOS, ARM64`. Add the machine's hostname as a label if a second Mac ever joins,
so `runs-on` can name it.
