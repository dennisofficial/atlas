#!/usr/bin/env bash
set -euo pipefail

SHA="${1:-}"
DEVICE="${2:-iPhone 18 Pro Max}"
REPO_URL=https://github.com/dennisofficial/atlas.git
ROOT="$HOME/atlas-builds"
SRC="$ROOT/src"
DERIVED="$ROOT/derived"
APPS="$ROOT/apps"
LOCK="$ROOT/build.lock"
SCHEME=Atlas
BUNDLE_ID=io.byatlas.atlas
KEEP_BASELINES=20
USED="$ROOT/used"
RECIPE=3
SLIM_KEEPS=icloud,web,store

eval "$(grep '^export PATH' "$HOME/.zprofile")"
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
PREPARE_LEASE=""

release_prepare_lease() {
  [ -z "$PREPARE_LEASE" ] || simlock release "$PREPARE_LEASE" >/dev/null 2>&1 || true
}
trap release_prepare_lease EXIT

fail() { echo "error: $*" >&2; exit 1; }
log() { echo "[build] $*" >&2; }

[[ "$SHA" =~ ^[0-9a-f]{7,40}$ ]] || fail "usage: build-dev-client.sh <commit sha> [device model]"
mkdir -p "$ROOT" "$APPS"

take_lock() {
  exec 9>"$LOCK"
  log "waiting for the build lock"
  /usr/bin/perl -MFcntl=:flock -e 'open(my $fd, ">&=9") or die; flock($fd, LOCK_EX) or die'
}

checkout() {
  [ -d "$SRC/.git" ] || git clone -q --filter=blob:none --no-checkout "$REPO_URL" "$SRC"
  cd "$SRC"
  git fetch -q --prune origin '+refs/heads/*:refs/remotes/origin/*'
  git cat-file -e "$SHA^{commit}" 2>/dev/null || fail "$SHA is not on any branch of $REPO_URL; push it first"
  [ -n "$(git branch -r --contains "$SHA")" ] || fail "$SHA is not on any branch of $REPO_URL; push it first"
  git checkout -q --force --detach "$SHA"
  git clean -q -fd -- apps/mobile
  bun install --frozen-lockfile >/dev/null
}

fingerprint() {
  cd "$SRC/apps/mobile"
  bunx expo-updates fingerprint:generate --platform ios 2>/dev/null | bun -e 'console.log((await Bun.stdin.json()).hash)'
}

app_key() {
  local xcode
  xcode="$(xcodebuild -version | tail -1 | awk '{print $3}' | tr 'A-Z' 'a-z')"
  echo "atlas-${1:0:12}-r$RECIPE-$xcode"
}

baseline_name() {
  local device_slug
  device_slug="$(echo "$DEVICE" | tr 'A-Z' 'a-z' | tr -cs 'a-z0-9' '-' | sed 's/-$//')"
  echo "$1-$device_slug"
}

has_baseline() {
  simlock baseline list --json 2>/dev/null | bun -e "const j = await Bun.stdin.json(); const list = Array.isArray(j) ? j : (j.baselines ?? []); process.exit(list.some((b) => b.name === '$1') ? 0 : 1)"
}

build_app() {
  local out="$APPS/$1.app"
  [ ! -d "$out" ] || return 0
  cd "$SRC/apps/mobile"
  log "adding expo-dev-client for this build only"
  bunx expo install expo-dev-client >/dev/null
  log "prebuild"
  CI=1 bunx expo prebuild --platform ios --clean --no-install >/dev/null
  log "pod install"
  (cd ios && pod install >/dev/null)
  log "xcodebuild"
  xcodebuild -workspace "ios/$SCHEME.xcworkspace" -scheme "$SCHEME" -configuration Debug \
    -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath "$DERIVED" CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM= \
    PROVISIONING_PROFILE_SPECIFIER= SKIP_BUNDLING=1 build -quiet >&2
  rm -rf "$out"
  cp -R "$DERIVED/Build/Products/Debug-iphonesimulator/$SCHEME.app" "$out"
  cd "$SRC" && git checkout -q --force -- . && git clean -q -fd -- apps/mobile
}

save_baseline() {
  local name="$1" app="$2" grant lease udid
  log "leasing a $DEVICE to prepare $name"
  grant="$(simlock lease --platform ios --device "$DEVICE" --mode slim --except "$SLIM_KEEPS" --detach --ttl 20m | grep '"lease"' | tail -1)"
  lease="$(bun -e "console.log(JSON.parse(process.argv[1]).lease.id)" "$grant")"
  PREPARE_LEASE="$lease"
  udid="$(bun -e "console.log(JSON.parse(process.argv[1]).device.driverDeviceId)" "$grant")"
  simlock simctl install "$udid" "$app"
  simlock simctl launch "$udid" "$BUNDLE_ID" >/dev/null
  sleep 5
  simlock baseline save "$name" --lease "$lease" --note "dev client at $SHA" >/dev/null
  PREPARE_LEASE=""
}

mark_used() {
  mkdir -p "$USED"
  touch "$USED/$1"
}

prune_baselines() {
  simlock baseline list --json 2>/dev/null | USED="$USED" bun -e "
    const { statSync } = await import('node:fs')
    const usedAt = (name) => { try { return statSync(process.env.USED + '/' + name).mtimeMs } catch { return 0 } }
    const j = await Bun.stdin.json()
    const list = (Array.isArray(j) ? j : (j.baselines ?? [])).filter((b) => b.name.startsWith('atlas-') && b.name !== '$1')
    list.sort((a, b) => usedAt(b.name) - usedAt(a.name) || String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? '')))
    for (const b of list.slice($KEEP_BASELINES - 1)) console.log(b.name)
  " | while read -r old; do
    simlock baseline remove "$old" --yes >/dev/null 2>&1 && rm -f "$USED/$old" || true
  done
}

take_lock
checkout
FP="$(fingerprint)"
[[ "$FP" =~ ^[0-9a-f]{40}$ ]] || fail "could not compute the fingerprint"
KEY="$(app_key "$FP")"
NAME="$(baseline_name "$KEY")"
log "fingerprint $FP"
if ! has_baseline "$NAME"; then
  build_app "$KEY"
  save_baseline "$NAME" "$APPS/$KEY.app"
  prune_baselines "$NAME"
fi
mark_used "$NAME"
echo "$NAME"
