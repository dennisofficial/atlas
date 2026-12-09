import { HookChain, type HookChainArgs, type ToolRegistry } from '@dltech/atlas-agent'
import { projectDirectoryOfState } from '@dltech/atlas-core'
import { mergeHooks, type PluginPodContext } from '@dltech/atlas-plugin-sdk'

import type { CloudSyncHooks } from './cloud-sync-hook'
import { deferredListingHook } from './deferred-listing'
import { todayHook } from './today-hook'
import { MirrorPlanHook } from './plan-mirror'
import {
  pluginResourcesClosedHook,
  pluginResourcesFollowHook,
  pluginResourcesHook,
  pluginResourcesNotifiedHook,
} from './plugin-resources'
import { pluginResourcesEditedHook } from './plugin-resource-edits'
import { ResourceSync } from './plugin-resource-sync'
import type { SharedResources } from './plugin-resource-state'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

export const podReadyOf = (runtime: SessionRuntime): boolean =>
  (runtime.workspaceGate?.settled ?? 'prepared') === 'prepared' && runtime.remoteCalls.linked()

export const runtimeHasHooks = (runtime: SessionRuntime): boolean =>
  runtime.plugins !== undefined ||
  runtime.hooks !== undefined ||
  runtime.syncCloud !== undefined ||
  runtime.mountCheckout !== undefined

export const hostHooksOf = (args: {
  tools: Pick<ToolRegistry, 'declarations' | 'find'>
  cloudSync?: CloudSyncHooks | undefined
}): HookChainArgs => ({
  beforeTurn: [
    ...(args.cloudSync === undefined ? [] : [args.cloudSync.beforeTurn]),
    deferredListingHook({ declarations: () => args.tools.declarations() }),
    todayHook(),
  ],
  afterTool: [
    new MirrorPlanHook(),
    ...(args.cloudSync === undefined
      ? []
      : args.cloudSync.afterTool((name) => args.tools.find(name))),
  ],
})

export const resourceSyncOf = (args: {
  runtime: SessionRuntime
  ctx: PluginPodContext
  record: SessionRecord
  signal: AbortSignal
  shared?: SharedResources | undefined
}): ResourceSync | undefined => {
  const resources = args.runtime.plugins?.pod.resources ?? []
  if (resources.length === 0) return undefined
  const sync: ResourceSync = new ResourceSync({
    ctx: args.ctx,
    resources,
    directory: () =>
      projectDirectoryOfState({
        state: args.record.eventCache().loopState(),
        launchDirectory: args.runtime.launchDirectory,
      }),
    trace: args.runtime.trace,
    shared: args.shared,
    podReady: () => podReadyOf(args.runtime),
    reconnect: (listener) =>
      args.runtime.remoteCalls.onReady((hello) => {
        listener({ restart: hello.restart })
      }),
    signal: args.signal,
  })
  if (!args.signal.aborted) sync.start()
  return sync
}

export const pluginHooksOf = (args: {
  runtime: SessionRuntime
  ctx: PluginPodContext
  tools: Pick<ToolRegistry, 'declarations' | 'find'>
  sync?: ResourceSync | undefined
  cloudSync?: CloudSyncHooks | undefined
}): HookChain => {
  const { plugins, hooks: session } = args.runtime
  const host = hostHooksOf({ tools: args.tools, cloudSync: args.cloudSync })
  if (plugins === undefined) {
    const merged = mergeHooks([host, session ?? {}])
    return new HookChain({
      ...merged,
      ...(args.runtime.trace === undefined ? {} : { trace: args.runtime.trace }),
    })
  }

  const plugin = plugins.pod.hooks(args.ctx)
  const resources = args.sync === undefined ? [] : [pluginResourcesHook({ sync: args.sync })]
  const followed = args.sync === undefined ? [] : [pluginResourcesFollowHook({ sync: args.sync })]
  const closed = args.sync === undefined ? [] : [pluginResourcesClosedHook({ sync: args.sync })]
  const edited =
    args.sync === undefined
      ? []
      : [pluginResourcesEditedHook({ sync: args.sync, find: (name) => args.tools.find(name) })]
  const notified = args.sync === undefined ? [] : [pluginResourcesNotifiedHook({ sync: args.sync })]
  const merged = mergeHooks([host, session ?? {}, plugin])
  return new HookChain({
    ...merged,
    beforeTurn: [...resources, ...(merged.beforeTurn ?? [])],
    beforeStep: [...followed, ...(merged.beforeStep ?? [])],
    afterTool: [...edited, ...notified, ...(merged.afterTool ?? [])],
    afterTurn: [...closed, ...(merged.afterTurn ?? [])],
    trace: args.runtime.trace,
    onMishap: (mishap) => args.ctx.log(`hook ${mishap.label} ${mishap.kind}: ${mishap.detail}`),
  })
}
