import { messageOf } from '@dltech/atlas-core'
import { CallFailureError, ECallFailure, type PreviewTunnelRedial } from '@dltech/atlas-protocol'
import { EffectsUnknownError } from '@dltech/atlas-protocol/engine'

import type { KeptProcess } from '../../keeper/kept-process'
import type { ManagedExit } from '../../process/managed'
import { RestartBackoff } from './tunnel-backoff'
import { TunnelClock } from './tunnel-clock'
import { adoptTunnel, markTunnelUp, spawnTunnel } from './tunnel-process'
import {
  REGISTERED_MARKER,
  exitLabelOf,
  failureTextOf,
  killedExitMs,
  tailOf,
  waitForRegistration,
} from './tunnel-readiness'
import { TunnelTokenStore } from './tunnel-token'
import type { TunnelState, TunnelStatus, TunnelSupervisorArgs } from './tunnel-types'

const OUTPUT_TAIL_CHARS = 2_000
const HEARTBEAT_MS = 250
export const REDIAL_RETAINED_MS = 5 * 60_000
const decoder = new TextDecoder()

export class TunnelSupervisor {
  private state: TunnelState = 'stopped'
  private child: KeptProcess | undefined
  private detached = false
  private registered = false
  private output = ''
  private restarts = 0
  private lastError: string | undefined
  private readonly tokens: TunnelTokenStore
  private readonly backoff = new RestartBackoff()
  private pending: Promise<TunnelStatus> | undefined
  private stopping = false
  private upAt: string | undefined
  private readonly clock: TunnelClock
  private redialing = false
  private lastRedial: { redial: PreviewTunnelRedial; at: number } | undefined
  private readonly heartbeat: ReturnType<typeof setInterval>

  constructor(private readonly args: TunnelSupervisorArgs) {
    this.clock = new TunnelClock(args)
    this.tokens = new TunnelTokenStore(args.file)
    this.heartbeat = setInterval(() => this.watchForSuspend(), args.heartbeatMs ?? HEARTBEAT_MS)
    this.heartbeat.unref?.()
  }

  storedToken(): string | undefined {
    return this.tokens.read()
  }

  async start(token?: string): Promise<TunnelStatus> {
    if (token !== undefined) this.tokens.remember(token)
    if (this.storedToken() === undefined) {
      throw new CallFailureError({
        code: ECallFailure.InvalidInput,
        message: 'no tunnel token has been published to this pod yet',
      })
    }
    this.stopping = false
    this.backoff.reset()
    if (this.redialing) return this.status()
    if (this.child !== undefined) return this.status()
    const status = await this.launch()
    if (status.state === 'failed') {
      throw new CallFailureError({
        code: ECallFailure.SpawnFailed,
        message: status.lastError ?? 'cloudflared did not come up',
      })
    }
    return status
  }

  adopt(): void {
    const adopted = adoptTunnel(this.args.keeper)
    if (adopted === undefined) return
    const { child, meta } = adopted
    this.follow({ child })
    if (meta.upAt !== undefined) {
      this.registered = true
      this.state = 'up'
      this.upAt = meta.upAt
      return
    }
    this.state = 'starting'
    const remainingMs = meta.launchedAt + this.args.readyTimeoutMs - Date.now()
    void this.track(this.awaitRegistration({ child, timeoutMs: Math.max(1, remainingMs) }))
  }

  detach(): void {
    this.detached = true
    this.stopping = true
    clearInterval(this.heartbeat)
    this.backoff.cancel()
  }

  status(): TunnelStatus {
    return {
      state: this.state,
      ...(this.child === undefined ? {} : { pid: this.child.pid }),
      restarts: this.restarts,
      ...(this.upAt === undefined ? {} : { upAt: this.upAt }),
      ...(this.lastError === undefined ? {} : { lastError: this.lastError }),
      tail: tailOf(this.output),
      ...this.recentRedial(),
    }
  }

  private recentRedial(): { recentRedial: PreviewTunnelRedial } | Record<string, never> {
    if (this.lastRedial === undefined) return {}
    if (this.clock.now() - this.lastRedial.at > REDIAL_RETAINED_MS) return {}
    return { recentRedial: this.lastRedial.redial }
  }

  async stop(): Promise<void> {
    this.stopping = true
    clearInterval(this.heartbeat)
    this.backoff.cancel()
    const child = this.child
    this.child = undefined
    this.registered = false
    this.upAt = undefined
    this.state = 'stopped'
    if (child === undefined) return
    child.kill()
    await child.exit().catch(() => undefined)
  }

  private launch(args?: { onRegistered(ms: number): void }): Promise<TunnelStatus> {
    return this.pending ?? this.track(this.spawnAndRegister(args))
  }

  private track(launching: Promise<TunnelStatus>): Promise<TunnelStatus> {
    this.pending = launching.finally(() => {
      this.pending = undefined
    })
    return this.pending
  }

  private follow(args: { child: KeptProcess; onOutput?: (() => void) | undefined }): void {
    const { child } = args
    this.child = child
    child.onData(({ bytes }) => {
      this.output = (this.output + decoder.decode(bytes, { stream: true })).slice(
        -OUTPUT_TAIL_CHARS,
      )
      args.onOutput?.()
    })
    void child.exit().then((exit) => {
      if (!this.detached) this.args.keeper.release(child.id)
      this.handleExit({ child, exit })
    })
  }

  private async spawnAndRegister(args?: { onRegistered(ms: number): void }): Promise<TunnelStatus> {
    const launchingAt = this.clock.now()
    let registeredAt: number | undefined
    const token = this.storedToken()
    if (token === undefined) {
      throw new CallFailureError({
        code: ECallFailure.InvalidInput,
        message: 'no tunnel token has been published to this pod yet',
      })
    }
    this.state = 'starting'
    this.registered = false
    this.lastError = undefined
    this.output = ''
    const handleOutput = (): void => {
      if (registeredAt !== undefined || !this.output.includes(REGISTERED_MARKER)) return
      registeredAt = this.clock.now()
      args?.onRegistered(Math.max(0, registeredAt - launchingAt))
    }
    let child: KeptProcess
    try {
      const { keeper, binary, env } = this.args
      child = await spawnTunnel({ keeper, binary, env, token })
    } catch (error) {
      const verb = error instanceof EffectsUnknownError ? 'was not confirmed' : 'could not start'
      return this.fail(`cloudflared ${verb}: ${messageOf(error)}`)
    }
    if (this.stopping) {
      if (!this.detached) this.args.keeper.release(child.id)
      return this.status()
    }
    this.follow({ child, onOutput: handleOutput })
    return await this.awaitRegistration({ child, timeoutMs: this.args.readyTimeoutMs })
  }

  private async awaitRegistration(args: {
    child: KeptProcess
    timeoutMs: number
  }): Promise<TunnelStatus> {
    const { child } = args
    const readiness = await waitForRegistration({
      child,
      output: () => this.output,
      timeoutMs: args.timeoutMs,
    })
    if (this.detached) return this.status()
    if (readiness.kind === 'registered') {
      this.registered = true
      this.state = 'up'
      this.upAt = new Date().toISOString()
      markTunnelUp({ child, upAt: this.upAt })
      return this.status()
    }
    if (this.child === child) {
      this.child = undefined
      child.kill()
    }
    return this.fail(
      failureTextOf({ readiness, output: this.output, timeoutMs: this.args.readyTimeoutMs }),
    )
  }

  private fail(error: string): TunnelStatus {
    this.state = 'failed'
    this.lastError = error
    this.args.log(`previews: ${error}; retrying in ${this.backoff.delayMs} ms`)
    if (!this.stopping) this.scheduleRestart()
    return this.status()
  }

  private handleExit(args: { child: KeptProcess; exit: ManagedExit }): void {
    if (this.child !== args.child) return
    this.child = undefined
    const wasRegistered = this.registered
    this.registered = false
    this.upAt = undefined
    if (this.stopping || !wasRegistered) {
      if (this.stopping) this.state = 'stopped'
      return
    }
    this.restarts += 1
    this.state = 'failed'
    this.lastError = `cloudflared exited with ${exitLabelOf(args.exit)}; restarting in ${this.backoff.delayMs} ms`
    this.args.log(`previews: ${this.lastError}`)
    this.scheduleRestart()
  }

  private scheduleRestart(): void {
    this.backoff.schedule(() => {
      if (this.stopping || this.child !== undefined) return
      void this.launch().catch((error: unknown) => {
        this.args.log(`previews: restarting cloudflared failed: ${messageOf(error)}`)
      })
    })
  }

  private watchForSuspend(): void {
    const gap = this.clock.suspendGap()
    if (gap === undefined) return
    if (this.state !== 'up' || this.child === undefined) return
    void this.redial(gap)
  }

  private async redial(
    args: Pick<PreviewTunnelRedial, 'reason' | 'gapMs' | 'skewMs'>,
  ): Promise<void> {
    if (this.redialing || this.stopping) return
    this.redialing = true
    try {
      this.args.log(
        `previews: the pod did not run for ${args.gapMs} ms, so cloudflared is restarted instead of waiting for its edge connection to time out`,
      )
      this.registered = false
      this.upAt = undefined
      this.state = 'starting'
      this.restarts += 1
      this.backoff.reset()
      const stopped = killedExitMs({ child: this.child, now: () => this.clock.now() })
      this.child = undefined
      const launchingAt = this.clock.now()
      let registeredMs: number | undefined
      const status = await this.launch({
        onRegistered: (ms) => {
          registeredMs = ms
        },
      })
      const stopMs = await stopped
      if (this.stopping) return
      const redial: PreviewTunnelRedial = {
        ...args,
        id: crypto.randomUUID(),
        stopMs,
        registerMs: registeredMs ?? Math.max(0, this.clock.now() - launchingAt),
        ok: status.state === 'up',
      }
      this.lastRedial = { redial, at: this.clock.now() }
      this.args.onRedial?.(redial)
    } finally {
      this.redialing = false
    }
  }
}
