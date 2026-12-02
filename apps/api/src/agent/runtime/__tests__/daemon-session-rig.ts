import { systemTimers, type HostTimers } from '@dltech/atlas-host'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type DaemonHello,
  type EPodStart,
  type PodResizeOutcome,
  type SandboxListing,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'

import {
  daemonSessionOf,
  type DaemonSession,
  type WakeFailure,
  type WakeReport,
} from '../daemon-session'
import { PrepareSteps } from '../prepare-steps'
import type { WakeStart } from '../sandbox-wake-watch'

const timers: HostTimers = { now: () => Date.now(), ...systemTimers, random: () => 0 }

export class CollectingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

export class FakeSandbox extends SandboxProvider {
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

  start: EPodStart | undefined
  wakeFailure: Error | undefined

  async wake(): Promise<DaemonEndpoint> {
    this.wakes += 1
    if (this.wakeFailure !== undefined) throw this.wakeFailure
    return {
      ...(this.start === undefined ? {} : { start: this.start }),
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

export type Daemon = { url: string; stop(): void; connections: number }

export const daemonOf = (args: { reply: Record<string, unknown>; acceptFrom?: number }): Daemon => {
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

export const until = async (check: () => boolean): Promise<void> => {
  for (let index = 0; index < 300 && !check(); index += 1) await Bun.sleep(10)
}

const opened: Array<{ session: DaemonSession; daemon: Daemon; controller: AbortController }> = []

export const closeOpenedSessions = (): void => {
  for (const { session, daemon, controller } of opened.splice(0)) {
    session.calls.close()
    controller.abort()
    daemon.stop()
  }
}

export const sessionOf = (args: {
  daemon: Daemon
  sandbox: FakeSandbox
  onWake?: (report: WakeReport) => Promise<void>
  onWakeFailed?: (failure: WakeFailure) => void
  onWakeStarted?: (started: WakeStart) => void
  timers?: HostTimers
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
    timers: args.timers ?? timers,
    signal: controller.signal,
    steps,
    log,
    onWake: args.onWake,
    onWakeFailed: args.onWakeFailed,
    onWakeStarted: args.onWakeStarted,
  })
  opened.push({ session, daemon: args.daemon, controller })
  return { session, log }
}
