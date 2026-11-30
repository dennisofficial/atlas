import { describe, expect, it } from 'bun:test'

import type { RecordEvent } from '../event'
import { ESessionStatus } from '../session-status'
import { deriveStatus } from '../views/derive-status'
import { initialStatusFacts, stepStatusFacts } from '../views/status-facts'
import { NOW, toolDispatched, turnStarted, userSaid } from './status-fixtures'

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
