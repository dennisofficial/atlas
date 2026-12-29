import {
  latestResourceIn,
  messageOf,
  repeatsAnnouncedIn,
  repeatsResourceIn,
  type ResourcesViewState,
} from '@dltech/atlas-core'
import { ESpan, spanWith, type TracePort } from '@dltech/atlas-observability'
import type { PluginPodContext, PodResource } from '@dltech/atlas-plugin-sdk'

import type { ELoadReason } from './plugin-resource-reason'
import { resourcesOf } from './plugin-resource-state'

type Ctx = PluginPodContext

type Appended = Parameters<PluginPodContext['append']>[0][number]

export type Loadable = {
  readonly resource: PodResource<unknown>
  readonly fingerprint: string
  readonly reason: ELoadReason
}

const loaded = new WeakMap<object, Map<string, { id: string; fingerprint: string }>>()

const loadedOf = (ctx: Ctx): Map<string, { id: string; fingerprint: string }> => {
  const scope = ctx.runtime ?? ctx
  let state = loaded.get(scope)
  if (state === undefined) {
    state = new Map()
    loaded.set(scope, state)
  }
  return state
}

const recording = new WeakMap<object, Map<string, Promise<void>>>()

const inRecordOrder = (args: {
  ctx: Ctx
  resources: readonly string[]
  work: () => Promise<void>
}): Promise<void> => {
  let byResource = recording.get(args.ctx)
  if (byResource === undefined) {
    byResource = new Map()
    recording.set(args.ctx, byResource)
  }
  const chain = byResource
  const before = args.resources.flatMap((resource) => {
    const previous = chain.get(resource)
    return previous === undefined ? [] : [previous]
  })
  const run = Promise.all(before).then(args.work)
  const settled = run.catch(() => undefined)
  for (const resource of args.resources) chain.set(resource, settled)
  void settled.then(() => {
    for (const resource of args.resources) {
      if (chain.get(resource) === settled) chain.delete(resource)
    }
  })
  return run
}

export const loadedFingerprintOf = (args: {
  ctx: Ctx
  state: ResourcesViewState
  resource: string
}): string | undefined => {
  const latest = latestResourceIn({ state: args.state, resource: args.resource })
  if (latest === undefined) return undefined
  const known = loadedOf(args.ctx).get(`${latest.threadId}:${args.resource}`)
  return known?.id === latest.id ? known.fingerprint : latest.fingerprint
}

export const draftsOf = <T>(args: {
  resource: PodResource<T>
  ctx: Ctx
  value: T
  fingerprint: string
}): Appended[] => {
  const state = resourcesOf(args.ctx)
  const repeated = repeatsResourceIn({
    state,
    resource: args.resource.name,
    fingerprint: args.fingerprint,
    value: args.value,
  })
  return [
    ...(repeated
      ? []
      : [
          {
            type: 'resource-loaded' as const,
            resource: args.resource.name,
            fingerprint: args.fingerprint,
            value: args.value,
          },
        ]),
    ...(args.resource.announce?.(args.value, args.ctx) ?? []).filter(
      (draft) => !repeatsAnnouncedIn({ state, draft }),
    ),
  ]
}

export const loadedValueOf = async <T>(args: {
  resource: PodResource<T>
  ctx: Ctx
  directory: string
  sandboxReady?: Promise<void> | undefined
}): Promise<T> => {
  const value = await args.resource.load({
    ctx: args.ctx,
    directory: args.directory,
    sandboxReady: args.sandboxReady,
  })
  const parsed = args.resource.schema.safeParse(value)
  if (!parsed.success) {
    throw new Error(`${args.resource.name} loaded a value its own schema refused`)
  }
  return parsed.data
}

const appendOf = async (args: {
  ctx: Ctx
  trace: TracePort | undefined
  drafts: readonly Appended[]
}): Promise<void> => {
  if (args.drafts.length === 0) return
  await spanWith(args.trace, {
    name: ESpan.ResourceAppend,
    fields: { drafts: args.drafts.length },
    run: () => args.ctx.append(args.drafts),
  })
}

export const appendReloadedOf = <T>(args: {
  ctx: Ctx
  trace: TracePort | undefined
  resource: PodResource<T>
  value: T
  fingerprint: string
}): Promise<void> =>
  inRecordOrder({
    ctx: args.ctx,
    resources: [args.resource.name],
    work: () => appendOf({ ctx: args.ctx, trace: args.trace, drafts: draftsOf(args) }),
  })

export type LoadedValue = {
  readonly resource: PodResource<unknown>
  readonly value: unknown
  readonly fingerprint: string
}

const noteLoaded = (args: { ctx: Ctx; loaded: LoadedValue }): void => {
  const name = args.loaded.resource.name
  const latest = latestResourceIn({ state: resourcesOf(args.ctx), resource: name })
  if (latest === undefined) return
  loadedOf(args.ctx).set(`${latest.threadId}:${name}`, {
    id: latest.id,
    fingerprint: args.loaded.fingerprint,
  })
}

export const appendAllLoadedOf = (args: {
  ctx: Ctx
  trace: TracePort | undefined
  loaded: readonly LoadedValue[]
  superseded?: (() => boolean) | undefined
}): Promise<void> =>
  inRecordOrder({
    ctx: args.ctx,
    resources: args.loaded.map((loaded) => loaded.resource.name),
    work: async () => {
      if (args.superseded?.() === true) return
      const drafts = args.loaded.flatMap((loaded) => draftsOf({ ...loaded, ctx: args.ctx }))
      await appendOf({ ctx: args.ctx, trace: args.trace, drafts })
      for (const loaded of args.loaded) noteLoaded({ ctx: args.ctx, loaded })
    },
  })

export const appendLoadedOf = (
  args: LoadedValue & {
    ctx: Ctx
    trace: TracePort | undefined
    superseded?: (() => boolean) | undefined
  },
): Promise<void> =>
  appendAllLoadedOf({
    ctx: args.ctx,
    trace: args.trace,
    superseded: args.superseded,
    loaded: [{ resource: args.resource, value: args.value, fingerprint: args.fingerprint }],
  })

const loadAndAppendOf = async (args: {
  ctx: Ctx
  trace: TracePort | undefined
  entry: Loadable
  directory: string
}): Promise<void> => {
  const value = await loadedValueOf({
    resource: args.entry.resource,
    ctx: args.ctx,
    directory: args.directory,
  })
  await appendLoadedOf({
    ctx: args.ctx,
    trace: args.trace,
    resource: args.entry.resource,
    value,
    fingerprint: args.entry.fingerprint,
  })
}

export const loadOf = async (args: {
  ctx: Ctx
  trace: TracePort | undefined
  entry: Loadable
  directory: string
}): Promise<void> => {
  try {
    const value = await spanWith(args.trace, {
      name: ESpan.ResourceLoad,
      fields: { resource: args.entry.resource.name, phase: args.entry.reason },
      run: () =>
        loadedValueOf({ resource: args.entry.resource, ctx: args.ctx, directory: args.directory }),
    })
    await appendLoadedOf({
      ctx: args.ctx,
      trace: args.trace,
      resource: args.entry.resource,
      value,
      fingerprint: args.entry.fingerprint,
    })
  } catch (failure) {
    args.ctx.log(
      `plugin resource ${args.entry.resource.name} could not load: ${messageOf(failure)}`,
    )
  }
}

export const startInBackground = (args: {
  ctx: Ctx
  trace: TracePort | undefined
  entry: Loadable
  directory: string
}): Promise<void> =>
  spanWith(args.trace, {
    name: ESpan.ResourceLoad,
    fields: { resource: args.entry.resource.name, phase: args.entry.reason },
    run: () => loadAndAppendOf(args),
  }).catch((failure: unknown) => {
    args.ctx.log(
      `plugin resource ${args.entry.resource.name} could not load in the background: ${messageOf(failure)}`,
    )
  })
