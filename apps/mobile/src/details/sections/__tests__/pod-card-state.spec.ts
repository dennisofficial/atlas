import { describe, expect, it } from 'bun:test'

import { EPodPowerPhase, podPowerOf } from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'
import {
  podPowerBusyOf,
  podPowerLabelOf,
  podSectionViewOf,
  podStateTextOf,
} from '@dltech/atlas-session-details'

const AT = '2026-12-02T18:44:00.000Z'
const TIMED_OUT = 'The operation timed out before the instance was ready.'

const flagsOf = (args: {
  sandboxStatus?: ESandboxStatus | undefined
  sandboxReason?: string | undefined
}): Parameters<typeof podStateTextOf>[0] => {
  const { sandboxStatus, sandboxReason } = args
  const power = podPowerOf({
    sandboxStatus,
    sandboxStatusAt: sandboxStatus === undefined ? undefined : AT,
    sandboxStatusReason: sandboxReason ?? null,
    parkError: null,
  })
  const section = podSectionViewOf({
    pod: { phase: 'steady', power },
    live: true,
    sandbox:
      sandboxStatus === undefined
        ? undefined
        : {
            status: sandboxStatus,
            at: AT,
            ...(sandboxReason === undefined ? {} : { reason: sandboxReason }),
          },
  })
  return {
    state: section.state,
    starting: section.powerPhase === EPodPowerPhase.Starting,
    stopping: section.powerPhase === EPodPowerPhase.Stopping,
    resizing: section.pendingShape !== undefined && section.resizeError === undefined,
    waiting: section.resizeWaiting === true,
  }
}

describe('the pod card iOS shows', () => {
  it('says Unknown and offers Start when Agent37 has reported no status', () => {
    const flags = flagsOf({})

    expect(podStateTextOf(flags)).toBe('Unknown')
    expect(podPowerLabelOf(flags)).toBe('Start pod')
    expect(podPowerBusyOf(flags)).toBe(false)
  })

  it('says the start failed and offers Retry when Agent37 gave up on a waking pod', () => {
    const flags = flagsOf({ sandboxStatus: ESandboxStatus.Waking, sandboxReason: TIMED_OUT })

    expect(podStateTextOf(flags)).toBe("Agent37 couldn't start this pod")
    expect(podPowerLabelOf(flags)).toBe('Retry')
  })
})
