import { messageOf, resourcesChangedBy, type ECloudSetting } from '@dltech/atlas-core'
import { EResourceRefresh, EResourceWait, type TracePort } from '@dltech/atlas-observability'
import type { PluginPodContext, PodResource } from '@dltech/atlas-plugin-sdk'

import { ResourceAdoptions } from './plugin-resource-adoptions'
import { AheadReloads } from './plugin-resource-ahead'
import { ELoadReason } from './plugin-resource-reason'
import { refresh, watchOf, type Adoption } from './plugin-resource-refresh'
import { reloadOne } from './plugin-resource-reload'
import type { SharedResources } from './plugin-resource-state'
import { ResourceTurn, type ResourceReload } from './plugin-resource-turn'
import { refreshSpanOf, spanWaitOf, type ResourceWait } from './plugin-resource-waits'

type Ctx = PluginPodContext

export type ReconnectWatch = (listener: (hello: { restart: boolean }) => void) => () => void

export type ResourceSyncArgs = {
  ctx: Ctx
  resources: readonly PodResource<unknown>[]
  directory(): string
  trace: TracePort | undefined
  shared: SharedResources | undefined
  reconnect: ReconnectWatch
  podReady(): boolean
  awaitBoundMs?: number | undefined
  signal?: AbortSignal | undefined
}

export class ResourceSync {
  private readonly args: ResourceSyncArgs
  private readonly turn: ResourceTurn
  private readonly running = new Map<string, Promise<void>>()
  private readonly ahead = new AheadReloads()
  private readonly queued = new Set<string>()
  private readonly notified = new Set<Promise<void>>()
  private readonly backgroundLoads = new Map<string, Promise<void>>()
  private readonly refreshLoads = new Map<string, Promise<void>>()
  private readonly adoptions: ResourceAdoptions
  private readonly offs: (() => void)[] = []
  private readonly waitOn: ResourceWait
  private initial: Promise<void> | undefined
  private refreshedIn: string | undefined
  private refreshing: Promise<void> | undefined
  private planned: Promise<void> | undefined
  private retryOnReady = false
  private retryQueued = false
  private helloDuringRound = false
  private started = false

  constructor(args: ResourceSyncArgs) {
    this.args = args
    this.waitOn = spanWaitOf(args.trace)
    this.adoptions = new ResourceAdoptions({ ctx: args.ctx, trace: args.trace })
    this.turn = new ResourceTurn({
      ctx: args.ctx,
      resources: args.resources,
      directory: () => this.args.directory(),
      trace: args.trace,
      shared: args.shared,
      podReady: () => this.args.podReady(),
      awaitBoundMs: args.awaitBoundMs,
      waitOn: (wait) => this.waitOn(wait),
      initialOf: () => this.initial ?? this.refreshStart(),
      plannedOf: () => (this.refreshing === undefined ? undefined : this.planned),
      refreshLoadOf: (name) => this.refreshLoads.get(name),
      backgroundLoadOf: (name) => this.backgroundLoads.get(name),
      adopt: (adoptions) => this.adopt(adoptions),
      reload: (reload) => this.reload(reload),
    })
    args.signal?.addEventListener('abort', () => this.stop(), { once: true })
  }

  start(): void {
    if (this.started) return
    this.started = true
    this.offs.push(
      this.args.ctx.onDaemonEvent((frame) => {
        if (frame.event.type !== 'watch.changed') return
        this.handleChanged(frame.event.watchId)
      }),
    )
    this.offs.push(this.args.reconnect((hello) => this.handleReady(hello)))
    this.initial = this.refreshStart(EResourceRefresh.Initial)
  }

  stop(): void {
    for (const off of this.offs.splice(0)) off()
    this.started = false
  }

  turnStart(): Promise<void> {
    return this.turn.start()
  }

  refreshInBackground(): void {
    void this.refreshStart()
  }

  followDirectory(): void {
    if (!this.started || this.refreshedIn === undefined) return
    if (this.refreshedIn === this.args.directory()) return
    this.refreshInBackground()
  }

  async reloadEdited(changed: readonly ECloudSetting[]): Promise<void> {
    const resources = resourcesChangedBy({ changed, resources: this.args.resources })
    await Promise.all(resources.map((resource) => this.reloadAfterRunning(resource)))
  }

  notifyEdited(changed: readonly ECloudSetting[]): void {
    if (!this.started || !this.args.podReady()) return
    const attempt: Promise<void> = this.reloadEdited(changed)
      .catch((failure: unknown) => {
        this.args.ctx.log(`plugin resources could not reload: ${messageOf(failure)}`)
      })
      .finally(() => {
        this.notified.delete(attempt)
      })
    this.notified.add(attempt)
  }

  async notifiedSettled(): Promise<void> {
    while (this.notified.size > 0) await Promise.all([...this.notified])
  }

  adopt(adoptions: readonly Adoption[]): Promise<ReadonlySet<string>> {
    return this.adoptions.adopt(adoptions)
  }

  async settled(): Promise<void> {
    for (;;) {
      const running = [...this.running.values()]
      if (this.refreshing !== undefined) running.push(this.refreshing)
      if (running.length === 0) return
      await this.waitOn({
        waitFor: EResourceWait.Settle,
        work: () => Promise.all(running.map((attempt) => attempt.catch(() => undefined))),
      })
    }
  }

  private handleReady(hello: { restart: boolean }): void {
    if (this.refreshing !== undefined) {
      this.helloDuringRound = true
      if (hello.restart) this.retryQueued = true
      return
    }
    if (!hello.restart && !this.retryOnReady) return
    this.retryOnReady = false
    void this.refreshStart(EResourceRefresh.Reconnect)
  }

  private retryRound(): void {
    const hello = this.helloDuringRound
    const restarted = this.retryQueued
    this.helloDuringRound = false
    this.retryQueued = false
    if (!restarted && !(hello && this.retryOnReady)) return
    this.retryOnReady = false
    void this.refreshStart(EResourceRefresh.Reconnect)
  }

  private refreshStart(reason?: EResourceRefresh): Promise<void> {
    const running = this.refreshing
    if (running !== undefined) return running
    let planned: () => void = () => undefined
    const decided = new Promise<void>((resolve) => {
      planned = resolve
    })
    this.planned = decided
    const directory = this.args.directory()
    this.refreshedIn = directory
    const attempt = refreshSpanOf({
      trace: this.args.trace,
      reason,
      work: () =>
        refresh({
          ctx: this.args.ctx,
          resources: this.args.resources,
          projectDirectory: directory,
          trace: this.args.trace,
          shared: this.args.shared,
          adopt: (adoptions) => this.adopt(adoptions),
          armAhead: reason !== undefined,
          loadingOf: (resource) =>
            this.backgroundLoads.has(resource) || this.ahead.passOver(resource),
          onBackground: (background) => this.trackBackground(background),
          onLoad: (load) => this.trackRefreshLoad(load),
          onPlanned: planned,
          onUnreached: () => {
            this.retryOnReady = true
          },
        }),
    })
      .catch((failure: unknown) => {
        this.args.ctx.log(`plugin resources could not refresh: ${messageOf(failure)}`)
      })
      .finally(() => {
        planned()
        this.refreshing = undefined
        this.retryRound()
      })
    this.refreshing = attempt
    return attempt
  }

  private trackBackground(args: { resource: string; loading: Promise<void> }): void {
    const tracked = args.loading.finally(() => {
      if (this.backgroundLoads.get(args.resource) !== tracked) return
      this.backgroundLoads.delete(args.resource)
      this.reloadQueued(args.resource)
    })
    this.backgroundLoads.set(args.resource, tracked)
  }

  private trackRefreshLoad(args: { resource: string; loading: Promise<void> }): void {
    const tracked = args.loading
      .catch(() => undefined)
      .finally(() => {
        if (this.refreshLoads.get(args.resource) !== tracked) return
        this.refreshLoads.delete(args.resource)
      })
    this.refreshLoads.set(args.resource, tracked)
  }

  private busyOf(name: string): boolean {
    return this.running.has(name) || this.backgroundLoads.has(name)
  }

  private handleChanged(watchId: string): void {
    const directory = this.args.directory()
    for (const resource of this.args.resources) {
      const watch = watchOf({ resource, directory })
      if (watch === undefined || watch.id !== watchId) continue
      if (this.busyOf(resource.name)) {
        this.queued.add(resource.name)
        continue
      }
      void this.reload({ resource, directory, reason: ELoadReason.Changed })
    }
  }

  private reloadQueued(name: string): void {
    if (!this.queued.delete(name)) return
    if (this.running.has(name)) {
      this.queued.add(name)
      return
    }
    const resource = this.args.resources.find((each) => each.name === name)
    if (resource === undefined) return
    void this.reload({ resource, directory: this.args.directory(), reason: ELoadReason.Changed })
  }

  private async reloadAfterRunning(resource: PodResource<unknown>): Promise<void> {
    const running = this.running.get(resource.name)
    if (running !== undefined) await running.catch(() => undefined)
    await this.reload({ resource, directory: this.args.directory(), reason: ELoadReason.Edited })
  }

  private reload(args: ResourceReload): Promise<void> {
    const name = args.resource.name
    const running = this.running.get(name)
    if (running !== undefined) return running
    if (args.aheadOfSandbox === true) this.ahead.begin(name)
    const attempt = this.reloadNow(args).finally(() => {
      this.running.delete(name)
      if (this.ahead.end(name).passedOver) this.handleReady({ restart: true })
      this.reloadQueued(name)
    })
    this.running.set(name, attempt)
    return attempt
  }

  private async reloadNow(args: ResourceReload): Promise<void> {
    const planned = this.refreshing === undefined ? undefined : this.planned
    const refreshed = this.refreshLoads.get(args.resource.name)
    if (planned !== undefined && args.aheadOfSandbox !== true) await planned.catch(() => undefined)
    if (refreshed !== undefined) await refreshed.catch(() => undefined)
    const background = this.backgroundLoads.get(args.resource.name)
    if (background !== undefined) await background.catch(() => undefined)
    await reloadOne({
      ctx: this.args.ctx,
      trace: this.args.trace,
      resource: args.resource,
      directory: this.args.directory(),
      reason: args.reason,
      sandboxReady: planned,
      onUnreached: () => {
        this.retryOnReady = true
      },
    })
  }
}
