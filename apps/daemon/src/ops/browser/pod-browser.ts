import { rm } from 'node:fs/promises'
import { join } from 'node:path'

import type { BrowserEndpoint, BrowserStopped } from '@dltech/atlas-protocol'

import {
  browserEnvOf,
  layoutOf,
  prepareLayout,
  type BrowserAccount,
  type BrowserLayout,
} from './account'
import { askToClose, debuggerUrlOf, freePort } from './endpoint'
import type { Confinement } from './jail'
import { PortTakenError, startChrome, startDisplay } from './launch'
import { EListener, listenerOf } from './listener'
import {
  browserHolders,
  browsersOn,
  displayHolders,
  listProcesses,
  signalProcess,
  terminate,
  type PodProcess,
} from './processes'

const LEFT_BY_A_DEAD_BROWSER = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'DevToolsActivePort',
]
const PORT_ATTEMPTS = 3

export type PodBrowserOptions = {
  dir: string
  env: Record<string, string | undefined>
  chromium: () => Promise<string>
  xvfb: string
  account: BrowserAccount
  confine: Confinement
  pickPort?: () => Promise<number>
  startTimeoutMs: number
  probeTimeoutMs: number
  stopGraceMs: number
}

const portOf = (entry: PodProcess): number | undefined => {
  const flag = '--remote-debugging-port='
  const port = Number(entry.argv.find((arg) => arg.startsWith(flag))?.slice(flag.length))
  return Number.isInteger(port) && port > 0 ? port : undefined
}

export class PodBrowser {
  private queue: Promise<unknown> = Promise.resolve()
  private readonly layout: BrowserLayout

  constructor(private readonly options: PodBrowserOptions) {
    this.layout = layoutOf(options.dir)
  }

  ensure(): Promise<BrowserEndpoint> {
    return this.inTurn(async () => {
      const running = await this.runningUrl()
      if (running !== undefined) return this.endpoint({ cdpUrl: running, reused: true })
      await this.clear()
      return this.endpoint({ cdpUrl: await this.start(), reused: false })
    })
  }

  running(): Promise<string | undefined> {
    return this.inTurn(() => this.runningUrl())
  }

  stop(): Promise<BrowserStopped> {
    return this.inTurn(async () => ({ stopped: await this.clear() }))
  }

  private endpoint(args: { cdpUrl: string; reused: boolean }): BrowserEndpoint {
    return { ...args, filesDir: this.layout.files }
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work)
    this.queue = result.catch(() => undefined)
    return result
  }

  private async ownUrlOf(entry: PodProcess): Promise<string | undefined> {
    const port = portOf(entry)
    if (port === undefined) return undefined
    if ((await listenerOf({ port, pid: entry.pid })) !== EListener.Own) return undefined
    return debuggerUrlOf({ port, timeoutMs: this.options.probeTimeoutMs })
  }

  private async runningUrl(): Promise<string | undefined> {
    const processes = await listProcesses()
    for (const entry of browsersOn({ processes, profile: this.layout.profile })) {
      const url = await this.ownUrlOf(entry)
      if (url !== undefined) return url
    }
    return undefined
  }

  private async clear(): Promise<boolean> {
    const { profile, authFile } = this.layout
    const processes = await listProcesses()
    const browsers = browserHolders({ processes, profile })
    const displays = displayHolders({ processes, authFile })
    const graceMs = this.options.stopGraceMs
    for (const entry of browsers) {
      await terminate({ entry, graceMs, ask: () => this.askBrowserToQuit(entry) })
    }
    for (const entry of displays) {
      const ask = () => signalProcess({ entry, signal: 'SIGTERM' })
      await terminate({ entry, graceMs, ask })
    }
    await Promise.all(
      LEFT_BY_A_DEAD_BROWSER.map((name) => rm(join(profile, name), { force: true })),
    )
    return browsers.length + displays.length > 0
  }

  private async askBrowserToQuit(entry: PodProcess): Promise<void> {
    const url = await this.ownUrlOf(entry)
    const timeoutMs = this.options.probeTimeoutMs
    if (url !== undefined && (await askToClose({ url, timeoutMs }))) return
    await signalProcess({ entry, signal: 'SIGINT' })
  }

  private async start(): Promise<string> {
    const binary = await this.options.chromium()
    await prepareLayout({ layout: this.layout, account: this.options.account })
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.startOnce(binary)
      } catch (error) {
        await this.clear()
        if (!(error instanceof PortTakenError) || attempt >= PORT_ATTEMPTS) throw error
      }
    }
  }

  private async startOnce(binary: string): Promise<string> {
    const { account, xvfb, startTimeoutMs, probeTimeoutMs } = this.options
    const { dir, home, profile, authFile } = this.layout
    const env = browserEnvOf({ env: this.options.env, home })
    const confine = (cmd: readonly string[]) => this.options.confine({ cmd, dir, account })
    const display = await startDisplay({
      xvfb,
      authFile,
      env,
      timeoutMs: startTimeoutMs,
      confine,
    })
    return startChrome({
      binary,
      profile,
      port: await (this.options.pickPort ?? freePort)(),
      env: { ...env, DISPLAY: display },
      timeoutMs: startTimeoutMs,
      probeTimeoutMs,
      confine,
    })
  }
}
