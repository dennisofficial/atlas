import {
  pendingNoticesOf,
  shellKey,
  stampEvent,
  toEventId,
  toRunId,
  toThreadId,
  type EventBody,
  type EventOfType,
  type PendingInputsState,
  type RecordEvent,
} from '@dltech/atlas-core'

const QUEUED_ENDING_ID = 'queued-ending'

export type SessionInbox = {
  pending: PendingInputsState
  events: readonly RecordEvent[]
}

export type QueuedAgentEnding = { inboxId: number; event: EventOfType<'agent-ended'> }

export type QueuedShellEnding = {
  inboxId: number
  at: string
  ending: Extract<EventBody, { type: 'background-shell-ended' }>
}

export type AgentFinish = { type: 'agent-finished'; agentId: string; seq: number; at: string }

export const queuedAgentEndingsOf = (pending: PendingInputsState): QueuedAgentEnding[] =>
  pendingNoticesOf(pending).flatMap((input) => {
    if (input.event?.type !== 'agent-ended') return []
    const event = stampEvent({
      draft: input.event,
      envelope: {
        id: toEventId(`${QUEUED_ENDING_ID}-${input.inboxId}`),
        seq: input.seq,
        threadId: toThreadId(QUEUED_ENDING_ID),
        runId: toRunId(QUEUED_ENDING_ID),
        depth: 0,
        at: input.at,
      },
    })
    return [{ inboxId: input.inboxId, event }]
  })

export const agentFinishesOf = (events: readonly RecordEvent[]): AgentFinish[] =>
  events.flatMap((event) =>
    event.type === 'input-posted' && event.event?.type === 'agent-ended'
      ? [
          {
            type: 'agent-finished',
            agentId: event.event.agentId,
            seq: event.seq,
            at: event.postedAt,
          },
        ]
      : [],
  )

export const queuedShellEndingsOf = (
  pending: PendingInputsState,
): ReadonlyMap<string, QueuedShellEnding> =>
  new Map(
    pendingNoticesOf(pending).flatMap((input) =>
      input.event?.type === 'background-shell-ended'
        ? [
            [
              shellKey(input.event),
              { inboxId: input.inboxId, at: input.at, ending: input.event },
            ] as const,
          ]
        : [],
    ),
  )

export const shellFinishesOf = (events: readonly RecordEvent[]): ReadonlyMap<string, string> =>
  new Map(
    events.flatMap((event) =>
      event.type === 'input-posted' && event.event?.type === 'background-shell-ended'
        ? [[shellKey(event.event), event.postedAt] as const]
        : [],
    ),
  )

type Queueable = { queuedInboxId?: number | undefined }

export const cardedInboxIdsOf = (args: {
  agents: readonly Queueable[]
  shells: readonly Queueable[]
}): ReadonlySet<number> =>
  new Set(
    [...args.agents, ...args.shells].flatMap((item) =>
      item.queuedInboxId === undefined ? [] : [item.queuedInboxId],
    ),
  )
