import { afterEach, beforeEach } from 'bun:test'
import { chmod, lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { PodBrowser } from '../pod-browser'

const FAKE_XVFB = `
import { appendFileSync } from 'node:fs'
appendFileSync(process.env.FAKE_LOG + '/xvfb.starts', process.pid + '\\n')
if (process.env.FAKE_XVFB === 'exit') {
  console.error('Fatal server error: no screens found')
  process.exit(1)
}
console.log('7')
setInterval(() => undefined, 1000)
`

const FAKE_CHROME = `
import { appendFileSync, lstatSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const flag = (name) => process.argv.find((arg) => arg.startsWith(name + '='))?.slice(name.length + 1)
const profile = flag('--user-data-dir')
const port = Number(flag('--remote-debugging-port'))
const log = process.env.FAKE_LOG
appendFileSync(log + '/chrome.starts', process.pid + '\\n')
writeFileSync(log + '/chrome.argv', JSON.stringify(process.argv.slice(2)))
writeFileSync(log + '/chrome.display', process.env.DISPLAY ?? '')
for (const name of ['SingletonLock', 'SingletonCookie', 'SingletonSocket', 'DevToolsActivePort']) {
  try {
    lstatSync(join(profile, name))
    appendFileSync(log + '/chrome.stale', name + '\\n')
  } catch {
    symlinkSync('/nowhere', join(profile, name))
  }
}
if (process.env.FAKE_CHROME === 'exit') {
  console.error('[FATAL] cannot start')
  process.exit(1)
}
const url = 'ws://127.0.0.1:' + port + '/devtools/browser/' + crypto.randomUUID()
if (process.env.FAKE_CHROME !== 'silent') {
  Bun.serve({
    port,
    hostname: '127.0.0.1',
    fetch: (request, server) =>
      server.upgrade(request) ? undefined : Response.json({ webSocketDebuggerUrl: url }),
    websocket: {
      message: (socket, text) => {
        const { id, method } = JSON.parse(String(text))
        appendFileSync(log + '/chrome.asked', method + '\\n')
        socket.send(JSON.stringify({ id, result: {} }))
        if (method === 'Browser.close') setTimeout(() => process.exit(0), 20)
      },
    },
  })
}
setInterval(() => undefined, 1000)
`

const STARTS = ['chrome.starts', 'xvfb.starts'] as const

const wrapper = (script: string): string =>
  `#!/usr/bin/env bash\nexec -a "$0" '${process.execPath}' '${script}' "$@"\n`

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
    for (const [binary, source] of [
      ['Xvfb', FAKE_XVFB],
      ['chrome', FAKE_CHROME],
    ] as const) {
      await writeFile(join(root, `${binary}.js`), source)
      await writeFile(join(root, binary), wrapper(join(root, `${binary}.js`)))
      await chmod(join(root, binary), 0o755)
    }
  })

  afterEach(async () => {
    for (const name of STARTS) {
      for (const pid of await pidsOf(name)) {
        if (await isRunning(pid)) process.kill(pid, 'SIGKILL')
      }
    }
    await rm(root, { recursive: true, force: true })
  })

  return {
    root: () => root,
    dir: () => join(root, 'browser'),
    profile: () => join(root, 'browser', 'profile'),
    linesOf,
    pidsOf,
    browser: (env: Record<string, string> = {}): PodBrowser =>
      new PodBrowser({
        dir: join(root, 'browser'),
        env: { PATH: process.env['PATH'], FAKE_LOG: root, ...env },
        chromium: () => Promise.resolve(join(root, 'chrome')),
        xvfb: join(root, 'Xvfb'),
        startTimeoutMs: 3_000,
        probeTimeoutMs: 500,
        stopGraceMs: 500,
      }),
  }
}
