import type { ThreadId } from '../../events/ids'
import type { InboxEntry } from '../inbox'
import { pendingMessagesOf, pendingNoticesOf } from '../pending-inputs'
import { owedStopScopesOfFold } from './folds/f13-marks'
import * as f05 from './folds/f05-turn'
import * as f08 from './folds/f08-repair'
import * as f10 from './folds/f10-crew'
import * as f11 from './folds/f11-commands'
import { type SpawnedChild } from './oracles/spawned-children'
import {
  heldEndingIdsFrom,
  queuedPromptAtFrom,
  supersededRewindIdsFrom,
  type TurnNotifyFacts,
} from './oracles'
import type { HostState } from './host-state'

export const logPendingInputIdsOfState = (state: HostState): number[] =>
  [...pendingMessagesOf(state.pending), ...pendingNoticesOf(state.pending)].map(
    (entry) => entry.inboxId,
  )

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
  pending: f05.pendingWorkOfTurn(state.turn),
  operatorTurn: f05.operatorTurnOfFold(state.turn),
})

export const repairHoldsResumeOfState = (state: HostState): boolean =>
  state.threadId !== undefined &&
  f08.repairHoldsResumeOfFold({ fold: state.repair, mainThreadId: state.threadId as ThreadId })

export const unfinishedCommandIdsOfState = (state: HostState): readonly number[] =>
  f11.unfinishedCommandIdsOfFold(state.commands)

export const owedStopScopesOfState = (state: HostState): readonly string[] =>
  owedStopScopesOfFold(state.marks)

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
    ...(child.ending === undefined || child.lifecycleSeq > child.ending.seq
      ? {}
      : { settled: { status: child.ending.status, endedAt: child.ending.endedAt } }),
    answered: child.answered,
  }))
