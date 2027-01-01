import { chmod, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import type { BrowserEndpoint, BrowserStopped } from '@dltech/atlas-protocol'

import { askToClose, debuggerUrlOf } from './endpoint'
import { startChrome, startDisplay } from './launch'
import {
  browsersOn,
  displaysOn,
  listProcesses,
  signal,
  terminate,
  type PodProcess,
} from './processes'

const LEFT_BY_A_DEAD_BROWSER = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'DevToolsActivePort',
]
const PRIVATE_DIRECTORY = 0o700

export type PodBrowserOptions = {
  dir: string
  env: Record<string, string | undefined>
  chromium: () => Promise<string>
  xvfb: string
  startTimeoutMs: number
  probeTimeoutMs: number
  stopGraceMs: number
}

const privateDirectory = async (path: string): Promise<void> => {
  await mkdir(path, { recursive: true, mode: PRIVATE_DIRECTORY })
  await chmod(path, PRIVATE_DIRECTORY)
}

const portOf = (entry: PodProcess): number | undefined => {
  const flag = '--remote-debugging-port='
  const port = Number(entry.argv.find((arg) => arg.startsWith(flag))?.slice(flag.length))
  return Number.isInteger(port) && port > 0 ? port : undefined
}

export class PodBrowser {
  private queue: Promise<unknown> = Promise.resolve()
  private readonly profile: string
  private readonly authFile: string

  constructor(private readonly options: PodBrowserOptions) {
    this.profile = join(options.dir, 'profile')
    this.authFile = join(options.dir, 'Xauthority')
  }

  ensure(): Promise<BrowserEndpoint> {
    return this.inTurn(async () => {
      const running = await this.runningUrl()
      if (running !== undefined) return { cdpUrl: running, reused: true }
      await this.clear()
      return { cdpUrl: await this.start(), reused: false }
    })
  }

  stop(): Promise<BrowserStopped> {
    return this.inTurn(async () => ({ stopped: await this.clear() }))
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work)
    this.queue = result.catch(() => undefined)
    return result
  }

  private async runningUrl(): Promise<string | undefined> {
    const processes = await listProcesses()
    for (const entry of browsersOn({ processes, profile: this.profile })) {
      const port = portOf(entry)
      if (port === undefined) continue
      const url = await debuggerUrlOf({ port, timeoutMs: this.options.probeTimeoutMs })
      if (url !== undefined) return url
    }
    return undefined
  }

  private async clear(): Promise<boolean> {
    const processes = await listProcesses()
    const browsers = browsersOn({ processes, profile: this.profile })
    const displays = displaysOn({ processes, authFile: this.authFile })
    const graceMs = this.options.stopGraceMs
    for (const entry of browsers) {
      await terminate({ entry, graceMs, ask: () => this.askBrowserToQuit(entry) })
    }
    for (const entry of displays) {
      const ask = async () => signal({ target: entry.pid, signal: 'SIGTERM' })
      await terminate({ entry, graceMs, ask })
    }
    await Promise.all(
      LEFT_BY_A_DEAD_BROWSER.map((name) => rm(join(this.profile, name), { force: true })),
    )
    return browsers.length + displays.length > 0
  }

  private async askBrowserToQuit(entry: PodProcess): Promise<void> {
    const timeoutMs = this.options.probeTimeoutMs
    const port = portOf(entry)
    const url = port === undefined ? undefined : await debuggerUrlOf({ port, timeoutMs })
    if (url !== undefined && (await askToClose({ url, timeoutMs }))) return
    signal({ target: entry.pid, signal: 'SIGINT' })
  }

  private async start(): Promise<string> {
    const { dir, env, xvfb, startTimeoutMs, probeTimeoutMs } = this.options
    const binary = await this.options.chromium()
    await privateDirectory(dir)
    await privateDirectory(this.profile)
    try {
      const display = await startDisplay({
        xvfb,
        authFile: this.authFile,
        numberFile: join(dir, 'display'),
        log: join(dir, 'xvfb.log'),
        env,
        timeoutMs: startTimeoutMs,
      })
      return await startChrome({
        binary,
        profile: this.profile,
        display,
        log: join(dir, 'chrome.log'),
        env,
        timeoutMs: startTimeoutMs,
        probeTimeoutMs,
      })
    } catch (error) {
      await this.clear()
      throw error
    }
  }
}
