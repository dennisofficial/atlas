import { HookChain, LoopTurnRunner, type AgentIntake } from '@dltech/atlas-agent'
import {
  activeDeclarationsOf,
  EContextThreadKind,
  selectedToolNamesOfState,
  type EventBody,
  type ThreadId,
  type ModelRef,
} from '@dltech/atlas-core'
import type { PodCrew } from '@dltech/atlas-plugin-sdk'

import { dispatchableScopeKey, ScopedToolDispatcher } from '../../calls/call-scope'
import { InFlightSteps } from '../../calls/step-detach'
import { withCommandOutput } from '../command-output-dispatcher'
import type { HeldSessionDeps } from '../held-session-deps'
import { cloudSyncOf, pluginPodContextsOf, pluginToolsOf } from '../plugin-pod'
import { resourcesInBag } from '../plugin-resource-state'
import { podAppendOf } from '../pod-append'
import { pluginHooksOf, resourceSyncOf } from '../plugin-hooks'
import { hookedToolsOf } from '../hooked-tools'
import { liveOutputOf } from '../live-output'
import { modelWaitObserverOf } from '../model-wait-observer'
import type { RoleModelChoice, SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'
import { RecordOnceLedger } from '../record/record-once-ledger'
import { HeldRotation } from '../rotation'
import { retryDepsFromTimers } from '../timer-sleep'
import { liveChildModelOf } from './live-child-model'
import { childToolsOf } from './child-tools'

export const childRunnerOf = (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  parentThreadId: ThreadId
  agentId: ThreadId
  epoch: number
  model: () => RoleModelChoice
  signal: AbortSignal
  crew: PodCrew
  parentRecord: SessionRecord
  intake: AgentIntake
  notify(event: EventBody, options: { key: string }): Promise<void>
  isDraining(): boolean
  onFallback?: ((refs: { from: ModelRef; to: ModelRef }) => void | Promise<void>) | undefined
}): LoopTurnRunner => {
  const { deps, runtime, record } = args
  const steps = new InFlightSteps()
  const mountedCheckouts = new Set<string>()
  const contexts = pluginPodContextsOf({
    deps,
    runtime,
    record,
    threadId: args.agentId,
    signal: args.signal,
    crew: args.crew,
    mountedCheckouts,
    selfAgentId: args.agentId,
    subAgent: {
      agentId: args.agentId,
      appendToParent: podAppendOf({
        record: args.parentRecord,
        threadId: args.parentThreadId,
        deps,
      }),
    },
    steps,
    notify: (event, options) => args.notify(event, options),
  })
  const ctx = contexts.ctx
  const registry = childToolsOf({
    base: pluginToolsOf({ runtime, ctx }),
    deny: [...(runtime.plugins?.pod.childDeny ?? []), ...(runtime.childDeny ?? [])],
  })
  const sync = resourceSyncOf({
    runtime,
    ctx: contexts.resources,
    record: args.parentRecord,
    signal: args.signal,
    shared: () => resourcesInBag(args.parentRecord.eventCache().hostState().pluginViews),
  })
  const cloudSync = cloudSyncOf({
    deps,
    runtime,
    record: args.parentRecord,
    threadId: args.parentThreadId,
    mountedCheckouts,
  })
  const hooks: HookChain = pluginHooksOf({
    runtime,
    ctx,
    tools: registry,
    cloudSync,
    ...(sync === undefined ? {} : { sync }),
  })
  const model = liveChildModelOf({
    runtime,
    choice: args.model,
    ...(args.onFallback === undefined ? {} : { onFallback: args.onFallback }),
  })
  const rotation = new HeldRotation({
    record: () => record,
    runtime: () => ({ model, rotation: runtime.rotation, trace: runtime.trace }),
    ids: deps.ids,
    runningAgents: () => [],
    turnRunning: () => false,
    draining: args.isDraining,
    log: deps.log,
    threadKind: EContextThreadKind.SubAgent,
  })
  return new LoopTurnRunner({
    record,
    modelContext: record,
    ...(runtime.trace === undefined ? {} : { trace: runtime.trace }),
    model,
    contextRelief: rotation.contextRelief(),
    ids: deps.ids,
    assembly: runtime.childAssembly ?? runtime.assembly,
    hooks,
    tools: () =>
      activeDeclarationsOf({
        declarations: registry.declarations(),
        selected: selectedToolNamesOfState(record.eventCache().hostState()),
      }),
    dispatch: withCommandOutput({
      inner: new ScopedToolDispatcher({
        inner: hookedToolsOf({ registry, hooks, trace: runtime.trace }),
        daemonTools: runtime.daemonTools,
      }),
      sessionId: deps.sessionId,
      epoch: args.epoch,
      output: deps.bus.commandOutput,
    }),
    intake: args.intake,
    output: liveOutputOf({
      bus: deps.bus,
      liveKey: args.agentId,
      timers: deps.timers,
      headSeq: () => record.eventCache().currentHead().seq,
      epoch: args.epoch,
    }),
    detachTool: (call) =>
      args.isDraining() &&
      (runtime.daemonTools.has(call.name) || steps.detached(dispatchableScopeKey(call))),
    launchDirectory: runtime.launchDirectory,
    normalizeFailure: runtime.normalizeFailure,
    retry: retryDepsFromTimers(deps.timers),
    onceLedger: new RecordOnceLedger({
      cache: record.eventCache(),
      record,
      threadId: args.agentId,
      runId: () => deps.ids.nextRunId(),
    }),
    waitState: modelWaitObserverOf({
      record: args.parentRecord,
      threadId: args.parentThreadId,
      newRunId: () => deps.ids.nextRunId(),
      ...(deps.log === undefined ? {} : { log: deps.log }),
    }),
    ...(deps.log === undefined ? {} : { logPort: deps.log }),
    ...(runtime.uploads === undefined ? {} : { uploads: runtime.uploads }),
    ...(runtime.mediaUrls === undefined ? {} : { mediaUrls: runtime.mediaUrls }),
  })
}
