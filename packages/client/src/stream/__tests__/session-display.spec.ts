import { describe, expect, it } from 'bun:test'

import {
  EPodPowerPhase,
  ESessionStatus,
  podPowerOf,
  type PodPower,
  type PodPowerFacts,
} from '@dltech/atlas-core'

import { ESessionDisplay, isSessionUnreadOf, sessionDisplayOf } from '../session-display'

const AT = '2026-12-04T14:48:50.000Z'

const powerOf = (args: { sandboxStatus?: string | undefined; reason?: string | undefined }) => {
  const facts: PodPowerFacts = {
    sandboxStatus: args.sandboxStatus,
    sandboxStatusAt: args.sandboxStatus === undefined ? undefined : AT,
    sandboxStatusReason: args.reason ?? null,
    parkError: null,
  }
  return podPowerOf(facts)
}

const NO_POD: PodPower | undefined = undefined

const EXPECTED: Record<ESessionStatus, ESessionDisplay> = {
  [ESessionStatus.Failed]: ESessionDisplay.Failed,
  [ESessionStatus.SetupFailed]: ESessionDisplay.StartFailed,
  [ESessionStatus.StartFailed]: ESessionDisplay.StartFailed,
  [ESessionStatus.WaitingForCredentials]: ESessionDisplay.WaitingForYou,
  [ESessionStatus.WaitingForOperator]: ESessionDisplay.WaitingForYou,
  [ESessionStatus.Preparing]: ESessionDisplay.Starting,
  [ESessionStatus.Queued]: ESessionDisplay.Working,
  [ESessionStatus.Thinking]: ESessionDisplay.Working,
  [ESessionStatus.RunningTool]: ESessionDisplay.Working,
  [ESessionStatus.WaitingForSandbox]: ESessionDisplay.Starting,
  [ESessionStatus.RunningCommand]: ESessionDisplay.Working,
  [ESessionStatus.WaitingToRetry]: ESessionDisplay.Working,
  [ESessionStatus.Resuming]: ESessionDisplay.Working,
  [ESessionStatus.WaitingForBackground]: ESessionDisplay.Working,
  [ESessionStatus.Idle]: ESessionDisplay.Idle,
}

const displayOf = (args: { state?: ESessionStatus; power?: PodPower | undefined }) =>
  sessionDisplayOf({ state: args.state, power: args.power })

describe('sessionDisplayOf', () => {
  for (const state of Object.values(ESessionStatus)) {
    it(`maps ${state}`, () => {
      expect(displayOf({ state, power: NO_POD })).toBe(EXPECTED[state])
    })
  }

  it('has no display when the row carries no status', () => {
    expect(displayOf({ power: powerOf({ sandboxStatus: 'waking' }) })).toBeUndefined()
  })
})

describe('sessionDisplayOf with a pod phase', () => {
  it('parks an idle session whose pod is asleep or stopping', () => {
    for (const sandboxStatus of ['sleeping', 'stopped', 'stopping', 'deleting', 'deleted']) {
      expect(displayOf({ state: ESessionStatus.Idle, power: powerOf({ sandboxStatus }) })).toBe(
        ESessionDisplay.Parked,
      )
    }
  })

  it('starts an idle session whose pod is coming up', () => {
    for (const sandboxStatus of ['provisioning', 'starting', 'restarting', 'waking']) {
      expect(displayOf({ state: ESessionStatus.Idle, power: powerOf({ sandboxStatus }) })).toBe(
        ESessionDisplay.Starting,
      )
    }
  })

  it('reads a pod whose status the rule does not call starting off its phase', () => {
    const updating = powerOf({ sandboxStatus: 'updating' })
    const expected =
      updating.phase === EPodPowerPhase.Starting ? ESessionDisplay.Starting : ESessionDisplay.Idle
    expect(displayOf({ state: ESessionStatus.Idle, power: updating })).toBe(expected)
  })

  it('keeps an idle session idle beside a running pod', () => {
    expect(
      displayOf({ state: ESessionStatus.Idle, power: powerOf({ sandboxStatus: 'running' }) }),
    ).toBe(ESessionDisplay.Idle)
  })

  it('flags a failed pod as a pod failure, not a failed turn', () => {
    expect(
      displayOf({ state: ESessionStatus.Idle, power: powerOf({ sandboxStatus: 'failed' }) }),
    ).toBe(ESessionDisplay.PodFailed)
  })

  it('parks background work whose pod went to sleep', () => {
    expect(
      displayOf({
        state: ESessionStatus.WaitingForBackground,
        power: powerOf({ sandboxStatus: 'sleeping' }),
      }),
    ).toBe(ESessionDisplay.Parked)
  })

  it('keeps background work working beside a running pod', () => {
    expect(
      displayOf({
        state: ESessionStatus.WaitingForBackground,
        power: powerOf({ sandboxStatus: 'running' }),
      }),
    ).toBe(ESessionDisplay.Working)
  })

  it('keeps the session display when the session is not idle', () => {
    const asleep = powerOf({ sandboxStatus: 'sleeping' })
    expect(displayOf({ state: ESessionStatus.Thinking, power: asleep })).toBe(
      ESessionDisplay.Working,
    )
    expect(displayOf({ state: ESessionStatus.WaitingForOperator, power: asleep })).toBe(
      ESessionDisplay.WaitingForYou,
    )
    expect(displayOf({ state: ESessionStatus.Failed, power: asleep })).toBe(ESessionDisplay.Failed)
    expect(displayOf({ state: ESessionStatus.Preparing, power: asleep })).toBe(
      ESessionDisplay.Starting,
    )
    expect(displayOf({ state: ESessionStatus.StartFailed, power: asleep })).toBe(
      ESessionDisplay.StartFailed,
    )
  })
})

describe('sessionDisplayOf with a failed pod', () => {
  const failed = powerOf({ sandboxStatus: 'failed' })

  it('shows the pod failure over a settled turn or a failed one', () => {
    expect(displayOf({ state: ESessionStatus.Idle, power: failed })).toBe(ESessionDisplay.PodFailed)
    expect(displayOf({ state: ESessionStatus.Failed, power: failed })).toBe(
      ESessionDisplay.PodFailed,
    )
    expect(displayOf({ state: ESessionStatus.StartFailed, power: failed })).toBe(
      ESessionDisplay.PodFailed,
    )
  })

  it('lets a running turn keep the row', () => {
    for (const state of [
      ESessionStatus.Queued,
      ESessionStatus.Thinking,
      ESessionStatus.RunningTool,
      ESessionStatus.RunningCommand,
      ESessionStatus.Preparing,
    ]) {
      expect(displayOf({ state, power: failed })).toBe(EXPECTED[state])
    }
  })

  it('holds whatever phase the pod rule gives a waking pod that carries a reason', () => {
    const waking = powerOf({ sandboxStatus: 'waking', reason: 'the last wake timed out' })
    const expected =
      waking.phase === EPodPowerPhase.Failed ? ESessionDisplay.PodFailed : ESessionDisplay.Starting
    expect(displayOf({ state: ESessionStatus.Idle, power: waking })).toBe(expected)
  })
})

describe('isSessionUnreadOf', () => {
  const unreadOf = (args: {
    display?: ESessionDisplay | undefined
    lastAssistantSeq?: number | undefined
    readSeq?: number | null | undefined
  }) =>
    isSessionUnreadOf({
      display: args.display,
      lastAssistantSeq: args.lastAssistantSeq ?? 5,
      readSeq: args.readSeq ?? null,
    })

  it('marks a session unread when the assistant spoke past the cursor', () => {
    expect(unreadOf({ display: ESessionDisplay.Idle })).toBe(true)
    expect(unreadOf({ display: ESessionDisplay.Idle, readSeq: 4 })).toBe(true)
    expect(unreadOf({ display: ESessionDisplay.Idle, readSeq: 5 })).toBe(false)
    expect(unreadOf({ display: undefined })).toBe(true)
  })

  it('never marks a session with no assistant output', () => {
    expect(unreadOf({ display: ESessionDisplay.Idle, lastAssistantSeq: 0 })).toBe(false)
  })

  it('suppresses the dot while the session works, but not while it waits', () => {
    expect(unreadOf({ display: ESessionDisplay.Working })).toBe(false)
    expect(unreadOf({ display: ESessionDisplay.WaitingForYou })).toBe(true)
    expect(unreadOf({ display: ESessionDisplay.StartFailed })).toBe(true)
    expect(unreadOf({ display: ESessionDisplay.PodFailed })).toBe(true)
    expect(unreadOf({ display: ESessionDisplay.Parked })).toBe(true)
  })
})
