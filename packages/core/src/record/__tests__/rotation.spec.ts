import { describe, expect, it } from 'bun:test'

import {
  latestReliefSeq,
  latestRotationOf,
  NO_ROTATION,
  pendingRotationOf,
  projectedEvents,
  reliefSince,
  rotationStartSeq,
} from '../rotation'
import { log } from '../../assembly/__tests__/log-fixture'
import { ECompactionAnchor } from '../../events/body'
import type { Event } from '../../events/envelope'
import { chainEvents } from '../chain-events'
import { toLoopEvent } from '../loop-events'
import { NOW, runId, threadId } from './support'

const agent = { agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' } as const

describe('pendingRotationOf', () => {
  it('is undefined when the thread never recorded one', () => {
    expect(pendingRotationOf(log([{ type: 'user-said', text: 'hi' }]))).toBeUndefined()
  })

  it('returns the pending notice after the latest boundary', () => {
    const events = log([
      { type: 'user-said', text: 'a sub-agent runs' },
      { type: 'rotation-pending', agents: [agent], auto: { percent: 90 } },
      { type: 'user-said', text: 'wait' },
    ])

    expect(pendingRotationOf(events)?.auto).toEqual({ percent: 90 })
  })

  it('is undefined once a rotation landed after it', () => {
    const events = log([
      { type: 'user-said', text: 'a sub-agent runs' },
      { type: 'rotation-pending', agents: [agent] },
      { type: 'rotated', handoff: 'the brief' },
    ])

    expect(pendingRotationOf(events)).toBeUndefined()
  })

  it('returns the newest pending after the boundary', () => {
    const events = log([
      { type: 'rotated', handoff: 'the old brief' },
      { type: 'rotation-pending', agents: [agent], auto: { percent: 86 } },
      { type: 'rotation-pending', agents: [agent], instructions: 'ship it' },
    ])

    expect(pendingRotationOf(events)?.instructions).toBe('ship it')
  })
})

const first = log([
  { type: 'user-said', text: 'one' },
  { type: 'rotated', handoff: 'first brief' },
  { type: 'user-said', text: 'two' },
  { type: 'rotated', handoff: 'second brief' },
  { type: 'user-said', text: 'three' },
])

describe('latestRotationOf', () => {
  it('is undefined when the thread never rotated', () => {
    expect(latestRotationOf(log([{ type: 'user-said', text: 'hi' }]))).toBeUndefined()
  })

  it('returns the last rotation marker', () => {
    expect(latestRotationOf(first)?.handoff).toBe('second brief')
  })
})

describe('rotationStartSeq', () => {
  it('is NO_ROTATION without a boundary', () => {
    expect(rotationStartSeq(log([{ type: 'user-said', text: 'hi' }]))).toBe(NO_ROTATION)
  })

  it('is the seq of the last boundary', () => {
    expect(rotationStartSeq(first)).toBe(4)
  })
})

describe('projectedEvents', () => {
  it('returns the whole log when there is no boundary', () => {
    const events = log([{ type: 'user-said', text: 'one' }])
    expect(projectedEvents(events)).toEqual(events)
  })

  it('returns the boundary and its tail', () => {
    const events = log([
      { type: 'user-said', text: 'one' },
      { type: 'rotated', handoff: 'brief' },
      { type: 'user-said', text: 'two' },
    ])
    expect(projectedEvents(events).map((event) => event.seq)).toEqual([2, 3])
  })

  it('returns only the later tail when the thread rotated twice', () => {
    expect(projectedEvents(first).map((event) => event.seq)).toEqual([4, 5])
  })
})

const compactionOf = (): Event | undefined => {
  const summary = chainEvents({
    threadId,
    runId,
    epoch: 1,
    at: NOW,
    bodies: [
      { type: 'user-said', text: 'one' },
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 1,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the opening exchange',
      },
    ],
  }).findLast((event) => event.type === 'history-summarised')
  return summary === undefined ? undefined : toLoopEvent({ event: summary })
}

const withCompaction = (): Event[] => {
  const compaction = compactionOf()
  const opening = log([{ type: 'user-said', text: 'one' }])
  return compaction === undefined ? opening : [...opening, compaction]
}

describe('reliefSince', () => {
  it('is false for a log without relief', () => {
    expect(reliefSince({ events: log([{ type: 'user-said', text: 'hi' }]), seq: undefined })).toBe(
      false,
    )
  })

  it('is true for a rotation after the seq', () => {
    expect(reliefSince({ events: first, seq: 2 })).toBe(true)
  })

  it('is true for a compaction after the seq', () => {
    expect(compactionOf()?.type).toBe('history-compacted')
    expect(reliefSince({ events: withCompaction(), seq: 1 })).toBe(true)
  })

  it('is false when the relief is at or before the seq', () => {
    expect(reliefSince({ events: first, seq: 4 })).toBe(false)
    expect(reliefSince({ events: withCompaction(), seq: 2 })).toBe(false)
  })
})

describe('latestReliefSeq', () => {
  it('is undefined without relief', () => {
    expect(latestReliefSeq(log([{ type: 'user-said', text: 'hi' }]))).toBeUndefined()
  })

  it('is the seq of the newest marker', () => {
    expect(latestReliefSeq(first)).toBe(4)
  })
})
