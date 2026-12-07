import { describe, expect, it } from 'bun:test'

import { EPrStreamEnd } from '@dltech/atlas-github'

import { prStatesStreamEndedLine } from '../github-pr-states.stream'

describe('prStatesStreamEndedLine', () => {
  it('states the end reason, lifetime and frame count of a states stream, keyed by user', () => {
    const line = prStatesStreamEndedLine({
      userId: 'user-1',
      ending: { reason: EPrStreamEnd.SignalAborted, lifetimeMs: 77, frames: 12 },
    })

    expect(JSON.parse(line)).toEqual({
      event: 'pr-states-stream-ended',
      userId: 'user-1',
      reason: 'signal-aborted',
      lifetimeMs: 77,
      frames: 12,
    })
  })
})
