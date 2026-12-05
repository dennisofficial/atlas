import { describe, expect, it } from 'bun:test'
import { EPodPowerPhase } from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import { POD_START_SLOW_AFTER_MS, podStartHintOf, podStartStatusLineOf } from '../pod-start-view'

const STARTED_AT = '2026-12-04T14:48:47.901Z'
const START_MS = Date.parse(STARTED_AT)

const openWake = { startedAt: STARTED_AT }

const starting = {
  phase: EPodPowerPhase.Starting,
  sandboxReason: undefined,
  agent37Status: ESandboxStatus.Starting,
}

describe('podStartHintOf', () => {
  it('shows the Agent37 status and the wait from the start, and the slow note past the threshold', () => {
    expect(
      podStartHintOf({ pod: starting, openWake, now: START_MS + POD_START_SLOW_AFTER_MS - 1_000 }),
    ).toBe('Agent37 reports the pod starting for 119 s.')
    expect(
      podStartHintOf({ pod: starting, openWake, now: START_MS + POD_START_SLOW_AFTER_MS }),
    ).toBe('Agent37 reports the pod starting for 120 s. This is taking longer than usual.')
  })

  it('names the raw Agent37 status while the pod is still stopping', () => {
    expect(
      podStartHintOf({
        pod: {
          phase: EPodPowerPhase.Stopping,
          sandboxReason: undefined,
          agent37Status: ESandboxStatus.Stopping,
        },
        openWake,
        now: START_MS + 30_000,
      }),
    ).toBe('Agent37 reports the pod stopping for 30 s.')
  })

  it('says nothing without an open wake or before the provider starts', () => {
    expect(
      podStartHintOf({ pod: starting, openWake: undefined, now: START_MS + 300_000 }),
    ).toBeUndefined()
    expect(
      podStartHintOf({
        pod: { phase: EPodPowerPhase.Asleep, sandboxReason: undefined, agent37Status: undefined },
        openWake,
        now: START_MS + 300_000,
      }),
    ).toBeUndefined()
  })
})

describe('podStartStatusLineOf', () => {
  it('falls back to starting when Agent37 reported no status, and drops an unknown wait', () => {
    expect(
      podStartStatusLineOf({
        pod: { phase: undefined, sandboxReason: undefined, agent37Status: undefined },
        elapsedMs: undefined,
      }),
    ).toBe('Agent37 reports the pod starting.')
  })

  it('names the raw Agent37 status', () => {
    expect(
      podStartStatusLineOf({
        pod: { ...starting, agent37Status: ESandboxStatus.Provisioning },
        elapsedMs: 5_000,
      }),
    ).toBe('Agent37 reports the pod provisioning for 5 s.')
  })
})
