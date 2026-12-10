import { EPodResizeProbe, type PodShape } from '@dltech/atlas-core'

import {
  DAEMON_READY_DEADLINE_MS,
  daemonDeadlineFailureOf,
  withinDeadline,
  type DeadlineHold,
} from '../wake-deadline'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type DaemonHello,
  type PodResizeOutcome,
  type RetiredSandboxListing,
  type SandboxCredentials,
  type SandboxListing,
  type SandboxTarget,
} from '../sandbox-provider'

import { verifyAgent37Daemon } from './agent37-daemon-verify'
import {
  listAgent37Instances,
  listRetiredAgent37Instances,
  removeAgent37Pod,
  removeRetiredAgent37Instance,
  sleepAgent37Pod,
} from './agent37-instance-sweep'
import { agent37SleptForMsOf, sleepAgent37Instance } from './agent37-lifecycle'
import { resizeAgent37Instance } from './agent37-resize'
import { agent37ResizeProbe } from './agent37-resize-state'
import { agent37DaemonToken } from './agent37-instances'
import { AGENT37_NO_DEADLINE_MS } from './agent37-poll'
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
    const startedAt = Date.now()
    await withinDeadline({
      work: (signal, hold) =>
        this.ensureDaemon({
          target: args.target,
          client: this.clientOf(args.target.credentials.apiKey),
          instanceId,
          signal,
          hold,
          ...(args.hello === undefined ? {} : { hello: args.hello }),
        }),
      ms: this.daemonDeadlineMs,
      signal: args.signal,
      onDeadline: () => daemonDeadlineFailureOf({ instanceId, elapsedMs: Date.now() - startedAt }),
    })
  }

  private async ensureDaemon(args: {
    target: SandboxTarget
    client: Agent37Client
    instanceId: string
    signal: AbortSignal
    hold?: DeadlineHold | undefined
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
      // the withinDeadline around every caller owns the daemon deadline, so a second timer here
      // would race it and answer with a probe error instead of the daemon message
      budgetMs: AGENT37_NO_DEADLINE_MS,
      signal: args.signal,
      hold: args.hold,
      hello: args.hello,
      ...(this.args.log === undefined ? {} : { log: this.args.log }),
    })
  }

  private get daemonDeadlineMs(): number {
    return this.args.daemonDeadlineMs ?? DAEMON_READY_DEADLINE_MS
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

  override resizeState(args: {
    target: SandboxTarget
    shape: PodShape
    diskGb?: number | undefined
  }): Promise<EPodResizeProbe> {
    return agent37ResizeProbe({
      client: () => this.clientOf(args.target.credentials.apiKey),
      instances: this.args.instances,
      podSessionId: args.target.sandboxSessionId,
      shape: args.shape,
      diskGb: args.diskGb,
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

  override async listRetired(args: {
    credentials: SandboxCredentials
  }): Promise<readonly RetiredSandboxListing[]> {
    return listRetiredAgent37Instances({ client: this.clientOf(args.credentials.apiKey) })
  }

  override async sleepRetired(args: {
    credentials: SandboxCredentials
    instanceId: string
  }): Promise<void> {
    await sleepAgent37Instance({
      client: this.clientOf(args.credentials.apiKey),
      id: args.instanceId,
      ...(this.args.log === undefined ? {} : { log: this.args.log }),
    })
  }

  override async deleteRetired(args: {
    credentials: SandboxCredentials
    instanceId: string
  }): Promise<void> {
    await removeRetiredAgent37Instance({
      client: this.clientOf(args.credentials.apiKey),
      instanceId: args.instanceId,
      ...(this.args.log === undefined ? {} : { log: this.args.log }),
    })
  }
}
