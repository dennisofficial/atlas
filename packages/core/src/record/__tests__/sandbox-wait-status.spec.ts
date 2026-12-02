import { describe, expect, it } from 'bun:test'

import type { RecordEvent } from '../event'
import { ESessionStatus, SANDBOX_WAKE_REASON } from '../session-status'
import { deriveStatus } from '../views/derive-status'
import { initialStatusFacts, stepStatusFacts } from '../views/status-facts'
import {
  NOW,
  sandboxWakeEnded,
  sandboxWakeStarted,
  toolDispatched,
  turnEnded,
  turnStarted,
  userSaid,
} from './status-fixtures'

const statusOf = (args: { events: readonly RecordEvent[]; podStarting?: boolean }) =>
  deriveStatus({
    facts: args.events.reduce(stepStatusFacts, initialStatusFacts),
    live: true,
    queuedSince: null,
    podStarting: args.podStarting,
    now: NOW,
  })

describe('a tool call waiting on a starting sandbox', () => {
  it('reads waiting for the sandbox while a dispatched tool has no result', () => {
    const status = statusOf({
      events: [turnStarted(), userSaid(), toolDispatched()],
      podStarting: true,
    })
    expect(status).toEqual({ state: ESessionStatus.WaitingForSandbox, reason: 'bash', since: NOW })
  })

  it('leaves a turn with no open tool as thinking', () => {
    const status = statusOf({ events: [turnStarted(), userSaid()], podStarting: true })
    expect(status.state).toBe(ESessionStatus.Thinking)
  })

  it('reads running tool while the sandbox is not starting', () => {
    const events = [turnStarted(), userSaid(), toolDispatched()]
    expect(statusOf({ events, podStarting: false }).state).toBe(ESessionStatus.RunningTool)
    expect(statusOf({ events }).state).toBe(ESessionStatus.RunningTool)
  })
})

describe('a turn waiting on a sandbox wake', () => {
  const WAKE_AT = '2026-11-03T11:59:55.000Z'
  const waking = [turnStarted(), userSaid(), sandboxWakeStarted({ at: WAKE_AT })]

  it('reads waiting for the sandbox from the wake start, with no tool open and the pod not starting', () => {
    expect(statusOf({ events: waking, podStarting: false })).toEqual({
      state: ESessionStatus.WaitingForSandbox,
      reason: SANDBOX_WAKE_REASON,
      since: WAKE_AT,
    })
  })

  it('counts a joined wake from when the provider started it, not when the turn joined', () => {
    const WAKE_START = '2026-11-03T11:58:00.000Z'
    const status = statusOf({
      events: [
        turnStarted(),
        userSaid(),
        sandboxWakeStarted({ at: WAKE_AT, wakeStartedAt: WAKE_START }),
      ],
      podStarting: false,
    })
    expect(status).toEqual({
      state: ESessionStatus.WaitingForSandbox,
      reason: SANDBOX_WAKE_REASON,
      since: WAKE_START,
    })
  })

  it('stops waiting once the wake ended', () => {
    const status = statusOf({ events: [...waking, sandboxWakeEnded()] })
    expect(status.state).toBe(ESessionStatus.Thinking)
  })

  it('stops waiting when the turn ended without a wake ending', () => {
    const status = statusOf({ events: [...waking, turnEnded()] })
    expect(status.state).toBe(ESessionStatus.Idle)
  })

  it('keeps waiting when a different wake ended', () => {
    const status = statusOf({ events: [...waking, sandboxWakeEnded({ wakeId: 'other' })] })
    expect(status.state).toBe(ESessionStatus.WaitingForSandbox)
  })
})
