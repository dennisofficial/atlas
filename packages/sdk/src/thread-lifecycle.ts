import {
  EDecision,
  isResumableOf,
  loopStateOf,
  outstandingApprovalOf,
  rowsOwnedBy,
  type EventDraft,
  type IdPort,
  type ThreadId,
} from '@dltech/atlas-core'
import { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'
import type { Event, RunFailure } from '@dltech/atlas-core'

import { FINAL_ANSWER_TOOL_NAME } from './controls'
import type { SdkIntake } from './intake'
import {
  EAgentStatus,
  type AgentStatus,
  type LifecycleMark,
  type RuntimeSnapshot,
} from './lifecycle'
import type { AgentRuntime, RuntimeLease } from './runtime'
import { coreEventsOf, type SdkRecord } from './store-record'
import type { TurnResult } from './types'

type Thread = {
  threadId: ThreadId
  runtime: AgentRuntime | undefined
  record: SdkRecord
  intake: SdkIntake
  ids: IdPort
}

export const statusOf = ({
  snapshot,
  threadId,
}: {
  snapshot: RuntimeSnapshot
  threadId: ThreadId
}): AgentStatus => {
  const { pendingInputs, mark, live } = snapshot
  const stopping = mark?.status === EAgentStatus.Stopping
  if (live)
    return { status: stopping ? EAgentStatus.Stopping : EAgentStatus.Running, pendingInputs }
  if (stopping) {
    const fresh = (snapshot.lastPendingId ?? 0) > (mark.through ?? 0)
    return { status: fresh ? EAgentStatus.Recoverable : EAgentStatus.Cancelled, pendingInputs }
  }
  const events = rowsOwnedBy({ events: coreEventsOf(snapshot.events), threadId })
  const state = loopStateOf({ events })
  const callId = outstandingApprovalOf(state)
  if (callId !== undefined) return { status: EAgentStatus.AwaitingApproval, callId, pendingInputs }
  if (mark?.status === EAgentStatus.Paused && pendingInputs <= (mark.pendingAtPause ?? 0)) {
    return { status: EAgentStatus.Paused, pendingInputs, stopReason: mark.stopReason }
  }
  if (pendingInputs) return { status: EAgentStatus.Recoverable, pendingInputs }
  if (mark)
    return {
      status: mark.status,
      pendingInputs,
      stopReason: mark.stopReason,
      ...(mark.status === EAgentStatus.Failed ? withFailure(failureOf(events)) : {}),
    }
  if (state.stoppedSincePrompt) return { status: EAgentStatus.Cancelled, pendingInputs }
  if (state.parked.size > 0) return { status: EAgentStatus.Paused, pendingInputs }
  if (isResumableOf(state)) return { status: EAgentStatus.Recoverable, pendingInputs }
  return { status: state.lastAssistant ? EAgentStatus.Completed : EAgentStatus.Idle, pendingInputs }
}

export class ThreadLifecycle {
  private local: LifecycleMark | undefined

  constructor(private readonly thread: Thread) {}

  async snapshot(args: {
    active: boolean
    opening: boolean
    stopping: boolean
  }): Promise<{ events: readonly unknown[]; status: AgentStatus }> {
    const { runtime, record, intake, threadId } = this.thread
    const snapshot = runtime?.inspect
      ? await runtime.inspect(threadId)
      : {
          live: args.active,
          events: runtime ? await runtime.load(threadId) : await record.rows(threadId),
          pendingInputs: intake.queued,
          mark: this.local,
        }
    const { events, pendingInputs } = snapshot
    if (args.stopping) return { events, status: { status: EAgentStatus.Stopping, pendingInputs } }
    if (args.opening && !snapshot.live)
      return { events, status: { status: EAgentStatus.Running, pendingInputs } }
    return { events, status: statusOf({ snapshot, threadId }) }
  }

  async save(args: {
    lease: RuntimeLease | undefined
    mark: LifecycleMark | undefined
  }): Promise<void> {
    await args.lease?.mark?.(args.mark)
    this.local = args.mark
  }

  async restore(lease: RuntimeLease | undefined): Promise<LifecycleMark | undefined> {
    const { runtime, threadId } = this.thread
    const mark = lease?.readMark
      ? await lease.readMark()
      : ((await runtime?.inspect?.(threadId))?.mark ?? this.local)
    if (mark?.status === EAgentStatus.Stopping) await this.cancel({ lease, through: mark.through })
    return mark
  }

  async intent(lease: RuntimeLease | undefined): Promise<number> {
    const through = (await lease?.pending())?.at(-1)?.id ?? 0
    await this.save({ lease, mark: { status: EAgentStatus.Stopping, through } })
    return through
  }

  async cancel(args: {
    lease: RuntimeLease | undefined
    through: number | undefined
  }): Promise<void> {
    const { record, threadId, intake, ids } = this.thread
    const { lease, through } = args
    const state = await record.loopState({ threadId })
    const drafts: EventDraft[] = []
    for (const callId of state.approvals.keys()) {
      drafts.push({ type: 'approval-answered', callId, decision: EDecision.Deny })
    }
    for (const { callId, name } of state.pending) {
      drafts.push(
        state.dispatched.has(callId)
          ? {
              type: 'tool-result',
              callId,
              name,
              interrupted: true,
              error: { message: 'Stopped during execution; check the effect before retrying.' },
            }
          : {
              type: 'tool-denied',
              callId,
              name,
              interrupted: true,
              reason: 'Stopped before execution.',
            },
      )
    }
    if (drafts.length || (!state.empty && !state.stoppedSincePrompt)) {
      drafts.push({ type: 'assistant-said', parts: [], interrupted: true, stopped: true })
      await record.append({ threadId, runId: ids.nextRunId(), drafts })
    }
    if (lease && through !== undefined) {
      const discard = (await lease.pending()).filter(({ id }) => id <= through).map(({ id }) => id)
      if (discard.length) await lease.discard(discard)
    }
    await intake.clear()
    await this.save({ lease, mark: { status: EAgentStatus.Cancelled } })
  }

  async settle(args: { lease: RuntimeLease | undefined; result: TurnResult }): Promise<void> {
    const { lease, result } = args
    if (result.status === ETurnStatus.Idle || result.status === ETurnStatus.Paused) return
    const status = settledStatus(result)
    const pendingAtPause =
      status === EAgentStatus.Paused
        ? ((await lease?.pending())?.length ?? this.thread.intake.queued)
        : undefined
    const { runId } = result
    const answer =
      lease && status === EAgentStatus.Completed && result.output !== undefined
        ? answerEventOf(this.thread.record.eventsOf(this.thread.threadId))
        : undefined
    await this.save({
      lease,
      mark: {
        status,
        stopReason: result.stopReason,
        pendingAtPause,
        ...(answer && { reply: { runId, seq: answer.seq } }),
      },
    })
  }
}

const failureOf = (events: readonly Event[]): RunFailure | undefined => {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event === undefined) continue
    if (event.type === 'run-failed') return event.failure
    if (event.type === 'user-said') return undefined
  }
  return undefined
}

const withFailure = (failure: RunFailure | undefined): { failure?: RunFailure } =>
  failure === undefined ? {} : { failure }

const answerEventOf = (events: readonly Event[]): { seq: number } | undefined =>
  events.findLast(
    (event) =>
      event.type === 'tool-result' &&
      event.name === FINAL_ANSWER_TOOL_NAME &&
      event.error === undefined,
  )

const settledStatus = (outcome: TurnOutcome): LifecycleMark['status'] => {
  if (outcome.status === ETurnStatus.Failed) return EAgentStatus.Failed
  if (outcome.status === ETurnStatus.Completed) return EAgentStatus.Completed
  return EAgentStatus.Paused
}
