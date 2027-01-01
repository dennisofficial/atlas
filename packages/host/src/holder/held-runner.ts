import {
  activeDeclarationsOf,
  EHeldAction,
  selectedToolNamesOfState,
  type InboxEntry,
  type ThreadId,
} from '@dltech/atlas-core'
import { LoopTurnRunner, settleCrashedCalls } from '@dltech/atlas-agent'
import { EFirstAction, logFieldsOf } from '@dltech/atlas-observability'
import { composePodCommands } from '@dltech/atlas-plugin-sdk'

import { dispatchableScopeKey, ScopedToolDispatcher } from '../calls/call-scope'
import { InFlightSteps } from '../calls/step-detach'
import { BranchObserver } from './branch-observer'
import { threadCheckpointsOf } from './command-checkpoints'
import { withCommandOutput } from './command-output-dispatcher'
import { crashSettleOf } from './crash-settle'
import { oomObserverOf, type OomObserver } from './oom-observer'
import { podSampleObserverOf, type PodSampleObserver } from './pod-sample-observer'
import { hookedToolsOf } from './hooked-tools'
import { pluginPodOf } from './plugin-pod'
import { runtimeHasHooks } from './plugin-hooks'
import type { HeldSessionDeps } from './held-session-deps'
import type { HeldRotation } from './rotation'
import type { TakeOverFirstStep } from './held-takeover'
import { LeaseLostError } from './record/record-adapter'
import type { HeldTurns } from './held-turns'
import { isCommandEntry } from './held-inbox'
import { InboxIntake } from './inbox-intake'
import { EIntakeScope } from './intake-scope'
import { openChildren, type OpenChild } from './crew/open-children'
import { rememberInputCounts, type InputCount } from './crew/child-inputs'
import { modelWaitObserverOf } from './model-wait-observer'
import { heldOperatorAnswersOf } from './held-operator-answers'
import type { PodCrew } from '@dltech/atlas-plugin-sdk'

import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'
import { RecordOnceLedger } from './record/record-once-ledger'
import { retryDepsFromTimers } from './timer-sleep'

export const logDriveFault = (args: { deps: HeldSessionDeps; error: unknown }): void => {
  if (args.error instanceof LeaseLostError) return
  args.deps.log?.error({
    source: 'holder.session',
    message: `session ${args.deps.sessionId} faulted`,
    ...logFieldsOf({ error: args.error }),
  })
}

export const logReconcileFault = (args: { deps: HeldSessionDeps; error: unknown }): void => {
  if (args.error instanceof LeaseLostError) return
  args.deps.log?.error({
    source: 'holder.session',
    message: `reconciling ${args.deps.sessionId} failed`,
    ...logFieldsOf({ error: args.error }),
  })
}

const IDLE_COMMAND_ACTIONS: readonly EHeldAction[] = [
  EHeldAction.StartTurn,
  EHeldAction.Wait,
  EHeldAction.Release,
]

export const ranQueuedCommand = async (args: {
  action: EHeldAction
  entries: readonly InboxEntry[]
  turnRunning: boolean
  runCommands?: ((entries: readonly InboxEntry[]) => Promise<boolean>) | undefined
  waiting: Omit<TakeOverFirstStep, 'action'>
  firstStep: (first: TakeOverFirstStep) => void
}): Promise<boolean> => {
  if (args.turnRunning || !IDLE_COMMAND_ACTIONS.includes(args.action)) return false
  const command = args.entries.find(isCommandEntry)
  if (command !== undefined) {
    args.firstStep({ action: EFirstAction.Command, ...args.waiting, queuedAt: command.postedAt })
  }
  return (await args.runCommands?.(args.entries)) === true
}

export const settleCrashedOf = async (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
}): Promise<void> => {
  const { deps, runtime, record, threadId } = args
  await settleCrashedCalls({
    record,
    ids: deps.ids,
    threadId,
    settleOf: (call) => crashSettleOf({ runtime, record, call }),
  })
}

export const adoptChildrenOf = async (args: {
  deps: HeldSessionDeps
  record: SessionRecord
  threadId: ThreadId
  epoch: number
}): Promise<readonly OpenChild[]> => {
  const { plane, sessionId, log } = args.deps
  const counts: InputCount[] = []
  const children = await openChildren({
    record: args.record,
    plane,
    sessionId,
    threadId: args.threadId,
    onCounted: (count) => counts.push(count),
  })
  void rememberInputCounts({ plane, epoch: args.epoch, counts, log })
  return children
}

export const createBranchObserver = (args: {
  deps: HeldSessionDeps
  record: SessionRecord
  runtime: SessionRuntime
  threadId: ThreadId
  signal: AbortSignal
}): BranchObserver => {
  const { deps, record, runtime, threadId } = args
  const book = () => record.eventCache().bookkeeping()
  const runId = () => deps.ids.nextRunId()
  return new BranchObserver({
    record: {
      append: ({ threadId: to, runId: id, body }) =>
        record.append({ threadId: to, runId: id, drafts: [body] }),
      lastObservation: (repo) => book().lastObservation(repo),
      recordedBase: (repo) => {
        const fact = book().fact(`base:${repo}`)
        return fact.found && typeof fact.value === 'string' ? fact.value : undefined
      },
      hasObservation: () => book().hasObservation(),
    },
    remoteCalls: runtime.remoteCalls,
    threadId,
    repos: () => runtime.watchedRepos(),
    onRepo: runtime.onRepo,
    baseOf: (repo) => runtime.baseBranchOf(repo),
    runId,
    signal: args.signal,
    timers: deps.timers,
    ...(deps.log === undefined ? {} : { log: deps.log }),
  })
}

type HeldLoopArgs = {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  turns: HeldTurns
  threadId: ThreadId
  epoch: number
  signal: AbortSignal
  crew: PodCrew
  crewRunning(): number
  isDraining(): boolean
  childrenRunning(): number
  rotation: HeldRotation
}

export const createLoopRunner = (
  args: HeldLoopArgs,
): { runner: LoopTurnRunner; intake: InboxIntake } => {
  const { deps, runtime, record, threadId } = args
  const steps = new InFlightSteps()
  const operator = heldOperatorAnswersOf(args)
  const pod = pluginPodOf({
    deps,
    runtime,
    record,
    threadId,
    signal: args.signal,
    crew: args.crew,
    steps,
  })
  const podCommands = composePodCommands({ factories: deps.podCommands ?? [], ctx: pod.ctx })
  const intake = new InboxIntake({
    plane: deps.plane,
    sessionId: deps.sessionId,
    record,
    threadId,
    runId: () => deps.ids.nextRunId(),
    scope: EIntakeScope.Main,
    commands: deps.commands,
    handlers: new Map([...(deps.commandHandlers ?? []), ...podCommands]),
    controlHandlers: deps.controlHandlers,
    ...(pod.slash === undefined ? {} : { slash: pod.slash }),
    model: runtime.model,
    childrenRunning: args.childrenRunning,
    childrenAgents: () => args.rotation.runningAgents(),
    rotation: args.rotation,
    ...(operator === undefined ? {} : { operatorAnswers: operator }),
    crewRunning: () => args.crewRunning(),
    crew: args.crew,
    mainThreadId: threadId,
    checkpoints: threadCheckpointsOf({ runtime, record, threadId, log: deps.log }),
    now: () => deps.timers.now(),
    ...(deps.log === undefined ? {} : { log: deps.log }),
  })
  const runner = new LoopTurnRunner({
    record,
    modelContext: record,
    ...(runtime.trace === undefined ? {} : { trace: runtime.trace }),
    model: runtime.model,
    ids: deps.ids,
    assembly: runtime.assembly,
    ...(runtimeHasHooks(runtime) ? { hooks: pod.hooks } : {}),
    ...(runtime.uploads === undefined ? {} : { uploads: runtime.uploads }),
    ...(runtime.mediaUrls === undefined ? {} : { mediaUrls: runtime.mediaUrls }),
    tools: () =>
      activeDeclarationsOf({
        declarations: pod.tools.declarations(),
        selected: selectedToolNamesOfState(record.eventCache().hostState()),
      }),
    dispatch: withCommandOutput({
      inner: new ScopedToolDispatcher({
        inner: hookedToolsOf({ registry: pod.tools, hooks: pod.hooks, trace: runtime.trace }),
        daemonTools: runtime.daemonTools,
      }),
      sessionId: deps.sessionId,
      epoch: args.epoch,
      output: deps.bus.commandOutput,
    }),
    intake,
    contextRelief: args.rotation.contextRelief(),
    output: args.turns.liveOutput({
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
      threadId,
      runId: () => deps.ids.nextRunId(),
    }),
    waitState: modelWaitObserverOf({
      record,
      threadId,
      newRunId: () => deps.ids.nextRunId(),
      ...(deps.log === undefined ? {} : { log: deps.log }),
    }),
  })
  return { runner, intake }
}

export const wireHeldLoop = (
  args: HeldLoopArgs,
): {
  runner: LoopTurnRunner
  branches: BranchObserver
  oom: OomObserver
  podSamples: PodSampleObserver
  branchesStarted: Promise<void>
  recoverCommands(): Promise<void>
  runCommands(entries: readonly InboxEntry[]): Promise<boolean>
  settleWakeRetries(entries: readonly InboxEntry[]): Promise<void>
  logStaged(): Promise<readonly InboxEntry[] | undefined>
  drainInput(): Promise<unknown>
} => {
  const { runner, intake } = createLoopRunner(args)
  const branches = createBranchObserver(args)
  const oom = oomObserverOf({
    deps: args.deps,
    runtime: args.runtime,
    record: args.record,
    threadId: args.threadId,
    signal: args.signal,
  })
  oom.start()
  const podSamples = podSampleObserverOf({
    deps: args.deps,
    runtime: args.runtime,
    threadId: args.threadId,
  })
  const prepared = () => args.record.eventCache().bookkeeping().workspace().prepared
  const branchesStarted = branches.start()
  return {
    runner,
    branches,
    oom,
    podSamples,
    branchesStarted,
    recoverCommands: () => intake.recoverUnfinished(),
    runCommands: (entries) => intake.runCommands(entries),
    settleWakeRetries: (entries) => intake.settleWakeRetries(entries),
    drainInput: () => intake.prepare({ podless: true }),
    logStaged: () =>
      intake.logStaged({ willDrain: () => !args.turns.turnRunning && prepared(), prepared }),
  }
}
