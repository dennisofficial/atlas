import { describe, expect, it } from 'bun:test'

import { type EventDraft } from '../body'
import { keptThroughCompaction } from '../../compaction/disposition'
import { ERewindDisposition, rewindDisposition } from '../rewind-disposition'
import { eventBodySchema } from '../schema'

const observations: EventDraft[] = [
  { type: 'checkout-observed', path: '/work/repo', branch: 'main', detached: false },
  { type: 'checkout-observed', path: '/work/repo', branch: null, detached: true },
  { type: 'checkout-observed', path: '/tmp/plain', branch: null, detached: false },
]

describe('checkout-observed', () => {
  it('round-trips a branch, a detached HEAD and a directory outside git', () => {
    for (const body of observations) expect(eventBodySchema.parse(body)).toEqual(body)
  })

  it('accepts an empty branch name, which a redactor can write, and rejects a missing path', () => {
    expect(
      eventBodySchema.safeParse({
        type: 'checkout-observed',
        path: '/r',
        branch: '',
        detached: false,
      }).success,
    ).toBe(true)
    expect(
      eventBodySchema.safeParse({ type: 'checkout-observed', branch: 'main', detached: false })
        .success,
    ).toBe(false)
  })

  it('survives compaction and rewind, since git state outlives the conversation', () => {
    expect(keptThroughCompaction('checkout-observed')).toBe(true)
    expect(rewindDisposition('checkout-observed')).toBe(ERewindDisposition.Keep)
  })
})
