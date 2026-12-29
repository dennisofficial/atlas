import { latestResourceIn, loadedUnderCloudOf, type ResourcesViewState } from '@dltech/atlas-core'
import { EResourceWait, ESpan, spanWith, type TracePort } from '@dltech/atlas-observability'
import type { ECloudSetting, PluginPodContext, PodResource } from '@dltech/atlas-plugin-sdk'

import type { Adopt } from './plugin-resource-refresh'
import { cloudStringOf, versionsKnownOf, versionsOf } from './plugin-resource-probes'
import { ELoadReason } from './plugin-resource-reason'
import { resourcesOf, type SharedResources } from './plugin-resource-state'
import type { ResourceWait } from './plugin-resource-waits'

type Ctx = PluginPodContext

export const AWAITED_BACKGROUND_BOUND_MS = 5_000

type Versions = Readonly<Record<ECloudSetting, string>>

export type ResourceReload = {
  resource: PodResource<unknown>
  directory: string
  reason: ELoadReason
  aheadOfSandbox?: boolean | undefined
}

const loadsAheadOfSandbox = (resource: PodResource<unknown>): boolean =>
  resource.awaitsCloudChange === true && resource.watch === undefined

const recordedOf = (args: {
  state: ResourcesViewState
  resource: PodResource<unknown>
}): boolean => {
  if (args.resource.background === true) return true
  const latest = latestResourceIn({ state: args.state, resource: args.resource.name })
  if (latest === undefined) return false
  const parsed = args.resource.schema.safeParse(latest.value)
  return parsed.success && args.resource.stale?.(parsed.data) !== true
}

export type ResourceTurnArgs = {
  ctx: Ctx
  resources: readonly PodResource<unknown>[]
  directory(): string
  trace: TracePort | undefined
  shared: SharedResources | undefined
  podReady(): boolean
  awaitBoundMs?: number | undefined
  waitOn: ResourceWait
  initialOf(): Promise<void> | undefined
  plannedOf(): Promise<void> | undefined
  refreshLoadOf(name: string): Promise<void> | undefined
  backgroundLoadOf(name: string): Promise<void> | undefined
  adopt: Adopt
  reload(args: ResourceReload): Promise<void>
}

export class ResourceTurn {
  private readonly args: ResourceTurnArgs

  constructor(args: ResourceTurnArgs) {
    this.args = args
  }

  async start(): Promise<void> {
    const versions = await this.versionsForTurn()
    const waiting = await this.adoptMissing({ versions })
    if (waiting.length > 0) {
      await this.args.waitOn({
        waitFor: EResourceWait.InitialRefresh,
        work: async () => {
          await this.args.initialOf()
        },
      })
      return
    }
    await this.reloadCloudChanged({ versions })
  }

  private recordedOf(resource: PodResource<unknown>): boolean {
    return recordedOf({ state: resourcesOf(this.args.ctx), resource })
  }

  private missingOf(): PodResource<unknown>[] {
    return this.args.resources.filter((resource) => !this.recordedOf(resource))
  }

  private async versionsForTurn(): Promise<Versions> {
    if (!this.args.resources.some((resource) => resource.cloud !== undefined)) {
      return versionsOf({ ctx: this.args.ctx, needed: false })
    }
    return spanWith(this.args.trace, {
      name: ESpan.ResourceVersions,
      run: () => versionsOf({ ctx: this.args.ctx, needed: true }),
    })
  }

  private async adoptMissing(args: { versions: Versions }): Promise<PodResource<unknown>[]> {
    const missing = this.missingOf()
    if (missing.length === 0) return []
    if (this.args.shared === undefined) return missing
    const shared = this.args.shared()
    const adoptions = missing.flatMap((resource) => {
      const snapshot = this.adoptedOf({ state: shared, resource, versions: args.versions })
      return snapshot === undefined ? [] : [{ resource, ...snapshot }]
    })
    const adopted = adoptions.length === 0 ? new Set<string>() : await this.args.adopt(adoptions)
    return missing.filter((resource) => !adopted.has(resource.name))
  }

  private adoptedOf(args: {
    state: ResourcesViewState
    resource: PodResource<unknown>
    versions: Versions
  }): { fingerprint: string; value: unknown } | undefined {
    const latest = latestResourceIn({ state: args.state, resource: args.resource.name })
    if (latest === undefined) return undefined
    const cloud = cloudStringOf({ settings: args.resource.cloud, versions: args.versions })
    const under = loadedUnderCloudOf({
      fingerprint: latest.fingerprint,
      cloud,
      directory: this.args.directory(),
    })
    if (!under) return undefined
    const parsed = args.resource.schema.safeParse(latest.value)
    if (!parsed.success) return undefined
    if (args.resource.stale?.(parsed.data) === true) return undefined
    return { fingerprint: latest.fingerprint, value: parsed.data }
  }

  private async reloadCloudChanged(args: { versions: Versions }): Promise<void> {
    const cloud = this.args.resources.filter((resource) => resource.cloud !== undefined)
    if (cloud.length === 0) return
    if (!versionsKnownOf(args.versions)) return
    const changed = cloud.filter((resource) =>
      this.cloudChangedOf({ resource, versions: args.versions }),
    )
    const bounded: { resource: PodResource<unknown>; load: Promise<void> }[] = []
    for (const resource of changed) {
      if (resource.background !== true) continue
      const settled = this.reloadWhenSettled({ resource, versions: args.versions })
      if (resource.awaitsCloudChange !== true) {
        void settled
        continue
      }
      bounded.push({ resource, load: settled.catch(() => undefined) })
    }
    const awaited = changed.filter((resource) => resource.background !== true)
    for (const resource of awaited) {
      if (!this.args.podReady()) {
        void this.reloadWhenSettled({ resource, versions: args.versions })
        continue
      }
      await this.args.waitOn({
        waitFor: EResourceWait.ChangedResource,
        resource: resource.name,
        work: () => this.reloadWhenSettled({ resource, versions: args.versions }),
      })
    }
    for (const { resource, load } of bounded) {
      await this.args.waitOn({
        waitFor: EResourceWait.ChangedResource,
        resource: resource.name,
        work: () => this.boundedOf(load),
      })
    }
  }

  private async boundedOf(load: Promise<void>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const expired = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.args.awaitBoundMs ?? AWAITED_BACKGROUND_BOUND_MS)
    })
    try {
      await Promise.race([load, expired])
    } finally {
      clearTimeout(timer)
    }
  }

  private async reloadWhenSettled(args: {
    resource: PodResource<unknown>
    versions: Versions
  }): Promise<void> {
    const planned = loadsAheadOfSandbox(args.resource) ? undefined : this.args.plannedOf()
    if (planned !== undefined) await planned.catch(() => undefined)
    if (args.resource.background === true) {
      const background = this.args.backgroundLoadOf(args.resource.name)
      if (background !== undefined) await background.catch(() => undefined)
    } else {
      const refreshed = this.args.refreshLoadOf(args.resource.name)
      if (refreshed !== undefined) await refreshed.catch(() => undefined)
    }
    if (!this.cloudChangedOf(args)) return
    await this.reloadOf(args.resource)
  }

  private reloadOf(resource: PodResource<unknown>): Promise<void> {
    return this.args.reload({
      resource,
      directory: this.args.directory(),
      reason: ELoadReason.Cloud,
      aheadOfSandbox: loadsAheadOfSandbox(resource),
    })
  }

  private cloudChangedOf(args: { resource: PodResource<unknown>; versions: Versions }): boolean {
    const latest = latestResourceIn({
      state: resourcesOf(this.args.ctx),
      resource: args.resource.name,
    })
    if (latest === undefined) return false
    return !loadedUnderCloudOf({
      fingerprint: latest.fingerprint,
      cloud: cloudStringOf({ settings: args.resource.cloud, versions: args.versions }),
      directory: this.args.directory(),
    })
  }
}
