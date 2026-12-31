import { describe, expect, it } from 'bun:test'

import {
  EAgentStatus,
  pendingInputsOf,
  recordEventSchema,
  type Event,
  type RecordEvent,
} from '@dltech/atlas-core'
import { spawnDockOf, spawnItemsOf } from '@dltech/atlas-client/transcript'

import { deriveTranscript } from '../../../../store'
import { frameOf } from '../../../__tests__/transcript-fixture'
import { Transcript } from '../../transcript'
import { DOCK_KEY, ESpawnDisplayKind, spawnDisplayEntriesOf } from '../spawn-entries'

const at = (seconds: number): string =>
  new Date(Date.parse('2026-12-31T16:20:00.000Z') + seconds * 1000).toISOString()

const NOW = Date.parse(at(327))

const eventOf = (args: {
  seq: number
  seconds: number
  body: Record<string, unknown>
}): RecordEvent =>
  recordEventSchema.parse({
    id: `evt_${args.seq}`,
    seq: args.seq,
    threadId: 'thr_main',
    runId: 'run_1',
    depth: 0,
    at: at(args.seconds),
    epoch: 0,
    prevHash: '0'.repeat(64),
    ...args.body,
  })

const spawned = (args: { seq: number; agentId: string }) =>
  eventOf({
    seq: args.seq,
    seconds: 0,
    body: {
      type: 'agent-spawned',
      agentId: args.agentId,
      agentType: 'reviewer',
      intent: `Review ${args.agentId}`,
      mode: 'fresh',
    },
  })

const ENDING = {
  type: 'agent-ended',
  agentId: 'alpha',
  agentType: 'reviewer',
  intent: 'Review alpha',
  status: EAgentStatus.Finished,
  prose: 'Found 3 issues',
  turns: 2,
  toolCalls: 5,
}

const posted = (args: { seq: number; seconds: number }) =>
  eventOf({
    ...args,
    body: {
      type: 'input-posted',
      inboxId: 7,
      kind: 'event',
      postedAt: at(args.seconds),
      event: ENDING,
    },
  })

const cardOf = (record: readonly RecordEvent[]) => {
  const events = record as readonly Event[]
  const spawns = spawnItemsOf({
    events,
    inbox: { pending: pendingInputsOf(record), events: record },
  })
  return {
    model: deriveTranscript({ events, signals: [] }),
    spawns,
    ...spawnDockOf({ items: spawns }),
  }
}

describe('a sub-agent that finished while the parent is busy', () => {
  it('reads as done in the docked card, with its result and its own time', async () => {
    const { model, spawns, docked, landedIds } = cardOf([
      spawned({ seq: 1, agentId: 'alpha' }),
      spawned({ seq: 2, agentId: 'beta' }),
      posted({ seq: 3, seconds: 243 }),
    ])
    const frame = await frameOf(
      <Transcript
        model={model}
        width={100}
        now={NOW}
        cwd="/work"
        spawns={spawns}
        docked={docked}
        landedIds={landedIds}
      />,
      100,
    )
    expect(frame).toContain('1 running, 1 done')
    expect(frame).toContain('Found 3 issues')
    expect(frame).toContain('4m 3s')
  })

  it('keeps the row of an earlier ending while the next one waits', () => {
    const record = [
      spawned({ seq: 1, agentId: 'alpha' }),
      eventOf({ seq: 2, seconds: 10, body: ENDING }),
      eventOf({
        seq: 3,
        seconds: 20,
        body: {
          type: 'agent-restarted',
          agentId: 'alpha',
          agentType: 'reviewer',
          intent: 'Review alpha',
          via: 'message',
        },
      }),
      posted({ seq: 4, seconds: 30 }),
    ]
    const { model, spawns, docked, landedIds } = cardOf(record)
    const displays = spawnDisplayEntriesOf({
      entries: model.entries,
      spawns,
      events: record,
      docked,
      landedIds,
    })
    expect(displays.map((display) => [display.kind, display.key === DOCK_KEY])).toEqual([
      [ESpawnDisplayKind.Entry, false],
      [ESpawnDisplayKind.Group, true],
    ])
  })
})
