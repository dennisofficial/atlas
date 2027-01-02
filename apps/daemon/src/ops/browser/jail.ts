import type { BrowserAccount } from './account'

export type Confinement = (args: {
  cmd: readonly string[]
  dir: string
  account: BrowserAccount
}) => string[]

// A private mount namespace leaves Chrome a read-only root, its own temporary folders, none of
// /atlas but its own folder, and a /proc that shows only its own processes (hidepid is per mount
// since Linux 5.8: https://docs.kernel.org/filesystems/proc.html#mount-options). --no-new-privs
// stops sudo and every other setuid program; Chrome's user-namespace sandbox needs no privilege.
const SCRIPT = `
set -e
trap 'echo "cannot confine the pod browser" >&2' EXIT
umask 022
keep=$1
uid=$2
gid=$3
shift 3
mount --bind "$keep" /mnt
mount -o remount,bind,ro /
mount -t tmpfs -o mode=1777,nosuid,nodev tmpfs /tmp
mount -t tmpfs -o mode=1777,nosuid,nodev tmpfs /var/tmp
mount -t tmpfs -o mode=1777,nosuid,nodev,noexec tmpfs /dev/shm
if [ -d /atlas ]; then mount -t tmpfs -o mode=755,nosuid,nodev tmpfs /atlas; fi
mkdir -p "$keep"
mount --move /mnt "$keep"
mount -t proc -o hidepid=invisible,nosuid,nodev,noexec proc /proc
trap '' PIPE
exec setpriv --reuid "$uid" --regid "$gid" --clear-groups --no-new-privs --inh-caps=-all -- "$@"
`

export const confined: Confinement = ({ cmd, dir, account }) => {
  if (process.getuid?.() !== 0) {
    throw new Error('the pod browser needs a root daemon, to run Chrome as a user of its own')
  }
  return [
    'unshare',
    '--mount',
    '--propagation',
    'private',
    '/bin/sh',
    '-c',
    SCRIPT,
    'sh',
    dir,
    String(account.uid),
    String(account.gid),
    ...cmd,
  ]
}
