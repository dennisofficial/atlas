import {
  EInputConsumed,
  INBOX_KIND_STOP,
  openTurnOfState,
  pendingCallsOf,
  type InboxEntry,
  type PendingCall,
  type ThreadId,
} from '@dltech/atlas-core'

import { scopeKeyOf } from '../calls/call-scope'
import { settledWithin } from './crew/child-turns'
import { DRAIN_STREAM_ABORT_CAP_MS, ARCHIVE_SETTLE_CAP_MS } from './drain-cap'
import type { HeldSessionDeps } from './held-session-deps'
import type { SessionRuntime } from './ports'
import type { AppendBody } from './record/append-drafts'
import type { SessionRecord } from './record/record-adapter'
import { payStopDebts, stopOwedDraftOf } from './stop-debts'
import { turnEndDraftsFrom } from './turn-end-drafts'
import { STOPPED_BY_OPERATOR } from './turn-boundary'

const interruptedDraftOf = (call: PendingCall) => ({
  type: 'tool-result' as const,
  callId: call.callId,
  name: call.name,
  interrupted: true,
  error: { message: `${call.name} was cancelled because the session was archived` },
})

export const stopOutstandingCallsOf = async (args: {
  deps: HeldSessionDeps
  record: SessionRecord | undefined
  runtime: SessionRuntime | undefined
  threadId: ThreadId
}): Promise<void> => {
  const { record, runtime } = args
  if (record === undefined || runtime === undefined) return
  const calls = pendingCallsOf(record.eventCache().loopState())
  if (calls.length === 0) return
  const runId = () => args.deps.ids.nextRunId()
  await record.append({
    threadId: record.threadId,
    runId: runId(),
    drafts: calls.map((call) =>
      stopOwedDraftOf(scopeKeyOf({ runId: call.runId, callId: call.callId })),
    ),
  })
  payStopDebts({ record, calls: runtime.remoteCalls, runId })
  await record.append({
    threadId: record.threadId,
    runId: runId(),
    drafts: calls.map(interruptedDraftOf),
  })
}

export const closeArchivedTurnOf = async (args: {
  deps: HeldSessionDeps
  record: SessionRecord | undefined
  entries: readonly InboxEntry[]
}): Promise<void> => {
  const { deps, record } = args
  if (record === undefined) return
  const open = openTurnOfState(record.eventCache().hostState())
  const ended: AppendBody[] =
    open === null
      ? []
      : await turnEndDraftsFrom({
          cache: record.eventCache(),
          turnId: open.turnId,
          ending: STOPPED_BY_OPERATOR,
        })
  const consumed: AppendBody[] = args.entries
    .filter((entry) => entry.kind === INBOX_KIND_STOP && entry.consumedSeq === null)
    .map((entry) => ({
      type: 'input-consumed' as const,
      inboxId: entry.inboxId,
      consumed: EInputConsumed.Stop,
    }))
  if (ended.length === 0 && consumed.length === 0) return
  await record.append({
    threadId: record.threadId,
    runId: deps.ids.nextRunId(),
    drafts: [...ended, ...consumed],
  })
}

export const settleArchivedSummaryOf = async (args: {
  deps: HeldSessionDeps
  abandon(): Promise<void>
}): Promise<boolean> => {
  const settled = await settledWithin({
    timers: args.deps.timers,
    ms: DRAIN_STREAM_ABORT_CAP_MS,
    done: args.abandon().catch(() => undefined),
  })
  if (!settled) {
    args.deps.log?.warn({
      source: 'holder.archive',
      message: `the summary of ${args.deps.sessionId} outlived its ${DRAIN_STREAM_ABORT_CAP_MS}ms abort; releasing without it`,
    })
  }
  return settled
}

export const settleArchivedCrewOf = async (args: {
  deps: HeldSessionDeps
  record: SessionRecord | undefined
  runtime: SessionRuntime | undefined
  requestStop(): Promise<void>
  settleIdle(): Promise<void>
}): Promise<boolean> => {
  let failure: unknown
  const running = args.requestStop().catch((error: unknown) => {
    failure = error
  })
  const settled = await settledWithin({
    timers: args.deps.timers,
    ms: ARCHIVE_SETTLE_CAP_MS,
    done: running,
  })
  if (failure !== undefined) throw failure
  if (!settled) {
    args.deps.log?.warn({
      source: 'holder.archive',
      message: `settling the sub-agents of ${args.deps.sessionId} passed ${ARCHIVE_SETTLE_CAP_MS}ms; handing the session back`,
    })
    return false
  }
  await args.settleIdle()
  const { record, runtime } = args
  if (record === undefined || runtime === undefined) return true
  payStopDebts({ record, calls: runtime.remoteCalls, runId: () => args.deps.ids.nextRunId() })
  return true
}
