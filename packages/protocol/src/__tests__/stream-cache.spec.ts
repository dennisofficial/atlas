import { describe, expect, it } from 'bun:test'

import { EStreamCacheOutcome, EStreamSubscribeKind } from '../stream-constants'
import { streamClientMessageSchema } from '../stream-client'

const subscribe = {
  type: 'subscribe' as const,
  id: 's1',
  kind: EStreamSubscribeKind.Session as const,
  sessionId: 'session-1',
}

describe('stream cache telemetry', () => {
  it.each(Object.values(EStreamCacheOutcome))('accepts the %s cache outcome', (cache) => {
    const input = { ...subscribe, cache, hydrateMs: 225 }
    expect(streamClientMessageSchema.parse(input)).toEqual(input)
  })

  it('accepts cache health telemetry including explicit zero values', () => {
    for (const count of [0, 2]) {
      const input = {
        ...subscribe,
        writeFailures: count,
        degraded: count > 0,
        skippedEvents: count,
        unreadableBase: count,
      }
      expect(streamClientMessageSchema.parse(input)).toEqual(input)
    }
  })

  for (const field of ['writeFailures', 'skippedEvents', 'unreadableBase']) {
    it.each([-1, 0.5, Number.POSITIVE_INFINITY])(`rejects ${field} %s`, (value) => {
      expect(streamClientMessageSchema.safeParse({ ...subscribe, [field]: value }).success).toBe(
        false,
      )
    })
  }

  it('accepts an error name of up to 64 characters and rejects a longer one', () => {
    const input = {
      ...subscribe,
      writeError: 'Q'.repeat(64),
      hydrateError: 'QuotaExceededError',
    }
    expect(streamClientMessageSchema.parse(input)).toEqual(input)
    for (const field of ['writeError', 'hydrateError']) {
      expect(
        streamClientMessageSchema.safeParse({ ...subscribe, [field]: 'Q'.repeat(65) }).success,
      ).toBe(false)
      expect(streamClientMessageSchema.safeParse({ ...subscribe, [field]: 7 }).success).toBe(false)
    }
  })

  it('rejects a non-boolean degraded flag and unknown fields', () => {
    expect(streamClientMessageSchema.safeParse({ ...subscribe, degraded: 1 }).success).toBe(false)
    expect(streamClientMessageSchema.safeParse({ ...subscribe, unknown: 1 }).success).toBe(false)
  })

  it('keeps cache telemetry optional', () => {
    expect(streamClientMessageSchema.parse(subscribe)).toEqual(subscribe)
  })

  it.each([-1, 0.5, Number.POSITIVE_INFINITY])('rejects hydrateMs %s', (hydrateMs) => {
    expect(streamClientMessageSchema.safeParse({ ...subscribe, hydrateMs }).success).toBe(false)
  })

  it('rejects an unknown cache outcome', () => {
    expect(streamClientMessageSchema.safeParse({ ...subscribe, cache: 'unknown' }).success).toBe(
      false,
    )
  })
})
