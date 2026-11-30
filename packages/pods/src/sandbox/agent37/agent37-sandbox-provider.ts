import { EPodResizeProbe, type PodShape } from '@dltech/atlas-core'
import { ESandboxProvider } from '@dltech/atlas-protocol'
import { daemonToken } from '@dltech/atlas-protocol/engine'
import { SandboxUnavailableError } from '@dltech/atlas-host'

import type { RetryPolicy } from '../constants'
import { abortedWake, WAKE_DEADLINE_MS } from '../wake-deadline'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type PodResizeOutcome,
  type SandboxCredentials,
  type SandboxListing,
  type SandboxTarget,
} from '../sandbox-provider'

import {
  agent37BundleVersionOf,
  pinnedDaemonBundleUrlOf,
  waitForAgent37Daemon,
  type Agent37DaemonBundle,
} from './agent37-daemon'
import { agent37EndpointOf } from './agent37-endpoint'
import { resolveAgent37Instance } from './agent37-resolve'
import { listAgent37Instances, removeAgent37Pod, sleepAgent37Pod } from './agent37-instance-sweep'
import { agent37StartOf, readyAgent37Instance, repairAgent37IfWedged } from './agent37-lifecycle'
import { resizeAgent37Instance } from './agent37-resize'
import { agent37ResizeProbe } from './agent37-resize-state'
import {
  agent37InstanceNameOf,
  type Agent37Env,
  type Agent37InstanceIds,
} from './agent37-instances'
import { liveAgent37Client, type Agent37Client } from './agent37-client'
import {
  agent37WakeClientOf,
  capacityMessageOf,
  unavailable,
  wakeDetailOf,
  wakeProgressOf,
  type WakeProgress,
} from './agent37-wake'

const apiKeyOf = (given: SandboxCredentials): string => {
  if (given.provider !== ESandboxProvider.Agent37) {
    throw new Error(`Agent37SandboxProvider cannot run a ${given.provider} sandbox`)
  }
  return given.apiKey
}

export class Agent37SandboxProvider extends SandboxProvider {
  constructor(
    private readonly args: {
      env: Agent37Env
      daemonBundle: Agent37DaemonBundle
      daemonBundleUrl: string
      daemonSecret: string
      instances: Agent37InstanceIds
      client?: Agent37Client | undefined
      fetch?: typeof fetch | undefined
      retry?: RetryPolicy | undefined
      wakeDeadlineMs?: number | undefined
      monotonicNow?: (() => number) | undefined
      log?: ((line: string) => void) | undefined
    },
  ) {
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

  private async ensureDaemon(args: {
    target: SandboxTarget
    client: Agent37Client
    instanceId: string
    signal: AbortSignal
  }): Promise<boolean> {
    const { client } = args
    const sandboxName = agent37InstanceNameOf(args.target.sandboxSessionId)
    const version = await agent37BundleVersionOf(this.args.daemonBundle.path)
    return await waitForAgent37Daemon({
      client,
      instanceId: args.instanceId,
      want: {
        version,
        url: pinnedDaemonBundleUrlOf({ url: this.args.daemonBundleUrl, version }),
      },
      token: this.tokenOf(sandboxName),
      budgetMs: this.wakeDeadlineMs,
      signal: args.signal,
      repair: async () =>
        repairAgent37IfWedged({
          client,
          id: args.instanceId,
          signal: args.signal,
          ...(this.args.log === undefined ? {} : { log: this.args.log }),
        }),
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
        apiKey: apiKeyOf(args.target.credentials),
        signal,
        progress,
        fetch: this.args.fetch,
        retry: this.args.retry,
      })
    const waking = this.wakeWithin({ ...args, signal, client, progress })
    waking.catch(() => undefined)
    return Promise.race([
      waking,
      abortedWake({
        signal,
        caller: args.signal,
        detail: () => wakeDetailOf({ progress, elapsedMs: now() - startedAt }),
      }),
    ])
  }

  private async wakeWithin(
    args: Parameters<SandboxProvider['wake']>[0] & {
      client: Agent37Client
      progress: WakeProgress
    },
  ): Promise<DaemonEndpoint> {
    const sessionId = args.target.sandboxSessionId
    const { client } = args
    try {
      const resolved = await resolveAgent37Instance({
        ...args,
        env: this.args.env,
        instances: this.args.instances,
        daemonBundleUrl: this.args.daemonBundleUrl,
        token: (sandboxName) => this.tokenOf(sandboxName),
        budgetMs: this.wakeDeadlineMs,
        log: this.args.log,
      })
      args.progress.instanceId = resolved.instanceId
      const now = this.args.monotonicNow ?? (() => performance.now())
      let instanceStartMs = 0
      let runningAt = now()
      const ready = await readyAgent37Instance({
        client,
        id: resolved.instanceId,
        budgetMs: this.wakeDeadlineMs,
        signal: args.signal,
        monotonicNow: now,
        onRunning: (report) => {
          instanceStartMs = report.instanceStartMs
          runningAt = now()
        },
        log: this.args.log,
      })
      const repairedLater = await this.ensureDaemon({ ...args, instanceId: resolved.instanceId })
      const daemonReadyMs = Math.max(0, now() - runningAt)
      const readAt = new Date().toISOString()
      const instance = await client.get({ id: resolved.instanceId })
      if (!resolved.created) {
        await this.args.instances.seedStatus({
          podSessionId: sessionId,
          status: instance.status,
          at: readAt,
        })
      }
      const endpoint = await agent37EndpointOf({
        client,
        instanceId: resolved.instanceId,
        token: this.tokenOf(resolved.sandboxName),
        sandboxName: resolved.sandboxName,
        start: agent37StartOf({ created: resolved.created, ready, repairedLater }),
        ...(instance.resources?.cpu === undefined ? {} : { vcpus: instance.resources.cpu }),
        ...(instance.resources?.memory === undefined
          ? {}
          : { memoryGb: instance.resources.memory }),
        ...(instance.resources?.disk === undefined ? {} : { diskGb: instance.resources.disk }),
      })
      return { ...endpoint, stages: { instanceStartMs, daemonReadyMs } }
    } catch (error) {
      if (error instanceof SandboxUnavailableError) throw error
      const capacity = capacityMessageOf(error)
      if (capacity !== undefined) throw new SandboxUnavailableError(capacity)
      throw unavailable({ sessionId, error })
    }
  }

  override async instanceIdOf(args: { target: SandboxTarget }): Promise<string | undefined> {
    const instanceId = await this.args.instances.find({
      podSessionId: args.target.sandboxSessionId,
    })
    return instanceId ?? undefined
  }

  override podDiskGb(): number {
    return this.args.env.resources.disk
  }

  async stop(args: { target: SandboxTarget }): Promise<void> {
    await sleepAgent37Pod({
      client: this.clientOf(apiKeyOf(args.target.credentials)),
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
    const podSessionId = args.target.sandboxSessionId
    const instanceId = await this.args.instances.find({ podSessionId })
    if (instanceId === null) return 'absent'
    return resizeAgent37Instance({
      client: this.clientOf(apiKeyOf(args.target.credentials)),
      instanceId,
      shape: args.shape,
      diskGb: args.diskGb,
      log: this.args.log,
    })
  }

  override resizeState(args: { target: SandboxTarget; shape: PodShape }): Promise<EPodResizeProbe> {
    return agent37ResizeProbe({
      client: () => this.clientOf(apiKeyOf(args.target.credentials)),
      instances: this.args.instances,
      podSessionId: args.target.sandboxSessionId,
      shape: args.shape,
    })
  }

  async keepAlive(args: { target: SandboxTarget; until: number }): Promise<void> {
    const instanceId = await this.args.instances.find({
      podSessionId: args.target.sandboxSessionId,
    })
    if (instanceId === null) return
    await this.clientOf(apiKeyOf(args.target.credentials)).exec({ id: instanceId, command: 'true' })
  }

  async delete(args: { target: SandboxTarget }): Promise<void> {
    await removeAgent37Pod({
      client: this.clientOf(apiKeyOf(args.target.credentials)),
      instances: this.args.instances,
      podSessionId: args.target.sandboxSessionId,
      ...(this.args.log === undefined ? {} : { log: this.args.log }),
    })
  }

  async list(args: { credentials: SandboxCredentials }): Promise<readonly SandboxListing[]> {
    return listAgent37Instances({
      client: this.clientOf(apiKeyOf(args.credentials)),
      ...(this.args.log === undefined ? {} : { log: this.args.log }),
    })
  }
}
