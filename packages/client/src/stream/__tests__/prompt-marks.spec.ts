import { describe, expect, it } from 'bun:test'

import type { PromptMark, RecordEvent } from '@dltech/atlas-core'

import { railJumpKeysOf, railPromptMarksOf } from '../prompt-marks'
import { mintEvents, userSaid } from './support'

const events = mintEvents({
  bodies: [userSaid('one'), userSaid('two'), userSaid('three')],
})

const markOf = (event: RecordEvent): PromptMark => ({
  key: `${event.id}`,
  seq: event.seq,
  preview: `prompt ${event.seq}`,
  text: `prompt ${event.seq}`,
})

const prompts = events.map(markOf)

describe('rail prompt marks', () => {
  it('says which marks the loaded window holds', () => {
    const rail = railPromptMarksOf({ prompts, events: events.slice(0, 2) })
    expect(rail.map((held) => [held.seq, held.loaded])).toEqual([
      [1, true],
      [2, true],
      [3, false],
    ])
  })

  it('keeps the order and the preview of the source marks', () => {
    const rail = railPromptMarksOf({ prompts, events: [] })
    expect(rail.map((held) => held.seq)).toEqual([1, 2, 3])
    expect(rail[0]?.preview).toBe('prompt 1')
  })

  it('offers the nearest earlier mark when a merged prompt has no row of its own', () => {
    expect(
      railJumpKeysOf({ marks: railPromptMarksOf({ prompts, events }), key: `${events[1]?.id}` }),
    ).toEqual([`${events[1]?.id}`, `${events[0]?.id}`])
  })

  it('has nowhere to jump for a key it does not know', () => {
    expect(railJumpKeysOf({ marks: railPromptMarksOf({ prompts, events }), key: 'gone' })).toEqual(
      [],
    )
  })
})
