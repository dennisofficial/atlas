#!/usr/bin/env bash
set -uo pipefail
HOSTNAME_TARGET="${HOSTNAME_TARGET:-atlas-mac-mini}"
GITHUB_USER="${GITHUB_USER:-dennisofficial}"
PUBKEY_SOURCE="${PUBKEY_SOURCE:-}"
AUTHKEY="${AUTHKEY:-}"
SKIP_TAILSCALE=0
SKIP_HARDENING=0
BREW_PREFIX=""
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/sbin:/sbin:/usr/bin:/bin:$PATH"
usage() {
  cat <<'EOF'
usage: sudo bash setup.sh [options]
  --hostname <name>      machine name, and the Tailscale name (default atlas-mac-mini)
  --github-user <user>   public keys from https://github.com/<user>.keys (default dennisofficial)
  --key <file-or-string> add this public key too
  --authkey <key>        Tailscale auth key, so tailscale up needs no browser
  --skip-tailscale       do everything except Tailscale
  --skip-hardening       do everything except the keys-only SSH config
  -h, --help             this text
EOF
}
while [ $# -gt 0 ]; do
  case "$1" in
    --hostname) HOSTNAME_TARGET="$2"; shift 2 ;;
    --github-user) GITHUB_USER="$2"; shift 2 ;;
    --key) PUBKEY_SOURCE="$2"; shift 2 ;;
    --authkey) AUTHKEY="$2"; shift 2 ;;
    --skip-tailscale) SKIP_TAILSCALE=1; shift ;;
    --skip-hardening) SKIP_HARDENING=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'unknown option: %s\n\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

say()  { printf '\n== %s\n' "$*"; }
ok()   { printf '   ok    %s\n' "$*"; }
warn() { printf '   WARN  %s\n' "$*"; }
bail() { printf '   FAIL  %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }
[ "$(uname -s)" = "Darwin" ] || bail "this script only runs on macOS"
if [ "$(id -u)" -ne 0 ]; then
  printf 'root is required; re-running under sudo\n'
  exec sudo bash "$0" "$@"
fi
ADMIN_USER="${SUDO_USER:-}"
if [ -z "$ADMIN_USER" ] || [ "$ADMIN_USER" = "root" ]; then
  ADMIN_USER="$(stat -f %Su /dev/console)"
fi
case "$ADMIN_USER" in
  ""|root|loginwindow) bail "cannot tell which user is the admin; run 'sudo bash setup.sh' from your own login" ;;
esac
ADMIN_HOME="$(dscl . -read "/Users/$ADMIN_USER" NFSHomeDirectory 2>/dev/null | awk '{print $2}')"
[ -n "$ADMIN_HOME" ] || bail "no home directory for user $ADMIN_USER"
asadmin() { sudo -u "$ADMIN_USER" -H "$@"; }
set_hostname() {
  if [ "$(scutil --get HostName 2>/dev/null || true)" = "$HOSTNAME_TARGET" ]; then
    ok "hostname is already $HOSTNAME_TARGET"
    return 0
  fi
  scutil --set HostName "$HOSTNAME_TARGET" || warn "could not set HostName"
  scutil --set LocalHostName "$HOSTNAME_TARGET" || true
  scutil --set ComputerName "$HOSTNAME_TARGET" || true
  ok "hostname set to $HOSTNAME_TARGET"
}
enable_ssh() {
  if systemsetup -getremotelogin 2>/dev/null | grep -qi 'Remote Login: On'; then
    ok "Remote Login (SSH) is already on"
    return 0
  fi
  if systemsetup -setremotelogin on 2>/dev/null; then
    ok "Remote Login (SSH) on, set with systemsetup"
    return 0
  fi
  warn "systemsetup cannot change Remote Login: since macOS 14 the calling terminal needs Full Disk Access."
  launchctl enable system/com.openssh.sshd 2>/dev/null || true
  launchctl bootstrap system /System/Library/LaunchDaemons/ssh.plist 2>/dev/null || true
  if launchctl print system/com.openssh.sshd >/dev/null 2>&1; then
    ok "Remote Login (SSH) on, set with launchctl"
    return 0
  fi
  warn "SSH is still off. By hand: System Settings > General > Sharing > Remote Login, allow $ADMIN_USER."
  return 1
}
enable_screensharing() {
  if launchctl print system/com.apple.screensharing >/dev/null 2>&1; then
    ok "Screen Sharing is already on"
    return 0
  fi
  launchctl enable system/com.apple.screensharing 2>/dev/null || true
  launchctl bootstrap system /System/Library/LaunchDaemons/com.apple.screensharing.plist 2>/dev/null || true
  if launchctl print system/com.apple.screensharing >/dev/null 2>&1; then
    ok "Screen Sharing on"
    return 0
  fi
  warn "Screen Sharing is still off. By hand: System Settings > General > Sharing > Screen Sharing."
  return 1
}
configure_power() {
  local kv key value
  for kv in sleep:0 disksleep:0 displaysleep:10 womp:1 autorestart:1 powernap:0; do
    key="${kv%%:*}"
    value="${kv##*:}"
    if pmset -a "$key" "$value" >/dev/null 2>&1; then
      ok "pmset $key $value"
    else
      warn "pmset rejects $key on this Mac; harmless, the firmware ignores it too"
    fi
  done
  if systemsetup -setrestartfreeze on >/dev/null 2>&1; then
    ok "restart after a freeze: on"
  else
    warn "setrestartfreeze failed; harmless on Apple Silicon"
  fi
  ok "never sleeps, disks stay up, display sleeps after 10 min, restarts after a power cut"
}
ensure_xcode_tools() {
  if xcode-select -p >/dev/null 2>&1; then
    ok "Xcode Command Line Tools present"
    return 0
  fi
  warn "Xcode Command Line Tools are missing; Homebrew and the future runner need them."
  xcode-select --install >/dev/null 2>&1 || true
  printf '   ACTION  accept the "Command Line Tools" dialog, then run this script again\n'
  exit 1
}
ensure_homebrew() {
  if [ -x /opt/homebrew/bin/brew ]; then
    BREW_PREFIX=/opt/homebrew
  elif [ -x /usr/local/bin/brew ]; then
    BREW_PREFIX=/usr/local
  else
    ensure_xcode_tools
    warn "installing Homebrew as $ADMIN_USER; this takes a few minutes"
    local tmp
    tmp="$(mktemp -d)"
    curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o "$tmp/install.sh" ||
      bail "could not download the Homebrew installer"
    asadmin env NONINTERACTIVE=1 CI=1 bash "$tmp/install.sh" || bail "Homebrew install failed"
    rm -rf "$tmp"
    [ -x /opt/homebrew/bin/brew ] || bail "Homebrew finished but /opt/homebrew/bin/brew is missing"
    BREW_PREFIX=/opt/homebrew
  fi
  ok "Homebrew at $BREW_PREFIX"
}
install_tailscale() {
  if have tailscale && have tailscaled; then
    ok "tailscale CLI installed ($(tailscale version 2>/dev/null | head -1))"
  else
    warn "installing the tailscale formula: the CLI daemon, not the GUI app"
    asadmin "$BREW_PREFIX/bin/brew" install tailscale || bail "brew install tailscale failed"
    ok "tailscale installed"
  fi
  if launchctl print system/homebrew.mxcl.tailscale >/dev/null 2>&1; then
    ok "tailscaled already runs as a system daemon"
    return 0
  fi
  if "$BREW_PREFIX/bin/brew" services start tailscale >/dev/null 2>&1; then
    ok "tailscaled started as a system daemon: it comes up at boot, before anyone logs in"
  else
    warn "could not start tailscaled; run: sudo $BREW_PREFIX/bin/brew services start tailscale"
    return 1
  fi
}
tailscale_up() {
  local ip
  ip="$(tailscale ip -4 2>/dev/null | head -1)"
  if [ -n "$ip" ]; then
    ok "Tailscale already signed in as $ip"
    return 0
  fi
  local args=(up --hostname "$HOSTNAME_TARGET" --ssh)
  [ -n "$AUTHKEY" ] && args+=(--authkey "$AUTHKEY")
  warn "signing in to Tailscale: open the https://login.tailscale.com/... link printed below"
  if tailscale "${args[@]}"; then
    ok "Tailscale up as $HOSTNAME_TARGET"
  else
    warn "tailscale up did not finish; later: sudo tailscale up --hostname $HOSTNAME_TARGET --ssh"
  fi
}
collect_keys() {
  local out="$1" tmp
  : >"$out"
  if [ -n "$PUBKEY_SOURCE" ]; then
    if [ -f "$PUBKEY_SOURCE" ]; then cat "$PUBKEY_SOURCE" >>"$out"; else printf '%s\n' "$PUBKEY_SOURCE" >>"$out"; fi
  fi
  [ -n "$GITHUB_USER" ] || return 0
  tmp="$(mktemp)"
  if curl -fsSL "https://github.com/${GITHUB_USER}.keys" -o "$tmp"; then
    cat "$tmp" >>"$out"
  else
    warn "could not fetch https://github.com/${GITHUB_USER}.keys"
  fi
  rm -f "$tmp"
}
harden_ssh() {
  local tmp key added=0 count conf=/etc/ssh/sshd_config.d/100-keys-only.conf
  tmp="$(mktemp)"
  collect_keys "$tmp"
  if ! grep -qE '^(ssh-|ecdsa-|sk-)' "$tmp"; then
    rm -f "$tmp"
    warn "no usable public key found, so SSH config was NOT changed: that would lock you out"
    warn "re-run with --key <your public key file> or --github-user <your github name>"
    return 0
  fi
  mkdir -p "$ADMIN_HOME/.ssh" && chmod 700 "$ADMIN_HOME/.ssh"
  touch "$ADMIN_HOME/.ssh/authorized_keys"
  while IFS= read -r key; do
    case "$key" in ssh-*|ecdsa-*|sk-*) ;; *) continue ;; esac
    grep -qxF "$key" "$ADMIN_HOME/.ssh/authorized_keys" && continue
    printf '%s\n' "$key" >>"$ADMIN_HOME/.ssh/authorized_keys"
    added=$((added + 1))
  done <"$tmp"
  rm -f "$tmp"
  chmod 600 "$ADMIN_HOME/.ssh/authorized_keys"
  chown -R "$ADMIN_USER":staff "$ADMIN_HOME/.ssh"
  count="$(grep -cE '^(ssh-|ecdsa-|sk-)' "$ADMIN_HOME/.ssh/authorized_keys" || true)"
  ok "$added key(s) added, $count in $ADMIN_HOME/.ssh/authorized_keys"
  mkdir -p /etc/ssh/sshd_config.d
  if grep -qE '^[[:space:]]*Include[[:space:]]+/etc/ssh/sshd_config\.d/' /etc/ssh/sshd_config; then
    ok "sshd_config already includes sshd_config.d"
  else
    cp -p /etc/ssh/sshd_config /etc/ssh/sshd_config.atlas-backup
    { printf 'Include /etc/ssh/sshd_config.d/*.conf\n'; cat /etc/ssh/sshd_config.atlas-backup; } >/etc/ssh/sshd_config.atlas-new
    mv /etc/ssh/sshd_config.atlas-new /etc/ssh/sshd_config
    chmod 644 /etc/ssh/sshd_config
    ok "added the sshd_config.d Include to sshd_config (backup: /etc/ssh/sshd_config.atlas-backup)"
  fi
  cat >"$conf" <<'EOF'
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
  chmod 600 "$conf"
  if ! sshd -t 2>/dev/null; then
    warn "sshd rejected the new config; removing it again so nothing breaks"
    rm -f "$conf"
    sshd -t 2>/dev/null || warn "sshd is unhappy for another reason; compare with /etc/ssh/sshd_config.atlas-backup"
    return 1
  fi
  ok "sshd config valid: keys only, no password, no keyboard-interactive"
  ok "it applies to new connections; open sessions stay up"
}
check_filevault() {
  local status
  status="$(fdesetup status 2>/dev/null || printf 'unknown')"
  case "$status" in
    *"FileVault is On"*)
      warn "FileVault is ON. After a power cut this Mac waits at the pre-boot unlock screen,"
      warn "has no network and cannot be reached until someone types the password at the desk."
      warn "Choice: 'sudo fdesetup disable' (needs a restart) for a box that must always come back,"
      warn "or keep FileVault and accept a site visit after a power cut. Nothing was changed here."
      ;;
    *) ok "FileVault is off: the Mac boots back to a login window with no one at the desk" ;;
  esac
}
configure_updates() {
  local plist=/Library/Preferences/com.apple.SoftwareUpdate
  defaults write "$plist" AutomaticCheckEnabled -bool true
  defaults write "$plist" AutomaticDownload -bool false
  defaults write "$plist" AutomaticallyInstallMacOSUpdates -bool false
  defaults write "$plist" CriticalUpdateInstall -bool true
  ok "updates: check on, download off, install off, security responses on, so it never reboots mid-job"
}
summary() {
  local ip dnsname
  ip="$(tailscale ip -4 2>/dev/null | head -1)"
  [ -n "$ip" ] || ip="not signed in yet"
  dnsname="$(tailscale status --json 2>/dev/null | tr ',' '\n' | grep -m1 '"DNSName"' | cut -d'"' -f4 | sed 's/\.$//')"
  [ -n "$dnsname" ] || dnsname="$HOSTNAME_TARGET"
  printf '\n== Summary\n'
  printf '   hostname      %s\n' "$(scutil --get ComputerName 2>/dev/null || printf '%s' "$HOSTNAME_TARGET")"
  printf '   admin user    %s\n' "$ADMIN_USER"
  printf '   tailscale IP  %s\n' "$ip"
  printf '   tailscale name %s\n' "$dnsname"
  printf '   ssh           ssh %s@%s\n' "$ADMIN_USER" "$ip"
  printf '   screen        vnc://%s\n' "$dnsname"
  printf '\n   tailscale ssh %s@%s   (works on any signed-in Tailscale device)\n' "$ADMIN_USER" "$HOSTNAME_TARGET"
  printf '   Screen Sharing from Finder: Go > Connect to Server, paste the vnc:// address.\n'
}
say "1/8 hostname"; set_hostname
say "2/8 Remote Login (SSH)"; enable_ssh || true
say "3/8 Screen Sharing"; enable_screensharing || true
say "4/8 power settings"; configure_power
if [ "$SKIP_TAILSCALE" -eq 0 ]; then
  say "5/8 Homebrew and Tailscale"; ensure_homebrew; install_tailscale || true; tailscale_up || true
else
  say "5/8 Tailscale skipped"
fi
say "6/8 SSH keys and keys-only authentication"
if [ "$SKIP_HARDENING" -eq 0 ]; then harden_ssh || true; else ok "skipped"; fi
say "7/8 FileVault"; check_filevault
say "8/8 automatic updates"; configure_updates
summary