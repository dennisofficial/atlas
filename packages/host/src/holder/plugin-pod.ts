import { HookChain, ToolRegistry, withDiscoveryTools } from '@dltech/atlas-agent'
import {
  EModelFallbackReason,
  TEAMMATE_AGENT_TYPE,
  pluginViewOf,
  type EventBody,
  type EventDraft,
  type ThreadId,
} from '@dltech/atlas-core'
import {
  mergeHooks,
  type PluginPodContext,
  type PodCrew,
  type PodSlash,
  type PodSubAgent,
} from '@dltech/atlas-plugin-sdk'

import { worktreesOf } from './checkouts'
import { cloudSyncHooksOf, type CloudSyncHooks } from './cloud-sync-hook'
import { ComposedPodRegistry } from './composed-registry'
import { modelFellBackDraft } from './crew/model-fell-back'
import type { HeldSessionDeps } from './held-session-deps'
import { fireLive } from './ports'
import { pluginCallOf } from './plugin-call'
import { hostHooksOf, pluginHooksOf, podReadyOf, resourceSyncOf } from './plugin-hooks'
import { podControlOf } from './pod-control'
import { podModelCallsOf } from './pod-model-calls'
import { podResourcesOf } from './plugin-resources'
import { pluginRuntimeOf } from './plugin-runtime'
import { watchDaemonReady } from './plugin-ready'
import { analyticsOf, threadKindOf } from './pod-analytics'
import { postNoticeToSession } from './pod-notice'
import { podSessionsOf } from './plugin-sessions'
import { heldMessagesOf } from './pod-messages'
import { currentDirectoryOf } from './record/record-directory'
import type { RoleModelChoice, SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'
import { recordStep, recordedStepsOf } from './record/call-steps'
import { podAppendOf } from './pod-append'
import { hostStepOf } from './record/host-step'
import { resolvedEventsOf } from './plugin-hydration'
import type { InFlightSteps } from '../calls/step-detach'
import type { WorkspaceWait } from '../calls/files-ready-gate'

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

export type PluginPodContextsArgs = {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  signal: AbortSignal
  crew: PodCrew
  selfAgentId?: string | undefined
  subAgent?: PodSubAgent | undefined
  steps?: InFlightSteps | undefined
  mountedCheckouts?: Set<string> | undefined
  notify?: ((event: EventBody, options: { key: string }) => Promise<void>) | undefined
}

export type PluginPodContexts = {
  ctx: PluginPodContext
  resources: PluginPodContext
}

export const pluginPodContextOf = (args: PluginPodContextsArgs): PluginPodContext =>
  pluginPodContextsOf(args).ctx

export const pluginPodContextsOf = (args: PluginPodContextsArgs): PluginPodContexts => {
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
  const callOf = (gate: WorkspaceWait | undefined): PluginPodContext['call'] =>
    pluginCallOf({
      invoke: (call) => runtime.remoteCalls.invoke(call),
      ...(runtime.env === undefined ? {} : { env: runtime.env }),
      ...(gate === undefined ? {} : { gate }),
      steps: {
        recorded: (scopeKey) => recordedStepsOf({ record, scopeKey }),
        record: (step) => recordStep({ record, threadId, runId: deps.ids.nextRunId(), step }),
      },
      bootId: () => runtime.remoteCalls.bootId(),
      ack: (key) => runtime.remoteCalls.ack({ key }),
      ...(args.steps === undefined ? {} : { onStep: (event) => args.steps?.apply(event) }),
    })
  let resources: PluginPodContext | undefined
  const resourceGate = runtime.filesReadyGate ?? runtime.workspaceGate
  const contextOf = (call: PluginPodContext['call']): PluginPodContext => ({
    get runtime() {
      return pluginRuntimeOf({ deps, runtime })
    },
    sessionId: deps.sessionId,
    workspaceDirectory: runtime.launchDirectory,
    additionalRepoDirectories: runtime.additionalRepoDirectories,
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
      threadId,
      step,
      ...(runtime.captures === undefined ? {} : { captures: runtime.captures }),
      baseDirectoryOf: () =>
        currentDirectoryOf({
          state: record.eventCache().loopState(),
          launchDirectory: runtime.launchDirectory,
        }),
      ...(runtime.uploadMessageFiles === undefined
        ? {}
        : { uploadMessageFiles: runtime.uploadMessageFiles }),
      ...(args.selfAgentId === undefined ? {} : { selfAgentId: args.selfAgentId }),
    }),
    classifier: {
      status: () => runtime.classifierStatus,
      classify: (args) => runtime.classifier.classify(args),
    },
    modelCalls: podModelCallsOf(runtime.trace),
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
      gate: runtime.workspaceGate,
      env: runtime.env,
      ...(runtime.mountCheckout === undefined ? {} : { mountCheckout: runtime.mountCheckout }),
      ...(args.mountedCheckouts === undefined ? {} : { mountedCheckouts: args.mountedCheckouts }),
      ...(deps.log === undefined ? {} : { log: deps.log }),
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
    call,
    live: (frame) => fireLive({ bus: deps.bus, key: deps.sessionId, frame }),
    onDaemonEvent: (listener) => {
      const off = runtime.remoteCalls.onEvent(listener)
      args.signal.addEventListener('abort', off, { once: true })
      return off
    },
    daemonCapabilities: () => runtime.remoteCalls.daemonCapabilities(),
    log: (message) => deps.log?.info({ source: 'holder.plugin', message }),
    resources: podResourcesOf({ runtime, record, threadId, ctx: () => resources ?? base }),
    ...(runtime.env === undefined ? {} : { env: runtime.env }),
  })
  const base = contextOf(callOf(runtime.workspaceGate))
  resources = contextOf(callOf(resourceGate))
  return { ctx: base, resources }
}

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
