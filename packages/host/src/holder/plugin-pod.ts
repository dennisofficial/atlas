import { HookChain, ToolRegistry, withDiscoveryTools } from '@dltech/atlas-agent'
import type { ThreadId } from '@dltech/atlas-core'
import {
  mergeHooks,
  type PluginPodContext,
  type PodCrew,
  type PodSlash,
} from '@dltech/atlas-plugin-sdk'

import { cloudSyncHooksOf, type CloudSyncHooks } from './cloud-sync-hook'
import { ComposedPodRegistry } from './composed-registry'
import type { HeldSessionDeps } from './held-session-deps'
import { hostHooksOf, pluginHooksOf, podReadyOf, resourceSyncOf } from './plugin-hooks'
import { watchDaemonReady } from './plugin-ready'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'
import { podAppendOf } from './pod-append'
import { pluginPodContextsOf } from './plugin-contexts'
import type { InFlightSteps } from '../calls/step-detach'

export {
  pluginPodContextOf,
  pluginPodContextsOf,
  type PluginPodContexts,
  type PluginPodContextsArgs,
} from './plugin-contexts'
export { watchDaemonReady } from './plugin-ready'

export const pluginToolsOf = (args: {
  runtime: SessionRuntime
  ctx: PluginPodContext
}): ToolRegistry => composedToolsOf(args)

const composedToolsOf = (args: {
  runtime: SessionRuntime
  ctx: PluginPodContext
}): ToolRegistry => {
  const { plugins } = args.runtime
  if (plugins === undefined) return args.runtime.tools
  return new ComposedPodRegistry(
    args.runtime.tools,
    () => plugins.pod.tools(args.ctx),
    args.ctx.log,
  )
}

export type PluginPod = {
  tools: ToolRegistry
  hooks: HookChain
  slash?: PodSlash | undefined
  ctx?: PluginPodContext | undefined
}

export const cloudSyncOf = (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  mountedCheckouts?: Set<string> | undefined
}): CloudSyncHooks | undefined => {
  const { runtime } = args
  if (runtime.syncCloud === undefined && runtime.mountCheckout === undefined) return undefined
  return cloudSyncHooksOf({
    record: args.record,
    syncCloud: (sync) => runtime.syncCloud?.(sync) ?? Promise.resolve(undefined),
    ...(runtime.mountCheckout === undefined ? {} : { mountCheckout: runtime.mountCheckout }),
    mountedCheckouts: args.mountedCheckouts,
    append: podAppendOf(args),
    podReady: () => podReadyOf(runtime),
    ...(runtime.workspaceGate === undefined ? {} : { gate: runtime.workspaceGate }),
    log: args.deps.log,
    trace: runtime.trace,
  })
}

export const pluginPodOf = (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  signal: AbortSignal
  crew: PodCrew
  steps?: InFlightSteps | undefined
}): PluginPod => {
  const { plugins } = args.runtime
  const mountedCheckouts = new Set<string>()
  const cloudSync = cloudSyncOf({ ...args, mountedCheckouts })
  if (plugins === undefined) {
    const tools = withDiscoveryTools(args.runtime.tools)
    const host = hostHooksOf({ tools, cloudSync })
    const merged = mergeHooks([host, args.runtime.hooks ?? {}])
    const hooks = new HookChain({
      ...merged,
      ...(args.runtime.trace === undefined ? {} : { trace: args.runtime.trace }),
    })
    return { tools, hooks }
  }
  const { ctx, resources } = pluginPodContextsOf({ ...args, mountedCheckouts })
  watchDaemonReady({
    onReady: (listener) => args.runtime.remoteCalls.onReady(listener),
    bootId: () => args.runtime.remoteCalls.bootId(),
    pod: plugins.pod,
    ctx,
    signal: args.signal,
  })
  const tools = withDiscoveryTools(pluginToolsOf({ runtime: args.runtime, ctx }))
  const slash = plugins.pod.slash(ctx)
  const sync = resourceSyncOf({
    runtime: args.runtime,
    ctx: resources,
    record: args.record,
    signal: args.signal,
  })
  const hooks = pluginHooksOf({
    runtime: args.runtime,
    ctx,
    tools,
    cloudSync,
    ...(sync === undefined ? {} : { sync }),
  })
  args.runtime.cloudChanged = (changed) => sync?.notifyEdited(changed)
  ctx.onDaemonEvent((frame) => plugins.pod.onDaemonEvent(frame))
  return { tools, hooks, ctx, ...(slash === undefined ? {} : { slash }) }
}

export { LogNotHydratedError, resolvedEventsOf } from './plugin-hydration'
