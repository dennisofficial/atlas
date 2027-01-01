import { afterEach, beforeEach } from 'bun:test'
import { lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { PodBrowser, type PodBrowserOptions } from '../pod-browser'
import { writeFakeBinaries } from './fake-binaries'

const STARTS = ['chrome.starts', 'xvfb.starts'] as const

export type RigBrowser = Partial<
  Pick<PodBrowserOptions, 'env' | 'pickPort' | 'confine' | 'account'>
> & {
  chrome?: 'exit' | 'silent' | 'flood' | 'no-sandbox'
  xvfb?: 'exit'
}

export const currentAccount = (): { uid: number; gid: number } => ({
  uid: process.getuid?.() ?? 0,
  gid: process.getgid?.() ?? 0,
})

export const isRunning = async (pid: number): Promise<boolean> => {
  try {
    return (await readFile(`/proc/${pid}/cmdline`, 'utf8')) !== ''
  } catch {
    return false
  }
}

export const exists = async (path: string): Promise<boolean> => {
  try {
    await lstat(path)
    return true
  } catch {
    return false
  }
}

export const appeared = async (read: () => Promise<boolean>): Promise<void> => {
  const deadline = Date.now() + 10_000
  while (!(await read())) {
    if (Date.now() > deadline) throw new Error('what the spec waited for did not appear')
    await Bun.sleep(10)
  }
}

export const browserRig = () => {
  let root = ''

  const linesOf = async (name: string): Promise<string[]> => {
    try {
      return (await readFile(join(root, name), 'utf8')).split('\n').filter((line) => line !== '')
    } catch {
      return []
    }
  }

  const pidsOf = async (name: (typeof STARTS)[number]): Promise<number[]> =>
    (await linesOf(name)).map(Number)

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'atlas-pod-browser-'))
    await writeFakeBinaries(root)
  })

  afterEach(async () => {
    for (const name of STARTS) {
      for (const pid of await pidsOf(name)) {
        if (await isRunning(pid)) process.kill(pid, 'SIGKILL')
      }
    }
    await rm(root, { recursive: true, force: true })
  })

  const browser = async (options: RigBrowser = {}): Promise<PodBrowser> => {
    await writeFile(join(root, 'chrome.mode'), options.chrome ?? '')
    await writeFile(join(root, 'xvfb.mode'), options.xvfb ?? '')
    return new PodBrowser({
      dir: join(root, 'browser'),
      env: options.env ?? {},
      chromium: () => Promise.resolve(join(root, 'chrome')),
      xvfb: join(root, 'Xvfb'),
      account: options.account ?? currentAccount(),
      confine: options.confine ?? (({ cmd }) => [...cmd]),
      ...(options.pickPort === undefined ? {} : { pickPort: options.pickPort }),
      startTimeoutMs: 3_000,
      probeTimeoutMs: 500,
      stopGraceMs: 500,
    })
  }

  return {
    root: () => root,
    dir: () => join(root, 'browser'),
    profile: () => join(root, 'browser', 'profile'),
    linesOf,
    pidsOf,
    browser,
  }
}
