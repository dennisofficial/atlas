#!/usr/bin/env bash
set -euo pipefail

SIM_USER=atlas-sim
SIM_HOME=/Users/$SIM_USER
PASSWORD_FILE=/var/root/$SIM_USER.password
ADMIN_KEY='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKbXGah1ml2VAuw8Lhn6Zhq5BchrBl1LE8Lp/AZf5S33 atlas-mac-sim'
BREW=/opt/homebrew/bin/brew
TUNNEL_TOKEN=""
TODO=()

usage() {
  echo "usage: sudo bash bootstrap.sh --tunnel-token <token>"
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --tunnel-token) TUNNEL_TOKEN="${2:-}"; shift 2 ;;
    *) usage ;;
  esac
done

[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
[ -n "$TUNNEL_TOKEN" ] || usage
[ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ] || { echo "Run it with sudo from your own account."; exit 1; }

section() { printf '\n== %s\n' "$1"; }

report() {
  section "Machine"
  sysctl -n machdep.cpu.brand_string
  echo "RAM $(( $(sysctl -n hw.memsize) / 1073741824 )) GB, $(sysctl -n hw.ncpu) CPUs"
  df -h / | tail -1
  sw_vers
  section "Xcode"
  xcode-select -p 2>&1 || true
  ls -d /Applications/Xcode*.app 2>/dev/null || echo "No Xcode in /Applications"
  section "Login"
  fdesetup status || true
  defaults read /Library/Preferences/com.apple.loginwindow autoLoginUser 2>/dev/null || echo "No automatic login"
  who
  section "Services"
  ls /Library/LaunchDaemons /Library/LaunchAgents 2>/dev/null || true
  ps -axo rss=,comm= | sort -rn | head -12 | awk '{printf "%6d MB %s\n", $1/1024, $2}'
}

ensure_homebrew() {
  section "Homebrew"
  if [ ! -x "$BREW" ]; then
    sudo -u "$SUDO_USER" -H NONINTERACTIVE=1 /bin/bash -c \
      "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  fi
  sudo -u "$SUDO_USER" -H "$BREW" install node@24 cocoapods cloudflared
}

sim_password() {
  if [ ! -s "$PASSWORD_FILE" ]; then
    openssl rand -hex 11 > "$PASSWORD_FILE"
    chmod 600 "$PASSWORD_FILE"
    if id "$SIM_USER" >/dev/null 2>&1; then
      sysadminctl -resetPasswordFor "$SIM_USER" -newPassword "$(cat "$PASSWORD_FILE")"
    fi
  fi
  cat "$PASSWORD_FILE"
}

ensure_user() {
  section "User $SIM_USER"
  local password
  password="$(sim_password)"
  if ! id "$SIM_USER" >/dev/null 2>&1; then
    sysadminctl -addUser "$SIM_USER" -fullName "Atlas Simulators" -password "$password" -home "$SIM_HOME"
  fi
  dscl . -passwd "/Users/$SIM_USER" "$password"
  [ -d "$SIM_HOME" ] || createhomedir -c -u "$SIM_USER" >/dev/null
  [ -d "$SIM_HOME" ] || { echo "Home $SIM_HOME was not created"; exit 1; }
  install -d -m 700 -o "$SIM_USER" -g staff "$SIM_HOME/.ssh"
  local keys="$SIM_HOME/.ssh/authorized_keys"
  touch "$keys"
  grep -qxF "$ADMIN_KEY" "$keys" || echo "$ADMIN_KEY" >> "$keys"
  chown "$SIM_USER":staff "$keys"
  chmod 600 "$keys"
  if dseditgroup -o read com.apple.access_ssh >/dev/null 2>&1; then
    dseditgroup -o edit -a "$SIM_USER" -t user com.apple.access_ssh
  fi
  DevToolsSecurity -enable >/dev/null
  dseditgroup -o edit -a "$SIM_USER" -t user _developer
  echo "ok"
}

ensure_xcode() {
  section "Xcode setup"
  local xcode
  xcode="$(ls -d /Applications/Xcode*.app 2>/dev/null | sort | tail -1 || true)"
  if [ -z "$xcode" ]; then
    TODO+=("Install Xcode from the App Store, then run this script again.")
    return
  fi
  xcode-select -s "$xcode/Contents/Developer"
  xcodebuild -license accept
  xcodebuild -runFirstLaunch
  if ! xcrun simctl list runtimes | grep -q '^iOS'; then
    xcodebuild -downloadPlatform iOS
  fi
  xcodebuild -version
  xcrun simctl list runtimes | grep '^iOS'
}

ensure_autologin() {
  section "Automatic login"
  if fdesetup status | grep -q "On"; then
    TODO+=("FileVault is on, so $SIM_USER cannot log in by itself. Run 'sudo fdesetup disable', wait for it to finish, then run this script again.")
    return
  fi
  local current
  current="$(defaults read /Library/Preferences/com.apple.loginwindow autoLoginUser 2>/dev/null || true)"
  if [ "$current" != "$SIM_USER" ] || [ ! -f /etc/kcpassword ]; then
    sysadminctl -autologin set -userName "$SIM_USER" -password "$(sim_password)" || true
  fi
  if [ ! -f /etc/kcpassword ]; then
    write_kcpassword "$(sim_password)"
    defaults write /Library/Preferences/com.apple.loginwindow autoLoginUser "$SIM_USER"
  fi
  current="$(defaults read /Library/Preferences/com.apple.loginwindow autoLoginUser 2>/dev/null || true)"
  if [ "$current" != "$SIM_USER" ] || [ ! -f /etc/kcpassword ]; then
    TODO+=("Automatic login did not turn on. Set it in System Settings > Users & Groups > Automatically log in as $SIM_USER; the password is in $PASSWORD_FILE.")
    return
  fi
  if [ "$(stat -f %Su /dev/console)" != "$SIM_USER" ]; then
    TODO+=("Reboot once so $SIM_USER logs in: sudo reboot")
  fi
  echo "automatic login: $SIM_USER"
}

write_kcpassword() {
  KC_PASSWORD="$1" /usr/bin/perl -e '
    my @key = (0x7D, 0x89, 0x52, 0x23, 0xD2, 0xBC, 0xDD, 0xEA, 0xA3, 0xB9, 0x1F);
    my @bytes = unpack("C*", $ENV{KC_PASSWORD});
    push @bytes, 0 while @bytes % 12;
    print pack("C*", map { $bytes[$_] ^ $key[$_ % @key] } 0 .. $#bytes);
  ' > /etc/kcpassword
  chmod 600 /etc/kcpassword
}

ensure_ssh() {
  section "SSH"
  if ! nc -z -G 3 127.0.0.1 22 2>/dev/null; then
    launchctl enable system/com.openssh.sshd
    launchctl bootstrap system /System/Library/LaunchDaemons/ssh.plist 2>/dev/null || true
  fi
  if ! nc -z -G 3 127.0.0.1 22 2>/dev/null; then
    TODO+=("Turn on Remote Login: System Settings > General > Sharing > Remote Login.")
    return
  fi
  sshd -T 2>/dev/null | grep -iE '^(listenaddress|allowusers|allowgroups|passwordauthentication|authorizedkeysfile) ' || true
  tail -5 /Library/Logs/com.cloudflare.cloudflared.err.log 2>/dev/null || true
  echo "listening on 22"
}

ensure_tunnel() {
  section "Cloudflare Tunnel"
  local cloudflared=/opt/homebrew/bin/cloudflared
  local plist=/Library/LaunchDaemons/com.cloudflare.cloudflared.plist
  if [ -f "$plist" ] && ! grep -qF "$TUNNEL_TOKEN" "$plist"; then
    "$cloudflared" service uninstall
  fi
  if [ ! -f "$plist" ]; then
    "$cloudflared" service install "$TUNNEL_TOKEN"
  fi
  launchctl print system/com.cloudflare.cloudflared >/dev/null 2>&1 && echo "running"
}

report
ensure_homebrew
ensure_user
ensure_xcode
ensure_tunnel
ensure_ssh
ensure_autologin

section "Done"
if [ ${#TODO[@]} -eq 0 ]; then
  echo "Nothing left for you to do."
else
  printf -- '- %s\n' "${TODO[@]}"
fi
