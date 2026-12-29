import {
  latestResourceIn,
  loadedUnderCloudOf,
  messageOf,
  resourceFingerprintOf,
} from '@dltech/atlas-core'
import { ESpan, spanWith, type TracePort } from '@dltech/atlas-observability'
import type { PluginPodContext, PodResource } from '@dltech/atlas-plugin-sdk'

import { armOf, cloudStringOf, statusOf, versionsOf } from './plugin-resource-probes'
import { ELoadReason } from './plugin-resource-reason'
import { appendLoadedOf, loadedValueOf } from './plugin-resource-loads'
import { watchOf } from './plugin-resource-refresh'
import { resourcesOf } from './plugin-resource-state'

type Ctx = PluginPodContext

export const reloadOne = async (args: {
  ctx: Ctx
  trace: TracePort | undefined
  resource: PodResource<unknown>
  directory: string
  reason: ELoadReason
  sandboxReady?: Promise<void> | undefined
  onUnreached?: (() => void) | undefined
}): Promise<void> => {
  const watch = watchOf({ resource: args.resource, directory: args.directory })
  const [status, versions] = await Promise.all([
    spanWith(args.trace, {
      name: ESpan.ResourceStatus,
      run: () => statusOf({ ctx: args.ctx, watchIds: watch === undefined ? [] : [watch.id] }),
    }),
    spanWith(args.trace, {
      name: ESpan.ResourceVersions,
      run: () => versionsOf({ ctx: args.ctx, needed: args.resource.cloud !== undefined }),
    }),
  ])
  if (status.unreachable) {
    args.ctx.log(
      `plugin resource ${args.resource.name} left as it is: the sandbox did not answer the watch status call`,
    )
    args.onUnreached?.()
    return
  }
  let seq = watch === undefined ? undefined : status.seqs.get(watch.id)
  if (watch !== undefined && seq === undefined) {
    const reachable = await spanWith(args.trace, {
      name: ESpan.ResourceArm,
      fields: { resource: args.resource.name },
      run: () => armOf({ ctx: args.ctx, watchId: watch.id, watch: watch.spec }),
    })
    if (!reachable) {
      args.ctx.log(
        `plugin resource ${args.resource.name} left as it is: the sandbox did not answer the watch arm call`,
      )
      args.onUnreached?.()
      return
    }
    seq = 0
  }
  const cloud = cloudStringOf({ settings: args.resource.cloud, versions })
  const fingerprint = resourceFingerprintOf({
    instance: status.instance,
    seq,
    cloud,
    directory: args.directory,
  })
  const latestOf = () =>
    latestResourceIn({ state: resourcesOf(args.ctx), resource: args.resource.name })
  const before = latestOf()?.id
  const arrivedMeanwhile = (): boolean => {
    const latest = latestOf()
    if (latest === undefined || latest.id === before) return false
    return loadedUnderCloudOf({
      fingerprint: latest.fingerprint,
      cloud,
      directory: args.directory,
    })
  }
  try {
    const value = await spanWith(args.trace, {
      name: ESpan.ResourceLoad,
      fields: { resource: args.resource.name, phase: args.reason },
      run: () =>
        loadedValueOf({
          resource: args.resource,
          ctx: args.ctx,
          directory: args.directory,
          sandboxReady: args.sandboxReady,
        }),
    })
    await appendLoadedOf({
      ctx: args.ctx,
      trace: args.trace,
      resource: args.resource,
      value,
      fingerprint,
      superseded: () => args.reason === ELoadReason.Cloud && arrivedMeanwhile(),
    })
  } catch (failure) {
    args.ctx.log(`plugin resource ${args.resource.name} could not reload: ${messageOf(failure)}`)
  }
}
