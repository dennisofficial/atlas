import { EPodResizeProbe, type PodShape } from '@dltech/atlas-core'

import { WAKE_DEADLINE_MS } from '../wake-deadline'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type DaemonHello,
  type PodResizeOutcome,
  type SandboxCredentials,
  type SandboxListing,
  type SandboxTarget,
} from '../sandbox-provider'

import { verifyAgent37Daemon } from './agent37-daemon-verify'
import { listAgent37Instances, removeAgent37Pod, sleepAgent37Pod } from './agent37-instance-sweep'
import { agent37SleptForMsOf } from './agent37-lifecycle'
import { resizeAgent37Instance } from './agent37-resize'
import { agent37ResizeProbe } from './agent37-resize-state'
import { agent37DaemonToken } from './agent37-instances'
import type { Agent37SandboxProviderArgs } from './agent37-provider-args'
import { liveAgent37Client, type Agent37Client } from './agent37-client'
import { wakeAgent37Pod } from './agent37-wake-run'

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
      token: agent37DaemonToken({
        secret: this.args.daemonSecret,
        podSessionId: args.target.sandboxSessionId,
      }),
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
    return await wakeAgent37Pod({
      provider: this.args,
      wakeDeadlineMs: this.wakeDeadlineMs,
      target: args.target,
      signal: args.signal,
      ...(args.vcpus === undefined ? {} : { vcpus: args.vcpus }),
      ...(args.memoryGb === undefined ? {} : { memoryGb: args.memoryGb }),
      ...(args.diskGb === undefined ? {} : { diskGb: args.diskGb }),
      ensureDaemon: (daemon) => this.ensureDaemon(daemon),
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
