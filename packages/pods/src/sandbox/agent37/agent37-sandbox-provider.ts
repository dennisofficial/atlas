import { EPodResizeProbe, type PodShape } from '@dltech/atlas-core'
import { daemonToken } from '@dltech/atlas-protocol/engine'
import { SandboxUnavailableError } from '@dltech/atlas-host'

import { WAKE_DEADLINE_MS } from '../wake-deadline'
import { EWakeStage, WakeFailedError, type WakeFailureReport } from '../wake-failure'
import {
  SandboxProvider,
  EPodStart,
  type DaemonEndpoint,
  type DaemonHello,
  type PodResizeOutcome,
  type SandboxCredentials,
  type SandboxListing,
  type SandboxTarget,
} from '../sandbox-provider'

import { verifyAgent37Daemon } from './agent37-daemon-verify'
import { agent37SeededEndpointOf } from './agent37-endpoint'
import { resolveAgent37Instance } from './agent37-resolve'
import { listAgent37Instances, removeAgent37Pod, sleepAgent37Pod } from './agent37-instance-sweep'
import {
  agent37SleptForMsOf,
  agent37StartOf,
  readyAgent37Instance,
  type Agent37RunningReport,
} from './agent37-lifecycle'
import { resizeAgent37Instance } from './agent37-resize'
import { agent37ResizeProbe } from './agent37-resize-state'
import { agent37InstanceNameOf } from './agent37-instances'
import type { Agent37SandboxProviderArgs } from './agent37-provider-args'
import { liveAgent37Client, type Agent37Client } from './agent37-client'
import { startRetryCountingOf, wakeStagesOf } from './agent37-wake-stages'
import {
  agent37WakeClientOf,
  agent37AbortedWakeOf,
  wakeErrorOf,
  wakeProgressOf,
  type WakeProgress,
} from './agent37-wake'

export class Agent37SandboxProvider extends SandboxProvider {
  constructor(private readonly args: Agent37SandboxProviderArgs) {
    super()
  }

  private clientOf(apiKey: string): Agent37Client {
    return (
      this.args.client ??
      liveAgent37Client({ apiKey, fetch: this.args.fetch, retry: this.args.retry })
    )
  }

  private tokenOf(sandboxName: string): string {
    return daemonToken({ secret: this.args.daemonSecret, sandboxName })
  }

  override async verifyDaemon(args: {
    target: SandboxTarget
    signal: AbortSignal
    hello?: DaemonHello | undefined
  }): Promise<void> {
    const podSessionId = args.target.sandboxSessionId
    const instanceId = await this.args.instances.find({ podSessionId })
    if (instanceId === null) throw new Error(`no agent37 instance is recorded for ${podSessionId}`)
    await this.ensureDaemon({
      target: args.target,
      client: this.clientOf(args.target.credentials.apiKey),
      instanceId,
      signal: AbortSignal.any([AbortSignal.timeout(this.wakeDeadlineMs), args.signal]),
      hello: args.hello,
    })
  }

  private async ensureDaemon(args: {
    target: SandboxTarget
    client: Agent37Client
    instanceId: string
    signal: AbortSignal
    hello?: DaemonHello | undefined
  }): Promise<boolean> {
    return await verifyAgent37Daemon({
      client: args.client,
      instanceId: args.instanceId,
      token: this.tokenOf(agent37InstanceNameOf(args.target.sandboxSessionId)),
      bundle: this.args.daemonBundle,
      bundleUrl: this.args.daemonBundleUrl,
      budgetMs: this.wakeDeadlineMs,
      signal: args.signal,
      hello: args.hello,
      ...(this.args.log === undefined ? {} : { log: this.args.log }),
    })
  }

  private get wakeDeadlineMs(): number {
    return this.args.wakeDeadlineMs ?? WAKE_DEADLINE_MS
  }

  async wake(args: {
    target: SandboxTarget
    signal: AbortSignal
    vcpus?: number | undefined
    memoryGb?: number | undefined
    diskGb?: number | undefined
  }): Promise<DaemonEndpoint> {
    const signal = AbortSignal.any([AbortSignal.timeout(this.wakeDeadlineMs), args.signal])
    const progress = wakeProgressOf()
    const now = this.args.monotonicNow ?? (() => performance.now())
    const startedAt = now()
    const client =
      this.args.client ??
      agent37WakeClientOf({
        apiKey: args.target.credentials.apiKey,
        signal,
        progress,
        fetch: this.args.fetch,
        retry: this.args.retry,
      })
    const waking = this.wakeWithin({ ...args, signal, client, progress, startedAt })
    waking.catch(() => undefined)
    return Promise.race([
      waking,
      agent37AbortedWakeOf({
        signal,
        caller: args.signal,
        progress,
        elapsedMs: () => now() - startedAt,
      }),
    ])
  }

  private async wakeWithin(
    args: Parameters<SandboxProvider['wake']>[0] & {
      client: Agent37Client
      progress: WakeProgress
      startedAt: number
    },
  ): Promise<DaemonEndpoint> {
    const sessionId = args.target.sandboxSessionId
    const { progress } = args
    const now = this.args.monotonicNow ?? (() => performance.now())
    const counting = startRetryCountingOf({ client: args.client, progress })
    const { client } = counting
    try {
      const resolved = await resolveAgent37Instance({
        ...args,
        env: this.args.env,
        instances: this.args.instances,
        daemonBundleUrl: this.args.daemonBundleUrl,
        token: (sandboxName) => this.tokenOf(sandboxName),
        budgetMs: this.wakeDeadlineMs,
        monotonicNow: now,
        log: this.args.log,
      })
      progress.instanceId = resolved.instanceId
      progress.stage = EWakeStage.Instance
      let running: Agent37RunningReport | undefined
      let runningAt = now()
      const ready = await readyAgent37Instance({
        client,
        id: resolved.instanceId,
        budgetMs: this.wakeDeadlineMs,
        signal: args.signal,
        monotonicNow: now,
        onRunning: (report) => {
          running = report
          runningAt = now()
        },
        log: this.args.log,
      })
      progress.stage = EWakeStage.Daemon
      const daemonVersionDeferred =
        !resolved.created && (ready === EPodStart.Woke || ready === EPodStart.Running)
      const repairedLater = daemonVersionDeferred
        ? false
        : await this.ensureDaemon({ ...args, instanceId: resolved.instanceId })
      const daemonReadyMs = daemonVersionDeferred ? 0 : Math.max(0, now() - runningAt)
      const read =
        running === undefined || ready === EPodStart.Repaired || repairedLater
          ? {
              instance: await client.get({ id: resolved.instanceId }),
              readAt: new Date().toISOString(),
            }
          : running
      progress.stage = EWakeStage.Endpoint
      const { instance, readAt } = read
      const endpoint = await agent37SeededEndpointOf({
        client,
        instances: this.args.instances,
        podSessionId: sessionId,
        resolved,
        token: this.tokenOf(resolved.sandboxName),
        start: agent37StartOf({ created: resolved.created, ready, repairedLater }),
        instance,
        readAt,
      })
      return {
        ...endpoint,
        stages: wakeStagesOf({
          resolved,
          instance: running,
          daemonReadyMs,
          startRetries: counting.startRetries(),
          retries: progress.attempts,
        }),
        ...(daemonVersionDeferred ? { daemonVersionDeferred } : {}),
      }
    } catch (error) {
      if (error instanceof WakeFailedError)
        await this.recordStartFailure({ podSessionId: sessionId, report: error.report })
      if (error instanceof SandboxUnavailableError) throw error
      throw wakeErrorOf({
        error,
        sessionId,
        progress,
        elapsedMs: now() - args.startedAt,
        aborted: args.signal.aborted,
      })
    }
  }

  private async recordStartFailure(args: {
    podSessionId: string
    report: WakeFailureReport
  }): Promise<void> {
    const reason = args.report.sandboxReason
    if (reason === undefined) return
    await this.args.instances.seedStatus({
      podSessionId: args.podSessionId,
      status: 'waking',
      at: new Date().toISOString(),
      reason,
    })
  }

  override async instanceIdOf(args: { target: SandboxTarget }): Promise<string | undefined> {
    const instanceId = await this.args.instances.find({
      podSessionId: args.target.sandboxSessionId,
    })
    return instanceId ?? undefined
  }

  override async sleepAgeMsOf(args: { target: SandboxTarget }): Promise<number | undefined> {
    const instanceId = await this.instanceIdOf(args)
    if (instanceId === undefined) return undefined
    const instance = await this.clientOf(args.target.credentials.apiKey).get({ id: instanceId })
    return agent37SleptForMsOf({ instance, atMs: Date.now() })
  }

  override podDiskGb(): number {
    return this.args.env.resources.disk
  }

  async stop(args: { target: SandboxTarget }): Promise<void> {
    await sleepAgent37Pod({
      client: this.clientOf(args.target.credentials.apiKey),
      instances: this.args.instances,
      podSessionId: args.target.sandboxSessionId,
      ...(this.args.log === undefined ? {} : { log: this.args.log }),
    })
  }

  async resize(args: {
    target: SandboxTarget
    shape: PodShape
    diskGb?: number | undefined
  }): Promise<PodResizeOutcome> {
    const instanceId = await this.instanceIdOf(args)
    if (instanceId === undefined) return 'absent'
    return resizeAgent37Instance({
      client: this.clientOf(args.target.credentials.apiKey),
      instanceId,
      shape: args.shape,
      diskGb: args.diskGb,
      log: this.args.log,
    })
  }

  override resizeState(args: { target: SandboxTarget; shape: PodShape }): Promise<EPodResizeProbe> {
    return agent37ResizeProbe({
      client: () => this.clientOf(args.target.credentials.apiKey),
      instances: this.args.instances,
      podSessionId: args.target.sandboxSessionId,
      shape: args.shape,
    })
  }

  async keepAlive(args: { target: SandboxTarget; until: number }): Promise<void> {
    const instanceId = await this.instanceIdOf(args)
    if (instanceId === undefined) return
    await this.clientOf(args.target.credentials.apiKey).exec({ id: instanceId, command: 'true' })
  }

  async delete(args: { target: SandboxTarget }): Promise<void> {
    const client = this.clientOf(args.target.credentials.apiKey)
    const podSessionId = args.target.sandboxSessionId
    await removeAgent37Pod({
      client,
      instances: this.args.instances,
      podSessionId,
      log: this.args.log,
    })
  }

  async list(args: { credentials: SandboxCredentials }): Promise<readonly SandboxListing[]> {
    const client = this.clientOf(args.credentials.apiKey)
    return listAgent37Instances({ client, log: this.args.log })
  }
}
