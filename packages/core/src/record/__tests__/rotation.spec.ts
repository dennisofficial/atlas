import { describe, expect, it } from 'bun:test'

import {
  latestRotationOf,
  NO_ROTATION,
  projectedEvents,
  reliefSince,
  rotationStartSeq,
} from '../rotation'
import { log } from '../../assembly/__tests__/log-fixture'
import type { Event } from '../../events/envelope'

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

const summarised: Event = {
  type: 'history-summarised',
  seq: 3,
} as unknown as Event

describe('reliefSince', () => {
  it('is false for a log without relief', () => {
    expect(reliefSince({ events: log([{ type: 'user-said', text: 'hi' }]), seq: undefined })).toBe(
      false,
    )
  })

  it('is true for a rotation after the seq', () => {
    expect(reliefSince({ events: first, seq: 2 })).toBe(true)
  })

  it('is true for a summary after the seq', () => {
    const events = [...log([{ type: 'user-said', text: 'one' }]), summarised]
    expect(reliefSince({ events, seq: 1 })).toBe(true)
  })

  it('is false when the relief is at or before the seq', () => {
    expect(reliefSince({ events: first, seq: 4 })).toBe(false)
    expect(
      reliefSince({ events: [...log([{ type: 'user-said', text: 'one' }]), summarised], seq: 3 }),
    ).toBe(false)
  })
})
