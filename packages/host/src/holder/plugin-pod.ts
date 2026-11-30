import { HookChain, ToolRegistry, type RegisteredHook } from '@dltech/atlas-agent'
import {
  EModelFallbackReason,
  TEAMMATE_AGENT_TYPE,
  pluginViewOf,
  projectDirectoryOfState,
  type BeforeTurn,
  type EventBody,
  type EventDraft,
  type ThreadId,
} from '@dltech/atlas-core'
import {
  mergeHooks,
  type PluginPodContext,
  type PodCrew,
  type PodResources,
  type PodSlash,
  type PodSubAgent,
} from '@dltech/atlas-plugin-sdk'

import { worktreesOf } from './checkouts'
import { cloudSyncHook } from './cloud-sync-hook'
import { ComposedPodRegistry } from './composed-registry'
import { modelFellBackDraft } from './crew/model-fell-back'
import { withDiscoveryTools } from './discovery'
import type { HeldSessionDeps } from './held-session-deps'
import { fireLive } from './ports'
import { pluginCallOf } from './plugin-call'
import { hostHooksOf, pluginHooksOf, podReadyOf, resourceSyncOf } from './plugin-hooks'
import { podControlOf } from './pod-control'
import { reloadResource } from './plugin-resources'
import { pluginRuntimeOf } from './plugin-runtime'
import { watchDaemonReady } from './plugin-ready'
import { analyticsOf, threadKindOf } from './pod-analytics'
import { postNoticeToSession } from './pod-notice'
import { podSessionsOf } from './plugin-sessions'
import { heldMessagesOf } from './pod-messages'
import type { RoleModelChoice, SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'
import { recordStep, recordedStepsOf } from './record/call-steps'
import { podAppendOf } from './pod-append'
import { hostStepOf } from './record/host-step'
import { resolvedEventsOf } from './plugin-hydration'
import type { InFlightSteps } from '../calls/step-detach'

export { watchDaemonReady } from './plugin-ready'

const teammateModelOf =
  (runtime: SessionRuntime): (() => RoleModelChoice) =>
  () =>
    runtime.choiceFor({ role: { agentType: TEAMMATE_AGENT_TYPE }, root: runtime.modelChoice })

const fellBackAlready = (args: { record: SessionRecord; agentId: ThreadId }): boolean =>
  args.record.eventCache().hostState().marks.fellBackAgents.includes(args.agentId)

const teammateFallbackOf = (args: {
  runtime: SessionRuntime
  append: (drafts: readonly EventDraft[]) => Promise<void>
  fellBackAlready: (agentId: ThreadId) => boolean
}): Pick<Parameters<typeof podSessionsOf>[0], 'onFallback'> => ({
  onFallback: async ({ agentId, model }) => {
    if (model.unavailable === undefined) return
    if (args.fellBackAlready(agentId)) return
    await args.append([
      modelFellBackDraft({
        runtime: args.runtime,
        role: TEAMMATE_AGENT_TYPE,
        agentId,
        from: model.unavailable,
        to: model.ref,
        reason: EModelFallbackReason.ProviderNotConnected,
      }),
    ])
  },
})

const podResourcesOf = (args: {
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  ctx: () => PluginPodContext
}): PodResources => {
  const declared = args.runtime.plugins?.pod.resources ?? []
  return {
    reload: async (name) => {
      const resource = declared.find((candidate) => candidate.name === name)
      if (resource === undefined) return
      const state = await args.record.loopState({ threadId: args.threadId })
      await reloadResource({
        ctx: args.ctx(),
        resource,
        directory: projectDirectoryOfState({
          state,
          launchDirectory: args.runtime.launchDirectory,
        }),
      })
    },
  }
}

export const pluginPodContextOf = (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  signal: AbortSignal
  crew: PodCrew
  selfAgentId?: string | undefined
  subAgent?: PodSubAgent | undefined
  steps?: InFlightSteps | undefined
  notify?: ((event: EventBody, options: { key: string }) => Promise<void>) | undefined
}): PluginPodContext => {
  const { deps, runtime, record, threadId } = args
  const step = async (request: { op: string; input: object }) =>
    await hostStepOf({
      record,
      threadId,
      runId: () => deps.ids.nextRunId(),
      op: request.op,
      input: request.input,
    })
  const append = podAppendOf({ record, threadId, deps })
  const ctx: PluginPodContext = {
    get runtime() {
      return pluginRuntimeOf({ deps, runtime })
    },
    sessionId: deps.sessionId,
    workspaceDirectory: runtime.launchDirectory,
    control: podControlOf({
      client: deps.control,
      threadId,
      step,
      ...(deps.mcp === undefined ? {} : { mcp: deps.mcp(deps.sessionId) }),
    }),
    crew: args.crew,
    messages: heldMessagesOf({
      deps,
      crew: args.crew,
      step,
      ...(args.selfAgentId === undefined ? {} : { selfAgentId: args.selfAgentId }),
    }),
    classifier: {
      status: () => runtime.classifierStatus,
      classify: (args) => runtime.classifier.classify(args),
    },
    analytics: analyticsOf({
      analytics: runtime.analytics,
      sessionId: deps.sessionId,
      threadId,
      threadKind: threadKindOf({ selfAgentId: args.selfAgentId, agents: args.crew.list() }),
    }),
    sessions: podSessionsOf({
      plane: deps.plane,
      sessionId: deps.sessionId,
      threadId,
      step,
      model: teammateModelOf(runtime),
      ...teammateFallbackOf({
        runtime,
        append,
        fellBackAlready: (agentId) => fellBackAlready({ record, agentId }),
      }),
      parkArchived: deps.parkArchived,
    }),
    worktrees: worktreesOf({
      calls: runtime.remoteCalls,
      step,
      ...(runtime.workspaceGate === undefined ? {} : { gate: runtime.workspaceGate }),
    }),
    append,
    ...(args.subAgent === undefined ? {} : { subAgent: args.subAgent }),
    notify: async (event, options) =>
      await (args.notify === undefined
        ? postNoticeToSession({ deps, event, key: options.key })
        : args.notify(event, options)),
    view: <T>(name: string): T =>
      pluginViewOf<T>({
        views: deps.pluginViews ?? [],
        bag: record.eventCache().hostState().pluginViews,
        name,
      }),
    history: async () => {
      await record.hydrate()
      return resolvedEventsOf(record)
    },
    events: () => resolvedEventsOf(record),
    call: pluginCallOf({
      invoke: (call) => runtime.remoteCalls.invoke(call),
      ...(runtime.env === undefined ? {} : { env: runtime.env }),
      ...(runtime.workspaceGate === undefined ? {} : { gate: runtime.workspaceGate }),
      steps: {
        recorded: (scopeKey) => recordedStepsOf({ record, scopeKey }),
        record: (step) => recordStep({ record, threadId, runId: deps.ids.nextRunId(), step }),
      },
      bootId: () => runtime.remoteCalls.bootId(),
      ack: (key) => runtime.remoteCalls.ack({ key }),
      ...(args.steps === undefined ? {} : { onStep: (event) => args.steps?.apply(event) }),
    }),
    live: (frame) => fireLive({ bus: deps.bus, key: deps.sessionId, frame }),
    onDaemonEvent: (listener) => {
      const off = runtime.remoteCalls.onEvent(listener)
      args.signal.addEventListener('abort', off, { once: true })
      return off
    },
    daemonCapabilities: () => runtime.remoteCalls.daemonCapabilities(),
    log: (message) => deps.log?.info({ source: 'holder.plugin', message }),
    resources: podResourcesOf({ runtime, record, threadId, ctx: () => ctx }),
    ...(runtime.env === undefined ? {} : { env: runtime.env }),
  }
  return ctx
}

export const pluginToolsOf = (args: {
  runtime: SessionRuntime
  ctx: PluginPodContext
}): ToolRegistry => withDiscoveryTools(composedToolsOf(args))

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

const cloudSyncOf = (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
}): RegisteredHook<BeforeTurn> | undefined => {
  const { runtime } = args
  if (runtime.syncCloud === undefined) return undefined
  return cloudSyncHook({
    record: args.record,
    syncCloud: (sync) => runtime.syncCloud?.(sync) ?? Promise.resolve(undefined),
    append: podAppendOf(args),
    podReady: () => podReadyOf(runtime),
    log: args.deps.log,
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
  const cloudSync = cloudSyncOf(args)
  if (plugins === undefined) {
    const tools = withDiscoveryTools(args.runtime.tools)
    const host = hostHooksOf({ declarations: () => tools.declarations(), cloudSync })
    const merged = mergeHooks([host, args.runtime.hooks ?? {}])
    const hooks = new HookChain({
      ...merged,
      ...(args.runtime.trace === undefined ? {} : { trace: args.runtime.trace }),
    })
    return { tools, hooks }
  }
  const ctx = pluginPodContextOf(args)
  watchDaemonReady({
    onReady: (listener) => args.runtime.remoteCalls.onReady(listener),
    bootId: () => args.runtime.remoteCalls.bootId(),
    pod: plugins.pod,
    ctx,
    signal: args.signal,
  })
  const tools = pluginToolsOf({ runtime: args.runtime, ctx })
  const slash = plugins.pod.slash(ctx)
  const sync = resourceSyncOf({
    runtime: args.runtime,
    ctx,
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
