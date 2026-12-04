import { describe, expect, it } from 'bun:test'
import { EPodPowerPhase } from '@dltech/atlas-core'

import { POD_START_SLOW_AFTER_MS, POD_START_SLOW_HINT, podStartHintOf } from '../pod-start-view'

const STARTED_AT = '2026-12-04T14:48:47.901Z'
const START_MS = Date.parse(STARTED_AT)

const openWake = { startedAt: STARTED_AT }

describe('podStartHintOf', () => {
  it('hints once Agent37 has been starting the pod past the slow threshold', () => {
    expect(
      podStartHintOf({
        pod: { phase: EPodPowerPhase.Starting, sandboxReason: undefined },
        openWake,
        now: START_MS + POD_START_SLOW_AFTER_MS - 1,
      }),
    ).toBeUndefined()
    expect(
      podStartHintOf({
        pod: { phase: EPodPowerPhase.Starting, sandboxReason: undefined },
        openWake,
        now: START_MS + POD_START_SLOW_AFTER_MS,
      }),
    ).toBe(POD_START_SLOW_HINT)
  })

  it('says nothing without an open wake or before the provider starts', () => {
    expect(
      podStartHintOf({
        pod: { phase: EPodPowerPhase.Starting, sandboxReason: undefined },
        openWake: undefined,
        now: START_MS + 300_000,
      }),
    ).toBeUndefined()
    expect(
      podStartHintOf({
        pod: { phase: EPodPowerPhase.Asleep, sandboxReason: undefined },
        openWake,
        now: START_MS + 300_000,
      }),
    ).toBeUndefined()
  })
})
