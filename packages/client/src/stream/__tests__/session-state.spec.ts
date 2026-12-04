import { describe, expect, it } from 'bun:test'

import { EPodPowerPhase, ESessionStatus, SANDBOX_WAKE_REASON } from '@dltech/atlas-core'

import { ESessionConnection } from '../session-follower'
import {
  isSessionWorking,
  isTurnRunning,
  isWakingSandbox,
  sessionStateLineOf,
} from '../session-state'

const statusOf = (state: ESessionStatus) => ({
  state,
  lease: { epoch: 1, holderHostId: 1, live: true },
})

describe('isTurnRunning', () => {
  it('keeps the session working but opens no turn while summarise runs', () => {
    const status = { ...statusOf(ESessionStatus.RunningCommand), reason: 'summarise' }
    expect({ working: isSessionWorking(status), turn: isTurnRunning(status) }).toEqual({
      working: true,
      turn: false,
    })
  })

  for (const state of [ESessionStatus.Queued, ESessionStatus.Thinking, ESessionStatus.RunningTool])
    it(`reads ${state} as a running turn`, () => {
      expect(isTurnRunning(statusOf(state))).toBe(true)
    })

  for (const state of [ESessionStatus.Idle, ESessionStatus.WaitingForOperator])
    it(`reads ${state} as neither working nor a turn`, () => {
      expect([isSessionWorking(statusOf(state)), isTurnRunning(statusOf(state))]).toEqual([
        false,
        false,
      ])
    })

  it('reads a missing status as idle', () => {
    expect([isSessionWorking(undefined), isTurnRunning(undefined)]).toEqual([false, false])
  })
})

describe('sessionStateLineOf', () => {
  it('names the sandbox wait of a tool call', () => {
    const line = sessionStateLineOf({
      status: statusOf(ESessionStatus.WaitingForSandbox),
      connection: ESessionConnection.Live,
      error: undefined,
    })
    expect(line).toBe('Waiting for the sandbox to start')
  })
})

describe('isWakingSandbox', () => {
  const wakingOf = (phase?: EPodPowerPhase) => ({
    ...statusOf(ESessionStatus.WaitingForSandbox),
    reason: SANDBOX_WAKE_REASON,
    ...(phase === undefined ? {} : { pod: { phase: 'steady' as const, power: { phase } } }),
  })

  it('reads a wake in progress as waking', () => {
    expect(isWakingSandbox(wakingOf(EPodPowerPhase.Starting))).toBe(true)
  })

  it('stops calling it waking once the pod has failed', () => {
    expect(isWakingSandbox(wakingOf(EPodPowerPhase.Failed))).toBe(false)
  })
})
