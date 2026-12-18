import {
  EMPTY_RESOURCES_VIEW,
  latestResourceIn,
  resourceFingerprintOf,
  type ResourcesViewState,
} from '@dltech/atlas-core'
import { ESpan, spanWith, type TracePort } from '@dltech/atlas-observability'
import type { ECloudSetting, PluginPodContext, PodResource } from '@dltech/atlas-plugin-sdk'

import { armAhead, armedOf, type Arms, type Watch } from './plugin-resource-arms'
import { loadedFingerprintOf, loadOf, startInBackground } from './plugin-resource-loads'
import { cloudStringOf, statusOf, versionsOf, watchIdOf } from './plugin-resource-probes'
import { ELoadReason, reasonOf } from './plugin-resource-reason'
import { resourcesOf, type SharedResources } from './plugin-resource-state'

export const RELOADED = 'reloaded'

type Ctx = PluginPodContext

type Entry = { readonly resource: PodResource<unknown>; readonly watch: Watch | undefined }

type Candidate = Entry & {
  readonly cloud: string
  readonly seq: number | undefined
  readonly reason: ELoadReason
}

type Prepared = Candidate & { readonly fingerprint: string }

export type Adoption = {
  readonly resource: PodResource<unknown>
  readonly fingerprint: string
  readonly value: unknown
}

export type Adopt = (adoptions: readonly Adoption[]) => Promise<ReadonlySet<string>>

export const watchOf = (args: {
  resource: PodResource<unknown>
  directory: string
}): Watch | undefined => {
  const spec = args.resource.watch?.(args.directory)
  return spec === undefined ? undefined : { spec, id: watchIdOf(spec) }
}

const staleOf = (args: {
  ctx: Ctx
  entries: readonly Entry[]
  state: ResourcesViewState
  instance: string
  seqs: ReadonlyMap<string, number>
  versions: Readonly<Record<ECloudSetting, string>>
  directory: string
}): Candidate[] =>
  args.entries.flatMap((entry) => {
    const seq = entry.watch === undefined ? undefined : args.seqs.get(entry.watch.id)
    const latest = latestResourceIn({ state: args.state, resource: entry.resource.name })
    const cloud = cloudStringOf({ settings: entry.resource.cloud, versions: args.versions })
    const fingerprint = resourceFingerprintOf({
      instance: args.instance,
      seq,
      cloud,
      directory: args.directory,
    })
    const settled =
      latest !== undefined &&
      loadedFingerprintOf({ ctx: args.ctx, state: args.state, resource: entry.resource.name }) ===
        fingerprint &&
      (entry.watch === undefined || seq !== undefined)
    const staledByValue = latest !== undefined && entry.resource.stale?.(latest.value) === true
    if (settled && !staledByValue) return []
    return [
      {
        ...entry,
        cloud,
        seq,
        reason: reasonOf({ latest, staledByValue, instance: args.instance, seq }),
      },
    ]
  })

const sharedValueOf = (args: {
  ctx: Ctx
  resource: PodResource<unknown>
  state: ResourcesViewState
  fingerprint: string
  live: boolean
}): { value: unknown } | undefined => {
  if (!args.live) return undefined
  const latest = latestResourceIn({ state: args.state, resource: args.resource.name })
  if (latest === undefined) return undefined
  if (
    loadedFingerprintOf({ ctx: args.ctx, state: args.state, resource: args.resource.name }) !==
    args.fingerprint
  )
    return undefined
  const parsed = args.resource.schema.safeParse(latest.value)
  if (!parsed.success) return undefined
  if (args.resource.stale?.(parsed.data) === true) return undefined
  return { value: parsed.data }
}

const adoptionOf = (args: {
  ctx: Ctx
  candidate: Candidate
  shared: ResourcesViewState
  instance: string
  directory: string
}): Adoption | undefined => {
  const known = resourceFingerprintOf({
    instance: args.instance,
    seq: args.candidate.seq,
    cloud: args.candidate.cloud,
    directory: args.directory,
  })
  const snapshot = sharedValueOf({
    ctx: args.ctx,
    resource: args.candidate.resource,
    state: args.shared,
    fingerprint: known,
    live: args.candidate.watch === undefined || args.candidate.seq !== undefined,
  })
  if (snapshot === undefined) return undefined
  return { resource: args.candidate.resource, fingerprint: known, value: snapshot.value }
}

const adoptedOf = async (args: {
  ctx: Ctx
  adopt: Adopt
  candidates: readonly Candidate[]
  shared: ResourcesViewState
  instance: string
  directory: string
}): Promise<ReadonlySet<string>> => {
  const adoptions = args.candidates.flatMap((candidate) => {
    const adoption = adoptionOf({ ...args, candidate })
    return adoption === undefined ? [] : [adoption]
  })
  if (adoptions.length === 0) return new Set()
  return args.adopt(adoptions)
}

const workOf = async (args: {
  ctx: Ctx
  trace: TracePort | undefined
  candidate: Candidate
  instance: string
  directory: string
  armed: Arms
  unreached: { value: boolean }
  onUnreached: () => void
}): Promise<void> => {
  const { candidate } = args
  const watch = candidate.watch
  if (watch !== undefined && candidate.seq === undefined) {
    const reachable = await armedOf({
      ctx: args.ctx,
      trace: args.trace,
      watch,
      resource: candidate.resource.name,
      armed: args.armed,
    })
    if (!reachable) {
      args.unreached.value = true
      args.onUnreached()
      return
    }
  }
  if (args.unreached.value) return
  const seq = watch === undefined ? candidate.seq : (candidate.seq ?? 0)
  const entry: Prepared = {
    ...candidate,
    seq,
    fingerprint: resourceFingerprintOf({
      instance: args.instance,
      seq,
      cloud: candidate.cloud,
      directory: args.directory,
    }),
  }
  if (candidate.resource.background === true) {
    await startInBackground({ ctx: args.ctx, trace: args.trace, entry, directory: args.directory })
    return
  }
  await loadOf({
    ctx: args.ctx,
    trace: args.trace,
    entry,
    directory: args.directory,
  })
}

export const refresh = async (args: {
  ctx: Ctx
  resources: readonly PodResource<unknown>[]
  projectDirectory: string
  trace: TracePort | undefined
  shared: SharedResources | undefined
  adopt: Adopt
  armAhead?: boolean | undefined
  loadingOf?: ((resource: string) => boolean) | undefined
  onBackground?: ((background: { resource: string; loading: Promise<void> }) => void) | undefined
  onLoad?: ((load: { resource: string; loading: Promise<void> }) => void) | undefined
  onPlanned?: (() => void) | undefined
  onUnreached?: (() => void) | undefined
}): Promise<void> => {
  const { ctx, resources, projectDirectory, trace, shared } = args
  const entries: Entry[] = resources.map((resource) => ({
    resource,
    watch: watchOf({ resource, directory: projectDirectory }),
  }))
  const watchIds = [
    ...new Set(entries.flatMap((entry) => (entry.watch === undefined ? [] : [entry.watch.id]))),
  ]
  const armed: Arms = new Map()
  const statusRead = spanWith(trace, {
    name: ESpan.ResourceStatus,
    run: () => statusOf({ ctx, watchIds }),
  })
  const versionsRead = spanWith(trace, {
    name: ESpan.ResourceVersions,
    run: () =>
      versionsOf({ ctx, needed: resources.some((resource) => resource.cloud !== undefined) }),
  })
  if (args.armAhead === true) {
    armAhead({
      ctx,
      trace,
      entries,
      armed,
      recorded: [resourcesOf(ctx), shared?.() ?? EMPTY_RESOURCES_VIEW],
    })
  }
  const [status, versions] = await Promise.all([statusRead, versionsRead])
  if (status.unreachable) {
    ctx.log('plugin resources left as they are: the sandbox did not answer the watch status call')
    args.onUnreached?.()
    return
  }
  const candidates = staleOf({
    ctx,
    entries,
    state: resourcesOf(ctx),
    instance: status.instance,
    seqs: status.seqs,
    versions,
    directory: projectDirectory,
  })
  const adopted =
    shared === undefined
      ? new Set<string>()
      : await adoptedOf({
          ctx,
          adopt: args.adopt,
          candidates,
          shared: shared(),
          instance: status.instance,
          directory: projectDirectory,
        })
  const loadable = candidates.filter((candidate) => !adopted.has(candidate.resource.name))

  const unreached = { value: false }
  const awaited: Promise<void>[] = []
  for (const candidate of loadable) {
    if (candidate.resource.background !== true) continue
    if (args.loadingOf?.(candidate.resource.name) === true) continue
    const loading = workOf({
      ctx,
      trace,
      candidate,
      instance: status.instance,
      directory: projectDirectory,
      armed,
      unreached,
      onUnreached: () => args.onUnreached?.(),
    })
    args.onBackground?.({ resource: candidate.resource.name, loading })
  }
  for (const candidate of loadable) {
    if (candidate.resource.background === true) continue
    const loading = workOf({
      ctx,
      trace,
      candidate,
      instance: status.instance,
      directory: projectDirectory,
      armed,
      unreached,
      onUnreached: () => args.onUnreached?.(),
    })
    args.onLoad?.({ resource: candidate.resource.name, loading })
    awaited.push(loading)
  }
  args.onPlanned?.()
  await Promise.all(awaited)
}
