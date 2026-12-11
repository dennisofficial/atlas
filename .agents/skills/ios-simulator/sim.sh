#!/usr/bin/env bash
set -euo pipefail
shopt -s inherit_errexit

AGENT_DEVICE_VERSION=0.21.48
DAEMON_URL=https://sim.byatlas.dev/v1/agent-device
SSH_HOST=sim-ssh.byatlas.dev
SSH_KEY="$HOME/.ssh/atlas_mac_sim"
TOOLS="${XDG_CACHE_HOME:-$HOME/.cache}/atlas-ios-sim"
DEFAULT_DEVICE="iPhone 18 Pro Max"
KEEPALIVE_SECONDS=120
QUEUE_ATTEMPTS=5
REPO_ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"

export AGENT_DEVICE_DAEMON_AUTH_TOKEN="${AGENT_DEVICE_DAEMON_AUTH_TOKEN:-${SIM_AGENT_TOKEN:-}}"
default_session() {
  local pod thread=""
  pod="$(hostname | tr -cd 'a-zA-Z0-9-' | tail -c 24)"
  [ -z "${ATLAS_THREAD_DIR:-}" ] || thread="-$(basename "$ATLAS_THREAD_DIR" | tr -cd 'a-zA-Z0-9' | head -c 8)"
  echo "sim-$pod$thread"
}

export AGENT_DEVICE_SESSION="${AGENT_DEVICE_SESSION:-$(default_session)}"

fail() { echo "error: $*" >&2; exit 1; }
note() { echo "[sim] $*" >&2; }

usage() {
  cat >&2 <<'EOF'
usage: sim.sh <command>
  build [device]            make sure a dev-client simulator exists for this checkout; prints its baseline
  open <metro-url> [device] lease a simulator, launch the app and load JS from <metro-url>
  keepalive                 keep the lease alive while you work; run it as a service
  close                     release the simulator
  <agent-device command>    run agent-device against the leased simulator (snapshot, press, fill, ...)
EOF
  exit 2
}

ensure_cloudflared() {
  [ -x "$TOOLS/cloudflared" ] && return
  mkdir -p "$TOOLS"
  local arch=amd64
  [ "$(uname -m)" = aarch64 ] && arch=arm64
  curl -fsSL -o "$TOOLS/cloudflared" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$arch"
  chmod +x "$TOOLS/cloudflared"
}

mac() {
  [ -f "$SSH_KEY" ] || fail "$SSH_KEY is missing; it comes from the Atlas Cloud grant 'Mac sim host'"
  ensure_cloudflared
  ssh -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ServerAliveInterval=30 \
    -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$TOOLS/known_hosts" \
    -o ProxyCommand="$TOOLS/cloudflared access ssh --hostname %h" "atlas-sim@$SSH_HOST" "$@"
}

agent_device() {
  [ -n "$AGENT_DEVICE_DAEMON_AUTH_TOKEN" ] || fail "SIM_AGENT_TOKEN is not set; it comes from the Atlas Cloud grant 'Mac sim host'"
  bunx "agent-device@$AGENT_DEVICE_VERSION" "$@"
}

local_fingerprint() {
  cd "$REPO_ROOT/apps/mobile"
  bunx expo-updates fingerprint:generate --platform ios 2>/dev/null | bun -e 'console.log((await Bun.stdin.json()).hash)'
}

pushed_sha() {
  git -C "$REPO_ROOT" fetch -q origin 2>/dev/null || note "git fetch failed; using the refs this checkout already has"
  local head
  head="$(git -C "$REPO_ROOT" rev-parse HEAD)"
  if [ -n "$(git -C "$REPO_ROOT" branch -r --contains "$head")" ]; then
    echo "$head"
    return
  fi
  note "HEAD is not pushed; building native code from origin/main"
  git -C "$REPO_ROOT" rev-parse origin/main
}

trusted_build_script() {
  local path=infra/mac-mini/sim-host/build-dev-client.sh
  if git -C "$REPO_ROOT" cat-file -e "origin/main:$path" 2>/dev/null; then
    git -C "$REPO_ROOT" show "origin/main:$path"
    return
  fi
  cat "$REPO_ROOT/$path"
}

build() {
  local device="${1:-$DEFAULT_DEVICE}" sha fingerprint baseline
  sha="$(pushed_sha)"
  fingerprint="$(local_fingerprint)"
  note "native build for $sha on the Mac (a few seconds if cached, about 10 minutes if not)"
  baseline="$(trusted_build_script | mac "bash -s -- $(printf '%q %q' "$sha" "$device")" | tail -1)"
  [[ "$baseline" =~ ^atlas-[a-z0-9-]+$ ]] || fail "the Mac build failed; its log is above"
  [[ "$fingerprint" =~ ^[0-9a-f]{40}$ ]] || fail "could not compute the native fingerprint of this checkout"
  case "$baseline" in
    "atlas-${fingerprint:0:12}-"*) ;;
    *) note "warning: your checkout's native fingerprint ${fingerprint:0:12} differs from $baseline; push your native changes and run build again" ;;
  esac
  echo "$baseline"
}

dev_client_url() {
  local encoded
  encoded="$(bun -e 'console.log(encodeURIComponent(process.argv[1]))' "$1")"
  echo "atlas://expo-development-client/?url=$encoded"
}

lease_baseline() {
  local baseline="$1" attempt output
  for attempt in $(seq 1 "$QUEUE_ATTEMPTS"); do
    if output="$(agent_device open --platform ios --device-baseline "$baseline" 2>&1)"; then
      echo "$output"
      return
    fi
    case "$output" in
      *"error code: 524"*) note "the Mac is full; waited about 2 minutes in its queue ($attempt/$QUEUE_ATTEMPTS)" ;;
      *) echo "$output" >&2; fail "could not lease a simulator" ;;
    esac
  done
  fail "the Mac stayed full for about $((QUEUE_ATTEMPTS * 2)) minutes; try again later"
}

open_app() {
  local metro="${1:-}" device="${2:-$DEFAULT_DEVICE}" baseline
  [[ "$metro" =~ ^https:// ]] || fail "usage: sim.sh open <https metro url> [device]"
  curl -fsS "$metro/status" >/dev/null || fail "Metro does not answer at $metro/status; start the mobile-native service"
  baseline="$(build "$device")"
  agent_device connect proxy --daemon-base-url "$DAEMON_URL" >/dev/null
  note "leasing $baseline as session $AGENT_DEVICE_SESSION"
  lease_baseline "$baseline"
  trap 'note "open failed; releasing the simulator"; close_lease' ERR
  agent_device open "$(dev_client_url "$metro")"
  trap - ERR
  agent_device alert accept >/dev/null 2>&1 || true
  note "the app is loading its JS from $metro; a cold Metro takes 2 to 3 minutes"
}

keepalive() {
  while agent_device appstate >/dev/null 2>&1; do
    sleep "$KEEPALIVE_SECONDS"
  done
  note "lease $AGENT_DEVICE_SESSION is gone; keepalive stops"
}

close_lease() {
  agent_device close || true
  agent_device disconnect >/dev/null 2>&1 || true
}

[ $# -ge 1 ] || usage
command="$1"
shift
case "$command" in
  build) build "$@" ;;
  open) open_app "$@" ;;
  keepalive) keepalive ;;
  close) close_lease ;;
  -h|--help) usage ;;
  help) [ $# -gt 0 ] && agent_device help "$@" || usage ;;
  *) agent_device "$command" "$@" ;;
esac
