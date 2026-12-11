#!/usr/bin/env bash
set -euo pipefail

SIMLOCK_VERSION=0.11.0
AGENT_DEVICE_VERSION=0.21.48
SIM_USER=atlas-sim
PORT=4701
RESERVED_GB=8
GB_PER_SIMULATOR=4
IDLE_AFTER_MS=2700000
PREFIX="$HOME/.local"
NODE_BIN=/opt/homebrew/opt/node@24/bin
PATH_LINE="export PATH=\"$PREFIX/bin:$HOME/.bun/bin:$NODE_BIN:/opt/homebrew/bin:\$PATH\""

[ "$(id -un)" = "$SIM_USER" ] || { echo "Run it as $SIM_USER."; exit 1; }
eval "$PATH_LINE"

section() { printf '\n== %s\n' "$1"; }

ensure_shell_path() {
  local profile
  for profile in "$HOME/.zprofile" "$HOME/.bash_profile"; do
    touch "$profile"
    grep -qxF "$PATH_LINE" "$profile" || echo "$PATH_LINE" >> "$profile"
  done
}

ensure_bun() {
  section "Bun"
  local version
  version="$(curl -fsSL https://raw.githubusercontent.com/dennisofficial/atlas/main/package.json | sed -n 's/.*"packageManager": "bun@\([^"]*\)".*/\1/p')"
  if [ "$(bun --version 2>/dev/null || true)" != "$version" ]; then
    curl -fsSL https://bun.sh/install | bash -s "bun-v$version" >/dev/null
  fi
  bun --version
}

ensure_packages() {
  section "Simlock and agent-device"
  npm config set prefix "$PREFIX"
  local installed
  installed="$(npm ls -g --depth=0 2>/dev/null || true)"
  if ! grep -q "simlock@$SIMLOCK_VERSION" <<<"$installed" || ! grep -q "agent-device@$AGENT_DEVICE_VERSION" <<<"$installed"; then
    npm install -g "simlock@$SIMLOCK_VERSION" "agent-device@$AGENT_DEVICE_VERSION"
  fi
  simlock --version
  agent-device --version
}

capacity() {
  local ram_gb count cpu_cap
  ram_gb=$(( $(sysctl -n hw.memsize) / 1073741824 ))
  count=$(( (ram_gb - RESERVED_GB) / GB_PER_SIMULATOR ))
  cpu_cap=$(( $(sysctl -n hw.ncpu) / 2 ))
  [ "$count" -le "$cpu_cap" ] || count="$cpu_cap"
  [ "$count" -ge 1 ] || count=1
  echo "$count"
}

configure_simlock() {
  section "Simlock config"
  local count
  count="$(capacity)"
  simlock config set http.enabled true
  simlock config set http.host 127.0.0.1
  simlock config set http.port "$PORT"
  simlock config set capacity.strategy fixed
  simlock config set capacity.config "{\"maxRunning\":$count,\"ios\":{\"maxRunning\":$count,\"maxDevices\":$count}}"
  simlock config set capabilities.agent-device.enabled true
  simlock config set capabilities.agent-device.command "$PREFIX/bin/agent-device"
  simlock config set lease.idleAfterMs "$IDLE_AFTER_MS"
  echo "capacity: $count simulators"
}

start_simlock() {
  section "Simlock service"
  simlock daemon install
  simlock daemon status
  curl -fsS "http://127.0.0.1:$PORT/v1/healthz"
  echo
  simlock doctor || true
}

ensure_posthog_cli_stub() {
  section "posthog-cli stub"
  mkdir -p "$HOME/.posthog"
  printf '#!/bin/sh\necho "posthog-cli 99.0.0"\n' > "$HOME/.posthog/posthog-cli"
  chmod +x "$HOME/.posthog/posthog-cli"
  echo "dev builds skip bundling, so source maps are never uploaded"
}

ensure_shell_path
ensure_bun
ensure_posthog_cli_stub
ensure_packages
configure_simlock
start_simlock
