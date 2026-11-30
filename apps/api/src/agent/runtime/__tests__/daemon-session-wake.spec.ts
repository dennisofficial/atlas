import { afterEach, describe, expect, it } from 'bun:test'

import { systemTimers, type HostTimers } from '@dltech/atlas-host'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type DaemonHello,
  type PodResizeOutcome,
  type SandboxListing,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'

import { daemonSessionOf, type DaemonSession, type WakeReport } from '../daemon-session'
import { PrepareSteps } from '../prepare-steps'

const timers: HostTimers = { now: () => Date.now(), ...systemTimers, random: () => 0 }

class CollectingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

class FakeSandbox extends SandboxProvider {
  wakes = 0
  verified: Array<DaemonHello | undefined> = []
  verifyFailure: Error | undefined
  verifyGate: Promise<void> = Promise.resolve()
  constructor(
    private readonly urlOf: () => string,
    private readonly deferred: boolean,
  ) {
    super()
  }

  async wake(): Promise<DaemonEndpoint> {
    this.wakes += 1
    return {
      url: this.urlOf(),
      token: 't',
      sandboxName: 'n',
      ...(this.deferred ? { daemonVersionDeferred: true } : {}),
    }
  }

  override async verifyDaemon(args: { hello?: DaemonHello | undefined }): Promise<void> {
    this.verified.push(args.hello)
    await this.verifyGate
    if (this.verifyFailure !== undefined) throw this.verifyFailure
  }

  async stop(): Promise<void> {}
  async keepAlive(): Promise<void> {}
  async resize(): Promise<PodResizeOutcome> {
    return 'restarted'
  }

  async delete(): Promise<void> {}
  async list(): Promise<readonly SandboxListing[]> {
    return []
  }
}

type Daemon = { url: string; stop(): void; connections: number }

const daemonOf = (args: { reply: Record<string, unknown>; acceptFrom?: number }): Daemon => {
  const state = { connections: 0 }
  const server = Bun.serve({
    port: 0,
    fetch(request, bunServer) {
      state.connections += 1
      if (state.connections < (args.acceptFrom ?? 1)) return new Response('down', { status: 502 })
      return bunServer.upgrade(request) ? undefined : new Response('no', { status: 400 })
    },
    websocket: {
      message(socket, message) {
        const frame = JSON.parse(String(message)) as { kind: string }
        if (frame.kind !== 'hello') return
        socket.send(JSON.stringify({ kind: 'hello-reply', bootId: 'boot-1', ...args.reply }))
      },
    },
  })
  return {
    url: `ws://127.0.0.1:${server.port}`,
    stop: () => void server.stop(true),
    get connections() {
      return state.connections
    },
  }
}

const until = async (check: () => boolean): Promise<void> => {
  for (let index = 0; index < 300 && !check(); index += 1) await Bun.sleep(10)
}

const opened: Array<{ session: DaemonSession; daemon: Daemon; controller: AbortController }> = []

afterEach(() => {
  for (const { session, daemon, controller } of opened.splice(0)) {
    session.calls.close()
    controller.abort()
    daemon.stop()
  }
})

const sessionOf = (args: {
  daemon: Daemon
  sandbox: FakeSandbox
  onWake?: (report: WakeReport) => Promise<void>
}) => {
  const log = new CollectingLog()
  const steps = new PrepareSteps()
  const controller = new AbortController()
  const session = daemonSessionOf({
    sessionId: 's-1',
    epoch: 1,
    provider: args.sandbox,
    target: { sandboxSessionId: 'pod-1', credentials: { apiKey: 'k' } },
    daemonSecret: 'secret',
    timers,
    signal: controller.signal,
    steps,
    log,
    onWake: args.onWake,
  })
  opened.push({ session, daemon: args.daemon, controller })
  return { session, log }
}

describe('daemonSessionOf wake', () => {
  it('returns the endpoint without waiting for the wake bookkeeping', async () => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    const bookkeeping = Promise.withResolvers<void>()
    let started = false
    const { session } = sessionOf({
      daemon,
      sandbox,
      onWake: () => {
        started = true
        return bookkeeping.promise
      },
    })

    expect((await session.endpoint).url).toBe(daemon.url)
    await until(() => started)
    expect(started).toBe(true)
    await session.calls.ready()
    bookkeeping.resolve()
  })

  it('logs a bookkeeping failure under runtime.wake and keeps the link', async () => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    const { session, log } = sessionOf({
      daemon,
      sandbox,
      onWake: async () => {
        throw new Error('db down')
      },
    })

    await session.calls.ready()
    await until(() => log.entries.some((entry) => entry.source === 'runtime.wake'))
    expect(log.entries.some((entry) => entry.source === 'runtime.wake')).toBe(true)
  })
})

describe('daemonSessionOf version check on a resumed wake', () => {
  it('hands the hello version and protocol range to the provider once', async () => {
    const daemon = daemonOf({ reply: { version: 'old', protocol: 7, minProtocol: 6 } })
    const sandbox = new FakeSandbox(() => daemon.url, true)
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    await until(() => sandbox.verified.length > 0)

    expect(sandbox.verified).toEqual([{ version: 'old', protocol: 7, minProtocol: 6 }])
  })

  it('does not check a hello when the wake already probed the version', async () => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    await Bun.sleep(30)

    expect(sandbox.verified).toEqual([])
  })

  it('logs a failed check instead of dropping the link', async () => {
    const daemon = daemonOf({ reply: { version: 'newer' } })
    const sandbox = new FakeSandbox(() => daemon.url, true)
    sandbox.verifyFailure = new Error('newer than this host speaks')
    const { session, log } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    await until(() => log.entries.some((entry) => entry.message.includes('version check')))

    expect(log.entries.some((entry) => entry.message.includes('version check'))).toBe(true)
  })
})

describe('daemonSessionOf connect fallback on a resumed wake', () => {
  it('waits for the daemon once, with no hello, then connects again', async () => {
    const daemon = daemonOf({ reply: { version: 'v' }, acceptFrom: 2 })
    const sandbox = new FakeSandbox(() => daemon.url, true)
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()

    expect(sandbox.verified[0]).toBeUndefined()
    expect(sandbox.verified.length).toBeGreaterThanOrEqual(1)
    expect(sandbox.wakes).toBe(1)
    expect(daemon.connections).toBe(2)
  })

  it('does not wait for the daemon when the wake already probed it', async () => {
    const daemon = daemonOf({ reply: { version: 'v' }, acceptFrom: 2 })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    const { session } = sessionOf({ daemon, sandbox })
    await until(() => daemon.connections >= 1)
    await Bun.sleep(30)

    expect(sandbox.verified).toEqual([])
    session.calls.close()
  })
})
