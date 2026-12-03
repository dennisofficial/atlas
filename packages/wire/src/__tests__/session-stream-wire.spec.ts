import { describe, expect, it } from 'bun:test'
import { EStreamCacheOutcome } from '@dltech/atlas-protocol'

import { sessionStreamFollowInputSchema } from '../session-stream-wire'

const follow = { sessionId: 'session-1' }

describe('session stream follow telemetry', () => {
  it.each(Object.values(EStreamCacheOutcome))('accepts the %s cache outcome', (cache) => {
    const input = { ...follow, cache, hydrateMs: 225 }
    expect(sessionStreamFollowInputSchema.parse(input)).toEqual(input)
  })

  it('accepts cache health telemetry including explicit zero values', () => {
    for (const count of [0, 2]) {
      const input = {
        ...follow,
        writeFailures: count,
        degraded: count > 0,
        skippedEvents: count,
        unreadableBase: count,
      }
      expect(sessionStreamFollowInputSchema.parse(input)).toEqual(input)
    }
  })

  for (const field of ['writeFailures', 'skippedEvents', 'unreadableBase']) {
    it.each([-1, 0.5, Number.POSITIVE_INFINITY])(`rejects ${field} %s`, (value) => {
      expect(sessionStreamFollowInputSchema.safeParse({ ...follow, [field]: value }).success).toBe(
        false,
      )
    })
  }

  it('accepts an error name of up to 64 characters and rejects a longer one', () => {
    const input = { ...follow, writeError: 'Q'.repeat(64), hydrateError: 'DataCloneError' }
    expect(sessionStreamFollowInputSchema.parse(input)).toEqual(input)
    for (const field of ['writeError', 'hydrateError']) {
      expect(
        sessionStreamFollowInputSchema.safeParse({ ...follow, [field]: 'Q'.repeat(65) }).success,
      ).toBe(false)
    }
  })

  it('rejects a non-boolean degraded flag and unknown fields', () => {
    expect(sessionStreamFollowInputSchema.safeParse({ ...follow, degraded: 1 }).success).toBe(false)
    expect(sessionStreamFollowInputSchema.safeParse({ ...follow, unknown: 1 }).success).toBe(false)
  })

  it('accepts older clients without cache telemetry', () => {
    expect(sessionStreamFollowInputSchema.parse(follow)).toEqual(follow)
  })

  it('accepts the client protocol version when it is declared', () => {
    expect(sessionStreamFollowInputSchema.parse({ ...follow, protocolVersion: 4 })).toEqual({
      ...follow,
      protocolVersion: 4,
    })
    expect(
      sessionStreamFollowInputSchema.safeParse({ ...follow, protocolVersion: 0 }).success,
    ).toBe(false)
  })

  it.each([-1, 0.5, Number.POSITIVE_INFINITY])('rejects hydrateMs %s', (hydrateMs) => {
    expect(sessionStreamFollowInputSchema.safeParse({ ...follow, hydrateMs }).success).toBe(false)
  })

  it('rejects an unknown cache outcome', () => {
    expect(sessionStreamFollowInputSchema.safeParse({ ...follow, cache: 'unknown' }).success).toBe(
      false,
    )
  })
})
