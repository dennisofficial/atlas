import type { ThreadId } from '../../events/ids'
import type { ESetupPhase } from '../../workspace/setup-notice'
import type { InboxEntry } from '../inbox'
import { meterOf } from '../views/meter-state'
import { pendingInputIdsOf, pendingNoticesOf } from '../pending-inputs'
import { owedStopScopesOfFold, owedTeammateRelaysOfFold } from './folds/f13-marks'
import * as f05 from './folds/f05-turn'
import { pendingWorkOfFold } from './folds/f05-work'
import * as f06 from './folds/f06-workspace'
import * as f07 from './folds/f07-resize'
import * as f14 from './folds/f14-waits'
import * as f08 from './folds/f08-repair'
import * as f10 from './folds/f10-crew'
import * as f11 from './folds/f11-commands'
import { type SpawnedChild } from './oracles/spawned-children'
import { prepareAttemptOf } from './oracles/prepare-attempt'
import {
  heldEndingIdsFrom,
  queuedPromptAtFrom,
  supersededRewindIdsFrom,
  type TurnNotifyFacts,
} from './oracles'
import type { HostState } from './host-state'

export const logPendingInputIdsOfState = (state: HostState): number[] =>
  pendingInputIdsOf(state.pending)

export const logPendingNoticeIdsOfState = (state: HostState): number[] =>
  pendingNoticesOf(state.pending).map((entry) => entry.inboxId)

export const podResizedNoticeIdsOfState = (state: HostState): ReadonlySet<number> =>
  new Set(
    state.pending.pending.flatMap((entry) =>
      entry.event?.type === 'pod-resized' ? [entry.inboxId] : [],
    ),
  )

export const postedInboxIdsOfState = (state: HostState): ReadonlySet<number> =>
  new Set(state.pending.pending.map((entry) => entry.inboxId))

export const queuedPromptAtOfState = (args: {
  state: HostState
  entries: readonly InboxEntry[]
  threadId: ThreadId
}): string | undefined =>
  queuedPromptAtFrom({
    entries: args.entries,
    pending: args.state.pending,
    threadId: args.threadId,
  })

export const supersededRewindIdsOfState = (args: {
  state: HostState
  entries: readonly InboxEntry[]
}): ReadonlySet<number> =>
  supersededRewindIdsFrom({
    entries: args.entries,
    applied: new Set(args.state.intake.appliedRewindTargets),
  })

export const heldEndingIdsOfState = (args: {
  state: HostState
  entries: readonly InboxEntry[]
  childrenRunning: number
}): ReadonlySet<number> =>
  heldEndingIdsFrom({
    entries: args.entries,
    pending: args.state.pending,
    childrenRunning: args.childrenRunning,
  })

export const openTurnOfState = (state: HostState) => f05.openTurnOfFold(state.turn)

export const stopSettledPromptOfState = (state: HostState): boolean =>
  f05.stopSettledPromptOfFold(state.turn)

export const turnNotifyFactsOfState = (state: HostState): TurnNotifyFacts => ({
  pending: pendingWorkOfFold(state.turn.work),
  operatorTurn: f05.operatorTurnOfFold(state.turn),
})

export const repairHoldsResumeOfState = (state: HostState): boolean =>
  state.threadId !== undefined &&
  f08.repairHoldsResumeOfFold({ fold: state.repair, mainThreadId: state.threadId as ThreadId })

export const failedRunHoldsResumeOfState = (state: HostState): boolean =>
  f08.failedRunHoldsResumeOfFold(state.repair)

export const unfinishedCommandIdsOfState = (state: HostState): readonly number[] =>
  f11.unfinishedCommandIdsOfFold(state.commands)

export const owedStopScopesOfState = (state: HostState): readonly string[] =>
  owedStopScopesOfFold(state.marks)

export const owedTeammateRelaysOfState = (state: HostState): readonly string[] =>
  owedTeammateRelaysOfFold(state.marks)

export type CrewChild = SpawnedChild & { answered: boolean }

export const crewChildrenOf = (state: HostState): readonly CrewChild[] =>
  [...state.crew.children.values()].map((child: f10.CrewChild) => ({
    agentId: child.spawn.agentId as ThreadId,
    agentType: child.spawn.agentType,
    intent: child.spawn.intent,
    group: child.spawn.group,
    spawnedAt: child.spawn.spawnedAt,
    worktree: child.spawn.worktree,
    ...(child.spawn.callId === undefined ? {} : { callId: child.spawn.callId }),
    ...(child.spawn.model === undefined ? {} : { model: child.spawn.model }),
    ...(child.ending === undefined || child.lifecycleSeq > child.ending.seq
      ? {}
      : { settled: { status: child.ending.status, endedAt: child.ending.endedAt } }),
    answered: child.answered,
  }))

export const workspaceStepsOfState = (state: HostState) => f06.workspaceStepsOfFold(state.workspace)

export const setupInFlightOfState = (state: HostState): boolean =>
  f06.setupInFlightOfFold(state.workspace)

export const preparedBeforeOfState = (state: HostState): boolean => state.workspace.prepared

export const activeFailureOfState = (state: HostState) => f06.activeFailureOfFold(state.workspace)

export const preparedOnOfState = (state: HostState) => f06.preparedOnOfFold(state.workspace)

export const preparedInstanceOfState = (state: HostState): string | undefined =>
  state.workspace.preparedInstance?.instanceId

export const hasRecordedInstanceOfState = (state: HostState): boolean =>
  state.workspace.hasRecordedInstance

export const setupPhasesOfState = (state: HostState): ReadonlySet<ESetupPhase> =>
  new Set(state.workspace.setupReportPhases)

export const prepareAttemptOfState = (args: {
  state: HostState
  resuming: boolean
}): number | undefined =>
  prepareAttemptOf({
    events: args.state.workspace.retained.map((kept) => kept.event),
    resuming: args.resuming,
  })

export const openPodResizeOfState = (state: HostState) => f07.openPodResizeOfFold(state.resize)

export const resizeSettledOfState = (args: { state: HostState; generation: number }): boolean =>
  f07.resizeSettledInFold({ fold: args.state.resize, generation: args.generation })

export const meterOfState = (state: HostState) => meterOf(state.meter)

export const selectedToolNamesOfState = (state: HostState): readonly string[] => state.tools.names

export const waitingOfState = (state: HostState) => f14.waitingOfFold(state.waits)

export const openShellCountOfState = (state: HostState): number => state.turn.work.shells.length
