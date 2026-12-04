import { describe, expect, it } from 'bun:test'

import { EPodPowerPhase, podPowerOf } from '@dltech/atlas-core'
import { ESandboxStatus, type SessionStatusOutput } from '@dltech/atlas-protocol'
import { POD_START_SLOW_HINT } from '@dltech/atlas-client/transcript'
import {
  podPowerBusyOf,
  podPowerLabelOf,
  podSectionViewOf,
  podStateTextOf,
} from '@dltech/atlas-session-details'

import { podStartHintForOf } from '../pod-model'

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

  it('shows what the pod rule says for a waking pod that still carries a reason', () => {
    const flags = flagsOf({ sandboxStatus: ESandboxStatus.Waking, sandboxReason: TIMED_OUT })
    const failed =
      podPowerOf({
        sandboxStatus: ESandboxStatus.Waking,
        sandboxStatusAt: AT,
        sandboxStatusReason: TIMED_OUT,
        parkError: null,
      }).phase === EPodPowerPhase.Failed

    expect(podStateTextOf(flags)).toBe(failed ? "Agent37 couldn't start this pod" : 'Starting')
    expect(podPowerLabelOf(flags)).toBe(failed ? 'Retry' : 'Starting pod')
  })
})

const statusOf = (
  sandboxStatus?: ESandboxStatus | undefined,
): Pick<SessionStatusOutput, 'pod' | 'sandbox'> => {
  const power = podPowerOf({
    sandboxStatus,
    sandboxStatusAt: sandboxStatus === undefined ? undefined : AT,
    sandboxStatusReason: null,
    parkError: null,
  })
  return {
    pod: { phase: 'steady', power },
    sandbox: sandboxStatus === undefined ? undefined : { status: sandboxStatus, at: AT },
  }
}

describe('the pod start hint iOS shows under the header', () => {
  const startMs = Date.parse(AT)
  const openWake = { startedAt: AT }

  it('says the start is slow once an open wake has run two minutes', () => {
    expect(
      podStartHintForOf({
        status: statusOf(ESandboxStatus.Waking),
        openWake,
        now: startMs + 150_000,
      }),
    ).toBe(POD_START_SLOW_HINT)
  })

  it('stays quiet in the first two minutes', () => {
    expect(
      podStartHintForOf({
        status: statusOf(ESandboxStatus.Waking),
        openWake,
        now: startMs + 30_000,
      }),
    ).toBeUndefined()
  })

  it('stays quiet when the pod is not starting or no wake is open', () => {
    expect(
      podStartHintForOf({ status: statusOf(), openWake, now: startMs + 150_000 }),
    ).toBeUndefined()
    expect(
      podStartHintForOf({
        status: statusOf(ESandboxStatus.Waking),
        openWake: undefined,
        now: startMs + 150_000,
      }),
    ).toBeUndefined()
  })

  it('reaches the pod section the header sits in', () => {
    const status = statusOf(ESandboxStatus.Waking)
    const section = podSectionViewOf({
      pod: status.pod,
      live: true,
      sandbox: status.sandbox,
      startHint: podStartHintForOf({ status, openWake, now: startMs + 150_000 }),
    })

    expect(section.startHint).toBe(POD_START_SLOW_HINT)
  })
})
