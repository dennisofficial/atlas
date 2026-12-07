import { latestResourceIn, type ResourcesViewState } from '@dltech/atlas-core'
import { ESpan, spanWith, type TracePort } from '@dltech/atlas-observability'
import type { PluginPodContext, PodResource, ResourceWatch } from '@dltech/atlas-plugin-sdk'

import { armOf } from './plugin-resource-probes'

type Ctx = PluginPodContext

export type Watch = { readonly spec: ResourceWatch; readonly id: string }

export type Arms = Map<string, Promise<boolean>>

export const armedOf = (args: {
  ctx: Ctx
  trace: TracePort | undefined
  watch: Watch
  resource: string
  armed: Arms
}): Promise<boolean> => {
  const running = args.armed.get(args.watch.id)
  if (running !== undefined) return running
  const attempt = spanWith(args.trace, {
    name: ESpan.ResourceArm,
    fields: { resource: args.resource },
    run: () => armOf({ ctx: args.ctx, watchId: args.watch.id, watch: args.watch.spec }),
  })
  args.armed.set(args.watch.id, attempt)
  return attempt
}

export const armAhead = (args: {
  ctx: Ctx
  trace: TracePort | undefined
  entries: readonly { readonly resource: PodResource<unknown>; readonly watch: Watch | undefined }[]
  armed: Arms
  recorded: readonly ResourcesViewState[]
}): void => {
  for (const entry of args.entries) {
    if (entry.watch === undefined) continue
    const name = entry.resource.name
    if (args.recorded.some((state) => latestResourceIn({ state, resource: name }) !== undefined)) {
      continue
    }
    void armedOf({
      ctx: args.ctx,
      trace: args.trace,
      watch: entry.watch,
      resource: entry.resource.name,
      armed: args.armed,
    })
  }
}
