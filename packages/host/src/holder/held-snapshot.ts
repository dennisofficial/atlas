import {
  EHeldAction,
  EResume,
  EWorkspaceState,
  INBOX_KIND_RETRY,
  NO_WORKSPACE_RECORD,
  activeFailureOfState,
  decideHeldAction,
  failureHoldsResume,
  failedRunHoldsResumeOfState,
  heldByRotationIdsOf,
  hasUnconsumedArchiveStop,
  isMessageInputKind,
  heldEndingIdsOfState,
  holdActive,
  initialHostState,
  isResumablePlan,
  logPendingInputIdsOfState,
  logPendingNoticeIdsOfState,
  loopStateOf,
  openShellCountOfState,
  pendingMessagesOf,
  podResizedNoticeIdsOfState,
  preparedBeforeOfState,
  queuedPromptAtOfState,
  repairHoldsResumeOfState,
  resumePlanOf,
  setupInFlightOfState,
  stopSettledPromptOfState,
  workspaceStateFrom,
  type InboxEntry,
  type PrepareFailure,
  type ThreadId,
} from '@dltech/atlas-core'

import { forMainThread } from './child-retry'
import { idleReleaseDue } from './held-idle'
import { countRunningShells, shellHoldOf } from './held-shells'
import {
  actionableEntries,
  carriesPodResized,
  isBookkeepingEntry,
  isCommandEntry,
  isInterrupt,
  isNoticeEntry,
  isStop,
  isWakeRetryEntry,
  readFullInbox,
  takesTurnEntry,
  understandsCommand,
  waitingInputIdsOf,
} from './held-inbox'
import type { HeldSessionDeps } from './held-session-deps'
import { podParkedOf } from './pod-park'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

const startsNoTurn = (entry: InboxEntry): boolean => isInterrupt(entry) || carriesPodResized(entry)

const PROBES_SHELLS: readonly EWorkspaceState[] = [EWorkspaceState.Prepared, EWorkspaceState.Failed]

const IDLE_WHILE_SETUP_RUNS: readonly EHeldAction[] = [
  EHeldAction.StartTurn,
  EHeldAction.Wait,
  EHeldAction.Release,
]

/**
 * A setup script that started before the last handoff is still running on the pod: the holder
 * has to re-join it (Prepare) before it may start a turn, wait, or release the pod — releasing
 * would take the sandbox away under the running script.
 */
const resumeSetupIn = (args: {
  decided: EHeldAction
  setupInFlight: boolean
  preparing: boolean
  setupRunning: boolean
}): EHeldAction =>
  args.setupInFlight &&
  !args.preparing &&
  !args.setupRunning &&
  IDLE_WHILE_SETUP_RUNS.includes(args.decided)
    ? EHeldAction.Prepare
    : args.decided

export const readHeldAction = async (args: {
  deps: HeldSessionDeps
  threadId: ThreadId
  draining: boolean
  turnRunning: boolean
  resumeAfterSeq: number
  runtime: SessionRuntime | undefined
  record: SessionRecord | undefined
  preparing: boolean
  setupRunning: boolean
  childrenRunning: number
  runningAgents: readonly string[]
  rotationPending: boolean
  summaryRunning: boolean
  shellsOwedSince: number | undefined
  holdUntil: string | null
  archiveLatched: boolean
  signal: AbortSignal
}): Promise<{
  entries: InboxEntry[]
  action: EHeldAction
  resumable: boolean
  heldEndingIds: ReadonlySet<number>
  inboxHead: number
  shellsRunning: boolean
  shellsOwedSince: number | undefined
  failure: PrepareFailure | undefined
  preparedBefore: boolean
  promptWaiting: boolean
  waitingPromptIds: readonly number[]
  queuedAt: string | undefined
  wakeRetryPending: boolean
}> => {
  const { deps } = args
  const cache = args.record?.eventCache()
  const host = cache?.hostState() ?? initialHostState
  const entries = await readFullInbox(deps)
  const resolvable = forMainThread(entries.filter((entry) => understandsCommand(deps, entry)))
  const resizeIds = podResizedNoticeIdsOfState(host)
  const logIds = logPendingInputIdsOfState(host).filter((id) => !resizeIds.has(id))
  const preparedBefore = preparedBeforeOfState(host)
  const workspace = workspaceStateFrom({
    record: args.record?.eventCache().bookkeeping().workspace() ?? NO_WORKSPACE_RECORD,
    preparing: args.preparing,
    pendingMessageIds: [
      ...resolvable.filter((entry) => !startsNoTurn(entry)).map((entry) => entry.inboxId),
      ...logIds,
    ],
  })
  const failure = activeFailureOfState(host)
  const actionable = actionableEntries({ entries: resolvable, failure })
  const heldEndingIds = heldEndingIdsOfState({
    entries: actionable.filter((entry) => !isInterrupt(entry)),
    state: host,
    childrenRunning: args.childrenRunning,
  })
  const heldEndings = new Set([
    ...heldEndingIds,
    ...(args.rotationPending
      ? heldByRotationIdsOf({ entries: actionable, running: args.runningAgents })
      : []),
  ])
  const waitingPromptIds = [
    ...new Set([
      ...actionable
        .filter((entry) => isMessageInputKind(entry.kind) && !heldEndings.has(entry.inboxId))
        .map((entry) => entry.inboxId),
      ...waitingInputIdsOf({
        ids: pendingMessagesOf(host.pending)
          .map((input) => input.inboxId)
          .filter((id) => !heldEndings.has(id)),
        failure,
      }),
    ]),
  ].sort((left, right) => left - right)
  const repairHeld = repairHoldsResumeOfState(host)
  const failedHeld = repairHeld || failedRunHoldsResumeOfState(host)
  const noticeIds = new Set(repairHeld ? logPendingNoticeIdsOfState(host) : [])
  const messagePending =
    actionable.some(
      (entry) =>
        takesTurnEntry(entry) &&
        !isCommandEntry(entry) &&
        !startsNoTurn(entry) &&
        !heldEndings.has(entry.inboxId) &&
        !(repairHeld && isNoticeEntry(entry)),
    ) ||
    waitingInputIdsOf({
      ids: logIds.filter((id) => !noticeIds.has(id) && !heldEndings.has(id)),
      failure,
    }).length > 0
  const bookkeepingPending = actionable.some(
    (entry) => isBookkeepingEntry(entry) && !startsNoTurn(entry) && !heldEndings.has(entry.inboxId),
  )
  const commandPending = actionable.some(
    (entry) => isCommandEntry(entry) && !heldEndings.has(entry.inboxId),
  )
  const quiet = idleReleaseDue({
    turnRunning: args.turnRunning,
    runtime: args.runtime,
    pendingInput: messagePending || commandPending,
    runningShells: 0,
    runningChildren: args.childrenRunning,
    terminalStreams: args.runtime?.terminalStreams?.() ?? 0,
    panelHolds: args.runtime?.panelHolds?.() ?? 0,
    summaryRunning: args.summaryRunning,
  })
  const probeAt = deps.timers.now()
  const holdSpent =
    args.holdUntil !== null && !holdActive({ holdUntil: args.holdUntil, now: probeAt })
  const hold =
    quiet && args.runtime !== undefined && !holdSpent && PROBES_SHELLS.includes(workspace.state)
      ? shellHoldOf({
          counted: await countRunningShells({
            deps,
            runtime: args.runtime,
            signal: args.signal,
          }),
          openInLog: openShellCountOfState(host),
          owedSince: args.shellsOwedSince,
          now: probeAt,
        })
      : { holding: 0, owedSince: undefined }
  const runningShells = hold.holding
  const plan = resumePlanOf(
    cache === undefined || args.resumeAfterSeq === 0
      ? host.loop.state
      : loopStateOf({ events: cache.loopEventsAfter(args.resumeAfterSeq) }),
  )
  const retryPending = actionable.some((entry) => entry.kind === INBOX_KIND_RETRY)
  const wakeRetryPending = actionable.some(isWakeRetryEntry)
  const parked = args.turnRunning
    ? false
    : await podParkedOf({ plane: deps.plane, sessionId: deps.sessionId })
  const now = deps.timers.now()
  const resumable =
    !stopSettledPromptOfState(host) &&
    !failureHoldsResume({ failure, inputPending: messagePending }) &&
    (failedHeld ? retryPending && plan.kind === EResume.Continue : isResumablePlan(plan))
  const action = resumeSetupIn({
    decided: decideHeldAction({
      draining: args.draining,
      turn: args.turnRunning ? 'running' : 'idle',
      stopPending: actionable.some(isStop),
      archiveStopPending: args.archiveLatched || hasUnconsumedArchiveStop(actionable),
      messagePending,
      bookkeepingPending,
      heldEndingPending: heldEndingIds.size > 0,
      resumable,
      parked,
      workspace: workspace.state,
      preparedBefore,
      retryPending: workspace.retryPending,
      rotationPending: args.rotationPending,
      idleDue: quiet && runningShells === 0 && args.childrenRunning === 0 && !args.setupRunning,
      holdUntil: args.holdUntil,
      now,
    }),
    setupInFlight: setupInFlightOfState(host) && !parked,
    preparing: args.preparing,
    setupRunning: args.setupRunning,
  })
  return {
    entries,
    action,
    resumable,
    heldEndingIds,
    inboxHead: Math.max(0, ...entries.map((entry) => entry.inboxId)),
    shellsRunning: runningShells > 0,
    shellsOwedSince: hold.owedSince,
    failure,
    preparedBefore,
    promptWaiting: waitingPromptIds.length > 0,
    waitingPromptIds,
    queuedAt: queuedPromptAtOfState({ state: host, entries, threadId: args.threadId }),
    wakeRetryPending,
  }
}
