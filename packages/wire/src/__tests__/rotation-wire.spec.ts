import { describe, expect, it } from 'bun:test'

import { channelSignalSchema, EWireRotationPhase, rotationStateWireSchema } from '../index'

describe('rotation state wire schema', () => {
  it('accepts a failed state with a null or absent reason', () => {
    expect(
      rotationStateWireSchema.safeParse({ phase: EWireRotationPhase.Failed, reason: null }).success,
    ).toBe(true)
    expect(
      rotationStateWireSchema.safeParse({ phase: EWireRotationPhase.Summarising }).success,
    ).toBe(true)
  })

  it('refuses a negative watermark and drops a stale successor field', () => {
    expect(
      rotationStateWireSchema.safeParse({ phase: EWireRotationPhase.Done, watermarkSeq: -1 })
        .success,
    ).toBe(false)
    expect(
      rotationStateWireSchema.parse({ phase: EWireRotationPhase.Done, successor: 'thread-2' }),
    ).toEqual({
      phase: EWireRotationPhase.Done,
    })
  })

  it('refuses a phase outside the enum', () => {
    expect(rotationStateWireSchema.safeParse({ phase: 'sideways' }).success).toBe(false)
  })
})

describe('the rotation-changed signal', () => {
  it('decodes through channelSignalSchema', () => {
    const signal = {
      type: 'rotation-changed' as const,
      rotation: { phase: EWireRotationPhase.Done, watermarkSeq: 7 },
    }

    expect(channelSignalSchema.parse(JSON.parse(JSON.stringify(signal)))).toEqual(signal)
  })
})
