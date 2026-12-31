import { describe, expect, it } from 'bun:test'

import { ESessionConnection, type SessionSnapshot } from '@dltech/atlas-client/stream'
import { cardedInboxIdsOf, createTranscriptFold } from '@dltech/atlas-client/transcript'
import { EAgentStatus, pendingInputsOf } from '@dltech/atlas-core'

import { ERowKind } from '../../rows'
import { queuedTranscriptOf } from '../queued-transcript'
import { eventSchema } from '../registered-plugins'
import { durableThreadOf, threadModelOf, viewOf } from '../rows'

const envelope = (seq: number) => ({
  id: `evt_${seq}`,
  seq,
  threadId: 'thr_1',
  runId: 'run_1',
  depth: 0,
  at: `2026-12-31T16:20:0${seq}.000Z`,
  epoch: 0,
  prevHash: '0'.repeat(64),
})

const spawned = (seq: number, agentId: string) => ({
  ...envelope(seq),
  type: 'agent-spawned',
  agentId,
  agentType: 'reviewer',
  intent: `Review ${agentId}`,
  mode: 'fresh',
})

const ENDING = {
  type: 'agent-ended',
  agentId: 'a',
  agentType: 'reviewer',
  intent: 'Review a',
  status: EAgentStatus.Finished,
  prose: 'Read all of a',
  turns: 2,
  toolCalls: 5,
}

const posted = {
  ...envelope(3),
  type: 'input-posted',
  inboxId: 7,
  kind: 'event',
  postedAt: '2026-12-31T16:20:03.000Z',
  event: ENDING,
}

const shownOf = (raw: readonly unknown[]) => {
  const events = raw.map((event) => eventSchema.parse(event))
  const snapshot: SessionSnapshot = {
    events,
    foldable: events,
    quickStops: [],
    pending: pendingInputsOf(events),
    cursor: undefined,
    status: undefined,
    overlay: undefined,
    prompts: [],
    shells: {},
    toolOutputs: new Map(),
    connection: ESessionConnection.Live,
    error: undefined,
    skipped: 0,
    writerAhead: false,
    fromCache: false,
  }
  const durable = durableThreadOf({ snapshot, fold: createTranscriptFold() })
  const model = threadModelOf({
    durable,
    overlay: snapshot.overlay,
    events,
    toolOutputs: snapshot.toolOutputs,
  })
  const view = viewOf({ durable, model, snapshot })
  const queued = queuedTranscriptOf({
    snapshot,
    staged: [],
    now: Date.parse('2026-12-31T16:21:00.000Z'),
    hiddenInboxIds: cardedInboxIdsOf({ agents: view.docked, shells: view.shells }),
  })
  return {
    docked: view.docked.map((item) => [item.agentId, item.status]),
    landed: view.rows.flatMap((row) => (row.kind === ERowKind.Spawn ? [row.agentId] : [])),
    queued: queued.rows.length,
  }
}

describe('a sub-agent that finished while the parent is busy', () => {
  const waiting = [spawned(1, 'a'), spawned(2, 'b'), posted]

  it('is done in the docked card and has no queued row of its own', () => {
    expect(shownOf(waiting)).toEqual({
      docked: [
        ['a', EAgentStatus.Finished],
        ['b', EAgentStatus.Running],
      ],
      landed: [],
      queued: 0,
    })
  })

  it('lands once in the transcript when the parent reads it', () => {
    const read = [
      ...waiting,
      { ...envelope(4), ...ENDING },
      { ...envelope(5), type: 'input-consumed', inboxId: 7 },
    ]
    expect(shownOf(read)).toEqual({
      docked: [['b', EAgentStatus.Running]],
      landed: ['a'],
      queued: 0,
    })
  })

  it('keeps its queued row when its card is not loaded', () => {
    expect(shownOf([posted])).toEqual({ docked: [], landed: [], queued: 1 })
  })
})
