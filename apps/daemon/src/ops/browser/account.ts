import { chmod, chown, mkdir, symlink } from 'node:fs/promises'
import { join } from 'node:path'

export type BrowserAccount = { uid: number; gid: number }

export const BROWSER_ACCOUNT: BrowserAccount = { uid: 48123, gid: 48123 }
export const BROWSER_DIR = '/atlas/.atlas/browser'

const PASSABLE = 0o711
const PRIVATE = 0o700
const EXCHANGE = 0o3770
const SYSTEM_PATH = '/usr/bin:/bin'
const KEPT_VARIABLES = ['LANG', 'LC_ALL', 'TZ']

export type BrowserLayout = {
  dir: string
  profile: string
  home: string
  files: string
  authFile: string
}

export const layoutOf = (dir: string): BrowserLayout => ({
  dir,
  profile: join(dir, 'profile'),
  home: join(dir, 'home'),
  files: join(dir, 'files'),
  authFile: join(dir, 'Xauthority'),
})

const directory = async (args: {
  path: string
  uid: number
  gid: number
  mode: number
}): Promise<void> => {
  await mkdir(args.path, { recursive: true })
  await chown(args.path, args.uid, args.gid)
  await chmod(args.path, args.mode)
}

const linkOnce = async (args: { target: string; path: string }): Promise<void> => {
  try {
    await symlink(args.target, args.path)
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
  }
}

export const prepareLayout = async (args: {
  layout: BrowserLayout
  account: BrowserAccount
}): Promise<void> => {
  const { layout, account } = args
  const owner = process.getuid?.() ?? account.uid
  const group = process.getgid?.() ?? account.gid
  if (owner !== 0 && owner !== account.uid) {
    throw new Error('the pod browser needs a root daemon, to run Chrome as a user of its own')
  }
  await directory({ path: layout.dir, uid: owner, gid: group, mode: PASSABLE })
  await directory({ path: layout.profile, ...account, mode: PRIVATE })
  await directory({ path: layout.home, ...account, mode: PRIVATE })
  await directory({ path: layout.files, uid: owner, gid: account.gid, mode: EXCHANGE })
  await linkOnce({ target: layout.files, path: join(layout.home, 'Downloads') })
}

export const browserEnvOf = (args: {
  env: Record<string, string | undefined>
  home: string
}): Record<string, string> => {
  const kept: Record<string, string> = { PATH: SYSTEM_PATH, HOME: args.home }
  for (const name of KEPT_VARIABLES) {
    const value = args.env[name]
    if (value !== undefined) kept[name] = value
  }
  return kept
}
