import {
  NO_WORKSPACE_RECORD,
  activeFailureOfState,
  drainWantsHolder,
  crewChildrenOf,
  failureHoldsResume,
  failedRunHoldsResumeOfState,
  initialLoopState,
  isResumableOf,
  logPendingInputIdsOfState,
  logPendingNoticeIdsOfState,
  openShellCountOfState,
  repairHoldsResumeOfState,
  setupInFlightOfState,
  stopSettledPromptOfState,
  commandInputName,
  producesOutcome,
  workspaceStateFrom,
} from '@dltech/atlas-core'

import {
  actionableEntries,
  isBookkeepingEntry,
  isCommandEntry,
  isNoticeEntry,
  isStop,
  isQuietNotice,
  isWakeRetryEntry,
  readFullInbox,
  understandsCommand,
  waitingInputIdsOf,
} from './held-inbox'
import { childrenAtWorkOf } from './crew/child-reads'
import type { HeldSessionDeps } from './held-session-deps'
import { podParkedOf } from './pod-park'
import type { SessionRecord } from './record/record-adapter'

export const outcomeCommandPending = async (args: {
  unfinished: readonly number[]
  kindOf(inboxId: number): Promise<string | undefined>
}): Promise<boolean> => {
  for (const inboxId of args.unfinished) {
    const kind = await args.kindOf(inboxId)
    if (kind !== undefined && producesOutcome(commandInputName(kind))) return true
  }
  return false
}

export const drainNeedsHolder = async (args: {
  deps: HeldSessionDeps
  record: SessionRecord | undefined
  turnRunning: boolean
}): Promise<boolean> => {
  const cache = args.record?.eventCache()
  try {
    const { lease } = await args.deps.plane.currentLease({ sessionId: args.deps.sessionId })
    const parked = args.turnRunning
      ? false
      : await podParkedOf({ plane: args.deps.plane, sessionId: args.deps.sessionId })
    const entries = (await readFullInbox(args.deps)).filter((entry) =>
      understandsCommand(args.deps, entry),
    )
    const host = cache?.hostState()
    if (!parked && host !== undefined && setupInFlightOfState(host)) return true
    const logIds = host === undefined ? [] : logPendingInputIdsOfState(host)
    const workspace = workspaceStateFrom({
      record: cache?.bookkeeping().workspace() ?? NO_WORKSPACE_RECORD,
      preparing: false,
      pendingMessageIds: [
        ...entries.filter((entry) => !isStop(entry)).map((entry) => entry.inboxId),
        ...logIds,
      ],
    })
    const children = host === undefined ? [] : crewChildrenOf(host)
    const failure = host === undefined ? undefined : activeFailureOfState(host)
    const actionable = actionableEntries({ entries, failure })
    const state = cache?.loopState() ?? initialLoopState()
    const repairHeld = host !== undefined && repairHoldsResumeOfState(host)
    const failedHeld = host !== undefined && (repairHeld || failedRunHoldsResumeOfState(host))
    const noticeIds = new Set(
      host !== undefined && repairHeld ? logPendingNoticeIdsOfState(host) : [],
    )
    const messagePending =
      actionable.some(
        (entry) =>
          !isQuietNotice(entry) &&
          !isCommandEntry(entry) &&
          !isWakeRetryEntry(entry) &&
          !(repairHeld && isNoticeEntry(entry)),
      ) ||
      waitingInputIdsOf({
        ids: logIds.filter((id) => !noticeIds.has(id)),
        failure,
      }).length > 0
    return drainWantsHolder({
      turn: args.turnRunning ? 'running' : 'idle',
      parked,
      childrenRunning:
        (await childrenAtWorkOf({
          plane: args.deps.plane,
          sessionId: args.deps.sessionId,
          foldVersion: args.deps.foldVersion,
          children,
        })) > 0,
      shellsOpen: host !== undefined && openShellCountOfState(host) > 0,
      resumable:
        isResumableOf(state) &&
        !(host !== undefined && stopSettledPromptOfState(host)) &&
        !failedHeld &&
        !failureHoldsResume({ failure, inputPending: messagePending }),
      messagePending,
      bookkeepingPending: actionable.some(isBookkeepingEntry),
      workspace: workspace.state,
      retryPending: workspace.retryPending,
      wakeRetryPending: actionable.some(isWakeRetryEntry),
      holdUntil: lease.holdUntil ?? null,
      now: args.deps.timers.now(),
    })
  } catch {
    return true
  }
}
