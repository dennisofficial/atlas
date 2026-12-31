import { describe, expect, it } from 'bun:test'

import { cardedInboxIdsOf } from '@dltech/atlas-client/transcript'
import {
  EAgentStart,
  EAgentStatus,
  chainEvents,
  pendingInputsOf,
  toRunId,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { ETurnKind, turnsOf } from '@/features/threads/data/transcript-turns'
import {
  DOCK_ROW_ID,
  EFeedRow,
  feedRowsOf,
  type FeedRow,
} from '@/features/threads/data/transcript-spawn-feed'

import { queuedRowsOf } from '../queued-transcript'
import { sessionTranscriptOf } from '../session-transcript'

const AT = '2026-12-31T16:20:00.000Z'

const spawned = (agentId: string): RecordEventBody => ({
  type: 'agent-spawned',
  agentId: toThreadId(agentId),
  agentType: 'reviewer',
  intent: `Review ${agentId}`,
  mode: EAgentStart.Fresh,
})

const ending = (agentId: string) => ({
  type: 'agent-ended' as const,
  agentId: toThreadId(agentId),
  agentType: 'reviewer',
  intent: `Review ${agentId}`,
  status: EAgentStatus.Finished,
  prose: `Read all of ${agentId}`,
  turns: 2,
  toolCalls: 5,
})

const posted = (args: { agentId: string; inboxId: number }): RecordEventBody => ({
  type: 'input-posted',
  inboxId: args.inboxId,
  kind: 'event',
  postedAt: '2026-12-31T16:24:03.000Z',
  event: ending(args.agentId),
})

const shownOf = (bodies: readonly RecordEventBody[]) => {
  const events = chainEvents({
    threadId: toThreadId('thread-1'),
    runId: toRunId('run-1'),
    epoch: 1,
    at: AT,
    from: undefined,
    bodies,
  })
  const pending = pendingInputsOf(events)
  const { items, spawns } = sessionTranscriptOf({
    events,
    foldable: events,
    pending,
    overlay: undefined,
    toolOutputs: new Map(),
    status: undefined,
    view: undefined,
  })
  return {
    feed: feedRowsOf({ turns: turnsOf({ items, working: true }), feed: spawns }),
    queued: queuedRowsOf({
      pending,
      events: [],
      staged: [],
      hiddenInboxIds: cardedInboxIdsOf({
        agents: spawns.docked,
        shells: spawns.shells?.docked ?? [],
      }),
    }),
  }
}

const cardStatusesOf = (rows: readonly FeedRow[]) =>
  rows.flatMap((row) =>
    row.kind === EFeedRow.Spawns
      ? [
          [
            row.id === DOCK_ROW_ID,
            row.members.map((member) => ('status' in member.item ? member.item.status : 'shell')),
          ],
        ]
      : [],
  )

describe('a sub-agent that finished while the parent is busy', () => {
  const waiting = [spawned('a'), spawned('b'), posted({ agentId: 'a', inboxId: 7 })]

  it('is done in the docked card and has no queued row of its own', () => {
    const { feed, queued } = shownOf(waiting)
    expect(cardStatusesOf(feed)).toEqual([[true, [EAgentStatus.Finished, EAgentStatus.Running]]])
    expect(queued).toEqual([])
  })

  it('lands once in the transcript when the parent reads it', () => {
    const { feed, queued } = shownOf([
      ...waiting,
      ending('a'),
      { type: 'input-consumed', inboxId: 7 },
    ])
    expect(cardStatusesOf(feed)).toEqual([
      [false, [EAgentStatus.Finished]],
      [true, [EAgentStatus.Running]],
    ])
    expect(queued).toEqual([])
  })

  it('keeps its queued row when its card is not loaded', () => {
    const { queued } = shownOf([posted({ agentId: 'a', inboxId: 7 })])
    expect(queued.map((row) => row.turn.kind)).toEqual([ETurnKind.Report])
  })
})
